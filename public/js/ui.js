/* Last Feather: what you see and touch.
 *
 * The page is a client like any other: it draws the last state a table sent
 * (P, the public view, and mine, my own seats) and sends messages back. It
 * never decides what is legal; it asks the engine, and the table checks again.
 *
 * Every sentence goes through _(), which puts it in the language of the page (lang.js).
 */
{
  const E = LFEngine, T = LFTable, A = LFArt, N = LFNet, S = LFSound, M = LFMusic, Q = LFQR, D = LFDemo, Near = window.LFNear, F = window.LFFace, Lang = window.LFLang, ENV = window.LF_ENV || {};
  const { t: _, n: many, num, plus, parts, heard } = Lang;
  const $ = (id) => document.getElementById(id);
  const store = N.store;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  /** Build an element. Text always goes in as text; html is only for our own drawings. */
  function h(tag, o, ...kids) {
    const x = document.createElement(tag);
    for (const k in o || {}) {
      if (k === 'click') x.addEventListener('click', o.click);
      else if (k === 'change') x.addEventListener('change', o.change);
      else if (k === 'html') x.innerHTML = o.html;
      else if (k in x) x[k] = o[k];
      else x.setAttribute(k, o[k]);
    }
    for (const c of kids.flat(9)) if (c !== null && c !== undefined && c !== false && c !== '') x.append(c);
    return x;
  }

  const slid = (x) => { x.style.setProperty('--p', x.value / 100); return x; }; // colour a slider as far as it is pushed

  /** Our own words in the page: said again when the language changes. */
  const say = (x, key) => { x.dataset.t = key; x.textContent = _(key); };
  const fill = (box, ...kids) => box.replaceChildren(...kids.flat(9).filter(Boolean)); // null would show up as a word

  const CHIRPS = ['Nice one', 'Ouch!', 'Hurry up!', 'Ha!', 'Oops', 'Who, me?', 'Good game', 'Well blown'];
  const LEVELS = [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard'], ['claude', 'Claude']];
  const HOUSE = [
    ['stack', 'Stack +2 and +4', 'Put a +2 or a +4 on a +2, or a +4 on a +4. The total lands on the first who adds nothing.'],
    ['doubt', 'Doubt a Storm', 'Playing a Storm while you hold the flock in play is a bluff. Caught, you draw 4. Doubted wrongly, they draw 6.'],
    ['magpie', 'Magpies', 'Eight cards that let you slip a feather to a rival.'],
    ['until', 'Draw until it fits', 'Keep drawing instead of passing after one feather.'],
    ['jump', 'Jump in', 'Holding the exact card that was just played? Play it out of turn.'],
  ];

  // ---- me --------------------------------------------------------------

  const server = !!ENV.server; // the page comes from a Last Feather server
  const relay = !server && !window.claude && !!(ENV.relay || []).length; // no server: the pages meet through relays
  const site = !window.claude && !N.nearby.here && !ENV.single && /^https?:$/.test(location.protocol); // an ordinary web page
  // pic: a picture of my own, once I have chosen one; own: I wear it now
  const me = Object.assign({ name: '', bird: (Math.random() * T.BIRDS) | 0, pic: '', own: false }, store.get('me'));
  if (!F.ok(me.pic)) { me.pic = ''; me.own = false; }
  const whoami = () => ({ name: me.name || 'Guest', bird: me.bird, face: wear(me.own ? me.pic : '') });

  let link = null;          // the table I am at
  let way = '';             // solo, pass, online, nearby
  let P = null, mine = [];  // what it last told me, already on screen
  let cur = -1;             // the seat whose hand is shown
  let veil = false;         // a shared phone is changing hands
  let last = 0;             // the last event shown
  let queue = [], busy = false;
  let sampler = null;       // Claude, where the page may ask it

  // ---- how I like to play ----------------------------------------------

  const VERSION = '1.6';
  const PACE = { calm: 1.7, normal: 1, quick: 0.5 };
  const KINDS = ['num', 'perch', 'cross', 'gust', 'magpie', 'mixed', 'storm'];
  const ORDER = {
    flock: E.byHand,
    number: (a, b) => { const x = E.CARDS[a], y = E.CARDS[b]; return KINDS.indexOf(x.k) - KINDS.indexOf(y.k) || x.n - y.n || x.f - y.f || a - b; },
    dealt: () => 0,
  };
  const hushed = !!store.get('quiet'); // the button there was before this window
  const prefs = { music: !hushed, tune: '', loud: 70, sounds: !hushed, high: 70, silent: true, buzz: true, twice: false, hints: true, auto: false, order: 'flock', pace: 'normal' };
  for (const [k, v] of Object.entries(store.get('prefs') || {})) if (typeof v === typeof prefs[k] && !(k === 'order' && !ORDER[v]) && !(k === 'pace' && !PACE[v])) prefs[k] = v;
  const prefer = (k, v) => { prefs[k] = v; store.set('prefs', prefs); obey(); };
  let here = false; // music on this phone too, at a table where somebody else's phone plays it
  const lan = server && /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname);
  /** Everybody in one room, and I am not the host: then the host's phone has the music, or everybody would hear it several times at once. */
  const roomful = () => !!ENV.single || (!!link && !link.host && (way === 'nearby' || (lan && way === 'online')) && !amHost());
  function obey() {
    S.silent = prefs.silent; S.on = prefs.sounds; S.volume = prefs.high / 100;
    M.volume = prefs.loud / 100;
    M.play((roomful() ? here : prefs.music) ? prefs.tune || Lang.now : '');
    document.body.classList.toggle('nohints', !prefs.hints);
    if (link && link.table && way !== 'demo') link.table.o.pace = pace();
  }
  const pace = () => (ENV.pace || 1) * PACE[prefs.pace]; // of the computer birds at a table on this phone
  const canBuzz = typeof navigator.vibrate === 'function' && matchMedia('(any-pointer: coarse)').matches;
  const buzz = (x) => { if (prefs.buzz && canBuzz) navigator.vibrate(x); };

  // ---- pictures of the players -----------------------------------------
  // A seat says which picture it wears (f), by id. The table I host holds them all; at
  // somebody else's table I ask for the ones I have not seen, and send mine when asked.

  const faces = new Map(); // id -> picture
  let asked = new Map();   // id -> when I last asked for it, or sent it
  /** A picture of this phone's, ready to be worn. Gives its id. */
  function wear(d) {
    if (!d) return '';
    const id = F.id(d);
    faces.set(id, d);
    if (link && link.table) link.table.faces.set(id, d);
    return id;
  }
  const faceOf = (x) => { const k = x.f || (x.fw && faces.has(x.fw) ? x.fw : ''); return (k && (faces.get(k) || (link && link.table && link.table.faces.get(k)))) || ''; };
  /** The bird on a seat, or the picture that player wears. */
  const birdOf = (x, n, o) => A.bird(x.b, n, Object.assign({ face: faceOf(x) }, o));
  function pictures() {
    if (!link || link.table || !P) return;
    const now = Date.now(), again = (id, ms) => !(now - asked.get(id) < ms) && asked.set(id, now);
    P.seats.forEach((x, s) => {
      if (x.f && !faces.has(x.f) && again(x.f, 7000)) link.send({ t: 'want', id: x.f });
      if (x.fw && faces.has(x.fw) && mine.some((m) => m.s === s) && again(x.fw, 9000)) F.cut(faces.get(x.fw)).forEach((d, i, all) => link.send({ t: 'face', s, id: x.fw, i, n: all.length, d }));
    });
  }
  setInterval(pictures, 2500); // whatever got lost on the way is asked for again

  // ---- small things ----------------------------------------------------

  let noteT = 0;
  const noteBox = $('note'), sheet = $('sheet');
  function note(text, stay) {
    const x = noteBox, home = sheet.open ? sheet : document.body; // an open sheet covers everything that is not in it
    clearTimeout(noteT);
    if (!text) { x.classList.remove('on'); return; }
    if (x.parentNode !== home) home.append(x);
    x.textContent = text;
    void x.offsetWidth;
    x.classList.add('on');
    if (!stay) noteT = setTimeout(() => x.classList.remove('on'), Math.max(2200, text.length * 62)); // time to read it
  }
  let answer = null;
  /** Open a sheet; resolves with whatever done(x) is given, or null if dismissed. */
  function ask(build, o) {
    if (sheet.open) close(null);
    return new Promise((res) => {
      answer = res;
      sheet.dataset.kind = (o && o.kind) || '';
      sheet.replaceChildren(...[build(close)].flat(9).filter(Boolean));
      sheet.oncancel = (e) => { e.preventDefault(); if (!(o && o.firm)) close(null); };
      sheet.onclick = (e) => { if (e.target === sheet && !(o && o.firm)) close(null); };
      sheet.showModal();
      // The first button gets the focus. Safari scrolls to it, and in a long window that is the very end;
      // and a field would bring up the keyboard over everything else. Then the heading takes the focus.
      const at = document.activeElement, head = sheet.querySelector('h2');
      if (head && (sheet.scrollHeight > sheet.clientHeight + 1 || (at && at.tagName === 'INPUT' && at.id !== 'askname'))) { head.tabIndex = -1; head.focus({ preventScroll: true }); }
      sheet.scrollTop = 0;
    });
  }
  function close(x) {
    const f = answer;
    answer = null;
    if (noteBox.parentNode === sheet) document.body.append(noteBox);
    if (sheet.open) sheet.close();
    if (f) f(x);
  }
  async function copy(text, done) {
    try { await navigator.clipboard.writeText(text); return note(done); } catch (e) { /* not on a plain http page: the old way */ }
    const f = h('textarea', { value: text, readOnly: true, style: 'position:fixed;top:0;opacity:0' });
    (sheet.open ? sheet : document.body).append(f);
    f.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { /* said below */ }
    f.remove();
    note(ok ? done : _('Could not copy. Press and hold the text instead.'));
  }
  /** Send a link with whatever the phone offers for that; otherwise put it on the clipboard. */
  const app = window.LFNative && window.LFNative.share ? window.LFNative : null;
  const canSend = !window.claude && !!(app || navigator.share);
  async function send(url) {
    const text = _('Join my table in Last Feather. The code is {code}.', { code: P.code }).replace(/[\u2066-\u2069]/g, '');
    if (app) return app.share(text + ' ' + url);
    if (canSend) try { return await navigator.share({ title: _('Last Feather'), text, url }); } catch (e) { if (e && e.name === 'AbortError') return; }
    copy(url, _('Link copied'));
  }

  const PEN = '<svg class="pen" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4.500L16.500 4 20 7.500 8.500 19Z"/></svg>';
  const DOWN = '<svg class="down" viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1l5 5 5-5"/></svg>';
  const rounds = (n) => many(n, '{n} round', '{n} rounds'), points = (n) => many(n, '{n} point', '{n} points');
  const nameOf = (x) => Lang.name(x.n, x.k === 'h');

  function go(view) {
    document.body.dataset.view = view;
    if (view === 'over') note('');
    else document.querySelectorAll('.fluff').forEach((x) => x.remove());
    for (const id of ['home', 'learn', 'online', 'lobby', 'play', 'over']) $(id).hidden = id !== view;
    obey();
    layout();
  }
  const viewNow = () => document.body.dataset.view;

  const sideways = () => innerHeight <= 500 && innerWidth >= 560; // the same test as in style.css
  const tight = () => way === 'demo' && innerHeight < 700 && !sideways(); // a lesson has a lot to say, and little room on a small phone
  /** Put the sun behind the table and the hills behind the tray. */
  function layout() {
    const mid = $('mid').getBoundingClientRect(), tray = document.querySelector('.tray').getBoundingClientRect(), wires = $('wires').getBoundingClientRect();
    const v = viewNow(), W = innerWidth;
    const x = wires.left + wires.width / 2 || mid.left + mid.width / 2;
    let y, d;
    if (mid.height) { y = mid.top + mid.height / 2 + (v === 'home' ? 6 : -4); d = Math.max(150, Math.min(mid.width * 0.84, mid.height * 1.04, 460)); }
    else { y = wires.top + wires.height * 0.62; d = Math.min(W * 0.62, wires.height * 1.25, 300); }
    $('sun').style.transform = `translate(${x - W / 2}px, ${y}px) scale(${d / 100})`;
    $('hills').style.bottom = sideways() ? '-14px' : Math.max(0, innerHeight - tray.top - 8) + 'px';
    const also = $('title').querySelector('small'); // the English name, where there is room for it
    if (also && v === 'home') { also.hidden = false; also.hidden = $('title').offsetHeight + 34 > mid.height; }
    const words = $('champ').textContent.trim().length || 1; // the winner's line always fits on one line
    document.documentElement.style.setProperty('--say', Math.max(17, Math.min(48, W * 0.09, (mid.width - 26) / (words * (Lang.rtl ? 0.47 : 0.56)))).toFixed(1) + 'px');
    document.documentElement.style.setProperty('--champ', Math.max(90, Math.min(W * 0.5, (mid.height - 74) / 1.06, 240)) + 'px');
    document.documentElement.style.setProperty('--pw', Math.max(tight() ? 44 : 50, Math.min(W * 0.28, (mid.height - 58) / 1.48, 132)) + 'px');
    const list = document.querySelector('#lobby .scroll'); // a code to scan has to be on the screen as a whole
    if (list && list.clientHeight) document.documentElement.style.setProperty('--room', list.clientHeight + 'px');
  }
  function sunIn(f) { // the sun wears the flock in play
    const c = A.FLOCK[f];
    document.documentElement.style.setProperty('--sun', c ? c.c : '#ff8455');
  }

  // ---- birds on the wire -----------------------------------------------

  const LINE = (dir, blow) => `<svg class="line" viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true"><path d="M0 1Q50 19 100 1"/>${blow ? `<path class="wind${dir < 0 ? ' back' : ''}" d="M0 1Q50 19 100 1"/>` : ''}</svg>`;
  let seatEl = {};
  let wired = '';

  /** list: [{s, n: name, b: bird, count, ...}] left to right */
  function drawWires(list, o) {
    const box = $('wires'), r = list.length;
    const shape = JSON.stringify([list.map((x) => [x.s, x.b, x.n]), o.dir, o.blow, innerWidth, innerHeight]);
    const two = r > 4, per = two ? Math.ceil(r / 2) : r;
    if (shape !== wired) {
      wired = shape;
      seatEl = {};
      box.className = r > 3 ? 'crowd' : r < 3 ? 'roomy' : '';
      const room = (box.clientWidth || Math.min(innerWidth, 760)) - 24;
      const bw = Math.min(two ? 84 : r <= 1 ? 146 : r <= 2 ? 130 : 112, room / per - 8, innerHeight * (two ? (sideways() ? 0.12 : 0.1) : tight() ? 0.115 : innerHeight < 620 ? 0.14 : 0.17));
      box.style.setProperty('--bw', bw + 'px');
      box.replaceChildren(...[list.slice(0, per), list.slice(per)].filter((a, i) => !i || a.length).map((row) => {
        const w = h('div', { className: 'wire', html: LINE(o.dir, o.blow) });
        row.forEach((x, i) => {
          const at = row.length > 1 ? (i / (row.length - 1)) * 2 - 1 : 0;
          const e = h('div', { className: 'seat' }, h('div', { className: 'pic' }), h('div', { className: 'tag' + (x.n ? '' : ' none') }, h('b'), h('span', { dir: 'auto' }, x.n)));
          e.style.setProperty('--x', (at * Math.min(1, (row.length * bw) / innerWidth)).toFixed(3));
          seatEl[x.s] = e;
          w.append(e);
        });
        return w;
      }));
    }
    for (const x of list) {
      const e = seatEl[x.s], key = x.count + (x.mood || '') + (x.face ? x.f || x.fw : '');
      if (e.dataset.key !== key) { e.dataset.key = key; e.firstChild.innerHTML = A.bird(x.b, x.count, x); }
      const count = e.querySelector('.tag b');
      count.textContent = x.badge === undefined ? num(x.count) : x.badge;
      count.hidden = x.badge === '';
      count.parentNode.classList.toggle('bare', x.badge === '');
      e.classList.toggle('on', !!x.on);
      e.classList.toggle('bald', x.count === 1);
      e.classList.toggle('off', !!x.off);
      e.classList.toggle('think', !!x.think);
      const due = e.querySelector('.due');
      if (due) due.remove();
      if (x.due) e.querySelector('.tag').append(h('i', { className: 'due', style: `animation-duration:${x.due}ms` }));
      if (x.n) e.setAttribute('aria-label', x.on ? many(x.count, '{name}, {n} feather, on turn', '{name}, {n} feathers, on turn', { name: x.n }) : many(x.count, '{name}, {n} feather', '{name}, {n} feathers', { name: x.n }));
    }
  }

  const spot = (s) => (s === cur ? $('mybird') : seatEl[s]);
  function bubble(s, text, loud) {
    const at = spot(s);
    if (!at) return;
    at.querySelectorAll('.bubble').forEach((b) => b.remove());
    const b = h('div', { className: 'bubble' + (loud ? ' loud' : ''), dir: 'auto' }, text);
    at.append(b);
    const r = b.getBoundingClientRect(); // keep it on the screen
    const off = r.left < 6 ? 6 - r.left : r.right > innerWidth - 6 ? innerWidth - 6 - r.right : 0;
    if (off && s !== cur) b.style.marginLeft = off * 2 + 'px';
    setTimeout(() => b.remove(), loud ? 2300 : 1900);
  }

  // ---- motion ----------------------------------------------------------

  const fast = () => still.matches || document.hidden || queue.length > 2;
  /** Send a card flying from one place to another. */
  function fly(face, from, to, ms, turn) {
    if (fast() || !from || !to) return Promise.resolve();
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    const w = Math.min(b.width || 60, 110), hgt = w * 1.48;
    const x = h('div', { className: 'fly', html: face, style: `left:${b.left + b.width / 2 - w / 2}px;top:${b.top + b.height / 2 - hgt / 2}px;width:${w}px` });
    document.body.append(x);
    const dx = a.left + a.width / 2 - b.left - b.width / 2, dy = a.top + a.height / 2 - b.top - b.height / 2;
    const run = x.animate([
      { transform: `translate(${dx}px,${dy}px) scale(${Math.max(0.35, Math.min(1, a.width / w))}) rotate(${turn || 0}deg)` },
      { transform: `translate(${dx * 0.35}px,${dy * 0.35 - 26}px) scale(1.04) rotate(${(turn || 0) * 0.3}deg)`, offset: 0.6 },
      { transform: 'none' }], { duration: ms, easing: 'cubic-bezier(.35,.6,.35,1)' });
    return Promise.race([run.finished.catch(() => {}), wait(ms + 120)]).then(() => x.remove());
  }
  function fluff(n) { // feathers from the sky, for the winner
    if (still.matches) return;
    for (let i = 0; i < n; i++) {
      const f = A.FLOCK[i % 4];
      const x = h('div', { className: 'fluff', html: `<svg viewBox="-12 -46 24 58">${A.plume(f.c, '', '#fffaf2')}</svg>`,
        style: `left:${Math.random() * 100}vw;--dx:${Math.random() * 120 - 60}px;--r:${Math.random() * 900 - 450}deg;animation-duration:${2.6 + Math.random() * 2.4}s;animation-delay:${Math.random() * 0.9}s` });
      document.body.append(x);
      setTimeout(() => x.remove(), 6200);
    }
  }

  let topCard = -1;
  function setPile(id) {
    if (id === topCard) return;
    const box = $('pile');
    topCard = id;
    if (id < 0) { box.replaceChildren(); return; }
    const x = h('div', { html: A.card(id) }).firstChild;
    x.style.transform = box.children.length ? `rotate(${(Math.random() * 14 - 7).toFixed(1)}deg)` : 'none';
    box.append(x);
    while (box.children.length > 4) box.firstChild.remove();
  }

  /** One event, shown. Everything ends up right without it; this is how it feels. */
  async function show(e, next) {
    const g = next.g;
    switch (e.e) {
      case 'deal':
        $('pile').replaceChildren(); topCard = -1;
        go('play');
        setPile(e.c);
        sunIn(E.CARDS[e.c].f);
        if (next.rules.target || next.rules.rounds > 1) note(next.rules.rounds < 2 ? (g.round > 1 ? _('Round {n}', { n: g.round }) : _('First to {points} points', { points: next.rules.target }))
          : g.round > next.rules.rounds ? _('Level at the top: this round decides') : _('Round {n} of {all}', { n: g.round, all: next.rules.rounds }));
        S.draw(5);
        return wait(fast() ? 0 : 260);
      case 'play': {
        const card = document.querySelector(`.hc[data-c="${e.c}"]`), k = E.CARDS[e.c].k;
        const from = e.s === cur && card ? card : spot(e.s);
        if (card) card.style.visibility = 'hidden';
        if (e.j) bubble(e.s, _('Jumping in!'), true);
        S.play();
        await fly(A.card(e.c), from, $('pile'), 330, e.s === cur ? 0 : -28);
        setPile(e.c);
        sunIn(e.f);
        if (k === 'gust') S.gust(); else if (k === 'storm') S.storm(); else if (k === 'mixed') S.wild(); else if (k === 'magpie') S.magpie();
        if (e.s === cur) buzz(12);
        return wait(fast() ? 0 : 90);
      }
      case 'draw':
      case 'caught': {
        if (e.e === 'caught') { bubble(e.by, e.s === cur ? _('Caught you!') : _('Caught {name}!', { name: nameOf(next.seats[e.s]) }), true); S.caught(); if (e.s === cur) buzz([40, 40, 60]); }
        else S.draw(e.n);
        const to = e.s === cur ? $('hand') : spot(e.s), jobs = [];
        for (let i = 0; i < Math.min(e.n, 5); i++) jobs.push(wait(i * 85).then(() => fly(A.back(), $('nest'), to, 300, 12)));
        await Promise.all(jobs);
        if (e.why === 'bluff') bubble(e.s, _('You got me'), false);
        return;
      }
      case 'gift':
        bubble(e.s, _('A gift!'), false);
        S.magpie();
        return fly(A.back(), spot(e.s), e.to === cur ? $('hand') : spot(e.to), 420, 30);
      case 'skip': S.skip(); bubble(e.s, 'Zz'); return;
      case 'wind': S.wind(); note(_('The wind turns')); return;
      case 'call': S.call(); bubble(e.s, _('Last feather!'), true); return;
      case 'doubt':
        bubble(e.s, _('I doubt it'), true); S.say();
        await wait(fast() ? 0 : 650);
        if (!e.ok) bubble(e.by, _('It was honest'));
        return;
      case 'say': S.say(); bubble(e.s, typeof e.x === 'number' ? (CHIRPS[e.x] ? _(CHIRPS[e.x]) : '') : heard(String(e.x).slice(0, 48))); return;
      case 'over': return wait(fast() ? 0 : 900);
    }
  }

  // ---- receiving the table ---------------------------------------------

  function onState(p, m) {
    queue.push([p, m]);
    if (busy) urgent(p, m); // calling and catching cannot wait for the cards to land
    else pump();
  }
  async function pump() {
    busy = true;
    while (queue.length) {
      const [p, m] = queue.shift();
      const fresh = !P;
      if (fresh) last = p.ev.length ? p.ev[p.ev.length - 1].i : 0;
      if (fresh && p.phase !== 'lobby') { cur = seatToShow(p, m); if (p.g) sunIn(p.g.flock); }
      const news = p.ev.filter((e) => e.i > last);
      for (const e of news) {
        last = e.i;
        if (!link) break;
        try { await show(e, p); } catch (x) { console.error(x); }
      }
      if (!link) { queue = []; break; }
      P = p; mine = m;
      pictures();
      render(news);
    }
    busy = false;
  }
  function seatToShow(p, m) {
    if (!m.length) return -1;
    if (m.length === 1) return m[0].s;
    const t = p.g ? p.g.turn : -1;
    if (m.some((x) => x.s === t)) return t;
    return m.some((x) => x.s === cur) ? cur : -1;
  }
  const myHand = (m) => (m || mine).find((x) => x.s === cur) || { s: -1, hand: [], drawn: -1 };
  const viewOf = (p) => Object.assign({}, p.g, { rules: p.rules });
  const amHost = () => !!P && mine.some((x) => P.seats[x.s] && P.seats[x.s].h);
  const people = () => P.seats.filter((x) => x.k === 'h').length;

  function render(news) {
    if (!P) return;
    if (news && news.some((e) => e.e !== 'say')) sentAt = 0;
    header();
    $('talk').hidden = way === 'solo' || way === 'pass' || way === 'demo' || P.phase === 'lobby' || people() < 2;
    $('cshare').classList.toggle('gone', viewNow() === 'play');
    if (P.phase === 'lobby') return renderLobby();
    if (P.phase === 'over') return renderOver(news);
    renderPlay(news || []);
  }

  // ---- how long a match lasts ------------------------------------------

  const long = () => P.rules.target > 0 || P.rules.rounds > 1;
  const length = (r) => (r.target ? points(r.target) : r.rounds > 1 ? rounds(r.rounds) : _('One round'));
  const roundLine = () => { const n = P.g.round, r = P.rules; return r.rounds < 2 ? _('Round {n}, first to {points}', { n, points: r.target }) : n > r.rounds ? _('Round {n}, the decider', { n }) : _('Round {n} of {all}', { n, all: r.rounds }); };
  function header() {
    const box = $('where'), play = way !== 'demo' && P.phase !== 'lobby' && (long() || canLetIn());
    const text = way === 'demo' ? _('Lesson {n} of {all}: {title}', { n: link.lesson + 1, all: D.LESSONS.length, title: _(D.LESSONS[link.lesson].title) })
      : play && long() ? roundLine() : way === 'nearby' ? _('Nearby table') : way === 'online' ? _('Table {code}', { code: P.code || '' }) : '';
    if (box.textContent === text && !!box.firstElementChild === play) return;
    if (play) box.replaceChildren(h('button', { className: 'score', 'aria-haspopup': 'dialog', click: scores }, h('span', null, text), h('i', { html: DOWN })));
    else box.textContent = text;
  }

  // Points a round brings, by the number of players: measured with the computer birds.
  const WORTH = [0, 0, 48, 86, 120, 157, 195, 240, 287];
  /** About how many rounds it takes somebody to get there: 300 matches decided by drawing lots. */
  function about(n, target) {
    let all = 0;
    for (let i = 0; i < 300; i++) {
      const p = Array(n).fill(0);
      do all++; while ((p[(Math.random() * n) | 0] += WORTH[n] * (0.1 + Math.random() * 1.8)) < target);
    }
    return Math.max(1, Math.round(all / 300));
  }

  function matchSheet() {
    const LIM = { rounds: [2, 50, 1], points: [10, 5000, 50] }; // least, most, and one tap
    const was = store.get('match') || {}, n = Math.max(2, P.seats.length);
    let kind = P.rules.target ? 'points' : P.rules.rounds > 1 ? 'rounds' : 'one';
    const val = { rounds: P.rules.rounds > 1 ? P.rules.rounds : was.rounds || 5, points: P.rules.target || was.target || 200 };
    const box = {}, line = {};
    const paint = () => {
      for (const k in box) { box[k].classList.toggle('on', k === kind); box[k].firstChild.setAttribute('aria-pressed', String(k === kind)); }
      line.rounds.textContent = _('Most points after {n} rounds wins.', { n: val.rounds });
      line.points.textContent = _('First to reach {points} or more wins. With {n} players, about {rounds}.', { points: val.points, n, rounds: rounds(about(n, val.points)) });
    };
    const stepper = (k) => {
      const [lo, hi, by] = LIM[k];
      const f = h('input', { id: 'match-' + k, inputMode: 'numeric', maxLength: 4, autocomplete: 'off', value: num(val[k]), 'aria-label': k === 'rounds' ? _('Number of rounds') : _('Points to reach') });
      const set = (v, typing) => { val[k] = Math.max(lo, Math.min(hi, v)); if (!typing) f.value = num(val[k]); kind = k; paint(); };
      f.oninput = () => { // any digits will do, Persian and Arabic ones too
        const v = parseInt(f.value.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => d.charCodeAt(0) & 15).replace(/\D/g, ''), 10);
        if (v) set(v, true);
      };
      f.onfocus = () => { kind = k; paint(); f.select(); };
      f.onblur = () => { f.value = num(val[k]); };
      f.onkeydown = (e) => { if (e.key === 'Enter') f.blur(); };
      return h('div', { className: 'step' },
        h('button', { 'aria-label': _('Fewer'), click: () => set(Math.ceil(val[k] / by) * by - by) }, '\u2212'), f,
        h('button', { 'aria-label': _('More'), click: () => set(Math.floor(val[k] / by) * by + by) }, '+'));
    };
    const opt = (k, title, text, extra) => (box[k] = h('div', { className: 'opt' }, h('button', { click: () => { kind = k; paint(); } }, h('b', null, title), (line[k] = h('small', null, text || ''))), extra));
    return ask((done) => {
      const all = [h('h2', null, _('How long do you play?')), opt('one', _('One round'), _('First to lose every feather wins.')), opt('rounds', _('Rounds'), '', stepper('rounds')), opt('points', _('Points'), '', stepper('points')),
        h('p', { className: 'small', style: 'margin:10px 2px 0' }, _('Whoever goes out scores what the others still hold.')), h('button', { className: 'more', style: 'margin-bottom:6px', click: guide }, _('What is each card worth?')), h('button', { className: 'btn hot wide', click: () => done(1) }, _('Done'))];
      paint();
      return all;
    }).then(() => { // what is marked counts, however the sheet was closed
      if (!link || !P || P.phase !== 'lobby') return;
      const rules = { target: kind === 'points' ? val.points : 0, rounds: kind === 'rounds' ? val.rounds : 0 };
      store.set('match', { target: rules.target, rounds: rules.rounds });
      link.send({ t: 'rules', rules });
    });
  }
  /** A new table starts with the match length used last time. */
  const asBefore = () => { const m = store.get('match'); if (m) link.send({ t: 'rules', rules: { target: m.target || 0, rounds: m.rounds || 0 } }); };

  /** Everybody's points, best first. */
  function standing(extra) {
    const g = P.g, best = Math.max(1, ...g.scores), full = P.rules.target || best;
    return P.seats.map((x, s) => ({ x, s })).filter((r) => r.s < g.n).sort((a, b) => g.scores[b.s] - g.scores[a.s] || (a.s === g.winner ? -1 : b.s === g.winner ? 1 : 0))
      .map(({ x, s }) => h('div', { className: 'row' }, h('div', { className: 'pic', html: birdOf(x, P.phase === 'over' ? Math.min(g.counts[s], 9) : 7, { dressed: P.phase === 'over' && s === g.winner }) }),
        h('div', null, h('b', null, nameOf(x)), extra(x, s), long() ? h('i', { className: 'meter', style: `--p:${Math.min(1, g.scores[s] / full).toFixed(3)}` }) : null),
        long() || s === g.winner ? h('div', { className: 'pts' }, num(g.scores[s]), long() ? null : h('small', null, _('points'))) : null));
  }
  const canLetIn = () => !!link && link.kind === 'near' && amHost();
  function scores() {
    const r = P.rules, online = way === 'online', url = online && inviteLink();
    ask((done) => [h('h2', null, long() ? roundLine() : _('Around the table')),
      h('div', { className: 'list' }, standing((x) => h('small', null, x.off ? _('Away') : !long() ? _('Here') : x.w ? many(x.w, '{n} round won', '{n} rounds won') : _('No round won yet')))),
      h('p', { className: 'small', style: 'margin:12px 0' }, !long() ? _('If a phone lost the connection, let it in again. It keeps its seat and its cards.') : r.rounds > 1 ? _('Most points after {n} rounds wins.', { n: r.rounds }) : _('First to reach {points} points or more wins.', { points: r.target }),
        online ? [' ', parts('Table code: {code}.', { code: h('b', null, P.code) })] : null),
      h('div', { className: 'btns' }, h('button', { className: 'btn hot', click: () => done(1) }, _('Back to the game')), url ? h('button', { className: 'btn', click: () => send(url) }, canSend ? _('Send link') : _('Copy link')) : null,
        canLetIn() ? h('button', { className: 'btn', click: () => { done(1); letIn(); } }, _('Let a phone in')) : null)]);
  }

  // ---- names, birds and pictures ---------------------------------------

  const plain = (n) => /^(Guest|Player)( \d+)?$/.test(n); // nobody has named this one yet
  const mineFirst = (s) => way !== 'pass' || (mine[0] && s === mine[0].s); // on a shared phone, the first seat is its owner's
  const myFace = () => A.bird(me.bird, 7, { face: me.own ? me.pic : '' });
  /**
   * Name one of my birds: at the table, and on this phone for next time. s < 0: no table yet.
   * to: {name, bird}, and {pic, own} if the picture may have changed.
   */
  function dress(s, to) {
    const name = T.clean(to.name, 14), all = to.pic !== undefined;
    if (s < 0 || mineFirst(s)) {
      Object.assign(me, { name, bird: to.bird }, all && { pic: to.pic, own: to.own });
      store.set('me', me);
      $('name').value = name;
      $('mybirdpick').innerHTML = myFace();
    }
    if (link && s >= 0) link.send(Object.assign({ t: 'me', s, name: name || (way === 'pass' ? 'Player ' + (s + 1) : 'Guest'), bird: to.bird }, all && { face: wear(to.own ? to.pic : '') }));
  }

  const CAMERA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.500 8h4l2-3h7l2 3h4v11.500h-19Z"/><circle cx="12" cy="13" r="3.600"/></svg>';
  /** now: what was chosen so far, when this comes back from cutting out a picture. */
  function birdSheet(s, now) {
    const x = s < 0 ? null : P.seats[s], my = !x || mineFirst(s), taken = x ? P.seats.filter((y) => y !== x).map((y) => y.b) : [];
    const c = Object.assign(my ? { name: x ? (plain(x.n) ? '' : x.n) : me.name, bird: x ? x.b : me.bird, pic: me.pic, own: me.own } : { name: plain(x.n) ? '' : x.n, bird: x.b, pic: faceOf(x), own: !!faceOf(x) }, now);
    let file = null; // a picture is being chosen: this sheet makes room for another one
    return ask((done) => {
      const f = h('input', { id: 'birdname', maxLength: 14, autocomplete: 'off', spellcheck: false, dir: 'auto', enterkeyhint: 'done', placeholder: _('Name this bird'), value: c.name, oninput: () => { c.name = f.value; } });
      f.onkeydown = (e) => { if (e.key === 'Enter') done(c); };
      const kind = h('p', { className: 'kind', 'aria-live': 'polite' }), grid = h('div', { className: 'birds' }), own = h('div');
      const choose = h('input', { type: 'file', accept: 'image/*', id: 'picfile', hidden: true, onchange: () => { if (choose.files[0]) { file = choose.files[0]; done(c); } } });
      const paint = () => {
        kind.textContent = c.own ? _('Or choose a bird') : _(A.BIRDS[c.bird]);
        fill(own, h('button', { className: 'mine', 'aria-pressed': String(c.own), click: () => { S.wake(); if (!c.pic) return choose.click(); c.own = true; S.say(); paint(); } },
          h('span', { html: c.pic ? A.bird(c.bird, 7, { face: c.pic }) : CAMERA }), h('span', null, c.pic ? _('Your own picture') : _('Use your own picture'))),
        c.pic ? [h('p', { className: 'small', style: 'margin:8px 2px' }, _('Only the people at your table see your picture.')),
          h('div', { className: 'btns' }, h('button', { className: 'btn', click: () => choose.click() }, _('Another picture')), h('button', { className: 'btn', click: () => { c.pic = ''; c.own = false; paint(); } }, _('Remove it')))] : null);
        fill(grid, A.BIRDS.map((n, b) => h('button', { 'aria-label': taken.includes(b) ? _('{bird}, taken', { bird: _(n) }) : _(n), 'aria-pressed': String(!c.own && b === c.bird), disabled: taken.includes(b), html: A.bird(b, 7), click: () => { c.bird = b; c.own = false; S.say(); paint(); } })));
      };
      paint();
      return [h('h2', null, my ? _('Your bird') : _('{name}\u2019s bird', { name: nameOf(x) })), h('label', { className: 'field' }, _('Name'), f), own, kind, grid, choose,
        h('button', { className: 'btn hot wide', style: 'margin-top:14px', click: () => done(c) }, _('Save'))];
    }).then(async (r) => {
      if (!r) return;
      if (!file) return dress(s, r);
      const pic = await cutOut(file);
      if (s >= 0 && (!link || !P || !P.seats[s])) return;
      return birdSheet(s, pic ? Object.assign(r, { pic, own: true }) : r);
    });
  }

  /** From a file to a small round-able picture, or '' if that was called off. */
  async function cutOut(file) {
    note(_('One moment'), true);
    const url = URL.createObjectURL(file);
    let src = null;
    try {
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
      const w = img.naturalWidth || 512, high = img.naturalHeight || 512, k = Math.min(1, 720 / Math.min(w, high), 4000 / Math.max(w, high)); // a photo has far more pixels than this needs
      src = canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(high * k)));
      src.g.drawImage(img, 0, 0, src.width, src.height);
    } catch (e) { src = null; }
    URL.revokeObjectURL(url);
    note(src ? '' : _('That file did not open as a picture'));
    return src ? fitSheet(src) : '';
  }
  function canvas(w, high) {
    const x = h('canvas', { width: w, height: high });
    x.g = x.getContext('2d');
    x.g.imageSmoothingQuality = 'high';
    return x;
  }
  /** Move and zoom until it fits the round frame. */
  function fitSheet(src) {
    const V = 600, least = Math.min(src.width, src.height);
    let k = 1, x = 0, y = 0, turn = 0; // zoom, and where the middle is, in widths of the frame
    const free = () => { const [w, high] = turn % 2 ? [src.height, src.width] : [src.width, src.height]; return [(w / least * k - 1) / 2, (high / least * k - 1) / 2]; };
    const draw = (g, side) => {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = '#fffaf2'; g.fillRect(0, 0, side, side); // behind a picture with see-through parts
      g.translate(side * (0.5 + x), side * (0.5 + y)); g.rotate(turn * Math.PI / 2); g.scale(side / least * k, side / least * k);
      g.drawImage(src, -src.width / 2, -src.height / 2);
      g.setTransform(1, 0, 0, 1, 0, 0);
    };
    const shoot = () => {
      let c = canvas(F.SIDE * 4, F.SIDE * 4), d = '';
      draw(c.g, F.SIDE * 4);
      for (const side of [F.SIDE * 2, F.SIDE]) { const n = canvas(side, side); n.g.drawImage(c, 0, 0, side, side); c = n; } // half by half, so nothing gets jagged
      for (let q = 0.86; q > 0.2; q -= 0.06) { d = c.toDataURL('image/jpeg', q).split(',')[1] || ''; if (d.length <= F.AIM) break; }
      return F.ok(d) ? d : '';
    };
    y = free()[1] * 0.4; // faces tend to be above the middle
    return ask((done) => {
      const c = canvas(V, V), g = c.g, on = new Map();
      const zoom = h('input', { type: 'range', min: 0, max: 100, step: 'any', value: 0, 'aria-label': _('Zoom') });
      const paint = () => {
        const [mx, my] = free();
        x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y)); // the picture always fills the frame
        draw(g, V);
        g.fillStyle = '#150c28b0'; g.beginPath(); g.rect(0, 0, V, V); g.moveTo(V - 5, V / 2); g.arc(V / 2, V / 2, V / 2 - 5, 0, 2 * Math.PI); g.fill('evenodd');
        g.strokeStyle = '#ffd04a'; g.lineWidth = 7; g.beginPath(); g.arc(V / 2, V / 2, V / 2 - 5, 0, 2 * Math.PI); g.stroke();
      };
      const closer = (r) => { const was = k; k = Math.max(1, Math.min(6, k * r)); x *= k / was; y *= k / was; zoom.value = 100 * Math.log(k) / Math.log(6); slid(zoom); paint(); };
      zoom.oninput = () => closer(6 ** (zoom.value / 100) / k);
      Object.assign(c, { className: 'fit', id: 'fit', tabIndex: 0 });
      c.setAttribute('aria-label', _('Drag to move it. Pinch, or use the slider, to zoom.'));
      const apart = () => { const [a, b] = [...on.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
      c.onpointerdown = (e) => { try { c.setPointerCapture(e.pointerId); } catch (z) { /* it can do without */ } on.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
      c.onpointermove = (e) => {
        const p = on.get(e.pointerId);
        if (!p) return;
        const wide = c.clientWidth || 280, before = on.size === 2 ? apart() : 0;
        x += (e.clientX - p.x) / wide / on.size; y += (e.clientY - p.y) / wide / on.size;
        p.x = e.clientX; p.y = e.clientY;
        if (before) closer(apart() / before); else paint();
      };
      c.onpointerup = c.onpointercancel = (e) => on.delete(e.pointerId);
      c.onwheel = (e) => { e.preventDefault(); closer(Math.exp(-e.deltaY * 0.0015)); };
      c.onkeydown = (e) => {
        const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (d) { x += d[0] * 0.04; y += d[1] * 0.04; paint(); } else if (e.key === '+') closer(1.1); else if (e.key === '-') closer(1 / 1.1); else return;
        e.preventDefault();
      };
      paint();
      return [h('h2', null, _('Fit your picture')), h('p', { className: 'small' }, _('Drag to move it. Pinch, or use the slider, to zoom.')), c,
        h('div', { className: 'zoom' }, zoom, h('button', { className: 'round', 'aria-label': _('Turn it'), html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12a7 7 0 1 1-2.200-5.100M19 3.500V8h-4.500"/></svg>', click: () => { turn = (turn + 1) % 4; [x, y] = [-y, x]; paint(); } })),
        h('button', { className: 'btn hot wide', click: () => done(shoot() || 'no') }, _('Use this picture')),
        h('button', { className: 'btn line wide low', click: () => done('') }, _('Cancel'))];
    }).then((d) => { if (d === 'no') { note(_('That file did not open as a picture')); return ''; } return d || ''; });
  }

  // ---- the lobby -------------------------------------------------------

  const inviteLink = () => {
    if (way === 'nearby') return link && link.info && link.info.wifi ? link.info.wifi + '#' + P.code : ''; // this phone's own address
    if (ENV.page) return ENV.page + '#' + P.code;
    if (relay && site) return location.origin + location.pathname + '#' + P.code;
    if (ENV.urls && ENV.urls.length) {
      const here = location.origin; // a laptop at localhost must hand out its address on the network
      return (/^https?:\/\/(localhost|127\.|\[::1)/.test(here) ? ENV.urls[0] : here) + '/#' + P.code;
    }
    return '';
  };

  let lobbyLater = false, lobbyKey = '';
  function renderLobby() {
    cur = -1; veil = false; topCard = -1;
    sunIn(-1);
    const seats = P.seats, host = amHost();
    drawWires(seats.map((x, s) => ({ s, n: nameOf(x), b: x.b, f: x.f, fw: x.fw, face: faceOf(x), count: 7, badge: '', off: x.off })).slice(0, 8), { dir: 1, blow: false });
    // my own names are already in their fields; do not rebuild for those
    const key = JSON.stringify([Lang.now, seats.map((x) => faceOf(x).length), seats.map((x, s) => (mine.some((m) => m.s === s) ? [x.b, x.h, x.f] : x)), P.rules, P.timer, P.code, !!sampler, mine.map((m) => m.s), way, link && link.info, tab, lobbyLater]);
    const field = document.activeElement;
    if (key === lobbyKey && viewNow() === 'lobby') {
      seats.forEach((x, s) => { const f = $('seat' + s); if (f && f !== field) f.value = plain(x.n) ? '' : x.n; });
      return;
    }
    lobbyKey = key;
    // never pull a field away from somebody typing in it
    if (viewNow() === 'lobby' && field && field.tagName === 'INPUT' && $('lobby').contains(field) && field.type !== 'checkbox') { lobbyLater = true; return; }
    lobbyLater = false;
    const box = $('lobby'), old = box.querySelector('.scroll'), y = old ? old.scrollTop : 0, open = box.querySelector('details') && box.querySelector('details').open;

    const levelPick = (x, s) => h('select', { 'aria-label': _('How {name} plays', { name: nameOf(x) }), change: (e) => setLevel(s, e.target.value) },
      LEVELS.filter(([k]) => k !== 'claude' || sampler).map(([k, t]) => h('option', { value: k, selected: k === (x.k === 'c' ? 'claude' : x.l) }, _(t))));
    const rows = seats.map((x, s) => {
      const isMe = mine.some((m) => m.s === s), first = mine[0] && mine[0].s === s;
      const hosts = x.h && (way === 'online' || way === 'nearby');
      const what = x.k === 'c' ? _('Played by Claude') : x.k !== 'h' ? _('Computer') : hosts ? (x.off ? _('Player, host, away') : _('Player, host')) : x.off ? _('Player, away') : _('Player');
      const name = isMe
        ? h('label', { className: 'name' }, h('input', { id: 'seat' + s, value: plain(x.n) ? '' : x.n, placeholder: way === 'pass' ? _('Name player {n}', { n: s + 1 }) : _('Name your bird'), maxLength: 14, autocomplete: 'off', spellcheck: false, dir: 'auto', enterkeyhint: 'done',
          'aria-label': way === 'pass' ? _('Name player {n}', { n: s + 1 }) : _('Your bird\u2019s name'), change: (e) => dress(s, { name: e.target.value, bird: P.seats[s].b }), onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } }), h('i', { html: PEN }))
        : h('div', null, h('b', null, nameOf(x)), h('small', null, what));
      const pic = isMe ? h('button', { className: 'pic', 'aria-label': _('Choose a bird or your own picture'), html: birdOf(x, 5), click: () => birdSheet(s) }) : h('div', { className: 'pic', html: birdOf(x, 5) });
      return h('div', { className: 'row' }, pic, name,
        h('div', { className: 'ctl' }, isMe && way !== 'pass' ? h('small', { className: 'you' }, x.h && way !== 'solo' ? _('You, host') : _('You')) : null, host && x.k !== 'h' ? levelPick(x, s) : null,
          host && !first ? h('button', { className: 'x', 'aria-label': _('Remove {name}', { name: nameOf(x) }), click: () => link.send({ t: 'drop', at: s }) }, '\u00d7') : null));
    });

    const setRules = (r) => { link.send(Object.assign({ t: 'rules' }, r)); };
    const pick = (list, now, fn) => h('div', { className: 'pickone' }, list.map(([v, t]) => h('button', { 'aria-pressed': String(v === now), disabled: !host, click: () => fn(v) }, t)));
    const rules = h('details', { open: !!open }, h('summary', null, _('House rules'), h('i', { html: DOWN })),
      h('div', { className: 'rule' }, h('div', null, h('b', null, _('Feathers to start with'))), pick([5, 7, 9].map((n) => [n, num(n)]), P.rules.deal, (v) => setRules({ rules: { deal: v } }))),
      way === 'online' || way === 'nearby' ? h('div', { className: 'rule' }, h('div', null, h('b', null, _('Time for a move'))), pick([[0, _('No limit')], ...[20, 40].map((n) => [n, _('{n} s', { n })])], P.timer, (v) => setRules({ timer: v }))) : null,
      HOUSE.map(([k, t, d]) => h('label', { className: 'rule' }, h('div', null, h('b', null, _(t)), h('small', null, _(d))),
        h('input', { type: 'checkbox', id: 'rule-' + k, checked: P.rules[k], disabled: !host, change: (e) => setRules({ rules: { [k]: e.target.checked } }) }))));

    const full = seats.length >= T.MAX;
    const add = host ? h('div', { className: 'btns', style: 'margin-top:12px' },
      way === 'pass' ? h('button', { className: 'btn', disabled: full, click: addPerson }, _('Add a person')) : null,
      h('button', { className: 'btn', disabled: full, click: () => link.send({ t: 'bot', level: lastLevel() }) }, _('Add a computer bird')),
      sampler ? h('button', { className: 'btn', disabled: full, click: addClaude }, _('Add Claude')) : null) : null;

    const boss = seats.find((x) => x.h), hostName = boss ? nameOf(boss) : _('the host');
    box.replaceChildren(
      h('div', { className: 'scroll' }, way === 'online' || way === 'nearby' ? invite() : null,
        h('h3', { style: way === 'solo' || way === 'pass' ? 'margin-top:4px' : '' }, way === 'pass' ? _('Who is playing?') : _('At the table')), rows, add, rules),
      h('div', { className: 'foot two' },
        h('button', { className: 'match', id: 'match', disabled: !host, 'aria-haspopup': 'dialog', click: () => { S.wake(); matchSheet(); } }, h('small', null, _('Play for')), h('b', null, length(P.rules)), host ? h('i', { html: DOWN }) : null),
        host ? h('button', { className: 'btn hot wide', id: 'start', disabled: seats.length < 2, click: () => { S.wake(); remember(); link.send({ t: 'start' }); } }, seats.length < 2 ? _('Waiting for players') : _('Deal the feathers'))
          : h('p', { className: 'small', style: 'text-align:center' }, _('Waiting for {name} to deal', { name: hostName }))));
    if (viewNow() !== 'lobby') go('lobby'); else layout();
    box.querySelector('.scroll').scrollTop = y;
  }
  $('lobby').addEventListener('focusout', () => setTimeout(() => { if (lobbyLater && P && P.phase === 'lobby') renderLobby(); }, 60));

  function invite() {
    if (link.kind === 'near') return !amHost() ? null : [h('button', { className: 'btn wide' + (P.seats.length < 2 ? ' hot' : ''), click: letIn }, _('Let a phone in')),
      h('p', { className: 'small', style: 'margin-top:8px' }, _('First everybody joins the same Wi-Fi or hotspot. It needs no internet. Then they open Last Feather and choose Play nearby.'))];
    if (way === 'nearby') return amHost() ? inviteFromApp() : null;
    const url = inviteLink();
    const all = [h('div', { className: 'code' }, h('div', null, h('span', null, _('Table code')), h('strong', null, P.code)),
      url ? h('button', { className: 'btn', click: () => send(url) }, canSend ? _('Send link') : _('Copy link')) : h('button', { className: 'btn', click: () => copy(P.code, _('Code copied')) }, _('Copy code')))];
    if (window.claude && way === 'online') {
      all.push(h('p', { className: 'small', style: 'margin-top:10px' }, amHost()
        ? _('Friends need an invitation to this page first, once. Then send them the link or the code.') : _('More people can join with this code.')));
      if (amHost()) all.push(h('div', { className: 'btns', style: 'margin-top:8px' }, h('claude-share', { hidden: true }, h('button', { className: 'btn' }, _('Share this page'))), h('button', { className: 'btn', click: modes }, _('How to invite'))));
    } else if (url && amHost()) all.push(h('div', { className: 'qr', html: Q.svg(url) }), h('p', { className: 'small', style: 'text-align:center' }, parts('Point a phone camera at it, or open {url}', { url: h('span', { className: 'addr' }, url) })));
    return all;
  }
  let tab = 1; // of the two codes, the one on show: a camera should not see both
  /** The Android app: a Wi-Fi of its own if need be, and the page for everybody who joins it. */
  function inviteFromApp() {
    const info = link.info || {}, url = inviteLink(), can = !!(window.LFNative && window.LFNative.wifi), esc = (x) => x.replace(/([\\;,:"])/g, '\\$1');
    const code = (title, qr, ...text) => [title ? h('h3', { style: 'margin-top:4px' }, title) : null, h('div', { className: 'qr', html: Q.svg(qr) }), h('p', { className: 'small', style: 'text-align:center' }, ...text)];
    const game = (title) => code(title, url, parts('Or open {url}', { url: h('span', { className: 'addr' }, url) }));
    return [
      info.ssid ? [h('div', { className: 'pickone two' }, [[1, _('1. Join the Wi-Fi')], [2, _('2. Open the game')]].map(([k, t]) => h('button', { 'aria-pressed': String(k === tab), click: () => { tab = k; renderLobby(); } }, t))),
        tab === 1 ? code('', `WIFI:T:WPA;S:${esc(info.ssid)};P:${esc(info.pass || '')};;`, parts('First everybody points their camera here. Name {name}, password {password}. If a phone warns that there is no internet, stay connected.', { name: h('b', { className: 'addr' }, info.ssid), password: h('span', { className: 'addr' }, info.pass) }))
          : url ? game('') : h('p', { className: 'small', style: 'margin-top:12px' }, _('One moment, the code is on its way.'))]
        : url ? game(_('On the same Wi-Fi, point a camera here')) : h('p', null, _('This phone is not on a Wi-Fi.')),
      can && !info.ssid ? [h('button', { className: 'btn wide' + (url ? '' : ' hot'), style: 'margin-top:10px', click: () => { S.wake(); tab = 1; note(_('Making a Wi-Fi'), true); window.LFNative.wifi(); } }, _('Make a Wi-Fi for the others')),
        h('p', { className: 'small', style: 'margin-top:6px' }, _('For a plane, a train, or anywhere without Wi-Fi. It needs no mobile network, and iPhones can join it too.'))] : null,
      info.name ? h('p', { className: 'small', style: 'margin-top:10px' }, parts('Android phones with this app can use Bluetooth instead. This phone is called {name}.', { name: h('b', { dir: 'auto' }, info.name) })) : null];
  }

  const lastLevel = () => { const b = P.seats.filter((x) => x.k === 'b'); return b.length ? b[b.length - 1].l : 'normal'; };
  function addPerson() {
    const n = P.seats.filter((x) => x.k === 'h').length + 1;
    link.seat({ name: 'Player ' + n, bird: (me.bird + n) % T.BIRDS, tok: 'p' + Date.now() });
  }
  /** The first question to Claude asks for permission, so ask it on the tap that chose Claude. */
  async function allowed() {
    if (sampler.ok) return true;
    note(_('Asking Claude'), true);
    try { await sampler.fn('Reply with only the word: ready', { modelTier: 'quick' }); sampler.ok = true; note(''); return true; } catch (e) {
      note(_('Claude cannot join right now'));
      if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(e && e.code)) { sampler = null; }
      return false;
    }
  }
  async function addClaude() { if (await allowed()) link.send({ t: 'bot', level: 'claude' }); else renderLobby(); }
  async function setLevel(s, level) {
    if (level === 'claude' && !(await allowed())) return renderLobby();
    link.send({ t: 'level', at: s, level });
  }
  function remember() { // the same people, rivals and rules next time
    if (way === 'pass') store.set('people', mine.map((m) => P.seats[m.s]).filter((x) => !plain(x.n)).map((x) => ({ name: x.n, bird: x.b, pic: faceOf(x) })));
    if (way !== 'solo') return;
    store.set('solo', { bots: P.seats.filter((x) => x.k !== 'h').map((x) => (x.k === 'c' ? 'claude' : x.l)), rules: P.rules });
  }

  // ---- playing ---------------------------------------------------------

  const flockTag = (f) => { const x = h('span', { html: A.mark(f) }); x.append(_(E.FLOCKS[f])); return x; };

  function renderPlay(news) {
    const g = P.g, V = viewOf(P), was = cur;
    if (viewNow() !== 'play') { go('play'); setPile(g.top); }
    const next = seatToShow(P, mine);
    if (mine.length > 1 && next !== was && next >= 0) { cur = next; handOver(next); } else if (mine.length <= 1) cur = next;

    // everyone else, in the order the turn reaches them with the wind behind it
    const list = [], n = g.n, base = cur < 0 ? -1 : cur;
    for (let i = 1; i <= n; i++) {
      const s = (base + i + n) % n;
      if (s === cur) continue;
      const x = P.seats[s];
      list.push({ s, n: nameOf(x), b: x.b, f: x.f, fw: x.fw, face: faceOf(x), count: g.counts[s], on: g.turn === s, off: x.off, think: P.ask === s, due: g.turn === s && P.due > 0 ? P.due : 0 });
    }
    drawWires(list, { dir: g.dir, blow: true });

    // the piles
    setPile(g.top);
    sunIn(g.flock);
    const nest = $('nest');
    if (!nest.children.length) nest.innerHTML = A.back() + A.back() + A.back() + '<i></i>';
    nest.querySelector('i').textContent = num(g.nest);
    const fl = $('flock'), c = A.FLOCK[g.flock];
    fl.style.cssText = `--c:${c.c};--ink2:${c.ink}`;
    fl.replaceChildren(...flockTag(g.flock).childNodes);
    $('sum').textContent = V.hit ? plus(V.hit.n) : '';

    drawMe(V);
    controls(P, mine);
    drawHand(news);
    noChoice(V);
    if (way === 'demo') coach();
    layout();
    if (sheet.open && sheet.dataset.kind === 'pick' && g.turn !== cur) close(null);
    if (news.length && g.turn === cur && !veil && news.some((e) => e.e !== 'say' && e.e !== 'call')) { S.turn(); if (way !== 'solo' && way !== 'demo') buzz(30); }
  }

  let lazy = 0;
  /** If I like it that way, the game draws for me when there is nothing else I could do. */
  function noChoice(V) {
    clearTimeout(lazy);
    if (!prefs.auto || way === 'demo' || veil || V.turn !== cur || cur < 0 || (V.phase !== 'play' && V.phase !== 'hit')) return;
    const my = myHand(), o = E.options(V, cur, my.hand, my.drawn), at = V.turns + V.phase + my.hand.length;
    if (o.cards.length || o.doubt) return;
    lazy = setTimeout(() => { // time to see it, and to catch somebody
      const now = P && P.phase === 'play' && !veil ? viewOf(P) : null;
      if (now && now.turn === cur && now.turns + now.phase + myHand().hand.length === at) act({ a: 'draw' });
    }, (o.catch >= 0 ? 3200 : 1300) * Math.min(1, ENV.pace || 1));
  }

  function drawMe(V) {
    const box = $('mybird');
    if (cur < 0) { box.replaceChildren(); box.dataset.key = ''; box.className = ''; return; }
    const x = P.seats[cur], k = V.counts[cur], key = JSON.stringify([cur, k, x.b, x.n, Lang.now, x.f, faceOf(x).length]);
    if (box.dataset.key !== key) {
      const b = box.querySelector('.bubble');
      box.dataset.key = key;
      box.innerHTML = birdOf(x, Math.min(k, 9)) + `<div class="tag"><b>${num(k)}</b></div>`;
      if (way !== 'demo') box.append(h('p', { className: 'nick' }, h('span', { dir: 'auto' }, nameOf(x)), h('i', { html: PEN })));
      if (b) box.append(b);
    }
    box.classList.toggle('on', V.turn === cur);
    box.classList.toggle('named', way !== 'demo');
  }

  function urgent(p, m) { if (p.phase === 'play' && P && P.phase === 'play' && cur >= 0 && !veil) controls(p, m, true); }

  /** What is coming at me, and everything I can do about it. */
  function blowing(hit, from, o) {
    const [a, b] = [['gust', 2], ['storm', 4]].filter(([k]) => o.cards.some((id) => E.CARDS[id].k === k)).map((x) => plus(x[1]));
    const what = { hit: plus(hit.n), name: from, n: hit.n, card: b ? _('{a} or {b}', { a, b }) : a };
    return a ? (o.doubt ? _('{hit} from {name}. Put your {card} on it, doubt it, or take {n}', what) : _('{hit} from {name}. Put your {card} on it, or take {n}', what))
      : o.doubt ? _('{hit} from {name}. Doubt it, or take {n}', what) : _('{hit} from {name}. Take {n}', what);
  }

  let actKey = '';
  function controls(p, m, only) {
    if (way === 'demo' && busy && only) return; // a lesson speaks when the cards have landed
    const V = viewOf(p), my = myHand(m), msg = $('msg'), acts = $('acts');
    const o = cur >= 0 && !veil ? E.options(V, cur, my.hand, my.drawn) : { cards: [], catch: -1 };
    const mineNow = V.turn === cur && cur >= 0, name = (s) => nameOf(p.seats[s]);
    const list = [];
    if (o.catch >= 0) list.push(['catch' + o.catch, _('Catch {name}!', { name: name(o.catch) }), 'call', () => act({ a: 'catch', who: o.catch })]);
    const left = my.hand.length;
    // with three cards only a Magpie can leave one, so its own window asks (pickGift)
    if (o.call && left < 3) list.push(['call', _('Last feather!'), 'call', () => { if (left > 1) S.say(); act({ a: 'call' }); }]);
    if (mineNow && V.phase === 'hit') {
      list.push(['take', _('Take {n}', { n: V.hit.n }), 'hot', () => act({ a: 'draw' })]);
      if (o.doubt) list.push(['doubt', _('Doubt it'), '', () => act({ a: 'doubt' })]);
    }
    if (mineNow && V.phase === 'drawn') list.push(['keep', _('Keep it'), '', () => act({ a: 'keep' })]);
    if (mineNow && V.phase === 'play' && !o.cards.length) list.push(['draw', _('Draw a feather'), 'hot', () => act({ a: 'draw' })]);
    const step = way === 'demo' ? link.step : null;
    if (step && !step.want) list.length = 0;
    if (step && !step.want && !step.end && step.bot === undefined) list.push(['next', _('Next'), 'hot', () => link.send({ t: 'next' })]);
    if (step && step.end) list.push(...endOfLesson());
    if (p.ask >= 0 && amHost()) list.push(['hurry', _('Play for {name}', { name: name(p.ask) }), 'line', () => link.send({ t: 'hurry' })]);
    const key = list.map((x) => x[0]).join() + V.turns + (V.hit ? V.hit.n : '');
    if (key !== actKey) {
      actKey = key;
      acts.replaceChildren(...list.map(([k, t, cls, fn]) => h('button', { className: 'btn ' + cls + ' ' + (k === 'call' ? 'last' : k.replace(/\d/g, '')), click: () => { S.wake(); fn(); } }, t)));
    }
    if (step) return coach();
    if (only) return;

    $('nest').classList.toggle('go', mineNow && V.phase === 'play' && !o.cards.length);
    const top = E.CARDS[V.top], out = [];
    const x = p.seats[V.turn];
    if (veil) out.push(_('Pass the phone to {name}', { name: nameOf(x) }));
    else if (o.call && left === 1) out.push(_('You forgot to call! Tap Last feather! before someone catches you'));
    else if (o.call && left === 2 && V.phase === 'play') out.push(_('Two cards left. Tap Last feather! before you play'));
    else if (mineNow && left === 2 && V.called[cur] && o.cards.length) out.push(_('Ready. Play a card, and everyone hears you call'));
    else if (mineNow) {
      if (V.phase === 'hit') out.push(blowing(V.hit, name(V.hit.from), o));
      else if (V.phase === 'drawn') out.push(_('It fits. Play it, or keep it?'));
      else if (o.cards.length) out.push(...(top.f === E.ANY ? parts('Your turn: {flock}', { flock: flockTag(V.flock) }) : parts('Your turn: {flock} or a {card}', { flock: flockTag(V.flock), card: top.k === 'num' ? top.n : _(E.NAMES[top.k]) })));
      else out.push(_('Nothing fits this time'));
    } else if (cur < 0 && !mine.length) out.push(_('You are watching. {name} is on turn', { name: nameOf(x) }));
    else if (cur >= 0 && P.seats[cur].wait) out.push(_('You join in the next round'));
    else if (x.off) out.push(_('Waiting for {name} to come back', { name: nameOf(x) }));
    else if (p.ask === V.turn) out.push(_('{name} is thinking', { name: nameOf(x) }));
    else out.push(_('{name} is on turn', { name: nameOf(x) }));
    msg.replaceChildren(...out);
    const due = document.querySelector('.said .due');
    if (due) due.remove();
    if (mineNow && P.due > 0) document.querySelector('.said').append(h('i', { className: 'due', style: `position:static;display:block;animation-duration:${P.due}ms` }));
  }

  // ---- lessons ---------------------------------------------------------

  let said = null, spoken = '';
  /** Say what the lesson says now, and make the right thing glow. */
  function coach() {
    const st = way === 'demo' && link ? link.step : null;
    document.querySelectorAll('.glow').forEach((x) => x.classList.remove('glow'));
    if (!st) return;
    const msg = $('msg');
    if (st.say && said !== st) { spoken = st.say; msg.textContent = _(spoken); } // a move without words keeps the last ones
    said = st;
    $('nest').classList.remove('go');
    for (const x of st.glow || st.look || []) {
      if (/^[.#]/.test(x)) document.querySelectorAll(x[0] === '.' ? '#acts ' + x : x).forEach((e) => e.classList.add('glow'));
      else { const id = myHand().hand.find((c) => D.same(c, x)); if (held.has(id)) held.get(id).classList.add('glow'); }
    }
    layout(); // the words may have made the tray taller
  }
  function nudge(text) {
    sentAt = 0;
    S.no();
    note(text);
    const m = $('msg');
    m.classList.remove('no'); void m.offsetWidth; m.classList.add('no');
  }
  const passed = () => store.get('lessons') || [];
  function endOfLesson() {
    const n = link.lesson, more = n + 1 < D.LESSONS.length;
    if (!passed().includes(n)) store.set('lessons', passed().concat(n));
    return [more ? ['on', _('Next lesson'), 'hot', () => lesson(n + 1)] : ['on', _('Play a real game'), 'hot', () => { quit(); solo(); }], ['all', _('All lessons'), '', learn]];
  }
  function lesson(n) {
    S.wake();
    const l = D.start(n, whoami());
    l.pace = ENV.pace || 1;
    sit(l, 'demo');
    said = null; actKey = '';
    $('msg').textContent = ''; $('acts').replaceChildren();
    l.on.coach = () => { if (link === l && !busy && P && P.phase === 'play') controls(P, mine); };
    l.on.nudge = (t) => { if (link === l) nudge(heard(t)); };
    whoami(); // my picture lies at this table too
    l.begin();
  }
  function quit() { if (link) link.close(); link = null; P = null; note(''); obey(); }
  function learn() {
    quit();
    way = ''; cur = -1; wired = ''; said = null;
    document.body.classList.remove('demo');
    $('where').textContent = _('Learn to play');
    $('talk').hidden = true;
    sunIn(-1);
    drawWires([[2, 6], [0, 7], [5, 1]].map(([b, k], i) => ({ s: i, n: '', b, count: k, badge: '' })), { dir: 1, blow: true });
    const done = passed(), first = D.LESSONS.findIndex((_, i) => !done.includes(i));
    const tick = (on) => h('span', { className: 'tick' + (on ? ' on' : ''), html: '<svg viewBox="0 0 24 24"><path d="M5 13l5 5 9-11"/></svg>' });
    const row = (pic, title, about, fn, end) => h('button', { className: 'lesson', click: fn }, h('span', { html: pic === 'bald' ? A.bird(5, 1) : A.card(D.card(pic)) }), h('span', null, h('b', null, title), h('small', null, _(about))), end || h('span'));
    $('learn').replaceChildren(
      h('div', { className: 'scroll' },
        D.LESSONS.map((x, i) => row(x.pic, num(i + 1) + '. ' + _(x.title), x.about, () => lesson(i), tick(done.includes(i)))),
        h('h3', null, _('To look up')),
        row('mixed', _('All cards at a glance'), 'What each one does, and stacking +2 and +4', howto),
        row('C9', _('Points and penalties'), 'What cards are worth, and what a forgotten call costs', guide),
        row('Kp', _('Ways to play, and inviting friends'), 'Solo, one phone, or everyone on their own', modes)),
      h('div', { className: 'foot' }, h('button', { className: 'btn hot wide', click: () => (first < 0 ? solo() : lesson(first)) }, first < 0 ? _('Play a real game') : first ? _('Go on with lesson {n}', { n: first + 1 }) : _('Start the demo'))));
    go('learn');
  }

  let sentAt = 0; // one move at a time: a second tap waits until the table has answered the first
  function act(m) {
    if (!link) return;
    if (m.a !== 'call' && m.a !== 'catch') {
      if (Date.now() - sentAt < 1200) return;
      sentAt = Date.now();
    }
    link.send({ t: 'act', s: cur, m });
  }

  // ---- my hand ---------------------------------------------------------

  /** Rows and sizes so that every card shows its number and is easy to hit. */
  function plan(n, W, H) {
    for (let w = tight() ? Math.max(50, Math.min(W * 0.17, 66)) : Math.max(58, Math.min(W * 0.195, 88)); ; w *= 0.92) {
      for (let rows = 1; rows <= 4; rows++) {
        const per = Math.ceil(n / rows), step = per > 1 ? Math.min(w + 7, (W - w) / (per - 1)) : 0;
        const drop = w * 1.48 * 0.6, tall = w * 1.48 + (rows - 1) * drop + (rows === 1 && n > 2 ? 12 + ((n - 1) / 2) ** 2 * 0.7 : 10);
        const ok = per === 1 || step >= Math.max(30, w * 0.55);
        if (ok && (tall <= H || w < 50)) return { w, rows, per, step, drop, tall };
        if (w < 42) return { w, rows: 4, per: Math.ceil(n / 4), step: (W - w) / (Math.ceil(n / 4) - 1), drop, tall: w * 1.48 + 3 * drop + 10 };
      }
    }
  }
  let held = new Map();
  let lifted = -1; // with two taps to a card: the one that was tapped once
  function drawHand(news) {
    const box = $('hand'), my = myHand();
    const hand = veil || cur < 0 ? [] : my.hand.slice().sort(ORDER[prefs.order]);
    const V = viewOf(P), o = cur >= 0 ? E.options(V, cur, my.hand, my.drawn) : { cards: [] };
    const W = box.clientWidth, L = plan(Math.max(1, hand.length), W, innerHeight * (sideways() ? 0.6 : 0.335));
    box.style.height = L.tall + 'px';
    box.style.setProperty('--w', L.w + 'px');
    const nest = $('nest').getBoundingClientRect(), base = box.getBoundingClientRect();
    const keep = new Map();
    const came = held.size > 0 && news && news.length;
    if (!o.cards.includes(lifted)) lifted = -1;
    hand.forEach((id, i) => {
      let x = held.get(id);
      const row = Math.floor(i / L.per), inRow = Math.min(L.per, hand.length - row * L.per), k = i - row * L.per;
      const left = (W - (L.w + (inRow - 1) * L.step)) / 2, mid = k - (inRow - 1) / 2;
      const arc = L.rows === 1 && inRow > 2;
      const to = `translate(${(left + k * L.step).toFixed(1)}px,${(10 + row * L.drop + (arc ? mid * mid * 0.7 : 0)).toFixed(1)}px)${arc ? ` rotate(${(mid * 1.2).toFixed(2)}deg)` : ''}`;
      const isNew = !x;
      if (isNew) {
        x = h('button', { className: 'hc', 'data-c': id, html: A.card(id), click: () => tap(id) });
        x.setAttribute('aria-label', A.name(id));
        box.append(x);
      }
      x.style.transform = to;
      x.style.zIndex = i + 1;
      x.style.visibility = '';
      const ok = o.cards.includes(id);
      x.className = 'hc' + (ok ? ' ok' : V.turn === cur && !veil ? ' dim' : '') + (id === lifted ? ' up' : '') + (my.drawn === id || (isNew && came) ? ' new' : '');
      if (isNew && !fast()) x.animate([{ transform: `translate(${nest.left - base.left}px,${nest.top - base.top}px) scale(1.1)`, opacity: 0.2 }, { transform: to, opacity: 1 }], { duration: 300, delay: came ? 0 : i * 28, easing: 'cubic-bezier(.3,.8,.4,1)', fill: 'backwards' });
      keep.set(id, x);
    });
    for (const [id, x] of held) if (!keep.has(id)) x.remove();
    held = keep;
    hand.forEach((id) => box.append(keep.get(id)) === undefined); // reading order follows the eye
  }

  async function tap(id) {
    S.wake();
    if (!P || P.phase !== 'play' || veil) return;
    const V = viewOf(P), my = myHand(), o = E.options(V, cur, my.hand, my.drawn), el = held.get(id), c = E.CARDS[id];
    if (!o.cards.includes(id)) {
      S.no();
      el.classList.remove('no'); void el.offsetWidth; el.classList.add('no');
      const top = E.CARDS[V.top], flock = _(E.FLOCKS[V.flock]);
      if (V.turn !== cur) note(_('Not your turn yet'));
      else if (V.phase === 'hit') note(!P.rules.stack ? _('Take the feathers') : V.hit.k === 'gust' ? _('Only a +2 or a +4 goes on a +2') : _('Only a +4 goes on a +4'));
      else if (V.phase === 'drawn') note(_('Play the feather you drew, or keep it'));
      else note(top.f === E.ANY ? _('It has to match {flock}', { flock }) : top.k === 'num' ? _('It has to match {flock} or the number', { flock }) : _('It has to match {flock} or the action', { flock }));
      return;
    }
    if (prefs.twice && lifted !== id) {
      held.forEach((x, k) => x.classList.toggle('up', k === id));
      lifted = id;
      S.say();
      if (!store.get('twice')) { store.set('twice', 1); note(_('Tap it again to play it')); }
      return;
    }
    lifted = -1; el.classList.remove('up');
    const m = { a: 'play', c: id };
    if (c.f === E.ANY) {
      m.f = await pickFlock(id, my.hand);
      if (m.f === null) return;
    }
    if (c.k === 'magpie' && my.hand.length >= 3) {
      const g = await pickGift(id, my.hand);
      if (!g) return;
      Object.assign(m, g);
    }
    if (!link) return;
    el.classList.add('sent');
    setTimeout(() => el.classList.remove('sent'), 1500);
    act(m);
  }

  function pickFlock(id, hand) {
    return ask((done) => [h('h2', null, _('Which flock now?')), h('div', { className: 'flocks' }, [0, 1, 2, 3].map((f) => {
      const k = hand.filter((x) => x !== id && E.CARDS[x].f === f).length, c = A.FLOCK[f];
      return h('button', { style: `--c:${c.c};--ink:${c.ink}`, click: () => done(f) }, h('span', { html: A.mark(f) }), _(E.FLOCKS[f]), h('small', null, k ? _('You hold {n}', { n: k }) : _('You hold none')));
    }))], { kind: 'pick' });
  }
  function pickGift(id, hand) {
    let g = -1, to = -1, call = false;
    const others = P.seats.map((x, s) => ({ x, s })).filter(({ s }) => s !== cur && s < P.g.n);
    if (others.length === 1) to = others[0].s;
    return ask((done) => {
      const give = h('button', { className: 'btn hot wide', disabled: true, style: 'margin-top:14px', click: () => done({ to, g, call }) }, _('Give it away'));
      const check = () => { give.disabled = g < 0 || to < 0; if (g >= 0 && to >= 0) give.textContent = _('Give it to {name}', { name: nameOf(P.seats[to]) }); };
      const press = (x) => { for (const y of x.parentNode.children) y.setAttribute('aria-pressed', String(y === x)); check(); };
      const last = hand.length !== 3 ? null : h('div', { className: 'lastone' }, h('p', null, _('This leaves you one card.')), // so the call belongs here
        h('button', { className: 'btn call last', 'aria-pressed': 'false', click: (e) => { call = true; e.currentTarget.setAttribute('aria-pressed', 'true'); S.say(); } }, _('Last feather!')));
      return [h('h2', null, _('Slip a feather away')), h('div', { className: 'few' }, hand.filter((x) => x !== id).sort(ORDER[prefs.order]).map((x) => h('button', { html: A.card(x), 'aria-pressed': 'false', 'aria-label': A.name(x), click: (e) => { g = x; press(e.currentTarget); } }))),
        others.length > 1 ? [h('h3', null, _('To whom?')), h('div', { className: 'takers' }, others.map(({ x, s }) => h('button', { 'aria-pressed': 'false', click: (e) => { to = s; press(e.currentTarget); } }, h('span', { html: birdOf(x, P.g.counts[s]) }), h('span', { dir: 'auto' }, nameOf(x)))))] : null, last, give].flat();
    }, { kind: 'pick' });
  }

  // tap your own bird to name it, or to be another one
  const mybird = () => { if (P && P.phase === 'play' && way !== 'demo' && cur >= 0 && !veil) { S.wake(); birdSheet(cur); } };
  $('mybird').addEventListener('click', mybird);
  $('mybird').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); mybird(); } });

  /** One phone for everybody: nobody sees a hand that is not theirs. */
  async function handOver(s) {
    veil = true;
    held.forEach((x) => x.remove()); held.clear();
    const x = P.seats[s];
    await ask((done) => h('div', { className: 'curtain' }, h('div', { html: birdOf(x, P.g.counts[s]) }), h('h2', null, _('Pass the phone to {name}', { name: nameOf(x) })),
      h('button', { className: 'btn hot wide', click: () => { S.wake(); done(1); } }, _('I am {name}', { name: nameOf(x) }))), { firm: true });
    veil = false;
    if (P && P.phase === 'play') { $('mybird').dataset.key = ''; renderPlay([]); }
  }

  $('nest').addEventListener('click', () => {
    S.wake();
    if (!P || P.phase !== 'play' || veil) return;
    const V = viewOf(P), my = myHand(), o = E.options(V, cur, my.hand, my.drawn);
    if (o.draw && V.phase === 'play') act({ a: 'draw' });
    else if (o.draw) note(_('Tap Take {n} to draw them', { n: V.hit.n }));
    else note(V.turn === cur ? _('You already drew') : _('Not your turn yet'));
  });

  // ---- the end of a round ----------------------------------------------

  function renderOver(news) {
    const g = P.g, more = long() && !g.done; // the match goes on
    const w = g.done && g.champ >= 0 ? g.champ : g.winner, x = P.seats[w];
    const iWon = mine.some((m) => m.s === w), alone = mine.length === 1;
    close(null);
    sunIn(g.flock);
    $('champ').replaceChildren(h('div', { html: birdOf(x, 11, { mood: 'glad', dressed: true }) }), h('h2', null, iWon && alone ? (g.done ? _('You win!') : _('Your round!')) : g.done ? _('{name} wins!', { name: nameOf(x) }) : _('{name} takes the round', { name: nameOf(x) })));
    held.forEach((y) => y.remove()); held.clear();
    if (way === 'demo') {
      $('over').replaceChildren(h('p', { style: 'font-size:17px;font-weight:600;padding:8px 2px 16px' }, _(link.step.say)),
        h('div', null, endOfLesson().map(([, t, cls, fn]) => h('button', { className: 'btn wide ' + (cls || 'line'), style: 'margin-top:8px', click: fn }, t))));
      if (viewNow() !== 'over') { go('over'); S.win(); fluff(34); }
      return;
    }
    const left = (s) => { // the cards that are left, and what they come to
      const x = h('div', { className: 'left', html: g.hands[s].slice().sort(E.byHand).map((c) => A.card(c)).join('') });
      x.append(h('b', null, '= ' + num(g.hands[s].reduce((n, c) => n + E.CARDS[c].p, 0))));
      return x;
    };
    fill($('over'),
      long() && (g.done || g.round >= (P.rules.rounds || Infinity)) ? h('p', { className: 'sum' }, g.done ? _('{points} after {rounds}', { points: points(g.scores[w]), rounds: rounds(g.round) }) : _('Level at the top, so one more round decides')) : null,
      h('div', { className: 'list' }, standing((y, s) => (s !== g.winner ? left(s) : h('small', null, !long() ? _('First to lose every feather') : _('Out of feathers: {points}', { points: plus(g.won) })))), h('button', { className: 'more', click: guide }, _('What is each card worth?'))),
      h('button', { className: 'btn hot wide', id: 'again', click: () => { S.wake(); link.send({ t: 'next' }); } }, g.done ? _('Play again') : _('Next round')),
      amHost() ? h('button', { className: 'btn line wide low', click: async () => { if (!more || await stop()) link.send({ t: 'lobby' }); } }, more ? _('Stop the match') : way === 'solo' ? _('Change rivals or rules') : _('Change the table')) : null);
    cur = alone ? mine[0].s : -1;
    if (viewNow() !== 'over') {
      go('over');
      if (news && news.some((e) => e.e === 'over')) { if (iWon || !alone) { S.win(); fluff(g.done ? 60 : 34); } else S.lose(); }
    }
  }
  const stop = () => ask((done) => [h('h2', null, _('Stop the match?')), h('p', { className: 'small', style: 'margin-bottom:14px' }, _('The points so far are cleared.')),
    h('div', { className: 'btns' }, h('button', { className: 'btn hot', click: () => done(1) }, _('Stop')), h('button', { className: 'btn', click: () => done(null) }, _('Keep playing')))]);

  // ---- starting and leaving --------------------------------------------

  function sit(l, w) {
    if (link) link.close();
    document.body.classList.toggle('demo', w === 'demo');
    link = l; way = w; P = null; mine = []; cur = -1; last = 0; queue = []; veil = false; held.forEach((x) => x.remove()); held.clear(); wired = '';
    l.on.state = (p, m) => { if (link === l) onState(p, m); };
    l.on.no = (m) => {
      if (link !== l && !m.out) return;
      if (m.soft) { sentAt = 0; return S.no(); } // the table had already moved on
      if (m.out && link === l) { link = null; P = null; noBack(); home(); }
      note(heard(m.why));
    };
    l.on.face = (id, d) => { // somebody's picture has come
      faces.set(id, d);
      if (link === l && P && !busy) render([]);
    };
    asked = new Map();
    l.on.status = (s) => { if (link === l) note(s === 'on' ? '' : l.host ? _('No connection. The others are waiting for you') : s === 'wait' ? _('Waiting for the table to come back') : _('The table is out of reach'), s !== 'on'); };
    l.on.info = (i) => { if (link === l && i.ssid) note(''); if (link === l && P && P.phase === 'lobby') renderLobby(); };
    if (w !== 'solo') awake();
    here = false; obey();
  }
  let stored = ''; // the pictures of that table, kept apart: they change seldom
  const noBack = () => { store.set('back', null); if (store.get('pictures')) store.set('pictures', null); stored = ''; };
  const saver = (w) => (t) => { // a match between two rounds is worth coming back to as well
    if (w === 'online' || w === 'nearby' || (t.S && !t.S.done)) {
      store.set('back', { way: w, host: 1, code: t.code, match: t.rules.target > 0 || t.rules.rounds > 1, json: t.dump(), t: Date.now() });
      const ids = [...t.faces.keys()].join();
      if (ids !== stored) { stored = ids; store.set('pictures', ids ? [...t.faces] : null); }
    } else noBack();
  };
  const savedFaces = () => (store.get('pictures') || []).filter((x) => Array.isArray(x) && F.ok(x[1]) && F.id(x[1]) === x[0]);
  const agent = async ({ text, signal }) => {
    if (!sampler) throw { gone: true };
    const talk = { da: 'Danish', fa: 'Persian' }[Lang.now];
    try { return await sampler.fn.json(talk ? text + '\nWrite "say" in ' + talk + ', in the script it is normally written in.' : text, { modelTier: 'default', effort: 'low', cache: false, signal }); } catch (e) {
      throw { gone: !['cancelled', 'upstream_error', 'invalid_json', 'empty_completion', 'refused'].includes(e && e.code) };
    }
  };

  function solo() {
    store.set('played', 1);
    const last = store.get('solo') || {};
    sit(N.local({ agent, pace: pace(), rules: last.rules, save: saver('solo') }), 'solo');
    link.seat(Object.assign(whoami(), { tok: 'me' }));
    const bots = Array.isArray(last.bots) && last.bots.length ? last.bots.slice(0, 7) : ['normal', 'normal', 'normal'];
    for (const b of bots) link.send({ t: 'bot', level: b === 'claude' ? 'hard' : b });
    asBefore();
  }
  function pass() {
    sit(N.local({ agent, pace: pace(), save: saver('pass') }), 'pass');
    link.seat(Object.assign(whoami(), { tok: 'me', name: me.name || 'Player 1' }));
    const people = (store.get('people') || []).filter((x) => x && x.name !== me.name).slice(0, 7); // the same family as last time
    if (!people.length) people.push({ name: 'Player 2', bird: (me.bird + 1) % T.BIRDS });
    people.forEach((x, i) => link.seat({ name: x.name, bird: x.bird, face: wear(F.ok(x.pic) ? x.pic : ''), tok: 'p' + (i + 2) }));
    asBefore();
  }

  async function resume() {
    const b = store.get('back'), pics = savedFaces();
    if (!b) return;
    if (!b.host) return join(b.code, b.way);
    try {
      if (b.way === 'online') {
        if (!(await N.rooms.open())) throw 0;
        sit(await N.rooms.host({ agent, pace: pace(), saved: b.json, faces: pics, save: saver('online') }), 'online');
        link.seat({}); // the seat that was mine
      } else if (b.way === 'nearby') {
        sit((N.nearby.here ? N.nearby : N.near).host({ agent, pace: pace(), saved: b.json, faces: pics, save: saver('nearby') }), 'nearby');
        link.seat({});
      } else {
        sit(N.local({ agent, pace: pace(), saved: b.json, faces: pics, save: saver(b.way) }), b.way);
        for (const x of link.table.seats) if (x.kind === 'human') { x.peer = 'here'; x.on = true; }
        link.table.change([]);
      }
    } catch (e) { noBack(); note(_('That table is gone')); home(); }
  }

  async function leave() {
    if (!link) return home();
    if (way === 'demo') return learn();
    const playing = P && P.phase !== 'lobby' && !P.g.done, others = P && people() > 1 && way !== 'pass';
    if (playing || (others && amHost())) {
      const here = way === 'solo' || way === 'pass';
      const yes = await ask((done) => [h('h2', null, _('Leave the table?')),
        h('p', { className: 'small', style: 'margin-bottom:14px' }, here ? (long() ? _('The match stays here, so you can come back to it.') : _('The round stays here, so you can come back to it.')) : amHost() && link.table ? _('You are the host, so the table closes for everyone.') : _('A computer bird plays the rest of your round.')),
        h('div', { className: 'btns' }, h('button', { className: 'btn hot', click: () => done(1) }, _('Leave')), h('button', { className: 'btn', click: () => done(null) }, _('Keep playing')))]);
      if (!yes || !link) return;
    }
    const l = link;
    if (!l.table) { l.send({ t: 'leave' }); setTimeout(() => l.close(), 700); } else l.close();
    if (!(playing && (way === 'solo' || way === 'pass'))) noBack();
    link = null; P = null; note('');
    home();
  }

  function home() {
    way = ''; cur = -1; wired = '';
    document.body.classList.remove('demo');
    document.body.classList.toggle('learned', !!store.get('played') || passed().length > 0);
    $('where').textContent = '';
    $('talk').hidden = true;
    sunIn(-1);
    const b = store.get('back');
    const fresh = b && Date.now() - b.t < 6 * 3600e3;
    $('go-resume').hidden = !fresh;
    if (fresh) $('go-resume').firstChild.textContent = b.way === 'nearby' ? _('Back to your nearby table') : b.way === 'online' ? _('Back to table {code}', { code: b.code }) : b.match ? _('Back to your match') : _('Back to your last round');
    drawWires([[10, 6], [0, 4], [6, 1], [11, 7]].map(([bird, k], i) => ({ s: i, n: '', b: bird, count: k, badge: '' })), { dir: 1, blow: true });
    $('mybirdpick').innerHTML = myFace();
    go('home');
  }

  // ---- playing with people elsewhere -----------------------------------

  let tables = [], unwatch = null;
  let again = () => {}; // draws the menu on show once more
  const wsUrl = () => (ENV.ws || (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');

  function needName() { // people should know who is who
    if (me.name) return Promise.resolve(true);
    return ask((done) => {
      const f = h('input', { id: 'askname', maxLength: 14, autocomplete: 'off', placeholder: _('Your name') });
      const ok = () => { const v = T.clean(f.value, 14); if (!v) return f.focus(); me.name = v; store.set('me', me); $('name').value = v; done(true); };
      f.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
      return [h('h2', null, _('What should the others call you?')), f, h('button', { className: 'btn hot wide', style: 'margin-top:12px', click: ok }, _('Continue'))];
    });
  }
  /** Without internet there is no point in waiting for it. */
  const noWeb = () => (N.near.here ? _('No internet. Play nearby works without it') : _('No connection. Check the internet, then try again.'));
  const offline = () => { if (relay && navigator.onLine === false) { note(noWeb()); return true; } return false; };
  async function open() {
    S.wake();
    if (offline() || !(await needName())) return;
    if (server) { sit(N.socket(wsUrl(), Object.assign({ t: 'host' }, whoami())), 'online'); keepCode(); asBefore(); return; }
    note(_('Opening a table'), true);
    try {
      sit(await N.rooms.host({ agent, pace: pace(), save: saver('online') }), 'online');
      link.seat(whoami());
      asBefore();
      note('');
    } catch (e) { note(relay ? noWeb() : _('Could not open a table. Try again in a moment.')); }
  }
  async function join(code, how) {
    S.wake();
    code = String(code || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (!ENV.single && code.length !== 4) return note(_('A table code has four letters.'));
    if (offline() || !(await needName())) return;
    note(_('Joining'), true);
    try {
      if (server) sit(N.socket(wsUrl(), Object.assign({ t: 'join', code }, whoami())), 'online');
      else {
        if (!(await N.rooms.open())) throw 0;
        sit(await N.rooms.join(code, whoami()), 'online');
      }
      store.set('back', { way: 'online', code, t: Date.now() });
    } catch (e) { note(relay ? noWeb() : _('Could not reach that table')); }
  }
  function keepCode() { // a table on a server outlives this page: remember where it was
    const l = link;
    const t = setInterval(() => { if (link !== l) return clearInterval(t); if (l.code) { store.set('back', { way: 'online', code: l.code, t: Date.now() }); clearInterval(t); } }, 400);
  }

  async function online(code) {
    again = () => online(code);
    go('online');
    wired = '';
    drawWires([[4, 5], [1, 7], [7, 3]].map(([b, k], i) => ({ s: i, n: '', b, count: k, badge: '' })), { dir: 1, blow: true });
    $('where').textContent = _('Play online');
    const box = $('online');
    const paint = (state) => {
      const f = h('input', { id: 'code', maxLength: 4, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: 'ABCD', value: ($('code') && $('code').value) || code || '' });
      f.onkeydown = (e) => { if (e.key === 'Enter') join(f.value); };
      const joinRow = h('div', { className: 'joinrow' }, h('label', { htmlFor: 'code' }, _('Table code'), f), h('button', { className: code ? 'btn hot' : 'btn', style: 'min-height:44px', click: () => join(f.value) }, _('Join')));
      const list = tables.filter((t) => !t.playing);
      let body;
      if (state === 'none') body = relay ? [h('h2', null, _('Online tables need a secure page')), h('p', { className: 'small' }, _('Open the game from an address that starts with https to play with people elsewhere. Solo play and passing the phone work here.'))]
        : [h('h2', null, _('Online tables need Claude')), h('p', { className: 'small' }, _('Open this page on claude.ai or in the Claude app, signed in, to play with people elsewhere. Solo play and passing the phone work here.'))];
      else if (state === 'asking') body = [h('h2', null, _('Looking for tables'))];
      else body = [
        code ? [h('h2', null, _('Join table {code}', { code })), joinRow] : [
          h('button', { className: 'btn hot wide', click: open }, _('Open a table')),
          h('h3', null, _('Or join one')), joinRow],
        list.length ? [h('h3', null, _('Open right now')), list.map((t) => h('div', { className: 'row' }, h('div', { className: 'pic', html: A.bird((t.code.charCodeAt(0) + t.code.charCodeAt(1)) % T.BIRDS, 6) }), h('div', null, h('b', null, _('{name}\u2019s table', { name: Lang.name(t.name || 'Guest', true) })), h('small', null, many(t.n, '{n} player, code {code}', '{n} players, code {code}', { code: t.code }))), h('button', { className: 'btn', click: () => join(t.code) }, _('Join'))))] : null,
        h('p', { className: 'small', style: 'margin-top:16px' }, relay ? _('Anyone with the link or the code can join, on an iPhone, an Android phone or a computer. Nobody needs an account.') : server ? _('Everybody who can open this address can play: on the same Wi-Fi, or anywhere if the server is on the internet.')
          : _('Everyone at the table needs a Claude account and an invitation to this page.')),
        h('button', { className: 'btn', style: 'margin-top:10px', click: modes }, _('How to invite friends'))];
      box.replaceChildren(h('div', { className: 'scroll' }, body.flat()));
      layout();
    };
    if (server) return paint('ready');
    paint(N.rooms.state === 'ready' ? 'ready' : 'asking');
    const slow = setTimeout(() => { if (viewNow() === 'online' && N.rooms.state !== 'ready') paint('none'); }, 12000);
    const ok = await N.rooms.open();
    clearTimeout(slow);
    if (viewNow() !== 'online') return;
    paint(ok ? 'ready' : 'none');
    if (ok && !unwatch) unwatch = N.rooms.watch((list) => { const same = JSON.stringify(list) === JSON.stringify(tables); tables = list; if (!same && viewNow() === 'online' && document.activeElement !== $('code')) paint('ready'); });
  }

  // ---- the web version: phones on one Wi-Fi, without internet ----------

  const pageUrl = () => location.origin + location.pathname;
  const noCamera = () => ask((done) => [h('h2', null, _('The camera is needed')), h('p', null, _('The phones find each other by reading a code from the other screen. Allow the camera for this page, then try again.')), h('button', { className: 'btn hot wide', style: 'margin-top:14px', click: () => done(1) }, _('Got it'))]);
  const eyes = async () => { S.wake(); note(_('Opening the camera'), true); try { return await Near.camera(); } catch (e) { noCamera(); return null; } finally { note(''); } };
  const rest = (stream) => stream.getTracks().forEach((t) => t.stop());

  /** The camera in a sheet. take(text) returns something as soon as it is the right code. */
  function scanSheet(title, text, stream, take, other) {
    let stop = () => {};
    return ask((done) => {
      const v = h('video', { className: 'finder', muted: true, autoplay: true, playsInline: true, playsinline: '' });
      v.srcObject = stream;
      const p = v.play(); if (p) p.catch(() => {});
      stop = Near.look(v, (t) => { const x = take(t); if (x) { S.play(); done(x); } return !!x; });
      return [h('h2', null, title), h('p', { className: 'small', style: 'margin-bottom:10px' }, text), h('div', { className: 'finderbox' }, v),
        h('button', { className: 'btn line wide', style: 'margin-top:12px', click: () => done(other ? 'back' : null) }, other || _('Cancel'))];
    }).then((x) => { stop(); return x; });
  }

  /** The host lets one phone in: it reads my code, then I read its code. */
  async function letIn() {
    const l = link, stream = await eyes();
    if (!stream) return;
    let code = null;
    try {
      while (link === l) {
        if (!code) try { code = await l.air.offer(); } catch (e) { note(_('This phone is not on a Wi-Fi. Join one or a hotspot first')); return; }
        const next = await ask((done) => [h('h2', null, _('Let a phone in')), h('p', { className: 'small' }, _('On the other phone: Play nearby, then Scan the host\u2019s code.')),
          h('div', { className: 'qr', html: Q.svg(pageUrl() + '#' + code) }), h('button', { className: 'btn hot wide', click: () => done(1) }, _('Next: read their code'))]);
        if (!next) return;
        const got = await scanSheet(_('Now read theirs'), _('Point this phone at the code on the other phone.'), stream, (t) => {
          if (l.air.fits(t)) return t;
          if (Near.unpack(t)) note(_('That code is from an earlier try. Show my code again'));
          return null;
        }, _('Show my code again'));
        if (got === 'back') continue;
        if (!got) return;
        code = null;
        note(_('Connecting'), true);
        try { await l.air.accept(got); note(_('Connected')); S.call(); return; } catch (e) {
          note('');
          if (!(await ask((done) => [h('h2', null, _('The phones cannot reach each other')), h('p', null, _('Both have to be on the same Wi-Fi or hotspot. Some public Wi-Fi keeps phones apart; a hotspot does not.')), h('button', { className: 'btn hot wide', style: 'margin-top:14px', click: () => done(1) }, _('Try again'))]))) return;
        }
      }
    } finally { rest(stream); if (link === l) l.air.cancel(); }
  }

  async function scanHost() {
    const stream = await eyes();
    if (!stream) return;
    const got = await scanSheet(_('Scan the host\u2019s code'), _('It is on the host\u2019s screen, after Let a phone in.'), stream, (t) => {
      const d = Near.unpack(t);
      if (d && d.kind === Near.OFFER) return t;
      if (/^http:\/\/(192\.168|10|172)\.[\d.]+:\d+\/?(#\w*)?$/.test(t)) { location.href = t; return t; } // the Android app is the host: its page has the table
      if (/^WIFI:/.test(t)) note(_('That code is for the Wi-Fi. Read it with the Camera app'));
      return null;
    });
    if (got && Near.unpack(got)) await comeIn(got);
    rest(stream);
  }
  /** I have read the host's code. Show mine, and wait until the host has read it. */
  async function comeIn(text) {
    if (!(await needName())) return;
    let line;
    note(_('One moment'), true);
    try { line = await Near.join(text); note(''); } catch (e) { note(e.code === 'no-network' ? _('This phone is not on a Wi-Fi yet') : _('That is not the code of a table')); return; }
    line.ready.then(() => close(1), () => {});
    const ok = await ask((done) => [h('h2', null, _('Show this to the host')), h('p', { className: 'small' }, _('The host taps Next and points their camera at it. Keep it in view until the table appears.')),
      h('div', { className: 'qr', html: Q.svg(pageUrl() + '#' + line.answer) }), h('button', { className: 'btn line wide', click: () => done(null) }, _('Cancel'))], { firm: true });
    if (!ok) return line.close();
    S.call();
    sit(N.near.join(line, whoami()), 'nearby');
  }

  function nearMenu() {
    again = nearMenu;
    go('online');
    $('where').textContent = _('Play nearby');
    drawWires([[5, 5], [2, 7], [8, 4]].map(([b, k], i) => ({ s: i, n: '', b, count: k, badge: '' })), { dir: 1, blow: true });
    $('online').replaceChildren(h('div', { className: 'scroll' },
      h('button', { className: 'btn hot wide', click: async () => { S.wake(); if (!(await needName())) return; sit(N.near.host({ agent, pace: pace(), save: saver('nearby') }), 'nearby'); link.seat(whoami()); asBefore(); } }, _('Open a table')),
      h('h3', null, _('Or join one')), h('button', { className: 'btn wide', click: () => { S.wake(); scanHost(); } }, _('Scan the host\u2019s code')),
      h('p', { className: 'small', style: 'margin-top:16px' }, _('For phones on the same Wi-Fi or hotspot. It needs no internet: the cards go straight from phone to phone.')),
      h('button', { className: 'btn', style: 'margin-top:10px', click: plane }, _('How to play on a plane'))));
    layout();
  }

  /** Is the whole game on this phone (sw.js), so that it opens without internet? */
  const kept = async () => { try { return !!(navigator.serviceWorker && navigator.serviceWorker.controller && await caches.match('js/jsqr.js')); } catch (e) { return false; } };
  /** Flight mode, step by step. */
  async function plane() {
    const app = N.nearby.here, ready = app || await kept();
    return ask((done) => [h('h2', null, _('On a plane')),
      app ? null : h('p', { className: 'state' + (ready ? ' good' : '') }, ready ? _('Saved on this phone: it opens without internet.') : _('Not saved on this phone yet. Stay online for a moment, then open this page again.')),
      h('ol', { className: 'steps' }, (app ? [_('Switch on flight mode, then switch Wi-Fi and Bluetooth back on.'),
        _('Choose Play nearby, then Open a table on this phone.'),
        _('Tap Make a Wi-Fi for the others. You get two codes, one for the Wi-Fi and one for the game.'),
        _('iPhones, and phones without this app: flight mode on, Wi-Fi on. Point the camera at code 1 to join the Wi-Fi, then at code 2 to open the game. There is nothing to install.'),
        _('Android phones with this app can use Bluetooth instead.')]
        : [_('Before you fly, open this page once on every phone while there is internet. On an iPhone, add it to the Home Screen and open it from there once.'),
          _('On board, switch on flight mode, then switch Wi-Fi back on.'),
          _('One Android phone makes the Wi-Fi: best with the Last Feather app, or else with its own hotspot. An iPhone cannot do that in flight mode.'),
          _('Everybody joins that Wi-Fi. If a phone warns that there is no internet, stay connected.'),
          _('With the app, its screen shows two codes for the others to scan. Without it, choose Play nearby here: one opens a table, the others scan in.')]).map((x) => h('li', null, x))),
      h('p', { className: 'small' }, _('No Wi-Fi at all? Pass the phone needs no connection. Bluetooth only works between Android phones with the app, because an iPhone\u2019s browser cannot use it.')),
      h('p', { className: 'small', style: 'margin-top:8px' }, _('Phones differ, so try it once at home in flight mode. On board the airline decides what phones may do; if in doubt, ask the crew.')),
      !app && ENV.apk ? h('p', { className: 'small', style: 'margin-top:8px' }, h('a', { href: ENV.apk, download: '' }, _('Download the Android app'))) : null,
      h('button', { className: 'btn hot wide', style: 'margin-top:14px', click: () => done(1) }, _('Got it'))]);
  }

  // ---- the Android app: people in the same room ------------------------

  function nearbyMenu() {
    if (!N.nearby.here) return nearMenu();
    again = nearbyMenu;
    go('online');
    $('where').textContent = _('Play nearby');
    drawWires([[5, 5], [2, 7]].map(([b, k], i) => ({ s: i, n: '', b, count: k, badge: '' })), { dir: 1, blow: true });
    const box = $('online'), found = h('div');
    const seen = new Set();
    const search = async () => {
      if (!(await needName())) return;
      found.replaceChildren(h('p', { className: 'small', style: 'padding:8px 0' }, _('Looking for phones. The host has to have a table open.')));
      seen.clear();
      N.nearby.scan((d) => {
        if (seen.has(d.addr)) return;
        seen.add(d.addr);
        found.append(h('div', { className: 'row', style: 'grid-template-columns:minmax(0,1fr) auto' }, h('div', null, h('b', null, d.name || _('Phone without a name')), h('small', null, d.paired ? _('Paired') : _('Nearby'))),
          h('button', { className: 'btn', click: () => { S.wake(); sit(N.nearby.join(d.addr, whoami()), 'nearby'); note(_('Connecting'), true); } }, _('Join'))));
      }, (why) => found.append(h('p', { className: 'small' }, heard(why))));
    };
    box.replaceChildren(h('div', { className: 'scroll' },
      h('button', { className: 'btn hot wide', click: async () => { S.wake(); if (!(await needName())) return; sit(N.nearby.host({ save: saver('nearby') }), 'nearby'); link.seat(whoami()); asBefore(); } }, _('Open a table on this phone')),
      h('p', { className: 'small', style: 'margin-top:8px' }, _('Phones with this app join over Bluetooth. Any phone or computer on the same Wi-Fi, or on this phone\u2019s hotspot, joins in its browser.')),
      h('h3', null, _('Or join one')), h('button', { className: 'btn', click: search }, _('Look for a table over Bluetooth')), found,
      h('p', { className: 'small', style: 'margin-top:14px' }, _('On Wi-Fi, point your camera at the code on the host\u2019s screen.')),
      h('button', { className: 'btn', style: 'margin-top:10px', click: plane }, _('How to play on a plane'))));
    layout();
  }

  // ---- ways to play, and inviting --------------------------------------

  function modes() {
    const part = (t, d) => h('div', { className: 'rule', style: 'display:block' }, h('b', null, _(t)), h('small', { style: 'font-size:15px' }, d));
    const steps = (list) => h('ol', { className: 'steps' }, list.map((x) => h('li', null, x)));
    const web = !!window.claude;
    return ask((done) => [
      h('h2', null, _('Ways to play')),
      part('Play solo', _('You against 1 to 7 computer birds: easy, normal or hard.') + (sampler ? ' ' + _('Claude can take a seat too.') : '')),
      part('Pass the phone', _('2 to 8 people share one screen. Between turns it hides the cards and says who is next.')),
      $('go-online').hidden ? null : part('Play online', _('Everyone on their own phone, anywhere. One person opens a table, the others type its four-letter code.')),
      N.nearby.here ? part('Play nearby', _('One phone opens a table. Others join over Bluetooth with this app, or in a browser on the same Wi-Fi. This phone can make that Wi-Fi itself.'))
        : site && N.near.here ? part('Play nearby', _('Everyone on their own phone, on the same Wi-Fi or hotspot. No internet needed.')) : null,
      N.nearby.here || (site && N.near.here) ? h('button', { className: 'btn', style: 'margin-top:12px', click: () => { done(1); plane(); } }, _('How to play on a plane')) : null,
      web ? [h('h3', null, _('Inviting friends to play online')),
        h('p', { className: 'small', style: 'margin-bottom:6px' }, _('Each friend is invited to this page once. After that, a code is enough.')),
        steps([_('Open this page on claude.ai in a browser, or in the desktop app. The phone app cannot send invitations.'),
          _('Choose Share, type your friend\u2019s email address, and choose Invite. Viewer is enough.'),
          _('Your friend opens the email, chooses View invitation and signs in. A free Claude account will do.'),
          _('You choose Play online, then Open a table, and send them the four letters.'),
          _('They choose Play online on this page and type the code.')]),
        h('p', { className: 'small' }, _('A public link lets people practise and play solo, but not join your table.')),
        h('claude-share', { hidden: true }, h('button', { className: 'btn wide', style: 'margin-top:10px' }, _('Share this page')))]
        : (server || relay) && !ENV.single ? [h('h3', null, _('Inviting friends')), steps([_('Choose Play online, then Open a table.'), _('Send your friends the link, or let them point their camera at the code on your screen.'), _('They type a name and they are in. Nobody needs an account.')].concat(relay ? _('The table lives on your phone, so keep this page open while you play.') : []))] : null,
      site ? [h('h3', null, _('Keeping it on your phone')), h('p', { className: 'small' }, _('On an iPhone or iPad, open this page in Safari, tap Share, then Add to Home Screen. On Android, open the menu in Chrome and choose Add to Home screen. It then opens like an app.'), window.isSecureContext ? ' ' + _('Open it from there once while there is internet, and later it also works without.') : null),
        ENV.apk ? [h('h3', null, _('Without any internet')), h('p', { className: 'small' }, _('The Android app can make a Wi-Fi of its own, which iPhones join in flight mode too. With other Android phones it also plays over Bluetooth.'), ' ', h('a', { href: ENV.apk, download: '' }, _('Download the Android app')))] : null] : null,
      h('button', { className: 'btn hot wide', style: 'margin-top:14px', click: () => done(1) }, _('Got it'))]);
  }

  // ---- how to play -----------------------------------------------------

  function howto() {
    const f = (fl, k, n) => E.CARDS.find((c) => c.f === fl && c.k === k && c.n === (n === undefined ? -1 : n)).id;
    const line = (id, name, text) => h('div', { className: 'cardrow' }, h('div', { html: A.card(id) }), h('p', null, h('b', null, name), text));
    return ask((done) => [
      h('div', { className: 'head' }, h('h2', null, _('How to play')), h('label', { className: 'tongue' }, tongues(howto))),
      h('p', null, _('Be the first to lose every feather. On your turn, play one card that matches the pile by flock (its colour and sign) or by number.')),
      h('div', { className: 'cards3', html: [f(0, 'num', 7), f(0, 'num', 2), f(1, 'num', 7)].map((x) => A.card(x)).join('') }),
      h('p', { className: 'small' }, _('On a Flamingo 7, any Flamingo fits, and so does any 7. Nothing fits? Draw one; if that fits, you may play it.')),
      h('h3', null, _('Cards that do something')),
      line(f(0, 'perch'), _('Perch'), _('The next player misses a turn.')),
      line(f(1, 'cross'), _('Crosswind'), _('The wind turns, and with it the order of play. With two players you go again.')),
      line(f(2, 'gust'), _('Gust'), _('The next player draws 2 and misses a turn, unless they put a +2 or a +4 on it.')),
      line(f(3, 'magpie'), _('Magpie'), _('Slip one of your own feathers to a rival. You always keep at least one.')),
      line(f(4, 'mixed'), _('Mixed flock'), _('Fits on anything. You choose the flock.')),
      line(f(4, 'storm'), _('Storm'), _('Fits on anything. You choose the flock and the next player draws 4 and misses a turn. If they doubt you and you held the old flock, you draw 4 instead. If you did not, they draw 6.')),
      h('h3', null, _('Stacking +2 and +4')),
      P && !P.rules.stack ? h('p', null, _('This table plays without stacking: whoever is hit draws.')) : [
        h('div', { className: 'stacks' }, [['gust', 'gust'], ['gust', 'storm'], ['storm', 'storm'], ['storm', 'gust']].map(([low, top]) => {
          const no = low === 'storm' && top === 'gust', sign = (k) => plus(k === 'gust' ? 2 : 4);
          return h('div', { className: no ? 'not' : '' }, h('div', { html: A.card(f(low === 'gust' ? 2 : 4, low)) + A.card(f(top === 'gust' ? 0 : 4, top)) }), h('b', null, _('{a} on {b}', { a: sign(top), b: sign(low) })), h('small', null, no ? _('No') : _('Yes')));
        })),
        h('p', null, _('The numbers add up: a +4 on a +2 makes 6. The first who adds nothing draws them all and misses a turn. A +4 used this way cannot be doubted.'))],
      h('h3', null, _('Last feather!')),
      h('p', null, _('When you hold two cards and one of them fits, a yellow button appears: Last feather! Tap it, then play, and everyone hears you. A Magpie can take you from three cards to one; then the button is in its window.')),
      h('p', { style: 'margin-top:8px' }, _('The game only lets you call when it is true. If you forget, anyone can catch you until the next player moves, and you draw 2.')),
      h('h3', null, _('Points')),
      h('p', null, _('Whoever goes out scores what the others still hold: numbers at face value, action cards 20, wild cards 50.')),
      h('p', { style: 'margin-top:8px' }, _('Before you deal, choose Play for: one round, a number of rounds (most points wins), or a number of points (first to reach it wins).')),
      h('button', { className: 'btn wide', style: 'margin-top:14px', click: guide }, _('Points and penalties')),
      h('button', { className: 'btn hot wide', style: 'margin-top:16px', click: () => done(1) }, _('Got it')),
      way === 'demo' || viewNow() === 'learn' ? null : h('button', { className: 'btn line wide', style: 'margin-top:8px', click: () => done('learn') }, _('Try it in the demo'))]).then((x) => { if (x === 'learn') (link ? leave().then(() => { if (!link) learn(); }) : learn()); });
  }

  /** What each card is worth, and what mistakes cost, by the rules of this table if there is one. */
  function guide() {
    S.wake();
    const r = (P && P.rules) || E.RULES;
    const cards = (list) => list.map((x) => A.card(D.card(x))).join('');
    const worth = (list, n, text) => h('div', { className: 'worth' }, h('div', { html: cards(list) }), h('p', null, h('b', null, _(n)), _(text)));
    const cost = (what, n, lost) => h('div', { className: 'cost' }, h('p', null, _(what), lost ? h('small', null, _('and you miss a turn')) : null), h('b', null, n ? _('{n} cards', { n }) : _('the sum')));
    return ask((done) => [
      h('h2', null, _('Points and penalties')),
      h('h3', null, _('What each card is worth')),
      worth(['F0', 'K5', 'C9'], '0 to 9', 'Number cards count what they show.'),
      worth(['Fp', 'Kx', 'Cg'].concat(r.magpie ? 'Rm' : []), '20 each', r.magpie ? 'Perch, Crosswind, Gust (+2), Magpie.' : 'Perch, Crosswind, Gust (+2).'),
      worth(['mixed', 'storm'], '50 each', 'Mixed flock, Storm (+4).'),
      h('p', { style: 'margin-top:12px' }, _('Whoever goes out first scores all the cards that the others still hold. If Mette goes out while you hold these, she gets 77 points:')),
      worth(['R7', 'Cg', 'storm'], '7 + 20 + 50', '= 77 points'),
      h('h3', null, _('If you forget \u201cLast feather!\u201d')),
      h('p', null, _('Say it before you play the card that leaves you one. If you forget:')),
      h('ol', { className: 'steps' }, [_('Until the next player moves, anyone can tap Catch. You draw 2 cards, and they count as points against you too.'),
        _('If you notice it first, tap Last feather! and you are safe.'), _('Once the next player has played or drawn, nobody can catch you any more.')].map((x) => h('li', null, x))),
      h('p', { className: 'small' }, _('Computer birds watch you as well. Easy ones seldom notice, hard ones nearly always do.')),
      h('h3', null, _('What else costs you cards')),
      cost('A Gust lands on you', 2, 1), cost('A Storm lands on you', 4, 1),
      r.stack ? cost('A stack of +2 and +4 lands on you', 0, 1) : null,
      r.doubt ? [cost('Your Storm was a bluff, and it was doubted', 4), cost('You doubted an honest Storm', 6, 1)] : null,
      h('button', { className: 'btn hot wide', style: 'margin-top:16px', click: () => done(1) }, _('Got it'))]);
  }

  // ---- languages -------------------------------------------------------

  const GLOBE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 4 6 4 9s-1 6-4 9c-3-3-4-6-4-9s1-6 4-9Z"/></svg>';
  /** What goes into the switch: every language under its own name. after: what to do once the page speaks the new one. */
  function tongues(after) {
    const pick = h('select', { 'aria-label': _('Language'), change: () => { S.wake(); Lang.set(pick.value, true); relang(); if (after) after(); } },
      Object.keys(Lang.LIST).map((k) => h('option', { value: k, lang: k, selected: k === Lang.now }, Lang.LIST[k])));
    return [h('i', { html: GLOBE }), pick, h('i', { html: DOWN })];
  }
  const manifest = site ? h('link', { rel: 'manifest' }) : null; // on a phone's Home Screen it opens like an app
  /** The words that stand in index.html itself. */
  function dressPage() {
    const all = (what, now, f) => document.querySelectorAll('[data-' + what + ']').forEach((x) => { if (!x.dataset[what]) x.dataset[what] = now(x); f(x, _(x.dataset[what])); });
    all('t', (x) => x.textContent, (x, t) => { x.textContent = t; });
    all('l', (x) => x.getAttribute('aria-label'), (x, t) => x.setAttribute('aria-label', t));
    all('p', (x) => x.placeholder, (x, t) => { x.placeholder = t; });
    const name = _('Last Feather');
    document.title = name;
    document.querySelector('meta[name="apple-mobile-web-app-title"]').content = name;
    fill($('title'), Lang.rtl ? name : name.split(' ').flatMap((w, i) => (i ? [h('br'), w] : [w])), Lang.now === 'en' ? null : h('small', { lang: 'en', dir: 'ltr' }, 'Last Feather')); // so friends with other languages know it is the same game
    if (manifest) manifest.href = 'manifest' + (Lang.now === 'en' ? '' : '.' + Lang.now) + '.webmanifest';
    fill($('tongue'), tongues());
  }
  /** The language has changed: say everything again, wherever we are. */
  function relang() {
    dressPage();
    wired = lobbyKey = actKey = ''; said = null; topCard = -1;
    $('pile').replaceChildren(); $('nest').replaceChildren();
    $('mybird').dataset.key = '';
    obey(); // the tune goes with the language
    held.forEach((x) => x.remove()); held.clear();
    const v = viewNow();
    if (link && P) { if (!busy) render([]); if (way === 'demo' && spoken) $('msg').textContent = _(spoken); }
    else if (v === 'learn') learn(); else if (v === 'online') again(); else if (v === 'home') home();
    layout();
  }

  // ---- settings --------------------------------------------------------

  const ABOUT = {
    en: ['English hornpipe', 'A sailors\u2019 dance for whistle, fiddle and mandolin.'],
    da: ['Danish hopsa', 'A folk dance for accordion, fiddle and clarinet.'],
    fa: ['Persian reng', 'A dance in Bayat-e Esfahan for santur, tar, kamancheh, ney and tombak.'],
  };
  const speaker = (waves) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h4l5 4V6L8 10Z"/>' + (waves ? '<path d="M16 9c1.500 2 1.500 4 0 6M18.500 6.500c3 3.500 3 7.500 0 11"/>' : '') + '</svg>';
  const typing = matchMedia('(any-hover: hover) and (any-pointer: fine)'); // a computer: there will be a keyboard too

  function settings() {
    S.wake();
    /** A switch with a name, and a line about what it does. */
    const flip = (title, about, on, set) => {
      const x = h('button', { className: 'flip', role: 'switch', 'aria-checked': String(on), click: () => { on = !on; x.setAttribute('aria-checked', String(on)); set(on); } }, h('span', null, h('b', null, title), about && (about.nodeType ? about : h('small', null, about))), h('i'));
      return x;
    };
    /** From silent to loud. */
    const loudness = (title, now, set) => {
      const x = h('input', { type: 'range', min: 0, max: 100, step: 5, value: now, 'aria-label': title, 'aria-valuetext': num(now) + '%' });
      slid(x).oninput = () => { slid(x).setAttribute('aria-valuetext', num(x.value) + '%'); set(+x.value); };
      return h('div', { className: 'loud' }, h('i', { html: speaker(false) }), x, h('i', { html: speaker(true) }));
    };
    /** One of a few. */
    const choice = (title, about, list, now, set) => {
      const all = list.map(([k, t]) => h('button', { role: 'radio', 'aria-checked': String(k === now), click: () => { S.wake(); all.forEach((y, i) => y.setAttribute('aria-checked', String(list[i][0] === k))); set(k); } }, _(t)));
      return h('div', { className: 'which' }, h('b', null, title), about ? h('small', null, about) : null, h('div', { className: 'seg', role: 'radiogroup', 'aria-label': title }, all));
    };
    const guest = roomful(), line = h('small');
    const tell = () => {
      line.textContent = S.ios && S.stuck ? _('This phone gives the game no sound right now. Close this app completely, then open the game again.') : M.state === 'missing' ? _('The music could not be loaded. It comes when there is internet.')
        : guest && !here ? _('In one room only the host\u2019s phone plays it, so that you all hear it once.') : _(ABOUT[prefs.tune || Lang.now][1]);
    };
    M.onchange = tell;
    tell();
    const about = h('p', { className: 'about' }), look = setInterval(() => { if (S.ios) { about.lastChild.textContent = S.report; if (S.stuck) tell(); } }, 700);
    about.append(_('Version {n}', { n: num(VERSION) }) + ' ', h('bdi', { dir: 'ltr' }, S.ios ? S.report : ''));
    const tune = h('select', { 'aria-label': _('Tune'), change: () => { prefer('tune', tune.value); tell(); } },
      h('option', { value: '', selected: !prefs.tune }, _('Same as the language')), Object.keys(ABOUT).map((k) => h('option', { value: k, selected: k === prefs.tune }, _(ABOUT[k][0]))));
    const key = (names, what) => h('p', null, h('span', { dir: 'ltr' }, names.map((x) => h('kbd', null, x))), _(what));
    return ask((done) => [
      h('div', { className: 'head' }, h('h2', null, _('Settings')), h('label', { className: 'tongue' }, tongues(settings))),
      flip(_('Music'), line, guest ? here : prefs.music, (on) => { if (guest) { here = on; obey(); } else prefer('music', on); if (on) S.fresh(); tell(); }),
      loudness(_('Volume of the music'), prefs.loud, (x) => prefer('loud', x)),
      h('div', { className: 'tune' }, h('b', null, _('Tune')), tune),
      flip(_('Sounds'), _('Cards, wind and calls.'), prefs.sounds, (on) => { prefer('sounds', on); if (on) { S.fresh(); S.say(); } }),
      loudness(_('Volume of the sounds'), prefs.high, (x) => { prefer('high', x); if (S.on && Date.now() - spokenAt > 160) { spokenAt = Date.now(); S.play(); } }),
      S.ios ? [flip(_('Also on silent'), _('You hear the game even when this device is on silent. Music from other apps stops.'), prefs.silent, (on) => { prefer('silent', on); S.say(); }),
        h('p', { className: 'small', style: 'margin:0 2px 8px' }, _('Do you hear nothing? Turn it up with the buttons on the side. If that does not help, close this app completely and open the game again.'))] : null,
      canBuzz ? flip(_('Vibration'), _('A short buzz when it is your turn.'), prefs.buzz, (on) => { prefer('buzz', on); buzz(30); }) : null,
      h('h3', null, _('Game controls')),
      choice(_('Play a card with'), _('With two taps, the first lifts the card and the second plays it.'), [[false, 'One tap'], [true, 'Two taps']], prefs.twice, (x) => { lifted = -1; prefer('twice', x); redraw(); }),
      choice(_('Sort my cards by'), '', [['flock', 'Flock'], ['number', 'Number'], ['dealt', 'As they come']], prefs.order, (x) => { prefer('order', x); redraw(); }),
      flip(_('Show which cards fit'), _('On your turn the others get darker.'), prefs.hints, (on) => prefer('hints', on)),
      flip(_('Draw by itself'), _('When there is nothing else you can do, the game draws for you.'), prefs.auto, (on) => { prefer('auto', on); redraw(); }),
      !link || link.table ? choice(_('Speed of the computer birds'), '', [['calm', 'Calm'], ['normal', 'Normal'], ['quick', 'Quick']], prefs.pace, (x) => prefer('pace', x)) : null,
      typing.matches ? [h('h3', null, _('Keyboard')), h('div', { className: 'keys' }, key(['\u2190', '\u2192'], 'Go from card to card'), key(['Enter'], 'Play the card'), key(['D'], 'Draw, take or keep'), key(['L'], 'Last feather!'), key(['C'], 'Catch somebody'), key(['M'], 'Music and sounds on or off'))] : null,
      h('button', { className: 'btn hot wide', style: 'margin-top:16px', click: () => done(1) }, _('Done')), about]).then(() => { clearInterval(look); if (M.onchange === tell) M.onchange = null; });
  }
  let spokenAt = 0;
  const redraw = () => { if (P && link && P.phase === 'play' && !busy) render([]); };

  // The same with a keyboard. By the place of a key, so it works with Persian letters on it as well.
  let muted = null;
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || sheet.open || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (e.code === 'KeyM') {
      const on = prefs.music || prefs.sounds;
      if (on) muted = [prefs.music, prefs.sounds];
      const [music, sounds] = on ? [false, false] : muted || [true, true];
      prefer('music', music); prefer('sounds', sounds);
      return note(on ? _('Music and sounds are off') : _('Music and sounds are on'));
    }
    if (viewNow() !== 'play' || veil) return;
    const cards = [...$('hand').children], at = cards.indexOf(document.activeElement), press = (x) => { const b = document.querySelector('#acts ' + x); if (b) { e.preventDefault(); b.click(); } };
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      if (!cards.length) return;
      const by = e.code === 'ArrowLeft' ? -1 : 1;
      cards[at < 0 ? (by > 0 ? 0 : cards.length - 1) : (at + by + cards.length) % cards.length].focus();
      e.preventDefault();
    } else if (e.code === 'KeyD') press(['.draw', '.take', '.keep'].find((x) => document.querySelector('#acts ' + x)) || '.draw');
    else if (e.code === 'KeyL') press('.last');
    else if (e.code === 'KeyC') press('.catch');
  });

  // ---- wiring ----------------------------------------------------------

  async function awake() { if (window.claude || !navigator.wakeLock) return; try { await navigator.wakeLock.request('screen'); } catch (e) { /* not offered here */ } }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && link && way !== 'solo') awake(); });

  $('sprite').innerHTML = A.sprite();
  $('name').value = me.name;
  $('name').addEventListener('input', (e) => { me.name = T.clean(e.target.value, 14); store.set('me', me); });
  $('mybirdpick').addEventListener('click', () => { S.wake(); birdSheet(-1); });
  $('go-learn').addEventListener('click', () => { S.wake(); learn(); });
  $('go-solo').addEventListener('click', () => { S.wake(); solo(); });
  $('go-pass').addEventListener('click', () => { S.wake(); pass(); });
  $('go-online').addEventListener('click', () => { S.wake(); online(); });
  $('go-nearby').addEventListener('click', () => { S.wake(); nearbyMenu(); });
  $('go-resume').addEventListener('click', () => { S.wake(); resume(); });
  $('back').addEventListener('click', () => (link ? leave() : home()));
  $('how').addEventListener('click', howto);
  $('talk').addEventListener('click', () => ask((done) => [h('h2', null, _('Say it')), h('div', { className: 'btns' }, CHIRPS.map((t, x) => h('button', { className: 'btn', click: () => { done(1); if (link) link.send({ t: 'say', s: cur, x }); } }, _(t))))]));
  $('gear').addEventListener('click', settings);

  /** The Android back button: true if the page had something to close. */
  window.LFBack = () => {
    if (sheet.open) { if (!sheet.querySelector('.curtain')) close(null); return true; }
    if (viewNow() === 'home') return false;
    $('back').click();
    return true;
  };

  let sized = 0;
  addEventListener('resize', () => { cancelAnimationFrame(sized); sized = requestAnimationFrame(() => { wired = ''; if (P && link) { if (!busy) render([]); } else if (viewNow() === 'home') home(); else if (viewNow() === 'learn') learn(); layout(); }); });

  if (site) { // solo play needs no connection
    document.head.append(manifest);
    if (window.isSecureContext && navigator.serviceWorker) navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  if (N.nearby.here) { $('go-nearby').hidden = false; $('go-online').hidden = !ENV.ws && !relay; }
  else if (relay && site && N.near.here) { $('go-nearby').hidden = false; say($('go-nearby').querySelector('span'), 'Same Wi-Fi, no internet needed'); }
  if (server) say($('go-online').querySelector('span'), ENV.single ? 'Join the table on this phone' : 'Same Wi-Fi or anywhere, with a four-letter code');
  if (relay) say($('go-online').querySelector('span'), 'Anywhere, over the internet');
  for (const [el, c] of [[$('go-online').parentNode, 'two'], [$('home'), 'five']]) el.classList.toggle(c, !$('go-online').hidden && !$('go-nearby').hidden);
  if (window.claude && window.claude.use) {
    window.claude.use('sample').then((fn) => { if (fn) { sampler = { fn, ok: false }; if (P && P.phase === 'lobby') renderLobby(); } }, () => {});
    N.rooms.open();
  }

  M.keep = site && window.isSecureContext;
  if (!store.get('heard')) M.onfirst = () => { store.set('heard', 1); if (!sheet.open) note(_('Music and settings: tap the gear')); };
  dressPage();
  home();
  if (document.fonts) document.fonts.ready.then(layout);
  Promise.race([document.fonts ? document.fonts.ready : 0, wait(900)]).then(() => document.documentElement.classList.remove('dressing'));
  const code = /^#([A-Za-z]{4})$/.exec(location.hash);
  if (ENV.single) join(''); // this address has one table, on somebody's phone
  else if (code) online(code[1].toUpperCase());
  else if (N.near.here && Near.unpack(location.hash)) { // the Camera app read a host's code
    const text = location.hash;
    history.replaceState(null, '', pageUrl());
    nearMenu();
    ask((done) => [h('h2', null, _('Join this table?')), h('p', { className: 'small' }, _('Stay on the same Wi-Fi or hotspot as the host.')), h('button', { className: 'btn hot wide', style: 'margin-top:14px', click: () => done(1) }, _('Join'))]).then((x) => { if (x) { S.wake(); comeIn(text); } });
  }
}
