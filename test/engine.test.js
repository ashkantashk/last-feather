'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../public/js/engine.js');

const id = (f, k, n = -1, skip = 0) => E.CARDS.filter((c) => c.f === f && c.k === k && c.n === n)[skip].id;
const F = 0, K = 1, C = 2, R = 3, ANY = E.ANY;

/** A table laid out by hand, for one rule at a time. */
function table(hands, top, more = {}) {
  const S = E.create(hands.length, more.rules, 7);
  E.deal(S);
  S.hands = hands.map((h) => h.slice());
  const used = new Set(hands.flat().concat(top));
  S.draw = E.CARDS.map((c) => c.id).filter((x) => !used.has(x));
  S.pile = [top];
  S.flock = more.flock ?? E.CARDS[top].f;
  S.turn = 0; S.dir = 1; S.phase = 'play';
  if (more.next) S.draw.push(...more.next.slice().reverse().map((x) => (S.draw.splice(S.draw.indexOf(x), 1), x)));
  return S;
}
const kinds = (r) => r.ev.map((e) => e.e).join(' ');

test('the deck has 116 cards: 27 in each flock and 8 wild', () => {
  assert.equal(E.CARDS.length, 116);
  for (let f = 0; f < 4; f++) assert.equal(E.CARDS.filter((c) => c.f === f).length, 27);
  assert.equal(E.CARDS.filter((c) => c.f === ANY).length, 8);
});

test('match by flock, by number, by action, or with a wild card', () => {
  const top = id(F, 'num', 7);
  assert.ok(E.fits(id(F, 'num', 2), top, F));
  assert.ok(E.fits(id(K, 'num', 7), top, F));
  assert.ok(!E.fits(id(K, 'num', 2), top, F));
  assert.ok(!E.fits(id(K, 'perch'), top, F));
  assert.ok(E.fits(id(K, 'perch'), id(F, 'perch'), F));
  assert.ok(E.fits(id(ANY, 'mixed'), top, F));
  assert.ok(!E.fits(id(K, 'num', 7), id(ANY, 'mixed'), F), 'after a wild card only the flock counts');
});

test('perch skips, crosswind turns the wind, and with two players both give another turn', () => {
  let S = table([[id(F, 'perch'), 1, 2], [3, 4], [5, 6]], id(F, 'num', 0));
  E.act(S, 0, { a: 'play', c: id(F, 'perch') });
  assert.equal(S.turn, 2);
  S = table([[id(F, 'cross'), 1, 2], [3, 4], [5, 6]], id(F, 'num', 0));
  E.act(S, 0, { a: 'play', c: id(F, 'cross') });
  assert.deepEqual([S.turn, S.dir], [2, -1]);
  S = table([[id(F, 'cross'), 1, 2], [3, 4]], id(F, 'num', 0));
  E.act(S, 0, { a: 'play', c: id(F, 'cross') });
  assert.equal(S.turn, 0);
});

test('gust: two feathers and a lost turn; gusts add up when stacking', () => {
  const g = (f, i) => id(f, 'gust', -1, i);
  let S = table([[g(F, 0), 1, 2], [3, 4], [5, 6]], id(F, 'num', 0));
  let r = E.act(S, 0, { a: 'play', c: g(F, 0) });
  assert.equal(kinds(r), 'play draw', 'nothing to answer with, so it lands at once');
  assert.deepEqual([S.hands[1].length, S.turn], [4, 2]);
  S = table([[g(F, 0), 1, 2], [g(K, 0), 3, 4], [5, 6, 8]], id(F, 'num', 0));
  E.act(S, 0, { a: 'play', c: g(F, 0) });
  assert.deepEqual([S.phase, S.turn, S.hit.n], ['hit', 1, 2]);
  assert.equal(E.act(S, 1, { a: 'play', c: 3 }).ok, false, 'only a gust or storm answers');
  E.act(S, 1, { a: 'play', c: g(K, 0) });
  assert.deepEqual([S.hands[2].length, S.turn], [7, 0]);
  S = table([[g(F, 0), 1, 2], [g(K, 0), 3, 4], [5, 6]], id(F, 'num', 0), { rules: { stack: false } });
  E.act(S, 0, { a: 'play', c: g(F, 0) });
  assert.deepEqual([S.hands[1].length, S.turn], [5, 2], 'no stacking: it lands even though a gust is in hand');
});

