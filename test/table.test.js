'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../public/js/engine.js');
const { Table, newCode } = require('../public/js/table.js');

/** A peer that only knows what the table tells it, and plays from that. */
function setup(opts = {}) {
  const box = { P: null, mine: new Map(), told: [] };
  const table = new Table({
    code: 'TEST', pace: 0.004,
    sync: (P, priv) => { box.P = JSON.parse(JSON.stringify(P)); box.mine = priv; box.n = (box.n || 0) + 1; if (opts.on) opts.on(box, table); },
    tell: (peer, msg) => box.told.push([peer, msg]), ...opts,
  });
  return { table, box };
}
function moveFor(P, me) {
  const V = { ...P.g, rules: P.rules };
  const o = E.options(V, me.s, me.hand, me.drawn);
  if (V.turn !== me.s) return null;
  const c = o.cards[0];
  if (c === undefined) return { a: o.draw ? 'draw' : 'keep' };
  return { a: 'play', c, f: 2, to: (me.s + 1) % V.n, g: me.hand.find((x) => x !== c), call: true };
}
const until = async (fn, ms = 20000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 3)); } };

test('two people and two bots play a whole match, each seeing only their own hand', async () => {
  let table;
  const peers = ['ann', 'ben'];
  const on = (box) => {
    const { P } = box;
    assert.ok(JSON.stringify(P).length < 2600, 'the public view stays small enough for a live room: ' + JSON.stringify(P).length);
    if (P.phase === 'play') assert.ok(!P.g.hands, 'no hands in the public view');
    for (const p of peers) for (const me of box.mine.get(p) || []) {
      if (P.phase === 'play') { const m = moveFor(P, me); if (m) setTimeout(() => table.hear(p, { t: 'act', s: me.s, m }), 1); }
    }
    if (P.phase === 'over' && !P.g.done) setTimeout(() => table.hear('ben', { t: 'next' }), 1);
  };
  const x = setup({ on });
  table = x.table;
  assert.equal(table.join('ann', { name: 'Ann', bird: 1, tok: 'a' }), 0);
  table.join('ben', { name: 'Ann', bird: 1, tok: 'b' });
  assert.deepEqual(x.box.P.seats.map((s) => s.n), ['Ann', 'Ann 2'], 'names stay different');
  assert.notEqual(x.box.P.seats[0].b, x.box.P.seats[1].b, 'birds stay different');
  table.hear('ben', { t: 'bot', level: 'hard' });
  assert.equal(table.seats.length, 2, 'only the host adds bots');
  table.hear('ann', { t: 'bot', level: 'hard' });
  table.hear('ann', { t: 'bot', level: 'easy' });
  table.hear('ann', { t: 'rules', rules: { target: 150, jump: true } });
  table.hear('ann', { t: 'start' });
  await until(() => x.box.P.phase === 'over' && x.box.P.g.done);
  assert.ok(Math.max(...x.box.P.g.scores) >= 150);
  assert.ok(x.box.P.g.round >= 1);
  table.close();
});

test('someone drops out: a bot covers for them, and they come back to the same hand', async () => {
  const x = setup();
  const { table, box } = x;
  table.join('p1', { name: 'Ann', tok: 'a' });
  table.join('p2', { name: 'Ben', tok: 'b' });
  table.hear('p1', { t: 'start' });
  table.S.turn = 1;
  table.gone('p2');
  assert.equal(box.P.seats[1].off, 1);
  table.seats[1].offAt = Date.now() - 60000;
  const before = table.S.turns;
  table.change([]);
  await until(() => table.S.turns > before);
  const hand = table.S.hands[1].slice();
  table.join('p9', { name: 'Ben', tok: 'b' });
  assert.ok(!box.P.seats[1].off);
  assert.deepEqual(box.mine.get('p9')[0].hand, hand);
  assert.equal(table.seats.length, 2);
  table.close();
});

test('leaving mid-round hands the seat to a bot; a latecomer waits for the next deal', () => {
  const { table, box } = setup({ pace: 50 });
  table.join('p1', { name: 'Ann', tok: 'a' });
  table.join('p2', { name: 'Ben', tok: 'b' });
  table.hear('p1', { t: 'start' });
  table.join('p3', { name: 'Cy', tok: 'c' });
  assert.equal(box.P.seats[2].wait, 1);
  assert.deepEqual(box.mine.get('p3')[0].hand, []);
  table.hear('p3', { t: 'act', m: { a: 'draw' } });
  table.leave('p1');
  assert.equal(box.P.seats[0].k, 'b');
  assert.equal(box.P.seats[1].h, 1, 'somebody else is host now');
  table.S.phase = 'over';
  table.hear('p2', { t: 'next' });
  assert.equal(table.S.n, 3);
  table.close();
});

