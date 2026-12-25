/* The way to the loudspeaker, on a made-up iPhone that keeps to the rules of the real ones.
 *
 * Where the rules come from: WebKit's DOMAudioSession.cpp, MediaSessionManagerCocoa.mm and AudioContext.cpp, and its
 * bugs 237322 (mute on silent), 276016 and 291892 (the clock stands still after a trip to another app). */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const code = fs.readFileSync(path.join(__dirname, '../public/js/sound.js'), 'utf8');
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

/** o.mute: on silent. o.session: 'heeded', 'ignored' (a page inside a page) or 'none' (old).
 *  o.freezes: after a trip the clock of the old way stands still. o.forgets: after a trip "ambient" stays mute, until all is let go.
 *  o.never: nothing ever comes out. o.knows: false if it cannot say whether somebody has just tapped. */
function phone(o = {}) {
  o = { ua: IPHONE, mute: true, session: 'heeded', ...o };
  let now = 1e6, active = 0, front = true, type = 'auto', forgotten = false, first = true;
  const on = {}, timers = [], all = [], tags = [], log = [];
  const fire = (where, t, e = {}) => (on[where + t] || []).forEach((f) => f({ type: t, ...e }));
  const listen = (where) => (t, f) => { (on[where + t] = on[where + t] || []).push(f); };
  const dial = () => ({ value: 0, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} });
  class Way {
    constructor() { this.is = 'suspended'; this.sum = 0; this.from = 0; this.free = false; this.bad = false; this.wish = []; this.sampleRate = 48000; this.destination = {}; this.sources = 0; all.push(this); }
    get state() { return this.is; }
    get currentTime() { return this.sum + (this.is === 'running' && !this.bad ? (now - this.from) / 1000 : 0); }
    go(x) { if (this.is === x) return; this.sum = this.currentTime; this.from = now; this.is = x; if (this.onstatechange) this.onstatechange(); if (x === 'running') this.wish.splice(0).forEach((f) => f()); }
    resume() {
      log.push('resume');
      if (this.is === 'closed') return Promise.reject(new Error('closed'));
      if (now < active) this.free = true;
      if (!this.free || o.never || o.taken) return new Promise((ok) => this.wish.push(ok)); // it says nothing at all
      this.early = !front;                       // asked before the phone was ready: it never asks again by itself
      wait(30, () => { if (this.is !== 'closed') this.go('running'); });
      return new Promise((ok) => this.wish.push(ok));
    }
    suspend() { this.go('suspended'); return Promise.resolve(); }
    close() { this.go('closed'); if (type === 'auto' && all.every((w) => w.is === 'closed')) forgotten = false; return Promise.resolve(); }
    node() { return { gain: dial(), frequency: dial(), Q: dial(), connect() {}, start: () => { this.sources++; }, stop() {} }; }
    createGain() { return this.node(); } createOscillator() { return this.node(); } createBufferSource() { return this.node(); } createBiquadFilter() { return this.node(); }
    createBuffer(n, len) { return { getChannelData: () => new Float32Array(len) }; }
  }
  const wait = (ms, f) => { const x = { at: now + ms, f }; timers.push(x); return x; };
  const pass = async (ms) => {
    const end = now + ms;
    for (;;) {
      for (let i = 0; i < 5; i++) await null;
      const x = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!x) break;
      timers.splice(timers.indexOf(x), 1); now = Math.max(now, x.at); x.f();
    }
    now = end;
  };
  const doc = { hidden: false, addEventListener: listen('d'), createElement() { const t = { paused: true, setAttribute() {}, play() { if (now >= active && !t.free) return Promise.reject(new Error('not allowed')); t.free = true; t.paused = false; return Promise.resolve(); }, pause() { t.paused = true; } }; tags.push(t); return t; } };
  const navigator = { userAgent: o.ua, maxTouchPoints: 5, userActivation: { get isActive() { return o.knows !== false && now < active; } } };
  if (o.session !== 'none') navigator.audioSession = { get type() { return type; }, set type(x) { if (o.session === 'heeded') type = x; } };
  const root = { AudioContext: Way, navigator, document: doc, btoa: (s) => Buffer.from(s, 'latin1').toString('base64'), addEventListener: listen('w') };
  new Function('window', 'Date', 'setTimeout', 'clearTimeout', code)(root, { now: () => now }, (f, ms) => wait(ms, f), (x) => { const i = timers.indexOf(x); if (i >= 0) timers.splice(i, 1); });
  const S = root.LFSound;
  return {
    S, all, tags, log, pass, o,
    get type() { return type; },
    /** A finger on the glass: first the touchend, then the click. */
    async tap(f) { front = true; active = now + 1000; fire('w', 'pointerup', { pointerType: 'touch' }); fire('w', 'touchend'); await pass(20); fire('w', 'click'); if (f) f(); active = now + 1; await pass(first ? 200 : 100); first = false; },
    async scroll() { fire('w', 'pointerup', { pointerType: 'touch' }); fire('w', 'touchend'); await pass(50); },
    /** To another app and back. */
    async trip(ms) {
      doc.hidden = true; fire('d', 'visibilitychange');
      for (const w of all) { if (w.is === 'running') w.go('interrupted'); if (o.freezes) w.frozen = true; }
      if (o.forgets && ms < 2000) forgotten = true;
      await pass(ms);
      front = false; doc.hidden = false; fire('d', 'visibilitychange'); wait(600, () => { front = true; });
    },
    /** Would somebody hear a sound that is played now? */
    async heard() {
      const w = S.ctx;
      if (!w || w.is !== 'running') return false;
      if (w.frozen) w.bad = true;
      const media = type === 'playback' || (type === 'auto' && tags.some((t) => !t.paused)), a = w.currentTime, n = w.sources;
      await pass(100);
      S.say();
      return w.currentTime > a && w.sources > n && !w.early && (media || (!o.mute && !(forgotten && type === 'ambient')));
    },
  };
}

