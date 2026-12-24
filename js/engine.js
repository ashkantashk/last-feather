/* Last Feather: the rules.
 *
 * Pure data in, events out. No timers, no DOM, no network, so the same file
 * runs in the page, in the Node server, in the Android app and in the tests.
 *
 *   const S = LFEngine.create(4, {stack: true}, seed);   // a match for 4 seats
 *   LFEngine.deal(S);                                    // start a round
 *   LFEngine.act(S, seat, {a: 'play', c: cardId});       // -> {ok, ev} or {ok: false, why}
 *
 * A card is a small integer, an index into CARDS.
 */
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LFEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---- the deck --------------------------------------------------------

  const FLOCKS = ['Flamingo', 'Kingfisher', 'Canary', 'Raven'];
  const ANY = 4; // the "flock" of cards that belong to no flock
  const POINTS = { perch: 20, cross: 20, gust: 20, magpie: 20, mixed: 50, storm: 50 };

  const CARDS = [];
  const add = (f, k, n, times) => {
    for (let i = 0; i < times; i++) CARDS.push({ id: CARDS.length, f, k, n, p: k === 'num' ? n : POINTS[k] });
  };
  for (let f = 0; f < 4; f++) {
    add(f, 'num', 0, 1);
    for (let n = 1; n <= 9; n++) add(f, 'num', n, 2);
    add(f, 'perch', -1, 2);  // next player misses a turn
    add(f, 'cross', -1, 2);  // the wind turns
    add(f, 'gust', -1, 2);   // next player draws 2
    add(f, 'magpie', -1, 2); // slip one of your feathers to a rival
  }
  add(ANY, 'mixed', -1, 4);  // choose the flock
  add(ANY, 'storm', -1, 4);  // choose the flock, next player draws 4

  const RULES = {
    deal: 7,       // feathers dealt to each player
    stack: true,   // answer a Gust with a Gust (or a Storm), the total passes on
    doubt: true,   // the next player may doubt a Storm
    magpie: true,  // Magpies are in the deck
    until: false,  // keep drawing until something fits
    jump: false,   // play an identical card out of turn
    target: 0,     // first to this many points wins the match; 0 = not played for points
    rounds: 0,     // most points after this many rounds wins; 0 = not counted
  };               // with neither, a single round decides
  const LIMITS = { deal: [3, 10], target: [0, 5000], rounds: [0, 50] };

  /** Rules from outside (a peer, saved settings) reduced to what the engine accepts. */
  function cleanRules(r) {
    const out = Object.assign({}, RULES);
    for (const k in RULES) {
      if (!r || r[k] === undefined || r[k] === null) continue;
      if (typeof RULES[k] === 'boolean') out[k] = !!r[k];
      else if (Number.isFinite(+r[k])) out[k] = Math.max(LIMITS[k][0], Math.min(LIMITS[k][1], Math.round(+r[k])));
    }
    return out;
  }

  // ---- randomness ------------------------------------------------------

  function rnd(S) { // mulberry32; the state lives in S, so a match can be replayed
    let t = (S.rng = (S.rng + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function shuffle(S, a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = (rnd(S) * (i + 1)) | 0;
      const x = a[i]; a[i] = a[j]; a[j] = x;
    }
    return a;
  }

  // ---- a match ---------------------------------------------------------

  function create(n, rules, seed) {
    if (!(n >= 2 && n <= 8)) throw new Error('2 to 8 players');
    return {
      n, rules: cleanRules(rules), rng: seed | 0,
      hands: Array.from({ length: n }, () => []),
      draw: [], pile: [],
      flock: 0, dir: 1, turn: 0,
      phase: 'idle',        // idle, play, drawn, hit, over
      drawn: -1,            // the feather just drawn, while phase is 'drawn'
      hit: null,            // {n, k, from, ans, ok}: feathers blowing at the player on turn
      called: Array(n).fill(false),
      vuln: -1,             // who forgot to call, while they can still be caught
      scores: Array(n).fill(0),
      round: 0, winner: -1, won: 0, // the round, who went out in it, and what that scored
      done: false, champ: -1,       // is the match over, and who won it
      first: -1, turns: 0, idle: 0,
    };
  }

  function deal(S) {
    const { n, rules } = S;
    S.round++;
    if (S.first < 0) S.first = (rnd(S) * n) | 0;
    else S.first = (S.first + 1) % n;
    const deck = CARDS.filter((c) => rules.magpie || c.k !== 'magpie').map((c) => c.id);
    shuffle(S, deck);
    S.hands = Array.from({ length: n }, () => []);
    for (let i = 0; i < rules.deal; i++) for (let s = 0; s < n; s++) S.hands[s].push(deck.pop());
    // the first feather up is always a plain number
    let i = deck.length - 1;
    while (CARDS[deck[i]].k !== 'num') i--;
    const up = deck.splice(i, 1)[0];
    S.draw = deck;
    S.pile = [up];
    S.flock = CARDS[up].f;
    S.dir = 1;
    S.turn = S.first;
    S.phase = 'play';
    S.drawn = -1;
    S.hit = null;
    S.called.fill(false);
    S.vuln = -1;
    S.winner = -1; S.won = 0; S.done = false; S.champ = -1;
    S.turns = 0; S.idle = 0;
    return [{ e: 'deal', s: S.first, c: up }];
  }

  // ---- what fits -------------------------------------------------------

  const wild = (id) => CARDS[id].f === ANY;

  /** Does card `id` fit on `top` while `flock` is in play? */
  function fits(id, top, flock) {
    const c = CARDS[id];
    if (c.f === ANY || c.f === flock) return true;
    const t = CARDS[top];
    if (t.f === ANY) return false;
    return c.k === t.k && c.n === t.n;
  }
  /** Can card `id` answer the feathers now blowing at you? */
  function answers(id, hit) {
    const k = CARDS[id].k;
    return k === 'storm' || (k === 'gust' && hit.k === 'gust');
  }
  function twin(a, b) {
    const x = CARDS[a], y = CARDS[b];
    return x.f !== ANY && x.f === y.f && x.k === y.k && x.n === y.n;
  }

  /**
   * Everything `seat` may do now, from the public view (see pub) and the
   * seat's own hand. The page, the bots and the host all ask this function,
   * so they agree on what is legal.
   */
  function options(V, seat, hand, drawn) {
    const o = { cards: [], draw: false, keep: false, doubt: false, call: false, catch: -1 };
    if (V.phase === 'idle' || V.phase === 'over' || V.phase === 'lobby') return o;
    const mine = V.turn === seat;
    if (V.vuln >= 0 && V.vuln !== seat) o.catch = V.vuln;
    if (V.phase === 'play') {
      if (mine) {
        o.cards = hand.filter((id) => fits(id, V.top, V.flock));
        o.draw = true;
      } else if (V.rules.jump) o.cards = hand.filter((id) => twin(id, V.top));
    } else if (mine && V.phase === 'drawn') {
      if (drawn >= 0) o.cards = [drawn];
      o.keep = true;
    } else if (mine && V.phase === 'hit') {
      if (V.rules.stack) o.cards = hand.filter((id) => answers(id, V.hit));
      o.draw = true;
      o.doubt = canDoubt(V);
    }
    o.call = !V.called[seat] && mayCall(V, seat, hand, o.cards);
    return o;
  }
  const canDoubt = (V) => !!(V.hit && V.rules.doubt && V.hit.k === 'storm' && !V.hit.ans);
  /** Would playing this card leave exactly one? A Magpie takes a second card along. */
  const leavesOne = (hand, id) => hand.length === 2 || (hand.length === 3 && CARDS[id].k === 'magpie');
  /**
   * "Last feather!" has to be true. Either one card is left and the call was
   * forgotten, or one of the cards that can be played right now leaves one.
   */
  function mayCall(V, seat, hand, cards) {
    if (hand.length === 1) return V.vuln === seat;
    return cards.some((id) => leavesOne(hand, id));
  }

  // ---- moving feathers -------------------------------------------------

  function pull(S, seat, k) { // from the nest to a hand; returns what arrived
    const got = [];
    for (let i = 0; i < k; i++) {
      if (!S.draw.length) {
        if (S.pile.length < 2) break;
        const top = S.pile.pop();
        S.draw = shuffle(S, S.pile);
        S.pile = [top];
      }
      const id = S.draw.pop();
      S.hands[seat].push(id);
      got.push(id);
    }
    if (got.length) grew(S, seat);
    return got;
  }
  function grew(S, seat) {
    if (S.hands[seat].length > 1) {
      S.called[seat] = false;
      if (S.vuln === seat) S.vuln = -1;
    }
  }
  const at = (S, k) => (((S.turn + S.dir * k) % S.n) + S.n) % S.n;
  function advance(S, k) {
    if (S.hands[S.turn].length !== 1) S.called[S.turn] = false;
    S.turn = at(S, k);
    S.phase = 'play';
    S.drawn = -1;
    S.turns++;
  }
  // the chance to catch someone ends when anybody else moves
  const settle = (S, seat) => { if (S.vuln >= 0 && S.vuln !== seat) S.vuln = -1; };

  function takeHit(S, ev) {
    const h = S.hit, s = S.turn;
    const got = pull(S, s, h.n);
    ev.push({ e: 'draw', s, n: got.length, why: h.k });
    S.hit = null;
    advance(S, 1);
  }
  function blow(S, ev) { // after a Gust or Storm: does the next player have a choice?
    const hand = S.hands[S.turn];
    if ((S.rules.stack && hand.some((id) => answers(id, S.hit))) || canDoubt(S)) S.phase = 'hit';
    else takeHit(S, ev);
  }

  /** Who has won the match, or -1 while it goes on. Level at the top after the last round: one more decides. */
  function champion(S) {
    const { target, rounds } = S.rules;
    if (!target && rounds < 2) return S.winner;
    const best = Math.max(...S.scores);
    const end = (target > 0 && best >= target) || (rounds > 1 && S.round >= rounds);
    return end && S.scores.filter((x) => x === best).length === 1 ? S.scores.indexOf(best) : -1;
  }
  function finish(S, seat, ev) {
    let pts = 0;
    S.hands.forEach((h, s) => { if (s !== seat) for (const id of h) pts += CARDS[id].p; });
    S.scores[seat] += pts;
    S.winner = seat;
    S.won = pts;
    S.champ = champion(S);
    S.done = S.champ >= 0;
    S.phase = 'over';
    S.hit = null; S.vuln = -1; S.drawn = -1;
    ev.push({ e: 'over', s: seat, n: pts });
  }

  // ---- moves -----------------------------------------------------------

  const no = (why) => ({ ok: false, why, ev: [] });

  /**
   * Moves: {a:'play', c, f?, to?, g?, call?}  f = flock for a wild card,
   *                                            to + g = who gets which feather from a Magpie
   *        {a:'draw'}  draw, or take what is blowing at you
   *        {a:'keep'}  keep the feather you just drew
   *        {a:'doubt'} doubt a Storm
   *        {a:'call'}  "Last feather!" With one card left it is heard at once. Before
   *                    that it is a promise: it is heard with the card that leaves one,
   *                    and forgotten if no such card is played.
   *        {a:'catch', who}
   */
  function act(S, seat, m) {
    if (S.phase === 'over' || S.phase === 'idle') return no('The round is over.');
    if (!(seat >= 0 && seat < S.n) || !m) return no('No such player.');
    const hand = S.hands[seat], ev = [];

    if (m.a === 'call') {
      if (S.called[seat]) return no('Already called.');
      if (!options(pub(S), seat, hand, S.turn === seat ? S.drawn : -1).call) return no('That is not your last feather.');
      S.called[seat] = true;
      if (hand.length > 1) return { ok: true, ev: [] };
      S.vuln = -1;
      return { ok: true, ev: [{ e: 'call', s: seat }] };
    }
    if (m.a === 'catch') {
      if (S.vuln < 0 || S.vuln === seat || (m.who !== undefined && m.who !== S.vuln)) return no('Nobody to catch.');
      const who = S.vuln;
      const got = pull(S, who, 2);
      S.vuln = -1;
      ev.push({ e: 'caught', s: who, by: seat, n: got.length });
      return { ok: true, ev };
    }

    if (m.a === 'play') return play(S, seat, m, hand, ev);

    if (S.turn !== seat) return no('Not your turn.');
    if (m.a === 'draw') {
      if (S.phase === 'drawn') return no('You already drew.');
      settle(S, seat);
      if (S.phase === 'hit') { takeHit(S, ev); return { ok: true, ev }; }
      const top = S.pile[S.pile.length - 1];
      let n = 0, last = -1, fit = false;
      do {
        const got = pull(S, seat, 1);
        if (!got.length) break;
        n++; last = got[0];
        fit = fits(last, top, S.flock);
      } while (S.rules.until && !fit);
      ev.push({ e: 'draw', s: seat, n, why: 'turn' });
      if (fit) { S.phase = 'drawn'; S.drawn = last; S.idle = 0; return { ok: true, ev }; }
      if (n) S.idle = 0;
      else if (++S.idle >= S.n) { // nest and pile are empty and nobody can move
        let best = 0;
        for (let s = 1; s < S.n; s++) if (S.hands[s].length < S.hands[best].length) best = s;
        finish(S, best, ev);
        return { ok: true, ev };
      }
      advance(S, 1);
      return { ok: true, ev };
    }
    if (m.a === 'keep') {
      if (S.phase !== 'drawn') return no('Nothing to keep.');
      settle(S, seat);
      ev.push({ e: 'keep', s: seat });
      advance(S, 1);
      return { ok: true, ev };
    }
    if (m.a === 'doubt') {
      if (S.phase !== 'hit' || !canDoubt(S)) return no('Nothing to doubt.');
      settle(S, seat);
      const h = S.hit;
      S.hit = null;
      if (!h.ok) { // it was a bluff: the storm turns back, and the doubter moves
        ev.push({ e: 'doubt', s: seat, by: h.from, ok: 1 });
        ev.push({ e: 'draw', s: h.from, n: pull(S, h.from, 4).length, why: 'bluff' });
        S.phase = 'play';
      } else {
        ev.push({ e: 'doubt', s: seat, by: h.from, ok: 0 });
        ev.push({ e: 'draw', s: seat, n: pull(S, seat, h.n + 2).length, why: 'storm' });
        advance(S, 1);
      }
      return { ok: true, ev };
    }
    return no('Unknown move.');
  }

  function play(S, seat, m, hand, ev) {
    const i = hand.indexOf(m.c);
    if (i < 0) return no('That feather is not in your hand.');
    const c = CARDS[m.c], top = S.pile[S.pile.length - 1];
    let jump = 0;
    if (S.turn !== seat) {
      if (!(S.rules.jump && S.phase === 'play' && twin(m.c, top))) return no('Not your turn.');
      jump = 1;
    } else if (S.phase === 'play') {
      if (!fits(m.c, top, S.flock)) return no('That feather does not fit.');
    } else if (S.phase === 'drawn') {
      if (m.c !== S.drawn) return no('You can only play the feather you just drew.');
    } else if (S.phase === 'hit') {
      if (!S.rules.stack || !answers(m.c, S.hit)) return no('That does not answer it.');
    }
    if (c.f === ANY && !(m.f >= 0 && m.f < 4 && m.f === (m.f | 0))) return no('Choose a flock.');
    const gift = c.k === 'magpie' && hand.length >= 3; // you always keep at least one feather
    if (gift) {
      if (!(m.to >= 0 && m.to < S.n) || m.to === seat || m.to !== (m.to | 0)) return no('Choose who gets a feather.');
      if (m.g === m.c || hand.indexOf(m.g) < 0) return no('Choose a feather to give away.');
    }

    settle(S, seat);
    if (jump) { // the turn is taken away, and with it a promise that was not kept yet
      if (S.hands[S.turn].length !== 1) S.called[S.turn] = false;
      S.turn = seat;
    }
    const ok = !hand.some((id) => id !== m.c && CARDS[id].f === S.flock);
    hand.splice(i, 1);
    S.pile.push(m.c);
    S.flock = c.f === ANY ? m.f : c.f;
    const h = S.hit;
    S.hit = null; S.phase = 'play'; S.drawn = -1; S.idle = 0;
    ev.push({ e: 'play', s: seat, c: m.c, f: S.flock, j: jump });
    if (gift) {
      hand.splice(hand.indexOf(m.g), 1);
      S.hands[m.to].push(m.g);
      grew(S, m.to);
      ev.push({ e: 'gift', s: seat, to: m.to, c: m.g });
    }
    if (hand.length === 1 && (m.call || S.called[seat])) {
      S.called[seat] = true;
      ev.push({ e: 'call', s: seat });
    }

    if (!hand.length) {
      const n = (h ? h.n : 0) + (c.k === 'gust' ? 2 : c.k === 'storm' ? 4 : 0);
      if (n && (c.k === 'gust' || c.k === 'storm')) { // a parting Gust still lands
        const s = at(S, 1);
        ev.push({ e: 'draw', s, n: pull(S, s, n).length, why: c.k });
      }
      finish(S, seat, ev);
      return { ok: true, ev };
    }
    if (hand.length === 1 && !S.called[seat]) S.vuln = seat;

    if (c.k === 'perch') {
      ev.push({ e: 'skip', s: at(S, 1) });
      advance(S, 2);
    } else if (c.k === 'cross') {
      S.dir = -S.dir;
      ev.push({ e: 'wind', n: S.dir });
      if (S.n === 2) ev.push({ e: 'skip', s: at(S, 1) });
      advance(S, S.n === 2 ? 2 : 1);
    } else if (c.k === 'gust' || c.k === 'storm') {
      S.hit = { n: (h ? h.n : 0) + (c.k === 'gust' ? 2 : 4), k: c.k, from: seat, ans: h ? 1 : 0, ok };
      advance(S, 1);
      blow(S, ev);
    } else advance(S, 1);
    return { ok: true, ev };
  }

  // ---- what others may see --------------------------------------------

  /** The public side of the table: no hands, no nest order, no bluff given away. */
  function pub(S) {
    const V = {
      n: S.n, phase: S.phase, turn: S.turn, dir: S.dir, flock: S.flock,
      top: S.pile.length ? S.pile[S.pile.length - 1] : -1,
      counts: S.hands.map((h) => h.length),
      hit: S.hit ? { n: S.hit.n, k: S.hit.k, from: S.hit.from, ans: S.hit.ans } : null,
      called: S.called.slice(), vuln: S.vuln,
      scores: S.scores.slice(), round: S.round, winner: S.winner, won: S.won, done: S.done, champ: S.champ,
      nest: S.draw.length, pile: S.pile.length, turns: S.turns, rules: S.rules,
    };
    if (S.phase === 'over') V.hands = S.hands.map((h) => h.slice());
    return V;
  }

  function clone(S) { // for the bots' look-ahead; much faster than structuredClone
    return {
      n: S.n, rules: S.rules, rng: S.rng,
      hands: S.hands.map((h) => h.slice()), draw: S.draw.slice(), pile: S.pile.slice(),
      flock: S.flock, dir: S.dir, turn: S.turn, phase: S.phase, drawn: S.drawn,
      hit: S.hit && { n: S.hit.n, k: S.hit.k, from: S.hit.from, ans: S.hit.ans, ok: S.hit.ok },
      called: S.called.slice(), vuln: S.vuln, scores: S.scores.slice(),
      round: S.round, winner: S.winner, won: S.won, done: S.done, champ: S.champ,
      first: S.first, turns: S.turns, idle: S.idle,
    };
  }

  const NAMES = { perch: 'Perch', cross: 'Crosswind', gust: 'Gust', magpie: 'Magpie', mixed: 'Mixed flock', storm: 'Storm' };
  function cardName(id) {
    const c = CARDS[id];
    if (c.f === ANY) return NAMES[c.k];
    return FLOCKS[c.f] + ' ' + (c.k === 'num' ? c.n : NAMES[c.k]);
  }
  const byHand = (a, b) => { // flock by flock, numbers first, wild cards last
    const x = CARDS[a], y = CARDS[b];
    return x.f - y.f || (x.k === 'num' ? 0 : 1) - (y.k === 'num' ? 0 : 1) || x.n - y.n || a - b;
  };

  return {
    FLOCKS, ANY, CARDS, RULES, NAMES, cleanRules, create, deal, act, options, fits, answers, twin, wild,
    canDoubt, pub, clone, cardName, byHand, rnd, shuffle,
  };
});
