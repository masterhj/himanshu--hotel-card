# Restaurant Controller

A restaurant discovery and dine-in ordering platform. Guests browse restaurants, scan a table QR to join that table's session, order from a digital menu with modifiers, and track the order to the bill. Staff work a live order board scoped to their own restaurant, manage the menu and tables, and see the day's numbers.

Two surfaces, one API: a public guest experience with no login for browsing, and an authenticated staff console with `owner`, `waiter` and `kitchen` roles.

## Screenshots

Discovery. Fulltext search runs over dish names as well as the restaurant, so "biryani" finds the kitchens that cook it.

![Restaurant discovery with search, cuisine, price and vegetarian filters](docs/screenshots/discovery.jpg)

A restaurant page, with the menu, the week's opening hours and guest reviews.

![Copper Pot Kitchen with its menu, opening hours and reviews](docs/screenshots/restaurant.jpg)

Ordering at a table after scanning its QR code. Modifier groups carry their own selection rules and the price updates as they are chosen.

![Adding a dish with portion, add-on and kitchen note options](docs/screenshots/table-order.jpg)

The staff order board, grouped by table. The buttons a member of staff sees depend on their role: this is the kitchen view, which can accept and reject but not serve.

![Staff order board showing today's numbers and open tickets by table](docs/screenshots/staff-board.jpg)

## Stack

| Layer | Choice |
|---|---|
| Web frontend | React 19, Vite, TypeScript, Bootstrap 5 with a custom SCSS theme |
| Guest mobile app | Expo SDK 57, React Native, React Navigation, standalone dependency tree |
| Client state | Context and `useReducer` for the cart, TanStack Query for server state |
| Realtime | Socket.io, staff scoped to their restaurant and guests to their table |
| Backend | Node.js 20, Express 5, JavaScript |
| Database | MySQL 8, raw `mysql2/promise`, no ORM |
| Migrations | Numbered `.sql` files, forward-only, checksummed |
| Cache | Redis 7 (`ioredis`) |
| Validation | `zod` at every route boundary and at boot |
| Logging | `pino`, structured JSON in production |
| Tests | Vitest + Supertest against a real MySQL schema |
| Local infra | Docker Compose (MySQL + Redis) |
| CI | GitHub Actions |

The AI menu assistant is optional: without an `OPENAI_API_KEY` the endpoint returns `503` and the web client hides it.

## Prerequisites

- Node.js 20.19 or newer
- Docker with Compose

## Setup

1. Clone the repository and install dependencies:
   ```
   npm install
   ```
2. Create your environment file:
   ```
   cp .env.example .env
   ```
3. Start MySQL and Redis:
   ```
   docker compose up -d
   ```
4. Create the schema and load seed data:
   ```
   npm run migrate
   npm run seed
   ```
5. Start the API:
   ```
   npm run dev
   ```
6. In a second terminal, start the web app:
   ```
   npm run dev:web
   ```

The API listens on `http://localhost:4000` and the web app on `http://localhost:5173`. The dev server proxies `/api` and `/socket.io` to the API, so no CORS setup is needed locally. `GET /health` reports the status and latency of both dependencies.

To try the guest flow, sign in as staff, open the Tables page, seat a table, and open the guest link shown on that table's card.

MySQL runs with `--innodb-ft-min-token-size=2` so that short search tokens are indexed. This is a server-level setting applied by Compose; if you point the app at your own MySQL instance you must set it yourself and restart the server, or fulltext search will silently ignore two-character tokens.

## Environment

| Variable | Default | Purpose |
|---|---|---|
| `NODE_ENV` | `development` | `development`, `test` or `production` |
| `PORT` | `4000` | API listen port |
| `LOG_LEVEL` | `info` | pino level, `silent` in tests |
| `DB_HOST` | `127.0.0.1` | MySQL host |
| `DB_PORT` | `3307` | MySQL port, mapped by Compose to avoid clashing with a local 3306 |
| `DB_USER` | `root` | MySQL user |
| `DB_PASSWORD` | `restaurant` | MySQL password |
| `DB_NAME` | `restaurant_controller` | Schema name, `restaurant_controller_test` under test |
| `DB_POOL_SIZE` | `10` | Connection pool size, recorded with any benchmark |
| `REDIS_PORT` | `6379` | Redis port published by Compose |
| `REDIS_URL` | `redis://127.0.0.1:6379` | Redis connection string |
| `JWT_SECRET` | — | Required, at least 32 characters |
| `ACCESS_TOKEN_TTL_MINUTES` | `15` | Access token lifetime |
| `REFRESH_TOKEN_TTL_DAYS` | `7` | Refresh cookie lifetime |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated origin allowlist |
| `TAX_RATE_BPS` | `500` | Tax in basis points, snapshotted onto each order |
| `CACHE_ENABLED` | `true` | Set `false` to bypass the Redis read caches, used for the benchmark baseline |
| `OPENAI_API_KEY` | — | Optional; without it the menu assistant returns `503` and the UI hides it |
| `S3_BUCKET` | — | Optional; uploads return `503` when unset |
| `S3_REGION` | — | Optional; required alongside `S3_BUCKET` |

Every variable is validated by zod at boot. The process exits with a field-level report rather than starting in a broken state.

## Guest mobile app

`mobile/` is a standalone Expo app with its own `package.json`, its own lockfile and its own dependency tree. It is deliberately **not** an npm workspace and shares no code with `web/`; see `docs/ARCHITECTURE.md` for why.

```
cd mobile
npm install
npm start
```

Scan the QR code with Expo Go. The app finds the API automatically from the Expo dev server's host, so a phone on the same network reaches your machine without configuration. Override it with `EXPO_PUBLIC_API_URL` if the API is somewhere else.

Four screens: scan a table code, browse the menu, review the cart, track orders. The scan screen also accepts a typed code, which is how you use it on a simulator with no camera.

## Staff accounts

The seed creates three accounts per restaurant, one per role, all with the password `password123`:

```
owner@<restaurant-slug>.test
waiter@<restaurant-slug>.test
kitchen@<restaurant-slug>.test
```

Login is scoped to a restaurant, so the slug is part of the request:

```
curl -X POST localhost:4000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"restaurantSlug":"kebab-kothi","email":"owner@kebab-kothi.test","password":"password123"}'
```

These are development fixtures. Do not deploy the seed to anything public.

## Scripts

| Script | Does |
|---|---|
| `npm run dev` | Start the API with `node --watch` |
| `npm run dev:web` | Start the Vite dev server |
| `npm start` | Start the API |
| `npm run migrate` | Apply pending migrations |
| `npm run seed` | Truncate and reseed, idempotent |
| `npm run build:web` | Type check and build the web bundle |
| `npm test` | Run the server and web test suites |
| `npm run lint` | Run eslint across the workspace |

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — layering, schema decisions and the reasoning behind the non-obvious ones
- [`docs/API.md`](docs/API.md) — every endpoint with auth, schemas and response shapes
- [`docs/BENCHMARKS.md`](docs/BENCHMARKS.md) — measured before and after numbers, the exact commands, and the query plans
- [`docs/SECURITY.md`](docs/SECURITY.md) — threat model, decisions and the residual risks
- [`BUILD.md`](BUILD.md) — the full specification this repository is built against
- [`CLAUDE.md`](CLAUDE.md) — working rules for anyone, human or agent, editing this codebase