test('nobody can move for someone else', () => {
  const { table, box } = setup({ pace: 50 });
  table.join('p1', { name: 'Ann', tok: 'a' });
  table.join('p2', { name: 'Ben', tok: 'b' });
  table.hear('p1', { t: 'start' });
  table.S.turn = 0;
  const turns = table.S.turns;
  table.hear('p2', { t: 'act', s: 0, m: { a: 'draw' } });
  assert.equal(table.S.turns, turns);
  assert.equal(box.told.at(-1)[0], 'p2');
  table.close();
});

test('one phone passed round: one peer plays several seats', async () => {
  let table;
  const on = (box) => {
    if (box.P.phase !== 'play') return;
    for (const me of box.mine.get('here')) { const m = moveFor(box.P, me); if (m) setTimeout(() => table.hear('here', { t: 'act', s: me.s, m }), 0); }
  };
  const x = setup({ on });
  table = x.table;
  ['Ann', 'Ben', 'Cy'].forEach((name, i) => table.join('here', { name, tok: 't' + i }));
  assert.equal(x.box.mine.get('here').length, 3);
  table.hear('here', { t: 'start' });
  await until(() => x.box.P.phase === 'over');
  table.close();
});

test('a language model plays a seat; nonsense and failures fall back to the bot', async () => {
  let calls = 0;
  const agent = async ({ text }) => {
    calls++;
    assert.match(text, /Your options:\n0\. /);
    if (calls % 4 === 1) return { move: 0, say: 'Mind the <b>wind', plan: 'keep Raven' };
    if (calls % 4 === 2) return { move: 99 };
    if (calls % 4 === 3) throw new Error('offline');
    return 'what?';
  };
  const x = setup({ agent });
  x.table.join('here', { name: 'Ann', tok: 'a' });
  x.table.addBot('claude'); x.table.addBot('easy');
  const says = [];
  x.table.o.sync = (P, priv) => {
    x.box.P = P;
    for (const e of P.ev) if (e.e === 'say') says.push(e.x);
    if (P.phase === 'play') { const m = moveFor(JSON.parse(JSON.stringify(P)), priv.get('here')[0]); if (m) setTimeout(() => x.table.hear('here', { t: 'act', m }), 0); }
  };
  for (let g = 0; g < 4; g++) { x.table.hear('here', { t: 'start' }); await until(() => x.table.S.phase === 'over', 90000); } // every bad answer costs a moment, and some rounds are long
  assert.ok(calls > 3, 'asked ' + calls + ' times');
  assert.ok(says.includes('Mind the  b wind'), says[0]);
  x.table.close();
});

test('a saved table picks up where it was', async () => {
  const { table } = setup({ pace: 50 });
  table.join('p1', { name: 'Ann', tok: 'a' });
  table.addBot('normal');
  table.hear('p1', { t: 'start' });
  const json = table.dump(), hand = table.S.hands[0].slice();
  table.close();
  let mine;
  const again = Table.load(json, { pace: 0.004, sync: (P, priv) => { mine = priv; } });
  again.join('new', { name: 'Ann', tok: 'a' });
  assert.deepEqual(mine.get('new')[0].hand, hand);
  again.close();
});

test('a bird can be renamed at any time, by its own player only, and the game goes on', () => {
  const { table, box } = setup({ pace: 50 });
  table.join('p1', { name: 'Ann', bird: 1, tok: 'a' });
  table.join('p2', { name: 'Ben', bird: 2, tok: 'b' });
  table.hear('p1', { t: 'start' });
  const ver = table.ver, hand = table.S.hands[1].slice();
  table.hear('p2', { t: 'me', name: '  Mo<b>mo  ', bird: 7 });
  assert.deepEqual([box.P.seats[1].n, box.P.seats[1].b], ['Mobmo', 7]);
  assert.equal(table.ver, ver, 'no bot has to think again');
  assert.deepEqual(table.S.hands[1], hand);
  table.hear('p2', { t: 'me', s: 0, name: 'Gotcha', bird: 7 });
  assert.equal(box.P.seats[0].n, 'Ann', 'nobody names somebody else');
  table.hear('p2', { t: 'me', name: 'Ann', bird: 1 });
  assert.deepEqual([box.P.seats[1].n, box.P.seats[1].b === 1], ['Ann 2', false], 'names and birds stay different');
  table.hear('p2', { t: 'me', name: '', bird: 99 });
  assert.equal(box.P.seats[1].n, 'Ann 2', 'an empty name changes nothing');
  table.close();
});

