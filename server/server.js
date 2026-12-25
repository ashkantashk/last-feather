#!/usr/bin/env node
/* Last Feather server. No dependencies: `node server/server.js`, then open the
 * address it prints. Everyone on the same Wi-Fi can join from a browser; put it
 * on a public host and it works the same for the whole internet.
 *
 * It serves the page and runs the tables, so no player ever receives another
 * player's hand, and a phone that falls asleep does not stop the game.
 *
 *   PORT=8080       port to listen on (the next free one if it is taken)
 *   PACE=1          speed of the computer birds; 0.5 is twice as fast
 */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { Table, newCode } = require('../public/js/table.js');
const QR = require('../public/js/qr.js');

const ROOT = path.join(__dirname, '..', 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json' };
const MAX_TABLES = 500, MAX_MESSAGE = 8192;
const pace = Number(process.env.PACE) || 1;
let port = Number(process.env.PORT || process.argv[2]) || 8080;

const addresses = () => Object.values(os.networkInterfaces()).flat()
  .filter((a) => a && a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
  .map((a) => a.address)
  .sort((a, b) => home(b) - home(a));
const home = (ip) => (ip.startsWith('192.168.') ? 3 : ip.startsWith('10.') ? 2 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 1 : 0);

// ---- the page ----------------------------------------------------------

const server = http.createServer((req, res) => {
  const send = (code, type, body) => {
    res.writeHead(code, { 'content-type': type, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain', 'Only GET');
  let name;
  try { name = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { return send(400, 'text/plain', 'Bad address'); }
  if (name === '/') name = '/index.html';
  if (name === '/js/env.js') return send(200, TYPES['.js'], 'window.LF_ENV = ' + JSON.stringify({ server: true, urls: addresses().map((ip) => `http://${ip}:${port}`) }) + ';\n');
  if (name === '/health') return send(200, 'text/plain', 'ok');
  const file = path.join(ROOT, path.normalize(name));
  if (!file.startsWith(ROOT + path.sep)) return send(404, 'text/plain', 'Not found');
  fs.readFile(file, (err, data) => (err ? send(404, 'text/plain', 'Not found') : send(200, TYPES[path.extname(file)] || 'application/octet-stream', data)));
});

// ---- WebSocket, the part of RFC 6455 a browser uses --------------------

class Socket {
  constructor(sock) {
    this.sock = sock;
    this.buf = Buffer.alloc(0);
    this.parts = [];
    this.size = 0;
    this.alive = true;
    this.budget = 60;
    this.onmessage = this.onclose = () => {};
    sock.setNoDelay(true);
    sock.on('data', (d) => this.read(d));
    sock.on('error', () => {});
    sock.on('close', () => { clearInterval(this.beat); if (!this.over) { this.over = true; this.onclose(); } });
    this.beat = setInterval(() => { // a line that says nothing for 40 seconds is dead
      if (!this.alive) return sock.destroy();
      this.alive = false;
      this.frame(9, Buffer.alloc(0));
    }, 20000);
    this.refill = setInterval(() => { this.budget = Math.min(60, this.budget + 20); }, 1000);
    sock.on('close', () => clearInterval(this.refill));
  }
  frame(op, data) {
    if (this.sock.destroyed) return;
    const n = data.length;
    const head = n < 126 ? Buffer.from([128 | op, n]) : n < 65536 ? Buffer.from([128 | op, 126, n >> 8, n & 255]) : null;
    if (!head) return this.sock.destroy();
    this.sock.write(Buffer.concat([head, data]));
  }
  send(obj) { this.frame(1, Buffer.from(JSON.stringify(obj))); }
  end(code) { // say why, then ignore whatever is still on its way
    if (this.done) return;
    this.done = true;
    this.frame(8, Buffer.from([code >> 8, code & 255]));
    this.sock.end();
    setTimeout(() => this.sock.destroy(), 2000).unref();
  }
  read(d) {
    if (this.done) return;
    this.buf = Buffer.concat([this.buf, d]);
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      const fin = b[0] & 128, op = b[0] & 15;
      let n = b[1] & 127, at = 2;
      if (!(b[1] & 128) || (b[0] & 112)) return this.end(1002); // browsers always mask
      if (n === 126) { if (b.length < 4) return; n = b.readUInt16BE(2); at = 4; } else if (n === 127) return this.end(1009);
      if (n > MAX_MESSAGE) return this.end(1009);
      if (b.length < at + 4 + n) return;
      const mask = b.subarray(at, at + 4), data = Buffer.from(b.subarray(at + 4, at + 4 + n));
      for (let i = 0; i < n; i++) data[i] ^= mask[i & 3];
      this.buf = b.subarray(at + 4 + n);
      this.alive = true;
      if (op === 8) return this.end(1000);
      if (op === 9) { this.frame(10, data); continue; }
      if (op === 10) continue;
      if (op > 2) return this.end(1002);
      this.parts.push(data);
      this.size += n;
      if (this.size > MAX_MESSAGE) return this.end(1009);
      if (!fin) continue;
      const text = Buffer.concat(this.parts).toString('utf8');
      this.parts = []; this.size = 0;
      if (--this.budget < 0) return this.end(1008);
      let msg = null;
      try { msg = JSON.parse(text); } catch (e) { return this.end(1007); }
      this.onmessage(msg);
    }
  }
}

server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'];
  if (!key || (req.url || '').split('?')[0] !== '/ws' || String(req.headers.upgrade).toLowerCase() !== 'websocket') return sock.end('HTTP/1.1 400 Bad Request\r\n\r\n');
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  greet(new Socket(sock));
});

// ---- the tables --------------------------------------------------------

const tables = new Map(); // code -> {table, socks: peer -> Socket, empty: since when}

function newTable() {
  let code;
  do code = newCode(() => crypto.randomInt(1 << 30) / (1 << 30)); while (tables.has(code));
  const socks = new Map();
  const table = new Table({
    code, pace,
    sync: (P, priv) => { for (const [peer, s] of socks) s.send({ t: 'state', P, mine: priv.get(peer) || [] }); },
    tell: (peer, msg) => { const s = socks.get(peer); if (s) s.send(msg); },
  });
  const t = { table, socks, empty: Date.now() };
  tables.set(code, t);
  return t;
}

function greet(s) {
  const peer = crypto.randomBytes(9).toString('base64url');
  let at = null;
  s.onmessage = (m) => {
    if (!m || typeof m !== 'object') return;
    if (at) return at.table.hear(peer, m);
    if (m.t === 'host') {
      if (tables.size >= MAX_TABLES) return s.send({ t: 'no', why: 'The server is full. Try again later.', out: 1 });
      at = newTable();
    } else if (m.t === 'join') {
      const code = String(m.code || '').toUpperCase();
      at = tables.get(code);
      if (!at) return s.send({ t: 'no', why: /^[A-Z]{4}$/.test(code) ? 'There is no table with the code ' + code + '.' : 'A table code has four letters.', out: 1 });
    } else return;
    at.socks.set(peer, s);
    s.send({ t: 'in', code: at.table.code });
    if (at.table.join(peer, m) < 0) { at.socks.delete(peer); at = null; }
  };
  s.onclose = () => {
    if (!at) return;
    at.socks.delete(peer);
    at.table.gone(peer);
    if (!at.socks.size) at.empty = Date.now();
  };
}

setInterval(() => {
  for (const [code, t] of tables) {
    if (!t.socks.size && Date.now() - t.empty > 10 * 60000) { t.table.close(); tables.delete(code); } else t.table.tidy();
  }
}, 5000).unref();

// ---- start -------------------------------------------------------------

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && !process.env.PORT) { port++; server.listen(port); } else { console.error(e.message); process.exit(1); }
});
server.listen(port, () => {
  const urls = addresses().map((ip) => `http://${ip}:${port}`);
  console.log('\n  Last Feather is open.\n\n  On this computer:   http://localhost:' + port);
  if (urls.length) console.log('  On the same Wi-Fi:  ' + urls.join('\n                      ') + '\n\n' + QR.ascii(urls[0] + '/').replace(/^/gm, '  ') + '\n  Point a phone camera at the code. Stop with Ctrl+C.\n');
});
