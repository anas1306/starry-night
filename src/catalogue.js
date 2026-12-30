// Reads the data files made by tools/build_data.py and searches them.

import { SIGHTS } from './sights.js';

const NONE = -32768; // the file's marker for "no colour measured"

/**
 * stars.bin is a count followed by whole columns, brightest star first. Typed
 * arrays read those columns in place, so nothing is parsed and nothing copied.
 */
export function readStars(buffer) {
  const count = new Uint32Array(buffer, 0, 1)[0];
  let at = 4;
  const column = (Type, per = 1) => {
    const a = new Type(buffer, at, count * per);
    at += a.byteLength;
    return a;
  };
  const dist = column(Float32Array), hip = column(Uint32Array);
  const pos = column(Int16Array, 3), milliMag = column(Int16Array), milliBv = column(Int16Array);
  const mag = Float32Array.from(milliMag, (m) => m / 1000);
  return {
    count, dist, hip, pos, mag,
    bv: (i) => (milliBv[i] === NONE ? null : milliBv[i] / 1000),
    dir: (i) => [pos[3 * i] / 32767, pos[3 * i + 1] / 32767, pos[3 * i + 2] / 32767],
  };
}

const GREEK = {
  Alp: 'α alpha', Bet: 'β beta', Gam: 'γ gamma', Del: 'δ delta', Eps: 'ε epsilon', Zet: 'ζ zeta',
  Eta: 'η eta', The: 'θ theta', Iot: 'ι iota', Kap: 'κ kappa', Lam: 'λ lambda', Mu: 'μ mu',
  Nu: 'ν nu', Xi: 'ξ xi', Omi: 'ο omicron', Pi: 'π pi', Rho: 'ρ rho', Sig: 'σ sigma',
  Tau: 'τ tau', Ups: 'υ upsilon', Phi: 'φ phi', Chi: 'χ chi', Psi: 'ψ psi', Ome: 'ω omega',
};

export const PLANETS = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];

/** Lower case, no accents, single spaces: applied to names and to what is typed. */
const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');

/** Everything a person can search for or tap, as one list. */
export function buildCatalogue(stars, names, constellations, messier = []) {
  const genitive = Object.fromEntries(constellations.map((c) => [c.id, c.gen]));
  const conName = Object.fromEntries(constellations.map((c) => [c.id, c.name]));
  const list = PLANETS.map((name) => ({ kind: 'body', name, keys: [name.toLowerCase()] }));
  SIGHTS.forEach((s, order) => {
    const [ra, dec] = s.at.map((v) => v * Math.PI / 180);
    // Typed apostrophes are usually straight, so match with none at all.
    list.push({ ...s, kind: 'sight', order, keys: [plain(s.name), ...(s.other ?? [])], dir: [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)] });
  });
  for (const [id, common, other, type, mag, size, ra, dec] of messier) {
    const keys = [plain(id), plain(id.replace('M', 'messier ')), plain(common), plain(other)].filter(Boolean);
    const sight = list.find((o) => o.kind === 'sight' && o.messier === id);
    if (sight) { sight.keys.push(...keys); continue; } // the Pleiades and Andromeda are already sights
    const a = ra * Math.PI / 180, d = dec * Math.PI / 180;
    list.push({
      kind: 'deep', name: common || id, id, type, mag, size,
      keys,
      dir: [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)],
    });
  }
  const seen = new Set();
  for (const c of constellations) {
    if (seen.has(c.name)) continue; // Serpens is drawn in two halves
    seen.add(c.name);
    const [ra, dec] = c.at.map((v) => v * Math.PI / 180);
    list.push({
      kind: 'constellation', name: c.name, english: c.en, id: c.id,
      dir: [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)],
      keys: [plain(c.name), plain(c.en)],
    });
  }
  for (let index = 0; index < stars.count; index++) {
    const [proper, bayer, flamsteed, con, spectrum] = names[index];
    const of = genitive[con] ?? con;
    const [letter, number] = bayer.split('-');
    const [symbol, word] = (GREEK[letter] ?? '').split(' ');
    const keys = [];
    if (proper) keys.push(plain(proper));
    if (word) keys.push(plain(`${word} ${of}`));
    if (word && number) keys.push(plain(`${word} ${number} ${of}`));
    if (flamsteed) keys.push(plain(`${flamsteed} ${of}`));
    const hip = stars.hip[index];
    if (hip) keys.push(`hip ${hip}`);
    const formal = symbol ? `${symbol}${number ?? ''} ${of}` : flamsteed ? `${flamsteed} ${of}` : '';
    list.push({
      kind: 'star', index, name: proper || formal || (hip ? `HIP ${hip}` : 'Unnamed star'),
      proper, formal, hip, constellation: conName[con] ?? '', spectrum, keys, dir: stars.dir(index),
      mag: stars.mag[index], bv: stars.bv(index), dist: stars.dist[index] || null,
    });
  }
  return list;
}

/** Names that start with the text come first, then names that contain it. */
export function search(catalogue, text, limit = 8) {
  const q = plain(text);
  if (!q) return [];
  const exact = [], starts = [], inside = [];
  for (const o of catalogue) {
    if (o.keys.includes(q)) exact.push(o);
    else if (o.keys.some((k) => k.startsWith(q))) starts.push(o);
    else if (q.length > 2 && o.keys.some((k) => k.includes(q))) inside.push(o);
  }
  return [...exact, ...starts, ...inside].slice(0, limit);
}
