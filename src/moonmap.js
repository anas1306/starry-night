// A map of the Moon's face, drawn once at the start. The seas and named
// craters are in their real places (longitude east, latitude north, radius, in
// degrees of the Moon). The small craters between them are made up.

const SEAS = [
  [-16, 33, 18], [17.5, 28, 11], [31, 8.5, 13], [59, 17, 8], [51, -8, 12], [35, -15, 5.5], [-17, -21, 11], [-39, -24, 6.5],
  [-23, -10, 6.5], [-57, 20, 17], [-52, 4, 13], [-44, 38, 9], [4, 13, 5], [-30, 56, 6], [-10, 57, 6], [10, 56, 6], [28, 54, 5], [-2, 3, 5], [-31, 12, 9],
];
const RAYED = [ // the fourth number is how far the bright rays reach
  [-11.2, -43.3, 1.4, 26], // Tycho
  [-20.1, 9.6, 1.55, 13], // Copernicus
  [-38, 8.1, 0.5, 8], // Kepler
  [-47.5, 23.7, 0.66, 5], // Aristarchus
  [16, 16.3, 0.45, 4], // Menelaus
  [61, -8.9, 2.2, 10], // Langrenus
  [46.8, 16.1, 0.45, 5], // Proclus
];
const DARK = [[-9.4, 51.6, 1.7], [-68.4, -5.4, 2.9]]; // Plato and Grimaldi

export function drawMoonMap(size = 2048) {
  const canvas = document.createElement('canvas'), w = size, h = size / 2, ctx = canvas.getContext('2d');
  canvas.width = w; canvas.height = h;
  let seed = 5;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  /** Paints a round patch. It is stretched sideways because the map is, away from the equator. */
  const patch = (lon, lat, r, stops) => {
    const wide = 1 / Math.max(0.2, Math.cos(lat * Math.PI / 180)), px = r / 360 * w;
    ctx.save();
    ctx.translate((lon + 180) / 360 * w, (90 - lat) / 180 * h); ctx.scale(wide, 1);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, px);
    for (const [at, colour] of stops) g.addColorStop(at, colour);
    ctx.fillStyle = g; ctx.fillRect(-px, -px, 2 * px, 2 * px);
    ctx.restore();
  };
  ctx.fillStyle = '#cfccc4'; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 1500; i++) { // bright and dull highland patches
    const k = random() < 0.5 ? '255,252,244' : '120,116,110';
    patch(random() * 360 - 180, random() * 170 - 85, 1 + random() * 6, [[0, `rgba(${k},${0.05 + random() * 0.08})`], [1, `rgba(${k},0)`]]);
  }
  for (const [lon, lat, r] of SEAS) {
    for (let i = 0; i < 34; i++) { // many small overlapping patches make a ragged edge
      const a = random() * 6.3, k = r * 0.72 * Math.sqrt(random()), size = r * (0.3 + 0.35 * random());
      patch(lon + Math.cos(a) * k / Math.cos(lat * Math.PI / 180), lat + Math.sin(a) * k, size, [[0, 'rgba(100,100,104,.24)'], [0.6, 'rgba(100,100,104,.18)'], [1, 'rgba(100,100,104,0)']]);
    }
  }
  const crater = (lon, lat, r, strength) => patch(lon, lat, r * 1.5, [[0, `rgba(70,68,66,${strength})`], [0.5, `rgba(90,88,86,${strength})`], [0.62, `rgba(255,253,246,${strength})`], [0.8, `rgba(255,253,246,${strength * 0.3})`], [1, 'rgba(255,253,246,0)']]);
  for (let i = 0; i < 2600; i++) crater(random() * 360 - 180, random() * 160 - 80, 0.25 + 1.6 * random() ** 5, 0.1 + random() * 0.22);
  for (const [lon, lat, r, reach] of RAYED) {
    patch(lon, lat, reach * 0.4, [[0, 'rgba(255,253,246,.6)'], [1, 'rgba(255,253,246,0)']]);
    ctx.save();
    ctx.translate((lon + 180) / 360 * w, (90 - lat) / 180 * h); ctx.scale(1 / Math.cos(lat * Math.PI / 180), 1);
    for (let i = 0; i < 26; i++) {
      const a = random() * 6.3, far = reach * (0.4 + 0.6 * random()) / 360 * w;
      const g = ctx.createLinearGradient(0, 0, Math.cos(a) * far, Math.sin(a) * far);
      g.addColorStop(0, 'rgba(255,253,246,.3)'); g.addColorStop(1, 'rgba(255,253,246,0)');
      ctx.strokeStyle = g; ctx.lineWidth = 1 + random() * 4;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * far, Math.sin(a) * far); ctx.stroke();
    }
    ctx.restore();
    crater(lon, lat, r, 0.75);
  }
  for (const [lon, lat, r] of DARK) patch(lon, lat, r, [[0, 'rgba(70,70,74,.85)'], [0.8, 'rgba(70,70,74,.8)'], [1, 'rgba(70,70,74,0)']]);
  return canvas;
}
