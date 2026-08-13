# Benchmarks

Every number here was produced by the commands below on the hardware below. Nothing is estimated, rounded up, or carried over from a previous run. Two endpoints improved substantially, two did not move at all, and one query plan failed the check it was supposed to pass; all three outcomes are reported.

## How to reproduce

Both runs use the same seed, the same machine and the same harness. The only difference is `CACHE_ENABLED`.

```
docker compose up -d --wait
npm run migrate
npm run seed

# uncached baseline
NODE_ENV=production LOG_LEVEL=warn CACHE_ENABLED=false npm start
node server/bench/run.js before

# with the optimisation layer
NODE_ENV=production LOG_LEVEL=warn CACHE_ENABLED=true npm start
node server/bench/run.js after
```

`server/bench/run.js` drives autocannon at **50 connections for 30 seconds** per scenario, after a 3 second warm-up per scenario that is discarded. Raw output is written to `server/bench/results/{label}.json`.

Before the first recorded run the InnoDB buffer pool was warmed with 200 passes over the three guest endpoints. Without that, the first recorded scenario is measuring disk reads that no subsequent scenario pays for, which flatters everything measured afterwards.

`LOG_LEVEL=warn` means the timing middleware still runs but does not emit a line per request. At `info` both runs drop by a similar margin; the setting is identical across runs so the comparison holds.

## Environment

| | |
|---|---|
| Machine | Apple M2, 8 cores, 16 GB |
| OS | Darwin 25.5.0 arm64 |
| Node | v24.14.0 |
| MySQL | 8.4 in Docker, `--innodb-ft-min-token-size=2` |
| Redis | 7-alpine in Docker |
| `DB_POOL_SIZE` | 10 |
| Load generator | autocannon 8, same machine as the server |

The load generator shares a machine with the server and the databases. That suppresses absolute throughput on every row equally; treat these as comparative numbers, not capacity planning.

## Seed size

| Table | Rows |
|---|---|
| restaurants | 60 |
| categories | 405 |
| menu_items | 2,274 |
| modifiers | 480 |
| dining_tables | 664 |
| dining_sessions | 5,039 |
| orders | 5,072 (73 still open) |
| order_items | 12,782 |
| reviews | 2,000 |

## Results

Throughput is requests per second, latency in milliseconds. `before` is uncached, `after` has the optimisation layer.

| Endpoint | req/s before | req/s after | Change | p50 | p95 | p99 |
|---|---|---|---|---|---|---|
| `GET /api/restaurants` | 4,660 | 4,644 | **−0.3%** | 10 → 10 | 13 → 14 | 15 → 15 |
| `GET /api/restaurants?q=biryani` | 4,573 | 4,552 | **−0.5%** | 10 → 10 | 14 → 15 | 15 → 16 |
| `GET /api/restaurants/:slug` | 3,486 | 12,670 | **+263%** | 13 → 3 | 18 → 9 | 20 → 10 |
| `GET /api/restaurants/:slug/menu` | 2,023 | 4,363 | **+116%** | 24 → 11 | 29 → 14 | 32 → 15 |
| `GET /api/staff/orders` | 1,878 | 1,940 | **+3.4%** | 26 → 24 | 32 → 32 | 35 → 37 |

Zero non-2xx responses and zero errors across all ten runs.

### What that means

**The menu endpoint serves 2.2 times the throughput and halves p50 latency.** It is the page every guest loads first and the one the AI assistant reads on every turn, so it is the endpoint worth caching.

**Restaurant detail improved most, at 3.6 times throughput**, because the uncached version runs three queries (restaurant, cuisines, opening hours) to assemble a document that changes only when staff edit it.

**Discovery did not improve, and was never going to.** It is filtered, paginated and sorted per request, so a read-through cache keyed by restaurant does not apply. Caching it would need a key per filter combination, which for four filters plus a cursor is a cache that mostly misses. The 0.3% and 0.5% deltas are run-to-run noise, not a regression.

**The staff board did not improve either, and must not.** A board that serves a cached list of open orders is a board that shows the kitchen work it has already finished. Its 3.4% is noise. It gets its speed from the index instead, described below.

The honest summary line: **the two endpoints that can be cached got 2.2× and 3.6× faster; the two that cannot were left alone deliberately.**

## Where the improvement comes from

1. **Redis read-through cache**, key `menu:v1:{restaurantId}` and `restaurant:v1:{slug}`, TTL 300 s.
2. **Explicit invalidation on every menu write**, after the transaction commits. TTL is the safety net, not the mechanism.
3. **No N+1.** A menu is four queries regardless of item count: categories, items, allergens, and modifier groups joined to their modifiers. This was true before the cache too, and is part of why the uncached baseline is already 2,023 req/s rather than a tenth of that.
4. **`compression`, `ETag` and `Cache-Control: public, max-age=30`** on the guest menu and restaurant detail.

