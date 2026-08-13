# Architecture

This document carries the reasoning behind decisions that are not obvious from reading the code. The codebase itself is uncommented by design, so anything a reader would stop and question belongs here.

It is updated per milestone rather than written at the end.

## Layering

Requests move in one direction: `routes -> controller -> service -> repository`.

- **Routes** declare the path, attach the zod schemas and wrap the controller in `asyncHandler`.
- **Controllers** are HTTP-shaped and nothing else. They read `req.validated`, call one service function and shape the response.
- **Services** own business rules and transaction boundaries.
- **Repositories** own SQL and return plain objects.

The rule that keeps this honest is that no SQL exists outside a repository and no `req` or `res` object exists below a controller. Both are mechanically checkable in review, which is the point — a layering convention that requires taste to enforce does not survive a busy week.

Repositories also own the `snake_case` to `camelCase` mapping, so the boundary where database naming stops is the same boundary where SQL stops. `snake_case` never reaches a JSON response.

## API versioning

There is no `/v1` prefix. Versioning is deferred until there is a second version to serve. A version segment that never changes is decoration that every client has to type and every route file has to carry.

## Money

Money is stored as `INT` paise and never as `FLOAT` or `DECIMAL` rupees. Floating point cannot represent a rupee-and-paise value exactly, and a bill that is off by a paise after a few modifier additions is a bug that is very hard to argue about with a restaurant owner. Integers make addition exact and comparison trivial.

Formatting to `Rs 1,240.00` happens once, at the presentation edge.

## Migrations

Migrations are numbered `.sql` files applied in filename order and recorded in a `schema_migrations` ledger with a SHA-256 checksum of their contents.

The checksum is the part that matters. Editing a migration that has already run on some database produces two schemas that both believe they are up to date, which surfaces weeks later as an impossible bug. The runner compares the checksum on every run and refuses to continue if an applied file has changed, forcing a new forward migration instead.

Migrations are forward-only. There are no `down` scripts, because a rollback path that is never exercised is a rollback path that does not work.

## Restaurant discovery

### `search_text`

`restaurants.search_text` is a denormalized column holding the restaurant name, its description and its cuisine names, and from the menu milestone onward the names of its available menu items. The fulltext index lives on this column alone.

A fulltext index over `(name, description)` cannot serve the queries people actually type. "biryani" is a dish and "chinese" is a cuisine, and neither word appears in either column for most restaurants that should match. Denormalizing the searchable surface into one column trades write cost for a single index that answers the real query.

The write cost is paid honestly: `search_text` is rebuilt in the same transaction as any restaurant, cuisine or menu write that would change it. It is never rebuilt on a schedule, because a search index that is correct only most of the time is worse than one that is obviously stale.

### `innodb_ft_min_token_size`

MySQL's default minimum fulltext token length is 3, which silently drops two-character tokens from the index. Compose sets `--innodb-ft-min-token-size=2`. It is a server-level setting that requires a restart and a rebuild of existing fulltext indexes, so it is called out in the README for anyone running their own MySQL.

### Cursor pagination

Discovery pages with a keyset cursor over `(rating_avg DESC, id ASC)`, not `LIMIT/OFFSET`.

The list is sorted by a value that changes while the user reads it. Under offset pagination, a restaurant whose rating rises between page one and page two moves backwards past the offset and appears on both pages, while another is skipped entirely. A keyset cursor asks for "the next rows after this exact position", so concurrent rating changes cannot shift rows across a page boundary.

The cursor is a base64url-encoded `{ ratingAvg, id }` payload. It is decoded through a zod schema and a malformed cursor returns `400 INVALID_CURSOR` rather than being treated as absent, so a client bug surfaces immediately instead of quietly resetting to page one.

The `id` tiebreaker is required, not cosmetic: `rating_avg` is not unique, and without a deterministic second sort key the rows within one rating value have no stable order and the keyset comparison cannot express a position inside them.

### Indexes

`restaurants(is_active, rating_avg DESC, id)` matches the discovery query exactly: equality on the filtered column, then the two sort columns in order. This lets the sort be satisfied by the index rather than a filesort, which is what keeps the query flat as the table grows.

