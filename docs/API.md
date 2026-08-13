# API

Base path `/api`. There is no version prefix; see `ARCHITECTURE.md` for why.

Every request is validated at the route boundary. Validation failures return `400` with field-level detail. Every response carries an `X-Request-Id` header, echoing the caller's if one was supplied.

## Errors

```json
{
  "error": {
    "code": "RESTAURANT_NOT_FOUND",
    "message": "No restaurant with slug no-such-restaurant",
    "details": [{ "field": "query.limit", "message": "Too big: expected number to be <=50" }]
  }
}
```

`details` is present only on validation failures. Stack traces are never returned; in production the message for an unhandled error is replaced with `Internal server error`.

| Code | Status | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | 400 | A body, query or param failed its schema |
| `INVALID_CURSOR` | 400 | The pagination cursor was not a token this API issued |
| `UNKNOWN_ALLERGEN` | 400 | An allergen slug is not in the fixed set |
| `UNAUTHENTICATED` | 401 | No access token was presented |
| `INVALID_TOKEN` | 401 | The access token is malformed or expired |
| `INVALID_CREDENTIALS` | 401 | Email or password did not match |
| `NO_REFRESH_TOKEN` | 401 | No refresh cookie was sent |
| `INVALID_REFRESH_TOKEN` | 401 | The refresh token is not recognised |
| `REFRESH_TOKEN_REUSED` | 401 | A consumed refresh token was replayed; the family was revoked |
| `REFRESH_TOKEN_EXPIRED` | 401 | The refresh token has passed its expiry |
| `FORBIDDEN` | 403 | The role is not permitted this action |
| `RESTAURANT_NOT_FOUND` | 404 | No active restaurant with that slug |
| `CATEGORY_NOT_FOUND` | 404 | No such category in the caller's restaurant |
| `MENU_ITEM_NOT_FOUND` | 404 | No such menu item in the caller's restaurant |
| `MODIFIER_GROUP_NOT_FOUND` | 404 | No such modifier group in the caller's restaurant |
| `TABLE_NOT_FOUND` | 404 | No such table in the caller's restaurant |
| `NOT_FOUND` | 404 | No route matched |
| `CATEGORY_EXISTS` | 409 | A category with that name already exists here |
| `MODIFIER_GROUP_EXISTS` | 409 | A modifier group with that name already exists here |
| `TABLE_LABEL_EXISTS` | 409 | A table with that label already exists here |
| `UPLOAD_TOO_LARGE` | 413 | The declared upload exceeds 5 MB |
| `RATE_LIMITED` | 429 | Too many requests in the window |
| `INTERNAL_ERROR` | 500 | Unhandled failure |
| `UPLOADS_NOT_CONFIGURED` | 503 | Object storage is not configured |

## Authentication

Staff endpoints take `Authorization: Bearer <accessToken>`. Access tokens last 15 minutes and carry the caller's restaurant and role.

**The caller's `restaurantId` always comes from the token, never from the URL or body.** There is no path parameter for it on any staff endpoint. A request naming another restaurant's resource id returns `404`, because from that tenant's view the row does not exist.

## GET /health

No auth. Checks MySQL and Redis.

Returns `200` when both are up and `503` when either is down.

```json
{
  "status": "ok",
  "uptimeSeconds": 412,
  "components": {
    "database": { "status": "up", "latencyMs": 1.2 },
    "redis": { "status": "up", "latencyMs": 0.4 }
  }
}
```

## GET /api/restaurants

No auth. Lists active restaurants, highest rated first, with keyset pagination.

| Query | Type | Default | Notes |
|---|---|---|---|
| `limit` | integer 1-50 | `20` | Page size |
| `cursor` | string | — | `nextCursor` from a previous response |
| `q` | string 1-80 | — | Fulltext search over name, description, cuisines and available menu items |
| `cuisine` | cuisine slug | — | Restricts to restaurants carrying that cuisine |
| `veg` | `true` \| `false` | `false` | When `true`, only pure vegetarian restaurants |
| `priceBand` | comma-separated 1-4 | — | For example `1,2` |

Filters combine with AND. Search tokens shorter than two characters are ignored, matching the server's fulltext token size.

