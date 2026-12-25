/* The music: a tune for every language, that fits the loop the player cuts out of it. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../public/js/lang.js');

const root = path.join(__dirname, '..', 'public');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

/** The player in a page without a loudspeaker: enough to look at what it knows. */
function player() {
  const root = { addEventListener() {}, LFSound: { ctx: null, want() {}, opened() {}, renewed() {}, loud: (x) => x } };
  new Function('window', read('js/music.js'))(root);
  return root.LFMusic;
}
/** How long an MP3 is: every frame says how big it is, and holds 1152 samples. */
function seconds(b) {
  const RATE = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], HZ = [44100, 48000, 32000];
  let at = 0, n = 0, hz = 0;
  while (at + 4 < b.length) {
    assert.ok(b[at] === 0xff && (b[at + 1] & 0xfe) === 0xfa, 'a frame of an MP3 at ' + at);
    hz = HZ[(b[at + 2] >> 2) & 3];
    at += Math.floor((144000 * RATE[b[at + 2] >> 4]) / hz) + ((b[at + 2] >> 1) & 1);
    n++;
  }
  return (n * 1152) / hz;
}

test('every language has a tune, long enough for its loop and small enough for a phone', () => {
  const M = player();
  assert.deepStrictEqual(Object.keys(M.TUNES).sort(), Object.keys(L.LIST).sort());
  for (const [file, len] of Object.values(M.TUNES)) {
    const b = fs.readFileSync(path.join(root, 'music', file + '.mp3')), s = seconds(b);
    assert.ok(s > len + 0.5 && s < len + 0.7, `${file}: ${s.toFixed(2)} s for a loop of ${len.toFixed(2)} s`);
    assert.ok(b.length < 1.5e6, file + ' has ' + b.length + ' bytes');
  }
});

test('the page, its offline copy and both servers know about the music', () => {
  assert.match(read('index.html'), /sound\.js"><\/script>\s*<script src="js\/music\.js"/);
  assert.match(read('sw.js'), /'music'/);
  assert.ok(new RegExp(/const FIXED = \/(.*)\/;/.exec(read('sw.js'))[1]).test('/last-feather/music/reng.mp3'));
  assert.match(fs.readFileSync(path.join(root, '../server/server.js'), 'utf8'), /'\.mp3': 'audio\/mpeg'/);
  assert.match(fs.readFileSync(path.join(root, '../android/src/app/lastfeather/WebHost.java'), 'utf8'), /"\.mp3"\) \? "audio\/mpeg"/);
});

test('nothing plays before somebody has touched the page', async () => {
  const M = player();
  await M.play('fa');
  assert.deepStrictEqual([M.state, M.now], ['', null]);
  await M.play('');
  assert.strictEqual(M.state, '');
});

test('the settings show the version that this is', () => {
  const v = /const VERSION = '([\d.]+)'/.exec(read('js/ui.js'))[1];
  assert.strictEqual(require('../package.json').version, v + '.0');
  assert.match(fs.readFileSync(path.join(root, '../android/AndroidManifest.xml'), 'utf8'), new RegExp(`android:versionName="${v}"`));
});
