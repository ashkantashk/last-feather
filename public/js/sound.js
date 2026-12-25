/* Last Feather: the way to the loudspeaker, and every sound, made here from a few oscillators and noise.
 *
 * Browsers allow sound only after a tap. So every tap comes by here, and sees to it that the way is open.
 * The music (music.js) uses the same one:
 *   LFSound.want('music', true)   keep it open for me
 *   LFSound.opened(fn)            tell me when it is open
 *   LFSound.renewed(fn)           tell me when there is a new one; fn(seconds) says how long the old one ran
 *
 * iPhones need more care than others.
 * - They sort sound. "Ambient", which Web Audio is unless somebody says otherwise, is mute when the phone is on
 *   silent. "Playback" is heard. A page says so with navigator.audioSession. Before iOS 16.4 it cannot, and inside
 *   another page, as on claude.ai, nobody listens. There, an <audio> element that plays silence does the same.
 * - After a trip to another app, a call or a screenshot the way may stay closed, or look open while its clock
 *   stands still and nothing comes out. Then only a new one helps, and only a tap may open it.
 */
(function (root) {
  'use strict';
  const FULL = 0.9; // at the loudest
  const nav = root.navigator, doc = root.document;
  const ios = /iP(hone|ad|od)/.test(nav.userAgent) || (/Mac/.test(nav.userAgent) && nav.maxTouchPoints > 1);
  const EARLY = ios ? 1000 : 0; // an iPhone says "you are back" a moment before it lets anybody play
  let ctx = null, out = null, hiss = null, on = true, volume = 0.7, under = () => {};
  let silent = true;        // heard on silent, too
  let born = 0, asked = 0;  // when this way was made, and since when it has been asked to open
  let mark = null;          // what its clock said at some moment
  let away = false, early = 0, timer = 0; // back from another app, but nobody has tapped yet
  let touched = 0, tries = 0, late = null, hush = null;
  const wanted = new Set(['sounds']), waiting = [], moved = [];
  /** Ears count in steps: half way on a slider should sound about half as loud. */
  const loud = (x) => Math.pow(Math.max(0, Math.min(1, x)), 1.3);
  const quietly = (p) => { if (p && p.catch) p.catch(() => {}); };

  /** Half a second of nothing, as a file. */
  function silence() {
    const n = 4000, b = new Uint8Array(44 + n).fill(128), v = new DataView(b.buffer), word = (at, s) => { for (let i = 0; i < s.length; i++) b[at + i] = s.charCodeAt(i); };
    word(0, 'RIFF'); v.setUint32(4, 36 + n, true); word(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); word(36, 'data'); v.setUint32(40, n, true);
    return 'data:audio/wav;base64,' + root.btoa(String.fromCharCode(...b));
  }
  function prop(yes) {
    if (yes && !hush) {
      hush = doc.createElement('audio');
      hush.loop = true; hush.preload = 'auto'; hush.disableRemotePlayback = true;
      hush.setAttribute('x-webkit-airplay', 'deny');
      hush.src = silence();
    }
    if (!hush || hush.paused !== yes) return;
    if (yes) quietly(hush.play()); else hush.pause();
  }
  /** Tell an iPhone what sort of sound this is. */
  function kind() {
    if (!ios) return;
    const s = nav.audioSession, type = silent ? 'playback' : 'ambient';
    try { if (s && s.type !== type) s.type = type; } catch (e) { /* then the other way */ }
    prop(silent && !(s && s.type === type));
  }

  /** A new way out. If there was one, that one is let go first, with all that the phone remembers of it. */
  function make() {
    const AC = root.AudioContext || root.webkitAudioContext, old = ctx, ran = old ? old.currentTime : 0;
    if (!AC) return;
    if (old) {
      ctx = null; old.onstatechange = null; tries++;
      try { if (ios && nav.audioSession) nav.audioSession.type = 'auto'; } catch (e) { /* not here */ }
      try { quietly(old.close()); } catch (e) { /* it was closed */ }
      moved.forEach((f) => f(ran));
    }
    kind();
    try {
      ctx = new AC();
      ctx.onstatechange = open;
      out = ctx.createGain();
      out.gain.value = FULL * loud(volume);
      out.connect(ctx.destination);
      hiss = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
      const d = hiss.getChannelData(0), first = ctx.createBufferSource();
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      first.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); first.connect(ctx.destination); first.start(0); // old iPhones open for a sound, not for a question
    } catch (e) { ctx = null; return; }
    born = Date.now(); asked = 0; mark = null;
  }
  const look = () => { mark = { at: Date.now(), clock: ctx.currentTime }; };
  function open() {
    if (!ctx || ctx.state !== 'running') return;
    asked = 0; look();
    waiting.forEach((f) => f());
    if (late && Date.now() - late.at < 900) late.f();
    late = null;
  }
  function wake() {
    if (!wanted.size || doc.hidden || (away && Date.now() < early)) return;
    if (!ctx || ctx.state === 'closed') make();
    if (!ctx) return;
    kind();
    if (ctx.state === 'running') return;
    asked = asked || Date.now();
    try { const p = ctx.resume(); if (p && p.then) p.then(open, () => {}); } catch (e) { /* the next tap asks again */ }
  }
  /** It was asked to open and did not, or it says that it is open and nothing can be coming out. */
  function dead() {
    const now = Date.now();
    if (ctx.state !== 'running') return away || (asked > 0 && now - asked > 2000);
    if (mark && now - mark.at > 400) { if (ctx.currentTime - mark.clock < 0.05) return true; tries = 0; }
    return away && !silent;
  }
  function tapped(e) {
    if (/touchend|pointerup/.test(e.type) && !(nav.userActivation && nav.userActivation.isActive)) return; // the end of a scroll is no tap; after a tap comes a click
    touched = Date.now();
    if (!wanted.size || doc.hidden) return;
    if (ctx && touched - born > 1000 && dead()) make();
    away = false;
    wake();
    open(); // if it is open already: nobody has to rely on having been told
  }
  for (const t of ['pointerup', 'touchend', 'click', 'keydown']) root.addEventListener(t, tapped, { capture: true, passive: true });

  /** Nobody is listening, or nobody has anything to say. */
  function rest() {
    if (wanted.size && !doc.hidden) return;
    prop(false);
    if (ctx && ctx.state !== 'suspended' && ctx.state !== 'closed') try { quietly(ctx.suspend()); } catch (e) { /* it is not going anywhere */ }
  }
  function want(who, yes) {
    if (!yes) { wanted.delete(who); rest(); return; }
    wanted.add(who);
    if (ctx || Date.now() - touched < 1000) wake();
  }
  function back() {
    if (!ctx || doc.hidden) return;
    early = Date.now() + EARLY;
    clearTimeout(timer);
    if (EARLY) timer = setTimeout(wake, EARLY + 20); else wake();
  }
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) { away = ios; clearTimeout(timer); rest(); } else back(); });
  root.addEventListener('pageshow', (e) => { if (e.persisted) { away = ios; back(); } });
  const ready = () => on && ctx && ctx.state === 'running' && !doc.hidden;

  /** A chirp: from one pitch to another. */
  function note(from, to, at, len, vol, type) {
    if (!ready()) return;
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.6, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + len + 0.02);
  }
  /** A rustle or a gust: filtered noise. */
  function air(from, to, at, len, vol) {
    if (!ready()) return;
    const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = hiss; s.loop = true;
    f.type = 'bandpass'; f.Q.value = 1.1;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + len * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f); f.connect(g); g.connect(out);
    s.start(t); s.stop(t + len + 0.02);
  }

  const FX = {
    play() { air(900, 3200, 0, 0.12, 0.5); note(420, 300, 0.05, 0.08, 0.25, 'triangle'); },
    draw(n) { for (let i = 0; i < Math.min(n, 5); i++) air(2600, 900, i * 0.09, 0.11, 0.4); },
    turn() { note(880, 1320, 0, 0.09, 0.4); note(1175, 1760, 0.1, 0.12, 0.4); },
    skip() { note(520, 260, 0, 0.35, 0.35, 'triangle'); },
    wind() { air(400, 2400, 0, 0.28, 0.7); air(2400, 400, 0.24, 0.32, 0.6); },
    gust() { air(300, 1800, 0, 0.45, 0.9); },
    storm() { air(200, 1200, 0, 0.55, 1); note(110, 48, 0.05, 0.5, 0.8, 'sawtooth'); },
    magpie() { for (let i = 0; i < 4; i++) note(1500, 900, i * 0.055, 0.045, 0.3, 'square'); },
    wild() { [523, 659, 784, 1047].forEach((f, i) => note(f, f * 1.02, i * 0.05, 0.14, 0.35)); },
    call() { under(0.8); note(1200, 2100, 0, 0.12, 0.5); note(1600, 2600, 0.13, 0.12, 0.5); note(1400, 2900, 0.26, 0.18, 0.55); },
    caught() { under(0.7); note(700, 200, 0, 0.3, 0.5, 'square'); air(2600, 700, 0.2, 0.2, 0.5); },
    say() { note(1300, 1700, 0, 0.06, 0.25); },
    no() { note(240, 180, 0, 0.12, 0.35, 'triangle'); },
    win() { under(1.8); [523, 659, 784, 1047, 1319].forEach((f, i) => { note(f, f * 1.01, i * 0.11, 0.28, 0.45); note(f * 2, f * 2.4, i * 0.11 + 0.05, 0.1, 0.2); }); },
    lose() { under(1.4); [523, 440, 349].forEach((f, i) => note(f, f * 0.97, i * 0.16, 0.3, 0.35, 'triangle')); },
  };

  const S = root.LFSound = {
    wake, want, loud, ios,
    opened(f) { waiting.push(f); },
    renewed(f) { moved.push(f); },
    /** Whoever hears nothing tries the switch. On an iPhone that brings a new way out. */
    fresh() { if (ios && ctx && Date.now() - born > 1000) make(); wake(); },
    /** f(seconds): the music steps back for as long as something else has to be heard. */
    set under(f) { under = f; },
    get ctx() { return ctx; },
    get on() { return on; },
    set on(x) { on = !!x; want('sounds', on); },
    get volume() { return volume; },
    set volume(x) { volume = x; if (out && ctx) out.gain.setTargetAtTime(FULL * loud(x), ctx.currentTime, 0.02); },
    /** Heard on an iPhone that is on silent, but then other apps stop playing. */
    get silent() { return silent; },
    set silent(x) { if (silent === !!x) return; silent = !!x; if (ios && ctx) { make(); wake(); } },
    /** Two new ones in a row, and still nothing. */
    get stuck() { const now = Date.now(); return tries > 1 && now - born > 1500 && (!ctx || ctx.state !== 'running' || (now - mark.at > 400 && ctx.currentTime - mark.clock < 0.05)); },
    /** For the last line of the settings: what a photo of the screen has to tell somebody who looks for a fault. */
    get report() { return [!ios ? '' : nav.audioSession ? nav.audioSession.type : 'no session', hush && !hush.paused ? 'prop' : '', ctx ? `${ctx.state} ${Math.round(ctx.sampleRate / 100) / 10} kHz` : 'closed', tries ? 'new ' + tries : ''].filter(Boolean).join(', '); },
  };
  for (const k of Object.keys(FX)) S[k] = (...a) => {
    if (!on || doc.hidden) return;
    if (ready()) FX[k](...a); else late = { at: Date.now(), f: () => FX[k](...a) }; // the tap that opens the way wants to be heard as well
  };
})(window);
