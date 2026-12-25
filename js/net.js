/* Last Feather: how a page reaches a table.
 *
 * Every way of playing ends up as one "link":
 *   link.send(msg)                       to the table
 *   link.on.state(P, mine)               the public view, and my own seats
 *   link.on.no(msg)                      the table refused something
 *   link.on.status('on' | 'wait' | 'off') is the table reachable?
 *   link.on.face(id, picture)            a picture I asked for with {t: 'want', id}
 *   link.close()
 *
 *   LFNet.local()    the table is in this page: solo, or one phone passed round
 *   LFNet.rooms      online tables hosted by one of the pages: on claude.ai through
 *                    the page's live room, anywhere else through relays (relay.js)
 *   LFNet.socket()   a table on a Last Feather server: home Wi-Fi or internet
 *   LFNet.near       phones on one Wi-Fi without internet: the page hosts (near.js)
 *   LFNet.nearby     the Android app: Bluetooth, and Wi-Fi hosting on the phone
 */
(function (root) {
  'use strict';
  const T = root.LFTable, F = root.LFFace;

  // a new name has to survive the next time this page checks in at the table
  const renamed = (who, m) => (m.t === 'me' ? Object.assign({}, who, m.name && { name: m.name }, m.bird >= 0 && { bird: m.bird }, m.face !== undefined && { face: m.face }) : who);
  const newLink = (kind) => ({ kind, on: { state() {}, no() {}, status() {}, face() {} }, send() {}, close() {}, host: false, code: '' });
  /** A picture that came in: only if it is one, and the one it says it is. */
  const picture = (link, m) => { if (F.ok(m.d) && F.id(m.d) === m.id) link.on.face(m.id, m.d); };

  // ---- who I am, on this device ----------------------------------------
  // One identity per open tab. A tab that was closed (or that the phone threw
  // away) leaves its identity to the next one, so people get their seat back.

  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem('lf.' + k)); } catch (e) { return null; } },
    set(k, v) { try { v === null ? localStorage.removeItem('lf.' + k) : localStorage.setItem('lf.' + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  };
  const id = (() => {
    let mine = null;
    try { mine = JSON.parse(sessionStorage.getItem('lf.id')); } catch (e) { /* private mode */ }
    const old = store.get('id');
    if (!mine && old && Date.now() - old.beat > 9000) mine = old;
    if (!mine) mine = { tok: random(18) };
    const beat = () => {
      mine.beat = Date.now();
      try { sessionStorage.setItem('lf.id', JSON.stringify(mine)); } catch (e) { /* fine */ }
      store.set('id', mine);
    };
    beat();
    setInterval(beat, 4000);
    return { get: () => mine, set: (more) => { Object.assign(mine, more); beat(); } };
  })();
  function random(n) {
    const a = new Uint8Array(n);
    (root.crypto && root.crypto.getRandomValues) ? root.crypto.getRandomValues(a) : a.forEach((_, i) => { a[i] = Math.random() * 256; });
    return b64(a);
  }
  function b64(a) { let s = ''; for (const x of new Uint8Array(a)) s += String.fromCharCode(x); return btoa(s); }
  function unb64(s) { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }

  // ---- the table is right here -----------------------------------------

  function local(o) {
    const link = newLink('local');
    const opts = { sync: (P, priv) => link.on.state(P, priv.get('here') || []), tell: (p, m) => link.on.no(m), agent: o.agent, pace: o.pace || 1, save: o.save, faces: o.faces };
    const table = o.saved ? T.Table.load(o.saved, opts) : new T.Table(Object.assign(opts, { rules: o.rules }));
    link.host = true;
    link.table = table;
    link.send = (m) => table.hear('here', m);
    link.close = () => table.close();
    link.seat = (who) => table.join('here', who);
    return link;
  }

  // ---- online tables hosted by one of the pages ------------------------
  //
  // A live room, or a relay, has no private messages: what one page publishes,
  // every page in the room receives. So hands travel sealed. Each page has a key pair;
  // the host and each player derive a shared key (ECDH), and everything
  // between them is encrypted with it (AES-GCM). Nobody else can read a hand
  // or move for somebody else. The host deals, so the host's page holds all
  // hands, as whoever shuffles a real deck could peek.
  //
  // It uses presence, never events: presence is the latest state of each page,
  // it reaches newcomers, and invited guests may publish it too.

  const subtle = root.crypto && root.crypto.subtle;
  const text = new TextEncoder(), untext = new TextDecoder();
  const CURVE = { name: 'ECDH', namedCurve: 'P-256' };

  async function myKeys() {
    const saved = id.get().jwk;
    if (saved) {
      try {
        const priv = await subtle.importKey('jwk', saved.priv, CURVE, false, ['deriveKey']);
        return { priv, pub: saved.pub };
      } catch (e) { /* make new ones */ }
    }
    const k = await subtle.generateKey(CURVE, true, ['deriveKey']);
    const pub = b64(await subtle.exportKey('raw', k.publicKey));
    id.set({ jwk: { priv: await subtle.exportKey('jwk', k.privateKey), pub } });
    return { priv: k.privateKey, pub };
  }
  async function sharedKey(priv, pub) {
    const theirs = await subtle.importKey('raw', unb64(pub), CURVE, false, []);
    return subtle.deriveKey({ name: 'ECDH', public: theirs }, priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function seal(key, obj) {
    const iv = root.crypto.getRandomValues(new Uint8Array(12));
    const c = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, text.encode(JSON.stringify(obj))));
    const out = new Uint8Array(12 + c.length);
    out.set(iv); out.set(c, 12);
    return b64(out);
  }
  async function unseal(key, s) {
    const a = unb64(s);
    return JSON.parse(untext.decode(await subtle.decrypt({ name: 'AES-GCM', iv: a.slice(0, 12) }, key, a.slice(12))));
  }
  // a page may publish 4 KB; a full table of eight fits only when squeezed
  async function squeeze(obj) {
    const raw = JSON.stringify(obj);
    if (!root.CompressionStream) return raw;
    const s = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return b64(await new Response(s).arrayBuffer());
  }
  async function unsqueeze(s) {
    if (s[0] === '{') return JSON.parse(s);
    const r = new Blob([unb64(s)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return JSON.parse(await new Response(r).text());
  }
  const short = (pub) => pub.slice(4, 16);

  /**
   * The pictures at an online table. They are too big to stand beside the cards in 4 KB,
   * so they go their own way: the host shows one piece after the other to the whole table,
   * and every page keeps what it was missing. They are sealed with a key that only the
   * people at the table are given, so nobody else on the page or at a relay can see them.
   *
   * On claude.ai that way is a second room; relays pass on single messages.
   */
  function album(ns, room, code) {
    const raw = random(32), queue = [], pile = F.gather(), early = [], seen = [];
    let way = null, busy = false, closed = false, key = null, off = () => {}, got = () => {};
    const open = () => way || (way = (async () => {
      if (room.shout) return { put: (p) => room.shout(p), rest: 60, hear: (f) => room.onShout(f) };
      const r = await ns.join('pictures-' + code.toLowerCase());
      return { put: (p) => r.presence({ p }), rest: 280, leave: () => r.leave(),
        hear: (f) => r.onPeers((ch) => { for (const p of ch.peers) if (!p.sameTab && p.presence && typeof p.presence.p === 'string') f(p.presence.p); }) };
    })());
    const keyFrom = (k) => subtle.importKey('raw', unb64(k), 'AES-GCM', false, ['encrypt', 'decrypt']);
    async function run() {
      if (busy) return;
      busy = true;
      try {
        const w = await open();
        if (!key) key = await keyFrom(raw);
        while (queue.length && !closed) {
          await w.put(await seal(key, queue.shift()));
          await new Promise((r) => setTimeout(r, w.rest));
        }
      } catch (e) { queue.length = 0; way = null; } // no second room to be had: then it stays with the birds
      busy = false;
    }
    async function read(p) {
      if (seen.includes(p)) return; // two relays bring everything twice
      if (!key) { early.push(p); early.splice(0, early.length - 12); return; } // the key is on its way
      seen.push(p); seen.splice(0, seen.length - 12);
      try { const m = await unseal(key, p), d = pile.add(m); if (d) got(m.id, d); } catch (e) { /* not from this table */ }
    }
    return {
      raw,
      get open() { return !!key; },
      show(id, d) { // to everybody who is missing it
        if (closed || queue.some((x) => x.id === id)) return;
        F.cut(d).forEach((x, i, all) => queue.push({ id, i, n: all.length, d: x }));
        run();
      },
      async watch(f) { got = f; const w = await open(); if (!closed) off = w.hear(read); },
      async unlock(k) { if (!key) { key = await keyFrom(k); early.splice(0).forEach(read); } },
      close() { closed = true; off(); if (way) way.then((w) => w.leave && w.leave()).catch(() => {}); },
    };
  }

  const rooms = {
    ns: null,
    state: 'none', // none, asking, ready
    /** Resolves to true where this page can hold online tables. */
    open() {
      if (!this.asked) {
        this.asked = (async () => {
          if (!subtle) return false;
          const relays = (root.LF_ENV && root.LF_ENV.relay) || [];
          this.state = 'asking';
          if (root.claude && root.claude.use) this.ns = await root.claude.use('room');
          else if (relays.length && root.LFRelay) this.ns = root.LFRelay.open(relays);
          this.state = this.ns ? 'ready' : 'none';
          return !!this.ns;
        })().catch(() => { this.state = 'none'; return false; });
      }
      return this.asked;
    },
    /** Open tables hosted by others who have the page open now. */
    watch(fn) {
      return this.ns.onPeers((ch) => {
        const list = [];
        for (const p of ch.peers) {
          const t = p.presence && p.presence.t;
          if (!p.sameTab && t && typeof t.c === 'string' && /^[A-Z]{4}$/.test(t.c)) list.push({ code: t.c, name: T.clean(t.n, 14), n: Number(t.p) || 0, playing: !!t.g });
        }
        fn(list);
      }, () => fn([]));
    },
    async channel(code) { // a room of its own for each table; the shared one if that is refused
      if (this.ns.relay) return { room: await this.ns.join('table-' + code.toLowerCase()), own: true };
      try { return { room: await this.ns.join('table-' + code.toLowerCase()), own: true }; } catch (e) { return { room: this.ns, own: false }; }
    },

    async host(o) {
      const link = newLink('room');
      const keys = await myKeys();
      const players = new Map(); // public key -> {key, last, seen}
      const peers = new Map();   // peer -> public key
      const epoch = random(6);   // new each time the table is opened here, so guests know to check in again
      let n = 0, chan = null, closed = false, listed = '', pics = null;

      const opts = { agent: o.agent, pace: o.pace || 1, save: o.save, faces: o.faces, tell, sync: (P, priv) => { link.on.state(P, priv.get('here') || []); publish(P, priv); } };
      const table = o.saved ? T.Table.load(o.saved, opts) : new T.Table(Object.assign(opts, { code: T.newCode() }));
      link.table = table; link.code = table.code; link.host = true;
      chan = await this.channel(table.code);
      pics = album(rooms.ns, chan.room, table.code);

      function tell(peer, m) {
        if (peer === 'here') return link.on.no(m);
        if (m.t === 'face') return pics && pics.show(m.id, m.d);
        const x = players.get(peer);
        if (x) x.note = Object.assign({ i: Date.now() }, m);
      }
      /** What the others get. lean: only what the game cannot do without, for a very full table. */
      async function pack(P, priv, lean) {
        const x = {}, now = Date.now();
        for (const [pub, pl] of players) {
          if (!pl.key || !pl.here) continue;
          const mine = { m: priv.get(pub) || [], a: pl.last };
          if (!lean && pl.note && now - pl.note.i < 15000) mine.n = pl.note;
          if (!lean && pl.asks && pics && table.seats.some((s) => s.peer === pub)) mine.k = pics.raw; // only with a seat
          x[short(pub)] = await seal(pl.key, mine);
        }
        if (lean) P = Object.assign({}, P, { ev: P.ev.slice(-3) });
        return { c: table.code, h: keys.pub, e: epoch, p: rooms.ns.relay ? JSON.stringify(P) : await squeeze(P), x }; // relays take more, and iPhones before iOS 16.4 cannot unpack it
      }
      async function publish(P, priv) {
        const v = ++n;
        let g = await pack(P, priv);
        if (!rooms.ns.relay && JSON.stringify(g).length > 4000) g = await pack(P, priv, true);
        if (v !== n || closed || !chan) return; // a newer state is on its way
        chan.room.presence({ g }).catch(() => {});
        const line = JSON.stringify([P.phase !== 'lobby', P.seats.length]);
        if (line !== listed) { // the list of open tables everyone sees
          listed = line;
          const h = P.seats.find((s) => s.h) || P.seats[0];
          rooms.ns.presence({ t: { c: table.code, n: h ? h.n : '', p: P.seats.length, g: P.phase !== 'lobby' ? 1 : 0 } }).catch(() => {});
        }
      }
      const again = () => table.sync();

      const queue = [];
      let working = false;
      async function work() { // one at a time, in order
        if (working) return;
        working = true;
        while (queue.length && !closed) {
          const { peer, g } = queue.shift();
          try {
            let pl = players.get(g.k);
            if (!pl) { pl = { key: await sharedKey(keys.priv, g.k), last: 0, here: true }; players.set(g.k, pl); }
            peers.set(peer, g.k);
            if (!pl.here) { // their line broke and is back: so is their seat
              pl.here = true;
              if (table.seats.some((x) => x.tok === g.k)) table.join(g.k, { tok: g.k });
            }
            if (typeof g.q !== 'string' || pl.q === g.q) continue;
            pl.q = g.q;
            const list = await unseal(pl.key, g.q);
            let news = false;
            for (const { i, m } of list) {
              if (!(i > pl.last)) continue;
              pl.last = i; news = true;
              if (m.t === 'want') pl.asks = !!m.k; // they have no key to the pictures yet
              if (m.t === 'join') table.join(g.k, { name: m.name, bird: m.bird, face: m.face, tok: g.k });
              else table.hear(g.k, m);
            }
            if (news) again(); // so they know what arrived
          } catch (e) { /* not for us, or tampered with */ }
        }
        working = false;
      }
      const off = chan.room.onPeers((ch) => {
        for (const p of ch.peers) {
          const g = p.presence && p.presence.g;
          if (p.sameTab || !g || g.c !== table.code || typeof g.k !== 'string') continue;
          queue.push({ peer: p.peer, g });
        }
        for (const p of ch.left) {
          const k = peers.get(p.peer);
          peers.delete(p.peer);
          if (k && ![...peers.values()].includes(k)) { players.get(k).here = false; table.gone(k); }
        }
        work();
      }, () => link.on.status('off'));
      const off2 = chan.room.onConnection((ok) => link.on.status(ok ? 'on' : 'wait'), () => link.on.status('off'));

      link.seat = (who) => table.join('here', Object.assign({ tok: 'host' }, who));
      link.send = (m) => table.hear('here', m);
      link.close = () => {
        closed = true; off(); off2(); table.close(); pics.close();
        if (chan.own) chan.room.leave().catch(() => {}); else rooms.ns.presence({ g: null }).catch(() => {});
        rooms.ns.presence({ t: null }).catch(() => {});
      };
      return link;
    },

    async join(code, who) {
      const link = newLink('room');
      link.code = code;
      const keys = await myKeys();
      const chan = await this.channel(code);
      let host = null, epoch = '', key = null, out = [], lastI = 0, seen = '', closed = false, noted = 0, busy = false, next = null, gone = null, sent = 0;
      let pics = null, parcels = []; // parcels: my own picture, in pieces

      const publish = async () => {
        const g = { c: code, k: keys.pub };
        sent = Date.now();
        // a piece of a picture nearly fills the 4 KB: if moves have to go with it, the moves go first
        if (out.length > 1 && text.encode(JSON.stringify(out)).length > 2850) { parcels.unshift(...out.filter((o) => o.m.t === 'face').map((o) => o.m)); out = out.filter((o) => o.m.t !== 'face'); }
        if (out.length && key) g.q = await seal(key, out);
        if (!closed) chan.room.presence({ g }).catch(() => {});
      };
      const push = (m) => { lastI = Math.max(lastI + 1, Date.now()); out.push({ i: lastI, m }); };
      const parcel = () => { if (!parcels.length || out.length) return false; push(parcels.shift()); return true; }; // one at a time, when nothing else is waiting
      link.send = (m) => {
        who = renamed(who, m);
        if (m.t === 'face') { parcels.push(m); if (parcel()) publish(); return; }
        if (m.t === 'want') {
          if (!pics) { pics = album(this.ns, chan.room, code); pics.watch((id, d) => link.on.face(id, d)).catch(() => {}); }
          m = Object.assign({}, m, { k: pics.open ? 0 : 1 });
        }
        push(m);
        publish();
      };
      const read = async (g) => {
        if (busy) { next = g; return; }
        busy = true;
        try {
          if (host !== g.h) { host = g.h; key = await sharedKey(keys.priv, g.h); }
          if (epoch !== g.e) { epoch = g.e; out = []; parcels = []; if (pics) { pics.close(); pics = null; } link.send(Object.assign({ t: 'join' }, who)); }
          const P = await unsqueeze(g.p);
          const x = g.x && g.x[short(keys.pub)];
          const me = x ? await unseal(key, x) : { m: [], a: 0 };
          if (me.k && pics) pics.unlock(me.k).catch(() => {});
          const left = out.filter((o) => o.i > me.a);
          if (left.length !== out.length) { out = left; parcel(); publish(); }
          if (me.n && me.n.i > noted) { noted = me.n.i; link.on.no(me.n); }
          if (!closed && me.a) link.on.state(P, me.m);
        } catch (e) { /* a torn update; the next one is on its way */ }
        busy = false;
        if (next) { const n = next; next = null; read(n); }
      };
      const lost = setTimeout(() => { if (!host) { link.close(); link.on.no({ why: 'No table with the code ' + code + ' is open right now.', out: 1 }); } }, 9000);
      const off = chan.room.onPeers((ch) => {
        const h = ch.peers.find((p) => p.presence && p.presence.g && p.presence.g.c === code && p.presence.g.h && (!host || p.presence.g.h === host));
        if (!h) {
          if (host && !gone) gone = setTimeout(() => link.on.status('wait'), 2500);
          return;
        }
        clearTimeout(lost);
        clearTimeout(gone); gone = null;
        link.on.status('on');
        const g = h.presence.g, stamp = g.h + g.e + g.p + JSON.stringify(g.x);
        if (stamp !== seen) { seen = stamp; read(g); }
      }, () => link.on.status('off'));
      const off2 = chan.room.onConnection((ok) => { if (!ok) link.on.status('wait'); else if (host && !gone) link.on.status('on'); }, () => link.on.status('off'));
      const nag = setInterval(() => { if (out.length && key && Date.now() - sent > 2500) publish(); }, 1000); // no answer yet: say it again
      publish();
      link.close = () => {
        if (closed) return;
        closed = true; clearTimeout(lost); clearTimeout(gone); clearInterval(nag); off(); off2(); if (pics) pics.close();
        if (chan.own) chan.room.leave().catch(() => {}); else rooms.ns.presence({ g: null }).catch(() => {});
      };
      return link;
    },
  };

  // ---- a Last Feather server -------------------------------------------

  /** hello: {t: 'host' | 'join', code, name, bird, face} */
  function socket(url, hello) {
    const link = newLink('server');
    let ws = null, closed = false, tries = 0, waiting = [];
    const dial = () => {
      ws = new WebSocket(url);
      ws.onopen = () => {
        ws.send(JSON.stringify(Object.assign({}, hello, { tok: id.get().tok })));
        link.on.status('on');
        tries = 0;
        waiting.forEach((m) => ws.send(m));
        waiting = [];
      };
      ws.onmessage = (e) => {
        let m;
        try { m = JSON.parse(e.data); } catch (x) { return; }
        if (m.t === 'in') { link.code = m.code; hello = Object.assign({}, hello, { t: 'join', code: m.code }); }
        else if (m.t === 'state') link.on.state(m.P, m.mine);
        else if (m.t === 'face') picture(link, m);
        else if (m.t === 'no') { if (m.out) link.close(); link.on.no(m); }
      };
      ws.onclose = () => {
        if (closed) return;
        link.on.status('wait');
        if (++tries > 40) return link.on.status('off');
        setTimeout(() => { if (!closed) dial(); }, Math.min(4000, 300 * tries));
      };
    };
    link.send = (m) => { hello = renamed(hello, m); const s = JSON.stringify(m); if (ws && ws.readyState === 1) ws.send(s); else waiting.push(s); };
    link.close = () => { closed = true; if (ws) { try { ws.close(); } catch (e) { /* gone already */ } } };
    dial();
    // a phone that wakes up should not wait for the next try
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !closed && ws.readyState > 1) { tries = 0; dial(); } });
    return link;
  }

  // ---- this page hosts, and the others are on a wire of some kind ------

  /** send(peer, msg) goes out; link.hear(peer, msg), link.gone(peer) and link.back(peer) come in. */
  function hosted(kind, o, send) {
    const link = newLink(kind), joined = new Map(); // peer -> who they are
    const opts = {
      agent: o.agent, pace: o.pace || 1, save: o.save, faces: o.faces, tell: (p, m) => (p === 'here' ? link.on.no(m) : send(p, m)),
      sync: (P, priv) => {
        link.on.state(P, priv.get('here') || []);
        for (const p of joined.keys()) send(p, { t: 'state', P, mine: priv.get(p) || [] });
      },
    };
    const table = o.saved ? T.Table.load(o.saved, opts) : new T.Table(Object.assign(opts, { code: T.newCode() }));
    link.table = table; link.code = table.code; link.host = true; link.info = {};
    link.hear = (p, m) => {
      if (m.t === 'join' || m.t === 'host') {
        joined.set(p, 'r:' + m.tok);
        send(p, { t: 'in', code: table.code });
        table.join(p, { name: m.name, bird: m.bird, face: m.face, tok: 'r:' + m.tok });
      } else if (joined.has(p)) table.hear(p, m);
    };
    link.gone = (p, forGood) => { table.gone(p); if (forGood) joined.delete(p); };
    link.back = (p) => { const tok = joined.get(p); if (tok && table.seats.some((x) => x.tok === tok)) table.join(p, { tok }); };
    link.seat = (who) => table.join('here', Object.assign({ tok: 'host' }, who));
    link.send = (m) => table.hear('here', m);
    link.close = () => table.close();
    return link;
  }

  // ---- phones on one Wi-Fi, without internet ---------------------------

  const near = {
    get here() { return !!root.LFNear && root.LFNear.here; },
    host(o) {
      const air = root.LFNear.host(), link = hosted('near', o, air.send);
      air.on.msg = link.hear; air.on.gone = (p) => link.gone(p); air.on.back = link.back;
      link.air = air;
      const close = link.close;
      link.close = () => { close(); air.close(); };
      return link;
    },
    /** line: what LFNear.join() gave, once it is ready. */
    join(line, who) {
      const link = newLink('near');
      let closed = false;
      const hello = () => line.send(Object.assign({ t: 'join', tok: id.get().tok }, who));
      line.on.msg = (m) => {
        if (m.t === 'in') link.code = m.code;
        else if (m.t === 'state') link.on.state(m.P, m.mine);
        else if (m.t === 'face') picture(link, m);
        else if (m.t === 'no') { if (m.out) link.close(); link.on.no(m); }
      };
      line.on.gone = (forGood) => {
        if (closed) return;
        if (forGood) { link.close(); link.on.no({ why: 'The host has closed the table, or the connection broke. Your seat is kept: scan the host\u2019s code again.', out: 1 }); } else link.on.status('wait');
      };
      line.on.back = () => { link.on.status('on'); hello(); };
      link.send = (m) => { who = renamed(who, m); line.send(m); };
      link.close = () => { if (closed) return; closed = true; line.close(); };
      hello();
      return link;
    },
  };

  // ---- the Android app -------------------------------------------------

  const nearby = {
    get here() { return !!root.LFNative; },
    fn: () => {},
    /** Host on this phone: Bluetooth for people with the app, Wi-Fi for any browser. */
    host(o) {
      const link = hosted('nearby', o, (p, m) => root.LFNative.send(p, JSON.stringify(m)));
      this.fn = (e) => {
        if (e.e === 'up') { link.info = e; if (link.on.info) link.on.info(e); }
        else if (e.e === 'msg') { let m; try { m = JSON.parse(e.d); } catch (x) { return; } if (m && typeof m === 'object') link.hear(e.p, m); }
        else if (e.e === 'close') link.gone(e.p, true);
        else if (e.e === 'err') link.on.no({ why: e.why });
      };
      root.LFNative.host();
      const close = link.close;
      link.close = () => { close(); root.LFNative.stop(); this.fn = () => {}; };
      return link;
    },
    /** Look for hosts over Bluetooth; found({name, addr, paired}) for each. */
    scan(found, fail) {
      this.fn = (e) => { if (e.e === 'device') found(e); else if (e.e === 'err') fail(e.why); };
      root.LFNative.scan();
    },
    join(addr, who) {
      const link = newLink('nearby');
      let closed = false, up = false, tries = 0;
      const dial = () => root.LFNative.connect(addr);
      this.fn = (e) => {
        if (closed) return;
        if (e.e === 'open') { up = true; tries = 0; link.on.status('on'); root.LFNative.send('host', JSON.stringify(Object.assign({ t: 'join', tok: id.get().tok }, who))); }
        else if (e.e === 'msg') {
          let m;
          try { m = JSON.parse(e.d); } catch (x) { return; }
          if (m.t === 'in') link.code = m.code;
          else if (m.t === 'state') link.on.state(m.P, m.mine);
          else if (m.t === 'face') picture(link, m);
          else if (m.t === 'no') { if (m.out) link.close(); link.on.no(m); }
        } else if (e.e === 'close') {
          if (!up || ++tries > 8) { link.close(); link.on.no({ why: up ? 'Lost the Bluetooth connection.' : 'Could not connect. Is a table open on that phone?', out: 1 }); }
          else { link.on.status('wait'); setTimeout(() => { if (!closed) dial(); }, 1500); }
        } else if (e.e === 'err') link.on.no({ why: e.why });
      };
      link.send = (m) => { who = renamed(who, m); root.LFNative.send('host', JSON.stringify(m)); };
      link.close = () => { if (closed) return; closed = true; root.LFNative.stop(); };
      dial();
      return link;
    },
  };
  root.LFNativeEvent = (e) => nearby.fn(typeof e === 'string' ? JSON.parse(e) : e);

  root.LFNet = { local, rooms, socket, near, nearby, store, id };
})(window);
