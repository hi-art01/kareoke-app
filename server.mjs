/**
 * Belter — zero-dependency static server.
 *
 * Serves the app on localhost so getUserMedia has a secure context and ES
 * modules load over http. No build step and no upload.
 */

import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { searchKaraoke } from './youtube-search.mjs';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const BASE_PORT = Number(process.env.PORT) || 5174;
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(body);
}

function securityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin', // YouTube refuses to play without an origin
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()',
  };
}

function fileHeaders(ext, size, mtime) {
  const cacheable = ['.woff2', '.woff', '.png', '.webp', '.svg'];
  const cache = cacheable.includes(ext) ? 'public, max-age=86400' : 'no-cache';
  return {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': size,
    'Cache-Control': cache,
    'Last-Modified': mtime.toUTCString(),
    ...securityHeaders(),
  };
}

function parseRange(value, size) {
  if (!value || !value.startsWith('bytes=')) return null;
  const [startRaw, endRaw] = value.slice(6).split(',')[0].split('-');
  let start = Number(startRaw);
  let end = Number(endRaw);
  if (!Number.isFinite(start)) start = 0;
  if (!Number.isFinite(end) || end >= size) end = size - 1;
  if (start < 0 || start >= size || start > end) return null;
  return { start, end };
}

const server = createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    send(res, 400, 'Bad request');
    return;
  }

  if (pathname === '/api/search') {
    const query = new URL(req.url, 'http://localhost').searchParams.get('q')?.trim().slice(0, 100);
    try {
      const songs = query ? await searchKaraoke(query) : [];
      send(res, 200, JSON.stringify(songs), { 'Content-Type': MIME['.json'], ...securityHeaders() });
    } catch (error) {
      console.error(`YouTube search failed: ${error.message}`);
      send(res, 502, 'YouTube search failed');
    }
    return;
  }

  if (pathname === '/favicon.ico') {
    res.writeHead(204, { 'Cache-Control': 'no-cache' });
    res.end();
    return;
  }

  let relative = normalize(pathname).replace(/^([/\\])+/, '');
  if (!relative || relative.endsWith(sep)) relative = join(relative, 'index.html');
  if (relative === 'index.html' || relative === '') relative = 'index.html';

  const filePath = resolve(ROOT, relative);
  if (filePath !== ROOT && !filePath.startsWith(ROOT + sep)) {
    send(res, 403, 'Forbidden');
    return;
  }

  let info;
  try {
    info = await stat(filePath);
  } catch {
    send(res, 404, 'Not found');
    return;
  }

  if (info.isDirectory()) {
    res.writeHead(301, { Location: `${pathname.replace(/\/?$/, '/')}index.html` });
    res.end();
    return;
  }

  const ext = extname(filePath).toLowerCase();
  const range = parseRange(req.headers.range, info.size);
  const headers = fileHeaders(ext, info.size, info.mtime);

  if (range) {
    res.writeHead(206, {
      ...headers,
      'Content-Length': range.end - range.start + 1,
      'Content-Range': `bytes ${range.start}-${range.end}/${info.size}`,
      'Accept-Ranges': 'bytes',
    });
    if (req.method === 'HEAD') res.end();
    else createReadStream(filePath, { start: range.start, end: range.end }).pipe(res);
    return;
  }

  res.writeHead(200, { ...headers, 'Accept-Ranges': 'bytes' });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) send(res, 500, 'Read error');
    else res.destroy();
  });
  stream.pipe(res);
});

let port = BASE_PORT;
const OPEN = process.argv.includes('--open');

function openBrowser() {
  const url = `http://localhost:${port}/`;
  const [command, ...args] = process.platform === 'win32'
    ? ['cmd', '/c', 'start', '', url]
    : [process.platform === 'darwin' ? 'open' : 'xdg-open', url];
  spawn(command, args, { detached: true, stdio: 'ignore' }).on('error', () => {
    console.log(`  open ${url} in your browser`);
  }).unref();
}

/** Is the port held by another copy of Belter? */
async function alreadyRunning() {
  try {
    const response = await fetch(`http://${HOST}:${port}/`, { signal: AbortSignal.timeout(1500) });
    return (await response.text()).includes('<title>Belter');
  } catch {
    return false;
  }
}

server.on('error', async (error) => {
  // Scores are stored per address, so reuse a running copy rather than
  // starting a second one on another port with an empty record.
  if (error.code === 'EADDRINUSE' && OPEN && await alreadyRunning()) {
    console.log(`Belter is already running at http://localhost:${port}`);
    openBrowser();
    return;
  }
  if (error.code === 'EADDRINUSE' && port < BASE_PORT + 10 && !process.env.PORT) {
    port += 1;
    server.listen(port, HOST);
    return;
  }
  console.error(`Belter could not start: ${error.message}`);
  process.exit(1);
});

server.on('listening', () => {
  console.log('');
  console.log('  BELTER — karaoke that scores the singer');
  console.log(`  http://localhost:${port}`);
  console.log('  local only · your voice stays on this device');
  console.log('  press Ctrl+C to stop');
  console.log('');
  if (OPEN) openBrowser();
});

server.listen(port, HOST);