test('stacking: +2 on +2, +4 on +2 and +4 on +4, but no +2 on +4, and the numbers add up', () => {
  const g = (i) => id([F, K, C, R][i], 'gust'), st = (i) => id(ANY, 'storm', -1, i);
  const low = { gust: g(0), storm: st(0) }, top = { gust: g(1), storm: st(1) }, worth = { gust: 2, storm: 4 };
  for (const a of ['gust', 'storm']) for (const b of ['gust', 'storm']) {
    const may = !(a === 'storm' && b === 'gust'), what = `+${worth[b]} on +${worth[a]}`;
    // the one who is hit holds nothing but this answer, and a card of the flock in play as well: that does not matter here
    const S = table([[low[a], 1, 2, 60], [top[b], id(F, 'num', 9), 40], [70, 71, 72]], id(F, 'num', 0), { rules: { doubt: false } });
    assert.ok(E.act(S, 0, { a: 'play', c: low[a], f: F }).ok);
    if (!may) { assert.deepEqual([S.turn, S.hands[1].length], [2, 7], what + ': no answer, so it lands at once'); continue; }
    assert.deepEqual([S.phase, S.turn, S.hit.n], ['hit', 1, worth[a]], what);
    const o = E.options(E.pub(S), 1, S.hands[1], -1);
    assert.deepEqual([o.cards, o.draw, o.doubt], [[top[b]], true, false], what + ': offered, and nothing else is');
    assert.equal(E.act(S, 1, { a: 'play', c: id(F, 'num', 9) }).ok, false, 'an ordinary card does not answer');
    assert.ok(E.act(S, 1, { a: 'play', c: top[b], f: R }).ok, what);
    assert.deepEqual([S.hands[2].length, S.turn, S.phase], [3 + worth[a] + worth[b], 0, 'play'], what + ': the third player draws the sum');
  }
  // three in a row, and a Storm that answers cannot be doubted
  const S = table([[g(0), 1, 2], [g(1), 3, 4], [st(0), 5, 6], [st(1), 7, 8], [70]], id(F, 'num', 0));
  E.act(S, 0, { a: 'play', c: g(0) }); E.act(S, 1, { a: 'play', c: g(1) }); E.act(S, 2, { a: 'play', c: st(0), f: K });
  assert.deepEqual([S.phase, S.turn, S.hit.n], ['hit', 3, 8]);
  assert.equal(E.options(E.pub(S), 3, S.hands[3], -1).doubt, false);
  assert.equal(E.act(S, 3, { a: 'doubt' }).ok, false);
  E.act(S, 3, { a: 'play', c: st(1), f: C });
  assert.deepEqual([S.hands[4].length, S.turn], [13, 0], '2 + 2 + 4 + 4 = 12');
});

test('two cards left, hit by a +2, and a +4 in hand: the call is allowed, and true', () => {
  const st = id(ANY, 'storm'), S = table([[id(F, 'gust'), 1, 2], [st, 40], [70, 71]], id(F, 'num', 0));
  E.act(S, 0, { a: 'play', c: id(F, 'gust') });
  assert.ok(E.options(E.pub(S), 1, S.hands[1], -1).call);
  assert.ok(E.act(S, 1, { a: 'call' }).ok);
  assert.equal(kinds(E.act(S, 1, { a: 'play', c: st, f: K })), 'play call draw');
  assert.deepEqual([S.hands[1].length, S.hands[2].length, S.vuln], [1, 8, -1]);
});

test('what cards are worth: 0 to 9 as they are, actions 20, wild cards 50', () => {
  for (const c of E.CARDS) assert.equal(c.p, c.k === 'num' ? c.n : c.f === ANY ? 50 : 20);
});