test('an iPhone on silent plays the game, from the first tap', async () => {
  const p = phone();
  assert.strictEqual(await p.heard(), false);
  await p.tap();
  assert.strictEqual(p.type, 'playback');
  assert.strictEqual(await p.heard(), true);
  assert.strictEqual(p.tags.length, 0);
});

test('where a page cannot say that, silence on an <audio> element does it', async () => {
  for (const session of ['ignored', 'none']) {
    const p = phone({ session });
    await p.tap();
    assert.strictEqual(await p.heard(), true, session);
    assert.match(p.tags[0].src, /^data:audio\/wav;base64,UklGR/);
    p.S.want('sounds', false);
    assert.strictEqual(p.tags[0].paused, true, 'nothing left to play: the phone is let go');
    await p.tap(() => p.S.want('sounds', true));
    assert.strictEqual(await p.heard(), true, session + ', switched on again');
  }
});

test('whoever wants a silent phone to be silent gets that', async () => {
  const p = phone();
  await p.tap(() => { p.S.silent = false; });
  await p.pass(1500);
  await p.tap();
  assert.strictEqual(p.type, 'ambient');
  assert.strictEqual(await p.heard(), false);
  p.o.mute = false;
  assert.strictEqual(await p.heard(), true);
  await p.tap(() => { p.S.silent = true; });
  p.o.mute = true;
  assert.strictEqual(await p.heard(), true);
});

test('back from another app: it goes on by itself, but not before the phone lets it', async () => {
  const p = phone(), was = [];
  p.S.renewed((s) => was.push(s));
  await p.tap();
  await p.pass(5000);
  await p.trip(3000);
  p.log.length = 0;
  p.S.wake();
  await p.pass(900);
  assert.deepStrictEqual(p.log, []);
  await p.pass(400);
  assert.strictEqual(await p.heard(), true);
  assert.deepStrictEqual([p.all.length, was], [1, []], 'the same way as before');
  await p.tap();
  assert.strictEqual(await p.heard(), true);
  assert.strictEqual(p.all.length, 1);
});