```json
{
  "data": [
    {
      "id": 29,
      "name": "Hyderabadi Handi",
      "slug": "hyderabadi-handi",
      "description": "Kachi gosht biryani by weight, mirchi ka salan on the side.",
      "addressLine": "118 Road No. 12, Banjara Hills",
      "city": "Hyderabad",
      "lat": 17.401932,
      "lng": 78.462201,
      "phone": "+91 9876543210",
      "timezone": "Asia/Kolkata",
      "coverImageKey": null,
      "priceBand": 2,
      "isPureVeg": false,
      "ratingAvg": 4.62,
      "ratingCount": 517,
      "cuisines": [{ "name": "Biryani", "slug": "biryani" }]
    }
  ],
  "nextCursor": "eyJyYXRpbmdBdmciOjQuNjIsImlkIjoyOX0"
}
```

`nextCursor` is `null` on the last page. Pass it back unmodified as `cursor`; it is not a stable identifier and must not be stored.

## GET /api/restaurants/:slug

No auth. One restaurant with its cuisines, weekly hours and live open state.

Every field from the list response, plus:

```json
{
  "openingHours": [
    { "dayOfWeek": 0, "opensAt": "11:00:00", "closesAt": "23:00:00" }
  ],
  "isOpenNow": true
}
```

`dayOfWeek` is `0` for Sunday through `6` for Saturday. Times are local to the restaurant's `timezone`, not the server's. A closing time earlier than its opening time means the slot runs past midnight, and `isOpenNow` accounts for that.

Returns `404 RESTAURANT_NOT_FOUND` when the slug is unknown or the restaurant is inactive.

## GET /api/restaurants/:slug/menu

No auth. The full menu, grouped by category.

```json
{
  "categories": [
    {
      "id": 812,
      "name": "Starters",
      "sortOrder": 0,
      "items": [
        {
          "id": 4411,
          "categoryId": 812,
          "name": "Chicken 65",
          "description": "Bite-sized chicken fried with curry leaf and a lot of red chilli.",
          "pricePaise": 26000,
          "imageKey": null,
          "isVeg": false,
          "spiceLevel": 3,
          "prepMinutes": 18,
          "isAvailable": true,
          "allergens": [{ "name": "Gluten", "slug": "gluten" }],
          "modifierGroups": [
            {
              "id": 91,
              "name": "Portion",
              "minSelect": 1,
              "maxSelect": 1,
              "modifiers": [
                { "id": 271, "name": "Full portion", "priceDeltaPaise": 0 },
                { "id": 272, "name": "Half portion", "priceDeltaPaise": -6000 }
              ]
            }
          ]
        }
      ]
    }
  ]
}
```

All money is integer paise. `priceDeltaPaise` is signed: a reduction such as a half portion is negative.

Unavailable items stay on the menu with `isAvailable: false` so the guest can see the dish exists and is off today. Deleted items are excluded entirely.

`spiceLevel` runs `0` to `3`. `minSelect` and `maxSelect` bound how many modifiers a guest may pick from a group; `minSelect: 0` makes the group optional.

Allergen data is entered by kitchen staff and is best-effort. It is not a substitute for telling staff about a severe allergy, and any client showing it must say so.

Returns `404 RESTAURANT_NOT_FOUND` when the slug is unknown.

## GET /api/cuisines

No auth. The cuisine vocabulary for the discovery filter, with the number of active restaurants carrying each.

```json
{
  "data": [
    { "name": "Awadhi", "slug": "awadhi", "restaurantCount": 5 },
    { "name": "Bengali", "slug": "bengali", "restaurantCount": 3 }
  ]
}
```

## POST /api/auth/login

No auth. Rate limited to 10 per IP per 15 minutes.

```json
{ "restaurantSlug": "kebab-kothi", "email": "owner@kebab-kothi.test", "password": "password123" }
```

Returns the access token and the signed-in user, and sets the refresh cookie.

```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "user": {
    "id": 1, "restaurantId": 1, "name": "Priya Iyer",
    "email": "owner@kebab-kothi.test", "role": "owner"
  }
}
```

`Set-Cookie: rc_refresh=...; HttpOnly; SameSite=Lax; Path=/api/auth; Max-Age=604800`

An unknown email and a wrong password return the identical `401 INVALID_CREDENTIALS` in the same amount of time.

## POST /api/auth/refresh

Auth by refresh cookie. Rate limited with login.

