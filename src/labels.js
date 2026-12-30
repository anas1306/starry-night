// Names drawn over the sky on a plain 2D canvas, most important first.
// A name is skipped if it would touch one already drawn.

import { applyMatrix } from './astro.js';
import { drawPlanets } from './planets.js';
import { direction, pixelScale, project } from './projection.js';

const COMPASS = [['North', 0], ['North-east', 45], ['East', 90], ['South-east', 135], ['South', 180], ['South-west', 225], ['West', 270], ['North-west', 315]];
const SANS = '"Alegreya Sans", "Gill Sans", "Trebuchet MS", sans-serif', SERIF = 'Alegreya, Georgia, serif';

export function createLabels(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 1, height = 1;
  return {
    resize(w, h, dpr) {
      width = w; height = h;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    },

    draw({ view, matrix, sky, bodies, stars, constellations, limit, naked, spread, show, landSolid, selected, radiants, meteors, smudges, look, hidden = () => false, tool }) {
      ctx.clearRect(0, 0, width, height);
      const taken = [];
      const at = (dir) => project(dir, matrix, view.fov, width, height);
      const colour = (normal) => (show.red ? '#ff5a4d' : normal);

      const write = (text, dir, { font, fill, dx = 0, dy = 0, align = 'left', force = false }) => {
        const p = at(dir);
        if (p.behind || p.x < -80 || p.y < 0 || p.x > width + 80 || p.y > height) return;
        ctx.font = font;
        const w = ctx.measureText(text).width, x = p.x + dx - (align === 'center' ? w / 2 : 0), y = p.y + dy;
        const box = [x - 5, y - 15, x + w + 5, y + 6];
        if (!force && taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) return;
        taken.push(box);
        ctx.fillStyle = colour(fill);
        ctx.shadowColor = 'rgba(4,5,14,.9)';
        ctx.shadowBlur = 4;
        ctx.fillText(text, x, y);
        ctx.shadowBlur = 0;
      };

      // Galaxies, nebulae and clusters: soft glows, at their true size.
      const pixel = pixelScale(view.fov, width, height);
      for (const s of smudges) {
        const p = at(applyMatrix(sky, s.dir)), r = Math.max(3, s.size / 60 / 2 * Math.PI / 180 * pixel);
        if (p.behind || p.x < -r || p.y < -r || p.x > width + r || p.y > height + r) continue;
        const strong = Math.min(0.42, 0.10 * (limit - s.mag));
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        g.addColorStop(0, show.red ? `rgba(255,90,77,${strong})` : `rgba(206,212,238,${strong})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(p.x - r, p.y - r, 2 * r, 2 * r);
      }

      const nearby = look && show.planets ? drawPlanets(ctx, { bodies, look, pixel, at, red: show.red }) : [];
      if (show.planetNames) for (const m of nearby) write(m.name, m.dir, { font: `400 15px ${SANS}`, fill: '#ffe2c4', dx: 7, dy: 16 });

      ctx.lineCap = 'round';
      for (const { path, age, bright } of meteors) {
        // The head runs along the path and the tail follows, fading at the end.
        const head = Math.min(1, age * 1.6), tail = Math.max(0, age * 1.6 - 0.7), fade = Math.min(1, (1 - age) * 3) * bright;
        const point = (f) => {
          const k = Math.min(3, Math.floor(f * 4)), t = f * 4 - k;
          return at(path[k].map((v, i) => v + (path[k + 1][i] - v) * t));
        };
        const a = point(tail), b = point(head);
        if (a.behind || b.behind) continue;
        const g = ctx.createLinearGradient(a.x, a.y, b.x + 0.01, b.y);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, show.red ? `rgba(255,90,77,${fade})` : `rgba(240,246,255,${fade})`);
        ctx.strokeStyle = g;
        ctx.lineWidth = 1 + bright * 1.6;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      if (selected) {
        const p = at(selected.now);
        if (selected.faint && !p.behind) { // too dim to draw as a star, so mark the spot
          ctx.fillStyle = colour('#ffb59a');
          ctx.beginPath();
          ctx.arc(p.x, p.y, 1.8, 0, 7);
          ctx.fill();
        }
        if (!p.behind) {
          ctx.strokeStyle = colour('#ffb59a');
          ctx.lineWidth = 1.75;
          for (let k = 0; k < 4; k++) {
            ctx.beginPath();
            ctx.arc(p.x, p.y, selected.reach, k * Math.PI / 2 + 0.35, k * Math.PI / 2 + 1.22);
            ctx.stroke();
          }
        }
        write(selected.name, selected.now, { font: `700 18px ${SANS}`, fill: '#ffb59a', dx: selected.reach + 6, dy: 5, force: true });
      }

      // Numbers along the grids, on the lines nearest the middle of the view.
      const tick = (text, dir, ink) => write(text, dir, { font: `400 14px ${SANS}`, fill: ink, dx: 4, dy: -4 });
      if (show.altaz) for (let h = -80; h <= 80; h += 10) if (h) tick(`${h < 0 ? '−' : ''}${Math.abs(h)}°`, direction(Math.round(view.az / 15) * 15, h), '#8fc4a0');
      if (show.radec) {
        const star = (ra, dec) => { const a = ra * Math.PI / 180, d = dec * Math.PI / 180; return applyMatrix(sky, [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]); };
        for (let h = 0; h < 24; h++) tick(`${h}h`, star(h * 15, 0), '#86a9dc');
        const m = [0, 1, 2].map((i) => -(sky[i] * matrix[6] + sky[i + 3] * matrix[7] + sky[i + 6] * matrix[8])); // the middle of the view, in star axes
        const ra = Math.round(Math.atan2(m[1], m[0]) * 12 / Math.PI) * 15;
        for (let d = -80; d <= 80; d += 10) if (d) tick(`${d < 0 ? '−' : '+'}${Math.abs(d)}°`, star(ra, d), '#86a9dc');
      }

      if (show.compass) for (const [name, az] of COMPASS) {
        if (hidden(direction(az, 0))) continue;
        const main = az % 90 === 0;
        write(name, direction(az, 0), { font: `${main ? 700 : 400} ${main ? 18 : 15}px ${SANS}`, fill: main ? '#ece8f2' : '#a6acc6', dy: 24, align: 'center' });
      }
      for (const r of radiants) {
        if (r.name !== selected?.name) write(`${r.name} come from here`, applyMatrix(sky, r.dir), { font: `500 16px ${SANS}`, fill: '#ffb59a', align: 'center' });
      }
      const above = (dir) => (!landSolid || dir[1] > 0.02) && !hidden(dir);
      if (tool) write(tool.name, tool.dir, { font: `700 17px ${SANS}`, fill: '#ffb59a', dy: -tool.lift, align: 'center', force: true });
      if (show.planetNames && show.planets) for (const b of bodies) {
        const bright = b.mag < limit || b.name === 'Moon';
        if (b.name !== selected?.name && bright && above(b.dir)) write(show.numbers ? `${b.name} ${b.mag.toFixed(1)}` : b.name, b.dir, { font: `700 16px ${SANS}`, fill: '#ffe2c4', dx: 13, dy: 5 });
      }

      const reach = Math.min(limit - 1, 1.6 + 2.6 * Math.log2(80 / spread));
      if (show.starNames) for (const s of stars) {
        if (s.mag > reach) break; // sorted by brightness, so the rest are fainter
        if (s.name === selected?.name || (!s.proper && spread > 25)) continue;
        const dir = applyMatrix(sky, s.dir);
        if (above(dir)) write(show.numbers ? `${s.proper || s.formal} ${s.mag.toFixed(1)} ${s.spectrum}` : s.proper || s.formal, dir, { font: `400 15px ${SANS}`, fill: '#d5d3e4', dx: 10, dy: 5 });
      }

      if (show.deepNames) for (const s of smudges) {
        const dir = applyMatrix(sky, s.dir);
        if (s.name !== selected?.name && above(dir) && (spread < 60 || s.mag < 5)) write(s.name, dir, { font: `400 15px ${SANS}`, fill: '#b9c6e8', dx: 10, dy: 5 });
      }

      if (naked < 1 || !show.figureNames) return;
      for (const c of constellations) {
        if (c.name === selected?.name || (c.rank > 2 && spread > 90)) continue;
        const dir = applyMatrix(sky, c.dir);
        if (above(dir)) write(c.name, dir, { font: `italic 500 19px ${SERIF}`, fill: '#8e97c4', align: 'center' });
      }
    },
  };
}
