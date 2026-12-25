// Two computers with the real sync code against a made-up Firebase and ntfy on this machine: what is dismissed on one closes on the
// other, both ways, also after a dead connection, a network change, sleep, a restart, and while ntfy refuses messages.
'use strict';
const assert = require('assert'), http = require('http'), https = require('https');
const sleep = (n) => new Promise((r) => setTimeout(r, n));
let port = 0, ntfy = 200, posts = 0;
const db = {}, streams = new Set(); let seq = 0, down = false;
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  if (q.headers['x-to'] === 'ntfy.sh') { q.resume(); if (q.method === 'POST') { posts++; r.writeHead(ntfy, { 'retry-after': '60' }); return r.end(); } r.writeHead(ntfy === 200 ? 200 : 429); if (ntfy !== 200) return r.end(); return r.write('\n'); }
  if (down) return q.socket.destroy();
  if (q.method === 'POST') { let b = ''; q.on('data', (c) => (b += c)); q.on('end', () => { const k = 'k' + String(++seq).padStart(6, '0'), m = { d: JSON.parse(b).d, t: Date.now() }; db[k] = m; streams.forEach((s) => { if (!s.frozen) s.write('event: put\ndata: ' + JSON.stringify({ path: '/' + k, data: m }) + '\n\n'); }); r.end(JSON.stringify({ name: k })); }); return; }
  const from = +u.searchParams.get('startAt') || 0, data = Object.fromEntries(Object.entries(db).filter(([, m]) => m.t >= from));
  if (/event-stream/.test(q.headers.accept || '')) { r.writeHead(200, { 'Content-Type': 'text/event-stream' }); r.write('event: put\ndata: ' + JSON.stringify({ path: '/', data: Object.keys(data).length ? data : null }) + '\n\n'); streams.add(r); r.on('close', () => streams.delete(r)); return; }
  r.end(JSON.stringify(data));
});
const to = (o) => { const h = o.host || o.hostname; assert(['ntfy.sh', 'fake.invalid'].includes(h), 'nothing leaves this machine: ' + h); return Object.assign({}, o, { host: '127.0.0.1', hostname: '127.0.0.1', port, headers: Object.assign({}, o.headers, { 'x-to': h }) }); };
https.get = (o, f) => http.get(to(o), f); https.request = (o, f) => http.request(to(o), f);
const E = require('../shared/engine.js'), { Sync } = require('../desktop/sync.js');

const { FirebaseChannel } = require('../desktop/firebase.js'), listen = FirebaseChannel.prototype._listen; let idle = 0;
FirebaseChannel.prototype._listen = function () { this.o.idleMs = idle; return listen.call(this); };   // idle: how soon a silent connection counts as dead (45 s in the app)

class Dev {
  constructor(id) { this.id = id; this.state = E.emptyState(); this.since = 0; this.on(); }
  on() {
    this.sync = new Sync({ code: 'TEST-ONLY-CODE', deviceId: this.id, since: '', fbSince: this.since, onPatch: (p) => E.merge(this.state, p), onStatus: (s) => { this.status = s; }, onSince() {}, onFbSince: (t) => { this.since = t; }, firebase: () => 'https://fake.invalid' });
    this.sync.start();
  }
  off() { this.sync.stop(); }
  put(col, r) { const p = E.opPut(col, r, this.id, Date.now()); E.merge(this.state, p); this.sync.publish(E.chunks(p), false); }
  open(id) { return E.compute(this.state, Date.now()).notes.some((n) => (n.id || n) === id); }
}
let n = 0; const ok = (x, m) => { n++; assert(x, m); };
const until = async (f, ms, m) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) assert.fail(m + ' (waited ' + ms + ' ms)'); await sleep(10); } n++; return Date.now() - t; };
const note = (id) => ({ id, title: id, text: 'x', every: 60, active: true, from: '00:00', to: '24:00', days: [0, 1, 2, 3, 4, 5, 6], anchor: Date.now() - 3 * 3600e3 });
let k = 0;
async function round(a, b, how, ms, mid) {   // a pop-up on both; dismissed on a; must close on b
  const id = 'n' + (++k); a.put('notes', note(id)); await until(() => a.open(id) && b.open(id), 3000, how + ': shows on both');
  if (mid) await mid();
  a.put('acks', { id, at: Date.now() }); ok(!a.open(id), how + ': closes where it was dismissed');
  return { id, close: () => until(() => !b.open(id), ms, how + ': closes on the other one') };
}
srv.listen(0, '127.0.0.1', async () => {
  port = srv.address().port;
  const mac = new Dev('mac-test'), pc = new Dev('pc-test');
  await until(() => /^connected/.test(mac.status) && /^connected/.test(pc.status), 5000, 'both connect');
  const freeze = () => streams.forEach((s) => { s.frozen = true; });
  for (const [a, b, w] of [[mac, pc, 'Mac to PC'], [pc, mac, 'PC to Mac']]) {
    await (await round(a, b, w, 2000)).close();
    ntfy = 429; await (await round(a, b, w + ', ntfy refuses', 2000)).close(); ntfy = 200;
    let r = await round(a, b, w + ', network changed', 3000, async () => freeze()); await sleep(300); ok(b.open(r.id), 'the dead connection really missed it'); b.sync.reconnect(); a.sync.reconnect(); await r.close();
    r = await round(a, b, w + ', asleep', 3000, async () => b.off()); await sleep(200); ok(b.open(r.id)); b.on(); await r.close();
    r = await round(a, b, w + ', the sender had no network', 9000, async () => { down = true; streams.forEach((s) => s.destroy()); }); await sleep(200); down = false; await r.close();
    idle = 700; b.off(); b.on(); await until(() => /^connected/.test(b.status), 5000, 'back'); r = await round(a, b, w + ', dead without anyone noticing', 8000, async () => freeze()); await r.close(); idle = 0; b.off(); b.on(); a.sync.reconnect(); await until(() => /^connected/.test(b.status) && /^connected/.test(a.status), 5000, 'back');
  }
  for (let i = 0; i < 20; i++) { mac.sync.reconnect(); await sleep(15); } await sleep(1500); ok(streams.size === 2, 'many network changes leave one connection each: ' + streams.size);
  await (await round(mac, pc, 'after many changes', 2000)).close();
  console.log(n + ' connection checks passed'); process.exit(0);
});
setTimeout(() => { console.error('took too long'); process.exit(1); }, 60000).unref();
