const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

function offsetMinutes(timezone, at) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(at)
      .map((part) => [part.type, part.value]),
  );

  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );

  return (asUtc - at.getTime()) / MINUTE_MS;
}

export function currentDayBounds(timezone, now = new Date()) {
  const offset = offsetMinutes(timezone, now);
  const local = new Date(now.getTime() + offset * MINUTE_MS);

  const midnightUtc = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate(),
  );

  const from = new Date(midnightUtc - offset * MINUTE_MS);
  return { from, to: new Date(from.getTime() + DAY_MS) };
}

export function median(values) {
  if (values.length === 0) return null;

  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}
