'use strict';
// The codes two phones show each other: small, complete, and nothing else is taken for one.
const test = require('node:test');
const assert = require('node:assert/strict');
const N = require('../public/js/near.js');
const Q = require('../public/js/qr.js');

const PRINT = '5E:0F:2D:91:A3:4C:77:B8:09:1E:62:D5:FA:33:48:8B:C1:70:EE:15:92:AD:3F:06:DB:54:C8:7A:21:BF:E9:40';
const sdp = (name, pass, ...lines) => ['v=0', 'o=- 4611732 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
  ...lines, 'a=ice-ufrag:' + name, 'a=ice-pwd:' + pass, 'a=ice-options:trickle', 'a=fingerprint:sha-256 ' + PRINT, 'a=setup:actpass', 'a=mid:0', 'a=sctp-port:5000', ''].join('\r\n');
const CASES = {
  'Chrome with a camera': [sdp('hu67', 'aP2/uf+Dq9XyZkLmN0pQrStU', 'a=candidate:842163049 1 udp 2122260223 192.168.43.57 53246 typ host generation 0 network-id 1 network-cost 10', 'a=candidate:842163049 1 tcp 1518280447 192.168.43.57 9 typ host tcptype active generation 0', 'a=candidate:1 1 udp 2122197247 127.0.0.1 5000 typ host'), [['192.168.43.57', 53246]]],
  'Safari, address hidden': [sdp('Qk/9', '0123456789abcdefABCDEF+/', 'a=candidate:2384342172 1 udp 2122260223 b252fe7e-2bcf-4fd4-8db0-fe2a450defd9.local 56245 typ host generation 0'), [['b252fe7e-2bcf-4fd4-8db0-fe2a450defd9.local', 56245]]],
  'Firefox': [sdp('9f8e7d6c', '0f1e2d3c4b5a69788796a5b4c3d2e1f0', 'a=candidate:0 1 UDP 2122252543 10.0.0.7 40001 typ host', 'a=candidate:1 1 TCP 2105524479 10.0.0.7 9 typ host tcptype active'), [['10.0.0.7', 40001]]],
  'only IPv6': [sdp('abcd', 'aP2/uf+Dq9XyZkLmN0pQrStU', 'a=candidate:1 1 udp 2122260223 fe80::1 1000 typ host', 'a=candidate:2 1 udp 2122260222 fd12:3456::9a:1 65535 typ host'), [['fd12:3456:0000:0000:0000:0000:009a:0001', 65535]]],
};
for (const [what, [text, list]] of Object.entries(CASES)) test('a code from ' + what + ' comes out as it went in', () => {
  for (const kind of [N.OFFER, N.ANSWER]) {
    const code = N.pack(kind, 0xbeef, text), d = N.unpack('https://ashkantashk.github.io/last-feather/#' + code);
    assert.deepEqual([d.kind, d.id, d.name, d.pass, d.print, d.list], [kind, 0xbeef, /ufrag:(\S+)/.exec(text)[1], /pwd:(\S+)/.exec(text)[1], PRINT, list]);
    assert.deepEqual(N.unpack(code), d, 'with or without the address in front');
    assert.ok(code.length < 150, 'short enough: ' + code.length);
    assert.ok(Q.make('https://ashkantashk.github.io/last-feather/#' + code).length <= 57, 'a code a phone reads easily');
    const back = N.words(d, '0');
    assert.match(back, kind === N.OFFER ? /a=setup:actpass/ : /a=setup:active/);
    assert.ok(back.includes(list[0].join(' ') + ' typ host'));
  }
});

test('many addresses: the likely ones first, never more than four', () => {
  const lines = Array.from({ length: 9 }, (_, i) => `a=candidate:${i} 1 udp 21222${i} 10.0.0.${i + 1} ${4000 + i} typ host`);
  lines.unshift('a=candidate:77 1 udp 2122260223 b252fe7e-2bcf-4fd4-8db0-fe2a450defd9.local 1 typ host');
  const d = N.unpack(N.pack(N.OFFER, 1, sdp('hu67', 'aP2/uf+Dq9XyZkLmN0pQrStU', ...lines)));
  assert.equal(d.list.length, 4);
  assert.ok(d.list.every(([ip]) => ip.startsWith('10.')));
});

test('a phone without Wi-Fi has nothing to show, and other codes are ignored', () => {
  assert.equal(N.pack(N.OFFER, 1, sdp('hu67', 'aP2/uf+Dq9XyZkLmN0pQrStU')), null);
  const good = N.pack(N.OFFER, 1, CASES['Chrome with a camera'][0]);
  for (const x of ['', 'https://example.com', 'WIFI:T:WPA;S:x;P:y;;', '#ABCD', good.slice(0, -5), good.slice(0, 70), good + 'AAAA', 'N1' + 'A'.repeat(100), null, 7]) assert.equal(N.unpack(x), null, String(x).slice(0, 30));
});
