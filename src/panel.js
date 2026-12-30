// The panels on the page: the guide on the left, the details card, and the View
// panel's switches. They only show what they are given. guide.js, details.js and
// views.js decide what is in them.

import { compass, inFists } from './guide.js';
import { clock, day } from './time.js';
import { matchingView, SLIDERS, SWITCHES, VIEWS } from './views.js';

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

function fillFacts(list, facts) {
  list.replaceChildren(...facts.map(([label, text]) => {
    const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = label;
    dd.textContent = text;
    row.append(dt, dd);
    return row;
  }));
}

export function showCard({ name, kind, where, about, facts, more, now, source, link }) {
  for (const [id, text] of Object.entries({ name, kind, where, about, now, source })) $(`card-${id}`).textContent = text;
  fillFacts($('card-facts'), facts);
  fillFacts($('card-more-facts'), more);
  $('card-link').hidden = !link;
  if (link) $('card-link').href = link;
}

function make(tag, props, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

/** Builds the View panel once. showSwitches() then keeps it true to the settings. */
export function buildSwitches({ onView, onSwitch, onSlide, onReset }) {
  $('views').append(...VIEWS.map((view) => make('button', { onclick: () => onView(view), title: view.about }, view.name)));
  $('switches').append(...SWITCHES.map(({ title, items }) => make('fieldset', {}, make('legend', {}, title), ...items.map(([key, label]) => {
    const box = make('input', { type: 'checkbox', id: `show-${key}`, onchange: () => onSwitch(key, box.checked) });
    return make('label', {}, box, label);
  }))));
  $('sliders').append(...SLIDERS.map(([key, label, min, max, step]) => {
    const slider = make('input', { type: 'range', id: `tune-${key}`, min, max, step, oninput: () => onSlide(key, Number(slider.value)) });
    return make('label', {}, label, slider);
  }));
  $('reset').onclick = onReset;
}

export function showSwitches(show, tune) {
  for (const [key, on] of Object.entries(show)) $(`show-${key}`).checked = on;
  for (const [key, value] of Object.entries(tune)) $(`tune-${key}`).value = value;
  const current = matchingView(show);
  [...$('views').children].forEach((button, i) => button.setAttribute('aria-pressed', String(VIEWS[i] === current)));
}
