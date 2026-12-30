// The guide on the left (at the bottom on a phone): what to look at tonight and what is
// coming up. It only builds the list. guide.js and events.js decide what is in it.

import { compass, inFists } from './guide.js';
import { clock, day } from './time.js';

const $ = (id) => document.getElementById(id);

function row(title, detail, onclick) {
  const li = document.createElement('li'), button = document.createElement('button');
  const name = document.createElement('strong'), small = document.createElement('small');
  name.textContent = title;
  small.textContent = detail;
  button.append(name, small);
  button.onclick = onclick;
  li.append(button);
  return li;
}

const shortDay = (date, zone) => day(date, zone).replace(/,? \d{4}$/, '');

/** `events` are { event, night }: `night` is the noon that begins the event's night. */
export function showGuide({ night, place, advice, events, isTonight, onSight, onEvent }) {
  $('guide-title').textContent = isTonight ? 'Tonight' : `Night of ${shortDay(night.start, place.zone)}`;
  $('guide-summary').textContent = advice.summary;
  $('guide-body').scrollTop = 0;
  $('guide-items').replaceChildren(...advice.items.map((i) => row(
    i.title, `${clock(i.time, place.zone)}, ${compass(i.az)}, ${inFists(i.alt)}`, () => onSight(i),
  )));
  $('guide-events').replaceChildren(...events.map(({ event, night: noon }) => row(
    event.title, +noon === +night.start && isTonight ? 'Tonight' : shortDay(noon, place.zone), () => onEvent(event),
  )));
}

export function foldGuide(open) {
  $('guide-body').hidden = !open;
  $('guide-fold').setAttribute('aria-expanded', String(open));
}
