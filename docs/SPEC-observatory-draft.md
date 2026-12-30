# Your observatory: draft spec

Status: a draft to change or approve. The place is built: the field, the telescopes and the logbook are F1 to F7 in `SPEC.md`. This draft is about what comes next, the real readings, and none of that is built.

## 1. Goal

For people who love the stars and wish they could do more than look. You are standing in a field with telescopes. Real readings from the last few nights are waiting. You point, look, decide what you are seeing and write it down, as an astronomer would.

The work is always optional. You can ignore it at any moment, walk off, lie back and look at the sky.

## 2. Ten minutes in the app

1. You open it standing in the field, under the real sky for your place and time. (built)
2. You walk to the observatory. A list on the desk there names three things that changed in the sky on a recent night. Each one is real.
3. You pick one. The dome and the telescope turn to it, across the real constellations.
4. You look through the eyepiece and see three small pictures of the same spot: that night, before, and the difference.
   ![Three real pictures of ZTF26acordlq, from 27 December 2026 UTC: that night, before, and the difference](observatory-sample.png)
5. Below them are its brightness readings, one dot for each time it was measured.
6. You decide: an exploding star, a moving asteroid, a star that varies, a galaxy with a feeding black hole, or a glitch in the picture. You can write why.
7. Only then do you see what the astronomers' software thought, and how sure it was.
8. The page is signed into your logbook. Come back a few nights later and it shows any new readings, so you find out whether you were right.

## 3. What is real and what is not

- **Real:** the readings, the pictures, the positions, the dates and the sky.
- **Invented:** the field, the observatory and your telescopes. The pictures were taken by the Zwicky Transient Facility (ZTF) at Palomar in California, and every log page says so.
- **Not the truth:** the software's answer is a guess with a percentage. The app calls it "the software's guess", never "the correct answer".
- **Not sent anywhere:** your labels stay in your logbook. Nobody uses them for science in this version, and the app must not hint that they do.

## 4. Scope

**In the first version:** a desk in the observatory, three targets a night, the three pictures, the readings, five choices, notes and the logbook.

**Out for now:** furnishing or upgrading the observatory, points and levels, accounts, sharing, other players, and sending labels to scientists.

**Later, if the first version is good:** hunting planets in dips of starlight, and Rubin Observatory data.

## 5. Data

| Need | Source | Checked? |
|---|---|---|
| What changed on a recent night | ALeRCE, a public service that sorts ZTF's alerts | Yes, on 30 Dec 2026. No key needed. The newest readings were about a day old. |
| Brightness readings | ALeRCE | Yes. Two sample objects had 2 detections each, and 31 and 42 "looked, saw nothing" readings. |
| The software's guess | ALeRCE: exploding star, active galaxy, variable star, asteroid or glitch | Yes. It comes with a probability. |
| The three pictures | ALeRCE's picture server | Yes, for one object. All three came back in about a second each, and a web page is allowed to load them. |
| Use from a web page | ALeRCE | Yes for the app on your computer. The claude.ai preview cannot reach outside services. |
| Rules on use, credit and request limits | ALeRCE and ZTF | **No.** I found no stated limits or terms. Ask them before a public launch. |

Two findings shape the design:

- **Newest is not most interesting.** Of the 100 most confident guesses from the latest night, all 100 were asteroids. The app has to pick a varied three, reaching back several nights.
- **The service can fail.** One simple request returned a server error. The app needs a few saved nights of its own.

## 6. Requirements

- **O1 The desk:** a desk in the observatory with tonight's list on it. Nothing pops up until you go there or ask for it.
- **O2 Tonight's three:** three targets from the last 14 days, of at least two different kinds, each with at least two detections.
- **O3 Pointing:** choosing a target swings the telescope and the view to its true position. If it is below your horizon, the app says so and still lets you look.
- **O4 The eyepiece:** the three pictures at the same scale, with labels that say what each one is.
- **O5 The readings:** brightness over time, brighter at the top, with the two colour filters told apart. "Looked, saw nothing" is shown differently from a detection.
- **O6 Deciding:** five choices and "not sure", each with one line on what to look for. The software's guess stays hidden until you choose.
- **O7 The logbook:** the same logbook as now. These pages also keep the target, date, pictures, your choice, your note and the software's guess. It survives closing the browser and can be exported as a file.
- **O8 Coming back:** opening an old page checks for new readings and shows what changed.
- **O9 Offline:** with no connection, saved real nights are used and labelled with their dates.
- **O10 Credit:** every page names ZTF and ALeRCE.

## 7. Edge cases

- Cloud at Palomar, so no readings for several nights
- Fewer than three good targets
- A target with readings but no pictures
- The software changes its guess after you logged yours
- The browser's storage is full or cleared
- No WebGL, a phone, a keyboard only, or reduced motion

## 8. Done means

- Someone who has never used it logs their first target within three minutes, without help.
- Every position, reading and guess on a log page matches ALeRCE's own page for that object.
- Pull the network cable and it still works, and says which night it is showing.
- The owner can explain where a reading comes from and how it reaches the screen.

## 9. Order of work

1. **One target:** the desk, one real target with its pictures and readings, your choice, and the logbook page. This tests whether the work itself is fun, which is the main risk.
2. **Three a night:** a varied three, and saved nights for when there is no connection.
3. **Coming back:** new readings, and more kinds of target.

## 10. Open questions

1. **Is this the right next step?** I suggest yes, before the PEI map and the star type classifier. Deciding what a target is already does the classifier's job, with a person doing it.
2. **Should the list wait in the observatory, or greet you when you open the app?** I suggest it waits, with one line in the Tonight guide pointing to it, because you asked to be able to ignore it.
