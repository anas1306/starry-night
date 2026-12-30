// Makes a copy of the app for the claude.ai preview page, which does not serve
// .bin files: the star data goes in as base64 text instead.
// Usage: node tools/build_preview.js OUTPUT_FOLDER
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const out = resolve(process.argv[2]);
for (const p of ['index.html', 'style.css', 'src', 'data', 'vendor']) cpSync(p, join(out, p), { recursive: true });
rmSync(join(out, 'vendor/licenses'), { recursive: true });
rmSync(join(out, 'data/stars.bin'));
writeFileSync(join(out, 'data/stars.json'), JSON.stringify([readFileSync('data/stars.bin').toString('base64')]));

const main = readFileSync('src/main.js', 'utf8');
const from = "load('../data/stars.bin', 'arrayBuffer')";
if (!main.includes(from)) throw new Error('main.js changed: update this script');
writeFileSync(join(out, 'src/main.js'), main.replace(from,
  "load('../data/stars.json', 'json').then(([text]) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer)"));
