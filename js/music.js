/* Last Feather: the music. Every language has a tune of its own; music/README.md tells how they were made.
 *
 *   LFMusic.play('da')     that tune, from where it was left; '' for silence
 *   LFMusic.volume = 0.6   as on the slider
 *   LFMusic.state          '' silent, 'loading', 'playing', or 'missing' if it could not be fetched
 *
 * A tune is a loop. Its file holds a little more than the loop: a quarter of a second of the other end
 * on either side. So it closes without a gap, wherever a browser's decoder happens to begin.
 */
(function (root) {
  'use strict';
  const S = root.LFSound;
  const TUNES = { en: ['hornpipe', 4726154 / 48000], da: ['hopsa', 4430769 / 48000], fa: ['reng', 4838400 / 48000] };
  const PATIENCE = 20000;   // before it asks again for a tune that did not come
  const FULL = 1.25;        // at the loudest: the files leave some room above them
  let want = '', volume = 0.6, state = '', live = null, have = null, coming = '', failed = 0;
  let level = null, back = null; // two controls in a row: the slider, and stepping back for a moment
  const left = {};          // where each tune was left, in seconds
  const files = {};         // those on their way, or here but not read yet

  const M = { TUNES, onchange: null, onfirst: null, keep: false };
  function be(x) { if (state !== x) { state = x; if (M.onchange) M.onchange(); } }

  /** The best place to go round: where both ends are most alike, and quiet. */
  function seam(b, len) {
    const r = b.sampleRate, L = len * r, X = [b.getChannelData(0), b.getChannelData(b.numberOfChannels - 1)];
    const end = Math.min(0.47 * r, b.length - L - 3);
    if (end < 0.05 * r) return [0, b.duration];
    let best = Infinity, at = 0;
    for (let i = Math.ceil(0.03 * r); i < end; i++) {
      const j = Math.round(i + L);
      let d = 0;
      for (const x of X) d += (x[i] - x[j]) ** 2 + (x[i + 1] - x[j + 1]) ** 2 + 0.01 * (x[i] ** 2 + x[i + 1] ** 2);
      if (d < best) { best = d; at = i; }
    }
    return [at / r, at / r + len];
  }

  async function get(key) {
    const url = 'music/' + TUNES[key][0] + '.mp3', r = await fetch(url);
    if (!r.ok) throw new Error(r.status);
    const copy = M.keep && root.caches ? r.clone() : null, data = await r.arrayBuffer();
    if (copy) root.caches.open('last-feather').then((c) => c.match(url).then((x) => x || c.put(url, copy))).catch(() => {}); // for when there is no internet
    return data;
  }
  const file = (key) => files[key] || (files[key] = get(key).catch((e) => { delete files[key]; throw e; }));
  async function load(key) {
    const data = await file(key), rate = S.ctx ? S.ctx.sampleRate : 48000, Off = root.OfflineAudioContext || root.webkitOfflineAudioContext;
    const read = (c, d) => new Promise((ok, no) => { const p = c.decodeAudioData(d, ok, no); if (p && p.then) p.then(ok, no); }); // older iPhones know only the first way to answer
    delete files[key];
    try { if (Off) return await read(new Off(2, 1, rate), data.slice(0)); } catch (e) { /* then with the real one */ } // apart from the way out, which may have to go meanwhile
    return read(S.ctx, data);
  }
  /** Fetch it while nobody has tapped yet, and the music can start with the first tap. */
  function soon(key) {
    const line = root.navigator && root.navigator.connection;
    if (!root.document || (line && line.saveData)) return;
    const go = () => setTimeout(() => { if (want === key && !S.ctx) file(key).catch(() => {}); }, 600);
    if (root.document.readyState === 'complete') go(); else root.addEventListener('load', go, { once: true });
  }

  function hush(fade) {
    if (!live) return;
    const c = S.ctx, t = c.currentTime, l = live;
    live = null;
    left[l.key] = (t - l.since) % TUNES[l.key][1];
    l.gain.gain.cancelScheduledValues(t);
    l.gain.gain.setValueAtTime(l.gain.gain.value, t);
    l.gain.gain.linearRampToValueAtTime(0, t + fade);
    l.src.stop(t + fade + 0.05);
  }
  function begin(key) {
    const c = S.ctx, t = c.currentTime, at = left[key] || 0;
    if (!level) {
      level = c.createGain(); back = c.createGain();
      level.gain.value = FULL * S.loud(volume);
      level.connect(back); back.connect(c.destination);
    }
    const change = !!live;
    hush(0.6);
    const src = c.createBufferSource(), gain = c.createGain();
    src.buffer = have.buffer; src.loop = true;
    [src.loopStart, src.loopEnd] = have.seam;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(1, t + (change ? 1.2 : 0.4));
    src.connect(gain); gain.connect(level);
    src.start(t, have.seam[0] + at);
    live = { key, src, gain, since: t - at };
    be('playing');
    if (M.onfirst) { const f = M.onfirst; M.onfirst = null; f(); }
  }

  /** Bring what is heard into line with what is wanted. */
  async function tick() {
    const c = S.ctx;
    if (!want) { hush(0.35); be(''); return; }
    if (!c || c.state !== 'running' || (live && live.key === want)) return;
    if (have && have.key === want) return begin(want);
    if (coming === want || Date.now() - failed < PATIENCE) return;
    const key = coming = want;
    be('loading');
    try {
      const buffer = await load(key);
      coming = coming === key ? '' : coming;
      if (want !== key) return tick();
      have = { key, buffer, seam: seam(buffer, TUNES[key][1]) };
    } catch (e) {
      coming = coming === key ? '' : coming;
      if (want !== key) return tick();
      failed = Date.now();
      hush(0.35);
      be('missing');
      setTimeout(tick, PATIENCE + 100);
      return;
    }
    tick();
  }

  M.play = (key) => {
    key = key in TUNES ? key : '';
    if (key === want) return tick();
    want = key;
    if (key) failed = 0; else setTimeout(() => { if (!want) have = null; }, 30000); // a tune takes a lot of memory
    S.want('music', !!key);
    if (key && !S.ctx) soon(key);
    return tick();
  };
  Object.defineProperties(M, {
    state: { get: () => state },
    volume: { get: () => volume, set(x) { volume = x; if (level) level.gain.setTargetAtTime(FULL * S.loud(x), S.ctx.currentTime, 0.04); } },
    now: { get: () => (live ? { key: live.key, at: (S.ctx.currentTime - live.since) % TUNES[live.key][1], seam: have && have.seam } : null) },
  });
  S.opened(tick);
  S.renewed((ran) => { // all of this lay on the old way out
    if (live) left[live.key] = (ran - live.since) % TUNES[live.key][1];
    live = level = back = null;
  });
  S.under = (s) => {
    if (!back) return;
    const t = S.ctx.currentTime;
    back.gain.cancelScheduledValues(t);
    back.gain.setTargetAtTime(0.35, t, 0.05);
    back.gain.setTargetAtTime(1, t + s, 0.35);
  };
  root.addEventListener('online', () => { failed = 0; tick(); });
  root.LFMusic = M;
})(window);