test('a way whose clock stands still is replaced at the next tap, and the music hears where it was', async () => {
  for (const quick of [true, false]) {
    const p = phone({ freezes: true }), was = [];
    p.S.renewed((s) => was.push(s));
    await p.tap();
    await p.pass(5000);
    await p.trip(800);
    if (!quick) { await p.pass(1500); assert.strictEqual(await p.heard(), false); await p.pass(500); }
    await p.tap();
    assert.strictEqual(await p.heard(), true, quick ? 'a tap at once' : 'a tap later');
    assert.strictEqual(p.all.length, 2);
    assert.strictEqual(p.all[0].state, 'closed');
    assert.ok(was.length === 1 && was[0] > 5 && was[0] < 6, 'it ran for ' + was);
  }
});

test('"ambient" that iOS forgot after a short trip is brought back', async () => {
  const p = phone({ forgets: true, mute: false });
  p.S.silent = false;
  await p.tap();
  assert.strictEqual(await p.heard(), true);
  await p.trip(1000);
  await p.pass(3000);
  assert.strictEqual(await p.heard(), false);
  await p.tap();
  assert.strictEqual(await p.heard(), true);
});

test('a phone that does not answer is asked again, and in the end says so', async () => {
  const p = phone({ taken: true });                        // a screenshot, or the control centre
  await p.tap();
  assert.strictEqual(await p.heard(), false);
  p.o.taken = false;
  await p.pass(500);
  await p.tap();
  assert.strictEqual(await p.heard(), true);
  assert.strictEqual(p.S.stuck, false);

  const q = phone({ never: true });
  for (let i = 0; i < 3; i++) { assert.strictEqual(q.S.stuck, false); await q.tap(); await q.pass(2500); }
  assert.strictEqual(q.S.stuck, true);
  assert.match(q.S.report, /^playback, suspended 48 kHz, new 2$/);
  q.o.never = false;
  await q.tap();
  assert.strictEqual(q.S.stuck, false);
  assert.strictEqual(await q.heard(), true);
});

test('a browser that does not know about activation still opens with the click', async () => {
  const p = phone({ knows: false });
  await p.tap();
  assert.strictEqual(await p.heard(), true);
});

test('scrolling is no tap', async () => {
  const p = phone();
  for (let i = 0; i < 4; i++) { await p.scroll(); await p.pass(3000); }
  assert.deepStrictEqual([p.all.length, p.S.stuck], [0, false]);
  await p.tap();
  assert.strictEqual(await p.heard(), true);
  await p.trip(800);
  for (let i = 0; i < 4; i++) { await p.scroll(); await p.pass(100); }
  assert.strictEqual(p.all.length, 1);
});

test('the tap that opens the way is heard as well, but nothing old', async () => {
  const p = phone();
  await p.tap(() => p.S.say());
  assert.strictEqual(p.S.ctx.sources, 2);                  // the opening one, and the chirp
  const q = phone();
  q.S.say();
  await q.pass(5000);
  await q.tap();
  assert.strictEqual(q.S.ctx.sources, 1);
});

test('switched on in the settings, it plays with that same tap', async () => {
  const p = phone();
  p.S.on = false;
  await p.tap(() => { p.S.on = true; p.S.say(); });
  assert.strictEqual(await p.heard(), true);
});

test('other phones are left as they are', async () => {
  const p = phone({ ua: ANDROID, mute: false });
  await p.tap();
  assert.strictEqual(await p.heard(), true);
  assert.deepStrictEqual([p.type, p.tags.length, p.S.ios], ['auto', 0, false]);
  await p.trip(800);
  await p.pass(100);
  assert.strictEqual(p.S.ctx.state, 'running');
  await p.tap();
  assert.strictEqual(p.all.length, 1);
});
