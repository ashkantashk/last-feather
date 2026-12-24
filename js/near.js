/* Last Feather: phones on the same Wi-Fi, without internet and without a server.
 *
 * The pages connect to each other directly (WebRTC). Normally a server on the
 * internet introduces two pages; here people do it with their cameras. The host
 * shows a code, the other phone reads it and shows one back, and the host reads
 * that. From then on the cards travel from phone to phone, encrypted.
 *
 *   const host = LFNear.host();
 *   host.offer()        -> a code to show, for one phone
 *   host.accept(text)   -> the code that phone showed; resolves when it is connected
 *   host.send(peer, msg), host.on.msg(peer, msg), host.on.gone(peer), host.on.back(peer)
 *
 *   const guest = await LFNear.join(text);    // the code the host showed
 *   guest.answer                              // the code to show back
 *   await guest.ready; guest.send(msg); guest.on.msg(msg), guest.on.gone(), guest.on.back()
 *
 *   LFNear.camera()              -> a stream. It also lets the browser tell its address on
 *                                   the Wi-Fi, which it keeps to itself otherwise
 *   LFNear.look(video, found)    -> reads codes until found(text) is true, or stop()
 */
(function (root, make) {
  const api = make(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LFNear = api;
})(typeof self !== 'undefined' ? self : globalThis, function (root) {
  'use strict';

  // ---- a connection in a hundred bytes ---------------------------------
  //
  // What two pages have to tell each other is mostly fixed text. The rest is a
  // name, a password, a fingerprint of the key, and the addresses to try.

  const MARK = 'N1', OFFER = 1, ANSWER = 2;
  const b64 = (a) => btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const hex = (s) => s.match(/../g).map((x) => parseInt(x, 16));
  const unhex = (a, by) => Array.from(a, (x) => x.toString(16).padStart(2, '0')).join(by || '');
  const chars = (s) => [s.length, ...Array.from(s, (c) => c.charCodeAt(0))];

  /** kind, id: which offer an answer belongs to. */
  function pack(kind, id, sdp) {
    const get = (re) => (re.exec(sdp) || [])[1] || '';
    const name = get(/^a=ice-ufrag:(\S+)/m), pass = get(/^a=ice-pwd:(\S+)/m), print = get(/^a=fingerprint:sha-256 (\S+)/im);
    const list = [];
    for (const m of sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/gim)) {
      const ip = m[1], port = [m[2] >> 8, m[2] & 255];
      if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) { if (!/^(127|169\.254)\./.test(ip)) list.push([0, 4, ...ip.split('.').map(Number), ...port]); }
      else if (/^[0-9a-f-]{36}\.local$/i.test(ip)) list.push([1, 1, ...hex(ip.slice(0, 36).replace(/-/g, '')), ...port]); // a stand-in name for the address
      else if (ip.includes(':') && !/^(::1$|fe80)/i.test(ip)) list.push([2, 6, ...long(ip), ...port]);
    }
    if (!name || !pass || !print || !list.length) return null;
    list.sort((a, b) => a[0] - b[0]);
    const seen = new Set(), some = list.filter((x) => !seen.has(String(x)) && seen.add(String(x))).slice(0, 4);
    return MARK + b64([kind, id >> 8, id & 255, ...chars(name), ...chars(pass), ...hex(print.replace(/:/g, '')), ...some.map((x) => x.slice(1)).flat()]);
  }
  function long(ip) { // an IPv6 address as 16 bytes
    const [a, b] = ip.split('::').map((x) => (x ? x.split(':') : [])), all = b ? [...a, ...Array(8 - a.length - b.length).fill('0'), ...b] : a;
    return all.flatMap((x) => { const n = parseInt(x, 16); return [n >> 8, n & 255]; });
  }

  /** The code found in a text (a link ending in it, or the code alone), opened; null if there is none. */
  function unpack(text) {
    const m = new RegExp('(?:^|#)' + MARK + '([\\w-]{60,})$').exec(String(text).trim());
    if (!m) return null;
    try {
      const a = unb64(m[1]);
      let at = 3;
      const word = () => { const n = a[at++]; at += n; return String.fromCharCode(...a.slice(at - n, at)); };
      const d = { kind: a[0], id: (a[1] << 8) | a[2], name: word(), pass: word(), print: '', list: [] };
      d.print = unhex(a.slice(at, (at += 32)), ':').toUpperCase();
      while (at < a.length) {
        const kind = a[at++], n = kind === 4 ? 4 : 16, x = a.slice(at, (at += n)), port = (a[at++] << 8) | a[at++];
        const h = unhex(x);
        d.list.push([kind === 4 ? x.join('.') : kind === 1 ? h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5') + '.local' : h.match(/.{4}/g).join(':'), port]);
      }
      const ok = (d.kind === OFFER || d.kind === ANSWER) && at === a.length && d.list.length && /^[\w+/]{4,}$/.test(d.name) && /^[\w+/]{22,}$/.test(d.pass) && d.list.every(([, port]) => port > 0);
      return ok ? d : null;
    } catch (e) { return null; }
  }
  const words = (d, mid) => ['v=0', 'o=- 1 1 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE ' + mid,
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0', 'a=ice-ufrag:' + d.name, 'a=ice-pwd:' + d.pass,
    'a=fingerprint:sha-256 ' + d.print, 'a=setup:' + (d.kind === OFFER ? 'actpass' : 'active'), 'a=mid:' + mid, 'a=sctp-port:5000', 'a=max-message-size:262144',
    ...d.list.map(([ip, port], i) => `a=candidate:${i + 1} 1 udp ${2122260223 - i} ${ip} ${port} typ host`), ''].join('\r\n');

  // ---- connections -----------------------------------------------------

  const fresh = () => new root.RTCPeerConnection({ iceServers: [] });
  const oops = (code) => Object.assign(new Error(code), { code });
  /** Wait until the browser has listed its addresses. */
  const gathered = (pc) => new Promise((res) => {
    if (pc.iceGatheringState === 'complete') return res();
    const t = setTimeout(res, 3000);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } });
  });
  const read = (e) => { try { const m = JSON.parse(e.data); return m && typeof m === 'object' ? m : null; } catch (x) { return null; } };
  /** Tell when a phone is out of reach, and when it is back: one that slept can come back by itself. */
  function watch(pc, gone, back) {
    let up = false;
    pc.addEventListener('iceconnectionstatechange', () => {
      const s = pc.iceConnectionState;
      if (up && (s === 'disconnected' || s === 'failed' || s === 'closed')) { up = false; gone(); }
      else if (!up && (s === 'connected' || s === 'completed')) { up = true; back(); }
    });
  }

  function host() {
    const on = { msg() {}, gone() {}, back() {} }, peers = new Map();
    let next = null, count = 0, closed = false;
    const shut = (x) => { if (x) try { x.pc.close(); } catch (e) { /* it is */ } };
    return {
      on,
      async offer() {
        shut(next);
        const pc = fresh(), x = next = { pc, line: pc.createDataChannel('lf'), id: (Math.random() * 65536) | 0 };
        await pc.setLocalDescription(await pc.createOffer());
        await gathered(pc);
        if (closed || next !== x) { shut(x); throw oops('closed'); }
        x.mid = (/^a=mid:(\S+)/m.exec(pc.localDescription.sdp) || [0, '0'])[1];
        const code = pack(OFFER, x.id, pc.localDescription.sdp);
        if (!code) throw oops('no-network');
        return code;
      },
      /** Is this the answer to the code on show? */
      fits(text) { const d = unpack(text); return !!(d && next && d.kind === ANSWER && d.id === next.id); },
      async accept(text) {
        const d = unpack(text), x = next;
        if (!d || !x || d.kind !== ANSWER || d.id !== x.id) throw oops('other');
        next = null;
        const peer = 'n' + ++count;
        let first = true;
        x.line.onmessage = (e) => { const m = read(e); if (m) on.msg(peer, m); };
        x.line.onclose = () => { if (peers.delete(peer)) { on.gone(peer); shut(x); } };
        watch(x.pc, () => peers.has(peer) && on.gone(peer), () => { if (!first) on.back(peer); first = false; });
        await x.pc.setRemoteDescription({ type: 'answer', sdp: words(d, x.mid) });
        await new Promise((res, rej) => {
          const t = setTimeout(() => { shut(x); rej(oops('unreachable')); }, 15000);
          x.line.onopen = () => { clearTimeout(t); peers.set(peer, x); res(); };
          if (x.line.readyState === 'open') x.line.onopen();
        });
        return peer;
      },
      cancel() { shut(next); next = null; },
      send(peer, m) { const x = peers.get(peer); if (x && x.line.readyState === 'open') try { x.line.send(JSON.stringify(m)); } catch (e) { /* its line is going down */ } },
      close() { closed = true; shut(next); for (const x of peers.values()) shut(x); peers.clear(); },
    };
  }

  async function join(text) {
    const d = unpack(text);
    if (!d || d.kind !== OFFER) throw oops('other');
    const pc = fresh(), on = { msg() {}, gone() {}, back() {} };
    let line = null, closed = false, first = true;
    const ready = new Promise((res, rej) => {
      pc.addEventListener('datachannel', (e) => {
        line = e.channel;
        line.onmessage = (x) => { const m = read(x); if (m) on.msg(m); };
        line.onclose = () => { if (!closed) on.gone(true); };
        line.onopen = () => res();
        if (line.readyState === 'open') res();
      });
      on.stop = () => rej(oops('closed'));
    });
    ready.catch(() => {});
    watch(pc, () => on.gone(false), () => { if (!first) on.back(); first = false; });
    await pc.setRemoteDescription({ type: 'offer', sdp: words(d, '0') });
    await pc.setLocalDescription(await pc.createAnswer());
    await gathered(pc);
    const answer = pack(ANSWER, d.id, pc.localDescription.sdp);
    if (!answer) { pc.close(); throw oops('no-network'); }
    return {
      answer, ready, on,
      send(m) { if (line && line.readyState === 'open') try { line.send(JSON.stringify(m)); } catch (e) { /* going down */ } },
      close() { if (closed) return; closed = true; on.stop(); pc.close(); },
    };
  }

  // ---- the camera ------------------------------------------------------

  const camera = () => root.navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } });

  let reader = null;
  /** The browser's own code reader where it has one (Android), or else jsQR, fetched when first needed. */
  function getReader() {
    if (!reader) reader = (async () => {
      try { if (root.BarcodeDetector && (await root.BarcodeDetector.getSupportedFormats()).includes('qr_code')) { const d = new root.BarcodeDetector({ formats: ['qr_code'] }); return async (c) => (await d.detect(c)).map((x) => x.rawValue); } } catch (e) { /* use the other one */ }
      if (!root.jsQR) await new Promise((res, rej) => { const s = root.document.createElement('script'); s.src = 'js/jsqr.js'; s.onload = res; s.onerror = rej; root.document.head.append(s); });
      return async (c, w, h) => { const x = root.jsQR(c.getContext('2d').getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' }); return x ? [x.data] : []; };
    })();
    reader.catch(() => { reader = null; });
    return reader;
  }
  function look(video, found) {
    const c = root.document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
    let live = true, turn = 0;
    const step = async () => {
      if (!live) return;
      try {
        const find = await getReader();
        if (live && video.readyState > 1 && video.videoWidth) {
          // the middle of the picture; every other time closer, for a small or far code
          const all = Math.min(video.videoWidth, video.videoHeight), side = turn++ % 2 ? all * 0.6 : all, k = Math.min(640, Math.round(side));
          c.width = c.height = k;
          x.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, k, k);
          for (const text of await find(c, k, k)) if (live && found(text)) { live = false; return; }
        }
      } catch (e) { /* the next picture may do */ }
      setTimeout(step, 90);
    };
    step();
    return () => { live = false; };
  }

  const nav = root.navigator;
  return {
    here: !!(root.RTCPeerConnection && root.isSecureContext && nav && nav.mediaDevices && nav.mediaDevices.getUserMedia),
    host, join, camera, look, pack, unpack, words, OFFER, ANSWER,
  };
});
