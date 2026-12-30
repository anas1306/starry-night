// The switches in the View panel, and the named views that set many at once.
// Plain data: panel.js draws it, main.js keeps the current values in state.show.

export const SWITCHES = [
  { title: 'Names', items: [
    ['starNames', 'Stars'], ['planetNames', 'Sun, Moon and planets'], ['figureNames', 'Constellations'],
    ['deepNames', 'Galaxies and nebulae'], ['compass', 'Compass points'], ['numbers', 'Brightness and type'],
  ] },
  { title: 'Lines', items: [
    ['lines', 'Constellation lines'], ['ecliptic', 'Path of the Sun and planets'],
    ['altaz', 'Height and direction grid'], ['radec', 'Star map grid'],
  ] },
  { title: 'In the sky', items: [
    ['planets', 'Sun, Moon and planets'], ['milky', 'Milky Way'], ['deep', 'Galaxies and nebulae'],
    ['meteors', 'Meteors'], ['twinkle', 'Twinkling'], ['daylight', 'Daylight and moonlight'],
  ] },
  { title: 'Around you', items: [['ground', 'Landscape'], ['field', 'Your field and tools'], ['red', 'Red light for night vision']] },
];

const SKY = ['planets', 'milky', 'deep', 'meteors', 'twinkle', 'daylight', 'ground', 'field'];

/** `on` lists the switches a view turns on. Everything else goes off, except red light. */
export const VIEWS = [
  { name: 'Stargazer', about: 'The sky with names and figures', on: [...SKY, 'starNames', 'planetNames', 'figureNames', 'compass', 'lines'] },
  { name: 'Cinematic', about: 'No controls, and no words until you pick something', on: SKY, bare: true },
  { name: 'Physicist', about: 'Grids, numbers and types, through the ground', on: ['planets', 'milky', 'deep', 'starNames', 'planetNames', 'figureNames', 'deepNames', 'compass', 'numbers', 'lines', 'ecliptic', 'radec'] },
  { name: 'Constellations', about: 'Figures and their names', on: [...SKY, 'figureNames', 'lines'] },
  { name: 'Just stars', about: 'Nothing else at all', on: ['twinkle'] },
];

const KEYS = SWITCHES.flatMap((group) => group.items.map(([key]) => key));

/** The switches after choosing a view. */
export const viewSettings = (view, now) => Object.fromEntries(KEYS.map((k) => [k, k === 'red' ? now.red : view.on.includes(k)]));

/** The named view these switches add up to, if any. */
export const matchingView = (show) => VIEWS.find((v) => KEYS.every((k) => k === 'red' || show[k] === v.on.includes(k)));

export const DEFAULTS = viewSettings(VIEWS[0], { red: false });

/** Advanced sliders: key, label, lowest, highest, step, usual value. */
export const SLIDERS = [
  ['size', 'Star size', 0.5, 2.5, 0.1, 1],
  ['tint', 'Star colour', 0, 2, 0.1, 1],
  ['faint', 'Fainter stars', -4, 2, 0.25, 0],
];
export const TUNING = Object.fromEntries(SLIDERS.map(([key, , , , , usual]) => [key, usual]));
