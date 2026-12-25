/* Last Feather: every sound is made here, from a few oscillators and noise.
 * Browsers allow sound only after a tap, so wake() is called from one.
 *
 * A page gets one way out to the loudspeaker. The music (music.js) uses the same one:
 *   LFSound.want('music', true)   keep it open for me
 *   LFSound.opened(fn)            tell me when it is open
 */
(function (root) {
  'use strict';
  const FULL = 0.68; // at the loudest
  let ctx = null, out = null, hiss = null, on = true, volume = 0.6, under = () => {};
  const wanted = new Set(['sounds']), waiting = [];
  /** Ears count in steps: half way on a slider should sound half as loud. */
  const loud = (x) => Math.pow(Math.max(0, Math.min(1, x)), 1.6);

  function wake() {
    if (!wanted.size || document.hidden) return;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    try {
      if (!ctx) {
        try { navigator.audioSession.type = 'ambient'; } catch (e) { /* only iPhones have it: other music plays on, and a silent phone stays silent */ }
        ctx = new AC();
        ctx.onstatechange = () => { if (ctx.state === 'running') waiting.forEach((f) => f()); };
        out = ctx.createGain();
        out.gain.value = FULL * loud(volume);
        out.connect(ctx.destination);
        hiss = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
        const d = hiss.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state !== 'running') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } // suspended, or on an iPhone interrupted by a call
    } catch (e) { ctx = null; }
  }
  /** Nobody is listening, or nobody has anything to say. */
  function rest() { if (ctx && ctx.state === 'running' && (document.hidden || !wanted.size)) ctx.suspend(); }
  function want(who, yes) { if (yes) wanted.add(who); else wanted.delete(who); if (!yes) rest(); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) rest(); else if (ctx) wake(); });
  for (const t of ['pointerup', 'touchend', 'click', 'keydown']) root.addEventListener(t, () => { if (!ctx || ctx.state !== 'running') wake(); }, { capture: true, passive: true });
  const ready = () => on && ctx && ctx.state === 'running' && !document.hidden;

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

  root.LFSound = {
    wake,
    want,
    opened(f) { waiting.push(f); },
    loud,
    /** f(seconds): the music steps back for as long as something else has to be heard. */
    set under(f) { under = f; },
    get ctx() { return ctx; },
    get on() { return on; },
    set on(x) { on = !!x; want('sounds', on); },
    get volume() { return volume; },
    set volume(x) { volume = x; if (out) out.gain.setTargetAtTime(FULL * loud(x), ctx.currentTime, 0.02); },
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
})(window);
