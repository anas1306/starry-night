# How it works

A tour for someone who wants to change the code or explain it. Read it with the
files open. `vendor/` is other people's code; everything else is ours.

## What is it trying to do?

**The app** answers one question: what can I see from where I am, and when? You
give it a place and a time. It works out where everything in the sky is, draws
that, and tells you what is worth going outside for.

**The code** does that in three steps, and nearly every file belongs to one:

1. **Work out.** Given a place and a time, where is each thing, how dark is the
   sky, and what is happening? (`astro`, `events`, `guide`, `details`, `lookup`)
2. **Draw.** Turn those answers into pixels. (`projection`, `sky`, `shaders`,
   `labels`, `meteors`, `night`)
3. **Listen.** Notice drags, taps and typing, change the place, time or view,
   and go back to step 1. (`main`, `panel`)

Step 1 never touches the page, which is why Node can test it.

## Your first fifteen minutes

1. Run it (`npm start`) and press **+ day** a few times. Watch the sky and the
   strip change.
2. Open `src/main.js` and find `const state = {`. Everything you just changed is
   in there. The whole app is a picture of that one object.
3. Find `function frame(`. It runs about 60 times a second and redraws the
   picture from `state`. Nothing else draws.
4. Follow one click. Search `$('later').onclick`: it calls `shift(1)`, which
   calls `setTime()`, which changes `state.time`. It draws nothing. The next
   `frame()` sees the new time and the sky moves.
5. In VS Code, put a breakpoint in `setTime()`, press F5, and click **+ day**.

If you can explain step 4 to someone, you understand the design.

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
| `src/events.js` | When showers, eclipses, full Moons and the rest happen. |
| `src/guide.js` | Picks what is worth looking at tonight, and words it. |
| `src/sights.js` | Famous sights and their descriptions. Plain data. |
| `src/lookup.js` | Asks Wikidata about things the built-in list lacks. |
| `src/meteors.js` | Which way each shooting star goes. |
| `src/panel.js` | The guide, the details card and the switches, on the page. |
| `src/details.js` | Every fact the card shows, and the sums behind the estimates. |
| `src/follow.js` | Keeps the view on something that moves. Twenty lines, worth reading first. |
| `src/views.js` | The list of switches and named views. Plain data: add your own view here. |
| `src/walk.js` | The field: where the tools stand, what stops you, how you walk to things. |
| `src/field.js` | The shapes in the field, built from triangles. |
| `src/planets.js` | Planets close up: discs, rings, phases and moons. |
| `src/moonmap.js` | Paints the Moon's face from the true positions of its seas and craters. |
| `src/logbook.js` | Reads and keeps your notes. |
| `src/time.js` | Time zones. |
| `src/places.js` | The place list, and reading typed coordinates. |
| `tools/build_data.py` | Turns the public source files into `data/`. |

## What happens in one frame

`frame()` in `main.js`, about 60 times a second:

1. Work out the time: the real clock, a fast clock, or a chosen moment.
2. `update()`: planet positions (only if a second has passed on the sky's
   clock), then the sky's matrix.
3. `moveView()`: follow the selected thing, or drift after a drag. Then `moveBody()`:
   take a step if you are walking, and turn the telescopes. If nothing
   moved, every second frame stops here to save work.
4. `sky.draw()`: one pass for the background, then lines, stars, planets, the
   Sun and Moon, and the ground on top, which hides what is below the horizon.
5. `labels.draw()` and `drawStrip()`. The strip skips itself if nothing changed.

## Questions you may be asked

**How does tracking work?** The view is an angle and a height above the ground.
The sky turns, so a fixed view loses the star. `aim()` asks where the star is
now, and `follow()` points the view there. It remembers how far off it started
and shrinks that to zero, so the star ends up exactly centred, not trailing.

**What happens when a star sets while you follow it?** `moveLand()` fades the
ground to glass. The shaders treat the sky below as a mirror of the sky above
(`height()` in `shaders.js`), so it is drawn and dimmed the same way.

