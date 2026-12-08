/* Connecting a new device (0.7): a connected device puts the sync code in a locked box on the built-in sync server and
   shows a 6-character code (and a QR code with a link that carries it). The new device opens the box with that code.
   The box lives where sync messages live (/s/<topic>/m/k), is encrypted with a key made from the 6 characters, and is
   deleted when used, when the dialog closes, or 10 minutes after it was made (expired boxes are refused).
   Also: a small QR code generator (byte mode, error correction M, versions 1–10), so nothing has to be downloaded. */
(function (root) {
'use strict';
var ALPH = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';   // no 0/O, 1/I/L
var TTL = 10 * 60000, LEN = 6, JOIN_URL = 'https://spartangod150.github.io/scaffold/join.html#';
var FB = 'https://scaffold-sync-default-rtdb.firebaseio.com';
var enc = new TextEncoder(), dec = new TextDecoder();

function newShort() {
  var a = new Uint32Array(LEN), s = ''; crypto.getRandomValues(a);
  for (var i = 0; i < LEN; i++) s += ALPH[a[i] % ALPH.length];
  return s;
}
function norm(s) { return String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1'); }
function valid(s) { s = norm(s); return s.length === LEN && s.split('').every(function (c) { return ALPH.indexOf(c) >= 0; }); }
function show(s) { s = norm(s); return s.slice(0, 3) + '-' + s.slice(3); }
function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
function b64(u8) { var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); }
function unb64(s) { var t = atob(s), u = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; }

function where(short) {
  return crypto.subtle.digest('SHA-256', enc.encode('scaffold-pair-id:' + short)).then(function (h) { return FB + '/s/pair' + hex(h).slice(0, 40) + '/m/k.json'; });
}
function keyOf(short) {
  return crypto.subtle.importKey('raw', enc.encode(short), 'PBKDF2', false, ['deriveKey']).then(function (k) {
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: enc.encode('scaffold-pair-v1'), iterations: 150000, hash: 'SHA-256' }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  });
}
function http(method, url, body) {
  return fetch(url, { method: method, body: body == null ? undefined : JSON.stringify(body), headers: body == null ? {} : { 'Content-Type': 'application/json' } })
    .then(function (r) { if (!r.ok) throw new Error('sync server ' + r.status); return r.json(); });
}

// Puts { code, from } in a box for this short code. Resolves when it's on the server.
function offer(short, payload) {
  var iv = crypto.getRandomValues(new Uint8Array(12));
  return keyOf(short).then(function (k) { return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, enc.encode(JSON.stringify(payload))); })
    .then(function (ct) {
      var all = new Uint8Array(12 + ct.byteLength); all.set(iv); all.set(new Uint8Array(ct), 12);
      return where(short).then(function (u) { return http('PUT', u, { d: b64(all), t: Date.now() }); });
    });
}
// Opens the box: resolves the payload, or rejects with a readable message. The box is deleted once opened.
function take(short) {
  short = norm(short);
  if (!valid(short)) return Promise.reject(new Error('Codes have 6 letters and numbers, like K7M-Q2P'));
  var url;
  return where(short).then(function (u) { url = u; return http('GET', u); }).then(function (box) {
    if (!box || !box.d) throw new Error('No device is offering that code. Check it, or make a new one.');
    if (Date.now() - (box.t || 0) > TTL) { http('DELETE', url).catch(function () {}); throw new Error('That code has expired. Make a new one.'); }
    var all = unb64(box.d);
    return keyOf(short).then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, k, all.slice(12)); })
      .then(function (pt) { var v = JSON.parse(dec.decode(pt)); return http('DELETE', url).then(function () { return v; }, function () { return v; }); },   // once only
        function () { throw new Error('That code didn’t work. Check it, or make a new one.'); });
  });
}
function cancel(short) { return where(norm(short)).then(function (u) { return http('DELETE', u); }).catch(function () {}); }

