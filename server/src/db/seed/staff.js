export const SEED_PASSWORD = 'password123';

const FIRST_NAMES = [
  'Aarav', 'Priya', 'Rohan', 'Meera', 'Vikram', 'Ananya', 'Karthik', 'Divya',
  'Imran', 'Sneha', 'Rahul', 'Fatima', 'Joseph', 'Lakshmi', 'Sameer', 'Nisha',
];

const LAST_NAMES = [
  'Sharma', 'Iyer', 'Nair', 'Reddy', 'Patel', 'Bose', 'Khan', 'Menon',
  'Gupta', 'Rao', 'Desai', 'Fernandes', 'Singh', 'Pillai', 'Joshi', 'Mehta',
];

const ROLES = ['owner', 'waiter', 'kitchen'];

const SEAT_OPTIONS = [2, 2, 4, 4, 4, 6, 8];

const QR_TOKEN_LENGTH = 22;

export function buildStaffRows(random, restaurantIdBySlug, passwordHash) {
  const rows = [];

  for (const [slug, restaurantId] of restaurantIdBySlug) {
    for (const role of ROLES) {
      const name = `${random.pick(FIRST_NAMES)} ${random.pick(LAST_NAMES)}`;
      rows.push([restaurantId, name, `${role}@${slug}.test`, passwordHash, role]);
    }
  }

  return rows;
}

export function buildTableRows(random, restaurantIdBySlug) {
  const rows = [];

  for (const restaurantId of restaurantIdBySlug.values()) {
    const tableCount = random.int(8, 14);

    for (let number = 1; number <= tableCount; number += 1) {
      rows.push([
        restaurantId,
        `T${number}`,
        random.pick(SEAT_OPTIONS),
        random.token(QR_TOKEN_LENGTH),
      ]);
    }
  }

  return rows;
}