`restaurant_cuisines(cuisine_id, restaurant_id)` exists in addition to the primary key on `(restaurant_id, cuisine_id)`. The primary key serves "which cuisines does this restaurant have"; the secondary index serves the filter direction, "which restaurants have this cuisine". A composite index only serves prefixes of itself, so the reverse direction needs its own.

Cuisines are attached to a page of restaurants in one additional query keyed by the page's ids, not one query per restaurant.

### Fulltext query shaping

User input is never passed to `AGAINST` as typed. Boolean-mode operators (`+ - > < ( ) ~ * " @`) are stripped, tokens shorter than two characters are dropped to match `innodb_ft_min_token_size`, and the survivors are rebuilt as `+token*`.

Two things fall out of this. A stray `+` or `~` in a search box would otherwise be a syntax error rather than a search, and the rebuild gives AND-across-tokens with prefix matching, which is what a user typing "chick bir" expects. If nothing survives tokenising, the search filter is dropped rather than applied as an empty match.

### `is_pure_veg`

Whether a restaurant is pure vegetarian is derivable by asking whether any of its menu items is non-vegetarian, and it is denormalized onto `restaurants` anyway.

The discovery filter has to answer it for every candidate row before paging. Computing it live means a `NOT EXISTS` correlated against `menu_items` through `categories` on each row, which cannot be index-ordered alongside the rating sort. As a stored column it is an equality predicate that sits in `idx_restaurants_pure_veg (is_active, is_pure_veg, rating_avg DESC, id)` ahead of the sort columns, so the filtered query keeps the same index-ordered shape as the unfiltered one.

It is written from the menu, in the same transaction as any menu write that could change it.

Two discovery indexes exist rather than one. A composite index only serves queries that constrain a prefix of its columns, so an index led by `(is_active, is_pure_veg, ...)` cannot supply sort order when `is_pure_veg` is unconstrained — MySQL would have to filesort the unfiltered listing, which is the common case. The unfiltered and veg-filtered listings are different access patterns and get one index each.

## Menu assembly

A menu is four queries regardless of how many items it has: categories for the restaurant, items for those categories, allergens for those items, and modifier groups joined to their modifiers for those items. The service stitches them together in memory by id.

The shape this avoids is the obvious one — fetch categories, then loop and fetch items per category, then loop again for each item's modifiers. On a forty-item menu that is over eighty round trips for a page that every guest loads first, and it degrades linearly with menu size, which is exactly the wrong direction.

`modifier_groups` hangs off `restaurant_id`, not off the item. A restaurant defines "Portion" or "Add-ons" once and attaches it to many items through `menu_item_modifier_groups`. Renaming a group or repricing a modifier is then one write rather than one write per item that happens to carry a copy.

`modifiers.price_delta_paise` is a signed `INT` because a modifier can reduce the price — a half portion is `-6000`. Every other money column is unsigned; this one cannot be.

Menu items soft-delete through `deleted_at`, and the filter lives in the repository rather than in callers. Order history references menu items with `ON DELETE RESTRICT`, so a hard delete would either fail against old orders or destroy the record of what was actually served. The tradeoff is that every read path must remember to exclude deleted rows, which is precisely why the exclusion is inside the repository and not something a caller can forget.

## Staff writes

`withTransaction` in `db/pool.js` takes a connection from the pool, begins, runs the callback, and commits or rolls back. Every multi-write operation goes through it. Services pass the transaction connection down to repository functions, which is why write repository functions take a `connection` as their first argument and read functions use the pool directly.

### Keeping `search_text` correct

Any write that can change what a restaurant is findable by rebuilds `search_text` and `is_pure_veg` inside the same transaction: item create, update, availability toggle, soft delete, and category delete because it cascades to items. Category renames do not, because category names are not part of the searchable surface.

The rebuild reads the current rows and writes the string from Node rather than doing it in SQL. The obvious `GROUP_CONCAT` version silently truncates at `group_concat_max_len`, which defaults to 1024 bytes — around fifteen dish names. A search index that quietly drops the second half of every menu is worse than one that is obviously broken, so the assembly happens where there is no limit to forget about.

### Tenant scoping

