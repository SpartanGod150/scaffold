/* Sync for the web version: the same messages the computers and the phone send (encrypted with a key made from the sync
   code, compressed, on the built-in Firebase database), spoken from a browser. Format of one message, as in
   desktop/sync.js: base64( 12-byte IV + AES-256-GCM( raw-deflate( JSON { d: device, p: patch, s: 1 if a snapshot } ) ) + 16-byte tag ).
   Used by web-host.js; also loadable in Node for the tests (tests/websync.test.js). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(globalThis.crypto || require('crypto').webcrypto);
  else root.WebSync = factory(root.crypto);
})(typeof self !== 'undefined' ? self : this, function (C) {
'use strict';
var enc = new TextEncoder(), dec = new TextDecoder();
var KEEP = 24 * 3600e3, FIRST_EVENT_MS = 15000, POLL_MS = 4000, POLL_FOR = 15 * 60000;

function norm(code) { return String(code || '').trim().toLowerCase(); }
function sha(s) { return C.subtle.digest('SHA-256', enc.encode(s)); }
function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
function b64(u8) { var s = ''; for (var i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); }
function unb64(s) { var t = atob(s), u = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; }
function pipe(data, stream) { return new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
function supported() { return typeof CompressionStream === 'function' && !!(C && C.subtle); }

var keys = {};
function topicFor(code) { return sha('scaffold-topic:' + norm(code)).then(function (h) { return 'scf_' + hex(h).slice(0, 24); }); }
function keyFor(code) {
  var n = norm(code);
  if (!keys[n]) keys[n] = sha('scaffold-key:' + n).then(function (h) { return C.subtle.importKey('raw', h, 'AES-GCM', false, ['encrypt', 'decrypt']); });
  return keys[n];
}
function encrypt(code, obj) {
  var iv = C.getRandomValues(new Uint8Array(12));
  return Promise.all([keyFor(code), pipe(enc.encode(JSON.stringify(obj)), new CompressionStream('deflate-raw'))]).then(function (a) {
    return C.subtle.encrypt({ name: 'AES-GCM', iv: iv }, a[0], a[1]);
  }).then(function (ct) { var out = new Uint8Array(12 + ct.byteLength); out.set(iv, 0); out.set(new Uint8Array(ct), 12); return b64(out); });
}
function decrypt(code, text) {
  var buf = unb64(text);
  return keyFor(code).then(function (k) { return C.subtle.decrypt({ name: 'AES-GCM', iv: buf.subarray(0, 12) }, k, buf.subarray(12)); })
    .then(function (pt) { return pipe(new Uint8Array(pt), new DecompressionStream('deflate-raw')); })
    .then(function (raw) { return JSON.parse(dec.decode(raw)); });
}

/* The Firebase channel (desktop/firebase.js, from a browser): a live stream of new messages (server-sent events), a
   plain "ask every few seconds" mode for networks that hold the stream back, and a send queue.
   opts: { base, topic, since (ms), onMessage(text), onStatus(text), onSince(ms) } */
