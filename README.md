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

