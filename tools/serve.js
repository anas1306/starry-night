// A tiny local web server, because browsers will not load modules from file://.
// Run `npm start`, then open http://localhost:5173. With --open it opens the
// browser for you, which is what "Start Starry Night.cmd" does.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let port = Number(process.env.PORT) || 5173;
const open = process.argv.includes('--open');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };

const server = createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, 'http://localhost');
    const file = normalize(join(root, decodeURIComponent(pathname === '/' ? '/index.html' : pathname)));
    if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) throw new Error('outside the project');
    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    response.end(body);
  } catch {
    response.writeHead(404).end('Not found');
  }
});

server.on('listening', () => {
  const url = `http://localhost:${port}`;
  console.log(`Starry Night is at ${url}`);
  console.log('Keep this window open. Press Ctrl+C to stop.');
  if (!open) return;
  const [command, ...args] = { win32: ['cmd', '/c', 'start', '', url], darwin: ['open', url] }[process.platform] ?? ['xdg-open', url];
  spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); // no browser to open: the address is printed above
});
server.on('error', (error) => {
  if (error.code !== 'EADDRINUSE' || port > 5190) throw error;
  console.log(`Something else is using port ${port}, so trying ${port + 1}.`);
  server.listen(++port, '127.0.0.1');
});
server.listen(port, '127.0.0.1');
