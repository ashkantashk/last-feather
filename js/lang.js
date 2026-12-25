/* Last Feather: languages.
 *
 * The English sentence is its own name: _('Take {n}', {n: 4}) reads "Take 4" in
 * English, "Tag 4" in Danish, and so on. words.js holds the Danish and the Persian
 * for every one of them.
 *
 * A table always speaks English. What it says of its own accord ("This table is
 * full.", a player called "Guest", a computer bird called Mette) turns into each
 * player's language on that player's screen, so one table can have three languages
 * around it, and tables of older versions are understood as well.
 *
 * The page loads this file first, so that the direction of writing is right before
 * anything is drawn.
 */
(function (root, make) {
  const api = make(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LFLang = api;
})(typeof self !== 'undefined' ? self : globalThis, function (root) {
  'use strict';

  const LIST = { en: 'English', da: 'Dansk', fa: 'فارسی' }; // each in its own words
  const NEAR = { prs: 'fa', fo: 'da', kl: 'da' };           // close enough to be welcome
  const FAR = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;  // letters written from right to left
  const book = { da: new Map(), fa: new Map() };
  const doc = root.document;

  const L = { LIST, now: 'en', rtl: false };

  // ---- which language --------------------------------------------------

  function wanted() {
    try { const x = JSON.parse(root.localStorage.getItem('lf.lang')); if (x in LIST) return x; } catch (e) { /* not chosen yet, or not kept here */ }
    const nav = root.navigator || {};
    for (const x of nav.languages && nav.languages.length ? nav.languages : [nav.language || 'en']) {
      const k = String(x).toLowerCase().split(/[-_]/)[0], my = NEAR[k] || k;
      if (my in LIST) return my;
    }
    return 'en';
  }
  /** keep: the player chose it, so remember it on this device. */
  L.set = (code, keep) => {
    L.now = code in LIST ? code : 'en';
    L.rtl = L.now === 'fa';
    if (doc) { doc.documentElement.lang = L.now; doc.documentElement.dir = L.rtl ? 'rtl' : 'ltr'; }
    if (keep) try { root.localStorage.setItem('lf.lang', JSON.stringify(L.now)); } catch (e) { /* then only for now */ }
  };

  // ---- numbers, and words of the other direction -----------------------

  L.num = (x) => (L.now === 'fa' ? String(x).replace(/[0-9]/g, (d) => String.fromCharCode(0x06f0 + +d)) : String(x));
  /** +2 stays a plus and a two, in that order, in a line that runs to the left. */
  L.plus = (n) => (L.rtl ? '\u2066+' + L.num(n) + '\u2069' : '+' + n);
  /** A name inside a sentence must not turn the sentence around, nor the sentence the name. */
  const apart = (x) => (L.rtl || FAR.test(x) ? '\u2068' + x + '\u2069' : x);
  const put = (x) => (typeof x === 'number' ? L.num(x) : apart(String(x)));

  // ---- sentences -------------------------------------------------------

  /** rows: [English, Danish, Persian] */
  L.learn = (rows) => {
    for (const [en, da, fa] of rows) {
      book.da.set(en, da);
      book.fa.set(en, fa.replace(/\+[\u06f0-\u06f9]+/g, (x) => '\u2066' + x + '\u2069'));
    }
  };
  L.knows = (key, code) => book[code || L.now] !== undefined && book[code || L.now].has(key);
  const raw = (key) => (L.knows(key) ? book[L.now].get(key) : key);
  L.t = (key, vars) => raw(key).replace(/\{(\w+)\}/g, (all, k) => (vars && vars[k] !== undefined ? put(vars[k]) : all));
  /** The same in pieces, for a sentence with a picture or a bold word in it. */
  L.parts = (key, vars) => raw(key).split(/(\{\w+\})/).filter(Boolean).map((x) => {
    const m = /^\{(\w+)\}$/.exec(x), v = m && vars[m[1]];
    return !m ? x : v && v.nodeType ? v : put(v);
  });
  /** One round, two rounds. */
  L.n = (n, one, more, vars) => L.t(n === 1 ? one : more, Object.assign({ n }, vars));

  /** A sentence said in English somewhere else: at the table, by a server, by the Android app. */
  L.heard = (x) => {
    x = String(x === undefined || x === null ? '' : x);
    if (L.now === 'en' || L.knows(x)) return L.t(x);
    const code = /\b[B-DF-HJ-NP-TV-XZ]{4}\b/.exec(x); // the code of a table has no vowels
    const key = code && x.replace(code[0], '{code}');
    return key && L.knows(key) ? L.t(key, { code: code[0] }) : x;
  };
  /** The name on a seat. What nobody typed is in the language of this page. */
  L.name = (n, person) => {
    const m = /^(.+?)(?: (\d+))?$/.exec(n);
    if (!m || L.now === 'en') return n;
    if (m[1] === 'Player' && m[2]) return L.t('Player {n}', { n: +m[2] });
    if (m[1] !== 'Guest' && (person || !L.knows(m[1]))) return n;
    return L.t(m[1]) + (m[2] ? ' ' + L.num(m[2]) : '');
  };

  L.set(wanted());
  if (doc && L.now !== 'en') { // nobody should see the English first
    const c = doc.documentElement.classList;
    c.add('dressing');
    setTimeout(() => c.remove('dressing'), 5000); // whatever happens, the page appears
  }
  return L;
});
