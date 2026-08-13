const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

const HISTORY_DAYS = 30;
const TARGET_ORDERS = 5000;
const TARGET_REVIEWS = 2000;
const OPEN_SESSIONS = 40;

const LUNCH = { startHour: 12, spreadMinutes: 150 };
const DINNER = { startHour: 19, spreadMinutes: 210 };

const TERMINAL_MIX = [
  ...Array(88).fill('served'),
  ...Array(7).fill('cancelled'),
  ...Array(5).fill('rejected'),
];

const REVIEW_BODIES = {
  low: [
    'Waited forty minutes for a starter that arrived cold. The staff were apologetic but it did not save the evening.',
    'Portions have shrunk and the prices have not. Used to be my regular spot.',
    'Order came out wrong twice. Kitchen seems overwhelmed on weekends.',
    'The biryani was dry and there was barely any meat in it. Disappointing for the price.',
    'Table was sticky, cutlery was not clean, and nobody came to check on us.',
  ],
  middling: [
    'Food was decent, service was slow. Would come back on a quieter weekday.',
    'Good flavours but everything arrives at once, so half of it goes cold while you eat the rest.',
    'Reliable rather than exciting. Fine for a working lunch.',
    'Nice place, though the music is loud enough that you end up shouting across the table.',
    'The mains were better than the starters. Skip the soup and go straight to the curry.',
  ],
  high: [
    'The dum biryani is the real thing. Sealed handi, opened at the table, and worth the twenty minute wait.',
    'Been coming here for six years and the quality has not slipped once. The staff still remember our order.',
    'Best kebabs I have had outside of Lucknow. Ask for the extra sheermal.',
    'Everything arrived hot and in the right order, which sounds basic until you eat somewhere that cannot manage it.',
    'Took my parents here and they have not stopped talking about the ghee roast. Booking again next month.',
    'Genuinely spicy, and the kitchen does not water it down when you ask for it hot.',
    'Quiet room, unhurried service, and a short menu where everything is done properly.',
  ],
};

function pickBody(random, rating) {
  if (rating <= 2) return random.pick(REVIEW_BODIES.low);
  if (rating === 3) return random.pick(REVIEW_BODIES.middling);
  return random.pick(REVIEW_BODIES.high);
}

function ratingFor(random) {
  const roll = random.next();
  if (roll < 0.06) return random.int(1, 2);
  if (roll < 0.2) return 3;
  if (roll < 0.6) return 4;
  return 5;
}

function servicePeriodStart(random, dayStart) {
  const period = random.next() < 0.42 ? LUNCH : DINNER;
  const minutes = period.startHour * 60 + Math.floor(random.next() * period.spreadMinutes);
  return new Date(dayStart.getTime() + minutes * MINUTE_MS);
}

function dayWeight(random, dayIndex) {
  const weekday = new Date(Date.now() - dayIndex * DAY_MS).getUTCDay();
  const weekendLift = weekday === 0 || weekday === 5 || weekday === 6 ? 1.55 : 1;
  return weekendLift * (0.85 + random.next() * 0.3);
}

function buildLines(random, items, modifierOptionsByItem) {
  const lineCount = random.int(1, 4);
  const lines = [];

  for (let i = 0; i < lineCount; i += 1) {
    const item = random.pick(items);
    const groups = modifierOptionsByItem.get(item.id) ?? [];
    const chosen = [];

    for (const group of groups) {
      const picks = Math.min(group.minSelect, group.modifiers.length);
      for (let p = 0; p < picks; p += 1) {
        chosen.push(group.modifiers[Math.floor(random.next() * group.modifiers.length)]);
      }

      if (group.minSelect === 0 && group.modifiers.length > 0 && random.next() < 0.25) {
        chosen.push(group.modifiers[Math.floor(random.next() * group.modifiers.length)]);
      }
    }

    lines.push({
      menuItemId: item.id,
      itemName: item.name,
      quantity: random.next() < 0.78 ? 1 : random.int(2, 3),
      unitPricePaise: item.pricePaise,
      note: random.next() < 0.12 ? random.pick(['Less oil please', 'Extra spicy', 'No coriander', 'Serve last']) : null,
      modifiers: chosen,
    });
  }

  return lines;
}

function totalsFor(lines, taxRateBps) {
  const subtotalPaise = lines.reduce((sum, line) => {
    const delta = line.modifiers.reduce((inner, modifier) => inner + modifier.priceDeltaPaise, 0);
    return sum + line.quantity * (line.unitPricePaise + delta);
  }, 0);

  const taxPaise = Math.round((subtotalPaise * taxRateBps) / 10_000);
  return { subtotalPaise, taxPaise, totalPaise: subtotalPaise + taxPaise };
}

function timestampsFor(random, placedAt, status, lines) {
  const prepMinutes = Math.max(...lines.map(() => random.int(8, 32)));
  const acceptedAt = new Date(placedAt.getTime() + random.int(1, 4) * MINUTE_MS);

  if (status === 'rejected') {
    return { acceptedAt: null, preparingAt: null, readyAt: null, servedAt: null, cancelledAt: acceptedAt };
  }

  if (status === 'cancelled') {
    return { acceptedAt, preparingAt: null, readyAt: null, servedAt: null, cancelledAt: new Date(acceptedAt.getTime() + random.int(2, 9) * MINUTE_MS) };
  }

  const preparingAt = new Date(acceptedAt.getTime() + random.int(1, 3) * MINUTE_MS);
  const readyAt = new Date(preparingAt.getTime() + prepMinutes * MINUTE_MS);
  const servedAt = new Date(readyAt.getTime() + random.int(1, 6) * MINUTE_MS);

  return { acceptedAt, preparingAt, readyAt, servedAt, cancelledAt: null };
}

