# Starry Night: spec

Status: draft 1, waiting for approval. Requirements marked (proposed) are suggestions.

## 1. Goal

One web app that answers three questions without switching tools:
what is above me, where should I go to see it, and what kind of star is that?
Most tools do one of these. The point here is that they share one sky: pick a
darker spot on the map and the sky changes to what you would see from there.

## 2. Users

- Anyone on PEI deciding whether tonight is worth the drive.
- Anyone anywhere who wants a good-looking, accurate sky in a browser tab.
- People looking at the project as portfolio work.

## 3. Scope

In, one slice at a time:

- Slice 1, the sky: R1 to R8
- Slice 2, where to go tonight: R9 to R12
- Slice 3, star types: R13 to R15

Out for now: accounts, telescope control, satellites, deep-sky photographs,
app store releases, and pointing the phone at the sky. The last one is the
best reason to make a phone app later, so nothing here should block it.

## 4. Data

| Data | Source | Notes |
| --- | --- | --- |
| Stars | HYG v4.1 | position, brightness, colour, distance, spectral type; CC BY-SA |
| Constellation lines, names, Milky Way outline | d3-celestial | BSD-3 |
| Sun, Moon, planets | astronomy-engine | computed in the browser; MIT |
| Light pollution | David Lorenz's atlas | slice 2; check reuse terms before publishing |
| Cloud forecast | Open-Meteo | slice 2; free, no key, non-commercial |

No personal data is collected. Location stays in the browser.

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

Slice 2, where to go tonight

- R9. A PEI map showing light pollution from measured data.
- R10. Score each spot for tonight from light pollution, moonlight and cloud,
  and show how each one affected the score.
- R11. Say the best hours, not only the best place.
- R12. Choosing a spot changes the sky to match how many stars it would show.

Slice 3, star types

- R13. A small model predicts a star's type from its colour and brightness,
  trained on part of HYG and scored on stars it never saw.
- R14. Tapping a star shows the prediction beside the catalogue's answer.
- R15. Change a star's colour and brightness and watch the type change.

Everywhere

- R16. Smooth: 60 frames a second on a recent phone, never below 30.
- R17. Works at 360 px wide, by touch, and by keyboard.

## 6. Edge cases

- Object that never rises or never sets at this latitude: say so.
- Object below the horizon when searched: turn to it and say when it rises.
- The poles, the date line, and southern latitudes.
- Place in another time zone: show that place's local time, and name the zone.
  (proposed) Typed coordinates use whole hours from Greenwich by longitude,
  unless this computer's own zone is within two hours of that.
- No WebGL: say what is wrong, not a blank page.
- Cloud forecast unavailable: score without it and say so. Never guess.
- Stars with no measured distance or colour: say "not measured".

## 7. Done means

Slice 1

- Positions of 5 bright stars, the Moon and 2 planets agree with an independent
  source to within 0.1 degree, at 2 places and 2 dates.
- Every edge case above that touches slice 1 has a test or a screenshot.
- Tests pass, a fresh reviewer has read the diff against this spec, and the owner
  has opened it on a phone.
