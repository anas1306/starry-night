// Starting points for the place list. `zone` is the IANA time zone name.
export const PLACES = [
  { name: 'Charlottetown', lat: 46.238, lon: -63.131, zone: 'America/Halifax' },
  { name: 'Halifax', lat: 44.649, lon: -63.575, zone: 'America/Halifax' },
  { name: 'Toronto', lat: 43.653, lon: -79.383, zone: 'America/Toronto' },
  { name: 'Vancouver', lat: 49.283, lon: -123.121, zone: 'America/Vancouver' },
  { name: 'Yellowknife', lat: 62.454, lon: -114.372, zone: 'America/Yellowknife' },
  { name: 'New York', lat: 40.713, lon: -74.006, zone: 'America/New_York' },
  { name: 'Mexico City', lat: 19.433, lon: -99.133, zone: 'America/Mexico_City' },
  { name: 'Atacama Desert', lat: -23.0, lon: -67.75, zone: 'America/Santiago' },
  { name: 'London', lat: 51.507, lon: -0.128, zone: 'Europe/London' },
  { name: 'Tromsø', lat: 69.649, lon: 18.956, zone: 'Europe/Oslo' },
  { name: 'Cairo', lat: 30.044, lon: 31.236, zone: 'Africa/Cairo' },
  { name: 'Nairobi', lat: -1.286, lon: 36.817, zone: 'Africa/Nairobi' },
  { name: 'Cape Town', lat: -33.925, lon: 18.424, zone: 'Africa/Johannesburg' },
  { name: 'Dubai', lat: 25.205, lon: 55.271, zone: 'Asia/Dubai' },
  { name: 'Delhi', lat: 28.614, lon: 77.209, zone: 'Asia/Kolkata' },
  { name: 'Singapore', lat: 1.352, lon: 103.82, zone: 'Asia/Singapore' },
  { name: 'Tokyo', lat: 35.676, lon: 139.65, zone: 'Asia/Tokyo' },
  { name: 'Sydney', lat: -33.869, lon: 151.209, zone: 'Australia/Sydney' },
  { name: 'Auckland', lat: -36.849, lon: 174.763, zone: 'Pacific/Auckland' },
  { name: 'North Pole', lat: 90, lon: 0, zone: 'UTC' },
  { name: 'South Pole', lat: -90, lon: 0, zone: 'Antarctica/South_Pole' },
];

/** Reads "-63.1", "63.1 W" or "63,1° w" as degrees. NaN if it is not a number. */
export function parseAngle(text) {
  const m = /^([-−+]?)(\d+(?:[.,]\d*)?)\s*°?\s*([nsew]?)$/i.exec(text.trim());
  if (!m) return NaN;
  const flip = /[-−]/.test(m[1]) !== /[sw]/i.test(m[3]);
  return Number(m[2].replace(',', '.')) * (flip ? -1 : 1);
}

/**
 * A time zone for coordinates typed by hand. Finding the legal zone would need
 * a map of borders, so: use this computer's own zone when it is close enough,
 * otherwise whole hours from Greenwich, one for every 15 degrees of longitude.
 */
export function zoneFor(lon, date, own) {
  const hours = Math.round(lon / 15);
  const wall = new Date(date.toLocaleString('en-US', { timeZone: own }));
  const utc = new Date(date.toLocaleString('en-US', { timeZone: 'UTC' }));
  if (Math.abs((wall - utc) / 3600000 - lon / 15) <= 2) return own;
  return hours === 0 ? 'UTC' : `Etc/GMT${hours > 0 ? '-' : '+'}${Math.abs(hours)}`;
}