// ---------- QR code (byte mode, error correction M), after Project Nayuki's QR generator (MIT) ----------
var ECC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
function rawModules(v) { var r = (16 * v + 128) * v + 64; if (v >= 2) { var n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; }
function dataBytes(v) { return Math.floor(rawModules(v) / 8) - ECC_PER_BLOCK[v] * BLOCKS[v]; }
function gmul(x, y) { var z = 0; for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z & 0xFF; }
function rsDivisor(deg) { var r = []; for (var i = 0; i < deg - 1; i++) r.push(0); r.push(1); var root = 1; for (i = 0; i < deg; i++) { for (var j = 0; j < r.length; j++) { r[j] = gmul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; } root = gmul(root, 2); } return r; }
function rsRemainder(data, div) { var r = div.map(function () { return 0; }); data.forEach(function (b) { var f = b ^ r.shift(); r.push(0); div.forEach(function (c, i) { r[i] ^= gmul(c, f); }); }); return r; }
function alignPos(v) { if (v === 1) return []; var n = Math.floor(v / 7) + 2, step = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, r = [6]; for (var p = v * 4 + 10; r.length < n; p -= step) r.splice(1, 0, p); return r; }

function qr(text) {
  var bytes = Array.prototype.slice.call(enc.encode(text)), v = 1;
  while (v <= 10 && 4 + (v < 10 ? 8 : 16) + bytes.length * 8 > dataBytes(v) * 8) v++;
  if (v > 10) throw new Error('QR text too long');
  var bits = [], cap = dataBytes(v) * 8;
  function put(val, n) { for (var i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
  put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach(function (b) { put(b, 8); });
  put(0, Math.min(4, cap - bits.length)); put(0, (8 - bits.length % 8) % 8);
  for (var pad = 0xEC; bits.length < cap; pad ^= 0xEC ^ 0x11) put(pad, 8);
  var data = []; for (var i = 0; i < bits.length; i += 8) { var b = 0; for (var j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; data.push(b); }
  // error correction, interleaved
  var nb = BLOCKS[v], el = ECC_PER_BLOCK[v], raw = Math.floor(rawModules(v) / 8), nShort = nb - raw % nb, shortLen = Math.floor(raw / nb), div = rsDivisor(el), blocks = [];
  for (var bi = 0, k = 0; bi < nb; bi++) { var dat = data.slice(k, k + shortLen - el + (bi < nShort ? 0 : 1)); k += dat.length; var ecc = rsRemainder(dat, div); if (bi < nShort) dat.push(0); blocks.push(dat.concat(ecc)); }
  var cw = []; for (i = 0; i < blocks[0].length; i++) for (j = 0; j < blocks.length; j++) if (i !== shortLen - el || j >= nShort) cw.push(blocks[j][i]);
  // modules
  var size = v * 4 + 17, m = [], fn = [];
  for (i = 0; i < size; i++) { m.push(new Array(size).fill(false)); fn.push(new Array(size).fill(false)); }
  function setF(x, y, d) { if (x >= 0 && y >= 0 && x < size && y < size) { m[y][x] = d; fn[y][x] = true; } }
  for (i = 0; i < size; i++) { setF(6, i, i % 2 === 0); setF(i, 6, i % 2 === 0); }
  [[3, 3], [size - 4, 3], [3, size - 4]].forEach(function (c) { for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) { var d = Math.max(Math.abs(dx), Math.abs(dy)); setF(c[0] + dx, c[1] + dy, d !== 2 && d !== 4); } });
  var ap = alignPos(v), last = ap.length - 1;
  ap.forEach(function (ax, ai) { ap.forEach(function (ay, aj) { if ((ai === 0 && aj === 0) || (ai === 0 && aj === last) || (ai === last && aj === 0)) return; for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) setF(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }); });
  function format(mask) {
    var d = (0 << 3) | mask, r = d; for (var q = 0; q < 10; q++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    var fb = ((d << 10) | r) ^ 0x5412, bit = function (n) { return ((fb >>> n) & 1) === 1; };
    for (var q2 = 0; q2 <= 5; q2++) setF(8, q2, bit(q2));
    setF(8, 7, bit(6)); setF(8, 8, bit(7)); setF(7, 8, bit(8));
    for (q2 = 9; q2 < 15; q2++) setF(14 - q2, 8, bit(q2));
    for (q2 = 0; q2 < 8; q2++) setF(size - 1 - q2, 8, bit(q2));
    for (q2 = 8; q2 < 15; q2++) setF(8, size - 15 + q2, bit(q2));
    setF(8, size - 8, true);
  }
  format(0);
  if (v >= 7) { var r = v; for (i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25); var vb = (v << 12) | r; for (i = 0; i < 18; i++) { var bt = ((vb >>> i) & 1) === 1, a = size - 11 + i % 3, bb = Math.floor(i / 3); setF(a, bb, bt); setF(bb, a, bt); } }
  // data, in the zigzag order
  var n = 0;
  for (var right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (var vert = 0; vert < size; vert++) for (j = 0; j < 2; j++) {
      var x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
      if (!fn[y][x] && n < cw.length * 8) { m[y][x] = ((cw[n >>> 3] >>> (7 - (n & 7))) & 1) === 1; n++; }
    }
  }
  function mask(k) {
    for (var yy = 0; yy < size; yy++) for (var xx = 0; xx < size; xx++) {
      if (fn[yy][xx]) continue;
      var inv = [(xx + yy) % 2 === 0, yy % 2 === 0, xx % 3 === 0, (xx + yy) % 3 === 0, (Math.floor(xx / 3) + Math.floor(yy / 2)) % 2 === 0,
        xx * yy % 2 + xx * yy % 3 === 0, (xx * yy % 2 + xx * yy % 3) % 2 === 0, ((xx + yy) % 2 + xx * yy % 3) % 2 === 0][k];
      if (inv) m[yy][xx] = !m[yy][xx];
    }
  }
  // a simple penalty (long runs, 2×2 blocks, dark balance) picks the most readable mask
  function penalty() {
    var p = 0, dark = 0;
    for (var a = 0; a < size; a++) {
      var runR = 1, runC = 1;
      for (var bq = 0; bq < size; bq++) {
        if (m[a][bq]) dark++;
        if (bq > 0) { if (m[a][bq] === m[a][bq - 1]) { runR++; if (runR === 5) p += 3; else if (runR > 5) p++; } else runR = 1;
          if (m[bq][a] === m[bq - 1][a]) { runC++; if (runC === 5) p += 3; else if (runC > 5) p++; } else runC = 1; }
        if (a > 0 && bq > 0 && m[a][bq] === m[a - 1][bq] && m[a][bq] === m[a][bq - 1] && m[a][bq] === m[a - 1][bq - 1]) p += 3;
      }
    }
    return p + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
  }
  var best = 0, bestP = Infinity;
  for (var k2 = 0; k2 < 8; k2++) { mask(k2); format(k2); var pp = penalty(); if (pp < bestP) { bestP = pp; best = k2; } mask(k2); }
  mask(best); format(best);
  return m;
}
function qrSvg(text, px) {
  var m = qr(text), q = 4, s = m.length + q * 2, d = '';
  m.forEach(function (row, y) { row.forEach(function (on, x) { if (on) d += 'M' + (x + q) + ' ' + (y + q) + 'h1v1h-1z'; }); });
  return '<svg class="qr" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + s + ' ' + s + '" width="' + (px || 220) + '" height="' + (px || 220) + '" shape-rendering="crispEdges"><rect width="' + s + '" height="' + s + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
}

root.Pair = { newShort: newShort, norm: norm, valid: valid, show: show, offer: offer, take: take, cancel: cancel, TTL: TTL, joinUrl: function (s) { return JOIN_URL + norm(s); }, qr: qr, qrSvg: qrSvg };
})(typeof window !== 'undefined' ? window : globalThis);
