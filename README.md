# Starry Night

**[Open it](https://anas1306.github.io/starry-night/)**

The real sky above any place and time, in the browser, with what is worth looking
at tonight and what is coming up. You stand in a field you can walk around, with
telescopes, binoculars and a logbook. The plan is one app that also says where on PEI to go tonight and what kind of star you are looking at.
See [SPEC.md](SPEC.md) for the plan and
[docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md) for a tour of the code.

## Run it

You need [Node](https://nodejs.org) 20 or newer. There is nothing to install.

On Windows, double-click **Start Starry Night.cmd**. Or, in a terminal:

    npm start     # then open http://localhost:5173
    npm test

Walk with W, A, S and D, look by dragging, and press E to use what is in front of
you. Or click a telescope, near or far, and you will walk to it.

In VS Code, press F5 to start the server and open Chrome with breakpoints working.

## Rebuild the data (rarely needed)

    pip install numpy pillow
    python3 tools/build_data.py FOLDER_WITH_SOURCE_FILES

The script's first lines say which files it needs.

## Credits

- Stars: [HYG database](https://codeberg.org/astronexus/hyg) v4.1 by David Nash, CC BY-SA 4.0.
  `data/stars.bin` and `data/star-names.json` are derived from it, under the same licence.
- Constellation figures, names and Milky Way outlines:
  [d3-celestial](https://github.com/ofrohn/d3-celestial) by Olaf Frohn, BSD 3-Clause.
- Sun, Moon and planets: [Astronomy Engine](https://github.com/cosinekitty/astronomy) by Don Cross, MIT.
- Lettering: Alegreya and Alegreya Sans by Juan Pablo del Peral, SIL Open Font License.
- Meteor showers: International Meteor Organization, [2027 calendar](https://imo.net/files/meteor-shower/cal2027.pdf).
- Online search: [Wikidata](https://www.wikidata.org), CC0.
- Drawing: [Three.js](https://threejs.org), MIT.
- Licence texts are in `vendor/licenses`.