test('a match over three rounds: points add up, rounds won are counted, and a new match starts from nothing', async () => {
  const x = setup({ on: (box, table) => {
    if (box.P.phase === 'play') { const m = moveFor(box.P, box.mine.get('here')[0]); if (m) setTimeout(() => table.hear('here', { t: 'act', m }), 0); }
  } });
  const { table, box } = x;
  table.join('here', { name: 'Ann', tok: 'a' });
  table.addBot('normal'); table.addBot('easy');
  table.hear('here', { t: 'rules', rules: { rounds: 3, target: 0 } });
  let sum = 0;
  for (let r = 1; r <= 3; r++) {
    table.hear('here', { t: r === 1 ? 'start' : 'next' });
    await until(() => box.P.phase === 'over');
    sum += box.P.g.won;
    assert.equal(box.P.g.round, r);
    if (r < 3) assert.equal(box.P.g.done, false);
  }
  const g = box.P.g;
  assert.equal(g.scores.reduce((a, b) => a + b), sum);
  assert.equal(box.P.seats.reduce((a, s) => a + (s.w || 0), 0), 3);
  if (g.done) assert.equal(g.scores[g.champ], Math.max(...g.scores));
  while (!box.P.g.done) { table.hear('here', { t: 'next' }); await until(() => box.P.phase === 'over'); }
  table.hear('here', { t: 'next' });
  assert.deepEqual([box.P.g.round, Math.max(...box.P.g.scores), box.P.seats.some((s) => s.w)], [1, 0, false]);
  table.close();
});

test('leaving while the result is on show: the scores stay with the right birds', () => {
  const { table, box } = setup({ pace: 50 });
  ['Ann', 'Ben', 'Cy'].forEach((name, i) => table.join('p' + i, { name, tok: 't' + i }));
  table.hear('p0', { t: 'rules', rules: { rounds: 4 } });
  table.hear('p0', { t: 'start' });
  const S = table.S, last = E.CARDS.find((c) => c.f === S.flock && c.k === 'num' && c.n > 0).id;
  S.turn = 2; S.phase = 'play'; S.hands[2] = [last];
  table.hear('p2', { t: 'act', m: { a: 'play', c: last } });
  assert.equal(box.P.phase, 'over');
  table.leave('p0');
  assert.deepEqual(box.P.seats.map((s) => s.n), ['Ann', 'Ben', 'Cy'], 'the result still has all three');
  assert.equal(box.P.seats[1].h, 1, 'somebody else is host now');
  table.join('p9', { name: 'Ann', tok: 't0' });
  assert.ok(!box.P.seats[0].off, 'and Ann may change her mind');
  table.leave('p9');
  table.hear('p1', { t: 'next' });
  assert.deepEqual(box.P.seats.map((s) => s.n), ['Ben', 'Cy']);
  assert.equal(box.P.g.scores[1], S.won, 'Cy keeps the points');
  table.close();
});

test('a table saved by the first version still opens', () => {
  const { table } = setup({ pace: 50 });
  table.join('p1', { name: 'Ann', tok: 'a' });
  table.addBot('normal');
  table.hear('p1', { t: 'start' });
  const old = JSON.parse(table.dump());
  table.close();
  delete old.S.champ; delete old.S.rules.rounds; delete old.rules.rounds;
  for (const s of old.seats) delete s.wins;
  const again = Table.load(JSON.stringify(old), { pace: 50 });
  const S = again.S, last = E.CARDS.find((c) => c.f === S.flock && c.k === 'num' && c.n > 0).id;
  S.turn = 0; S.phase = 'play'; S.hands[0] = [last];
  again.move(0, { a: 'play', c: last });
  assert.deepEqual([S.done, S.champ], [true, 0]);
  again.close();
});

test('every bird has a drawing and a name of its own', () => {
  const T = require('../public/js/table.js'), root = { LFEngine: require('../public/js/engine.js') };
  new Function('self', require('node:fs').readFileSync(require.resolve('../public/js/art.js'), 'utf8'))(root);
  const names = root.LFArt.BIRDS;
  assert.deepEqual([names.length, T.BOT_NAMES.length], [T.BIRDS, T.BIRDS]);
  assert.deepEqual([new Set(names).size, new Set(T.BOT_NAMES).size], [T.BIRDS, T.BIRDS]);
  for (const x of ['Phoenix', 'Eagle']) assert.ok(names.includes(x));
  names.forEach((n, b) => { for (const k of [0, 1, 2, 7, 16, 30]) {
    const svg = root.LFArt.bird(b, k);
    assert.doesNotMatch(svg, /undefined|NaN|null/, n);
    assert.equal((svg.match(/<g\b/g) || []).length, (svg.match(/<\/g>/g) || []).length, n + ': every group is closed');
  } });
});

test('codes have no vowels and no look-alikes', () => { for (let i = 0; i < 500; i++) assert.match(newCode(), /^[BCDFGHJKLMNPQRSTVWXZ]{4}$/); });
