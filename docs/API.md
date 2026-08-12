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
| `RESTAURANT_NOT_FOUND` | 404 | No active restaurant with that slug |
| `NOT_FOUND` | 404 | No route matched |
| `INTERNAL_ERROR` | 500 | Unhandled failure |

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
