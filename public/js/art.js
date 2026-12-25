/* Last Feather: everything drawn. All of it is SVG made here, as strings.
 *
 *   LFArt.sprite()            the shared shapes; put once in the page
 *   LFArt.card(id)            a card face, viewBox 100 x 148
 *   LFArt.back()              a card back
 *   LFArt.bird(kind, n, o)    a bird on a wire with n feathers fanned behind it, or
 *                             a player's own picture (o.face, see face.js) in its place
 *   LFArt.name(id)            what a card is called, in the language of the page
 *   LFArt.mark(flock)         the small sign of a flock, so colour is never the only clue
 */
(function (root) {
  'use strict';
  const E = root.LFEngine, L = root.LFLang;
  const num = (n) => (L ? L.num(n) : String(n));
  const far = () => !!L && L.now === 'fa'; // Persian digits are drawn smaller and look different

  // ---- flocks ----------------------------------------------------------

  const FLOCK = [
    { c: '#e8476b', lt: '#ff9fb1', dk: '#a31d44', ink: '#fffaf2' }, // Flamingo
    { c: '#0b8d9a', lt: '#73d4d6', dk: '#04525d', ink: '#fffaf2' }, // Kingfisher
    { c: '#f6b426', lt: '#ffe18e', dk: '#b87400', ink: '#3d2400' }, // Canary
    { c: '#5f4bb0', lt: '#ad9fe9', dk: '#2f2269', ink: '#fffaf2' }, // Raven
    { c: '#211a3a', lt: '#574b85', dk: '#120d24', ink: '#fffaf2' }, // any
  ];

  // Signs: a plume, a drop, a sun, a moon. Drawn in a 24 x 24 box.
  const MARK = [
    '<path d="M12 22C12 14 10 9 4 5c-3 5-1 12 8 17Zm0 0c0-8 2-13 8-17 3 5 1 12-8 17Zm0-1C8 14 9 6 12 1c3 5 4 13 0 20Z"/>',
    '<path d="M12 1c5 7 8 10 8 14a8 8 0 0 1-16 0c0-4 3-7 8-14Z"/>',
    '<path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10ZM10.700 1h2.600v4h-2.600zM10.700 19h2.600v4h-2.600zM1 10.700h4v2.600H1zM19 10.700h4v2.600h-4zM3.500 5.300l1.800-1.800 2.800 2.800-1.800 1.800zM15.900 17.700l1.800-1.800 2.800 2.800-1.800 1.800zM3.500 18.700l2.800-2.800 1.800 1.800-2.800 2.800zM15.900 6.300l2.800-2.800 1.800 1.800-2.800 2.800z"/>',
    '<path d="M15 1.500A10.800 10.800 0 1 0 22.500 17 9.300 9.300 0 0 1 15 1.500Z"/>',
  ];

  // ---- the feathers on the number cards, one shape per flock -----------

  const barbs = (list) => list.map((d) => `<path d="${d}"/>`).join('');
  const FEATHER = [
    // Flamingo: soft and scalloped
    `<path fill="var(--lt)" d="M44 136c-14-6-13-20-7-26-10-8-6-22 3-26-6-10 1-22 11-24-2-11 8-22 18-23 2-10 12-19 25-21 5 14 2 26-6 33 5 9 2 21-7 26 2 11-4 21-14 24 0 10-7 20-15 22-1 8-4 13-8 15Z"/>
     <path fill="var(--dk)" opacity=".22" d="M94 16c5 14 2 26-6 33 5 9 2 21-7 26 2 11-4 21-14 24 0 10-7 20-15 22-1 8-4 13-8 15l-4-3C52 92 72 48 94 16Z"/>`,
    // Kingfisher: slim, pointed, barred
    `<path fill="var(--lt)" d="M42 138C24 112 40 52 92 10c10 54-10 108-50 128Z"/>
     <path fill="var(--dk)" opacity=".22" d="M92 10c10 54-10 108-50 128l-3-6C48 86 66 44 92 10Z"/>
     <g fill="var(--c)"><path d="M33 98l18-9 25 6-4 9-22-5-17 8zM36 78l20-10 30 6-2 9-28-5-22 9zM47 57l18-10 26 5v9l-26-5-23 12z"/></g>`,
    // Canary: short and full
    `<path fill="var(--lt)" d="M46 132c-26-14-24-62 6-82 16-11 32-12 40-10 6 10 8 28 0 46-10 26-30 42-46 46Z"/>
     <path fill="var(--dk)" opacity=".2" d="M92 40c6 10 8 28 0 46-10 26-30 42-46 46l-4-3c10-34 26-66 50-89Z"/>
     <g stroke="var(--c)" stroke-width="3" stroke-linecap="round" fill="none"><path d="M50 108l-18-9M58 91l-24-11M67 74l-22-14M76 60l-10-13M52 106l24 0M60 90l30-4M69 74l28-6"/></g>`,
    // Raven: long, dark-tipped, notched
    `<path fill="var(--lt)" d="M40 138C22 120 22 96 32 76l9 5-4-14c8-14 18-26 30-36l5 9 1-15c7-5 14-10 22-13 6 24 2 48-8 68l-9-3 3 14c-5 9-11 16-18 23l-7-5 0 11c-5 4-11 8-16 18Z"/>
     <path fill="var(--dk)" opacity=".3" d="M95 12c6 24 2 48-8 68l-9-3 3 14c-5 9-11 16-18 23l-7-5 0 11c-5 4-11 8-16 18l-3-4C46 88 66 46 95 12Z"/>`,
  ];
  const SHAFT = '<path d="M30 152C42 108 64 54 93 14" fill="none" stroke="var(--ink)" stroke-width="3" stroke-linecap="round" opacity=".9"/>';

  // a small loose feather, pointing up from 0,0; used inside pictures
  const plume = (fill, tf, line) => `<g transform="${tf}"><path d="M0 0C-9-8-10-26 0-42 10-26 9-8 0 0Z" fill="${fill}"/><path d="M0 7V-34" stroke="${line || 'var(--ink)'}" stroke-width="1.800" stroke-linecap="round" fill="none"/></g>`;

  const PIC = {
    perch: `<path d="M-4 118C24 112 70 122 106 112" stroke="var(--dk)" stroke-width="8" stroke-linecap="round" fill="none"/>
      <path d="M82 114c10-6 14-14 13-22-9 2-15 10-15 20Z" fill="var(--lt)"/>
      <path d="M58 58c20 0 32 15 32 32 0 17-13 27-32 27S26 107 26 90c0-17 12-32 32-32Z" fill="var(--lt)"/>
      <path d="M58 117c19 0 32-10 32-27 0-8-3-16-8-22 0 24-14 38-40 44 4 3 10 5 16 5Z" fill="var(--dk)" opacity=".22"/>
      <path d="M36 82q6 6 12 0M66 82q6 6 12 0" stroke="var(--dk)" stroke-width="3" stroke-linecap="round" fill="none"/>
      <path d="M57 88l7 4-7 7-7-7z" fill="var(--dk)"/>`,
    cross: `<g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="7"><path d="M42 70c14-9 30-9 44 1" stroke="var(--lt)"/><path d="M75 57l13 15-18 6" stroke="var(--lt)"/>
      <path d="M88 108c-20 14-48 14-66 0" stroke="var(--ink)"/><path d="M34 120L20 107l17-9" stroke="var(--ink)"/></g>
      ${plume('var(--lt)', 'translate(56 52) rotate(66) scale(.7)')}${plume('var(--ink)', 'translate(30 128) rotate(-118) scale(.62)', 'var(--dk)')}`,
    gust: `<g fill="none" stroke="var(--dk)" stroke-width="5" stroke-linecap="round" opacity=".55"><path d="M-6 128h56c12 0 12-15 2-15-7 0-8 8-3 10"/><path d="M-6 114h26M-6 100h14"/></g>
      ${plume('var(--lt)', 'translate(38 116) rotate(28) scale(1.250)')}${plume('var(--ink)', 'translate(66 122) rotate(38) scale(1.250)', 'var(--dk)')}`,
    magpie: `<path d="M100 148H20c0-34 6-62 34-66 26-4 46 22 46 66Z" fill="#191a27"/><path d="M100 148H52c2-24 14-34 30-34 8 0 14 4 18 10Z" fill="#fffaf2"/>
      <path d="M34 96L4 92l26 15Z" fill="#3b3d52"/><circle cx="50" cy="96" r="6.500" fill="#fffaf2"/><circle cx="48.500" cy="96" r="3.200" fill="#191a27"/>
      ${plume('var(--lt)', 'translate(22 108) rotate(-38) scale(.92)', 'var(--ink)')}`,
    mixed: `<g transform="translate(50 134)">${[-54, -18, 18, 54].map((a, i) => plume(FLOCK[i].c, `rotate(${a}) scale(1.800)`, '#fffaf2')).join('')}<circle r="8" fill="#fffaf2"/></g>`,
    storm: `<path d="M22 92c-14 0-18-20-3-23 0-18 25-23 32-9 13-7 28 3 25 16 14 2 12 18-2 18H24Z" fill="#8f86ad"/><path d="M22 92c-8 0-13-7-11-14 12 8 44 9 66 0 8 5 6 16-5 16H24Z" fill="#574b85"/>
      ${[[24, 20], [44, 6], [64, -8], [84, -22]].map(([x, a], i) => plume(FLOCK[i].c, `translate(${x} 142) rotate(${a}) scale(.950)`, '#fffaf2')).join('')}
      <path d="M54 84L40 106h11l-6 18 20-25H53l8-15Z" fill="#fffaf2"/>`,
  };

  // What stands where the number would be. 100 units wide, on a 46-unit line.
  const plus = (n) => () => `<text x="6" y="45" font-size="${far() ? 51 : 42}">+${num(n)}</text>`;
  const SIGN = {
    perch: '<text x="9" y="43" font-size="40">Zz</text>',
    cross: '<g fill="none" stroke="var(--ink)" stroke-width="5.500" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21h27l-8-8M39 36H12l8 8"/></g>',
    gust: plus(2),
    magpie: '<path d="M10 42C6 28 12 14 27 9c3 14-3 27-17 33Z" fill="var(--ink)"/><path d="M8 47C13 34 18 23 24 14" stroke="var(--c)" stroke-width="2.400" fill="none" stroke-linecap="round"/><path d="M27 34h17M37 26l8 8-8 8" stroke="var(--ink)" stroke-width="5.500" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
    mixed: `<g transform="translate(26 28)">${[0, 1, 2, 3].map((i) => `<path d="M0 0V-18A18 18 0 0 1 18 0Z" fill="${FLOCK[i].c}" transform="rotate(${i * 90})"/>`).join('')}<circle r="6" fill="#fffaf2"/></g>`,
    storm: plus(4),
  };

  const paint = (f) => { const x = FLOCK[f]; return `--c:${x.c};--lt:${x.lt};--dk:${x.dk};--ink:${x.ink}`; };

  function sprite() {
    const sym = (id, box, body) => `<symbol id="${id}" viewBox="${box}">${body}</symbol>`;
    return `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${
      MARK.map((m, i) => sym('art-m' + i, '0 0 24 24', m)).join('')
    }${FEATHER.map((x, i) => sym('art-fe' + i, '0 0 100 148', x + SHAFT)).join('')
    }${Object.keys(PIC).map((k) => sym('art-pic-' + k, '0 0 100 148', PIC[k])).join('')
    }${sym('art-back', '0 0 100 148', `<rect width="100" height="148" fill="#2b2148"/><circle cx="50" cy="74" r="33" fill="#ff8a5b"/>
      <path d="M-6 92C20 84 34 96 56 90s36-10 52-2v66H-6Z" fill="#3d2f66"/><path d="M-6 108c26-8 44 6 66 0s34-8 48-2v50H-6Z" fill="#211a3a"/>
      ${[-40, -20, 0, 20, 40].map((a) => plume('#fffaf2', `translate(50 112) rotate(${a}) scale(1.120)`, '#2b2148')).join('')}
      <circle cx="50" cy="114" r="6" fill="#ff8a5b"/>`)}<clipPath id="art-face"><circle cx="70" cy="80" r="43"/></clipPath></svg>`;
  }

  function name(id) {
    const c = E.CARDS[id], what = E.NAMES[c.k];
    if (!L) return E.cardName(id);
    if (c.f === E.ANY) return L.t(what);
    return L.t(c.k === 'num' ? '{flock} {n}' : '{flock} {card}', { flock: L.t(E.FLOCKS[c.f]), n: c.n, card: what && L.t(what) });
  }

  function card(id) {
    const c = E.CARDS[id];
    const f = c.f, plain = c.k === 'num';
    // Upside down, 6 looks like 9, and in Persian 7 looks like 8. Those carry a line, so neither is ever read as the other.
    const pair = far() ? [7, 8] : [6, 9], sign = SIGN[c.k];
    const mark = plain
      ? `<text x="9" y="${far() ? 48 : 47}" font-size="${far() ? 62 : 50}">${num(c.n)}</text>${pair.includes(c.n) ? '<path d="M11 54h24" stroke="var(--ink)" stroke-width="4" stroke-linecap="round"/>' : ''}`
      : typeof sign === 'function' ? sign() : sign;
    return `<svg class="face" viewBox="0 0 100 148" style="${paint(f)}" role="img" aria-label="${name(id)}"><rect width="100" height="148" fill="var(--c)"/>
      <use href="#art-${plain ? 'fe' + f : 'pic-' + c.k}" width="100" height="148"/><g fill="var(--ink)" class="sign">${mark}</g>${
      f < 4 ? `<use href="#art-m${f}" x="9" y="${plain ? 62 : 58}" width="21" height="21" fill="var(--ink)"/>` : ''}</svg>`;
  }
  const back = () => '<svg class="face" viewBox="0 0 100 148" aria-hidden="true"><use href="#art-back" width="100" height="148"/></svg>';
  const mark = (f, cls) => `<svg class="mark ${cls || ''}" viewBox="0 0 24 24" aria-hidden="true"><use href="#art-m${f}"/></svg>`;

  // ---- birds -----------------------------------------------------------
  // Drawn facing us in a 140 x 150 box; the wire runs at y = 130.

  const BODY = 'M70 34C96 34 110 55 111 83C112 113 95 129 70 129C45 129 28 113 29 83C30 55 44 34 70 34Z';
  const wing = (fill, line) => `<path d="M31 78C15 92 17 114 33 122C41 108 42 92 37 76Z" fill="${fill}"/><path d="M109 78C125 92 123 114 107 122C99 108 98 92 103 76Z" fill="${fill}"/>${
    line ? `<g stroke="${line}" stroke-width="2.500" stroke-linecap="round" fill="none"><path d="M26 104l9 6M25 96l12 6M114 104l-9 6M115 96l-12 6"/></g>` : ''}`;
  const eye = (x, y, r, iris, p) => `<g class="eye"><circle cx="${x}" cy="${y}" r="${r}" fill="${iris}"/><circle class="pupil" cx="${x}" cy="${y + r * 0.12}" r="${p}" fill="#15131f"/><circle cx="${x - p * 0.35}" cy="${y - p * 0.35}" r="${p * 0.34}" fill="#fff"/></g>`;
  const eyes = (y, dx, r, iris, p) => eye(70 - dx, y, r, iris, p) + eye(70 + dx, y, r, iris, p);

  // Feathers of the fan. Drawn upright, tip near y = 2; most birds wear the plain one.
  const plain = (c) => `<path d="M70 60C58 48 57 24 70 2 83 24 82 48 70 60Z" fill="${c}"/><path d="M70 64V12" stroke="#fffaf2" stroke-opacity=".55" stroke-width="1.8" stroke-linecap="round"/>`;
  const tipped = (tip) => (c) => plain(c) + `<path d="M70 2C65.5 8.5 62.5 14.5 61 20q9 5 18 0C77.5 14.5 74.5 8.5 70 2Z" fill="${tip}"/>`;
  const flame = (c) => `<path d="M70 62C57 53 53 37 61 22 62 28 65 31 68 31 65 19 70 9 80 0 78 11 85 19 85 32 85 45 80 55 70 62Z" fill="${c}"/><path d="M70 60C64 52 64 42 71 32 76 41 76 52 70 60Z" fill="#ffe59a"/>`;
  const eyed = (c) => `<path d="M70 62C58 48 57 24 70 2 83 24 82 48 70 62Z" fill="${c}"/><ellipse cx="70" cy="22" rx="8.6" ry="11.5" fill="#f0c247"/><ellipse cx="70" cy="23.5" rx="6.2" ry="8.4" fill="#19b7c2"/><ellipse cx="70" cy="25.5" rx="3.7" ry="5" fill="#1d2f8a"/>`;
  const jewel = (c) => plain(c) + '<path d="M70 9c-5 8-5 14 0 18 5-4 5-10 0-18Z" fill="#fff3d6"/><circle cx="70" cy="20.5" r="2.6" fill="#4d2587"/>';

  // name, feathers (two tones or more, and their shape), body, head/top behind the body, details in front
  const BIRDS = [
    { name: 'Owl', fan: ['#a8714a', '#7b4c30'], body: '#8f5d3d', skin: 1,
      top: '<path d="M38 52L36 20L62 38ZM102 52l2-32-26 18Z" fill="#6d4329"/>',
      belly: '<path d="M70 72c22 0 32 14 32 32s-14 26-32 26-32-8-32-26 10-32 32-32Z" fill="#f3dcb4"/><g stroke="#b98452" stroke-width="3" stroke-linecap="round" fill="none"><path d="M54 100l5 5 5-5M76 100l5 5 5-5M65 112l5 5 5-5M45 111l5 5 5-5M85 111l5 5 5-5"/></g>',
      wing: ['#7b4c30', '#5d381f'],
      face: `<circle cx="53" cy="64" r="19" fill="#f3dcb4"/><circle cx="87" cy="64" r="19" fill="#f3dcb4"/>${eyes(64, 17, 13, '#ffb81f', 7)}<path d="M70 68l7 9-7 10-7-10z" fill="#e5761b"/>` },
    { name: 'Puffin', fan: ['#39456b', '#1f2740'], body: '#1f2740',
      belly: '<path d="M70 86c22 0 31 8 31 22s-13 21-31 21-31-7-31-21 9-22 31-22Z" fill="#fffaf2"/>',
      wing: ['#141a2d'],
      face: `<path d="M70 44c20 0 30 9 30 22S88 88 70 88 40 79 40 66s10-22 30-22Z" fill="#fffaf2"/>${eyes(60, 18, 6.5, '#ffffff', 4.8)}
        <path d="M46 52l6-6 6 6M82 52l6-6 6 6" stroke="#1f2740" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M70 58c9 4 13 11 12 18-1 8-7 13-12 17-5-4-11-9-12-17-1-7 3-14 12-18Z" fill="#f1582c"/><path d="M70 58c9 4 13 11 12 18l-24 0c-1-7 3-14 12-18Z" fill="#4f6191"/><path d="M58 73h24v5H58z" fill="#ffd04a"/>` },
    { name: 'Magpie', fan: ['#2f86c4', '#191b29'], body: '#191b29',
      belly: '<path d="M70 88c21 0 30 8 30 21s-13 20-30 20-30-7-30-20 9-21 30-21Z" fill="#fffaf2"/>',
      wing: ['#2f86c4', '#fffaf2'],
      face: `${eyes(62, 17, 8, '#fffaf2', 4.6)}<path d="M59 70h22L70 90Z" fill="#4a4d66"/><path d="M59 70h22l-11 7Z" fill="#6b6f8f"/>` },
    { name: 'Hoopoe', fan: ['#25202b', '#fff3df'], body: '#eca068',
      top: [-44, -22, 0, 22, 44].map((a) => `<g transform="rotate(${a} 70 54)"><path d="M70 50c-6-10-6-26 0-40 6 14 6 30 0 40Z" fill="#f2b27e"/><path d="M70 10c-3 6-4 10-4.500 14h9C74 20 73 16 70 10Z" fill="#25202b"/></g>`).join(''),
      belly: '<path d="M70 92c20 0 29 7 29 19s-12 18-29 18-29-6-29-18 9-19 29-19Z" fill="#fff3df"/>',
      wing: ['#25202b', '#fff3df'],
      face: `${eyes(64, 17, 7, '#fff3df', 4.6)}<path d="M64 70c6 0 11 2 12 7 2 9 0 18-6 26 1-11-1-19-8-24Z" fill="#3a3140"/>` },
    { name: 'Robin', fan: ['#8d7761', '#645140'], body: '#77624e',
      belly: '<path d="M70 98c18 0 27 5 27 15s-11 16-27 16-27-6-27-16 9-15 27-15Z" fill="#f8ecd9"/>',
      wing: ['#5d4a39', '#8d7761'],
      face: `<path d="M70 48c20 0 29 13 29 30s-12 27-29 27-29-10-29-27 9-30 29-30Z" fill="#f0683a"/>${eyes(64, 16, 6.5, '#fff6ea', 4.8)}<path d="M62 72h16l-8 12Z" fill="#3d3027"/>` },
    { name: 'Gull', fan: ['#c3ced9', '#8fa1b3'], body: '#fbf9f4', line: '#cfd7de',
      belly: '',
      wing: ['#8fa1b3', '#3a4350'],
      face: `${eyes(62, 17, 8.5, '#ffd64a', 4.4)}<path d="M43 52l17 5M97 52l-17 5" stroke="#6e7c8b" stroke-width="4" stroke-linecap="round"/><path d="M57 70h26c0 11-6 17-13 22-7-5-13-11-13-22Z" fill="#f9b52c"/><path d="M57 70h26l-13 8Z" fill="#ffcf5e"/><circle cx="71" cy="85" r="3.200" fill="#e2402f"/>` },
    { name: 'Toucan', fan: ['#4a4459', '#211e2b'], body: '#211e2b',
      belly: '<path d="M70 72c20 0 28 9 28 24s-12 22-28 22-28-7-28-22 8-24 28-24Z" fill="#fff0bd"/>',
      wing: ['#15131c'],
      face: `<circle cx="51" cy="60" r="12" fill="#43acd9"/><circle cx="87" cy="60" r="12" fill="#43acd9"/>${eyes(60, 18, 7.5, '#fffaf2', 4.8)}
        <path d="M58 66c8-6 22-5 28 3 9 12 12 25 5 41-3-13-11-22-24-26-9-3-13-12-9-18Z" fill="#fb8a1e"/><path d="M62 70c9-3 17 0 22 8 4 7 7 14 8 22-5-11-13-18-24-21-6-2-9-6-6-9Z" fill="#ffb64d"/><path d="M94 94c1 6 0 11-3 16-1-5-3-9-6-13Z" fill="#211e2b"/>` },
    { name: 'Jay', fan: ['#5c9be6', '#2c5ca8'], body: '#3f7bcb',
      top: '<path d="M46 50C48 30 62 16 84 10c-6 8-6 14 0 22 8 6 12 12 12 20Z" fill="#2c5ca8"/>',
      belly: '<path d="M70 84c21 0 30 9 30 23s-13 22-30 22-30-8-30-22 9-23 30-23Z" fill="#eef3fb"/>',
      wing: ['#2c5ca8', '#eef3fb'],
      face: `<path d="M70 50c18 0 27 9 27 20S86 88 70 88 43 81 43 70s9-20 27-20Z" fill="#eef3fb"/><path d="M41 78c8 14 50 14 58 0" stroke="#1c2340" stroke-width="5" fill="none" stroke-linecap="round"/>${eyes(63, 16, 6.5, '#ffffff', 4.8)}<path d="M61 70h18l-9 13Z" fill="#1c2340"/>` },
    { name: 'Parakeet', fan: ['#f3d33b', '#5fae3e'], body: '#7cc04a',
      belly: '<path d="M70 88c20 0 29 8 29 21s-12 20-29 20-29-7-29-20 9-21 29-21Z" fill="#b5dd6c"/>',
      wing: ['#4a9433', '#f3d33b'],
      face: `<path d="M70 42c19 0 29 10 29 24S87 90 70 90 41 80 41 66s10-24 29-24Z" fill="#fbe356"/>${eyes(62, 17, 6.5, '#ffffff', 4.8)}<path d="M60 67c2-6 18-6 20 0Z" fill="#4e86d8"/><path d="M61 67h18c0 9-4 14-9 19-5-5-9-10-9-19Z" fill="#f08a3c"/><circle cx="48" cy="80" r="3" fill="#2d3f86"/><circle cx="92" cy="80" r="3" fill="#2d3f86"/>` },
    { name: 'Cockatoo', fan: ['#ffd9cd', '#f8a78f'], body: '#fdeee8', line: '#f3c9bb',
      top: [[-34, '#f9b233'], [-14, '#f58a3c'], [8, '#f9b233'], [30, '#f26a4b']].map(([a, c]) => `<path transform="rotate(${a} 70 50)" d="M66 52c-8-16-4-34 12-44-4 16-2 30 2 44Z" fill="${c}"/>`).join(''),
      belly: '',
      wing: ['#f8c4b4'],
      face: `${eyes(62, 17, 7, '#ffffff', 5)}<circle cx="45" cy="78" r="6" fill="#f9a48f" opacity=".7"/><circle cx="95" cy="78" r="6" fill="#f9a48f" opacity=".7"/><path d="M59 70c2-6 20-6 22 0 1 9-4 16-11 23-7-7-12-14-11-23Z" fill="#4b4357"/><path d="M62 69c3-3 13-3 16 0-3 4-13 4-16 0Z" fill="#6d6480"/>` },
    { name: 'Phoenix', fan: ['#ffab26', '#f04a1a'], quill: flame, body: '#dd3517',
      top: '<path d="M52 50C38 42 36 28 44 15c1 7 4 10 8 11 0-8 3-14 9-19 0 8 3 13 6 20Z" fill="#f04a1a"/><path d="M88 50c14-8 16-22 8-35-1 7-4 10-8 11 0-8-3-14-9-19 0 8-3 13-6 20Z" fill="#f04a1a"/><path d="M70 50C56 42 54 26 62 13c1 6 3 9 7 9-1-8 1-15 6-21 0 9 7 15 9 25 2 11-4 20-14 24Z" fill="#ffab26"/><path d="M70 48c-6-7-6-16 1-25 6 8 6 18-1 25Z" fill="#ffe59a"/>',
      belly: '<path d="M70 129c-21 0-31-11-31-25 6 5 10 3 12-4 3 7 7 7 10 0 1-5 5-10 9-14 4 4 8 9 9 14 3 7 7 7 10 0 2 7 6 9 12 4 0 14-10 25-31 25Z" fill="#ffab26"/><path d="M70 129c-13 0-19-7-19-16 5 4 8 2 10-3 3 4 6 1 9-6 3 7 6 10 9 6 2 5 5 7 10 3 0 9-6 16-19 16Z" fill="#ffe59a"/>',
      wing: ['#b02410', '#ffab26'],
      face: `<path d="M70 50c17 0 30 6 33 18-8 1-13 4-17 8-5 5-10 6-16 6s-11-1-16-6c-4-4-9-7-17-8 3-12 16-18 33-18Z" fill="#ffc94a"/>${eyes(64, 17, 8, '#fff8e4', 4.7)}<path d="M42 51l19 7M98 51l-19 7" stroke="#8d1d0b" stroke-width="5" stroke-linecap="round"/><path d="M59 69h22c0 9-4 15-11 21-7-6-11-12-11-21Z" fill="#7c260f"/><path d="M59 69h22l-11 7Z" fill="#a83c1c"/>` },
    { name: 'Eagle', fan: ['#6d4c36', '#3f2a1e'], quill: tipped('#fffaf0'), body: '#503626',
      belly: '<g stroke="#7d5a42" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M49 104l5 5 5-5M65 100l5 5 5-5M81 104l5 5 5-5M57 116l5 5 5-5M73 116l5 5 5-5"/></g>',
      wing: ['#3a261a', '#8a6549'],
      face: `<path d="M70 32c24 0 37 14 39 35 1 9-2 15-7 20l-6-8-5 14-8-9-6 13-7-10-7 10-6-13-8 9-5-14-6 8c-5-5-8-11-7-20 2-21 15-35 39-35Z" fill="#fffaf0"/>${eyes(63, 18, 8.5, '#ffcf3d', 4.5)}<path d="M39 49l23 8M101 49l-23 8" stroke="#8b6c50" stroke-width="6" stroke-linecap="round"/><path d="M55 70c3-7 27-7 30 0 2 8-1 14-6 17 1 6-3 11-8 15-1-5-3-8-7-10-6-4-11-12-9-22Z" fill="#f6a51a"/><path d="M55 70c3-7 27-7 30 0 1 3 1 6 0 8-7-5-23-5-30 0-1-2-1-5 0-8Z" fill="#ffc64d"/><path d="M63 71v2.500M77 71v2.5" stroke="#a8660a" stroke-width="2.6" stroke-linecap="round"/>` },
    { name: 'Peacock', fan: ['#1fa673', '#12775d'], quill: eyed, body: '#1b5fb3',
      top: [-40, -20, 0, 20, 40].map((a) => `<g transform="rotate(${a} 70 52)"><path d="M70 50V14" stroke="#0e3f7d" stroke-width="2.6"/><circle cx="70" cy="11" r="5.2" fill="#19b7c2"/><circle cx="70" cy="11" r="2.3" fill="#f0c247"/></g>`).join(''),
      belly: '<path d="M70 82c22 0 32 10 32 25s-13 22-32 22-32-7-32-22 10-25 32-25Z" fill="#2577cf"/><g stroke="#19b7c2" stroke-width="3" stroke-linecap="round" fill="none"><path d="M48 101q6 6 11 0M64.5 97q5.5 6 11 0M81 101q5 6 11 0M56 113q6 6 11 0M73 113q6 6 11 0"/></g>',
      wing: ['#a97b43', '#ecd3a0'],
      face: `<path d="M37 58c4-12 24-13 28-1 1 13-3 19-13 20-9 0-17-8-15-19ZM103 58c-4-12-24-13-28-1-1 13 3 19 13 20 9 0 17-8 15-19Z" fill="#fffaf2"/><path d="M37 64q14 7 28-3M103 64q-14 7-28-3" stroke="#0e2f63" stroke-width="3.5" fill="none"/>${eyes(63, 18, 6.8, '#ffffff', 5)}<path d="M60 70h20c0 7-4 12-10 16-6-4-10-9-10-16Z" fill="#d9cdb8"/><path d="M60 70h20l-10 6Z" fill="#f3ead8"/>` },
    { name: 'Simurgh', fan: ['#16a3a3', '#f2b632', '#d13262'], quill: jewel, body: '#6838a6',
      top: '<path d="M60 52C42 52 26 42 22 22c9 1 14 6 17 13 0-9 3-16 9-22 5 10 6 18 5 24 5 3 8 8 7 15Z" fill="#16a3a3"/><path d="M80 52c18 0 34-10 38-30-9 1-14 6-17 13 0-9-3-16-9-22-5 10-6 18-5 24-5 3-8 8-7 15Z" fill="#16a3a3"/><path d="M70 52C58 40 59 18 70 1c11 17 12 39 0 51Z" fill="#f2b632"/><path d="M70 40c-5-6-5-15 0-22 5 7 5 16 0 22Z" fill="#d13262"/>',
      belly: '<path d="M70 86c22 0 31 9 31 22s-13 21-31 21-31-8-31-21 9-22 31-22Z" fill="#8a58c9"/><g fill="#f2b632"><path d="M47 99h11c0 7-2 10-5.5 13-3.5-3-5.5-6-5.5-13ZM64.5 96h11c0 8-2 11-5.5 14-3.5-3-5.5-6-5.5-14ZM82 99h11c0 7-2 10-5.5 13-3.5-3-5.5-6-5.5-13Z"/></g><g fill="#16a3a3"><path d="M56 112h10c0 6-2 9-5 12-3-3-5-6-5-12ZM74 112h10c0 6-2 9-5 12-3-3-5-6-5-12Z"/></g>',
      wing: ['#4c2585', '#f2b632'],
      face: `<path d="M70 47c20 0 30 9 31 22-9 0-13 4-17 8-4 5-9 6-14 6s-10-1-14-6c-4-4-8-8-17-8 1-13 11-22 31-22Z" fill="#8a58c9"/>${eyes(63, 17, 7.6, '#fff8e4', 4.8)}<path d="M36 60c6-9 19-11 26-3M104 60c-6-9-19-11-26-3" stroke="#2c1155" stroke-width="4.5" stroke-linecap="round" fill="none"/><circle cx="70" cy="54" r="3.6" fill="#16a3a3"/><path d="M59 69h22c1 9-3 14-7 18 0 3-1 6-4 9-2-3-3-6-4-9-4-4-8-9-7-18Z" fill="#f2b632"/><path d="M59 69h22c0 3 0 5-1 7-6-4-14-4-20 0-1-2-1-4-1-7Z" fill="#ffd976"/>` },
    { name: 'Macaw', fan: ['#2b6bd6', '#f7c331'], body: '#de3030',
      belly: '<path d="M70 90c21 0 30 8 30 20s-13 19-30 19-30-7-30-19 9-20 30-20Z" fill="#f0584a"/>',
      wing: ['#2b6bd6', '#f7c331'],
      face: `<ellipse cx="50" cy="66" rx="16" ry="17" fill="#fff7ee"/><ellipse cx="90" cy="66" rx="16" ry="17" fill="#fff7ee"/><g stroke="#de3030" stroke-width="2" stroke-linecap="round"><path d="M41 74l9 2M42 79l8 1M99 74l-9 2M98 79l-8 1"/></g>${eyes(62, 19, 7, '#fff0a6', 4.7)}<path d="M54 66c1-12 31-12 32 0 1 12-3 19-10 24-1 5-3 9-6 12-3-3-5-7-6-12-7-5-11-12-10-24Z" fill="#26202c"/><path d="M54 66c1-12 31-12 32 0 0 6-1 11-3 15-7-6-19-6-26 0-2-4-3-9-3-15Z" fill="#f6ead4"/>` },
    { name: 'Penguin', fan: ['#b3bfd0', '#8391a8'], body: '#94a2b8',
      belly: '<path d="M70 86c22 0 32 9 32 23s-13 20-32 20-32-6-32-20 10-23 32-23Z" fill="#c3cddb"/>',
      wing: ['#74839b'],
      face: `<path d="M70 32c25 0 39 16 40 40 0 7-2 11-5 15-7-6-22-8-35-8s-28 2-35 8c-3-4-5-8-5-15 1-24 15-40 40-40Z" fill="#1e2433"/><path d="M53 50c11 0 17 8 17 18 0 13-7 21-18 21s-18-8-18-20 8-19 19-19ZM87 50c-11 0-17 8-17 18 0 13 7 21 18 21s18-8 18-20-8-19-19-19Z" fill="#fbfaf5"/>${eyes(66, 16, 6.4, '#fbfaf5', 5.6)}<path d="M61 72h18l-9 13Z" fill="#2b3040"/><path d="M61 72h18l-9 5Z" fill="#59627a"/><circle cx="46" cy="80" r="4.5" fill="#f8b9a6"/><circle cx="94" cy="80" r="4.5" fill="#f8b9a6"/>` },
    { name: 'Rooster', fan: ['#1f9068', '#12514f'], body: '#e58b2c',
      belly: '<path d="M70 129c-21 0-31-9-32-23l8 6 5-12 8 11 11-13 11 13 8-11 5 12 8-6c-1 14-11 23-32 23Z" fill="#f8c061"/>',
      wing: ['#a5451b', '#f8c061'],
      face: `<path d="M46 47C36 40 38 26 49 27 49 13 63 9 69 19 74 6 90 9 89 22c11-3 17 9 8 17 3 5 0 9-4 11-14-7-32-8-47-3Z" fill="#dc2b2b"/><path d="M43 60c9-10 45-10 54 0 3 14-7 20-27 20s-30-6-27-20Z" fill="#dc2b2b"/>${eyes(62, 16, 7, '#fff2c9', 4.7)}<path d="M62 82c-7 6-8 17-1 19 6 0 8-9 5-19ZM78 82c7 6 8 17 1 19-6 0-8-9-5-19Z" fill="#dc2b2b"/><path d="M58 69h24c-1 8-6 14-12 18-6-4-11-10-12-18Z" fill="#f8c33a"/><path d="M58 69h24l-12 7Z" fill="#ffe08a"/>` },
    { name: 'Duck', fan: ['#d3cbbc', '#8f8574'], body: '#bdb2a0',
      belly: '<path d="M70 84c25 0 38 8 40 13-4 22-19 32-40 32s-36-10-40-32c2-5 15-13 40-13Z" fill="#7e4830"/>',
      wing: ['#988c7a', '#3a66cc'],
      face: `<path d="M70 32c25 0 38 16 39 39 0 8-2 13-6 18-9-4-21-6-33-6s-24 2-33 6c-4-5-6-10-6-18 1-23 14-39 39-39Z" fill="#1b8458"/><path d="M39 89c9-4 20-6 31-6s22 2 31 6" stroke="#fffaf2" stroke-width="5.5" stroke-linecap="round" fill="none"/>${eyes(57, 17, 6.8, '#ffffff', 5)}<path d="M47 73c3-9 14-8 23-8s20-1 23 8c2 8-9 13-23 13s-25-5-23-13Z" fill="#f5b22a"/><path d="M50 76q20 7 40 0" stroke="#a96f07" stroke-width="2.6" stroke-linecap="round" fill="none"/><path d="M64 69.500v1.500M76 69.500v1.5" stroke="#a96f07" stroke-width="2.6" stroke-linecap="round"/>` },
    { name: 'Hummingbird', fan: ['#2ed3a6', '#0f8c7d'], body: '#12a383',
      top: '<path d="M54 44C50 34 54 24 64 20c-1 6 1 9 4 11 1-7 5-12 12-14-1 7 2 12 4 17 1 4 0 8-2 11Z" fill="#0f8c7d"/>',
      belly: '<path d="M70 92c21 0 30 7 30 18s-13 19-30 19-30-8-30-19 9-18 30-18Z" fill="#e3f7ec"/><path d="M70 74c15 4 26 12 29 22-3 5-7 6-10 4-1 5-6 8-10 5-2 5-6 6-9 6s-7-1-9-6c-4 3-9 0-10-5-3 2-7 1-10-4 3-10 14-18 29-22Z" fill="#cf1f6a"/><g stroke="#ff86bb" stroke-width="2.4" stroke-linecap="round" fill="none"><path d="M53 92q4 4 8 0M66 92q4 4 8 0M79 92q4 4 8 0M59.5 100q4 4 8 0M72.5 100q4 4 8 0"/></g>',
      wing: ['#0c7768', '#a3f2da'],
      face: `<path d="M38 60c4-10 14-14 24-12M102 60c-4-10-14-14-24-12" stroke="#a3f2da" stroke-width="4.5" stroke-linecap="round" fill="none"/>${eyes(64, 17, 7.8, '#ffffff', 5.5)}<path d="M62 71c3-5 11-6 16-2l42 13-43-4c-6 3-13 0-15-7Z" fill="#262b35"/><path d="M70 71l34 8" stroke="#6b7590" stroke-width="1.8" stroke-linecap="round"/>` },
    { name: 'Pelican', fan: ['#f6e2ca', '#dfb993'], body: '#fdf2e3', line: '#e9d2b4',
      top: '<path d="M58 44C50 32 50 20 58 10c1 7 3 10 6 13 0-8 3-14 8-18 0 9 2 12 4 18 2-3 4-5 8-7-1 10-4 20-9 28Z" fill="#dfb993"/>',
      belly: '',
      wing: ['#dcb48c', '#7d6a59'],
      face: `<ellipse cx="51" cy="58" rx="12.5" ry="11.5" fill="#f8c65a"/><ellipse cx="89" cy="58" rx="12.5" ry="11.5" fill="#f8c65a"/>${eyes(57, 18, 7, '#ffffff', 5)}<path d="M46 72c4-7 44-7 48 0 3 24-7 44-24 44S43 96 46 72Z" fill="#f9b54c"/><path d="M52 82c2 14 8 25 18 28M88 82c-2 14-8 25-18 28" stroke="#e08a24" stroke-width="2.6" stroke-linecap="round" fill="none"/><path d="M61 64h18l-3 44c-.8 6-11.2 6-12 0Z" fill="#ee7f2a"/><path d="M64 70l1.5 32" stroke="#ffb878" stroke-width="3" stroke-linecap="round"/>` },
  ];

  /** The fan: one feather per card, up to 16; the fewer, the balder. */
  function fan(n, tone, quill) {
    const k = Math.min(n, 16), step = Math.min(15, 176 / Math.max(1, k - 1)), out = [];
    for (let i = 0; i < k; i++) {
      const a = (i - (k - 1) / 2) * step;
      out.push(`<g transform="rotate(${a.toFixed(1)} 70 96)">${(quill || plain)(tone[i % tone.length])}</g>`);
    }
    return out.join('');
  }

  /**
   * o.mood: '' | 'glad' | 'worried'. With one feather left the bird is bald:
   * everyone at the table can see it. o.face: a picture instead of the bird, which
   * then lends it its feathers and wings. Only a picture that passed LFFace.ok().
   */
  function bird(kind, n, o) {
    const b = BIRDS[kind] || BIRDS[0], mood = (o && o.mood) || '';
    const bald = n === 1 && !(o && o.dressed);
    if (o && o.face) return portrait(b, n, o.face, bald, mood);
    const skin = '#f7bfae', dark = '#e39a88';
    const tuck = bald
      ? `<g stroke="${dark}" stroke-width="2.500" stroke-linecap="round" fill="none"><path d="M50 98l3 4M64 104l3 4M80 100l3 4M90 92l3 4M58 114l3 4M74 116l3 4M88 110l3 4M44 88l3 4"/></g>`
      : b.belly;
    const w = bald ? wing(dark) : wing(b.wing[0], b.wing[1]);
    const shade = 'M111 83C112 113 95 129 70 129C58 129 48 125 41 119C74 122 98 100 98 50C106 58 110 70 111 83Z';
    return `<svg class="bird" viewBox="0 0 140 150" aria-hidden="true"><g class="fan">${fan(n, b.fan, b.quill)}</g><g class="bod">
      ${FEET}
      ${bald ? '' : b.top || ''}<path d="${BODY}" fill="${bald ? skin : b.body}"${b.line && !bald ? ` stroke="${b.line}" stroke-width="2"` : ''}/>${tuck}
      <path d="${shade}" fill="#1a0f2e" opacity=".12"/>${w}${b.face}${
      bald ? '<path d="M44 48q4-5 9-4M96 48q-4-5-9-4" stroke="#8a4a3c" stroke-width="3.500" stroke-linecap="round" fill="none"/>' + SWEAT : ''}${mood === 'glad' ? STARS : ''}</g></svg>`;
  }
  const FEET = '<path d="M58 126v9M52 137c2-3 4-3 6-2 2-1 4-1 6 2M82 126v9M76 137c2-3 4-3 6-2 2-1 4-1 6 2" stroke="#e78a2b" stroke-width="4" stroke-linecap="round" fill="none"/>';
  const SWEAT = '<path d="M104 48c4 6 6 9 6 12a5 5 0 0 1-10 0c0-3 1-6 4-12Z" fill="#7fd0e8"/>';
  const STARS = '<g fill="#ffd04a"><path d="M22 40l3 7 7 3-7 3-3 7-3-7-7-3 7-3zM118 30l2.500 6 6 2.500-6 2.500-2.500 6-2.500-6-6-2.500 6-2.500z"/></g>';

  /** A picture in a round frame, sitting on the wire like everybody else. */
  function portrait(b, n, face, bald, mood) {
    const rim = bald ? '#f7bfae' : b.body, w = bald ? wing('#e39a88') : wing(b.wing[0], b.wing[1]);
    return `<svg class="bird own" viewBox="0 0 140 150" aria-hidden="true"><g class="fan">${fan(n, b.fan, b.quill)}</g><g class="bod">
      ${FEET}<circle cx="70" cy="80" r="49" fill="${rim}"/><circle cx="70" cy="80" r="45" fill="#fffaf2"/>
      <image href="data:image/jpeg;base64,${face}" x="27" y="37" width="86" height="86" preserveAspectRatio="xMidYMid slice" clip-path="url(#art-face)"/>
      <g transform="translate(70 80) scale(1.13 1) translate(-70 -78)">${w}</g>${bald ? SWEAT : ''}${mood === 'glad' ? STARS : ''}</g></svg>`;
  }

  root.LFArt = { FLOCK, BIRDS: BIRDS.map((b) => b.name), sprite, card, name, back, mark, bird, paint, plume };
})(typeof self !== 'undefined' ? self : this);