Consumes the presented refresh token and issues a new one, returning a fresh access token and the same body shape as login.

Replaying an already-consumed token revokes every token in that family and returns `401 REFRESH_TOKEN_REUSED`. Both the attacker and the legitimate client must sign in again.

## POST /api/auth/logout

Auth by refresh cookie. Revokes the token family and clears the cookie. Returns `204`. Calling it without a cookie is not an error.

## GET /api/auth/me

Bearer auth, any role. Returns the current user in the shape above.

## GET /api/staff/menu

Bearer auth, any role. The caller's own menu, in the same shape as the guest menu endpoint.

## Staff menu writes

All under `/api/staff/menu`. Bearer auth. Owner only, except availability which is owner or kitchen.

| Method | Path | Role | Body |
|---|---|---|---|
| POST | `/categories` | owner | `{ name, sortOrder? }` |
| PATCH | `/categories/:id` | owner | `{ name, sortOrder? }` |
| DELETE | `/categories/:id` | owner | — |
| POST | `/items` | owner | item body |
| PATCH | `/items/:id` | owner | item body |
| PATCH | `/items/:id/availability` | owner, kitchen | `{ isAvailable }` |
| DELETE | `/items/:id` | owner | — |
| GET | `/modifier-groups` | owner | — |
| POST | `/modifier-groups` | owner | group body |
| PATCH | `/modifier-groups/:id` | owner | group body |
| DELETE | `/modifier-groups/:id` | owner | — |

Item body:

```json
{
  "categoryId": 812,
  "name": "Galouti Kebab",
  "description": "Minced mutton kebabs with warm sheermal.",
  "pricePaise": 34000,
  "imageKey": null,
  "isVeg": false,
  "spiceLevel": 2,
  "prepMinutes": 20,
  "isAvailable": true,
  "sortOrder": 0,
  "allergens": ["gluten", "dairy"]
}
```

`allergens` is a list of slugs from the fixed set and replaces the item's existing tags wholesale. An unrecognised slug returns `400 UNKNOWN_ALLERGEN` and nothing is written.

Deleting an item is a soft delete. It disappears from every menu response but stays referenced by past orders.

Modifier group body:

```json
{
  "name": "Portion",
  "minSelect": 1,
  "maxSelect": 1,
  "modifiers": [
    { "name": "Full portion", "priceDeltaPaise": 0 },
    { "name": "Half portion", "priceDeltaPaise": -6000 }
  ]
}
```

`modifiers` replaces the group's modifiers wholesale. `maxSelect` below `minSelect` is rejected.

Any write that changes item names or availability rebuilds that restaurant's search index in the same transaction.

## Staff tables

All under `/api/staff/tables`. Bearer auth.

| Method | Path | Role | Body |
|---|---|---|---|
| GET | `/` | any | — |
| POST | `/` | owner | `{ label, seats }` |
| PATCH | `/:id` | owner | `{ label, seats }` |
| DELETE | `/:id` | owner | — |
| POST | `/:id/qr` | owner | — |

```json
{ "id": 14, "label": "T7", "seats": 4, "qrToken": "3kQ9pLm2XtVb7nRs1YwZeA", "status": "free" }
```

`POST /:id/qr` issues a new token and invalidates the old one immediately. Any printed code for that table stops working.

Labels are unique per restaurant; a duplicate returns `409 TABLE_LABEL_EXISTS`.

## POST /api/staff/uploads

Bearer auth, owner only. Returns a presigned S3 `PUT` URL.

```json
{ "purpose": "menu-item", "contentType": "image/png", "contentLength": 204800 }
```

```json
{
  "url": "https://bucket.s3.region.amazonaws.com/menu-item/1/9f2c...png?X-Amz-Signature=...",
  "key": "menu-item/1/9f2c1d84-....png",
  "expiresInSeconds": 300
}
```

`purpose` is `menu-item` or `restaurant-cover`. The key is generated server-side; clients cannot choose it. The content type and length are bound into the signature. Store the returned `key` on the item or restaurant after the upload succeeds.

Returns `503 UPLOADS_NOT_CONFIGURED` when `S3_BUCKET` and `S3_REGION` are unset.

## GET /api/tables/:qrToken

No auth. Resolves a table QR code to its restaurant, table and current session.

