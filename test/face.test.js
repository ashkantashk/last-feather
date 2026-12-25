/* Players' own pictures: only real ones get in, and they reach everybody at the table. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const F = require('../public/js/face.js');
const T = require('../public/js/table.js');

/** A JPEG of so many pixels, as far as anybody looks at it here: its header, its size, and filling. */
function jpeg(w, h, fill, bytes) {
  const b = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]), Buffer.from('JFIF'), Buffer.from([0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    Buffer.from([0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]), Buffer.alloc(bytes || 4200, fill), Buffer.from([0xff, 0xd9])]);
  return b.toString('base64');
}
const CAT = jpeg(144, 144, 7), DOG = jpeg(144, 144, 9);
/** What a phone sends, piece by piece. */
const post = (t, peer, d, s) => F.cut(d).forEach((x, i, all) => t.hear(peer, { t: 'face', s, id: F.id(d), i, n: all.length, d: x }));

test('only a small JPEG counts as a picture', () => {
  assert.ok(F.ok(CAT));
  assert.ok(!F.ok(jpeg(60000, 60000, 7)), 'a few bytes that would unpack to billions of pixels');
  assert.ok(!F.ok(jpeg(4, 4, 7)));
  assert.ok(!F.ok(jpeg(144, 144, 7, 20000)), 'too big');
  assert.ok(!F.ok(Buffer.from('<svg onload="alert(1)">'.repeat(40)).toString('base64')));
  assert.ok(!F.ok(CAT.slice(0, -4) + '"/><'));
  assert.ok(!F.ok('/9j/' + 'A'.repeat(400)));
  for (const x of [null, undefined, 5, {}, '', [CAT]]) assert.ok(!F.ok(x));
});

test('a picture in pieces comes together in any order, and only if it is the one it says', () => {
  const g = F.gather(), all = F.cut(CAT).map((d, i, a) => ({ id: F.id(CAT), i, n: a.length, d }));
  assert.ok(all.length > 1 && all.length <= F.PIECES && all.every((x) => x.d.length <= F.PIECE));
  const got = all.slice().reverse().map((m) => g.add(m));
  assert.strictEqual(got.pop(), CAT);
  assert.ok(got.every((x) => x === null));
  for (const m of all) assert.strictEqual(g.add(Object.assign({}, m, { id: F.id(DOG) })), null);
  for (const m of [null, {}, { id: 'x', i: 0, n: 99, d: 'a' }, { id: 'x', i: 2, n: 2, d: 'a' }, { id: '<b>', i: 0, n: 1, d: 'a' }, { id: 'x', i: 0.5, n: 1, d: 'a' }]) assert.strictEqual(g.add(m), null);
});

function table() {
  const told = [], t = new T.Table({ pace: 0.01, tell: (peer, m) => told.push([peer, m]) });
  return { t, told, seat: (s) => t.pub().seats[s] };
}

test('the table asks for a picture, passes it on, and forgets it with its owner', () => {
  const { t, told, seat } = table(), cat = F.id(CAT);
  t.join('a', { name: 'Ada', bird: 1, tok: 'a' });
  t.join('b', { name: 'Ben', bird: 2, tok: 'b', face: cat });
  assert.deepStrictEqual([seat(1).f, seat(1).fw], [undefined, cat]); // still a bird, but the table wants the picture
  t.hear('a', { t: 'want', id: cat });
  assert.strictEqual(told.length, 0);
  post(t, 'a', CAT); // not hers to send
  assert.strictEqual(seat(1).f, undefined);
  post(t, 'b', CAT);
  assert.deepStrictEqual([seat(1).f, seat(1).fw], [cat, undefined]);
  t.hear('a', { t: 'want', id: cat });
  assert.deepStrictEqual(told.pop(), ['a', { t: 'face', id: cat, d: CAT }]);

  t.hear('b', { t: 'me', face: F.id(DOG) }); // another one: the first stays on until the second is here
  assert.deepStrictEqual([seat(1).f, seat(1).fw], [cat, F.id(DOG)]);
  post(t, 'b', DOG);
  assert.strictEqual(seat(1).f, F.id(DOG));
  assert.deepStrictEqual([...t.faces.keys()], [F.id(DOG)]);
  t.hear('b', { t: 'me', name: 'Benny' }); // a new name does not cost the picture
  assert.strictEqual(seat(1).f, F.id(DOG));
  t.hear('b', { t: 'me', face: '' });
  assert.deepStrictEqual([seat(1).f, t.faces.size], [undefined, 0]);

  t.hear('b', { t: 'me', face: cat }); post(t, 'b', CAT);
  t.leave('b');
  assert.strictEqual(t.faces.size, 0);
  t.close();
});

test('a picture that is not one is never shown', () => {
  const { t, seat } = table(), bad = Buffer.from('<img src=x onerror=alert(1)>'.repeat(20)).toString('base64');
  t.join('a', { name: 'Ada', bird: 1, tok: 'a', face: F.id(bad) });
  post(t, 'a', bad);
  assert.strictEqual(seat(0).f, undefined);
  t.hear('a', { t: 'me', face: '"><script>' });
  assert.deepStrictEqual([seat(0).f, seat(0).fw], [undefined, undefined]);
  t.close();
});

test('it survives a dropped line and a reload of the host; what is missing is asked for again', () => {
  const { t, seat } = table();
  t.faces.set(F.id(CAT), CAT);
  t.join('here', { name: 'Ada', bird: 1, tok: 'host', face: F.id(CAT) }); // the host's own: at once
  assert.strictEqual(seat(0).f, F.id(CAT));
  t.join('b', { name: 'Ben', bird: 2, tok: 'b', face: F.id(DOG) }); post(t, 'b', DOG);
  t.gone('b');
  assert.strictEqual(seat(1).f, F.id(DOG));
  t.join('b2', { tok: 'b' });
  assert.strictEqual(seat(1).f, F.id(DOG));
  const json = t.dump(), kept = [...t.faces];
  t.close();
  assert.ok(!json.includes(CAT), 'the pictures are saved apart from the game');
  const again = T.Table.load(json, { faces: kept });
  assert.deepStrictEqual(again.pub().seats.map((x) => x.f), [F.id(CAT), F.id(DOG)]);
  again.close();
  const bare = T.Table.load(json, {});
  assert.deepStrictEqual(bare.pub().seats.map((x) => [x.f, x.fw]), [[undefined, F.id(CAT)], [undefined, F.id(DOG)]]);
  bare.join('b3', { tok: 'b' }); post(bare, 'b3', DOG);
  assert.strictEqual(bare.pub().seats[1].f, F.id(DOG));
  bare.close();
});

test('a bot that takes over plays under the bird, not under the picture', () => {
  const { t, seat } = table();
  t.join('a', { name: 'Ada', bird: 1, tok: 'a' });
  t.join('b', { name: 'Ben', bird: 2, tok: 'b', face: F.id(CAT) }); post(t, 'b', CAT);
  t.start(true);
  t.leave('b');
  assert.deepStrictEqual([seat(1).k, seat(1).b, seat(1).f], ['b', 2, undefined]);
  t.close();
});
