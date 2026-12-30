# Starry Night: spec

Status on 30 December 2026: slices 1 to 1d are built and live. No new features
until the code is tidied and understood (section 8). Anything marked
(proposed) was Claude's choice and is waiting for the owner's yes, even if it is built.

## 1. Goal

Be the astronomer for a night. You stand in a dark field under the real sky,
with telescopes, and there is something real to work out.

It is for people who love the stars and wish they could do more than look. Sky
viewers exist, and so do sites full of real data. The point here is the
experience of doing the work, not a list of features. The work is always
optional: you can ignore it and just look up.

## 2. Users

- People who love the stars and wish they could do more.
- Anyone who wants a good-looking, accurate sky in a browser tab.
- Later: anyone on PEI deciding whether tonight is worth the drive.
- People looking at the project as portfolio work.

## 3. Scope

| Slice | Requirements | State |
| --- | --- | --- |
| 1, the sky | R1 to R8 | built |
| 1b, tonight and events | R18 to R23 | built |
| 1c, your controls | R24 to R28 | built |
| 1d, your field | F1 to F7 | built |
| Everywhere | R16, R17, R29 | R29 built; R16 and R17 not yet checked on a real phone |
| 2, one real mystery | to be written before it is built | next, after section 8 |
| Later: where to go tonight | R9 to R12 | parked |
| Later: star types | R13 to R15 | parked |

`docs/SPEC-observatory-draft.md` holds the ideas for slice 2 and beyond. It is a
draft, not approved.

Out for now: accounts, telescope control, satellites, deep-sky photographs,
app store releases, and pointing the phone at the sky. The last one is the
best reason to make a phone app later, so nothing here should block it.

## 4. Data

| Data | Source | Notes |
| --- | --- | --- |
| Stars | HYG v4.1 | position, brightness, colour, distance, spectral type; CC BY-SA |
| Constellation lines, names, Milky Way outline | d3-celestial | BSD-3 |
| Sun, Moon, planets | astronomy-engine | computed in the browser; MIT |
| Moon's seas and named craters | rounded published positions, typed into `src/moonmap.js` | painted by us; the smallest craters are invented |
| Meteor showers | International Meteor Organization, 2027 calendar | peak position of the Sun, so it works for any year |
| Online search | Wikidata | public domain (CC0), no key, callable from a browser; SIMBAD refuses calls from web pages |
| Light pollution | David Lorenz's atlas | parked; check reuse terms before publishing |
| Cloud forecast | Open-Meteo | parked; free, no key, non-commercial |

No personal data is collected. Location stays in the browser. An online search
sends only the typed name to Wikidata.

## 5. Requirements

Slice 1, the sky

- R1. Show every star down to magnitude 7 in its correct position for a given
  place and time, sized by brightness and tinted by its real colour.
- R2. Look around by dragging, zoom by wheel or pinch, or do both by keyboard.
- R3. Show the Sun, Moon and naked-eye planets in the right place, with the
  Moon's correct phase.
- R4. Change the time: jump, step, play it fast, and return to now.
- R5. Change the place: presets, or any latitude and longitude.
- R6. Tap an object to see its name, brightness, distance and rise/set times.
- R7. Search by name and turn to face the result.
- R8. The sky looks like the hour: daylight, twilight, dark, with stars
  appearing as the Sun sinks. (proposed) Constellation lines can be turned off,
  and a red mode protects night vision.

Later, where to go tonight (parked)

- R9. A PEI map showing light pollution from measured data.
- R10. Score each spot for tonight from light pollution, moonlight and cloud,
  and show how each one affected the score.
- R11. Say the best hours, not only the best place.
- R12. Choosing a spot changes the sky to match how many stars it would show.

Later, star types (parked)

- R13. A small model predicts a star's type from its colour and brightness,
  trained on part of HYG and scored on stars it never saw.
- R14. Tapping a star shows the prediction beside the catalogue's answer.
- R15. Change a star's colour and brightness and watch the type change.

Slice 1b, tonight and events

Feedback on slice 1: it looked good but did not say what to do, and the January 3
meteor shower was missing.

- R18. The app opens with a short guide to the chosen night: is it worth going
  out, and the few best things to see, in plain words, with when and which way
  to look. Choosing one takes the sky there and explains what you are seeing.
- R19. Show astronomical events for that night and the next three months:
  major meteor showers, eclipses visible from the place, full and new Moon,
  planets at their best, planets passing close, solstices and equinoxes.
  Choosing one jumps to it.
- R22. Search the built-in list first: the Sun, Moon, planets, Pluto, 41,000
  stars, constellations, Messier objects and famous sights, all offline. If
  nothing matches, offer to look the name up online. If the name itself holds a
  position, as survey names like "ZTF J203349.8+322901.1" do, use it when the
  online answer has none or there is no connection. Nothing typed leaves the
  browser until the person asks for the online search.