Staff repository functions take `restaurantId` as their first argument and put it in the `WHERE` clause, including lookups by primary key. Where the row is not directly owned by a restaurant — a menu item belongs to a category which belongs to a restaurant — the query joins up to `categories` and filters there rather than trusting the caller to have checked.

The result is that a wrong-tenant id produces zero affected rows, which surfaces as `404`. There is no code path where a tenant check was "already done earlier", because the check is in the query rather than in front of it.

### `refresh_tokens.family_id`

The specification lists `refresh_tokens` without a family column. Reuse detection needs one: revoking a single replayed token accomplishes nothing, because the attacker has already rotated it into a successor that is still valid. The family id survives rotation and gives a single key to revoke the entire chain descended from one login.

## Ordering

### One open session per table

MySQL has no partial indexes, so the constraint is carried by a stored generated column:

```sql
open_table_id INT UNSIGNED AS (IF(closed_at IS NULL, table_id, NULL)) STORED,
UNIQUE KEY uq_dining_sessions_open_table (open_table_id)
```

An open session stores its `table_id`; a closed one stores `NULL`. Duplicate `NULL`s do not collide in a unique index, so closed sessions stack up freely while two open sessions on one table are rejected by the database. The application never has to check first and race with itself.

The cost is a MySQL restriction that is easy to trip over: a foreign key on the base column of a stored generated column cannot use `CASCADE`, `SET NULL` or `SET DEFAULT`. `dining_sessions.table_id` therefore references `dining_tables` with `ON DELETE RESTRICT`, and deleting a table that has ever been sat at returns `409 TABLE_HAS_HISTORY`. That is the better behaviour anyway — a table's dining history should not disappear because someone rearranged the floor.

### The board index

The obvious index for the order board is `orders(restaurant_id, status, placed_at)`, and it is the wrong shape. The board wants `status IN ('placed','accepted','preparing','ready')`, and a range predicate on the middle column stops the index supplying order for `placed_at`. Every poll would then filesort — on the one query a kitchen tablet re-runs all through service.

A stored generated boolean turns the range back into an equality:

```sql
is_open TINYINT(1) AS (status IN ('placed','accepted','preparing','ready')) STORED,
KEY idx_orders_board (restaurant_id, is_open, placed_at)
```

Equality on `restaurant_id` and `is_open`, ordering preserved on `placed_at`.

### `orders.restaurant_id`

`restaurant_id` is reachable from an order through `session -> table -> restaurant`, and is stored on the order anyway. The board index needs it as its leading column, and joining two tables on every board poll to recover something that never changes is worse than storing it.

It is set inside the creation transaction from the session lookup and never from the request body, so the denormalization cannot be used to write an order into another tenant.

### Price snapshotting

The client sends `menuItemId`, `quantity`, `note` and `modifierIds`. Nothing else. A body carrying anything price-shaped is rejected outright rather than ignored, because silently dropping a field hides a client bug until the day it matters.

Inside the creation transaction the service reads `price_paise` and `price_delta_paise` from the database and copies them onto `order_items` and `order_item_modifiers`, along with `item_name` and `modifier_name`. `tax_rate_bps` is copied onto the order.

Every one of those copies exists so that a past bill stays reproducible from its own components. Renaming a dish, repricing it, or changing the tax rate must not silently rewrite what a guest was charged last Tuesday.

Money never leaves integer paise. `price_delta_paise` is the one signed money column, and a line whose modifiers would take it below zero is rejected rather than clamped.

### Transitions under a lock

Every transition runs in a transaction that begins by selecting the order row `FOR UPDATE`.

Without the lock, two kitchen tablets accepting the same order both read `placed`, both decide the move is legal, and both write — `accepted_at` is set twice and any side effect fires twice. With it, the second transaction blocks, then reads `accepted`, sees the target state already reached, and returns the no-op. The test for this asserts that two concurrent accepts return the same `acceptedAt`.

Same-state transitions are a `200` no-op rather than a `409`. A legal edge the caller's role may not use is `403`, while an edge that does not exist is `409` with the legal set attached. Collapsing those two into one status would tell a client "impossible" when the truth is "not by you".

