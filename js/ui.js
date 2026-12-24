/* Last Feather: what you see and touch.
 *
 * The page is a client like any other: it draws the last state a table sent
 * (P, the public view, and mine, my own seats) and sends messages back. It
 * never decides what is legal; it asks the engine, and the table checks again.
 */
{
  const E = LFEngine, T = LFTable, A = LFArt, N = LFNet, S = LFSound, Q = LFQR, D = LFDemo, Near = window.LFNear, ENV = window.LF_ENV || {};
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
  const me = Object.assign({ name: '', bird: (Math.random() * T.BIRDS) | 0 }, store.get('me'));
  const whoami = () => ({ name: me.name || 'Guest', bird: me.bird });

  let link = null;          // the table I am at
  let way = '';             // solo, pass, online, nearby
  let P = null, mine = [];  // what it last told me, already on screen
  let cur = -1;             // the seat whose hand is shown
  let veil = false;         // a shared phone is changing hands
  let last = 0;             // the last event shown
  let queue = [], busy = false;
  let sampler = null;       // Claude, where the page may ask it

  // ---- small things ----------------------------------------------------

  let noteT = 0;
  function note(text, stay) {
    const x = $('note');
    clearTimeout(noteT);
    if (!text) { x.classList.remove('on'); return; }
    x.textContent = text;
    x.classList.add('on');
    if (!stay) noteT = setTimeout(() => x.classList.remove('on'), Math.max(2200, text.length * 62)); // time to read it
  }
  const sheet = $('sheet');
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
    note(ok ? done : 'Could not copy. Press and hold the text instead.');
  }
  /** Send a link with whatever the phone offers for that; otherwise put it on the clipboard. */
  const app = window.LFNative && window.LFNative.share ? window.LFNative : null;
  const canSend = !window.claude && !!(app || navigator.share);
  async function send(url) {
    if (app) return app.share('Join my table in Last Feather. The code is ' + P.code + '. ' + url);
    if (canSend) try { return await navigator.share({ title: 'Last Feather', text: 'Join my table in Last Feather. The code is ' + P.code + '.', url }); } catch (e) { if (e && e.name === 'AbortError') return; }
    copy(url, 'Link copied');
  }

  const PEN = '<svg class="pen" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4.500L16.500 4 20 7.500 8.500 19Z"/></svg>';
  const DOWN = '<svg class="down" viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1l5 5 5-5"/></svg>';
  const some = (n, x) => n + ' ' + x + (n === 1 ? '' : 's');

  function go(view) {
    document.body.dataset.view = view;
    if (view === 'over') note('');
    else document.querySelectorAll('.fluff').forEach((x) => x.remove());
    for (const id of ['home', 'learn', 'online', 'lobby', 'play', 'over']) $(id).hidden = id !== view;
    layout();
  }
  const viewNow = () => document.body.dataset.view;

  const sideways = () => innerHeight <= 500 && innerWidth >= 560; // the same test as in style.css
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
    const words = $('champ').textContent.trim().length || 1; // the winner's line always fits on one line
    document.documentElement.style.setProperty('--say', Math.max(17, Math.min(48, W * 0.09, (mid.width - 26) / (words * 0.56))).toFixed(1) + 'px');
    document.documentElement.style.setProperty('--champ', Math.max(90, Math.min(W * 0.5, (mid.height - 74) / 1.06, 240)) + 'px');
    document.documentElement.style.setProperty('--pw', Math.max(50, Math.min(W * 0.28, (mid.height - 58) / 1.48, 132)) + 'px');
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
      box.className = r > 3 ? 'crowd' : '';
      const room = (box.clientWidth || Math.min(innerWidth, 760)) - 24;
      const bw = Math.min(two ? 84 : r <= 1 ? 146 : r <= 2 ? 130 : 112, room / per - 8, innerHeight * (two ? (sideways() ? 0.12 : 0.1) : innerHeight < 620 ? 0.14 : 0.17));
      box.style.setProperty('--bw', bw + 'px');
      box.replaceChildren(...[list.slice(0, per), list.slice(per)].filter((a, i) => !i || a.length).map((row) => {
        const w = h('div', { className: 'wire', html: LINE(o.dir, o.blow) });
        row.forEach((x, i) => {
          const at = row.length > 1 ? (i / (row.length - 1)) * 2 - 1 : 0;
          const e = h('div', { className: 'seat' }, h('div', { className: 'pic' }), h('div', { className: 'tag' + (x.n ? '' : ' none') }, h('b'), h('span', null, x.n)));
          e.style.setProperty('--x', (at * Math.min(1, (row.length * bw) / innerWidth)).toFixed(3));
          seatEl[x.s] = e;
          w.append(e);
        });
        return w;
      }));
    }
    for (const x of list) {
      const e = seatEl[x.s], key = x.count + (x.mood || '');
      if (e.dataset.key !== key) { e.dataset.key = key; e.firstChild.innerHTML = A.bird(x.b, x.count, x); }
      const num = e.querySelector('.tag b');
      num.textContent = x.badge === undefined ? x.count : x.badge;
      num.hidden = x.badge === '';
      e.classList.toggle('on', !!x.on);
      e.classList.toggle('bald', x.count === 1);
      e.classList.toggle('off', !!x.off);
      e.classList.toggle('think', !!x.think);
      const due = e.querySelector('.due');
      if (due) due.remove();
      if (x.due) e.querySelector('.tag').append(h('i', { className: 'due', style: `animation-duration:${x.due}ms` }));
      e.setAttribute('aria-label', `${x.n}, ${x.count} feathers${x.on ? ', on turn' : ''}`);
    }
  }

  const spot = (s) => (s === cur ? $('mybird') : seatEl[s]);
  function bubble(s, text, loud) {
    const at = spot(s);
    if (!at) return;
    at.querySelectorAll('.bubble').forEach((b) => b.remove());
    const b = h('div', { className: 'bubble' + (loud ? ' loud' : '') }, text);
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
        if (next.rules.target || next.rules.rounds > 1) note(next.rules.rounds < 2 ? (g.round > 1 ? 'Round ' + g.round : 'First to ' + next.rules.target + ' points') : g.round > next.rules.rounds ? 'Level at the top: this round decides' : 'Round ' + g.round + ' of ' + next.rules.rounds);
        S.draw(5);
        return wait(fast() ? 0 : 260);
      case 'play': {
        const card = document.querySelector(`.hc[data-c="${e.c}"]`), k = E.CARDS[e.c].k;
        const from = e.s === cur && card ? card : spot(e.s);
        if (card) card.style.visibility = 'hidden';
        if (e.j) bubble(e.s, 'Jumping in!', true);
        S.play();
        await fly(A.card(e.c), from, $('pile'), 330, e.s === cur ? 0 : -28);
        setPile(e.c);
        sunIn(e.f);
        if (k === 'gust') S.gust(); else if (k === 'storm') S.storm(); else if (k === 'mixed') S.wild(); else if (k === 'magpie') S.magpie();
        if (navigator.vibrate && e.s === cur) navigator.vibrate(12);
        return wait(fast() ? 0 : 90);
      }
      case 'draw':
      case 'caught': {
        if (e.e === 'caught') { bubble(e.by, 'Caught ' + (e.s === cur ? 'you' : next.seats[e.s].n) + '!', true); S.caught(); if (e.s === cur && navigator.vibrate) navigator.vibrate([40, 40, 60]); }
        else S.draw(e.n);
        const to = e.s === cur ? $('hand') : spot(e.s), jobs = [];
        for (let i = 0; i < Math.min(e.n, 5); i++) jobs.push(wait(i * 85).then(() => fly(A.back(), $('nest'), to, 300, 12)));
        await Promise.all(jobs);
        if (e.why === 'bluff') bubble(e.s, 'You got me', false);
        return;
      }
      case 'gift':
        bubble(e.s, 'A gift!', false);
        S.magpie();
        return fly(A.back(), spot(e.s), e.to === cur ? $('hand') : spot(e.to), 420, 30);
      case 'skip': S.skip(); bubble(e.s, 'Zz'); return;
      case 'wind': S.wind(); note('The wind turns'); return;
      case 'call': S.call(); bubble(e.s, 'Last feather!', true); return;
      case 'doubt':
        bubble(e.s, 'I doubt it', true); S.say();
        await wait(fast() ? 0 : 650);
        if (!e.ok) bubble(e.by, 'It was honest');
        return;
      case 'say': S.say(); bubble(e.s, typeof e.x === 'number' ? CHIRPS[e.x] || '' : String(e.x).slice(0, 48)); return;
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
  const length = (r) => (r.target ? r.target + ' points' : r.rounds > 1 ? r.rounds + ' rounds' : 'One round');
  const roundLine = () => 'Round ' + P.g.round + (P.rules.rounds < 2 ? ', first to ' + P.rules.target : P.g.round > P.rules.rounds ? ', the decider' : ' of ' + P.rules.rounds);
  function header() {
    const box = $('where'), play = way !== 'demo' && P.phase !== 'lobby' && (long() || canLetIn());
    const text = way === 'demo' ? 'Lesson ' + (link.lesson + 1) + ' of ' + D.LESSONS.length + ': ' + D.LESSONS[link.lesson].title
      : play && long() ? roundLine() : way === 'nearby' ? 'Nearby table' : way === 'online' ? 'Table ' + (P.code || '') : '';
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
    const box = {}, say = {};
    const paint = () => {
      for (const k in box) { box[k].classList.toggle('on', k === kind); box[k].firstChild.setAttribute('aria-pressed', String(k === kind)); }
      say.rounds.textContent = 'Most points after ' + val.rounds + ' rounds wins.';
      const r = about(n, val.points);
      say.points.textContent = 'First to reach ' + val.points + ' or more wins. With ' + n + ' players, about ' + some(r, 'round') + '.';
    };
    const stepper = (k) => {
      const [lo, hi, by] = LIM[k];
      const f = h('input', { id: 'match-' + k, inputMode: 'numeric', maxLength: 4, autocomplete: 'off', value: val[k], 'aria-label': k === 'rounds' ? 'Number of rounds' : 'Points to reach' });
      const set = (v, typing) => { val[k] = Math.max(lo, Math.min(hi, v)); if (!typing) f.value = val[k]; kind = k; paint(); };
      f.oninput = () => { // any digits will do, Persian and Arabic ones too
        const v = parseInt(f.value.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => d.charCodeAt(0) & 15).replace(/\D/g, ''), 10);
        if (v) set(v, true);
      };
      f.onfocus = () => { kind = k; paint(); f.select(); };
      f.onblur = () => { f.value = val[k]; };
      f.onkeydown = (e) => { if (e.key === 'Enter') f.blur(); };
      return h('div', { className: 'step' },
        h('button', { 'aria-label': 'Fewer', click: () => set(Math.ceil(val[k] / by) * by - by) }, '\u2212'), f,
        h('button', { 'aria-label': 'More', click: () => set(Math.floor(val[k] / by) * by + by) }, '+'));
    };
    const opt = (k, title, text, extra) => (box[k] = h('div', { className: 'opt' }, h('button', { click: () => { kind = k; paint(); } }, h('b', null, title), (say[k] = h('small', null, text || ''))), extra));
    return ask((done) => {
      const all = [h('h2', null, 'How long do you play?'), opt('one', 'One round', 'First to lose every feather wins.'), opt('rounds', 'Rounds', '', stepper('rounds')), opt('points', 'Points', '', stepper('points')),
        h('p', { className: 'small', style: 'margin:10px 2px 0' }, 'Whoever goes out scores what the others still hold.'), h('button', { className: 'more', style: 'margin-bottom:6px', click: guide }, 'What is each card worth?'), h('button', { className: 'btn hot wide', click: () => done(1) }, 'Done')];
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
      .map(({ x, s }) => h('div', { className: 'row' }, h('div', { className: 'pic', html: A.bird(x.b, P.phase === 'over' ? Math.min(g.counts[s], 9) : 7, { dressed: P.phase === 'over' && s === g.winner }) }),
        h('div', null, h('b', null, x.n), extra(x, s), long() ? h('i', { className: 'meter', style: `--p:${Math.min(1, g.scores[s] / full).toFixed(3)}` }) : null),
        long() || s === g.winner ? h('div', { className: 'pts' }, String(g.scores[s]), long() ? null : h('small', null, 'points')) : null));
  }
  const canLetIn = () => !!link && link.kind === 'near' && amHost();
  function scores() {
    const r = P.rules, online = way === 'online', url = online && inviteLink();
    ask((done) => [h('h2', null, long() ? roundLine() : 'Around the table'),
      h('div', { className: 'list' }, standing((x) => h('small', null, x.off ? 'Away' : !long() ? 'Here' : x.w ? some(x.w, 'round') + ' won' : 'No round won yet'))),
      h('p', { className: 'small', style: 'margin:12px 0' }, !long() ? 'If a phone lost the connection, let it in again. It keeps its seat and its cards.' : r.rounds > 1 ? 'Most points after ' + r.rounds + ' rounds wins.' : 'First to reach ' + r.target + ' points or more wins.', online ? [' Table code: ', h('b', null, P.code), '.'] : null),
      h('div', { className: 'btns' }, h('button', { className: 'btn hot', click: () => done(1) }, 'Back to the game'), url ? h('button', { className: 'btn', click: () => send(url) }, canSend ? 'Send link' : 'Copy link') : null,
        canLetIn() ? h('button', { className: 'btn', click: () => { done(1); letIn(); } }, 'Let a phone in') : null)]);
  }

  // ---- names and birds -------------------------------------------------

  const plain = (n) => /^(Guest|Player)( \d+)?$/.test(n); // nobody has named this one yet
  const mineFirst = (s) => way !== 'pass' || (mine[0] && s === mine[0].s); // on a shared phone, the first seat is its owner's
  /** Name one of my birds: at the table, and on this phone for next time. s < 0: no table yet. */
  function dress(s, name, bird) {
    name = T.clean(name, 14);
    if (s < 0 || mineFirst(s)) { me.name = name; me.bird = bird; store.set('me', me); $('name').value = name; $('mybirdpick').innerHTML = A.bird(bird, 7); }
    if (link && s >= 0) link.send({ t: 'me', s, name: name || (way === 'pass' ? 'Player ' + (s + 1) : 'Guest'), bird });
  }
  function birdSheet(s) {
    const x = s < 0 ? null : P.seats[s], taken = x ? P.seats.filter((y) => y !== x).map((y) => y.b) : [];
    let bird = x ? x.b : me.bird;
    return ask((done) => {
      const f = h('input', { id: 'birdname', maxLength: 14, autocomplete: 'off', spellcheck: false, dir: 'auto', enterkeyhint: 'done', placeholder: 'Name this bird', value: x ? (plain(x.n) ? '' : x.n) : me.name });
      const save = () => done({ name: f.value, bird });
      f.onkeydown = (e) => { if (e.key === 'Enter') save(); };
      const kind = h('p', { className: 'kind', 'aria-live': 'polite' }, A.BIRDS[bird]);
      const pick = (e, b) => { bird = b; kind.textContent = A.BIRDS[b]; for (const y of e.currentTarget.parentNode.children) y.setAttribute('aria-pressed', String(y === e.currentTarget)); S.say(); };
      return [h('h2', null, x && !mineFirst(s) ? x.n + '\u2019s bird' : 'Your bird'), h('label', { className: 'field' }, 'Name', f), kind,
        h('div', { className: 'birds' }, A.BIRDS.map((n, b) => h('button', { 'aria-label': n + (taken.includes(b) ? ', taken' : ''), 'aria-pressed': String(b === bird), disabled: taken.includes(b), html: A.bird(b, 7), click: (e) => pick(e, b) }))),
        h('button', { className: 'btn hot wide', style: 'margin-top:14px', click: save }, 'Save')];
    }).then((r) => { if (r) dress(s, r.name, r.bird); });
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
    drawWires(seats.map((x, s) => ({ s, n: x.n, b: x.b, count: 7, badge: '', off: x.off })).slice(0, 8), { dir: 1, blow: false });
    // my own names are already in their fields; do not rebuild for those
    const key = JSON.stringify([seats.map((x, s) => (mine.some((m) => m.s === s) ? [x.b, x.h] : x)), P.rules, P.timer, P.code, !!sampler, mine.map((m) => m.s), way, link && link.info, tab, lobbyLater]);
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

    const levelPick = (x, s) => h('select', { 'aria-label': 'How ' + x.n + ' plays', change: (e) => setLevel(s, e.target.value) },
      LEVELS.filter(([k]) => k !== 'claude' || sampler).map(([k, t]) => h('option', { value: k, selected: k === (x.k === 'c' ? 'claude' : x.l) }, t)));
    const rows = seats.map((x, s) => {
      const isMe = mine.some((m) => m.s === s), first = mine[0] && mine[0].s === s;
      const what = x.k === 'h' ? ['Player', x.h && (way === 'online' || way === 'nearby') ? 'host' : '', x.off ? 'away' : ''].filter(Boolean).join(', ') : x.k === 'c' ? 'Played by Claude' : 'Computer';
      const name = isMe
        ? h('label', { className: 'name' }, h('input', { id: 'seat' + s, value: plain(x.n) ? '' : x.n, placeholder: way === 'pass' ? 'Name player ' + (s + 1) : 'Name your bird', maxLength: 14, autocomplete: 'off', spellcheck: false, dir: 'auto', enterkeyhint: 'done',
          'aria-label': way === 'pass' ? 'Name of player ' + (s + 1) : 'Your bird\u2019s name', change: (e) => dress(s, e.target.value, P.seats[s].b), onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } }), h('i', { html: PEN }))
        : h('div', null, h('b', null, x.n), h('small', null, what));
      const pic = isMe ? h('button', { className: 'pic', 'aria-label': 'Choose another bird', html: A.bird(x.b, 5), click: () => birdSheet(s) }) : h('div', { className: 'pic', html: A.bird(x.b, 5) });
      return h('div', { className: 'row' }, pic, name,
        h('div', { className: 'ctl' }, isMe && way !== 'pass' ? h('small', { className: 'you' }, x.h && way !== 'solo' ? 'You, host' : 'You') : null, host && x.k !== 'h' ? levelPick(x, s) : null,
          host && !first ? h('button', { className: 'x', 'aria-label': 'Remove ' + x.n, click: () => link.send({ t: 'drop', at: s }) }, '\u00d7') : null));
    });

    const setRules = (r) => { link.send(Object.assign({ t: 'rules' }, r)); };
    const pick = (list, now, fn) => h('div', { className: 'pickone' }, list.map(([v, t]) => h('button', { 'aria-pressed': String(v === now), disabled: !host, click: () => fn(v) }, t)));
    const rules = h('details', { open: !!open }, h('summary', null, 'House rules', h('i', { html: DOWN })),
      h('div', { className: 'rule' }, h('div', null, h('b', null, 'Feathers to start with')), pick([[5, '5'], [7, '7'], [9, '9']], P.rules.deal, (v) => setRules({ rules: { deal: v } }))),
      way === 'online' || way === 'nearby' ? h('div', { className: 'rule' }, h('div', null, h('b', null, 'Time for a move')), pick([[0, 'No limit'], [20, '20 s'], [40, '40 s']], P.timer, (v) => setRules({ timer: v }))) : null,
      HOUSE.map(([k, t, d]) => h('label', { className: 'rule' }, h('div', null, h('b', null, t), h('small', null, d)),
        h('input', { type: 'checkbox', id: 'rule-' + k, checked: P.rules[k], disabled: !host, change: (e) => setRules({ rules: { [k]: e.target.checked } }) }))));

    const full = seats.length >= T.MAX;
    const add = host ? h('div', { className: 'btns', style: 'margin-top:12px' },
      way === 'pass' ? h('button', { className: 'btn', disabled: full, click: addPerson }, 'Add a person') : null,
      h('button', { className: 'btn', disabled: full, click: () => link.send({ t: 'bot', level: lastLevel() }) }, 'Add a computer bird'),
      sampler ? h('button', { className: 'btn', disabled: full, click: addClaude }, 'Add Claude') : null) : null;

    const hostName = (seats.find((x) => x.h) || {}).n || 'the host';
    box.replaceChildren(
      h('div', { className: 'scroll' }, way === 'online' || way === 'nearby' ? invite() : null,
        h('h3', { style: way === 'solo' || way === 'pass' ? 'margin-top:4px' : '' }, way === 'pass' ? 'Who is playing?' : 'At the table'), rows, add, rules),
      h('div', { className: 'foot two' },
        h('button', { className: 'match', id: 'match', disabled: !host, 'aria-haspopup': 'dialog', click: () => { S.wake(); matchSheet(); } }, h('small', null, 'Play for'), h('b', null, length(P.rules)), host ? h('i', { html: DOWN }) : null),
        host ? h('button', { className: 'btn hot wide', id: 'start', disabled: seats.length < 2, click: () => { S.wake(); remember(); link.send({ t: 'start' }); } }, seats.length < 2 ? 'Waiting for players' : 'Deal the feathers')
          : h('p', { className: 'small', style: 'text-align:center' }, 'Waiting for ' + hostName + ' to deal')));
    if (viewNow() !== 'lobby') go('lobby'); else layout();
    box.querySelector('.scroll').scrollTop = y;
  }
  $('lobby').addEventListener('focusout', () => setTimeout(() => { if (lobbyLater && P && P.phase === 'lobby') renderLobby(); }, 60));

  function invite() {
    if (link.kind === 'near') return !amHost() ? null : [h('button', { className: 'btn wide' + (P.seats.length < 2 ? ' hot' : ''), click: letIn }, 'Let a phone in'),
      h('p', { className: 'small', style: 'margin-top:8px' }, 'First everybody joins the same Wi-Fi or hotspot. It needs no internet. Then they open Last Feather and choose Play nearby.')];
    if (way === 'nearby') return amHost() ? inviteFromApp() : null;
    const url = inviteLink();
    const parts = [h('div', { className: 'code' }, h('div', null, h('span', null, 'Table code'), h('strong', null, P.code)),
      url ? h('button', { className: 'btn', click: () => send(url) }, canSend ? 'Send link' : 'Copy link') : h('button', { className: 'btn', click: () => copy(P.code, 'Code copied') }, 'Copy code'))];
    if (window.claude && way === 'online') {
      parts.push(h('p', { className: 'small', style: 'margin-top:10px' }, amHost()
        ? 'Friends need an invitation to this page first, once. Then send them the link or the code.' : 'More people can join with this code.'));
      if (amHost()) parts.push(h('div', { className: 'btns', style: 'margin-top:8px' }, h('claude-share', { hidden: true }, h('button', { className: 'btn' }, 'Share this page')), h('button', { className: 'btn', click: modes }, 'How to invite')));
    } else if (url && amHost()) parts.push(h('div', { className: 'qr', html: Q.svg(url) }), h('p', { className: 'small', style: 'text-align:center' }, 'Point a phone camera at it, or open ', h('span', { className: 'addr' }, url)));
    return parts;
  }
  let tab = 1; // of the two codes, the one on show: a camera should not see both
  /** The Android app: a Wi-Fi of its own if need be, and the page for everybody who joins it. */
  function inviteFromApp() {
    const info = link.info || {}, url = inviteLink(), can = !!(window.LFNative && window.LFNative.wifi), esc = (x) => x.replace(/([\\;,:"])/g, '\\$1');
    const code = (title, qr, ...text) => [title ? h('h3', { style: 'margin-top:4px' }, title) : null, h('div', { className: 'qr', html: Q.svg(qr) }), h('p', { className: 'small', style: 'text-align:center' }, ...text)];
    const game = (title) => code(title, url, 'Or open ', h('span', { className: 'addr' }, url));
    return [
      info.ssid ? [h('div', { className: 'pickone two' }, [[1, '1. Join the Wi-Fi'], [2, '2. Open the game']].map(([k, t]) => h('button', { 'aria-pressed': String(k === tab), click: () => { tab = k; renderLobby(); } }, t))),
        tab === 1 ? code('', `WIFI:T:WPA;S:${esc(info.ssid)};P:${esc(info.pass || '')};;`, 'First everybody points their camera here. Name ', h('b', null, info.ssid), ', password ', h('span', { className: 'addr' }, info.pass), '. If a phone warns that there is no internet, stay connected.')
          : url ? game('') : h('p', { className: 'small', style: 'margin-top:12px' }, 'One moment, the code is on its way.')]
        : url ? game('On the same Wi-Fi, point a camera here') : h('p', null, 'This phone is not on a Wi-Fi.'),
      can && !info.ssid ? [h('button', { className: 'btn wide' + (url ? '' : ' hot'), style: 'margin-top:10px', click: () => { S.wake(); tab = 1; note('Making a Wi-Fi', true); window.LFNative.wifi(); } }, 'Make a Wi-Fi for the others'),
        h('p', { className: 'small', style: 'margin-top:6px' }, 'For a plane, a train, or anywhere without Wi-Fi. It needs no mobile network, and iPhones can join it too.')] : null,
      info.name ? h('p', { className: 'small', style: 'margin-top:10px' }, 'Android phones with this app can use Bluetooth instead. This phone is called ', h('b', null, info.name), '.') : null];
  }

  const lastLevel = () => { const b = P.seats.filter((x) => x.k === 'b'); return b.length ? b[b.length - 1].l : 'normal'; };
  function addPerson() {
    const n = P.seats.filter((x) => x.k === 'h').length + 1;
    link.seat({ name: 'Player ' + n, bird: (me.bird + n) % T.BIRDS, tok: 'p' + Date.now() });
  }
  /** The first question to Claude asks for permission, so ask it on the tap that chose Claude. */
  async function allowed() {
    if (sampler.ok) return true;
    note('Asking Claude', true);
    try { await sampler.fn('Reply with only the word: ready', { modelTier: 'quick' }); sampler.ok = true; note(''); return true; } catch (e) {
      note('Claude cannot join right now');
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
    if (way === 'pass') store.set('people', mine.map((m) => P.seats[m.s]).filter((x) => !plain(x.n)).map((x) => ({ name: x.n, bird: x.b })));
    if (way !== 'solo') return;
    store.set('solo', { bots: P.seats.filter((x) => x.k !== 'h').map((x) => (x.k === 'c' ? 'claude' : x.l)), rules: P.rules });
  }

  // ---- playing ---------------------------------------------------------

  const flockTag = (f) => { const x = h('span', { html: A.mark(f) }); x.append(E.FLOCKS[f]); return x; };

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
      list.push({ s, n: x.n, b: x.b, count: g.counts[s], on: g.turn === s, off: x.off, think: P.ask === s, due: g.turn === s && P.due > 0 ? P.due : 0 });
    }
    drawWires(list, { dir: g.dir, blow: true });

    // the piles
    setPile(g.top);
    sunIn(g.flock);
    const nest = $('nest');
    if (!nest.children.length) nest.innerHTML = A.back() + A.back() + A.back() + '<i></i>';
    nest.querySelector('i').textContent = g.nest;
    const fl = $('flock'), c = A.FLOCK[g.flock];
    fl.style.cssText = `--c:${c.c};--ink2:${c.ink}`;
    fl.replaceChildren(...flockTag(g.flock).childNodes);
    $('sum').textContent = V.hit ? '+' + V.hit.n : '';

    drawMe(V);
    controls(P, mine);
    drawHand(news);
    if (way === 'demo') coach();
    layout();
    if (sheet.open && sheet.dataset.kind === 'pick' && g.turn !== cur) close(null);
    if (news.length && g.turn === cur && !veil && news.some((e) => e.e !== 'say' && e.e !== 'call')) S.turn();
  }

  function drawMe(V) {
    const box = $('mybird');
    if (cur < 0) { box.replaceChildren(); box.dataset.key = ''; box.className = ''; return; }
    const x = P.seats[cur], k = V.counts[cur], key = JSON.stringify([cur, k, x.b, x.n]);
    if (box.dataset.key !== key) {
      const b = box.querySelector('.bubble');
      box.dataset.key = key;
      box.innerHTML = A.bird(x.b, Math.min(k, 9)) + `<div class="tag"><b>${k}</b></div>`;
      if (way !== 'demo') box.append(h('p', { className: 'nick' }, h('span', { dir: 'auto' }, x.n), h('i', { html: PEN })));
      if (b) box.append(b);
    }
    box.classList.toggle('on', V.turn === cur);
    box.classList.toggle('named', way !== 'demo');
  }

  function urgent(p, m) { if (p.phase === 'play' && P && P.phase === 'play' && cur >= 0 && !veil) controls(p, m, true); }

  /** What is coming at me, and everything I can do about it. */
  function blowing(hit, from, o) {
    const mine = [['gust', '+2'], ['storm', '+4']].filter(([k]) => o.cards.some((id) => E.CARDS[id].k === k)).map((x) => x[1]).join(' or ');
    const ways = [mine && 'put your ' + mine + ' on it', o.doubt && 'doubt it'].filter(Boolean).concat((mine || o.doubt ? 'or ' : '') + 'take ' + hit.n).join(', ');
    return '+' + hit.n + ' from ' + from + '. ' + ways[0].toUpperCase() + ways.slice(1);
  }

  let actKey = '';
  function controls(p, m, only) {
    if (way === 'demo' && busy && only) return; // a lesson speaks when the cards have landed
    const V = viewOf(p), my = myHand(m), msg = $('msg'), acts = $('acts');
    const o = cur >= 0 && !veil ? E.options(V, cur, my.hand, my.drawn) : { cards: [], catch: -1 };
    const mineNow = V.turn === cur && cur >= 0, name = (s) => (s === cur ? 'you' : p.seats[s].n);
    const list = [];
    if (o.catch >= 0) list.push(['catch' + o.catch, 'Catch ' + name(o.catch) + '!', 'call', () => act({ a: 'catch', who: o.catch })]);
    const left = my.hand.length;
    // with three cards only a Magpie can leave one, so its own window asks (pickGift)
    if (o.call && left < 3) list.push(['call', 'Last feather!', 'call', () => { if (left > 1) S.say(); act({ a: 'call' }); }]);
    if (mineNow && V.phase === 'hit') {
      list.push(['take', 'Take ' + V.hit.n, 'hot', () => act({ a: 'draw' })]);
      if (o.doubt) list.push(['doubt', 'Doubt it', '', () => act({ a: 'doubt' })]);
    }
    if (mineNow && V.phase === 'drawn') list.push(['keep', 'Keep it', '', () => act({ a: 'keep' })]);
    if (mineNow && V.phase === 'play' && !o.cards.length) list.push(['draw', 'Draw a feather', 'hot', () => act({ a: 'draw' })]);
    const step = way === 'demo' ? link.step : null;
    if (step && !step.want) list.length = 0;
    if (step && !step.want && !step.end && step.bot === undefined) list.push(['next', 'Next', 'hot', () => link.send({ t: 'next' })]);
    if (step && step.end) list.push(...endOfLesson());
    if (p.ask >= 0 && amHost()) list.push(['hurry', 'Play for ' + p.seats[p.ask].n, 'line', () => link.send({ t: 'hurry' })]);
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
    if (veil) out.push('Pass the phone to ' + x.n);
    else if (o.call && left === 1) out.push('You forgot to call! Tap Last feather! before someone catches you');
    else if (o.call && left === 2 && V.phase === 'play') out.push('Two cards left. Tap Last feather! before you play');
    else if (mineNow && left === 2 && V.called[cur] && o.cards.length) out.push('Ready. Play a card, and everyone hears you call');
    else if (mineNow) {
      if (V.phase === 'hit') out.push(blowing(V.hit, name(V.hit.from), o));
      else if (V.phase === 'drawn') out.push('It fits. Play it, or keep it?');
      else if (o.cards.length) { out.push('Your turn: ', flockTag(V.flock)); if (top.f !== E.ANY) out.push(' or ' + (top.k === 'num' ? 'a ' + top.n : 'a ' + E.NAMES[top.k])); } else out.push('Nothing fits this time');
    } else if (cur < 0 && !mine.length) out.push('You are watching. ' + x.n + ' is on turn');
    else if (cur >= 0 && P.seats[cur].wait) out.push('You join in the next round');
    else if (x.off) out.push('Waiting for ' + x.n + ' to come back');
    else if (p.ask === V.turn) out.push(x.n + ' is thinking');
    else out.push(x.n + ' is on turn');
    msg.replaceChildren(...out);
    const due = document.querySelector('.said .due');
    if (due) due.remove();
    if (mineNow && P.due > 0) document.querySelector('.said').append(h('i', { className: 'due', style: `position:static;display:block;animation-duration:${P.due}ms` }));
  }

  // ---- lessons ---------------------------------------------------------

  let said = null;
  /** Say what the lesson says now, and make the right thing glow. */
  function coach() {
    const st = way === 'demo' && link ? link.step : null;
    document.querySelectorAll('.glow').forEach((x) => x.classList.remove('glow'));
    if (!st) return;
    const msg = $('msg');
    if (st.say && said !== st) msg.textContent = st.say; // a move without words keeps the last ones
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
    return more ? [['on', 'Next lesson', 'hot', () => lesson(n + 1)], ['all', 'All lessons', '', learn]] : [['on', 'Play a real game', 'hot', () => { quit(); solo(); }], ['all', 'All lessons', '', learn]];
  }
  function lesson(n) {
    S.wake();
    const l = D.start(n, whoami());
    l.pace = ENV.pace || 1;
    sit(l, 'demo');
    said = null; actKey = '';
    $('msg').textContent = ''; $('acts').replaceChildren();
    l.on.coach = () => { if (link === l && !busy && P && P.phase === 'play') controls(P, mine); };
    l.on.nudge = (t) => { if (link === l) nudge(t); };
    l.begin();
  }
  function quit() { if (link) link.close(); link = null; P = null; note(''); }
  function learn() {
    quit();
    way = ''; cur = -1; wired = ''; said = null;
    document.body.classList.remove('demo');
    $('where').textContent = 'Learn to play';
    $('talk').hidden = true;
    sunIn(-1);
    drawWires([[2, 6], [0, 7], [5, 1]].map(([b, k], i) => ({ s: i, n: '', b, count: k, badge: '' })), { dir: 1, blow: true });
    const done = passed(), first = D.LESSONS.findIndex((_, i) => !done.includes(i));
    const tick = (on) => h('span', { className: 'tick' + (on ? ' on' : ''), html: '<svg viewBox="0 0 24 24"><path d="M5 13l5 5 9-11"/></svg>' });
    const row = (pic, title, about, fn, end) => h('button', { className: 'lesson', click: fn }, h('span', { html: pic === 'bald' ? A.bird(5, 1) : A.card(D.card(pic)) }), h('span', null, h('b', null, title), h('small', null, about)), end || h('span'));
    $('learn').replaceChildren(
      h('div', { className: 'scroll' },
        D.LESSONS.map((L, i) => row(L.pic, (i + 1) + '. ' + L.title, L.about, () => lesson(i), tick(done.includes(i)))),
        h('h3', null, 'To look up'),
        row('mixed', 'All cards at a glance', 'What each one does, and stacking +2 and +4', howto),
        row('C9', 'Points and penalties', 'What cards are worth, and what a forgotten call costs', guide),
        row('Kp', 'Ways to play, and inviting friends', 'Solo, one phone, or everyone on their own', modes)),
      h('div', { className: 'foot' }, h('button', { className: 'btn hot wide', click: () => (first < 0 ? solo() : lesson(first)) }, first < 0 ? 'Play a real game' : first ? 'Go on with lesson ' + (first + 1) : 'Start the demo')));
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
    for (let w = Math.max(58, Math.min(W * 0.195, 88)); ; w *= 0.92) {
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
  function drawHand(news) {
    const box = $('hand'), my = myHand();
    const hand = veil || cur < 0 ? [] : my.hand.slice().sort(E.byHand);
    const V = viewOf(P), o = cur >= 0 ? E.options(V, cur, my.hand, my.drawn) : { cards: [] };
    const W = box.clientWidth, L = plan(Math.max(1, hand.length), W, innerHeight * (sideways() ? 0.6 : 0.335));
    box.style.height = L.tall + 'px';
    box.style.setProperty('--w', L.w + 'px');
    const nest = $('nest').getBoundingClientRect(), base = box.getBoundingClientRect();
    const keep = new Map();
    const came = held.size > 0 && news && news.length;
    hand.forEach((id, i) => {
      let x = held.get(id);
      const row = Math.floor(i / L.per), inRow = Math.min(L.per, hand.length - row * L.per), k = i - row * L.per;
      const left = (W - (L.w + (inRow - 1) * L.step)) / 2, mid = k - (inRow - 1) / 2;
      const arc = L.rows === 1 && inRow > 2;
      const to = `translate(${(left + k * L.step).toFixed(1)}px,${(10 + row * L.drop + (arc ? mid * mid * 0.7 : 0)).toFixed(1)}px)${arc ? ` rotate(${(mid * 1.2).toFixed(2)}deg)` : ''}`;
      const isNew = !x;
      if (isNew) {
        x = h('button', { className: 'hc', 'data-c': id, html: A.card(id), click: () => tap(id) });
        x.setAttribute('aria-label', E.cardName(id));
        box.append(x);
      }
      x.style.transform = to;
      x.style.zIndex = i + 1;
      x.style.visibility = '';
      const ok = o.cards.includes(id);
      x.className = 'hc' + (ok ? ' ok' : V.turn === cur && !veil ? ' dim' : '') + (my.drawn === id || (isNew && came) ? ' new' : '');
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
      if (V.turn !== cur) note('Not your turn yet');
      else if (V.phase === 'hit') note(!P.rules.stack ? 'Take the feathers' : V.hit.k === 'gust' ? 'Only a +2 or a +4 goes on a +2' : 'Only a +4 goes on a +4');
      else if (V.phase === 'drawn') note('Play the feather you drew, or keep it');
      else note('It has to match ' + E.FLOCKS[V.flock] + (E.CARDS[V.top].f === E.ANY ? '' : ' or the ' + (E.CARDS[V.top].k === 'num' ? 'number' : 'action')));
      return;
    }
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
    return ask((done) => [h('h2', null, 'Which flock now?'), h('div', { className: 'flocks' }, [0, 1, 2, 3].map((f) => {
      const k = hand.filter((x) => x !== id && E.CARDS[x].f === f).length, c = A.FLOCK[f];
      return h('button', { style: `--c:${c.c};--ink:${c.ink}`, click: () => done(f) }, h('span', { html: A.mark(f) }), E.FLOCKS[f], h('small', null, k ? 'You hold ' + k : 'You hold none'));
    }))], { kind: 'pick' });
  }
  function pickGift(id, hand) {
    let g = -1, to = -1, call = false;
    const others = P.seats.map((x, s) => ({ x, s })).filter(({ s }) => s !== cur && s < P.g.n);
    if (others.length === 1) to = others[0].s;
    return ask((done) => {
      const give = h('button', { className: 'btn hot wide', disabled: true, style: 'margin-top:14px', click: () => done({ to, g, call }) }, 'Give it away');
      const check = () => { give.disabled = g < 0 || to < 0; if (g >= 0 && to >= 0) give.textContent = 'Give it to ' + P.seats[to].n; };
      const press = (x) => { for (const y of x.parentNode.children) y.setAttribute('aria-pressed', String(y === x)); check(); };
      const last = hand.length !== 3 ? null : h('div', { className: 'lastone' }, h('p', null, 'This leaves you one card.'), // so the call belongs here
        h('button', { className: 'btn call last', 'aria-pressed': 'false', click: (e) => { call = true; e.currentTarget.setAttribute('aria-pressed', 'true'); S.say(); } }, 'Last feather!'));
      return [h('h2', null, 'Slip a feather away'), h('div', { className: 'few' }, hand.filter((x) => x !== id).sort(E.byHand).map((x) => h('button', { html: A.card(x), 'aria-pressed': 'false', 'aria-label': E.cardName(x), click: (e) => { g = x; press(e.currentTarget); } }))),
        others.length > 1 ? [h('h3', null, 'To whom?'), h('div', { className: 'takers' }, others.map(({ x, s }) => h('button', { 'aria-pressed': 'false', click: (e) => { to = s; press(e.currentTarget); } }, h('span', { html: A.bird(x.b, P.g.counts[s]) }), h('span', null, x.n))))] : null, last, give].flat();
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
    await ask((done) => h('div', { className: 'curtain' }, h('div', { html: A.bird(x.b, P.g.counts[s]) }), h('h2', null, 'Pass the phone to ' + x.n),
      h('button', { className: 'btn hot wide', click: () => { S.wake(); done(1); } }, 'I am ' + x.n)), { firm: true });
    veil = false;
    if (P && P.phase === 'play') { $('mybird').dataset.key = ''; renderPlay([]); }
  }

  $('nest').addEventListener('click', () => {
    S.wake();
    if (!P || P.phase !== 'play' || veil) return;
    const V = viewOf(P), my = myHand(), o = E.options(V, cur, my.hand, my.drawn);
    if (o.draw && V.phase === 'play') act({ a: 'draw' });
    else if (o.draw) note('Tap Take ' + V.hit.n + ' to draw them');
    else note(V.turn === cur ? 'You already drew' : 'Not your turn yet');
  });

  // ---- the end of a round ----------------------------------------------

  function renderOver(news) {
    const g = P.g, more = long() && !g.done; // the match goes on
    const w = g.done && g.champ >= 0 ? g.champ : g.winner, x = P.seats[w];
    const iWon = mine.some((m) => m.s === w), alone = mine.length === 1;
    close(null);
    sunIn(g.flock);
    $('champ').replaceChildren(h('div', { html: A.bird(x.b, 11, { mood: 'glad', dressed: true }) }), h('h2', null, iWon && alone ? (g.done ? 'You win!' : 'Your round!') : x.n + (g.done ? ' wins!' : ' takes the round')));
    held.forEach((y) => y.remove()); held.clear();
    if (way === 'demo') {
      $('over').replaceChildren(h('p', { style: 'font-size:17px;font-weight:600;padding:8px 2px 16px' }, link.step.say),
        h('div', null, endOfLesson().map(([, t, cls, fn]) => h('button', { className: 'btn wide ' + (cls || 'line'), style: 'margin-top:8px', click: fn }, t))));
      if (viewNow() !== 'over') { go('over'); S.win(); fluff(34); }
      return;
    }
    const left = (s) => { // the cards that are left, and what they come to
      const x = h('div', { className: 'left', html: g.hands[s].slice().sort(E.byHand).map((c) => A.card(c)).join('') });
      x.append(h('b', null, '= ' + g.hands[s].reduce((n, c) => n + E.CARDS[c].p, 0)));
      return x;
    };
    fill($('over'),
      long() && (g.done || g.round >= (P.rules.rounds || Infinity)) ? h('p', { className: 'sum' }, g.done ? some(g.scores[w], 'point') + ' after ' + some(g.round, 'round') : 'Level at the top, so one more round decides') : null,
      h('div', { className: 'list' }, standing((y, s) => (s !== g.winner ? left(s) : h('small', null, !long() ? 'First to lose every feather' : 'Out of feathers: +' + g.won))), h('button', { className: 'more', click: guide }, 'What is each card worth?')),
      h('button', { className: 'btn hot wide', id: 'again', click: () => { S.wake(); link.send({ t: 'next' }); } }, g.done ? 'Play again' : 'Next round'),
      amHost() ? h('button', { className: 'btn line wide low', click: async () => { if (!more || await stop()) link.send({ t: 'lobby' }); } }, more ? 'Stop the match' : way === 'solo' ? 'Change rivals or rules' : 'Change the table') : null);
    cur = alone ? mine[0].s : -1;
    if (viewNow() !== 'over') {
      go('over');
      if (news && news.some((e) => e.e === 'over')) { if (iWon || !alone) { S.win(); fluff(g.done ? 60 : 34); } else S.lose(); }
    }
  }
  const stop = () => ask((done) => [h('h2', null, 'Stop the match?'), h('p', { className: 'small', style: 'margin-bottom:14px' }, 'The points so far are cleared.'),
    h('div', { className: 'btns' }, h('button', { className: 'btn hot', click: () => done(1) }, 'Stop'), h('button', { className: 'btn', click: () => done(null) }, 'Keep playing'))]);

  // ---- starting and leaving --------------------------------------------

  function sit(l, w) {
    if (link) link.close();
    document.body.classList.toggle('demo', w === 'demo');
    link = l; way = w; P = null; mine = []; cur = -1; last = 0; queue = []; veil = false; held.forEach((x) => x.remove()); held.clear(); wired = '';
    l.on.state = (p, m) => { if (link === l) onState(p, m); };
    l.on.no = (m) => {
      if (link !== l && !m.out) return;
      if (m.soft) { sentAt = 0; return S.no(); } // the table had already moved on
      note(m.why);
      if (m.out && link === l) { link = null; P = null; store.set('back', null); home(); }
    };
    l.on.status = (s) => { if (link === l) note(s === 'on' ? '' : l.host ? 'No connection. The others are waiting for you' : s === 'wait' ? 'Waiting for the table to come back' : 'The table is out of reach', s !== 'on'); };
    l.on.info = (i) => { if (link === l && i.ssid) note(''); if (link === l && P && P.phase === 'lobby') renderLobby(); };
    if (w !== 'solo') awake();
  }
  const saver = (w) => (t) => { // a match between two rounds is worth coming back to as well
    if (w === 'online' || w === 'nearby' || (t.S && !t.S.done)) store.set('back', { way: w, host: 1, code: t.code, match: t.rules.target > 0 || t.rules.rounds > 1, json: t.dump(), t: Date.now() });
    else store.set('back', null);
  };
  const agent = async ({ text, signal }) => {
    if (!sampler) throw { gone: true };
    try { return await sampler.fn.json(text, { modelTier: 'default', effort: 'low', cache: false, signal }); } catch (e) {
      throw { gone: !['cancelled', 'upstream_error', 'invalid_json', 'empty_completion', 'refused'].includes(e && e.code) };
    }
  };

  function solo() {
    store.set('played', 1);
    const last = store.get('solo') || {};
    sit(N.local({ agent, pace: ENV.pace, rules: last.rules, save: saver('solo') }), 'solo');
    link.seat(Object.assign(whoami(), { tok: 'me' }));
    const bots = Array.isArray(last.bots) && last.bots.length ? last.bots.slice(0, 7) : ['normal', 'normal', 'normal'];
    for (const b of bots) link.send({ t: 'bot', level: b === 'claude' ? 'hard' : b });
    asBefore();
  }
  function pass() {
    sit(N.local({ agent, pace: ENV.pace, save: saver('pass') }), 'pass');
    link.seat(Object.assign(whoami(), { tok: 'me', name: me.name || 'Player 1' }));
    const people = (store.get('people') || []).filter((x) => x && x.name !== me.name).slice(0, 7); // the same family as last time
    if (!people.length) people.push({ name: 'Player 2', bird: (me.bird + 1) % T.BIRDS });
    people.forEach((x, i) => link.seat({ name: x.name, bird: x.bird, tok: 'p' + (i + 2) }));
    asBefore();
  }

  async function resume() {
    const b = store.get('back');
    if (!b) return;
    if (!b.host) return join(b.code, b.way);
    try {
      if (b.way === 'online') {
        if (!(await N.rooms.open())) throw 0;
        sit(await N.rooms.host({ agent, pace: ENV.pace, saved: b.json, save: saver('online') }), 'online');
        link.seat({}); // the seat that was mine
      } else if (b.way === 'nearby') {
        sit((N.nearby.here ? N.nearby : N.near).host({ agent, pace: ENV.pace, saved: b.json, save: saver('nearby') }), 'nearby');
        link.seat({});
      } else {
        sit(N.local({ agent, pace: ENV.pace, saved: b.json, save: saver(b.way) }), b.way);
        for (const x of link.table.seats) if (x.kind === 'human') { x.peer = 'here'; x.on = true; }
        link.table.change([]);
      }
    } catch (e) { store.set('back', null); note('That table is gone'); home(); }
  }

  async function leave() {
    if (!link) return home();
    if (way === 'demo') return learn();
    const playing = P && P.phase !== 'lobby' && !P.g.done, others = P && people() > 1 && way !== 'pass';
    if (playing || (others && amHost())) {
      const kept = way === 'solo' || way === 'pass';
      const yes = await ask((done) => [h('h2', null, 'Leave the table?'),
        h('p', { className: 'small', style: 'margin-bottom:14px' }, kept ? 'The ' + (long() ? 'match' : 'round') + ' stays here, so you can come back to it.' : amHost() && way !== 'online-server' && link.table ? 'You are the host, so the table closes for everyone.' : 'A computer bird plays the rest of your round.'),
        h('div', { className: 'btns' }, h('button', { className: 'btn hot', click: () => done(1) }, 'Leave'), h('button', { className: 'btn', click: () => done(null) }, 'Keep playing'))]);
      if (!yes || !link) return;
    }
    const l = link;
    if (!l.table) { l.send({ t: 'leave' }); setTimeout(() => l.close(), 700); } else l.close();
    if (!(playing && (way === 'solo' || way === 'pass'))) store.set('back', null);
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
    if (fresh) $('go-resume').firstChild.textContent = b.way === 'nearby' ? 'Back to your nearby table' : b.way === 'online' ? 'Back to table ' + b.code : b.match ? 'Back to your match' : 'Back to your last round';
    drawWires([[10, 6], [0, 4], [6, 1], [11, 7]].map(([bird, k], i) => ({ s: i, n: '', b: bird, count: k, badge: '' })), { dir: 1, blow: true });
    $('mybirdpick').innerHTML = A.bird(me.bird, 7);
    go('home');
  }

  // ---- playing with people elsewhere -----------------------------------

  let tables = [], unwatch = null;
  const wsUrl = () => (ENV.ws || (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');

  function needName() { // people should know who is who
    if (me.name) return Promise.resolve(true);
    return ask((done) => {
      const f = h('input', { id: 'askname', maxLength: 14, autocomplete: 'off', placeholder: 'Your name' });
      const ok = () => { const v = T.clean(f.value, 14); if (!v) return f.focus(); me.name = v; store.set('me', me); $('name').value = v; done(true); };
      f.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
      return [h('h2', null, 'What should the others call you?'), f, h('button', { className: 'btn hot wide', style: 'margin-top:12px', click: ok }, 'Continue')];
    });
  }
  /** Without internet there is no point in waiting for it. */
  const NOWEB = N.near.here ? 'No internet. Play nearby works without it' : 'No connection. Check the internet, then try again.';
  const offline = () => { if (relay && navigator.onLine === false) { note(NOWEB); return true; } return false; };
  async function open() {
    S.wake();
    if (offline() || !(await needName())) return;
    if (server) { sit(N.socket(wsUrl(), Object.assign({ t: 'host' }, whoami())), 'online'); keepCode(); asBefore(); return; }
    note('Opening a table', true);
    try {
      sit(await N.rooms.host({ agent, pace: ENV.pace, save: saver('online') }), 'online');
      link.seat(whoami());
      asBefore();
      note('');
    } catch (e) { note(relay ? NOWEB : 'Could not open a table. Try again in a moment.'); }
  }
  async function join(code, how) {
    S.wake();
    code = String(code || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (!ENV.single && code.length !== 4) return note('A table code has four letters');
    if (offline() || !(await needName())) return;
    note('Joining', true);
    try {
      if (server) sit(N.socket(wsUrl(), Object.assign({ t: 'join', code }, whoami())), 'online');
      else {
        if (!(await N.rooms.open())) throw 0;
        sit(await N.rooms.join(code, whoami()), 'online');
      }
      store.set('back', { way: 'online', code, t: Date.now() });
    } catch (e) { note(relay ? NOWEB : 'Could not reach that table'); }
  }
  function keepCode() { // a table on a server outlives this page: remember where it was
    const l = link;
    const t = setInterval(() => { if (link !== l) return clearInterval(t); if (l.code) { store.set('back', { way: 'online', code: l.code, t: Date.now() }); clearInterval(t); } }, 400);
  }

  async function online(code) {
    go('online');
    drawWires([[4, 5], [1, 7], [7, 3]].map(([b, k], i) => ({ s: i, n: '', b, count: k, badge: '' })), { dir: 1, blow: true });
    $('where').textContent = 'Play online';
    const box = $('online');
    const paint = (state) => {
      const f = h('input', { id: 'code', maxLength: 4, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: 'ABCD', value: ($('code') && $('code').value) || code || '' });
      f.onkeydown = (e) => { if (e.key === 'Enter') join(f.value); };
      const joinRow = h('div', { className: 'joinrow' }, h('label', { htmlFor: 'code' }, 'Table code', f), h('button', { className: code ? 'btn hot' : 'btn', style: 'min-height:44px', click: () => join(f.value) }, 'Join'));
      const list = tables.filter((t) => !t.playing);
      let body;
      if (state === 'none') body = relay ? [h('h2', null, 'Online tables need a secure page'), h('p', { className: 'small' }, 'Open the game from an address that starts with https to play with people elsewhere. Solo play and passing the phone work here.')]
        : [h('h2', null, 'Online tables need Claude'), h('p', { className: 'small' }, 'Open this page on claude.ai or in the Claude app, signed in, to play with people elsewhere. Solo play and passing the phone work here.')];
      else if (state === 'asking') body = [h('h2', null, 'Looking for tables')];
      else body = [
        code ? [h('h2', null, 'Join table ' + code), joinRow] : [
          h('button', { className: 'btn hot wide', click: open }, 'Open a table'),
          h('h3', null, 'Or join one'), joinRow],
        list.length ? [h('h3', null, 'Open right now'), list.map((t) => h('div', { className: 'row' }, h('div', { className: 'pic', html: A.bird((t.code.charCodeAt(0) + t.code.charCodeAt(1)) % T.BIRDS, 6) }), h('div', null, h('b', null, t.name + '\u2019s table'), h('small', null, t.n + (t.n === 1 ? ' player' : ' players') + ', code ' + t.code)), h('button', { className: 'btn', click: () => join(t.code) }, 'Join')))] : null,
        h('p', { className: 'small', style: 'margin-top:16px' }, relay ? 'Anyone with the link or the code can join, on an iPhone, an Android phone or a computer. Nobody needs an account.' : server ? 'Everybody who can open this address can play: on the same Wi-Fi, or anywhere if the server is on the internet.'
          : 'Everyone at the table needs a Claude account and an invitation to this page.'),
        h('button', { className: 'btn', style: 'margin-top:10px', click: modes }, 'How to invite friends')];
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
  const noCamera = () => ask((done) => [h('h2', null, 'The camera is needed'), h('p', null, 'The phones find each other by reading a code from the other screen. Allow the camera for this page, then try again.'), h('button', { className: 'btn hot wide', style: 'margin-top:14px', click: () => done(1) }, 'Got it')]);
  const eyes = async () => { S.wake(); note('Opening the camera', true); try { return await Near.camera(); } catch (e) { noCamera(); return null; } finally { note(''); } };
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
        h('button', { className: 'btn line wide', style: 'margin-top:12px', click: () => done(other ? 'back' : null) }, other || 'Cancel')];
    }).then((x) => { stop(); return x; });
  }

  /** The host lets one phone in: it reads my code, then I read its code. */
  async function letIn() {
    const l = link, stream = await eyes();
    if (!stream) return;
    let code = null;
    try {
      while (link === l) {
        if (!code) try { code = await l.air.offer(); } catch (e) { note('This phone is not on a Wi-Fi. Join one or a hotspot first'); return; }
        const next = await ask((done) => [h('h2', null, 'Let a phone in'), h('p', { className: 'small' }, 'On the other phone: Play nearby, then Scan the host\u2019s code.'),
          h('div', { className: 'qr', html: Q.svg(pageUrl() + '#' + code) }), h('button', { className: 'btn hot wide', click: () => done(1) }, 'Next: read their code')]);
        if (!next) return;
        const got = await scanSheet('Now read theirs', 'Point this phone at the code on the other phone.', stream, (t) => {
          if (l.air.fits(t)) return t;
          if (Near.unpack(t)) note('That code is from an earlier try. Show my code again');
          return null;
        }, 'Show my code again');
        if (got === 'back') continue;
        if (!got) return;
        code = null;
        note('Connecting', true);
        try { await l.air.accept(got); note('Connected'); S.call(); return; } catch (e) {
          note('');
          if (!(await ask((done) => [h('h2', null, 'The phones cannot reach each other'), h('p', null, 'Both have to be on the same Wi-Fi or hotspot. Some public Wi-Fi keeps phones apart; a hotspot does not.'), h('button', { className: 'btn hot wide', style: 'margin-top:14px', click: () => done(1) }, 'Try again')]))) return;
        }
      }
    } finally { rest(stream); if (link === l) l.air.cancel(); }
  }

  async function scanHost() {
    const stream = await eyes();
    if (!stream) return;
    const got = await scanSheet('Scan the host\u2019s code', 'It is on the host\u2019s screen, after Let a phone in.', stream, (t) => {
      const d = Near.unpack(t);
      if (d && d.kind === Near.OFFER) return t;
      if (/^http:\/\/(192\.168|10|172)\.[\d.]+:\d+\/?(#\w*)?$/.test(t)) { location.href = t; return t; } // the Android app is the host: its page has the table
      if (/^WIFI:/.test(t)) note('That code is for the Wi-Fi. Read it with the Camera app');
      return null;
    });
    if (got && Near.unpack(got)) await comeIn(got);
    rest(stream);
  }
  /** I have read the host's code. Show mine, and wait until the host has read it. */
  async function comeIn(text) {
    if (!(await needName())) return;
    let line;
    note('One moment', true);
    try { line = await Near.join(text); note(''); } catch (e) { note(e.code === 'no-network' ? 'This phone is not on a Wi-Fi yet' : 'That is not the code of a table'); return; }
    line.ready.then(() => close(1), () => {});
    const ok = await ask((done) => [h('h2', null, 'Show this to the host'), h('p', { className: 'small' }, 'The host taps Next and points their camera at it. Keep it in view until the table appears.'),
      h('div', { className: 'qr', html: Q.svg(pageUrl() + '#' + line.answer) }), h('button', { className: 'btn line wide', click: () => done(null) }, 'Cancel')], { firm: true });
    if (!ok) return line.close();
    S.call();
    sit(N.near.join(line, whoami()), 'nearby');
  }

  function nearMenu() {
    go('online');
    $('where').textContent = 'Play nearby';
    drawWires([[5, 5], [2, 7], [8, 4]].map(([b, k], i) => ({ s: i, n: '', b, count: k, badge: '' })), { dir: 1, blow: true });
    $('online').replaceChildren(h('div', { className: 'scroll' },
      h('button', { className: 'btn hot wide', click: async () => { S.wake(); if (!(await needName())) return; sit(N.near.host({ agent, pace: ENV.pace, save: saver('nearby') }), 'nearby'); link.seat(whoami()); asBefore(); } }, 'Open a table'),
      h('h3', null, 'Or join one'), h('button', { className: 'btn wide', click: () => { S.wake(); scanHost(); } }, 'Scan the host\u2019s code'),
      h('p', { className: 'small', style: 'margin-top:16px' }, 'For phones on the same Wi-Fi or hotspot. It needs no internet: the cards go straight from phone to phone.'),
      h('button', { className: 'btn', style: 'margin-top:10px', click: plane }, 'How to play on a plane')));
    layout();
  }

  /** Is the whole game on this phone (sw.js), so that it opens without internet? */
  const kept = async () => { try { return !!(navigator.serviceWorker && navigator.serviceWorker.controller && await caches.match('js/jsqr.js')); } catch (e) { return false; } };
  /** Flight mode, step by step. */
  async function plane() {
    const app = N.nearby.here, ready = app || await kept();
    return ask((done) => [h('h2', null, 'On a plane'),
      app ? null : h('p', { className: 'state' + (ready ? ' good' : '') }, ready ? 'Saved on this phone: it opens without internet.' : 'Not saved on this phone yet. Stay online for a moment, then open this page again.'),
      h('ol', { className: 'steps' }, (app ? ['Switch on flight mode, then switch Wi-Fi and Bluetooth back on.',
        'Choose Play nearby, then Open a table on this phone.',
        'Tap Make a Wi-Fi for the others. You get two codes, one for the Wi-Fi and one for the game.',
        'iPhones, and phones without this app: flight mode on, Wi-Fi on. Point the camera at code 1 to join the Wi-Fi, then at code 2 to open the game. There is nothing to install.',
        'Android phones with this app can use Bluetooth instead.']
        : ['Before you fly, open this page once on every phone while there is internet. On an iPhone, add it to the Home Screen and open it from there once.',
          'On board, switch on flight mode, then switch Wi-Fi back on.',
          'One Android phone makes the Wi-Fi: best with the Last Feather app, or else with its own hotspot. An iPhone cannot do that in flight mode.',
          'Everybody joins that Wi-Fi. If a phone warns that there is no internet, stay connected.',
          'With the app, its screen shows two codes for the others to scan. Without it, choose Play nearby here: one opens a table, the others scan in.']).map((x) => h('li', null, x))),
      h('p', { className: 'small' }, 'No Wi-Fi at all? Pass the phone needs no connection. Bluetooth only works between Android phones with the app, because an iPhone\u2019s browser cannot use it.'),
      h('p', { className: 'small', style: 'margin-top:8px' }, 'Phones differ, so try it once at home in flight mode. On board the airline decides what phones may do; if in doubt, ask the crew.'),
      !app && ENV.apk ? h('p', { className: 'small', style: 'margin-top:8px' }, h('a', { href: ENV.apk, download: '' }, 'Download the Android app')) : null,
      h('button', { className: 'btn hot wide', style: 'margin-top:14px', click: () => done(1) }, 'Got it')]);
  }

  // ---- the Android app: people in the same room ------------------------

  function nearbyMenu() {
    if (!N.nearby.here) return nearMenu();
    go('online');
    $('where').textContent = 'Play nearby';
    drawWires([[5, 5], [2, 7]].map(([b, k], i) => ({ s: i, n: '', b, count: k, badge: '' })), { dir: 1, blow: true });
    const box = $('online'), found = h('div');
    const seen = new Set();
    const search = async () => {
      if (!(await needName())) return;
      found.replaceChildren(h('p', { className: 'small', style: 'padding:8px 0' }, 'Looking for phones. The host has to have a table open.'));
      seen.clear();
      N.nearby.scan((d) => {
        if (seen.has(d.addr)) return;
        seen.add(d.addr);
        found.append(h('div', { className: 'row', style: 'grid-template-columns:minmax(0,1fr) auto' }, h('div', null, h('b', null, d.name || 'Phone without a name'), h('small', null, d.paired ? 'Paired' : 'Nearby')),
          h('button', { className: 'btn', click: () => { S.wake(); sit(N.nearby.join(d.addr, whoami()), 'nearby'); note('Connecting', true); } }, 'Join')));
      }, (why) => found.append(h('p', { className: 'small' }, why)));
    };
    box.replaceChildren(h('div', { className: 'scroll' },
      h('button', { className: 'btn hot wide', click: async () => { S.wake(); if (!(await needName())) return; sit(N.nearby.host({ save: saver('nearby') }), 'nearby'); link.seat(whoami()); asBefore(); } }, 'Open a table on this phone'),
      h('p', { className: 'small', style: 'margin-top:8px' }, 'Phones with this app join over Bluetooth. Any phone or computer on the same Wi-Fi, or on this phone\u2019s hotspot, joins in its browser.'),
      h('h3', null, 'Or join one'), h('button', { className: 'btn', click: search }, 'Look for a table over Bluetooth'), found,
      h('p', { className: 'small', style: 'margin-top:14px' }, 'On Wi-Fi, point your camera at the code on the host\u2019s screen.'),
      h('button', { className: 'btn', style: 'margin-top:10px', click: plane }, 'How to play on a plane')));
    layout();
  }

  // ---- ways to play, and inviting --------------------------------------

  function modes() {
    const part = (t, d) => h('div', { className: 'rule', style: 'display:block' }, h('b', null, t), h('small', { style: 'font-size:15px' }, d));
    const steps = (list) => h('ol', { className: 'steps' }, list.map((x) => h('li', null, x)));
    const web = !!window.claude;
    return ask((done) => [
      h('h2', null, 'Ways to play'),
      part('Solo', 'You against 1 to 7 computer birds: easy, normal or hard.' + (sampler ? ' Claude can take a seat too.' : '')),
      part('Pass the phone', '2 to 8 people share one screen. Between turns it hides the cards and says who is next.'),
      $('go-online').hidden ? null : part('Online', 'Everyone on their own phone, anywhere. One person opens a table, the others type its four-letter code.'),
      N.nearby.here ? part('Nearby', 'One phone opens a table. Others join over Bluetooth with this app, or in a browser on the same Wi-Fi. This phone can make that Wi-Fi itself.')
        : site && N.near.here ? part('Nearby', 'Everyone on their own phone, on the same Wi-Fi or hotspot. No internet needed.') : null,
      N.nearby.here || (site && N.near.here) ? h('button', { className: 'btn', style: 'margin-top:12px', click: () => { done(1); plane(); } }, 'How to play on a plane') : null,
      web ? [h('h3', null, 'Inviting friends to play online'),
        h('p', { className: 'small', style: 'margin-bottom:6px' }, 'Each friend is invited to this page once. After that, a code is enough.'),
        steps(['Open this page on claude.ai in a browser, or in the desktop app. The phone app cannot send invitations.',
          'Choose Share, type your friend\u2019s email address, and choose Invite. Viewer is enough.',
          'Your friend opens the email, chooses View invitation and signs in. A free Claude account will do.',
          'You choose Play online, then Open a table, and send them the four letters.',
          'They choose Play online on this page and type the code.']),
        h('p', { className: 'small' }, 'A public link lets people practise and play solo, but not join your table.'),
        h('claude-share', { hidden: true }, h('button', { className: 'btn wide', style: 'margin-top:10px' }, 'Share this page'))]
        : (server || relay) && !ENV.single ? [h('h3', null, 'Inviting friends'), steps(['Choose Play online, then Open a table.', 'Send your friends the link, or let them point their camera at the code on your screen.', 'They type a name and they are in. Nobody needs an account.'].concat(relay ? 'The table lives on your phone, so keep this page open while you play.' : []))] : null,
      site ? [h('h3', null, 'Keeping it on your phone'), h('p', { className: 'small' }, 'On an iPhone or iPad, open this page in Safari, tap Share, then Add to Home Screen. On Android, open the menu in Chrome and choose Add to Home screen. It then opens like an app' + (window.isSecureContext ? '. Open it from there once while there is internet, and later it also works without.' : '.')),
        ENV.apk ? [h('h3', null, 'Without any internet'), h('p', { className: 'small' }, 'The Android app can make a Wi-Fi of its own, which iPhones join in flight mode too. With other Android phones it also plays over Bluetooth. ', h('a', { href: ENV.apk, download: '' }, 'Download the Android app'), '.')] : null] : null,
      h('button', { className: 'btn hot wide', style: 'margin-top:14px', click: () => done(1) }, 'Got it')]);
  }

  // ---- how to play -----------------------------------------------------

  function howto() {
    const f = (fl, k, n) => E.CARDS.find((c) => c.f === fl && c.k === k && c.n === (n === undefined ? -1 : n)).id;
    const line = (id, name, text) => h('div', { className: 'cardrow' }, h('div', { html: A.card(id) }), h('p', null, h('b', null, name), text));
    return ask((done) => [
      h('h2', null, 'How to play'),
      h('p', null, 'Be the first to lose every feather. On your turn, play one card that matches the pile by flock (its colour and sign) or by number.'),
      h('div', { className: 'cards3', html: [f(0, 'num', 7), f(0, 'num', 2), f(1, 'num', 7)].map((x) => A.card(x)).join('') }),
      h('p', { className: 'small' }, 'On a Flamingo 7, any Flamingo fits, and so does any 7. Nothing fits? Draw one; if that fits, you may play it.'),
      h('h3', null, 'Cards that do something'),
      line(f(0, 'perch'), 'Perch', 'The next player misses a turn.'),
      line(f(1, 'cross'), 'Crosswind', 'The wind turns, and with it the order of play. With two players you go again.'),
      line(f(2, 'gust'), 'Gust', 'The next player draws 2 and misses a turn, unless they put a +2 or a +4 on it.'),
      line(f(3, 'magpie'), 'Magpie', 'Slip one of your own feathers to a rival. You always keep at least one.'),
      line(f(4, 'mixed'), 'Mixed flock', 'Fits on anything. You choose the flock.'),
      line(f(4, 'storm'), 'Storm', 'Fits on anything. You choose the flock and the next player draws 4 and misses a turn. If they doubt you and you held the old flock, you draw 4 instead. If you did not, they draw 6.'),
      h('h3', null, 'Stacking +2 and +4'),
      P && !P.rules.stack ? h('p', null, 'This table plays without stacking: whoever is hit draws.') : [
        h('div', { className: 'stacks' }, [['gust', 'gust'], ['gust', 'storm'], ['storm', 'storm'], ['storm', 'gust']].map(([low, top]) => {
          const no = low === 'storm' && top === 'gust', sign = (k) => (k === 'gust' ? '+2' : '+4');
          return h('div', { className: no ? 'not' : '' }, h('div', { html: A.card(f(low === 'gust' ? 2 : 4, low)) + A.card(f(top === 'gust' ? 0 : 4, top)) }), h('b', null, sign(top) + ' on ' + sign(low)), h('small', null, no ? 'No' : 'Yes'));
        })),
        h('p', null, 'The numbers add up: a +4 on a +2 makes 6. The first who adds nothing draws them all and misses a turn. A +4 used this way cannot be doubted.')],
      h('h3', null, 'Last feather!'),
      h('p', null, 'When you hold two cards and one of them fits, a yellow button appears: Last feather! Tap it, then play, and everyone hears you. A Magpie can take you from three cards to one; then the button is in its window.'),
      h('p', { style: 'margin-top:8px' }, 'The game only lets you call when it is true. If you forget, anyone can catch you until the next player moves, and you draw 2.'),
      h('h3', null, 'Points'),
      h('p', null, 'Whoever goes out scores what the others still hold: numbers at face value, action cards 20, wild cards 50.'),
      h('p', { style: 'margin-top:8px' }, 'Before you deal, choose Play for: one round, a number of rounds (most points wins), or a number of points (first to reach it wins).'),
      h('button', { className: 'btn wide', style: 'margin-top:14px', click: guide }, 'Points and penalties'),
      h('button', { className: 'btn hot wide', style: 'margin-top:16px', click: () => done(1) }, 'Got it'),
      way === 'demo' || viewNow() === 'learn' ? null : h('button', { className: 'btn line wide', style: 'margin-top:8px', click: () => done('learn') }, 'Try it in the demo')]).then((x) => { if (x === 'learn') (link ? leave().then(() => { if (!link) learn(); }) : learn()); });
  }

  /** What each card is worth, and what mistakes cost, by the rules of this table if there is one. */
  function guide() {
    S.wake();
    const r = (P && P.rules) || E.RULES;
    const cards = (list) => list.map((x) => A.card(D.card(x))).join('');
    const worth = (list, n, text) => h('div', { className: 'worth' }, h('div', { html: cards(list) }), h('p', null, h('b', null, n), text));
    const cost = (what, n, lost) => h('div', { className: 'cost' }, h('p', null, what, lost ? h('small', null, 'and you miss a turn') : null), h('b', null, n));
    return ask((done) => [
      h('h2', null, 'Points and penalties'),
      h('h3', null, 'What each card is worth'),
      worth(['F0', 'K5', 'C9'], '0 to 9', 'Number cards count what they show.'),
      worth(['Fp', 'Kx', 'Cg'].concat(r.magpie ? 'Rm' : []), '20 each', 'Perch, Crosswind, Gust (+2)' + (r.magpie ? ', Magpie.' : '.')),
      worth(['mixed', 'storm'], '50 each', 'Mixed flock, Storm (+4).'),
      h('p', { style: 'margin-top:12px' }, 'Whoever goes out first scores all the cards that the others still hold. If Mette goes out while you hold these, she gets 77 points:'),
      worth(['R7', 'Cg', 'storm'], '7 + 20 + 50', '= 77 points'),
      h('h3', null, 'If you forget \u201cLast feather!\u201d'),
      h('p', null, 'Say it before you play the card that leaves you one. If you forget:'),
      h('ol', { className: 'steps' }, ['Until the next player moves, anyone can tap Catch. You draw 2 cards, and they count as points against you too.',
        'If you notice it first, tap Last feather! and you are safe.', 'Once the next player has played or drawn, nobody can catch you any more.'].map((x) => h('li', null, x))),
      h('p', { className: 'small' }, 'Computer birds watch you as well. Easy ones seldom notice, hard ones nearly always do.'),
      h('h3', null, 'What else costs you cards'),
      cost('A Gust lands on you', '2 cards', 1), cost('A Storm lands on you', '4 cards', 1),
      r.stack ? cost('A stack of +2 and +4 lands on you', 'the sum', 1) : null,
      r.doubt ? [cost('Your Storm was a bluff, and it was doubted', '4 cards'), cost('You doubted an honest Storm', '6 cards', 1)] : null,
      h('button', { className: 'btn hot wide', style: 'margin-top:16px', click: () => done(1) }, 'Got it')]);
  }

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
  $('talk').addEventListener('click', () => ask((done) => [h('h2', null, 'Say it'), h('div', { className: 'btns' }, CHIRPS.map((t, x) => h('button', { className: 'btn', click: () => { done(1); if (link) link.send({ t: 'say', s: cur, x }); } }, t)))]));
  const quiet = store.get('quiet');
  S.on = !quiet;
  $('sound').setAttribute('aria-pressed', String(!quiet));
  $('sound').addEventListener('click', () => { S.on = !S.on; store.set('quiet', !S.on); $('sound').setAttribute('aria-pressed', String(S.on)); if (S.on) setTimeout(() => S.say(), 60); });

  /** The Android back button: true if the page had something to close. */
  window.LFBack = () => {
    if (sheet.open) { if (!sheet.querySelector('.curtain')) close(null); return true; }
    if (viewNow() === 'home') return false;
    $('back').click();
    return true;
  };

  let sized = 0;
  addEventListener('resize', () => { cancelAnimationFrame(sized); sized = requestAnimationFrame(() => { wired = ''; if (P && link) { if (!busy) render([]); } else if (viewNow() === 'home') home(); else if (viewNow() === 'learn') learn(); layout(); }); });

  if (site) { // on a phone's Home Screen it opens like an app, and solo play needs no connection
    document.head.append(h('link', { rel: 'manifest', href: 'manifest.webmanifest' }));
    if (window.isSecureContext && navigator.serviceWorker) navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  if (N.nearby.here) { $('go-nearby').hidden = false; $('go-online').hidden = !ENV.ws && !relay; }
  else if (relay && site && N.near.here) { $('go-nearby').hidden = false; $('go-nearby').querySelector('span').textContent = 'Same Wi-Fi, no internet needed'; }
  if (server) $('go-online').querySelector('span').textContent = ENV.single ? 'Join the table on this phone' : 'Same Wi-Fi or anywhere, with a four-letter code';
  if (relay) $('go-online').querySelector('span').textContent = 'Anywhere, over the internet';
  for (const [el, c] of [[$('go-online').parentNode, 'two'], [$('home'), 'five']]) el.classList.toggle(c, !$('go-online').hidden && !$('go-nearby').hidden);
  if (window.claude && window.claude.use) {
    window.claude.use('sample').then((fn) => { if (fn) { sampler = { fn, ok: false }; if (P && P.phase === 'lobby') renderLobby(); } }, () => {});
    N.rooms.open();
  }

  home();
  if (document.fonts) document.fonts.ready.then(layout);
  const code = /^#([A-Za-z]{4})$/.exec(location.hash);
  if (ENV.single) join(''); // this address has one table, on somebody's phone
  else if (code) online(code[1].toUpperCase());
  else if (N.near.here && Near.unpack(location.hash)) { // the Camera app read a host's code
    const text = location.hash;
    history.replaceState(null, '', pageUrl());
    nearMenu();
    ask((done) => [h('h2', null, 'Join this table?'), h('p', { className: 'small' }, 'Stay on the same Wi-Fi or hotspot as the host.'), h('button', { className: 'btn hot wide', style: 'margin-top:14px', click: () => done(1) }, 'Join')]).then((x) => { if (x) { S.wake(); comeIn(text); } });
  }
}
