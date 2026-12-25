/* Last Feather: a player's own picture.
 *
 * On the phone that has it, the picture is cut out, made small and saved as a JPEG of
 * a few kilobytes (ui.js). At the table a seat carries only its id; the picture itself
 * goes to the host in pieces small enough for every kind of connection, and from there
 * to whoever sits at the table.
 *
 * Whatever arrives from somebody else goes through ok() before it is shown or passed on.
 */
(function (root, make) {
  const api = make(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LFFace = api;
})(typeof self !== 'undefined' ? self : globalThis, function (root) {
  'use strict';

  const SIDE = 144;      // pixels
  const AIM = 9600;      // characters a new picture should fit in
  const MAX = 14400;     // the most that is accepted
  const PIECE = 2400;    // characters that travel in one message
  const PIECES = Math.ceil(MAX / PIECE);

  /** A name for a picture, made from what is in it. */
  function id(d) {
    let a = 0xdeadbeef, b = 0x41c6ce57; // cyrb53
    for (let i = 0; i < d.length; i++) {
      const c = d.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }
  const isId = (x) => typeof x === 'string' && /^[a-z0-9]{1,12}$/.test(x);

  /** Is this really a small JPEG in base64? Nothing else gets near the page. */
  function ok(d) {
    if (typeof d !== 'string' || d.length < 200 || d.length > MAX || d.length % 4 || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(d)) return false;
    let a;
    try { a = root.atob(d); } catch (e) { return false; }
    const at2 = (i) => (a.charCodeAt(i) << 8) | a.charCodeAt(i + 1);
    for (let at = 2; at + 9 < a.length;) { // from part to part, to the one with the measures
      if (a.charCodeAt(at) !== 0xff) return false;
      const k = a.charCodeAt(at + 1);
      if (k === 0xff) { at++; continue; }
      if (k >= 0xc0 && k <= 0xcf && k !== 0xc4 && k !== 0xc8 && k !== 0xcc) {
        const high = at2(at + 5), wide = at2(at + 7);
        return high >= 16 && wide >= 16 && high <= 512 && wide <= 512;
      }
      at += 2 + at2(at + 2);
    }
    return false;
  }

  const cut = (d) => Array.from({ length: Math.ceil(d.length / PIECE) }, (_, i) => d.slice(i * PIECE, (i + 1) * PIECE));
  /** Collects the pieces of one picture. add({id, i, n, d}) returns the picture once it is whole and true to its id. */
  function gather() {
    const list = new Map();
    return {
      add(m) {
        if (!m || !isId(m.id) || !(m.n >= 1 && m.n <= PIECES) || !(m.i >= 0 && m.i < m.n) || !Number.isInteger(m.i) || !Number.isInteger(m.n) || typeof m.d !== 'string' || m.d.length > PIECE) return null;
        let x = list.get(m.id);
        if (!x || x.length !== m.n) { if (list.size > 8) list.clear(); list.set(m.id, (x = Array(m.n).fill(null))); }
        x[m.i] = m.d;
        if (x.includes(null)) return null;
        list.delete(m.id);
        const d = x.join('');
        return ok(d) && id(d) === m.id ? d : null;
      },
    };
  }

  return { SIDE, AIM, MAX, PIECE, PIECES, id, isId, ok, cut, gather };
});