The machine itself is a plain object of edges in `statusMachine.js`, and the test walks the full cartesian product of statuses, asserting each of the 49 pairs is either accepted or refused with `409`. The expected matrix is written out longhand in the test rather than derived from the machine, so the test cannot agree with a bug in the thing it is testing.

## Realtime

Events are emitted after the transaction commits, never inside it. Emitting inside means a transaction that later rolls back has already told the kitchen to start cooking.

`emitToRestaurant` and `emitToSession` are no-ops until `initRealtime` has been called, so the HTTP API and its tests run without a socket server attached.

Rooms are the isolation boundary. A staff socket must present a valid access token and joins only `restaurant:{id}` from its verified claims. A guest socket joins only `session:{id}`. A socket presenting neither joins nothing, which is tested by asserting silence rather than by inspecting internal state.

## Web client

### The session id is the route

There is no client-side store holding "which table am I at". `/t/:qrToken` resolves the code and redirects to `/s/:sessionId`, and every guest screen lives under that path.

The session is therefore recoverable from the URL alone. A guest can reload, share the link with the person across the table, or come back from a locked phone and land in the same place, with no state to rehydrate and nothing to go stale. The cart is the only guest state that is genuinely local, and it is the only thing persisted.

### Cart

The cart is a pure reducer in `state/cartReducer.ts` with no React in it, which is why it can be tested exhaustively without rendering anything.

Lines are identified by a derived key of `menuItemId | sorted modifier ids | trimmed note`. Sorting the ids matters: two guests adding the same dish with the same two modifiers in a different order are ordering the same thing, and without sorting they would produce two lines. Editing a note re-keys the line, and if that collides with a line that already exists the two merge rather than leaving a duplicate.

Cart updates are local and synchronous, so they are optimistic by construction — there is no server round trip to roll back. The failure that does need handling is order submission, which surfaces the server's own message rather than a generic one.

`toOrderItems` is the only path from cart to request body, and it emits ids, quantities, notes and modifier ids. There is no code path that could put a price in an order request, which is the client half of the price-integrity rule.

### Idempotency across retries

The cart page holds one idempotency key per submission attempt in a ref, and only replaces it after a success. A guest who taps "Place order" twice on a slow connection, or whose request times out and retries, sends the same key both times and gets the same order back.

### Reconciling on reconnect

Socket events invalidate TanStack Query caches rather than patching state directly, so the screen re-reads from the API instead of trusting the payload it happened to receive. The manager's `reconnect` event triggers the same invalidation, which is what makes a dropped connection self-heal — the client refetches rather than assuming it missed nothing.

The staff board also polls every 30 seconds. That is deliberate belt and braces: sockets carry the fast path, and the poll means a board left open behind a flaky proxy still converges.

## Caching

Two read-through caches, both in Redis with a 300 second TTL: `menu:v1:{restaurantId}` and `restaurant:v1:{slug}`. `docs/BENCHMARKS.md` has the measured effect.

**Invalidation happens after the transaction commits, never before.** Invalidating first opens a window where a concurrent read repopulates the cache from the pre-commit state, and that stale entry then survives until the TTL expires — the write appears to have silently failed for five minutes. Deleting after the commit can only ever leave a brief miss, which costs one database read.

TTL is the safety net, not the mechanism. Every menu write deletes both keys explicitly, so a correct system never serves stale data for 300 seconds; the TTL exists to bound the damage if an invalidation is ever missed.

**The cache fails open, unlike the rate limiter.** A Redis outage degrades reads to the database and logs a warning. The rate limiter deliberately fails closed instead, because a silently disabled brute-force protection is worse than a visible outage, while a silently bypassed cache is merely slower.

**`isOpenNow` is deliberately outside the cache.** The cached restaurant record holds the opening hours; whether the restaurant is open right now is computed on every request from those hours and the restaurant's timezone. Caching a time-dependent boolean for five minutes would show a closed restaurant as open, which is exactly the kind of thing a guest notices and a cache is not supposed to change.

**Staff read the menu uncached.** `GET /api/staff/menu` calls the assembler directly. Staff are the people who just made the edit, so serving them a cached copy is the one case where a stale menu is guaranteed to be noticed.

