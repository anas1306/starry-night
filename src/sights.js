// Things worth showing someone that are not a single star or planet.
// at: RA and Dec in degrees. wide: a good field of view. dim: needs a dark, moonless sky.
export const SIGHTS = [
  { name: 'Orion’s Belt', at: [84.05, -1.2], wide: 45, mag: 1.7, about: 'Three bright stars in a short, straight row. Follow the row down and left to Sirius, the brightest star in the night sky. The reddish star above it is Betelgeuse, a giant near the end of its life.', south: 'Three bright stars in a short, straight row. Sirius, the brightest star in the night sky, is a little farther along the same line. Reddish Betelgeuse is on the other side of the row from blue-white Rigel.' },
  { name: 'Pleiades', messier: 'M45', other: ['seven sisters'], at: [56.75, 24.12], wide: 25, mag: 1.6, about: 'A tiny, tight knot of blue stars, also called the Seven Sisters. Most people count six. They were born together, about 100 million years ago.' },
  { name: 'Summer Triangle', at: [297.5, 32], wide: 80, mag: 1.2, about: 'Three bright stars far apart: Vega, Deneb and Altair. On a dark night the Milky Way runs right through the middle.' },
  { name: 'Scorpion’s Heart', at: [247.35, -26.43], wide: 60, mag: 1.0, about: 'Antares, a red giant star hundreds of times wider than the Sun. The curve of stars beside it really does look like a scorpion’s tail.' },
  { name: 'Southern Cross', at: [187, -60], wide: 45, mag: 1.3, about: 'Four bright stars in a small cross. Its long arm points toward the south pole of the sky.' },
  { name: 'Heart of the Milky Way', at: [266.4, -29], wide: 90, mag: 4.5, dim: true, about: 'The thick, bright part of our galaxy. You are looking toward its centre, about 26,000 light-years away.' },
  { name: 'Large Magellanic Cloud', at: [80.9, -69.75], wide: 60, mag: 4, dim: true, about: 'It looks like a torn-off scrap of Milky Way. It is a separate small galaxy, about 160,000 light-years away.' },
  { name: 'Andromeda Galaxy', messier: 'M31', size: 190, at: [10.68, 41.27], wide: 40, mag: 4.4, dim: true, about: 'A faint, oval smudge: another whole galaxy, 2.5 million light-years away. It is the farthest thing most people ever see with their own eyes.' },
  { name: 'Big Dipper', other: ['plough'], at: [186, 55.5], wide: 60, mag: 2, about: 'Seven stars shaped like a saucepan. The two at the end away from the handle point to Polaris, the North Star, which shows you due north.' },
  { name: 'Cassiopeia’s W', at: [14, 60.3], wide: 45, mag: 2.3, about: 'Five stars in a clear W, or an M when it is upside down. It is across from the Big Dipper, with the North Star between them.' },
];
