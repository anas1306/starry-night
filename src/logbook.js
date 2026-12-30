// Your logbook: what you looked at, when, with what, and your own words.
// It stays in this browser. Nothing is sent anywhere.

import { clock, day } from './time.js';

const KEY = 'starry-night-log';

/** What is stored: the pages that can be read, and the raw text if any of it cannot. */
function open(store) {
  let raw = null;
  try {
    raw = store.getItem(KEY);
    const all = raw ? JSON.parse(raw) : [], list = all.filter(readable);
    return { list, damaged: list.length < all.length ? raw : null };
  } catch { return { list: [], damaged: raw }; }
}
function readable(e) {
  try { return typeof e.id === 'string' && typeof e.target === 'string' && Boolean(heading(e)); } catch { return false; }
}

export const readLog = (store) => open(store).list;
export const isDamaged = (store) => open(store).damaged !== null;

/** Saves the pages. Anything unreadable is first set aside under its own name, never written over. */
function keep(store, list, damaged) {
  if (damaged !== null) store.setItem(`${KEY}-damaged-${Date.now()}`, damaged);
  store.setItem(KEY, JSON.stringify(list));
  return list;
}

/** Newest first. Throws if the browser will not store it, so the page can say so. */
export function addEntry(store, entry) {
  const { list, damaged } = open(store), id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return keep(store, [{ id, ...entry }, ...list], damaged);
}

/** By id, not position: another tab may have added a page since this list was drawn. */
export function removeEntry(store, id) {
  const { list, damaged } = open(store);
  return keep(store, list.filter((e) => e.id !== id), damaged);
}

export const heading = (e) => `${day(new Date(e.time), e.zone)}, ${clock(new Date(e.time), e.zone)}, ${e.place}`;

export const asText = (list) => list.map((e) => [e.target, heading(e), `Seen with: ${e.tool}`, e.where, e.note].filter(Boolean).join('\n')).join('\n\n');