**How does walking work?** `state.at` is where you stand, in metres. `walk()`
adds a step in the direction you face, and `settle()` pushes you back out of
anything solid. It pushes straight out, so what is left of the step slides you
along the wall. Nothing about the sky changes: stars are so far away that a few
metres make no difference. Only the field is drawn from where you stand.

**How do you get to a telescope by clicking it?** `pointedAt()` finds the tool
under the mouse. `pathTo()` lists points to walk through, which matters only for
the observatory, because you must use its door. `walk.toward()` takes one step
and leans sideways around anything in the way.

**How does the dome hide stars?** The graphics card does it for the picture: the
dome is drawn over the sky, with the slit left out. Names are drawn separately,
so `blocked()` works out whether a line from your eye hits the wall or the dome.

**What does the telescope do?** It narrows the view, from about 75 degrees to
about one, less for planets, and draws a round edge. `planets.js` then draws each planet at the
size it really has from Earth that night, so Jupiter swells and shrinks over a
year.

**Where are my notes?** In this browser's own storage, under
`starry-night-log`. Clearing the browser's data deletes them, so there is a
button to save them as a text file. If stored notes ever cannot be read, they are
set aside under another name, not written over.

**How do you know how big a star is?** We do not see it; we work it out. Its
brightness and distance give its light output. Its colour gives its temperature,
and hotter surfaces shine more per square metre. So light output and temperature
give a width. `test/controls.test.js` compares six with real measurements.

**Why is the Milky Way drawn once at the start?** Its cloudy texture is
expensive. `milkyBakeFragment` paints it into a picture once, and each frame
only looks the picture up.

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

**How does it know when a meteor shower peaks?** A shower happens when the Earth
crosses a trail of dust, at the same point of its orbit each year. So
`showerPeak()` stores that point, not a date, and searches for the moment the
Earth gets there. For the January 2027 Quadrantids it lands within ten minutes
of the International Meteor Organization's figure.

**Why does it say 20 meteors an hour when the news says 80?** The 80 assumes a
perfect sky with the shower's centre overhead. `meteorsPerHour()` corrects for
the centre's real height, the Moon, and the hours since the peak. How fast each
shower fades is our own rough figure, so treat the result as a guide.

**Why Wikidata for the online search?** A web page may only read from sites that
allow it. SIMBAD, the astronomers' database, does not; Wikidata does, needs no
key, and is free to reuse. `lookUp()` also reads positions out of survey names,
so "ZTF J203349.8+322901.1" works offline.

**What does magnitude mean?** Brightness, backwards: smaller is brighter. Five
magnitudes is exactly 100 times. The dark-sky limit for an eye is about 6.5.

**Why does the Moon's test need "topocentric"?** The Moon is close enough that
where you stand on Earth shifts it by up to a degree. See `bodiesAt()`.

**Which parts are not real?** Meteors are placed at random, and sped up when you
select a shower. The field, the observatory, the skyline and the trees are
invented. The Moon's seas and named craters are in the right places at the right
sizes, but painted by us, and its small craters are made up. Jupiter's stripes
are drawn at typical latitudes and the Red Spot is not shown. The fine texture in
the Milky Way is noise laid over a real outline. Below a certain size the Sun and Moon are drawn larger
than life so you can find them.

**What are its limits?** Dates from 1900 to 2100. It ignores the bending of
light near the horizon (up to half a degree) when drawing, but not in rise and
set times. Stars' own slow motion since the year 2000 is ignored too. Coordinates
typed by hand get a clock worked out from the longitude, which can differ from the
legal one by an hour or two (`zoneFor()` in `places.js`).

## Try changing something

- `PALETTE` in `sky.js`: the colour of the sky at each Sun height.
- `radius` in `starVertex` in `shaders.js`: how big stars look.
- `VIEWS` in `views.js`: add a named view of your own. The button appears by itself.
- `TOOLS` in `walk.js`: move the chair, or make the telescope stronger (`fov`).
- `PLACES` in `places.js`: add your home town.
- Break `skyMatrix()` on purpose (swap two signs) and run `npm test` to see
  what the tests catch.
