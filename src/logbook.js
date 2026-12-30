// Your logbook: what you looked at, when, with what, and your own words.
// It stays in this browser. Nothing is sent anywhere.

import { clock, day } from './time.js';

const KEY = 'starry-night-log';

export function readLog(store) {
  try { const list = JSON.parse(store.getItem(KEY)); return Array.isArray(list) ? list : []; } catch { return []; }
}

/** Newest first. Throws if the browser will not store it, so the page can say so. */
export function addEntry(store, entry) {
  const list = [entry, ...readLog(store)];
  store.setItem(KEY, JSON.stringify(list));
  return list;
}

export function removeEntry(store, index) {
  const list = readLog(store).filter((_, i) => i !== index);
  store.setItem(KEY, JSON.stringify(list));
  return list;
}

export const heading = (e) => `${day(new Date(e.time), e.zone)}, ${clock(new Date(e.time), e.zone)}, ${e.place}`;

export const asText = (list) => list.map((e) => [e.target, heading(e), `Seen with: ${e.tool}`, e.where, e.note].filter(Boolean).join('\n')).join('\n\n');
