# Security

The threat model, the decisions taken against it, and the risks knowingly left open.

## What is being protected

- **Tenant data.** A restaurant's menu, tables and orders must not be readable or writable by staff of another restaurant.
- **Bill integrity.** A guest must not be able to influence what they are charged.
- **Staff accounts.** Credentials and sessions for people who can change prices and void orders.

The guest surface is deliberately unauthenticated. Anyone can browse restaurants and menus; that data is public by intent.

## Transport and headers

`helmet` sets the standard header set. CORS is restricted to an explicit origin allowlist from `CORS_ORIGINS` and runs with `credentials: true` so the refresh cookie is usable from the web client and from nowhere else. JSON bodies are capped at 100 kB.

## Authentication

Access tokens are JWTs carrying `sub`, `restaurantId` and `role`, valid for 15 minutes. They are held in memory by the client and never written to `localStorage`, so an XSS payload cannot read a token out of storage after the fact.

Refresh tokens are 32 random bytes, delivered in an `httpOnly`, `SameSite=Lax` cookie scoped to `/api/auth`, and valid for 7 days. `secure` is set in production. Only the SHA-256 hash is stored, so a database read does not yield usable tokens.

Passwords are `bcrypt` at cost 12.

**Login is constant-time with respect to account existence.** When no account matches, the password is still compared against a fixed dummy hash before the request fails. Without this, an unknown email returns in a millisecond and a known email in a few hundred, which is a reliable account enumeration oracle. The response body and status are identical in both cases.

Login is scoped to a restaurant. `staff_users` is unique on `(restaurant_id, email)`, not on `email` alone, so the same address can work at two restaurants and the slug is required to disambiguate.

### Refresh rotation with reuse detection

Every refresh consumes its token and issues a new one. Tokens carry a `family_id` that survives rotation.

If a token that has already been consumed is presented again, that is evidence the token was captured — the legitimate client would have moved on to its successor. The whole family is revoked and the response is `401 REFRESH_TOKEN_REUSED`, forcing a fresh login. This bounds the value of a stolen refresh token: the attacker gets at most one rotation before either they or the real user trips the detector and both are logged out.

The event is logged at `warn` with the family and user id.

## Authorization

Roles are `owner`, `waiter` and `kitchen`, checked by `requireRole` at the route.

| Capability | owner | waiter | kitchen |
|---|---|---|---|
| Read menu and tables | yes | yes | yes |
| Toggle item availability | yes | no | yes |
| Menu and modifier writes | yes | no | no |
| Table writes and QR rotation | yes | no | no |
| Presigned uploads | yes | no | no |

**Cross-tenant isolation does not depend on the URL.** `restaurantId` is read from the verified access token and never from a path, query or body parameter. Every staff repository method takes it as its first argument and includes it in the `WHERE` clause, including single-row lookups by primary key. A request for another restaurant's item id therefore returns `404`, not `403`: from that tenant's perspective the row does not exist, and saying `403` would confirm that the id is real.

This is enforced by test, not by convention. `tests/staff.test.js` asserts that a token for one restaurant cannot read or mutate another's menu items, categories or tables, and cannot attach a new item to another restaurant's category.

## Injection

All queries are parameterized through `mysql2`. Nothing is interpolated into SQL, including sort direction — discovery has one fixed sort order rather than a user-supplied one, and any future sort field will map through an allowlist rather than reaching `ORDER BY` as text.

Fulltext search input has boolean-mode operators stripped before it reaches `AGAINST`, so a user cannot inject fulltext syntax or cause a query-level error with a stray `+` or `~`.

## Rate limiting

Fixed-window counters in Redis. Auth endpoints are limited to 10 requests per IP per 15 minutes, with `RateLimit-Limit`, `RateLimit-Remaining` and `Retry-After` on the response.

The limiter fails closed: if Redis is unreachable the request errors rather than passing through unlimited. For an auth endpoint an outage that silently disables brute-force protection is worse than an outage that is visible, and `/health` reports Redis separately so the cause is not a mystery.

Order creation is limited to 40 orders per session per hour, and the assistant to 20 messages per session per hour. The assistant limit is a cost control as much as an abuse control: every message spends tokens against the operator's API key.

## The guest surface

Guests are not authenticated. Two identifiers carry all the authority on that side: the table QR token, and the session id it resolves to.

Holding a session id lets you place orders on that session, read its orders, cancel your own `placed` orders, and read its bill. This is the same trust level as the QR code itself, and it is bounded deliberately:

- A guest cannot open a session. Staff seat the table, so an order has nowhere to go unless someone is actually sitting there.
- A guest cannot move an order past `cancelled`, and only while it is still `placed`.
- Session ids are sequential and therefore guessable. The mitigation is not secrecy — it is that a closed session accepts nothing, and an open session belongs to a table with people at it who will notice food they did not order. Sequential ids are a real weakness of this design and are recorded as such below.
- Guest sockets join `session:{id}` only. A guest cannot subscribe to a restaurant room, so one table never sees another's traffic. This is enforced in the socket handler and asserted by test.

**Order totals are never client-supplied.** A request body containing any price-shaped key is rejected with `400 PRICE_NOT_ACCEPTED` rather than ignored. Prices are read from the database inside the creation transaction and snapshotted onto the order, so a tampered client cannot influence a bill even by racing a menu edit.

Order creation requires an `Idempotency-Key`, which is a correctness control rather than a security one: guests place orders on flaky restaurant wifi and a retry after a timeout must not charge twice. The uniqueness is enforced by `UNIQUE(restaurant_id, idempotency_key)`, so two simultaneous retries cannot both win.

## QR tokens

Table QR tokens are 16 bytes from `crypto.randomBytes` rendered as 22 characters of base62. The encoding goes through a BigInt rather than a byte-wise modulo, because `byte % 62` is biased toward the first eight characters of the alphabet and throws away entropy for no reason.

Tokens are unique across all restaurants and rotatable from table management, which immediately invalidates printed codes.

**Residual risk, stated plainly: a QR token is not an authentication boundary.** Anyone holding the URL can act as a guest at that table, including someone who photographed the code on a previous visit or found it in a photo online. It is mitigated by rotation and by staff opening a session when guests are actually seated, so an order against a table with no open session has nowhere to go. It is not mitigated by secrecy of the token itself, and it should not be described as though it were.

The seeded QR tokens are generated from the deterministic seed RNG so that a reseed reproduces the same fixtures. They are demo values. Tokens created or rotated at runtime use `crypto.randomBytes`.

## Uploads

Uploads are presigned `PUT` URLs, valid for 5 minutes.

Object keys are generated server-side as `{purpose}/{restaurantId}/{uuid}.{ext}`; the client never supplies a key, so it cannot write outside its own prefix or overwrite another restaurant's object. The content type must be JPEG, PNG or WebP and the length is capped at 5 MB, both bound into the signature so the client cannot exceed what it asked for.

The bucket is private. Reads go through the application rather than public object URLs.

When `S3_BUCKET` and `S3_REGION` are unset the endpoint returns `503 UPLOADS_NOT_CONFIGURED`. The application runs fully without object storage.

## The AI assistant

Guest messages are untrusted text that reaches a language model. The model is treated as an untrusted caller in return.

**Nothing the model emits can change state.** Its only write-shaped tool, `add_to_cart`, returns a proposal that the guest must tap. The tap runs the ordinary cart path and the order is then priced and validated by the ordering transaction, which reads prices from the database and ignores anything the client sends. A prompt injection that convinces the model to offer a dish at one rupee produces a chip that, when tapped, is priced correctly by the server.

Tool arguments are validated against the live menu before a proposal exists, so the model cannot propose a dish from another restaurant, an unavailable dish, or a modifier combination the item does not offer.

The model is only ever given the menu of the restaurant the session belongs to, plus that session's own last ten turns. It has no access to other tables, other restaurants, order history, or staff data.

`OPENAI_API_KEY` is server-side only and never reaches the client. With no key the endpoint returns `503` and the UI hides the assistant.

Residual risks, stated plainly: a guest can make the model say something wrong or embarrassing about the food, and the allergen disclaimer is a mitigation rather than a guarantee. Allergen data is kitchen-entered and best-effort; the disclaimer appears in the system prompt and beside the assistant input, but a guest with a severe allergy who trusts a chatbot over staff is a real risk that this design reduces and does not eliminate.

## Error handling

Errors return `{ error: { code, message } }`. Stack traces are never serialised, and in production an unhandled error's message is replaced with a generic string so internal detail does not leak through a 500.

Every response carries `X-Request-Id`, and the same id appears on every log line for that request, so an error can be traced without the user pasting a stack trace.

## Known gaps

These are not solved and are not claimed to be:

- No account lockout after repeated failed logins beyond the shared per-IP limit. A distributed attempt across many addresses is not currently detected.
- No email verification or password reset flow. Staff accounts are provisioned directly.
- No audit log of staff actions. Menu and price changes are not attributed to a user.
- Refresh token families are revoked but never pruned; expired rows accumulate until a cleanup job exists.
- **Session ids are sequential integers.** Someone who guesses an open session id can order to that table and read its bill. The right fix is an opaque per-session token handed out by the QR resolution endpoint; it is not implemented.
- A guest socket can join any `session:{id}` room it names, with the same consequence and the same fix.
