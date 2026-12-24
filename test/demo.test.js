'use strict';
// Plays every lesson the way it asks to be played, and tries the wrong things too.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../public/js/engine.js');
const D = require('../public/js/demo.js');

D.LESSONS.forEach((L, n) => test(`lesson ${n + 1}, ${L.title}: every step can be done, and nothing else moves it on`, async () => {
  const link = D.start(n, { name: 'Ann', bird: n % 2 ? 2 : 5 });
  link.pace = 0.002;
  let P, mine, nudges = 0, asked = 0;
  const done = new Promise((res, rej) => {
    setTimeout(() => rej(new Error('stuck at step: ' + JSON.stringify(link.step))), 5000);
    link.on.state = (p, m) => { P = p; mine = m; };
    link.on.nudge = () => { nudges++; };
    link.on.coach = (st) => {
      if (st.say) assert.ok(st.say.length <= 125, 'short enough to read on a phone: ' + st.say.length + ' ' + st.say);
      setImmediate(() => {
        if (st.end) return res();
        if (st.bot !== undefined) { link.send({ t: 'next' }); return; }
        if (!st.want) { link.send({ t: 'act', m: { a: 'draw' } }); link.send({ t: 'next' }); return; }
        asked++;
        // every legal move: some are asked for, all others only earn a hint
        const V = { ...P.g, rules: P.rules }, me = mine[0], o = E.options(V, 0, me.hand, me.drawn), all = [];
        for (const c of o.cards) {
          const others = me.hand.filter((x) => x !== c);
          if (E.wild(c)) for (let f = 0; f < 4; f++) all.push({ a: 'play', c, f });
          else if (E.CARDS[c].k === 'magpie' && me.hand.length > 2) for (const g of others) all.push({ a: 'play', c, g, to: 1 }, { a: 'play', c, g, to: 2 });
          else all.push({ a: 'play', c });
        }
        if (o.draw) all.push({ a: 'draw' });
        if (o.keep) all.push({ a: 'keep' });
        if (o.doubt) all.push({ a: 'doubt' });
        if (o.call) all.push({ a: 'call' });
        if (o.catch >= 0) all.push({ a: 'catch', who: o.catch });
        const right = all.filter((m) => st.want(m)), wrong = all.filter((m) => !st.want(m));
        assert.ok(right.length, 'the move it asks for is possible: ' + st.say);
        for (const m of wrong) { const k = nudges; link.send({ t: 'act', m }); assert.equal(nudges, k + 1); assert.equal(link.step, st); }
        const cards = st.glow.filter((x) => !/^[.#]/.test(x));
        assert.ok(!cards.length || cards.some((x) => me.hand.some((id) => D.same(id, x))), 'a glowing card is in the hand: ' + cards);
        link.send({ t: 'act', m: right[right.length - 1] });
      });
    };
  });
  link.begin();
  await done;
  assert.ok(asked >= 3);
  if (n === 3) { assert.equal(P.phase, 'over'); assert.equal(P.g.winner, 0); }
  link.close();
}));