- R23. Every object says what it takes to see it: eyes, binoculars or a telescope.
- R20. During a meteor shower, draw meteors streaking away from the shower's
  true centre, at a rate that follows the real one. When the shower is
  selected they are sped up, and the card says so.
- R21. Give a meteor rate for this place and hour, not the headline figure,
  which assumes a perfect sky with the shower's centre overhead.

Slice 1c, your controls

Feedback on slice 1b: switches for everything, named views, more detail, and
selecting a star should track it.

- R24. Selecting something tracks it: it stays in the middle while the sky
  turns, exactly, at any speed. Below the horizon the ground turns to glass, so
  it can still be followed. Dragging or an arrow key lets go; a button on the
  card takes hold again. Zooming does not let go.
- R25. Every layer has its own switch: each kind of name, each kind of line,
  the landscape, the Milky Way, planets, galaxies, meteors, twinkling, daylight.
- R26. Named views set many switches at once: Stargazer, Cinematic, Physicist,
  Constellations, Just stars. Changing one switch afterwards is allowed. Red
  light is separate, so no view ever switches it off and spoils night vision.
- R27. Full screen, and a way to hide every control and bring them back.
  Advanced settings: star size, star colour, and how faint the stars go.
- R28. The card gives everything the data supports: where it is in the sky, its
  highest point, its real size and light output, how long its light has
  travelled, and what its type means. Estimates say "about".

Slice 1d, your field

Feedback on slice 1b: a place to move around in, with tools, where objectives can
be ignored at any moment.

- F1. You stand in a dark field and walk: WASD or by clicking the ground.
  Walls, tables and telescopes stop you, and you slide along them.
- F2. Things to use: a telescope, binoculars, a logbook, a red lantern, a
  reclining chair, and an observatory with a bigger telescope. Click one, near
  or far, and you walk there and use it. E uses whatever is in reach.
- F3. The observatory hides the sky, except through the door and the slit in
  its dome. The slit turns to face what the telescope points at.
- F4. At an eyepiece you see a round, magnified view that stays on the thing
  you selected. E, Escape or Step back leaves.
- F5. Close up, planets are discs with their true size, tilt and phase, Saturn
  has its rings, Jupiter its four big moons where they really are, and the Moon
  its seas and largest craters.
- F6. The logbook keeps what you looked at, when, where, with what, and your
  note. It stays in this browser and can be saved as a text file.
- F7. Nothing is ever compulsory. Looking around, searching, selecting, time
  and place work the same wherever you stand, and the field can be switched off.

Everywhere

- R16. Smooth: 60 frames a second on a recent phone, never below 30.
- R17. Works at 360 px wide, by touch, and by keyboard.
- R29. The page credits its data and code where a visitor can find them. The
  star catalogue's licence requires it.

## 6. Edge cases

- Object that never rises or never sets at this latitude: say so.
- Object below the horizon when searched: turn to it and say when it rises.
- The poles, the date line, and southern latitudes.
- Place in another time zone: show that place's local time, and name the zone.
  (proposed) Typed coordinates use whole hours from Greenwich by longitude,
  unless this computer's own zone is within two hours of that.
- No WebGL: say what is wrong, not a blank page.
- Online search fails, finds nothing, or finds something that is not in the sky: say which.
- Browser storage full or blocked: say the note was not kept; never lose it silently.
- Telescope asked to look at something below the horizon: say so.
- Cloud forecast unavailable: score without it and say so. Never guess.
- Stars with no measured distance or colour: say "not measured".

## 7. Done means

Ticked only when there is proof.

Slice 1

- [x] Positions of 5 bright stars, the Moon and 2 planets agree with an independent
  source to within 0.1 degree, at 2 places and 2 dates. (`test/astro.test.js`)
- [ ] Every edge case above that touches slice 1 has a test or a screenshot.
- [ ] The owner has opened it on a phone.

Slice 1b

- [x] The Quadrantid peak agrees with the IMO's published time to within 30
  minutes, and planet dates agree with JPL's ephemeris to within a day.
  (`test/events.test.js`)
- [ ] Someone who has never seen the app can say, within a minute, one thing to
  look at tonight and which way to face. Test this on three friends, one on a phone.

Slice 1d

- [ ] The field runs at 30 frames a second or better on the owner's PC and a phone.

## 8. Before anything new

1. Every change reaches `main` through a pull request with passing tests
   and a fresh review against this spec.
2. `src/main.js` is split into small modules, one pull request each, with no
   change in what the app does. Each part gets a test before it moves.
3. The owner can explain each part before the next one starts.
4. Three friends have used the app, and what confused them is written down.
