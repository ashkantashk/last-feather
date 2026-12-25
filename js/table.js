/* Last Feather: a table.
 *
 * Whoever hosts runs one Table: the page itself (solo, one shared phone, an
 * online room), the Node server, or the Android app. The Table owns the real
 * game state; everybody else receives the public view plus their own hand.
 *
 *   new Table({code, sync, tell, agent, pace, save})
 *     sync(P, priv)    called after every change: P is public, priv maps a peer
 *                      to [{s, hand, drawn}] for the seats that peer plays
 *     tell(peer, msg)  a message for one peer, such as a refusal
 *     agent(ctx)       optional: a language model that plays 'claude' seats
 *
 *   table.join(peer, {name, bird, tok, face})   take a seat, or come back to it
 *   table.hear(peer, msg)                 a message from that peer
 *   table.gone(peer)                      the connection dropped
 *
 * A player may wear a picture of their own (face.js). The seat carries its id: f once
 * the table has the picture, fw while the table is still waiting for that player to
 * send it, in messages {t: 'face', id, i, n, d}. Everybody else asks for it with
 * {t: 'want', id}.
 */
(function (root, make) {
  const node = typeof module === 'object' && module.exports;
  const E = node ? require('./engine.js') : root.LFEngine;
  const B = node ? require('./bots.js') : root.LFBots;
  const api = make(E, B, node ? require('./face.js') : root.LFFace);
  if (node) module.exports = api;
  else root.LFTable = api;
})(typeof self !== 'undefined' ? self : this, function (E, B, F) {
  'use strict';

  const MAX = 8;
  const BIRDS = 20;           // how many bird drawings there are
  const CHIRPS = 8;           // how many quick phrases there are
  const BOT_NAMES = ['Odd', 'Pip', 'Mette', 'Hugo', 'Rosa', 'Gus', 'Toco', 'Jaya', 'Bo', 'Frida', // one for each bird
    'Ember', 'Atlas', 'Juno', 'Sima', 'Rio', 'Nils', 'Rufus', 'Dot', 'Zuzu', 'Perla'];
  const AWAY = 12000;         // after this long without a player, a bot plays for them

  const seed = () => {
    const c = typeof crypto !== 'undefined' && crypto.getRandomValues ? crypto : null;
    return c ? c.getRandomValues(new Int32Array(1))[0] : (Math.random() * 4294967296) | 0;
  };
  /** Text from a player: nothing invisible in it but the half-space that belongs between two Persian letters. */
  const clean = (x, k) => String(x === undefined || x === null ? '' : x).replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200d-\u200f\u2028-\u202e\u2060-\u206f<>]/g, '')
    .replace(/\u200c+/g, '\u200c').trim().slice(0, k).replace(/(^|[^\u0620-\u06ff])\u200c|\u200c(?![\u0620-\u06ff])/g, '$1').trim();
  const whole = (x, lo, hi, or) => (Number.isInteger(x) && x >= lo && x <= hi ? x : or);

  class Table {
    constructor(o) {
      this.o = Object.assign({ sync() {}, tell() {}, agent: null, pace: 1, save: null, rand: Math.random }, o);
      this.code = o.code || '';
      this.rules = E.cleanRules(o.rules);
      this.timer = 0;        // seconds a person has for a move; 0 = no limit
      this.seats = [];
      this.S = null;
      this.round = 0;
      this.first = null;     // who moved first last time, so the deal passes on
      this.ev = [];
      this.evId = 0;
      this.ver = 0;          // goes up with every real change; old plans are dropped
      this.said = 0;         // goes up with every message
      this.minds = [];
      this.jobs = [];
      this.due = 0;
      this.asking = null;
      this.closed = false;
      this.faces = new Map(o.faces || []); // the pictures worn at this table, by id
      this.parts = F.gather();
    }

    // ---- who is here ---------------------------------------------------

    seatOf(peer, s) { return s !== undefined && this.seats[s] && this.seats[s].peer === peer ? s : this.seats.findIndex((x) => x.peer === peer); }
    get playing() { return !!(this.S && this.S.phase !== 'over'); }
    get humans() { return this.seats.filter((x) => x.kind === 'human' && !x.left); }

    join(peer, who) {
      const tok = clean(who.tok, 200);
      let seat = tok ? this.seats.find((x) => x.tok === tok) : null;
      if (seat) { // back again
        seat.peer = peer; seat.on = true; seat.auto = false; seat.offAt = 0; seat.left = false;
        if (seat.kind === 'bot') { seat.kind = 'human'; seat.level = null; }
        if (who.name) seat.name = this.unique(clean(who.name, 14) || seat.name, seat);
        if (who.face !== undefined) this.wear(seat, who.face);
        if (!this.seats.some((x) => x.host && x.kind === 'human')) this.crown(seat);
        this.change([]);
        return this.seats.indexOf(seat);
      }
      const inPlay = this.seats.filter((x) => !x.wait).length;
      if (this.seats.length >= MAX) {
        const bot = !this.playing && this.seats.findIndex((x) => x.kind === 'bot' && !x.tok);
        if (this.playing || bot < 0) { this.o.tell(peer, { t: 'no', why: 'This table is full.' }); return -1; }
        this.seats.splice(bot, 1);
      }
      seat = {
        name: this.unique(clean(who.name, 14) || 'Guest'), bird: whole(who.bird, 0, BIRDS - 1, 0),
        kind: 'human', level: null, tok, peer, on: true, auto: false, offAt: 0, host: false, score: 0, wins: 0,
        wait: !!this.S && inPlay > 0, // joined during a round: dealt in at the next one
      };
      if (!this.seats.some((x) => x.host)) seat.host = true;
      if (this.S) this.seats.push(seat);
      else { // people sit before bots, so a bot is the one to make room
        const at = this.seats.findIndex((x) => x.kind !== 'human');
        this.seats.splice(at < 0 ? this.seats.length : at, 0, seat);
      }
      seat.bird = this.freeBird(seat.bird, seat);
      this.wear(seat, who.face);
      this.change([]);
      return this.seats.indexOf(seat);
    }
    /** A player shows a picture of their own, or none. If it still has to come, the old one stays until then. */
    wear(seat, id) {
      id = F.isId(id) ? id : '';
      seat.want = id && !this.faces.has(id) ? id : '';
      if (!seat.want) seat.face = id;
      for (const k of [...this.faces.keys()]) if (!this.seats.some((x) => x.face === k)) this.faces.delete(k);
    }

    addBot(level, name, bird) {
      if (this.seats.length >= MAX || this.playing) return false;
      const kind = level === 'claude' ? 'claude' : 'bot';
      const seat = { kind, level: kind === 'bot' ? (B.LEVELS[level] ? level : 'normal') : null, tok: '', peer: null, on: true, auto: false, offAt: 0, host: false, score: 0, wins: 0, wait: false };
      seat.bird = this.freeBird(whole(bird, 0, BIRDS - 1, (this.o.rand() * BIRDS) | 0), seat);
      seat.name = this.unique(name || (kind === 'claude' ? 'Claude' : BOT_NAMES[seat.bird]), seat);
      this.seats.push(seat);
      return true;
    }
    unique(name, me) {
      let x = name, i = 2;
      while (this.seats.some((s) => s !== me && s.name === x)) x = name.slice(0, 12) + ' ' + i++;
      return x;
    }
    freeBird(b, me) {
      for (let i = 0; i < BIRDS; i++) {
        const x = (b + i) % BIRDS;
        if (!this.seats.some((s) => s !== me && s.bird === x)) return x;
      }
      return b;
    }
    crown(seat) { for (const x of this.seats) x.host = x === seat; }

    gone(peer) { // the line went quiet; keep the seat for them
      let hit = false;
      for (const x of this.seats) if (x.peer === peer) { x.on = false; x.offAt = Date.now(); x.peer = null; hit = true; }
      if (hit) this.change([]);
    }
    /** A server calls this now and then: a host who walked off does not keep the others waiting. */
    tidy() {
      const h = this.seats.find((x) => x.host);
      if (!h || h.on || Date.now() - h.offAt < 20000) return;
      const next = this.humans.find((x) => x.on);
      if (next) { this.crown(next); this.change([]); }
    }
    leave(peer) {
      for (const x of this.seats.slice()) if (x.peer === peer) { this.wear(x, ''); this.drop(x); }
      this.change([]);
    }
    drop(x) {
      const wasHost = x.host;
      if (this.playing && !x.wait) { // a bot finishes the round for them
        x.kind = 'bot'; x.level = 'normal'; x.peer = null; x.on = true; x.auto = false; x.host = false;
      } else if (this.S && this.seats.indexOf(x) < this.S.n) { // the result still shows them; the next deal does not
        x.left = true; x.peer = null; x.on = false; x.host = false;
      } else this.seats.splice(this.seats.indexOf(x), 1);
      if (wasHost) {
        const next = this.humans.find((h) => h !== x && h.on) || this.humans.find((h) => h !== x);
        if (next) this.crown(next);
      }
    }

    // ---- messages ------------------------------------------------------

    hear(peer, msg) {
      if (!msg || typeof msg !== 'object' || this.closed) return;
      const s = this.seatOf(peer, msg.s), me = this.seats[s];
      if (!me) return;
      const host = this.seats.some((x) => x.peer === peer && x.host);
      switch (msg.t) {
        case 'act': {
          if (!this.playing || me.wait) return;
          me.auto = false;
          const r = this.move(s, msg.m);
          if (!r.ok) { this.o.tell(peer, { t: 'no', why: r.why, soft: 1 }); this.sync(); }
          return;
        }
        case 'say': {
          const now = Date.now();
          if (now - (me.said || 0) < 1200) return;
          me.said = now;
          if (whole(msg.x, 0, CHIRPS - 1, -1) >= 0) this.change([{ e: 'say', s, x: msg.x }]);
          return;
        }
        case 'me': // your own name and bird, at any time: the game itself does not notice
          if (msg.name !== undefined) me.name = this.unique(clean(msg.name, 14) || me.name, me);
          if (msg.bird !== undefined) me.bird = this.freeBird(whole(msg.bird, 0, BIRDS - 1, me.bird), me);
          if (msg.face !== undefined) this.wear(me, msg.face);
          return this.show();
        case 'face': { // a piece of the picture this player wants to wear
          const d = me.want && msg.id === me.want ? this.parts.add(msg) : null;
          if (!d) return;
          this.faces.set(msg.id, d);
          for (const x of this.seats) if (x.want === msg.id) this.wear(x, msg.id);
          return this.show();
        }
        case 'want': // somebody has not seen that picture yet
          if (this.faces.has(msg.id)) this.o.tell(peer, { t: 'face', id: msg.id, d: this.faces.get(msg.id) });
          return;
        case 'next':
          if (this.S && this.S.phase === 'over') this.start(this.S.done);
          return;
        case 'hurry':
          if (this.asking) this.asking.stop();
          return;
        case 'leave':
          return this.leave(peer);
      }
      if (!host) return;
      switch (msg.t) {
        case 'rules':
          if (this.playing) return;
          this.rules = E.cleanRules(Object.assign({}, this.rules, msg.rules));
          this.timer = whole(msg.timer, 0, 120, this.timer);
          return this.change([]);
        case 'bot':
          if (this.addBot(clean(msg.level, 10))) this.change([]);
          return;
        case 'level': {
          const x = this.seats[msg.at];
          if (this.playing || !x || x.kind === 'human') return;
          this.seats.splice(msg.at, 1);
          this.addBot(clean(msg.level, 10), x.kind === 'claude' || msg.level === 'claude' ? '' : x.name, x.bird);
          this.seats.splice(msg.at, 0, this.seats.pop());
          return this.change([]);
        }
        case 'drop': {
          const x = this.seats[msg.at];
          if (!x || x === me || this.playing) return;
          if (x.peer && x.peer !== peer) this.o.tell(x.peer, { t: 'no', why: 'The host closed your seat.', out: 1 });
          this.wear(x, '');
          this.drop(x);
          return this.change([]);
        }
        case 'start':
          if (!this.playing) this.start(true);
          return;
        case 'lobby':
          if (this.S && this.S.phase === 'over') { this.S = null; this.round = 0; this.seats = this.seats.filter((x) => !x.left); for (const x of this.seats) { x.score = x.wins = 0; x.wait = false; } this.change([]); }
          return;
      }
    }

    // ---- playing -------------------------------------------------------

    start(fresh) {
      if (this.playing || this.seats.length < 2) return false;
      if (fresh) { this.round = 0; for (const x of this.seats) x.score = x.wins = 0; }
      this.seats = this.seats.filter((x) => !x.left && (x.kind !== 'human' || x.on || x.peer || Date.now() - x.offAt < 120000));
      if (this.seats.length < 2) this.addBot('normal');
      for (const x of this.seats) x.wait = false;
      const S = E.create(this.seats.length, this.rules, seed());
      S.scores = this.seats.map((x) => x.score);
      S.round = this.round;
      const i = this.seats.indexOf(this.first);
      if (i >= 0) S.first = i;
      this.S = S;
      this.minds = this.seats.map((_, s) => new B.Mind(s));
      for (const x of this.seats) x.plan = '';
      this.log = [];
      const ev = E.deal(S);
      this.round = S.round;
      this.first = this.seats[S.first];
      this.change(ev);
      return true;
    }

    move(s, m) {
      const r = E.act(this.S, s, m);
      if (r.ok) this.change(r.ev);
      return r;
    }

    change(ev) {
      if (this.closed) return;
      const S = this.S;
      const talk = ev.length > 0 && ev.every((e) => e.e === 'say'); // chatter must not hold up the game
      if (!talk) this.ver++;
      if (S && ev.length) {
        const V = E.pub(S);
        this.minds.forEach((mind, s) => mind.see(V, ev.map((e) => (e.e === 'gift' && e.s !== s && e.to !== s ? Object.assign({}, e, { c: -1 }) : e))));
        for (const e of ev) this.note(e);
        if (S.phase === 'over') S.scores.forEach((x, s) => { this.seats[s].score = x; });
        if (ev.some((e) => e.e === 'over')) this.seats[S.winner].wins++;
      }
      for (const e of ev) this.ev.push(Object.assign({ i: ++this.evId }, e, e.e === 'gift' ? { c: -1 } : null));
      this.ev = this.ev.slice(-10);
      if (!talk) this.plan(ev);
      this.show();
    }
    show() { // tell everyone, and keep a copy
      this.sync();
      if (this.o.save && !this.closed) this.o.save(this);
    }

    note(e) { // a short history in words, for a language model
      const who = (s) => this.seats[s].name;
      const t = { play: () => who(e.s) + ' played ' + E.cardName(e.c) + (E.wild(e.c) ? ' and called ' + E.FLOCKS[e.f] : '') + '.',
        draw: () => who(e.s) + ' drew ' + e.n + '.', skip: () => who(e.s) + ' was skipped.', caught: () => who(e.s) + ' forgot to call and drew 2.',
        gift: () => who(e.s) + ' gave a card to ' + who(e.to) + '.', doubt: () => who(e.s) + ' doubted the Storm: ' + (e.ok ? 'it was a bluff.' : 'it was honest.') }[e.e];
      if (t) { this.log = (this.log || []).concat(t()).slice(-12); }
    }

    // ---- bots, clocks, absent players ----------------------------------

    later(ms, fn) {
      const ver = this.ver;
      const h = setTimeout(() => { if (!this.closed && ver === this.ver) fn(); }, ms);
      this.jobs.push(h);
    }
    plan(ev) {
      this.jobs.forEach(clearTimeout);
      this.jobs = [];
      this.due = 0;
      const S = this.S;
      if (!S || S.phase === 'over') { if (this.asking) this.asking.stop(true); return; }
      const R = this.o.rand, pace = this.o.pace;
      const wait = (lo, hi) => (lo + R() * (hi - lo)) * pace;

      // somebody forgot to call
      if (S.vuln >= 0) {
        const v = this.seats[S.vuln];
        if (v.kind !== 'human' && R() < 0.4) this.later(wait(900, 1900), () => this.move(S.vuln, { a: 'call' }));
        let soon = Infinity, by = -1;
        this.seats.forEach((x, s) => {
          if (s === S.vuln || x.wait || x.kind === 'human') return;
          const L = B.LEVELS[x.level] || B.LEVELS.hard;
          if (R() < L.catch) { const t = wait(1300, 2400); if (t < soon) { soon = t; by = s; } }
        });
        if (by >= 0) this.later(soon, () => this.move(by, { a: 'catch', who: S.vuln }));
      }

      this.chat(ev, wait);
      const s = S.turn, x = this.seats[s];
      const dealt = ev.some((e) => e.e === 'deal') ? 1500 * pace : 0;
      const busy = Math.min(2, ev.filter((e) => e.e === 'draw' || e.e === 'gift' || e.e === 'doubt' || e.e === 'caught').length) * 450 * pace;
      const slow = S.vuln >= 0 && S.vuln !== s ? 1500 * pace : 0; // leave time to catch or be saved
      if (x.kind === 'claude') return this.ask(s, dealt + busy + slow + wait(300, 600));
      if (x.kind === 'bot' || x.auto) {
        const ms = dealt + busy + slow + (S.phase === 'drawn' ? wait(500, 850) : wait(850, 1500));
        return this.think(s, x.level || 'normal', ms);
      }
      if (!x.on) { // a person who dropped out
        const left = Math.max(0, AWAY - (Date.now() - x.offAt));
        this.due = Date.now() + left;
        return this.later(left, () => { x.auto = true; this.change([]); });
      }
      if (this.timer) { // one clock per turn; a catch or a newcomer does not wind it up again
        const key = S.round + '/' + S.turns + '/' + S.phase;
        if (this.clock !== key) { this.clock = key; this.dueAt = Date.now() + this.timer * 1000 + dealt + busy; }
        this.due = this.dueAt;
        this.later(Math.max(0, this.due - Date.now()), () => this.move(s, { a: S.phase === 'drawn' ? 'keep' : 'draw' }));
      }
    }

    /** Bots have feelings too, now and then. */
    chat(ev, wait) {
      for (const e of ev) {
        const s = e.e === 'draw' && e.why !== 'turn' ? e.s : e.e === 'play' && E.CARDS[e.c].k === 'storm' ? e.s : e.e === 'gift' ? e.to : -1;
        if (s < 0 || !this.seats[s] || this.seats[s].kind !== 'bot' || this.o.rand() > 0.3) continue;
        const x = e.e === 'play' ? 3 : e.e === 'gift' ? 5 : 1;
        return this.later(wait(500, 800), () => this.change([{ e: 'say', s, x }]));
      }
    }

    async think(s, level, ms) {
      const S = this.S, ver = this.ver, t = Date.now();
      let m;
      try {
        m = await B.choose(level, E.pub(S), s, S.hands[s].slice(), S.drawn, this.minds[s], this.o.rand,
          { ms: 140, worlds: 240, pause: () => new Promise((r) => setTimeout(r, 0)) });
      } catch (e) { m = { a: S.phase === 'drawn' ? 'keep' : 'draw' }; }
      if (ver !== this.ver || this.closed) return;
      this.later(Math.max(0, ms - (Date.now() - t)), () => {
        if (!this.move(s, m).ok) this.move(s, { a: S.phase === 'drawn' ? 'keep' : 'draw' });
      });
    }

    /** A language model's turn. Whatever goes wrong, the built-in bot plays instead. */
    ask(s, ms) {
      const S = this.S, x = this.seats[s], stamp = S.round + '/' + S.turns + '/' + S.phase;
      if (this.asking) { if (this.asking.stamp === stamp) return; this.asking.stop(true); }
      const hand = S.hands[s].slice(), V = E.pub(S), names = this.seats.map((y) => y.name);
      const list = B.menu(V, s, hand, S.drawn, names);
      // nothing to decide: no need to ask
      if (!this.o.agent || x.tired || list.length < 2) return this.think(s, 'hard', ms + 500);
      const stop = new AbortController();
      const job = this.asking = { stamp, stop: (quiet) => { job.quiet = quiet; stop.abort(); if (this.asking === job) this.asking = null; if (!quiet) fall(); } };
      const live = () => !this.closed && this.S === S && S.round + '/' + S.turns + '/' + S.phase === stamp;
      const fall = () => { if (live()) this.think(s, 'hard', 200); };
      Promise.resolve()
        .then(() => this.o.agent({ text: B.prompt(V, s, hand, S.drawn, names, list, this.log, x.plan), signal: stop.signal }))
        .then((reply) => {
          if (this.asking !== job) return;
          this.asking = null;
          if (!live()) return;
          const a = B.readMove(reply, list);
          if (!a) return fall();
          x.plan = a.plan;
          if (a.say && !/\blast\b.*\b(feather|card)|sidste.*(fjer|kort)|آخرین.*(پر|کارت)/i.test(a.say)) this.change([{ e: 'say', s, x: a.say }]); // the call itself is made by the rules, never by chatter
          if (live() && !this.move(s, a.m).ok) fall();
        }, (err) => {
          if (this.asking !== job) return;
          this.asking = null;
          if (err && err.gone) { x.tired = true; this.change([{ e: 'say', s, x: 'The built-in bot plays for me now.' }]); }
          fall();
        });
    }

    // ---- what everyone sees --------------------------------------------

    pub() {
      const S = this.S;
      return {
        v: ++this.said, code: this.code, timer: this.timer, rules: this.rules,
        phase: !S ? 'lobby' : S.phase === 'over' ? 'over' : 'play',
        seats: this.seats.map((x) => {
          const o = { n: x.name, b: x.bird, k: x.kind[0] };
          if (x.level) o.l = x.level;
          if (x.host) o.h = 1;
          if (!x.on) o.off = 1;
          if (x.auto) o.auto = 1;
          if (x.wait) o.wait = 1;
          if (x.wins) o.w = x.wins; // rounds won in this match
          if (x.face) o.f = x.face;
          if (x.want) o.fw = x.want;
          return o;
        }),
        g: S ? Object.assign(E.pub(S), { rules: undefined }) : null,
        ev: this.ev,
        due: this.due ? Math.max(0, this.due - Date.now()) : 0,
        ask: this.asking && S ? S.turn : -1,
      };
    }
    priv() {
      const S = this.S, out = new Map();
      this.seats.forEach((x, s) => {
        if (!x.peer) return;
        if (!out.has(x.peer)) out.set(x.peer, []);
        const live = S && s < S.n;
        out.get(x.peer).push({ s, hand: live ? S.hands[s].slice() : [], drawn: live && S.turn === s ? S.drawn : -1 });
      });
      return out;
    }
    sync() { if (!this.closed) this.o.sync(this.pub(), this.priv()); }

    // ---- surviving a reload --------------------------------------------

    dump() {
      return JSON.stringify({
        code: this.code, rules: this.rules, timer: this.timer, round: this.round, evId: this.evId, ver: this.ver,
        first: this.seats.indexOf(this.first), S: this.S,
        seats: this.seats.map((x) => Object.assign({}, x, { peer: null, on: x.kind !== 'human', offAt: 0 })),
      });
    }
    static load(json, o) {
      const d = JSON.parse(json);
      const t = new Table(Object.assign({}, o, { code: d.code, rules: d.rules }));
      Object.assign(t, { timer: d.timer, round: d.round, evId: d.evId, ver: d.ver + 1, seats: d.seats, S: d.S });
      t.first = d.seats[d.first] || null;
      for (const x of t.seats) {
        if (x.kind === 'human') x.offAt = Date.now();
        if (x.face || x.want) t.wear(x, x.want || x.face); // the pictures are kept apart; what is missing is asked for again
        if (x.want) x.face = '';
      }
      if (t.S) {
        t.S.rules = E.cleanRules(t.S.rules); // it may have been saved by an earlier version
        if (t.S.champ === undefined) t.S.champ = t.S.done ? t.S.winner : -1;
        const V = E.pub(t.S);
        t.minds = t.seats.map((_, s) => { const m = new B.Mind(s); m.reset(V.n, V.top); m.flock = V.flock; m.nest = V.nest; return m; });
      }
      return t;
    }
    close() { this.closed = true; this.jobs.forEach(clearTimeout); if (this.asking) this.asking.stop(true); }
  }

  /** A code people can read out loud: no 0/O, 1/I, and no vowels, so no words. */
  function newCode(rand) {
    const abc = 'BCDFGHJKLMNPQRSTVWXZ';
    let x = '';
    for (let i = 0; i < 4; i++) x += abc[((rand || Math.random)() * abc.length) | 0];
    return x;
  }

  return { Table, newCode, clean, MAX, BIRDS, CHIRPS, BOT_NAMES };
});