Nothing caches a miss. A 404 propagates out of the loader before anything is written, so an unknown slug cannot be poisoned into the cache.

## AI assistant

The model is given the restaurant's own available menu, in a compact one-line-per-dish form, and two tools. Everything it can act on is constrained to that injected menu.

**The model cannot mutate the cart.** `add_to_cart` returns a *proposal*. The guest taps a chip, which runs the same local cart add as tapping Add on the menu, and the resulting order is priced and validated by the ordering transaction like any other. This means a proposal built against a menu that has since changed fails at order time in exactly the way a stale manual add does — there is no second, weaker validation path that exists only for the assistant.

Tool arguments are validated against the live menu before a proposal is emitted: unknown dish, unavailable dish, a modifier the dish does not offer, or a selection that breaks a group's bounds are all refused. The refusal goes back to the model as a tool result rather than to the guest as an error, so the model can correct itself in the same turn.

Tool rounds are capped at two. Without a cap a model that keeps calling `search_menu` would loop until the request times out.

The endpoint returns `503` when `OPENAI_API_KEY` is unset and the UI hides the assistant entirely. There is no canned-response fallback, because a fake assistant that answers menu questions from a template is worse than no assistant: it looks like it knows things it does not.

## The mobile app is a separate program

`mobile/` has its own `package.json`, its own lockfile, its own `node_modules` and its own TypeScript config. It is not listed in the root `workspaces`, so `npm install` at the root does not touch it and `npm test` at the root does not run it. It talks to the same REST API as everything else and shares no code.

**The cart reducer is duplicated on purpose.** `mobile/src/state/cartReducer.ts` is a copy of `web/src/state/cartReducer.ts`, and so is its test.

Sharing it is the obvious instinct and it is the wrong trade here. A shared package means a workspace, a build step for the shared code, a resolver that Metro and Vite both understand, and a version of that package that must be published or linked before either app can install. That is a permanent tax on every build, paid so that roughly two hundred lines of pure logic exist once instead of twice.

The duplication has a real cost: the two copies can drift. That cost is paid down by copying the test as well and running it in CI in a separate job. If someone changes the merge rule in one copy and not the other, twenty-four assertions fail in the app they forgot. Drift is possible but it is not silent, which is the property that actually matters.

The rule that makes this safe is that the duplicated module is pure. It imports nothing but its own types, touches no DOM, no storage and no network. If it needed a platform API, two copies would be two implementations and the argument would collapse.

`money.ts` is duplicated for the same reason and under the same rule.

### API discovery

The app resolves the API from the Expo dev server's own host, taken from `Constants.expoConfig.hostUri`. A phone running Expo Go is already talking to that machine, so the API is at the same address on port 4000, and a developer does not have to find their LAN IP and paste it into a config file. `EXPO_PUBLIC_API_URL` overrides it when the API is somewhere else.

`localhost` is not a useful default on a physical device, which is the failure this avoids.

### Order tracking polls

The web client gets order updates over Socket.io. The mobile app polls every ten seconds and on pull-to-refresh instead.

A guest watching one order for a few minutes is not a case where the socket's latency advantage matters much, and polling avoids carrying a socket client, its reconnection behaviour and its background-state handling into the app for one screen. This is a deliberate difference between the two clients, not an oversight.

## Observability

`requestId` middleware accepts an inbound `X-Request-Id` when the caller supplies one and generates a UUID otherwise, then echoes it on the response. Accepting the inbound value is what makes a trace continuous across a proxy or a frontend that already has a correlation id; the length cap stops an attacker writing arbitrary volume into every log line.

`requestLog` records method, path, status and duration for every request. The path is taken from the matched route rather than the raw URL so that logs aggregate by route instead of splintering across every id and query string that was ever requested.

`GET /health` checks MySQL and Redis, returns per-component status and latency, and returns `503` when either is down. A health check that returns `200` because the process is running tells a load balancer nothing about whether the process can actually serve a request.

## Shutdown

`SIGTERM` and `SIGINT` stop the listener, wait for in-flight requests to drain, then close the pool and the Redis connection, with a 10 second timer that forces exit if the drain stalls. Restaurants restart servers mid-service, and a shutdown that severs an in-flight order write is a bill that is wrong.
