'use strict';
// Starts the real server and plays over real WebSockets (Node 22 has a client built in).
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const E = require('../public/js/engine.js');

const PORT = 18000 + Math.floor(Math.random() * 2000);
let proc;
test.before(async () => {
  proc = spawn(process.execPath, [__dirname + '/../server/server.js'], { env: { ...process.env, PORT: String(PORT), PACE: '0.01' } });
  await new Promise((res, rej) => { proc.stdout.on('data', (d) => /open/.test(d) && res()); proc.on('exit', rej); });
});
test.after(() => proc.kill());

function player(hello, play = true) {
  const p = { states: 0, no: [], frames: [] };
  const ws = p.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  p.send = (m) => ws.send(JSON.stringify(m));
  ws.onopen = () => p.send(hello);
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'in') p.code = m.code;
    if (m.t === 'no') p.no.push(m.why);
    if (m.t !== 'state') return;
    p.P = m.P; p.mine = m.mine; p.states++; p.frames.push(e.data);
    if (!play || m.P.phase !== 'play' || !m.mine[0]) return;
    const V = { ...m.P.g, rules: m.P.rules }, me = m.mine[0];
    if (V.turn !== me.s) return;
    const o = E.options(V, me.s, me.hand, me.drawn), c = o.cards[0];
    p.send({ t: 'act', m: c === undefined ? { a: o.draw ? 'draw' : 'keep' } : { a: 'play', c, f: 1, to: (me.s + 1) % V.n, g: me.hand.find((x) => x !== c), call: true } });
  };
  p.until = async (fn, what) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > 15000) throw new Error('timed out: ' + what); await new Promise((r) => setTimeout(r, 5)); } };
  return p;
}

test('it serves the page and nothing outside it', async () => {
  const get = (p) => fetch(`http://127.0.0.1:${PORT}${p}`);
  assert.match(await (await get('/')).text(), /<title>Last Feather<\/title>/);
  assert.match(await (await get('/js/env.js')).text(), /"server":true/);
  for (const p of ['/../package.json', '/%2e%2e/package.json', '/..%2fserver%2fserver.js', '/nope']) assert.equal((await get(p)).status, 404, p);
  // a raw request, since fetch tidies the path itself
  const raw = await new Promise((r) => { let s = ''; const c = net.connect(PORT, '127.0.0.1', () => c.write('GET /../../../../etc/passwd HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n')); c.on('data', (d) => (s += d)); c.on('close', () => r(s)); });
  assert.match(raw, /^HTTP\/1\.1 404/);
});

test('three people on three connections finish a round', async () => {
  const a = player({ t: 'host', name: 'Ann', tok: 'ta' });
  await a.until(() => a.P, 'host in');
  assert.match(a.code, /^[A-Z]{4}$/);
  const b = player({ t: 'join', code: a.code.toLowerCase(), name: 'Ben', tok: 'tb' });
  const c = player({ t: 'join', code: a.code, name: 'Cy', tok: 'tc' });
  await a.until(() => a.P.seats.length === 3, 'all in');
  a.send({ t: 'start' });
  await a.until(() => a.P.phase === 'over' && b.P.phase === 'over' && c.P.phase === 'over', 'round over');
  // nobody was ever sent a hand that is not theirs: one seat each, always the same, all different
  const seats = [a, b, c].map((p) => {
    const mine = p.frames.map((f) => JSON.parse(f));
    for (const m of mine) {
      assert.deepEqual(m.mine.map((x) => x.s), [mine[0].mine[0].s]);
      if (m.P.phase === 'play') assert.ok(!m.P.g.hands);
    }
    return mine[0].mine[0].s;
  });
  assert.deepEqual(seats.slice().sort(), [0, 1, 2]);
  [a, b, c].forEach((p) => p.ws.close());
});

test('a dropped connection returns to the same seat and hand', async () => {
  const a = player({ t: 'host', name: 'Ann', tok: 'xa' }, false);
  await a.until(() => a.P, 'host in');
  const b = player({ t: 'join', code: a.code, name: 'Ben', tok: 'xb' }, false);
  await a.until(() => a.P.seats.length === 2, 'both in');
  a.send({ t: 'start' });
  await b.until(() => b.P.phase === 'play', 'started');
  const hand = b.mine[0].hand;
  b.ws.close();
  await a.until(() => a.P.seats[1].off === 1, 'seen as away');
  const again = player({ t: 'join', code: a.code, name: 'Ben', tok: 'xb' }, false);
  await again.until(() => again.P, 'back');
  assert.deepEqual(again.mine[0].hand, hand);
  assert.equal(again.P.seats.length, 2);
  a.ws.close(); again.ws.close();
});

test('wrong codes, broken messages and floods are turned away', async () => {
  const a = player({ t: 'join', code: 'ZZZZ', name: 'Ann', tok: 'q' });
  await a.until(() => a.no.length, 'told no');
  assert.match(a.no[0], /no table/);
  const bad = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const closed = new Promise((r) => { bad.onclose = (e) => r(e.code); });
  bad.onopen = () => bad.send('{nope');
  assert.equal(await closed, 1007);
  const flood = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const cut = new Promise((r) => { flood.onclose = (e) => r(e.code); });
  flood.onopen = () => { for (let i = 0; i < 300; i++) flood.send('{"t":"x"}'); };
  assert.equal(await cut, 1008);
  const big = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const over = new Promise((r) => { big.onclose = (e) => r(e.code); });
  big.onopen = () => big.send('x'.repeat(20000));
  assert.equal(await over, 1009);
  assert.equal((await fetch(`http://127.0.0.1:${PORT}/health`)).status, 200, 'still serving');
});
