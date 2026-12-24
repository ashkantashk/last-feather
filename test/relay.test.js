'use strict';
// Online tables without a server: two relays in memory that speak the few MQTT packets a real one would.
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../public/js/relay.js');

class Relay {
  constructor() { this.clients = new Set(); this.seen = []; this.open = true; }
  pass(from, data) { this.seen.push(data); for (const c of this.clients) if (c.topic === from.topic) c.give([0x30, data.length], data); }
  /** What a page would use instead of WebSocket. */
  static socket(relays) {
    return class {
      constructor(url, protocol) {
        assert.equal(protocol, 'mqtt');
        this.relay = relays[url]; this.readyState = 0; this.topic = null;
        setTimeout(() => { if (!this.relay.open) return this.lost(); this.readyState = 1; this.onopen(); }, 1);
      }
      give(head, body) { if (this.readyState === 1) { const b = Buffer.concat([this.size(head[0], body.length), body]); setTimeout(() => this.onmessage && this.onmessage({ data: new Uint8Array(b).buffer }), 1); } }
      size(kind, n) { const out = [kind]; do { out.push((n & 127) | (n > 127 ? 128 : 0)); n >>= 7; } while (n); return Buffer.from(out); }
      send(u8) {
        const b = Buffer.from(u8), kind = b[0] >> 4;
        let at = 1, n = 0, shift = 0;
        do { n |= (b[at] & 127) << shift; shift += 7; } while (b[at++] & 128);
        assert.equal(b.length, at + n, 'one whole packet at a time');
        const word = () => { const k = b.readUInt16BE(at); at += 2 + k; return b.subarray(at - k, at); };
        if (kind === 1) {
          assert.equal(word().toString(), 'MQTT'); assert.equal(b[at], 4); at += 4;
          assert.match(word().toString(), /^[0-9a-z]{1,23}$/);
          this.will = [word().toString(), Buffer.from(word())];
          this.give([0x20], Buffer.from([0, 0]));
        } else if (kind === 8) { at += 2; this.topic = word().toString(); this.relay.clients.add(this); this.give([0x90], Buffer.from([0, 1, 0])); }
        else if (kind === 3) { assert.equal(word().toString(), this.topic); const body = Buffer.concat([Buffer.from([0, this.topic.length]), Buffer.from(this.topic), b.subarray(at)]); this.relay.pass(this, body); }
        else if (kind === 14) this.will = null;
        else if (kind === 12) this.give([0xd0], Buffer.alloc(0));
      }
      lost() { // the connection breaks: the relay says goodbye for it
        if (this.readyState === 3) return;
        this.readyState = 3;
        this.relay.clients.delete(this);
        if (this.will) { const [topic, data] = this.will; this.relay.pass({ topic }, Buffer.concat([Buffer.from([0, topic.length]), Buffer.from(topic), data])); }
        setTimeout(() => this.onclose && this.onclose(), 1);
      }
      close() { this.lost(); }
    };
  }
}
const until = async (fn, what, ms = 8000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timed out: ' + what); await new Promise((r) => setTimeout(r, 5)); } };
function look(room) { const x = { peers: [], left: 0, joined: 0 }; room.onPeers((c) => { x.peers = c.peers.map((p) => p.presence); x.left += c.left.length; x.joined += c.joined.length; }); return x; }
const setup = () => { const relays = { a: new Relay(), b: new Relay() }; return { relays, ns: R.open(['a', 'b'], { WebSocket: Relay.socket(relays) }) }; };

test('two pages meet by the name of the table, and see each other change and leave', async () => {
  const { relays, ns } = setup();
  const one = await ns.join('table-abcd'), two = await ns.join('table-abcd'), other = await ns.join('table-wxyz');
  const at1 = look(one), at2 = look(two), at3 = look(other);
  one.presence({ g: { name: 'Ann' } });
  two.presence({ g: { name: 'Ben' }, t: 1 });
  await until(() => at1.peers[0] && at1.peers[0].g && at2.peers[0] && at2.peers[0].g, 'both here');
  assert.deepEqual(at1.peers, [{ g: { name: 'Ben' }, t: 1 }]);
  two.presence({ t: null });
  await until(() => !('t' in at1.peers[0]), 'the change');
  assert.equal(at3.peers.length, 0, 'other tables hear nothing');
  const wire = Buffer.concat(relays.a.seen).toString('latin1');
  assert.ok(relays.a.seen.length > 4 && !/Ann|Ben|abcd/.test(wire), 'a relay cannot read any of it');
  await two.leave();
  await until(() => at1.left === 1 && !at1.peers.length, 'the goodbye');
  await one.leave(); await other.leave();
});

test('one relay can fail, and a broken line comes back without anybody leaving', async () => {
  const { relays, ns } = setup();
  const one = await ns.join('table-abcd'), two = await ns.join('table-abcd');
  const at1 = look(one), at2 = look(two);
  one.presence({ g: 1 }); two.presence({ g: 2 });
  await until(() => at1.peers.length && at2.peers.length, 'both here');
  relays.a.open = false;
  for (const c of [...relays.a.clients]) c.lost();
  one.presence({ g: 10 });
  await until(() => at2.peers[0].g === 10, 'over the other relay');
  assert.equal(at1.left + at2.left, 0, 'nobody seems gone');
  const words = []; one.onConnection((ok) => words.push(ok));
  relays.b.open = false;
  for (const c of [...relays.b.clients]) c.lost();
  await until(() => words.includes(false), 'it says when no relay is left');
  relays.a.open = relays.b.open = true;
  one.presence({ g: 11 });
  await until(() => words.at(-1) === true && at2.peers[0] && at2.peers[0].g === 11, 'back, with the news', 12000);
  await one.leave(); await two.leave();
});

test('no relay at all is said, not waited for forever', { timeout: 15000 }, async () => {
  const { relays, ns } = setup();
  relays.a.open = relays.b.open = false;
  await assert.rejects(ns.join('table-abcd'), /No relay/);
});
