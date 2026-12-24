'use strict';
// Bots against each other: is "hard" really harder?  node test/arena.js [games]
const E = require('../public/js/engine.js');
const B = require('../public/js/bots.js');

async function play(levels, seed, rules, opts) {
  const n = levels.length;
  const dice = { rng: seed * 31 + 7 };
  const rand = () => E.rnd(dice);
  const S = E.create(n, rules, seed);
  const minds = levels.map((_, s) => new B.Mind(s));
  const tell = (ev) => { const V = E.pub(S); minds.forEach((m, s) => m.see(V, ev.map((e) => (e.e === 'gift' && e.s !== s && e.to !== s ? { ...e, c: -1 } : e)))); };
  tell(E.deal(S));
  let k = 0;
  while (S.phase !== 'over' && k++ < 3000) {
    const s = S.turn;
    const m = await B.choose(levels[s], E.pub(S), s, S.hands[s].slice(), S.drawn, minds[s], rand, opts);
    const r = E.act(S, s, m);
    if (!r.ok) throw new Error(levels[s] + ' played an illegal move: ' + JSON.stringify(m) + ' ' + r.why);
    tell(r.ev);
    if (S.vuln >= 0) for (let i = 0; i < n; i++) if (i !== S.vuln && S.vuln >= 0 && rand() < B.LEVELS[levels[i]].catch) tell(E.act(S, i, { a: 'catch' }).ev);
  }
  return S;
}

async function match(label, levels, games, opts) {
  const wins = {}, seats = {};
  const t = Date.now();
  let turns = 0;
  for (let g = 0; g < games; g++) {
    const order = levels.map((_, i) => levels[(i + g) % levels.length]); // every level sits everywhere
    const S = await play(order, g + 1, {}, opts);
    const w = order[S.winner];
    wins[w] = (wins[w] || 0) + 1;
    turns += S.turns;
  }
  levels.forEach((l) => (seats[l] = (seats[l] || 0) + 1));
  const txt = Object.keys(seats).map((l) => {
    const p = (wins[l] || 0) / games, fair = seats[l] / levels.length;
    const se = Math.sqrt(p * (1 - p) / games);
    return `${l} ${(100 * p).toFixed(1)}% ±${(196 * se).toFixed(1)} (even: ${(100 * fair).toFixed(0)}%)`;
  }).join('   ');
  console.log(label.padEnd(26), txt, `  ~${Math.round(turns / games)} turns, ${((Date.now() - t) / games).toFixed(1)} ms a game`);
  return wins;
}
module.exports = { play, match };

if (require.main === module) (async () => {
  const k = +process.argv[2] || 400;
  await match('normal v easy', ['normal', 'easy'], k * 10);
  await match('normal v 3 easy', ['normal', 'easy', 'easy', 'easy'], k * 10);
  const o = { ms: 1e9, worlds: 24 };
  await match('hard v normal', ['hard', 'normal'], k, o);
  await match('hard v 3 normal', ['hard', 'normal', 'normal', 'normal'], k, o);
  await match('hard v 3 easy', ['hard', 'easy', 'easy', 'easy'], k, o);
})();
