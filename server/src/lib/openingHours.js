const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function zonedNow(timezone, now) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);

  const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));

  return {
    day: WEEKDAYS.indexOf(lookup.weekday),
    seconds: Number(lookup.hour) * 3600 + Number(lookup.minute) * 60 + Number(lookup.second),
  };
}

function toSeconds(time) {
  const [hours, minutes, seconds] = time.split(':').map(Number);
  return hours * 3600 + minutes * 60 + seconds;
}

export function isOpenAt(hours, timezone, now = new Date()) {
  const { day, seconds } = zonedNow(timezone, now);
  const previousDay = (day + 6) % 7;

  return hours.some((slot) => {
    const opens = toSeconds(slot.opensAt);
    const closes = toSeconds(slot.closesAt);

    if (opens < closes) {
      return slot.dayOfWeek === day && seconds >= opens && seconds < closes;
    }

    return (
      (slot.dayOfWeek === day && seconds >= opens) ||
      (slot.dayOfWeek === previousDay && seconds < closes)
    );
  });
}