test('storm: a doubted bluff turns back, an honest one costs the doubter six', () => {
  const st = id(ANY, 'storm');
  let S = table([[st, id(F, 'num', 3), 60], [40, 41], [70, 71]], id(F, 'num', 0));
  E.act(S, 0, { a: 'play', c: st, f: K });
  assert.deepEqual([S.phase, S.turn, S.flock], ['hit', 1, K]);
  assert.ok(!('ok' in E.pub(S).hit), 'the bluff is not given away');
  let r = E.act(S, 1, { a: 'doubt' });
  assert.equal(r.ev[0].ok, 1);
  assert.deepEqual([S.hands[0].length, S.hands[1].length, S.turn, S.phase], [6, 2, 1, 'play']);
  S = table([[st, id(K, 'num', 3), 60], [40, 41], [70, 71]], id(F, 'num', 0));
  E.act(S, 0, { a: 'play', c: st, f: K });
  r = E.act(S, 1, { a: 'doubt' });
  assert.equal(r.ev[0].ok, 0);
  assert.deepEqual([S.hands[1].length, S.turn], [8, 2]);
});

test('magpie: one feather changes hands, and you always keep one', () => {
  const m = id(F, 'magpie');
  let S = table([[m, 1, 30, 31], [40], [70, 71]], id(F, 'num', 0));
  S.called[1] = true;
  assert.equal(E.act(S, 0, { a: 'play', c: m }).ok, false, 'must say who gets what');
  assert.equal(E.act(S, 0, { a: 'play', c: m, to: 0, g: 30 }).ok, false, 'not to yourself');
  const r = E.act(S, 0, { a: 'play', c: m, to: 1, g: 30 });
  assert.equal(kinds(r), 'play gift');
  assert.deepEqual([S.hands[0], S.hands[1], S.called[1]], [[1, 31], [40, 30], false]);
  S = table([[m, 1], [40], [70, 71]], id(F, 'num', 0));
  assert.ok(E.act(S, 0, { a: 'play', c: m }).ok);
  assert.equal(S.hands[0].length, 1);
});

test('last feather: forget to call and you can be caught, until the next move', () => {
  const start = () => table([[1, 40], [2, 3, 41], [70, 71]], id(F, 'num', 0));
  let S = start();
  E.act(S, 0, { a: 'play', c: 1 });
  assert.equal(S.vuln, 0);
  assert.equal(E.act(S, 0, { a: 'catch' }).ok, false);
  E.act(S, 2, { a: 'catch', who: 0 });
  assert.deepEqual([S.hands[0].length, S.vuln, S.turn], [3, -1, 1]);
  S = start();
  E.act(S, 0, { a: 'call' });
  E.act(S, 0, { a: 'play', c: 1 });
  assert.equal(S.vuln, -1);
  S = start();
  E.act(S, 0, { a: 'play', c: 1, call: true });
  assert.deepEqual([S.vuln, S.called[0]], [-1, true]);
  S = start();
  E.act(S, 0, { a: 'play', c: 1 });
  assert.ok(E.act(S, 0, { a: 'call' }).ok, 'a late call still saves you');
  S = start();
  E.act(S, 0, { a: 'play', c: 1 });
  E.act(S, 1, { a: 'play', c: 2 });
  assert.equal(E.act(S, 2, { a: 'catch', who: 0 }).ok, false, 'too late');
});

test('drawing: play it or keep it; "until" draws to the first that fits', () => {
  let S = table([[30, 31], [40, 41]], id(F, 'num', 0), { next: [5] });
  E.act(S, 0, { a: 'draw' });
  assert.deepEqual([S.phase, S.drawn, S.turn], ['drawn', 5, 0]);
  assert.equal(E.act(S, 0, { a: 'play', c: 30 }).ok, false);
  E.act(S, 0, { a: 'keep' });
  assert.equal(S.turn, 1);
  S = table([[30, 31], [40, 41]], id(F, 'num', 0), { next: [32, 33, 34, 6], rules: { until: true } });
  const r = E.act(S, 0, { a: 'draw' });
  assert.deepEqual([r.ev[0].n, S.phase, S.drawn], [4, 'drawn', 6]);
});