```json
{
  "restaurant": { "id": 29, "name": "Hyderabadi Handi", "slug": "hyderabadi-handi", "timezone": "Asia/Kolkata" },
  "table": { "id": 412, "label": "T7", "seats": 4, "status": "occupied" },
  "session": { "id": 5108, "openedAt": "2026-08-13T13:04:11.000Z" }
}
```

`session` is `null` when the table has no open session. A guest cannot open one; staff seat the table first. Rotating the token makes the old URL return `404`.

## GET /api/sessions/:id

No auth. The session with its table and restaurant.

## POST /api/sessions/:sessionId/orders

No auth beyond holding the session id. Requires an `Idempotency-Key` header of 8 to 80 characters. Rate limited to 40 orders per session per hour.

```json
{
  "items": [
    { "menuItemId": 4411, "quantity": 2, "note": "Less oil please", "modifierIds": [271, 284] }
  ]
}
```

Returns `201` with the created order, or `200` with the original order when the key has been seen before.

**The request carries no prices.** Any key matching `price`, `paise`, `amount`, `total`, `subtotal`, `tax` or `discount`, at any depth, returns `400 PRICE_NOT_ACCEPTED`. The server reads prices from the menu inside the creation transaction and snapshots them onto the order.

```json
{
  "id": 5104,
  "restaurantId": 29,
  "sessionId": 5108,
  "tableLabel": "T7",
  "status": "placed",
  "subtotalPaise": 64000,
  "taxPaise": 3200,
  "taxRateBps": 500,
  "totalPaise": 67200,
  "placedAt": "2026-08-13T13:09:44.000Z",
  "acceptedAt": null,
  "items": [
    {
      "id": 12841,
      "menuItemId": 4411,
      "itemName": "Chicken 65",
      "quantity": 2,
      "unitPricePaise": 26000,
      "note": "Less oil please",
      "modifiers": [
        { "modifierId": 271, "name": "Full portion", "priceDeltaPaise": 0 }
      ]
    }
  ]
}
```

`itemName` and `modifier.name` are snapshots. Renaming or repricing the menu afterwards does not rewrite this order.

Failures: `404 SESSION_NOT_FOUND`, `409 SESSION_CLOSED`, `404 MENU_ITEM_NOT_FOUND` for an item outside this restaurant, `409 MENU_ITEM_UNAVAILABLE`, `400 MODIFIER_NOT_ON_ITEM`, `400 MODIFIER_SELECTION_INVALID` when a group's `minSelect`/`maxSelect` bounds are broken or the modifiers would price a line below zero.

## GET /api/sessions/:sessionId/orders

No auth beyond the session id. Every order on the session, oldest first.

## POST /api/sessions/:sessionId/orders/:orderId/cancel

No auth beyond the session id. A guest may cancel only while the order is still `placed`; once the kitchen accepts it, this returns `403`.

## GET /api/sessions/:sessionId/bill

No auth beyond the session id. Every billable order on the session with the tax split out.

```json
{
  "sessionId": 5108,
  "orders": [],
  "subtotalPaise": 128000,
  "taxPaise": 6400,
  "cgstPaise": 3200,
  "sgstPaise": 3200,
  "totalPaise": 134400
}
```

Cancelled and rejected orders are excluded. `cgstPaise + sgstPaise` always equals `taxPaise`; an odd paise goes to SGST.

## POST /api/staff/sessions

Bearer auth, owner or waiter. Opens a session on a table: `{ "tableId": 412 }`.

Returns `409 SESSION_ALREADY_OPEN` if that table already has one. The database enforces this, not the application.

## POST /api/staff/sessions/:id/close

Bearer auth, owner or waiter.

Returns `409 SESSION_HAS_LIVE_ORDERS` while any order on the session is still `placed`, `accepted`, `preparing` or `ready`. Closing frees the table.

## GET /api/staff/orders

Bearer auth, any role. The live board: open orders grouped by table, plus today's three numbers in the restaurant's own timezone.

```json
{
  "tables": [
    { "tableLabel": "T7", "orders": [] }
  ],
  "today": { "revenuePaise": 4820000, "orderCount": 63, "medianPrepMinutes": 21 }
}
```

`medianPrepMinutes` is `null` when nothing has been prepared yet. Revenue counts served orders only.

## POST /api/staff/orders/:id/transition

