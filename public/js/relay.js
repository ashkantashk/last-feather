/* Last Feather: online tables for a page without a server of its own.
 *
 * Two phones cannot find each other on the internet by themselves, so both
 * connect to the same public relays: free MQTT brokers, which pass small
 * messages on. Before anything leaves the phone it is encrypted with a key made
 * from the table code, and hands are sealed once more for each player (net.js).
 * A relay sees scrambled bytes on a channel with a scrambled name, and is never
 * asked to keep anything.
 *
 * Every message goes over all relays at once, so a table goes on as long as one
 * of them works for everybody.
 *
 * It offers what net.js needs of a live room: presence, the latest state of
 * every page that is in the room.
 *
 *   const ns = LFRelay.open(['wss://...', 'wss://...']);
 *   const room = await ns.join('table-abcd');       // rejects if no relay answers
 *   room.presence({g: 1});                          // what the others see of me
 *   room.onPeers(({peers, joined, left}) => ...);
 *   room.onConnection((ok) => ...);
 *   room.shout(data), room.onShout((data) => ...);  // a single message to everybody; it may get lost
 *   room.leave();
 */
(function (root, make) {
  const api = make(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LFRelay = api;
})(typeof self !== 'undefined' ? self : globalThis, function (root) {
  'use strict';

  const BEAT = 5000;       // "still here", this often
  const GONE = 22000;      // nothing heard for this long: they left
  const PING = 20000;      // keeps the line to a relay open
  const MAX = 64 * 1024;   // nothing of ours is this big

  const text = new TextEncoder(), untext = new TextDecoder();
  const join = (...parts) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  };
  const random = (n) => Array.from(root.crypto.getRandomValues(new Uint8Array(n)), (x) => (x % 36).toString(36)).join('');

  // ---- MQTT 3.1.1, the few packets this needs --------------------------

  const word = (n) => [n >> 8, n & 255];
  const chunk = (data) => { const b = typeof data === 'string' ? text.encode(data) : data; return join(word(b.length), b); };
  function packet(head, ...parts) {
    const body = join(...parts), size = [];
    let n = body.length;
    do { size.push((n & 127) | (n > 127 ? 128 : 0)); n >>= 7; } while (n);
    return join([head], size, body);
  }

  /** One connection to one relay. It dials again until it is closed. */
  class Line {
    constructor(url, topic, WS, on) {
      Object.assign(this, { url, topic, WS, on, id: 'lf' + random(18), up: false, count: 0, tries: 0, closed: false, buf: new Uint8Array(0) });
      this.dial();
    }
    async dial() {
      if (this.closed || this.ws) return;
      clearTimeout(this.again);
      this.count++; // tells an old connection's goodbye from this one's
      const will = await this.on.will(this.count);
      if (this.closed || this.ws) return;
      let ws;
      try { ws = this.ws = new this.WS(this.url, 'mqtt'); } catch (e) { return this.drop(); }
      ws.binaryType = 'arraybuffer';
      this.buf = new Uint8Array(0);
      this.heard = Date.now();
      // clean session, and a goodbye the relay sends for us if the line breaks
      ws.onopen = () => ws.send(packet(0x10, chunk('MQTT'), [4, 0x06], word(30), chunk(this.id), chunk(this.topic), chunk(will)));
      ws.onmessage = (e) => { if (ws === this.ws) this.read(new Uint8Array(e.data)); };
      ws.onclose = ws.onerror = () => { if (ws === this.ws) this.drop(); };
      clearInterval(this.beat);
      this.beat = setInterval(() => {
        if (Date.now() - this.heard > PING * 2.2) return this.drop();
        if (this.up) this.put(new Uint8Array([0xc0, 0]));
      }, PING);
      clearTimeout(this.slow);
      this.slow = setTimeout(() => { if (ws === this.ws && !this.up) this.drop(); }, 9000);
    }
    drop() { // lost, or never there
      const ws = this.ws, was = this.up;
      this.ws = null; this.up = false;
      clearInterval(this.beat); clearTimeout(this.slow);
      if (ws) { ws.onclose = ws.onerror = ws.onmessage = ws.onopen = null; try { ws.close(); } catch (e) { /* it is gone */ } }
      if (was) this.on.down(this);
      if (!this.closed) this.again = setTimeout(() => this.dial(), Math.min(8000, 400 * 2 ** this.tries++) * (0.7 + Math.random() * 0.6));
    }
    wake() { if (!this.up) { this.tries = 0; if (!this.ws) this.dial(); } }
    put(bytes) { if (this.ws && this.ws.readyState === 1) this.ws.send(bytes); }
    send(data) { if (this.up) this.put(packet(0x30, chunk(this.topic), data)); }
    read(more) {
      this.heard = Date.now();
      this.buf = this.buf.length ? join(this.buf, more) : more;
      for (;;) {
        const b = this.buf;
        let n = 0, at = 1, shift = 0;
        do { // the length: seven bits at a time
          if (at >= b.length) return;
          n |= (b[at] & 127) << shift; shift += 7;
        } while (b[at++] & 128 && shift < 28);
        if (n > MAX) return this.drop();
        if (b.length < at + n) return;
        this.buf = b.slice(at + n);
        this.take(b[0] >> 4, b.subarray(at, at + n), b[0] & 15);
        if (!this.ws) return;
      }
    }
    take(kind, b, flags) {
      if (kind === 2) { // connected, or refused
        if (b[1]) return this.drop();
        this.put(packet(0x82, word(1), chunk(this.topic), [0]));
      } else if (kind === 9) {
        if (b[2] === 128) return this.drop();
        this.up = true; this.tries = 0;
        clearTimeout(this.slow);
        this.on.up(this);
      } else if (kind === 3) {
        const n = 2 + ((b[0] << 8) | b[1]) + (flags & 6 ? 2 : 0);
        this.on.data(this, b.slice(n));
      }
    }
    close(last) {
      if (last) this.send(last);
      this.closed = true;
      clearTimeout(this.again);
      this.put(new Uint8Array([0xe0, 0])); // a proper goodbye: the relay keeps the other one to itself
      this.up = false;
      this.drop();
    }
  }

  // ---- a room ----------------------------------------------------------

  /** From the name of a table: the channel to meet on, and the key to talk with. */
  async function secret(name) {
    const subtle = root.crypto.subtle;
    const base = await subtle.importKey('raw', text.encode(name), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text.encode('last-feather/1'), iterations: 200000 }, base, 384));
    return {
      topic: 'lastfeather/1/' + Array.from(bits.slice(0, 16), (x) => x.toString(16).padStart(2, '0')).join(''),
      key: await subtle.importKey('raw', bits.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']),
    };
  }

  /* What travels, once opened:
   *   {p, c, n, d}   page p has presence d; n counts its changes
   *   {p, c, n}      still here, and n is the latest
   *   {p, c, n, h}   I am new, or missed something: tell me yours
   *   {p, c, n, m}   a single message
   *   {p, c, x: 1}   from the relay: connection c of p broke
   *   {p, c, x: 2}   p left
   */
  async function enter(urls, name, WS) {
    const { topic, key } = await secret(name), subtle = root.crypto.subtle;
    const self = random(12), peers = new Map(), watchers = new Set(), wires = new Set(), ears = new Set();
    let mine = {}, n = 0, closed = false, ok = false, news = { joined: [], left: [], updated: [] };
    let telling = 0, pushing = 0, asked = 0, waiting = 0, looked = Date.now();

    const seal = async (obj) => {
      const iv = root.crypto.getRandomValues(new Uint8Array(12));
      return join(iv, new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, text.encode(JSON.stringify(obj)))));
    };
    const open = async (a) => JSON.parse(untext.decode(await subtle.decrypt({ name: 'AES-GCM', iv: a.slice(0, 12) }, key, a.slice(12))));

    const face = (id, x) => ({ peer: id, sameTab: false, presence: x.d });
    const list = () => [...peers].filter(([, x]) => x.d).map(([id, x]) => face(id, x));
    const tell = () => {
      if (telling) return;
      telling = setTimeout(() => {
        telling = 0;
        const now = Object.assign({ peers: list() }, news);
        news = { joined: [], left: [], updated: [] };
        if (!closed) for (const f of [...watchers]) f(now);
      }, 8);
    };
    const send = async (msg, only) => {
      for (const L of only ? [only] : lines) {
        if (!L.up) continue;
        const data = await seal(Object.assign({ p: self, c: L.count, n }, msg));
        if (!closed) L.send(data);
      }
    };
    const push = () => { if (!pushing) pushing = setTimeout(() => { pushing = 0; send({ d: mine }); }, 25); };
    const ask = () => { if (Date.now() - asked > 1200) { asked = Date.now(); send({ h: 1 }); } };
    const forget = (id) => {
      const x = peers.get(id);
      if (!x) return;
      peers.delete(id);
      if (x.d) { news.left.push(face(id, x)); tell(); }
    };

    const on = {
      will: (c) => seal({ p: self, c, x: 1 }),
      up(L) {
        clearTimeout(waiting); waiting = 0;
        if (!ok) { ok = true; wires.forEach((f) => f(true)); }
        send({ d: mine, h: 1 }, L);
      },
      down() {
        if (lines.some((L) => L.up) || waiting) return;
        waiting = setTimeout(() => { waiting = 0; ok = false; wires.forEach((f) => f(false)); }, 1200); // a hiccup is not worth a word
      },
      async data(L, bytes) {
        let m;
        try { m = await open(bytes); } catch (e) { return; } // not ours
        if (closed || !m || typeof m.p !== 'string' || m.p === self) return;
        let x = peers.get(m.p);
        if (m.x === 2) return forget(m.p);
        if (m.x) { // one line broke; another may still hold, or a newer one
          if (x && x.on.get(L) === m.c) { x.on.delete(L); if (!x.on.size) forget(m.p); }
          return;
        }
        if (!Number.isInteger(m.n)) return;
        if (!x) { if (peers.size > 40) return; peers.set(m.p, (x = { n: -1, d: null, on: new Map() })); }
        x.seen = Date.now();
        if (!(x.on.get(L) > m.c)) x.on.set(L, m.c);
        if (m.h) push();
        if (m.m !== undefined) return ears.forEach((f) => f(m.m));
        if (m.n > x.n) {
          if (m.d && typeof m.d === 'object') {
            news[x.d ? 'updated' : 'joined'].push({ peer: m.p, sameTab: false, presence: m.d });
            x.n = m.n; x.d = m.d;
            tell();
          } else if (!m.h) ask(); // something got lost on the way
        }
      },
    };
    const lines = [];
    for (const url of urls) lines.push(new Line(url, topic, WS, on));

    const timer = setInterval(() => {
      const now = Date.now();
      if (now - looked > BEAT * 2.4) for (const x of peers.values()) x.seen = now; // it was this phone that slept
      looked = now;
      for (const [id, x] of [...peers]) if (now - x.seen > GONE) forget(id);
      send({});
    }, BEAT);
    const wake = () => { if (!root.document || !root.document.hidden) for (const L of lines) L.wake(); };
    if (root.document) { root.document.addEventListener('visibilitychange', wake); root.addEventListener('online', wake); }

    async function leave() {
      if (closed) return;
      const last = await Promise.all(lines.map((L) => seal({ p: self, c: L.count, x: 2 })));
      closed = true;
      clearInterval(timer); clearTimeout(telling); clearTimeout(pushing); clearTimeout(waiting);
      if (root.document) { root.document.removeEventListener('visibilitychange', wake); root.removeEventListener('online', wake); }
      lines.forEach((L, i) => L.close(last[i]));
    }

    await new Promise((res, rej) => { // one relay is enough to start
      const late = setTimeout(() => { leave(); rej(new Error('No relay answers')); }, 10000);
      const first = (up) => { if (up) { clearTimeout(late); wires.delete(first); res(); } };
      wires.add(first);
      if (ok) first(true);
    });
    return {
      name,
      presence(patch) {
        const next = Object.assign({}, mine, patch);
        for (const k in next) if (next[k] === null) delete next[k];
        mine = next; n++;
        push();
        return Promise.resolve();
      },
      onPeers(f) { watchers.add(f); setTimeout(() => { if (watchers.has(f)) { const all = list(); f({ peers: all, joined: all, left: [], updated: [] }); } }, 1); return () => watchers.delete(f); },
      shout: (m) => send({ m }),
      onShout(f) { ears.add(f); return () => ears.delete(f); },
      onConnection(f) { wires.add(f); setTimeout(() => { if (wires.has(f)) f(ok); }, 1); return () => wires.delete(f); },
      leave,
      lines, // for the tests
    };
  }

  function open(urls, o) {
    const WS = (o && o.WebSocket) || root.WebSocket;
    return { relay: true, join: (name) => enter(urls, name, WS), presence: () => Promise.resolve(), onPeers: () => () => {} };
  }

  return { open };
});
