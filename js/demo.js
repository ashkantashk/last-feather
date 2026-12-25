/* Last Feather: learning by doing.
 *
 * Four short lessons on a real table: the same rules, the same screen, but the
 * cards are laid out by hand, the rivals follow a script, and the player is
 * asked for one move at a time.
 *
 *   const link = LFDemo.start(3, {name, bird, face});   // a link, like those in net.js
 *   link.on.coach = (step) => ...                 // what to say, and what to point at
 *   link.on.nudge = (text) => ...                 // that was not the move asked for
 *   link.begin();
 *
 * A step is one of
 *   {say, look?}               read this, then Next
 *   {say, want, glow, hint?}   the player's move: want(move) says whether it is the one
 *   {bot, m, say?}             a rival's move
 *   {lay}                      a new layout of cards
 *   {end, say}                 the lesson is over
 */
(function (root, make) {
  const node = typeof module === 'object' && module.exports;
  const api = make(node ? require('./engine.js') : root.LFEngine, node ? require('./table.js') : root.LFTable);
  if (node) module.exports = api;
  else root.LFDemo = api;
})(typeof self !== 'undefined' ? self : this, function (E, T) {
  'use strict';

  const METTE = 1, GUS = 2;
  const FLOCK = { F: 0, K: 1, C: 2, R: 3 };
  const KIND = { p: 'perch', x: 'cross', g: 'gust', m: 'magpie' };
  /** 'F7' is a Flamingo 7, 'Fp' a Flamingo Perch, 'mixed' and 'storm' the wild cards. */
  function card(name, used) {
    const wild = name === 'mixed' || name === 'storm';
    const f = wild ? E.ANY : FLOCK[name[0]], digit = /\d/.test(name[1]);
    const k = wild ? name : digit ? 'num' : KIND[name[1]], n = digit && !wild ? +name[1] : -1;
    const c = E.CARDS.find((x) => x.f === f && x.k === k && x.n === n && !(used && used.has(x.id)));
    if (!c) throw new Error('no card left: ' + name);
    if (used) used.add(c.id);
    return c.id;
  }
  const same = (id, name) => { const a = E.CARDS[id], b = E.CARDS[card(name)]; return !!a && a.f === b.f && a.k === b.k && a.n === b.n; };
  const plays = (...names) => (m) => m.a === 'play' && names.some((x) => same(m.c, x));
  const does = (a) => (m) => m.a === a;

  const LESSONS = [
    {
      title: 'Matching cards', about: 'Colour, number, or draw', pic: 'F7',
      steps: [
        { lay: { top: 'F7', hands: [['F2', 'C5', 'R1', 'R6', 'C9', 'R4'], ['K2', 'C3', 'F0', 'R9', 'K1', 'C4'], ['K5', 'K3', 'R2', 'F6', 'C0', 'F1']], next: ['K8'] } },
        { say: 'Be the first to get rid of all your cards. Yours are at the bottom. The numbers show how many the others hold.', look: ['#wires'] },
        { say: 'This is the pile. The sun and the label show the colour in play: Flamingo. Every colour has its own sign too.', look: ['#flock'] },
        { say: 'The same colour fits. Tap your Flamingo 2.', want: plays('F2'), glow: ['F2'] },
        { bot: METTE, m: { a: 'play', c: 'K2' }, say: 'Mette plays another colour, but a 2 fits on a 2.' },
        { bot: GUS, m: { a: 'play', c: 'K5' }, say: 'Kingfisher is in play now, and Gus follows it.' },
        { say: 'You have no Kingfisher, but the same number fits too. Tap your 5.', want: plays('C5'), glow: ['C5'] },
        { bot: METTE, m: { a: 'play', c: 'C3' }, say: 'Mette follows the colour.' },
        { bot: GUS, m: { a: 'play', c: 'K3' }, say: 'And Gus matches her 3.' },
        { say: 'Nothing fits now: you have no Kingfisher and no 3. Draw one card.', want: does('draw'), glow: ['#nest', '.draw'] },
        { say: 'You drew a Kingfisher 8, and it fits. Tap it to play it now, or keep it and pass.', want: (m) => plays('K8')(m) || m.a === 'keep', glow: ['K8'] },
        { end: true, say: 'That is a whole turn: match the colour, match the number, or draw one card.' },
      ],
    },
    {
      title: 'Cards that do something', about: 'Skip, turn, +2, give away, choose', pic: 'Kx',
      steps: [
        { lay: { top: 'F7', hands: [['Fp', 'Fx', 'Fg', 'Fm', 'mixed', 'C1', 'R3', 'K9'], ['F9', 'F6', 'F0', 'K4', 'C2', 'R8'], ['F4', 'F1', 'F5', 'K6', 'C7', 'R5']], next: ['C4', 'R2'] } },
        { say: 'Perch, the sleeping bird: the next player misses a turn. Tap it and watch Mette.', want: plays('Fp'), glow: ['Fp'] },
        { bot: GUS, m: { a: 'play', c: 'F4' }, say: 'Mette sleeps through her turn, so Gus is next.' },
        { say: 'Crosswind turns the order of play around. Tap it, and look at the dashes on the wire.', want: plays('Fx'), glow: ['Fx'] },
        { bot: GUS, m: { a: 'play', c: 'F1' }, say: 'The wind blows the other way now. Gus comes after you.' },
        { bot: METTE, m: { a: 'play', c: 'F9' }, say: 'Then Mette, then you.' },
        { say: 'Gust: the next player draws 2 and misses a turn. Tap it, and it hits Gus.', want: plays('Fg'), glow: ['Fg'] },
        { bot: METTE, m: { a: 'play', c: 'F6' }, say: 'Gus took 2 cards and lost his turn.' },
        { say: 'Magpie: slip one of your own cards to a rival. Tap it, pick a card, then pick who gets it.', want: (m) => plays('Fm')(m) && !same(m.g, 'mixed'), glow: ['Fm'], hint: 'Keep the black card, you need it next' },
        { bot: GUS, m: { a: 'play', c: 'F5' }, say: 'Two cards gone in one turn.' },
        { bot: METTE, m: { a: 'play', c: 'F0' } },
        { say: 'Mixed flock fits on anything, and you choose the next colour. Tap it, and choose one you hold.', want: plays('mixed'), glow: ['mixed'] },
        { end: true, say: 'One special card is left, the Storm. It gets a lesson of its own.' },
      ],
    },
    {
      title: 'The Storm', about: '+4, doubting it, and stacking on a +2', pic: 'storm',
      steps: [
        { lay: { top: 'C4', turn: GUS, hands: [['R2', 'F5', 'K1', 'F3', 'storm'], ['R8', 'K4', 'C2', 'F9', 'R0'], ['storm', 'C8', 'K6', 'F2', 'R5']], next: ['K7', 'F8', 'K2', 'F6'] } },
        { say: 'A Storm fits on anything, and the next player draws 4. But you may only play it if you hold no card of the colour in play.', look: ['#flock'] },
        { bot: GUS, m: { a: 'play', c: 'storm', f: 3 }, say: 'Canary is in play. Gus sends a Storm at you, and calls Raven.' },
        { say: 'Did Gus have a Canary? Doubt him: if he was bluffing, he draws the 4. If not, you draw 6. Tap Doubt it.', want: does('doubt'), glow: ['.doubt'], hint: 'Try Doubt it this time' },
        { say: 'He was bluffing, so he draws 4 and you play on. Raven is in play. Tap your Raven 2.', want: plays('R2'), glow: ['R2'] },
        { bot: METTE, m: { a: 'play', c: 'R8' } },
        { bot: GUS, m: { a: 'play', c: 'C8' }, say: 'Gus had a Canary all along.' },
        { say: 'Now your own Storm. You hold no Canary, so it is allowed. Tap it and choose a colour.', want: plays('storm'), glow: ['storm'] },
        { bot: METTE, m: { a: 'doubt' }, say: 'Mette does not believe you.' },
        { say: 'You were honest, so Mette draws 6. Keep a Storm for when a rival is nearly out.' },
        { lay: { top: 'K5', turn: GUS, hands: [['storm', 'F3', 'C2', 'R8'], ['K4', 'C7', 'R1', 'F9'], ['Kg', 'C6', 'R3', 'F0']], next: ['K7', 'F8', 'K2', 'F6', 'C1', 'R5'] } },
        { bot: GUS, m: { a: 'play', c: 'Kg' }, say: 'One more trick. Gus plays a Gust at you: +2.' },
        { say: 'Pass them on instead: a +2 or a +4 goes on top, and the numbers add up. Tap your Storm.', want: plays('storm'), glow: ['storm'], hint: 'Put your Storm on it this time' },
        { end: true, say: '2 and 4 make 6, and Mette draws them all. A +2 goes on a +2 only. A +4 goes on both.' },
      ],
    },
    {
      title: 'Last feather!', about: 'Call your last card, or get caught', pic: 'bald',
      steps: [
        { lay: { top: 'K6', hands: [['K4', 'F9'], ['K1', 'C2', 'R7', 'F3'], ['R5', 'C6', 'K9']], next: ['R1', 'C7'] } },
        { say: 'The rule to remember: about to have one card left? You must call it. First see what happens if you forget.' },
        { say: 'You have two cards. Play your Kingfisher 4, and leave the yellow button alone just this once.', want: plays('K4'), glow: ['K4'], hint: 'Not yet. First see what happens if you forget' },
        { bot: METTE, m: { a: 'catch', who: 0 }, ms: 2800, say: 'One card left, and you said nothing\u2026' },
        { say: 'Mette caught you, and that costs 2 cards. Now do it the right way.' },
        { lay: { top: 'C5', hands: [['C3', 'C8'], ['C2', 'R7', 'F3', 'K1'], ['C6', 'K6']], next: ['F1', 'R4'] } },
        { say: 'Two cards again, and it is your turn. Before you play, tap the yellow button.', want: does('call'), glow: ['.last'], hint: 'First tap Last feather!' },
        { say: 'Ready. Now play a card, and everyone hears you call.', want: plays('C3', 'C8'), glow: ['C3', 'C8'] },
        { bot: METTE, m: { a: 'play', c: 'C2' }, say: 'You are safe. Your bird is bald, so everyone can see you have one card left.' },
        { bot: GUS, m: { a: 'play', c: 'C6' }, say: 'Now watch Gus.' },
        { say: 'Gus has one card left and forgot to call. Tap Catch Gus! before the next player moves.', want: does('catch'), glow: ['.catch'], hint: 'First catch Gus' },
        { say: 'He draws 2. Your last card fits, so play it and win.', want: plays('C3', 'C8'), glow: ['C3', 'C8'] },
        { end: true, say: 'That is how you win. Forgot, but noticed in time? Tap late. The button only shows when it is true, so nobody can bluff.' },
      ],
    },
  ];

  /** Turn the names in a script into card numbers, using this seat's own copy. */
  function real(m, hand) {
    const out = Object.assign({}, m);
    if (typeof m.c === 'string') out.c = hand.find((id) => same(id, m.c));
    return out;
  }

  function start(n, who) {
    const L = LESSONS[n];
    const link = { kind: 'demo', host: true, code: '', lesson: n, step: null, on: { state() {}, no() {}, status() {}, coach() {}, nudge() {} } };
    const table = new T.Table({ sync: (P, priv) => link.on.state(P, priv.get('here') || []) });
    table.plan = () => {}; // nobody moves by themselves here
    link.table = table;
    let i = -1, timer = 0, over = false;

    function lay(x) {
      const S = E.create(3, {}, 1), used = new Set();
      E.deal(S);
      const top = card(x.top, used);
      S.hands = x.hands.map((h) => h.map((c) => card(c, used)));
      const next = (x.next || []).map((c) => card(c, used));
      S.draw = E.shuffle(S, E.CARDS.map((c) => c.id).filter((id) => !used.has(id))).concat(next.slice().reverse());
      S.pile = [top];
      S.flock = E.CARDS[top].f;
      S.first = S.turn = x.turn || 0;
      S.dir = 1;
      table.S = S;
      table.round = 1;
      table.minds = table.seats.map(() => ({ see() {} }));
      table.change([{ e: 'deal', s: S.turn, c: top }]);
    }

    function next() {
      if (over) return;
      const st = L.steps[++i];
      if (!st) return;
      if (st.lay) { lay(st.lay); return next(); }
      link.step = st;
      link.on.coach(st);
      if (st.bot === undefined) return;
      const words = st.say ? st.say.length : 0; // long enough to read it
      timer = setTimeout(() => {
        const r = table.move(st.bot, real(st.m, table.S.hands[st.bot]));
        if (!r.ok) throw new Error('lesson ' + (n + 1) + ', step ' + i + ': ' + r.why);
        next();
      }, (st.ms || 1600 + words * 26) * (link.pace || 1));
    }

    link.send = (msg) => {
      const st = link.step;
      if (over || !st) return;
      if (msg.t === 'next') { if (!st.want && !st.end && st.bot === undefined) next(); return; }
      if (msg.t !== 'act') return;
      if (!st.want || !st.want(msg.m)) return link.on.nudge(st.want ? st.hint || 'Follow the glowing card this time' : st.bot === undefined ? 'Tap Next first' : 'Wait for the others');
      const r = table.move(0, msg.m);
      if (!r.ok) return link.on.nudge(r.why);
      next();
    };
    link.begin = () => {
      table.join('here', { name: who.name, bird: who.bird, face: who.face, tok: 'me' });
      table.addBot('normal', 'Mette', who.bird === 2 ? 7 : 2);
      table.addBot('normal', 'Gus', who.bird === 5 ? 1 : 5);
      next();
    };
    link.close = () => { over = true; clearTimeout(timer); table.close(); };
    return link;
  }

  return { LESSONS, start, card, same };
});