function Channel(opts) {
  this.o = opts; this.alive = false; this.backoff = 2000; this.seen = {}; this.nseen = 0; this.outbox = []; this.ok = false; this.pollUntil = 0; this.lastEvent = 0;
}
Channel.prototype.path = function (q) { return this.o.base.replace(/\/+$/, '') + '/s/' + this.o.topic + '/m.json' + (q || ''); };
Channel.prototype.start = function () { var me = this; this.alive = true; this.listen(); this.cleanT = setInterval(function () { me.clean(); }, 3600e3); setTimeout(function () { me.clean(); }, 60000); };
Channel.prototype.stop = function () { this.alive = false; this.ok = false; if (this.es) { this.es.close(); this.es = null; } clearTimeout(this.reconT); clearInterval(this.cleanT); clearTimeout(this.flushT); clearTimeout(this.firstT); clearTimeout(this.pollT); };
Channel.prototype.query = function (slack) {
  var floor = Date.now() - (this.o.since ? 12 : 24) * 3600e3;   // a device that never synced looks further back for a snapshot
  return '?orderBy=' + encodeURIComponent('"t"') + '&startAt=' + (Math.max(this.o.since || 0, floor) - slack);
};
Channel.prototype.listen = function () {
  var me = this;
  if (!this.alive) return;
  if (Date.now() < this.pollUntil) return this.poll();
  if (this.es) { this.es.close(); this.es = null; }
  var es = this.es = new EventSource(this.path(this.query(60000))), got = false;
  clearTimeout(this.firstT);
  this.firstT = setTimeout(function () { if (!got) { me.pollUntil = Date.now() + POLL_FOR; es.close(); me.es = null; me.poll(); } }, FIRST_EVENT_MS);
  function onEv(e) {
    if (me.es !== es) return;
    if (!got) { got = true; clearTimeout(me.firstT); me.ok = true; me.backoff = 2000; me.o.onStatus('connected'); me.flush(); }
    me.lastEvent = Date.now(); me.event(e.type, e.data);
  }
  es.addEventListener('put', onEv); es.addEventListener('patch', onEv); es.addEventListener('keep-alive', onEv);
  es.addEventListener('cancel', function () { me.retry('Firebase refused: check the database rules', 30000); });
  es.addEventListener('auth_revoked', function () { me.retry('Firebase refused: check the database rules', 30000); });
  es.onerror = function () { if (me.es === es) { clearTimeout(me.firstT); es.close(); me.es = null; me.retry('reconnecting'); } };
};
Channel.prototype.poll = function () {
  var me = this;
  if (!this.alive) return;
  if (Date.now() >= this.pollUntil) return this.listen();
  fetch(this.path(this.query(2000))).then(function (r) { if (!r.ok) throw new Error('Firebase HTTP ' + r.status); return r.json(); }).then(function (data) {
    if (!me.ok) { me.ok = true; me.backoff = 2000; me.o.onStatus('connected (checking every few seconds: this network holds back live updates)'); me.flush(); }
    me.lastEvent = Date.now();
    if (data && typeof data === 'object') me.event('put', JSON.stringify({ path: '/', data: data }));
  }).catch(function (e) { me.ok = false; me.o.onStatus('offline (' + e.message + ')'); }).then(function () {
    clearTimeout(me.pollT); me.pollT = setTimeout(function () { me.poll(); }, me.ok ? POLL_MS : 10000);
  });
};
Channel.prototype.retry = function (why, wait) {
  var me = this;
  if (!this.alive) return;
  this.ok = false; this.o.onStatus('offline (' + why + ')');
  clearTimeout(this.reconT);
  this.reconT = setTimeout(function () { me.listen(); }, wait === undefined ? this.backoff : wait);
  this.backoff = Math.min(30000, this.backoff * 2);
};
// The page was in the background (phones close the stream): look again right away.
Channel.prototype.wake = function () { if (this.alive && (!this.ok || Date.now() - this.lastEvent > 90000)) { clearTimeout(this.reconT); this.backoff = 2000; this.listen(); } };
Channel.prototype.event = function (type, data) {
  var me = this, j;
  if (type !== 'put' && type !== 'patch') return;
  try { j = JSON.parse(data); } catch (e) { return; }
  if (!j || j.data === null || j.data === undefined) return;
  var items = j.path === '/' ? j.data : (function (o) { o[j.path.replace(/^\//, '').split('/')[0]] = j.data; return o; })({});
  Object.keys(items).sort().forEach(function (k) {
    var m = items[k];
    if (!m || typeof m.d !== 'string' || me.seen[k]) return;
    me.seen[k] = 1;
    if (++me.nseen > 5000) { var keep = Object.keys(me.seen).slice(-2000); me.seen = {}; keep.forEach(function (x) { me.seen[x] = 1; }); me.nseen = keep.length; }
    if (m.t && m.t > (me.o.since || 0)) { me.o.since = m.t; me.o.onSince(m.t); }
    me.o.onMessage(m.d);
  });
};
Channel.prototype.publish = function (msgs) { var me = this; msgs.forEach(function (m) { me.outbox.push(m); }); this.flush(); };
Channel.prototype.flush = function () {
  var me = this;
  if (this.sending || !this.outbox.length || !this.alive) return;
  this.sending = true;
  (function next() {
    if (!me.outbox.length || !me.alive) { me.sending = false; return; }
    fetch(me.path(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ d: me.outbox[0], t: { '.sv': 'timestamp' } }) })
      .then(function (r) { if (!r.ok) throw new Error('Firebase HTTP ' + r.status); return r.json(); })
      .then(function (r) { if (r && r.name) me.seen[r.name] = 1; me.outbox.shift(); next(); })
      .catch(function () { me.sending = false; clearTimeout(me.flushT); me.flushT = setTimeout(function () { me.flush(); }, 5000); });
  })();
};
Channel.prototype.clean = function () {
  var me = this;
  fetch(this.path('?orderBy=' + encodeURIComponent('"t"') + '&endAt=' + (Date.now() - KEEP) + '&limitToFirst=300')).then(function (r) { return r.ok ? r.json() : null; }).then(function (old) {
    var ks = Object.keys(old || {}), o = {}; if (!ks.length) return;
    ks.forEach(function (k) { o[k] = null; });
    return fetch(me.path(), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) });
  }).catch(function () {});
};

return { norm: norm, topicFor: topicFor, keyFor: keyFor, encrypt: encrypt, decrypt: decrypt, Channel: Channel, supported: supported };
});