test('jump in with the identical card', () => {
  const a = id(F, 'num', 5, 0), b = id(F, 'num', 5, 1);
  let S = table([[1, 2, 3], [40, 41, 42], [b, 70, 71]], a, { rules: { jump: true } });
  assert.ok(E.act(S, 2, { a: 'play', c: b }).ok);
  assert.equal(S.turn, 0);
  S = table([[1, 2, 3], [40, 41, 42], [b, 70, 71]], a);
  assert.equal(E.act(S, 2, { a: 'play', c: b }).ok, false);
});

test('the winner scores what the others still hold, and a parting gust still lands', () => {
  const g = id(F, 'gust');
  const S = table([[g], [id(K, 'num', 9), id(ANY, 'mixed')], [id(C, 'perch')]], id(F, 'num', 0), { next: [id(R, 'num', 4), id(R, 'num', 6)] });
  E.act(S, 0, { a: 'play', c: g });
  assert.equal(S.phase, 'over');
  assert.equal(S.won, 9 + 50 + 20 + 4 + 6);
  assert.deepEqual(E.pub(S).hands.length, 3);
});

test('nobody can say "last feather" when it is not true', () => {
  const m = id(F, 'magpie'), km = id(K, 'magpie');
  const offered = (S, s = 0) => E.options(E.pub(S), s, S.hands[s], S.turn === s ? S.drawn : -1).call;
  const refused = (S, why, s = 0) => { assert.equal(offered(S, s), false, why); const r = E.act(S, s, { a: 'call' }); assert.deepEqual([r.ok, r.ev.length, S.called[s]], [false, 0, false], why); };
  const kfs = E.CARDS.filter((c) => c.f === K && c.k === 'num' && c.n > 0).map((c) => c.id);
  // Flamingo 0 is on the pile; cards 1 and up are Flamingos too
  refused(table([[1, 2, 3], [40], [70, 71]], id(F, 'num', 0)), 'three cards');
  refused(table([[1, 2, 3, 4, 5, m], [40], [70, 71]], id(F, 'num', 0)), 'six cards, a Magpie among them');
  refused(table([[km, kfs[0], kfs[1]], [40], [70, 71]], id(F, 'num', 0)), 'three cards and a Magpie that does not fit');
  refused(table([[kfs[0], kfs[2]], [1], [70, 71]], id(F, 'num', 0)), 'two cards, but neither fits');
  let S = table([[1, 2], [3, 4], [70, 71]], id(F, 'num', 0));
  refused(S, 'two cards, but somebody else is on turn', 1);
  S.phase = 'hit'; S.hit = { n: 2, k: 'gust', from: 2, ans: 0, ok: true };
  refused(S, 'two cards, but a Gust has to be taken');

  // the promise is heard only with the card that keeps it
  S = table([[1, kfs[0]], [40], [70, 71]], id(F, 'num', 0));
  assert.equal(offered(S), true);
  let r = E.act(S, 0, { a: 'call' });
  assert.deepEqual([r.ok, r.ev], [true, []], 'nothing is heard yet');
  r = E.act(S, 0, { a: 'play', c: 1 });
  assert.equal(kinds(r), 'play call');
  assert.deepEqual([S.hands[0].length, S.vuln], [1, -1]);
  // changed their mind and drew instead: nobody ever hears it, and it is not kept for later
  S = table([[1, kfs[0]], [40], [70, 71]], id(F, 'num', 0));
  E.act(S, 0, { a: 'call' });
  r = E.act(S, 0, { a: 'draw' });
  assert.ok(!r.ev.some((e) => e.e === 'call'));
  assert.equal(S.called[0], false);
  // three cards: a Magpie that fits takes two along, any other card does not
  S = table([[m, 1, 2], [40], [70, 71]], id(F, 'num', 0));
  assert.ok(E.act(S, 0, { a: 'call' }).ok);
  r = E.act(S, 0, { a: 'play', c: 1 });
  assert.deepEqual([kinds(r), S.hands[0].length, S.called[0], S.vuln], ['play', 2, false, -1], 'two are left, so nothing was said');
  S = table([[m, 1, 2], [40], [70, 71]], id(F, 'num', 0));
  assert.equal(kinds(E.act(S, 0, { a: 'play', c: m, to: 1, g: 1, call: true })), 'play gift call');
  // somebody jumps in: the turn is gone, and so is the promise
  S = table([[1, kfs[0]], [E.CARDS.find((c) => c.f === F && c.k === 'num' && c.n === 1 && c.id !== 1).id, 50, 51], [70, 71]], 1, { rules: { jump: true } });
  S.hands[0] = [2, kfs[0]];
  assert.ok(E.act(S, 0, { a: 'call' }).ok);
  assert.ok(E.act(S, 1, { a: 'play', c: S.hands[1][0] }).ok);
  assert.equal(S.called[0], false);
});

