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

## Observability

`requestId` middleware accepts an inbound `X-Request-Id` when the caller supplies one and generates a UUID otherwise, then echoes it on the response. Accepting the inbound value is what makes a trace continuous across a proxy or a frontend that already has a correlation id; the length cap stops an attacker writing arbitrary volume into every log line.

`requestLog` records method, path, status and duration for every request. The path is taken from the matched route rather than the raw URL so that logs aggregate by route instead of splintering across every id and query string that was ever requested.

`GET /health` checks MySQL and Redis, returns per-component status and latency, and returns `503` when either is down. A health check that returns `200` because the process is running tells a load balancer nothing about whether the process can actually serve a request.

## Shutdown

`SIGTERM` and `SIGINT` stop the listener, wait for in-flight requests to drain, then close the pool and the Redis connection, with a 10 second timer that forces exit if the drain stalls. Restaurants restart servers mid-service, and a shutdown that severs an in-flight order write is a bill that is wrong.
