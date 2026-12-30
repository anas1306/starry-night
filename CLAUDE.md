# Rules for AI in this repo

- `SPEC.md` is the truth. Build one numbered requirement at a time, and change
  the spec before the code. The owner approves spec changes.
- Never push to `main`: it is the live site. Open a pull request, wait for the tests
  and the owner's yes, then merge.
- Write the test first and watch it fail.
- Before saying something works: run `npm test`, then `npm start` and use it in
  a browser at phone width (360 px) and desktop width.
- The owner must be able to explain every line. Prefer plain code over clever code,
  comment the why, and keep `docs/HOW-IT-WORKS.md` true.
- No build step and no runtime dependencies beyond `vendor/`.
- Maths and data code (`astro`, `projection`, `time`, `catalogue`, `walk`, `logbook`) must not
  touch the page, so Node can test it.
- Never show a made-up number. If the data lacks a value, say it is not measured.