test('30,000 random rounds: no dead ends, no lost or doubled cards, options and rules agree', () => {
  const dice = { rng: 12345 };
  const rand = (n) => (E.rnd(dice) * n) | 0;
  let longest = 0, moves = 0, calls = 0;
  for (let g = 0; g < 30000; g++) {
    const n = 2 + (g % 7);
    const S = E.create(n, { deal: 3 + rand(8), stack: !!rand(2), doubt: !!rand(2), magpie: !!rand(2), until: !!rand(2), jump: !!rand(2) }, g * 7919);
    E.deal(S);
    const deck = E.CARDS.filter((c) => S.rules.magpie || c.k !== 'magpie').length;
    let k = 0;
    while (S.phase !== 'over') {
      if (++k > 6000) assert.fail('round ' + g + ' never ends');
      const V = E.pub(S);
      const seat = rand(4) ? S.turn : rand(n);
      const hand = S.hands[seat];
      const o = E.options(V, seat, hand, S.turn === seat ? S.drawn : -1);
      const all = [];
      for (const c of o.cards) {
        const m = { a: 'play', c };
        if (E.wild(c)) m.f = rand(4);
        if (E.CARDS[c].k === 'magpie' && hand.length >= 3) {
          m.to = (seat + 1 + rand(n - 1)) % n;
          m.g = hand.filter((x) => x !== c)[rand(hand.length - 1)];
        }
        all.push(m);
      }
      if (o.draw) all.push({ a: 'draw' });
      if (o.keep) all.push({ a: 'keep' });
      if (o.doubt) all.push({ a: 'doubt' });
      if (o.call) all.push({ a: 'call' });
      if (o.catch >= 0) all.push({ a: 'catch', who: o.catch });
      if (seat === S.turn) assert.ok(all.length, 'the player on turn can always do something');
      // every card not offered must be refused
      if (g % 10 === 0) for (const c of hand) if (!o.cards.includes(c)) {
        const T = E.clone(S);
        assert.equal(E.act(T, seat, { a: 'play', c, f: 0, to: (seat + 1) % n, g: hand.find((x) => x !== c) }).ok, false);
      }
      if (g % 10 === 0 && !o.call) assert.equal(E.act(E.clone(S), seat, { a: 'call' }).ok, false, 'a call that is not offered is refused');
      if (!all.length) continue;
      // random, but someone who can play mostly does; otherwise hands only grow
      const res = E.act(S, seat, all[rand(10) ? rand(o.cards.length || all.length) : rand(all.length)]);
      assert.ok(res.ok, res.why);
      moves++;
      for (const e of res.ev) if (e.e === 'call') { calls++; assert.equal(S.hands[e.s].length, 1, 'whoever says it holds one card'); }
      if (k % 7 === 0) {
        const cards = S.draw.concat(S.pile, ...S.hands);
        assert.equal(cards.length, deck);
        assert.equal(new Set(cards).size, deck);
      }
    }
    longest = Math.max(longest, k);
    assert.ok(S.winner >= 0);
  }
  console.log('   ', moves.toLocaleString('en'), 'moves checked,', calls.toLocaleString('en'), 'calls, all of them true; longest round', longest, 'steps');
});

