// Dates are plain JavaScript Dates (moments in UTC). These helpers show and
// read them in the chosen place's own time zone.

const partsFormat = new Map();

function parts(date, zone) {
  if (!partsFormat.has(zone)) {
    partsFormat.set(zone, new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }));
  }
  const p = {};
  for (const { type, value } of partsFormat.get(zone).formatToParts(date)) p[type] = value;
  return p;
}

/** How far the zone is ahead of UTC at this moment, in milliseconds. */
function offset(date, zone) {
  const p = parts(date, zone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date / 1000) * 1000;
}

/** Text for an <input type="datetime-local">. */
export function toLocalInput(date, zone) {
  const p = parts(date, zone);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** Reads that text back as a moment in time, or null if it is not a date. */
export function fromLocalInput(text, zone) {
  const asUtc = Date.parse(`${text}Z`);
  if (Number.isNaN(asUtc)) return null;
  // The offset depends on the answer, so guess once and correct once.
  const guess = asUtc - offset(new Date(asUtc), zone);
  return new Date(asUtc - offset(new Date(guess), zone));
}

export const clock = (date, zone) =>
  date.toLocaleTimeString('en-CA', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).replace(/\s?([ap])\.?m\.?/i, ' $1m');

export const day = (date, zone) =>
  date.toLocaleDateString('en-CA', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

export const zoneName = (date, zone) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: zone, timeZoneName: 'short' })
    .formatToParts(date).find((p) => p.type === 'timeZoneName').value;

/**
 * The local noons either side of this moment: the ends of the night strip.
 * Usually 24 hours apart, but 23 or 25 when the clocks change.
 */
export function noonsAround(date, zone) {
  const noon = (d) => fromLocalInput(`${toLocalInput(d, zone).slice(0, 10)}T12:00`, zone);
  const today = noon(date);
  return today <= date ? [today, noon(new Date(+today + 86400000))] : [noon(new Date(today - 86400000)), today];
}
