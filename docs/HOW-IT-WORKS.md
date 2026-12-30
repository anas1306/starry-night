# How it works

A tour for someone who wants to change the code or explain it. Read it with the
files open. About 1,700 lines are ours; `vendor/` is other people's.

## The one idea

Stars are so far away that they all turn together. So the app never moves
stars. It loads 41,487 directions once, puts them on the graphics card, and
each frame sends one 3×3 matrix saying how the whole sky is turned. That is why
it stays smooth, and why playing time fast costs the same as standing still.

## Three sets of axes

Every direction is a unit vector `[x, y, z]`. Only the axes change:

1. **Star axes** (called J2000 or equatorial). Fixed to the stars. The
   catalogue uses these. `z` points at the north celestial pole.
2. **Local axes**. Fixed to the ground where you stand: `x` east, `y` up,
   `z` south.
3. **Camera axes**. Fixed to the screen: `x` right, `y` up, and the view looks
   along `-z`.

`skyMatrix(date, place)` goes from 1 to 2. `viewMatrix(view)` goes from 2 to 3.
Then `project()` flattens 3 onto the screen. If something is drawn in the wrong
place, find out which of those three steps is wrong.

A rotation matrix has a handy property: its inverse is its transpose. That is
why going backwards (`unproject`, or `v * uView` in the shader) needs no
matrix inversion.

## The files

| File | Job |
| --- | --- |
| `src/main.js` | State, input, and the frame loop. Start at the bottom, with `start()`. |
| `src/astro.js` | Where things are, how dark the sky is, star colours. No drawing. |
| `src/projection.js` | Directions to pixels and back. |
| `src/catalogue.js` | Reads the star file; search. |
| `src/sky.js` | Sets up Three.js and fills in the shader inputs each frame. |
| `src/shaders.js` | The programs that run on the graphics card. |
| `src/labels.js` | Names, on a second canvas above the first. |
| `src/night.js` | The noon-to-noon strip at the bottom. |
| `src/time.js` | Time zones. |
| `src/places.js` | The place list, and reading typed coordinates. |
| `tools/build_data.py` | Turns the public source files into `data/`. |

## What happens in one frame

`frame()` in `main.js`, about 60 times a second:

1. Work out the time: the real clock, a fast clock, or a chosen moment.
2. `moveView()`: glide toward a search result, or drift after a drag.
3. `update()`: planet positions (only if a second has passed on the sky's
   clock), then the two matrices.
4. `sky.draw()`: one pass for the background, then lines, stars, planets, the
   Sun and Moon, and the ground on top, which hides what is below the horizon.
5. `labels.draw()` and `drawStrip()`. The strip skips itself if nothing changed.

## Questions you may be asked

**Why not a normal Three.js camera?** A game camera uses perspective, which
stretches things badly past about 90 degrees. We use a stereographic projection
(`projection.js`), which keeps shapes true. Every shader calls the same
`place()` function, and `test/view.test.js` proves the maths reverses exactly.

**So what does Three.js do here?** It manages the buffers, shader programs,
textures and drawing order. We do not use its camera, lights or materials.

**Why is the star file binary?** `stars.bin` is 750 kB; the catalogue it comes
from is 34 MB of text. It is stored as whole columns, so `readStars()` can point
typed arrays straight at the bytes with no parsing.

**How do you know the positions are right?** `test/reference.json` was made
with Skyfield and NASA JPL's DE421 ephemeris, which share no code or data with
the app. The test allows 0.1 degree, a fifth of the Moon's width.

**How does it know which stars to show at dusk?** `limitingMagnitude()` adds up
natural, twilight and moon light, then turns that total into the faintest star an
eye can see. The shader hides anything fainter. Light pollution will be one
more number in the same sum, which is how the map will change the sky.

**What does magnitude mean?** Brightness, backwards: smaller is brighter. Five
magnitudes is exactly 100 times. The dark-sky limit for an eye is about 6.5.

**Why does the Moon's test need "topocentric"?** The Moon is close enough that
where you stand on Earth shifts it by up to a degree. See `bodiesAt()`.

**Which parts are not real?** The skyline and trees are invented, the Moon's
dark patches are a rough sketch, and the fine texture in the Milky Way is noise
laid over a real outline. Below a certain size the Sun and Moon are drawn larger
than life so you can find them.

**What are its limits?** Dates from 1900 to 2100. It ignores the bending of
light near the horizon (up to half a degree) when drawing, but not in rise and
set times. Stars' own slow motion since the year 2000 is ignored too. Coordinates
typed by hand get a clock worked out from the longitude, which can differ from the
legal one by an hour or two (`zoneFor()` in `places.js`).

## Try changing something

- `PALETTE` in `sky.js`: the colour of the sky at each Sun height.
- `radius` in `starVertex` in `shaders.js`: how big stars look.
- `PLACES` in `places.js`: add your home town.
- Break `skyMatrix()` on purpose (swap two signs) and run `npm test` to see
  what the tests catch.
