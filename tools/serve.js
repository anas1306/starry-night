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

// Always the number, never "localhost": on Windows that name can lead to another project's server.
const address = () => `http://127.0.0.1:${port}`;

function openBrowser() {
  if (!open) return;
  const [command, ...args] = { win32: ['cmd', '/c', 'start', '', address()], darwin: ['open', address()] }[process.platform] ?? ['xdg-open', address()];
  spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); // no browser to open: the address is printed
}

const alreadyRunning = () => fetch(address()).then((r) => r.text()).then((t) => t.includes('<title>Starry Night'), () => false);

server.on('listening', () => {
  console.log(`Starry Night is at ${address()}`);
  console.log('Keep this window open. Press Ctrl+C to stop.');
  openBrowser();
});
server.on('error', async (error) => {
  // EADDRINUSE: another program has the port. EACCES: Windows has set it aside.
  if (!['EADDRINUSE', 'EACCES'].includes(error.code) || port > 5190) throw error;
  if (error.code === 'EADDRINUSE' && await alreadyRunning()) {
    console.log(`Starry Night is already running at ${address()}`);
    openBrowser();
    return;
  }
  console.log(`Port ${port} is taken, so trying ${port + 1}.`);
  server.listen(++port, '127.0.0.1');
});
server.listen(port, '127.0.0.1');
