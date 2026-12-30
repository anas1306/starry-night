// Finds things the built-in list does not have, by asking Wikidata. Called
// only when the person chooses to search online; it sends the typed name and
// nothing else. (SIMBAD, the astronomers' own database, refuses requests that
// come from web pages.)

const API = 'https://www.wikidata.org/w/api.php?format=json&origin=*&';

// Wikidata names everything with a code. These are the ones we read.
const RA = 'P6257', DEC = 'P6258', DISTANCE = 'P2583', PARALLAX = 'P2214', MAGNITUDE = 'P1215', SPECTRUM = 'P215';
const BAND = 'P1227', VISUAL = 'Q4892529'; // brightness as the eye sees it, not in infrared
const DEGREE = 'Q28390', MILLIARCSECOND = 'Q21500224';
const LIGHT_YEARS = { Q531: 1, Q12129: 3.26156, Q11929860: 3261.56 }; // light-year, parsec, kiloparsec

const direction = ([ra, dec]) => {
  const a = ra * Math.PI / 180, d = dec * Math.PI / 180;
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
};

/**
 * Survey names often are positions: J203349.8+322901.1 means 20h 33m 49.8s,
 * +32 deg 29' 01.1". Returns [RA, Dec] in degrees, or null.
 */
export function positionInName(text) {
  const m = /J(\d{4,})(\.\d+)?([+\-−])(\d{4,})(\.\d+)?/i.exec(text.replace(/\s+/g, ''));
  if (!m) return null;
  const read = (digits, fraction = '') => {
    // After hours and minutes come seconds; extra digits are its decimals.
    if (digits.length === 4) return [Number(digits.slice(0, 2)), Number(digits.slice(2, 4) + fraction), 0]; // 0534.5 is minutes
    const seconds = digits.slice(4, 6), rest = digits.slice(6);
    return [Number(digits.slice(0, 2)), Number(digits.slice(2, 4)), Number(`${seconds}${rest ? `.${rest}` : fraction}`)];
  };
  const [h, hm, hs] = read(m[1], m[2]), [d, dm, ds] = read(m[4], m[5]);
  if (h > 23 || d > 90 || [hm, hs, dm, ds].some((v) => v >= 60)) return null;
  return [15 * (h + hm / 60 + hs / 3600), (m[3] === '+' ? 1 : -1) * (d + dm / 60 + ds / 3600)];
}

const same = (a, b) => a?.replace(/\W/g, '').toLowerCase() === b.replace(/\W/g, '').toLowerCase();

function readEntity(entity, typed, spare) {
  const text = (o) => (o?.en ?? o?.mul)?.value;
  const values = (code) => (entity.claims?.[code] ?? []).filter((c) => c.mainsnak?.datavalue);
  const quantity = (claim) => ({ number: Number(claim.mainsnak.datavalue.value.amount), unit: claim.mainsnak.datavalue.value.unit.split('/').pop() });
  const first = (code) => (values(code).length ? quantity(values(code)[0]) : null);
  const ra = first(RA), dec = first(DEC);
  const at = ra?.unit === DEGREE && dec?.unit === DEGREE ? [ra.number, dec.number]
    // Lend the name's position only to the very thing that was typed, not to a paper about it.
    : same(text(entity.labels), typed) ? spare : null;
  if (!at) return null;

  const far = first(DISTANCE), parallax = first(PARALLAX);
  let dist = null;
  if (far && LIGHT_YEARS[far.unit]) dist = far.number * LIGHT_YEARS[far.unit];
  else if (parallax?.unit === MILLIARCSECOND && parallax.number > 0) dist = 3261.56 / parallax.number;
  const visual = values(MAGNITUDE).find((c) => c.qualifiers?.[BAND]?.some((q) => q.datavalue?.value?.id === VISUAL));
  const about = text(entity.descriptions);
  return {
    kind: 'online', name: text(entity.labels), dir: direction(at), mag: visual ? quantity(visual).number : null, dist,
    spectrum: values(SPECTRUM)[0]?.mainsnak.datavalue.value ?? '',
    about: about ? `${about[0].toUpperCase()}${about.slice(1)}.` : '', source: 'Wikidata',
  };
}

/** Answers { object } or { problem: 'none' | 'offline' }. `get` is fetch, or a stand-in for tests. */
export async function lookUp(name, get = fetch) {
  const spare = positionInName(name);
  const fromName = spare && { kind: 'online', name: name.trim(), dir: direction(spare), mag: null, dist: null, spectrum: '', about: '', source: 'the position in its name' };
  const ask = async (query) => {
    const answer = await get(API + new URLSearchParams(query), { signal: AbortSignal.timeout(10000) });
    if (!answer.ok) throw new Error(`Wikidata answered ${answer.status}`);
    const data = await answer.json();
    if (data.error) throw new Error(`Wikidata: ${data.error.code}`); // it reports trouble with a normal status
    return data;
  };
  try {
    const { search } = await ask({ action: 'wbsearchentities', type: 'item', limit: 5, language: 'en', uselang: 'en', search: name.trim() });
    if (search?.length) {
      const { entities } = await ask({ action: 'wbgetentities', props: 'claims|labels|descriptions', languages: 'en|mul', ids: search.map((s) => s.id).join('|') });
      for (const { id } of search) { // best match first
        const object = readEntity(entities[id], name, spare);
        if (object) return { object: { ...object, name: object.name ?? name.trim() } };
      }
    }
    return fromName ? { object: fromName } : { problem: 'none' };
  } catch {
    return fromName ? { object: fromName } : { problem: 'offline' };
  }
}