Bearer auth. The role permitted depends on the transition.

```json
{ "to": "accepted", "reason": "Out of mutton" }
```

| From | To | Roles |
|---|---|---|
| `placed` | `accepted` | kitchen, owner |
| `placed` | `rejected` | kitchen, owner |
| `placed` | `cancelled` | guest, owner |
| `accepted` | `preparing` | kitchen, owner |
| `preparing` | `ready` | kitchen, owner |
| `ready` | `served` | waiter, owner |
| `accepted`, `preparing`, `ready` | `cancelled` | owner |

`served`, `rejected` and `cancelled` are terminal.

`reason` is required for `rejected`, and for `cancelled` when staff do it.

**Moving an order to the state it is already in returns `200` and changes nothing.** Kitchen tablets are socket-driven and double taps are normal; erroring on them would make the board worse for no safety gain.

A move that no edge allows returns `409`:

```json
{
  "error": {
    "code": "ORDER_TRANSITION_INVALID",
    "message": "An order cannot move from placed to ready",
    "details": { "from": "placed", "to": "ready", "allowed": ["accepted", "rejected", "cancelled"] }
  }
}
```

A move that is legal but not for the caller's role returns `403 FORBIDDEN`. The two are kept distinct so a client can tell "that cannot happen" from "you may not do that".

## Realtime

Socket.io on the same origin as the API.

Staff connect with `auth: { token }` carrying the access token and join `restaurant:{id}`. Guests connect with `auth: { sessionId }` and join `session:{id}`. A socket presenting neither, or an unusable token, joins nothing and receives nothing.

| Event | Room | Fired when |
|---|---|---|
| `order:placed` | restaurant, session | A guest places an order |
| `order:updated` | restaurant, session | An order changes status |
| `session:closed` | session | Staff close the session |

Payloads are the same order shape the REST endpoints return. Events are emitted only after the transaction commits. Clients should refetch on reconnect rather than assume nothing was missed.

## GET /api/sessions/:sessionId/assistant

No auth beyond the session id. Returns whether the assistant is configured and the recent turns.

```json
{
  "available": true,
  "data": [
    { "role": "user", "content": "something not too spicy" },
    { "role": "assistant", "content": "The dal makhani is mild..." }
  ]
}
```

`available` is `false` when `OPENAI_API_KEY` is unset. Clients must hide the assistant entirely in that case rather than showing a broken input.

## POST /api/sessions/:sessionId/assistant

No auth beyond the session id. Rate limited to 20 messages per session per hour. Returns `503 ASSISTANT_UNAVAILABLE` when no API key is configured; there is no fallback that imitates the model.

```json
{ "message": "something not too spicy, no dairy" }
```

Responds with `text/event-stream`. Each frame is one `data:` line holding a JSON object.

| `type` | Payload | Meaning |
|---|---|---|
| `token` | `value` | A fragment of the answer, append it |
| `proposal` | `proposal` | A suggested cart addition, render as a chip |
| `done` | — | The turn is finished |
| `error` | `code`, `message` | The turn failed; the stream still ends cleanly |

```
data: {"type":"token","value":"The dal makhani"}

data: {"type":"proposal","proposal":{"menuItemId":4411,"name":"Dal Makhani","quantity":1,"isVeg":true,"unitPricePaise":19000,"totalPaise":19000,"modifiers":[]}}

data: {"type":"done"}
```

**A proposal changes nothing.** The model cannot mutate the cart. The guest taps the chip, which runs the same local add as any other menu item, and the order is validated and priced by `POST /api/sessions/:sessionId/orders` exactly as usual. A stale proposal therefore fails at order time in exactly the way a stale manual add does.

The model is given the restaurant's available menu with ids, prices in paise, diet, spice level, allergens and modifier groups, plus the last 10 turns of the conversation. It has two tools:

- `search_menu(query, vegOnly?, maxSpiceLevel?, excludeAllergens?)` filters that menu server-side and returns at most 8 matches.
- `add_to_cart(menuItemId, quantity, modifierIds?)` validates the choice against the live menu and emits a proposal. An unknown dish, an unavailable dish, a modifier the dish does not offer, or a broken `minSelect`/`maxSelect` bound is refused and reported back to the model rather than shown to the guest.

Turns are persisted to `assistant_messages` and scoped to the session.