test('a match runs on to the target score, and the deal passes round', () => {
  const S = E.create(3, { target: 200 }, 99);
  let firsts = [];
  do {
    E.deal(S); firsts.push(S.first);
    let k = 0;
    while (S.phase !== 'over' && k++ < 5000) {
      const o = E.options(E.pub(S), S.turn, S.hands[S.turn], S.drawn);
      const c = o.cards[0];
      const h = S.hands[S.turn];
      E.act(S, S.turn, c === undefined ? { a: o.draw ? 'draw' : 'keep' } : { a: 'play', c, f: 1, to: (S.turn + 1) % 3, g: h.find((x) => x !== c), call: true });
    }
  } while (!S.done && S.round < 60);
  assert.ok(S.done && Math.max(...S.scores) >= 200);
  assert.equal(firsts[1], (firsts[0] + 1) % 3);
});

test('a match over a set number of rounds goes to whoever has most points, and a tie plays on', () => {
  const S = E.create(3, { rounds: 3 }, 5);
  const end = (seat, others) => { // finish a round at once: this seat plays its last card
    E.deal(S);
    const f = S.flock, low = E.CARDS.filter((c) => c.f === f && c.k === 'num' && c.n > 0).map((c) => c.id);
    S.turn = seat; S.phase = 'play';
    S.hands = S.hands.map((_, s) => (s === seat ? [low[0]] : others[s] || [0]));
    assert.ok(E.act(S, seat, { a: 'play', c: low[0] }).ok);
    assert.equal(S.phase, 'over');
  };
  const twenty = E.CARDS.find((c) => c.k === 'perch').id, fifty = E.CARDS.find((c) => c.k === 'storm').id;
  end(0, { 1: [twenty], 2: [] });
  assert.deepEqual([S.round, S.done, S.champ, S.winner, S.scores[0]], [1, false, -1, 0, 20]);
  end(1, { 0: [fifty], 2: [] });
  end(2, { 0: [twenty], 1: [] });
  assert.deepEqual([S.round, S.done, S.champ, S.winner], [3, true, 1, 2], 'the last round went to one bird, the match to another');
  S.scores = [30, 50, 0]; // now let it end level
  S.round = 2;
  end(0, { 1: [twenty], 2: [] });
  assert.deepEqual([S.scores, S.done, S.champ], [[50, 50, 0], false, -1], 'level at the top');
  end(2, { 0: [twenty], 1: [] });
  assert.equal(S.done, false, 'still level, although somebody else scored');
  end(1, { 0: [twenty], 2: [] });
  assert.deepEqual([S.round, S.done, S.champ], [5, true, 1]);
});

test('a single round is a match of its own, whatever it scores', () => {
  for (const rules of [{}, { rounds: 1 }]) {
    const S = E.create(2, rules, 3);
    E.deal(S);
    const zero = E.CARDS.filter((c) => c.k === 'num' && c.n === 0).map((c) => c.id);
    S.flock = E.CARDS[zero[1]].f; S.turn = 1; S.hands = [[zero[0]], [zero[1]]];
    E.act(S, 1, { a: 'play', c: zero[1] });
    assert.deepEqual([S.won, S.done, S.champ], [0, true, 1]);
  }
});

test('rules from outside are cleaned', () => {
  assert.deepEqual(E.cleanRules({ deal: 99, stack: 'yes', nope: 1, target: -5, rounds: 1e9 }), { ...E.RULES, deal: 10, stack: true, target: 0, rounds: 50 });
  assert.deepEqual(E.cleanRules(null), E.RULES);
});