const OPEN_STATUSES = ['placed', 'accepted', 'preparing', 'ready'];

function openTimestamps(random, placedAt, status) {
  const stamps = {
    acceptedAt: null,
    preparingAt: null,
    readyAt: null,
    servedAt: null,
    cancelledAt: null,
  };

  const reached = OPEN_STATUSES.indexOf(status);
  if (reached >= 1) stamps.acceptedAt = new Date(placedAt.getTime() + random.int(1, 4) * MINUTE_MS);
  if (reached >= 2) {
    stamps.preparingAt = new Date(stamps.acceptedAt.getTime() + random.int(1, 3) * MINUTE_MS);
  }
  if (reached >= 3) {
    stamps.readyAt = new Date(stamps.preparingAt.getTime() + random.int(8, 25) * MINUTE_MS);
  }

  return stamps;
}

export function buildHistory(random, context) {
  const { restaurantIds, tablesByRestaurant, itemsByRestaurant, modifierOptionsByItem, taxRateBps } = context;

  const sessions = [];
  const orders = [];
  const reviews = [];

  const usable = restaurantIds.filter(
    (id) => (itemsByRestaurant.get(id) ?? []).length > 0 && (tablesByRestaurant.get(id) ?? []).length > 0,
  );

  const weights = Array.from({ length: HISTORY_DAYS }, (_, day) => dayWeight(random, day));
  const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);

  const midnightToday = new Date();
  midnightToday.setUTCHours(0, 0, 0, 0);

  for (let day = 0; day < HISTORY_DAYS; day += 1) {
    const dayStart = new Date(midnightToday.getTime() - (day + 1) * DAY_MS);
    const ordersToday = Math.round((TARGET_ORDERS * weights[day]) / weightTotal);

    for (let n = 0; n < ordersToday; n += 1) {
      const restaurantId = random.pick(usable);
      const table = random.pick(tablesByRestaurant.get(restaurantId));
      const items = itemsByRestaurant.get(restaurantId);

      const openedAt = servicePeriodStart(random, dayStart);
      const sessionKey = `s-${sessions.length}`;
      const lines = buildLines(random, items, modifierOptionsByItem);
      const status = random.pick(TERMINAL_MIX);
      const placedAt = new Date(openedAt.getTime() + random.int(3, 15) * MINUTE_MS);
      const stamps = timestampsFor(random, placedAt, status, lines);

      const lastStamp = stamps.servedAt ?? stamps.cancelledAt ?? placedAt;
      sessions.push({
        key: sessionKey,
        tableId: table.id,
        restaurantId,
        openedAt,
        closedAt: new Date(lastStamp.getTime() + random.int(5, 40) * MINUTE_MS),
      });

      orders.push({
        key: `seed-${orders.length}`,
        sessionKey,
        restaurantId,
        status,
        placedAt,
        ...stamps,
        cancellationReason:
          status === 'rejected' ? 'Kitchen could not take the order' : status === 'cancelled' ? 'Guest changed their mind' : null,
        ...totalsFor(lines, taxRateBps),
        taxRateBps,
        lines,
      });
    }
  }

  const reviewable = sessions.filter(() => random.next() < TARGET_REVIEWS / sessions.length);
  for (const session of reviewable.slice(0, TARGET_REVIEWS)) {
    const rating = ratingFor(random);
    reviews.push({
      sessionKey: session.key,
      restaurantId: session.restaurantId,
      rating,
      body: pickBody(random, rating),
      createdAt: new Date(session.closedAt.getTime() + random.int(5, 240) * MINUTE_MS),
    });
  }

  const openTables = new Set();
  for (const restaurantId of usable) {
    if (sessions.length === 0 || openTables.size >= OPEN_SESSIONS) break;

    const table = random.pick(tablesByRestaurant.get(restaurantId));
    if (openTables.has(table.id)) continue;
    openTables.add(table.id);

    const sessionKey = `open-${table.id}`;
    const openedAt = new Date(Date.now() - random.int(10, 90) * MINUTE_MS);

    sessions.push({ key: sessionKey, tableId: table.id, restaurantId, openedAt, closedAt: null });

    for (let n = 0; n < random.int(1, 3); n += 1) {
      const lines = buildLines(random, itemsByRestaurant.get(restaurantId), modifierOptionsByItem);
      const status = random.pick(OPEN_STATUSES);
      const placedAt = new Date(openedAt.getTime() + random.int(2, 20) * MINUTE_MS);

      orders.push({
        key: `seed-open-${orders.length}`,
        sessionKey,
        restaurantId,
        status,
        placedAt,
        ...openTimestamps(random, placedAt, status),
        cancellationReason: null,
        ...totalsFor(lines, taxRateBps),
        taxRateBps,
        lines,
      });
    }
  }

  return { sessions, orders, reviews, openTableIds: [...openTables] };
}
