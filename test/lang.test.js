/* Three languages: is every sentence of the game in the book, and is the book right? */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../public/js/lang.js');
const rows = require('../public/js/words.js');
const E = require('../public/js/engine.js');
const T = require('../public/js/table.js');
const D = require('../public/js/demo.js');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const plain = (x) => x.replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\(['"])/g, '$1');
const book = new Set(rows.map((r) => r[0]));
L.learn(rows);

/** Every sentence the code can say, and where. */
function said() {
  const out = new Map(), put = (x, where) => { if (!out.has(x)) out.set(x, where); };
  const STR = "'((?:[^'\\\\\\n]|\\\\.)*)'";
  const ui = read('public/js/ui.js');
  for (const m of ui.matchAll(new RegExp('\\b(?:_|parts)\\(' + STR, 'g'))) put(plain(m[1]), 'ui.js');
  for (const m of ui.matchAll(new RegExp('\\? ' + STR + ' : ' + STR + '\\)', 'g'))) if (/^\{?[A-Z{]/.test(m[1]) && / /.test(m[1])) for (const x of [m[1], m[2]]) put(plain(x), 'ui.js');
  for (const m of ui.matchAll(new RegExp('\\bmany\\([^\']*?' + STR + ', ' + STR, 'g'))) for (const x of [m[1], m[2]]) put(plain(x), 'ui.js');
  for (const name of ['CHIRPS', 'LEVELS', 'HOUSE']) {
    const at = ui.indexOf('const ' + name + ' = '), list = eval(ui.slice(ui.indexOf('[', at), ui.indexOf('];', at) + 1)); // eslint-disable-line no-eval
    for (const x of list) for (const y of Array.isArray(x) ? x.slice(1) : [x]) put(y, 'ui.js ' + name);
  }
  for (const m of ui.matchAll(new RegExp("\\[(?:true|false|'[a-z]+'), " + STR + '\\]', 'g'))) if (/^[A-Z]/.test(m[1])) put(plain(m[1]), 'ui.js choice');
  for (const m of ui.matchAll(new RegExp('\\bkey\\(\\[[^\\]]*\\], ' + STR, 'g'))) put(plain(m[1]), 'ui.js key');
  const tunes = ui.indexOf('const ABOUT = ');
  for (const x of Object.values(eval('(' + ui.slice(ui.indexOf('{', tunes), ui.indexOf('};', tunes) + 1) + ')'))) for (const y of x) put(y, 'ui.js ABOUT'); // eslint-disable-line no-eval
  for (const fn of ['part', 'worth', 'cost', 'row', 'say']) for (const m of ui.matchAll(new RegExp('\\b' + fn + '\\((.*)\\)', 'g'))) for (const s of m[1].matchAll(new RegExp(STR, 'g'))) if (/^[A-Z0-9=+][^#.]* /.test(plain(s[1])) && !/className|margin|:/.test(s[1])) put(plain(s[1]), 'ui.js ' + fn);
  for (const x of D.LESSONS) { put(x.title, 'lesson'); put(x.about, 'lesson'); for (const s of x.steps) for (const k of ['say', 'hint']) if (s[k]) put(s[k], 'lesson ' + x.title); }
  for (const m of read('public/js/demo.js').matchAll(new RegExp('[?:|] ' + STR, 'g'))) if (/ /.test(m[1]) && /^[A-Z]/.test(m[1])) put(plain(m[1]), 'demo.js');
  for (const x of [...E.FLOCKS, ...Object.values(E.NAMES), ...T.BOT_NAMES]) put(x, 'name');
  for (const m of read('public/js/art.js').matchAll(/\{ name: '([^']+)'/g)) put(m[1], 'bird');
  for (const f of ['public/js/table.js', 'public/js/net.js', 'server/server.js']) {
    for (const m of read(f).replace(/\{4\}/g, '').matchAll(/why: ([^}]*?)(?:, (?:out|soft)| \})/g)) {
      const expr = m[1].replace(/ \+ code \+ /g, "+'{code}'+").replace(/'\+'/g, '');
      for (const s of expr.matchAll(new RegExp(STR, 'g'))) if (/ /.test(s[1])) put(plain(s[1]), f);
    }
  }
  for (const m of read('public/js/table.js').matchAll(/x: '([^']+ [^']+)'/g)) put(m[1], 'table.js');
  for (const m of read('public/js/engine.js').matchAll(/\bno\('([^']+)'\)/g)) put(m[1], 'engine.js');
  for (const f of fs.readdirSync(path.join(root, 'android/src/app/lastfeather'))) {
    for (const line of read('android/src/app/lastfeather/' + f).split('\n')) if (!/^\s*(\*|\/\/|\/\*)/.test(line)) for (const m of line.matchAll(/"((?:[^"\\]|\\.)*)"/g)) if (/^[A-Z][a-z]* [^/]*\.$/.test(m[1]) || /^[A-Z].*\?$/.test(m[1])) put(plain(m[1]), f);
  }
  for (const m of read('public/js/qr.js').matchAll(new RegExp('LFLang\\.t\\(' + STR, 'g'))) put(m[1], 'qr.js');
  const page = read('public/index.html').replace(/&rsquo;/g, '\u2019');
  for (const m of page.matchAll(/ data-t>([^<]+)</g)) put(m[1], 'index.html');
  for (const m of page.matchAll(/(?:aria-label|placeholder)="([^"]+)" data-[lp]\b/g)) put(m[1], 'index.html');
  return out;
}

test('every sentence of the game is in the book', () => {
  const all = said();
  assert.ok(all.size > 450, 'found ' + all.size);
  const missing = [...all].filter(([x]) => !book.has(x));
  assert.deepStrictEqual(missing, []);
});

test('nothing in the book is left over', () => {
  const all = said();
  assert.deepStrictEqual([...book].filter((x) => !all.has(x) && !['Player {n}', 'Guest', 'Claude', '{flock} {n}', '{flock} {card}'].includes(x)), []);
});

test('each sentence stands there once, in three languages, with the same gaps', () => {
  assert.strictEqual(book.size, rows.length);
  const gaps = (x) => (x.match(/\{\w+\}/g) || []).sort().join();
  for (const r of rows) {
    assert.strictEqual(r.length, 3, r[0]);
    for (const x of r) { assert.ok(typeof x === 'string' && x.trim() === x && x, r[0]); assert.ok(!/ {2}/.test(x), r[0]); assert.strictEqual(gaps(x), gaps(r[0]), r[0]); }
  }
});

test('the Persian is written the Persian way', () => {
  for (const [en, , fa] of rows) {
    assert.ok(!/[\u064a\u0643\u0660-\u0669]/.test(fa), 'Arabic letters or digits: ' + en);
    assert.ok(!/[0-9]/.test(fa), 'Latin digits: ' + en);
    assert.ok(!/[,;?]/.test(fa), 'Latin punctuation: ' + en);
    assert.ok(!/ [.،؛:؟!»]/.test(fa) && !/« /.test(fa), 'space before a stop: ' + en);
    assert.ok(!/(^|[ «(])ن?می [\u0600-\u06ff]/.test(fa), 'half-space after mi: ' + en);
    assert.ok(!/[\u0600-\u06ff] (ها|های|هایی|هایش|هایشان|هایتان|تر|ترین)([ .،؛:»!؟]|$)/.test(fa), 'half-space before an ending: ' + en);
    assert.ok(!/\u200c([ .،؛:»!؟]|$)|[ «]\u200c/.test(fa), 'half-space at the edge of a word: ' + en);
  }
});

test('numbers, names and sentences from elsewhere come out in the language of the page', () => {
  const bare = (x) => x.replace(/[\u2066-\u2069]/g, '');
  L.set('en');
  assert.strictEqual(L.t('Take {n}', { n: 4 }), 'Take 4');
  assert.strictEqual(L.name('Player 2', true), 'Player 2');
  assert.strictEqual(L.heard('This table is full.'), 'This table is full.');
  assert.strictEqual(L.plus(6), '+6');
  assert.strictEqual(L.t('{name} is on turn', { name: 'علی' }), '\u2068علی\u2069 is on turn'); // a Persian name does not turn the sentence around
  L.set('da');
  assert.strictEqual(L.n(1, '{n} round', '{n} rounds'), '1 runde');
  assert.strictEqual(L.n(5, '{n} round', '{n} rounds'), '5 runder');
  assert.strictEqual(L.heard('There is no table with the code BCDF.'), 'Der er ikke noget bord med koden BCDF.');
  assert.strictEqual(L.name('Guest 3', true), 'Gæst 3');
  L.set('fa');
  assert.strictEqual(L.rtl, true);
  assert.strictEqual(L.num(108), '۱۰۸');
  assert.strictEqual(L.plus(2), '\u2066+۲\u2069');
  assert.ok(L.t('Only a +4 goes on a +4').includes('\u2066+۴\u2069'));
  assert.strictEqual(bare(L.t('Round {n} of {all}', { n: 2, all: 10 })), 'دست ۲ از ۱۰');
  assert.strictEqual(L.name('Mette 2', false), 'متا ۲'); // the computer bird
  assert.strictEqual(L.name('Mette', true), 'Mette');    // a person called Mette
  assert.strictEqual(L.name('Player 12', true).replace(/[\u2066-\u2069]/g, ''), 'بازیکن ۱۲');
  assert.strictEqual(L.heard('something nobody knows'), 'something nobody knows');
  const flock = { nodeType: 1 };
  assert.deepStrictEqual(L.parts('Your turn: {flock} or a {card}', { flock, card: 7 }), ['نوبت شما: ', flock, ' یا ', '۷']);
  L.set('xx');
  assert.strictEqual(L.now, 'en');
});

test('a Persian name keeps its half-space, and nothing else that cannot be seen', () => {
  assert.strictEqual(T.clean('علی\u200cرضا', 14), 'علی\u200cرضا');
  assert.strictEqual(T.clean(' \u200cرضا\u200c ', 14), 'رضا');
  assert.strictEqual(T.clean('\u200c\u200c', 14), '');
  assert.strictEqual(T.clean('Bo\u200cb\u200b\u202e', 14), 'Bob');
});