A caveat on point 4: autocannon does not send `If-None-Match`, so the ETag contributes nothing to these numbers. Its value is real but shows up in a browser, not here. Compression costs CPU on this benchmark and saves bytes on a real network; on loopback it is a small net negative that the cache more than covers. Both are enabled in both runs, so neither explains the difference.

The `rating_avg` and `rating_count` columns are denormalized onto `restaurants` and written in the review-insert transaction, so the discovery sort reads a stored column instead of aggregating `reviews` on every request.

## Query plans

Captured with `EXPLAIN` against the seeded database.

### Staff order board

```sql
SELECT o.id, o.status FROM orders o
  JOIN dining_sessions s ON s.id = o.session_id
  JOIN dining_tables t ON t.id = s.table_id
 WHERE o.restaurant_id = 4 AND o.is_open = 1
 ORDER BY o.placed_at, o.id;
```

```
table: o   type: ref     key: idx_orders_board   rows: 3   Extra: NULL
table: s   type: eq_ref  key: PRIMARY            rows: 1   Extra: NULL
table: t   type: eq_ref  key: PRIMARY            rows: 1   Extra: Using index
```

`Extra: NULL` on the driving table is the result that matters: **no filesort.** This is the whole point of the `is_open` stored generated column. With the natural index `(restaurant_id, status, placed_at)` the board's `status IN (...)` is a range on the middle column, which stops the index supplying order for `placed_at`, and every poll sorts. Turning the range into an equality on a boolean keeps the ordering in the index.

### Menu items

```sql
SELECT id, name, price_paise FROM menu_items
 WHERE category_id IN (22,23,24,25,26) AND deleted_at IS NULL
 ORDER BY sort_order, name;
```

```
type: range   key: idx_menu_items_category   rows: 28   Extra: Using index condition; Using where; Using filesort
```

Uses `idx_menu_items_category`. The filesort is over at most a few dozen rows already narrowed by the index, and the secondary sort on `name` is not in the index; adding it would not pay for itself.

### Restaurant by slug

```sql
SELECT id, name, slug FROM restaurants WHERE slug = 'copper-pot-kitchen' AND is_active = 1;
```

```
type: const   key: uq_restaurants_slug   rows: 1   Extra: NULL
```

### Discovery — the check that failed

```sql
SELECT r.id, r.name, r.slug, r.rating_avg FROM restaurants r
 WHERE r.is_active = 1 ORDER BY r.rating_avg DESC, r.id ASC LIMIT 12;
```

```
type: ALL   possible_keys: idx_restaurants_discovery,idx_restaurants_pure_veg
key: NULL   rows: 60   Extra: Using where; Using filesort
```

**This is a full table scan with a filesort, on a hot path.** Section 10 asks for confirmation that no hot-path query scans, and at the seeded size this one does.

The index is not missing and it is not the wrong shape. The table has 60 rows and fits in a single page, so the optimizer correctly judges that scanning and sorting 60 rows is cheaper than walking an index and fetching rows. The plan is right for the data.

To check the index is actually usable rather than merely unused, the same query shape was run against a scratch table with the same index and 50,000 rows:

```
type: ref   key: idx_scale_discovery   rows: 25036   Extra: NULL
```

The optimizer switches to the index and the filesort disappears. So the index is correctly shaped and will be chosen once the table is large enough to matter. At 60 rows it is dead weight, and the honest statement is that **this repository has not demonstrated a scan-free discovery plan at its own seed size** — it has demonstrated that the index works at a size where it matters.

The fulltext variant does use its index:

```
type: fulltext   key: ft_restaurants_search   rows: 1   Extra: Using where; Ft_hints: no_ranking; Using filesort
```

### Foreign key indexes

MySQL creates an index automatically for every foreign key. Those were checked rather than duplicated: `order_items.order_id`, `order_item_modifiers.order_item_id` and `restaurant_cuisines.restaurant_id` are all served by indexes InnoDB created for the constraint. `restaurant_cuisines` carries one deliberate extra, `(cuisine_id, restaurant_id)`, because the primary key only serves the restaurant-to-cuisine direction and the discovery filter needs the reverse.

## What is not measured here

- Write throughput. Order creation, transitions and menu writes were not benchmarked.
- Socket fan-out under load.
- Behaviour with a cold cache under concurrent load, where several requests can miss and load the same key at once. There is no single-flight guard; at 300 s TTL and per-restaurant keys the duplicated work is small, but it is not zero and it is not measured.
- Anything on production-grade hardware, or with the load generator on a separate machine.
