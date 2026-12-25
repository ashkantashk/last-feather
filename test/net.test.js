/* Online tables on claude.ai: a live room in memory, where whatever one page says about itself
 * reaches every page in the room, and is at most 4 KB. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const F = require('../public/js/face.js');
const T = require('../public/js/table.js');

const SOURCE = fs.readFileSync(path.join(__dirname, '../public/js/net.js'), 'utf8');

function world() {
  const rooms = new Map(), said = [], big = [];
  function join(name, who) {
    if (!rooms.has(name)) rooms.set(name, { pages: new Map(), ears: new Set() });
    const r = rooms.get(name), me = { peer: who + '/' + name, presence: {} };
    r.pages.set(me.peer, me);
    const tell = (left) => { for (const e of r.ears) if (e.who !== me.peer || left.length) setTimeout(() => r.ears.has(e) && e.fn({ peers: [...r.pages.values()].filter((p) => p.peer !== e.who).map((p) => ({ peer: p.peer, sameTab: false, presence: JSON.parse(JSON.stringify(p.presence)) })), joined: [], left }), 1); };
    tell([]);
    return {
      async presence(x) { Object.assign(me.presence, x); const s = JSON.stringify(me.presence); said.push(s); big.push(Buffer.byteLength(s)); tell([]); },
      onPeers(fn) { const e = { who: me.peer, fn }; r.ears.add(e); tell([]); setTimeout(() => tell([]), 1); fn({ peers: [...r.pages.values()].filter((p) => p !== me).map((p) => ({ peer: p.peer, sameTab: false, presence: p.presence })), joined: [], left: [] }); return () => r.ears.delete(e); },
      onConnection(fn) { fn(true); return () => {}; },
      async leave() { r.pages.delete(me.peer); tell([{ peer: me.peer }]); },
      join: async (n) => join(n, who),
    };
  }
  /** One page that has the game open: its own net.js, and its own memory. */
  function page(who) {
    const keep = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
    const win = { LFTable: T, LFFace: F, crypto: globalThis.crypto, CompressionStream, DecompressionStream, claude: { use: async () => join('page', who) } };
    const slack = (f) => (fn, ms, ...a) => { const t = f(fn, ms, ...a); if (t.unref) t.unref(); return t; };
    new Function('window', 'localStorage', 'sessionStorage', 'document', 'setInterval', SOURCE)(win, keep(), keep(), { addEventListener() {}, hidden: false }, slack(setInterval));
    return win.LFNet.rooms;
  }
  return { page, said, big };
}
const until = async (fn, what, ms = 9000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timed out: ' + what); await new Promise((r) => setTimeout(r, 10)); } };
const jpeg = (fill) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]), Buffer.from('JFIF'), Buffer.from([0, 1, 1, 0, 0, 1, 0, 1, 0, 0]), Buffer.from([0xff, 0xc0, 0, 17, 8, 0, 144, 0, 144, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]), Buffer.alloc(4200, fill), Buffer.from([0xff, 0xd9])]).toString('base64');
const CAT = jpeg(7), DOG = jpeg(9);

test('pictures go round an online table, in 4 KB, and only people with a seat get to see them', async () => {
  const w = world(), A = w.page('a'), B = w.page('b'), C = w.page('c');
  for (const p of [A, B, C]) assert.ok(await p.open());
  const sit = async (link, mine) => { // what ui.js does with the pictures
    const x = { P: null, no: [], got: new Map(mine ? [[F.id(mine), mine]] : []) }, asked = new Set();
    link.on.no = (m) => x.no.push(m.why);
    link.on.face = (id, d) => x.got.set(id, d);
    link.on.state = (P, seats) => {
      x.P = P; x.mine = seats.map((m) => m.s);
      P.seats.forEach((s, i) => {
        if (s.fw && x.got.has(s.fw) && x.mine.includes(i) && !asked.has('up' + s.fw)) { asked.add('up' + s.fw); F.cut(x.got.get(s.fw)).forEach((d, n, all) => link.send({ t: 'face', s: i, id: s.fw, i: n, n: all.length, d })); }
        if (s.f && !x.got.has(s.f) && !asked.has(s.f)) { asked.add(s.f); link.send({ t: 'want', id: s.f }); }
      });
    };
    return x;
  };
  const a = await A.host({ pace: 0.01, faces: [[F.id(CAT), CAT]] }), at = await sit(a, CAT);
  a.seat({ name: 'Ada', bird: 1, face: F.id(CAT) });
  const b = await B.join(a.code, { name: 'Ben', bird: 2, face: F.id(DOG) }), bt = await sit(b, DOG);
  await until(() => at.P && at.P.seats[1] && at.P.seats[1].f === F.id(DOG), 'the picture of the guest');
  assert.strictEqual(a.table.faces.get(F.id(DOG)), DOG); // the table is on this page, so it can simply look
  await until(() => bt.got.get(F.id(CAT)) === CAT, 'the picture of the host');

  while (a.table.addBot('easy'));
  a.table.start(true); // eight at the table, and playing
  const c = await C.join(a.code, { name: 'Cat burglar', bird: 3, face: '' }), ct = await sit(c);
  await until(() => ct.no.length, 'no room');
  assert.strictEqual(ct.no[0], 'This table is full.');
  c.send({ t: 'want', id: F.id(CAT) }); // knows the code, and asks anyway
  a.table.hear(a.table.seats[1].peer, { t: 'want', id: F.id(CAT) }); // and a picture does pass by, for somebody else
  await new Promise((r) => setTimeout(r, 1500));
  assert.strictEqual(ct.got.size, 0, 'without a seat there is no key');

  assert.ok(Math.max(...w.big) <= 4096, 'too big for the room: ' + Math.max(...w.big));
  const all = w.said.join('\n');
  for (const d of [CAT, DOG]) assert.ok(F.cut(d).every((x) => !all.includes(x.slice(0, 60))), 'nobody else can read a picture');
  for (const l of [c, b, a]) l.close();
});
