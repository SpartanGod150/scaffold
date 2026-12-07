// A fake Google Calendar (REST, the way shared/gbridge.js talks to it) for the sync stress test.
// What it can do that the plain fake can't: a Google clock that disagrees with the computer's, request delay, injected failures
// (errors, a reply lost after the change was made), a request log, paging, edits and deletes made "inside Google Calendar".
'use strict';
const E = require('../shared/engine.js');

function create() {
  const G = { skew: 0, latency: 0, log: [], fail: null, pageSize: 0, calls: 0 };
  let last = 0;
  G.now = () => (last = Math.max(Date.now() + G.skew, last + 1));
  const iso = (t) => new Date(t).toISOString();
  const CALS = [
    { id: 'me@x', summary: 'Me', backgroundColor: '#9fe1e7', accessRole: 'owner', primary: true },
    { id: 'work@x', summary: 'Work', backgroundColor: '#f83a22', accessRole: 'writer' },
    { id: 'hol@x', summary: 'Holidays', backgroundColor: '#16a765', accessRole: 'reader' },
  ];
  const store = { 'me@x': {}, 'work@x': {}, 'hol@x': {} }, exc = {}, tomb = { 'me@x': 0, 'work@x': 0, 'hol@x': 0 };
  let nid = 1;
  const calId = (c) => (c === 'primary' ? 'me@x' : c);
  const ms = (t) => (t.dateTime ? Date.parse(t.dateTime) : E.at(E.fromKey(t.date), '00:00'));
  const compact = (t) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const clone = (o) => JSON.parse(JSON.stringify(o));
  function setFields(ev, res) {
    for (const k of Object.keys(res)) {
      if (res[k] === null) delete ev[k];
      else if (k === 'extendedProperties') { const pr = Object.assign({}, (ev[k] || {}).private || {}, (res[k] || {}).private || {}); for (const kk of Object.keys(pr)) if (pr[kk] === null) delete pr[kk]; ev[k] = { private: pr }; }
      else if (k === 'start' || k === 'end') { ev[k] = Object.assign({}, ev[k] || {}, res[k]); for (const kk of Object.keys(ev[k])) if (ev[k][kk] === null) delete ev[k][kk]; }
      else ev[k] = clone(res[k]);
    }
  }
  function instancesOf(m) {
    const s = ms(m.start), len = ms(m.end) - s, rule = (m.recurrence || []).join('\n');
    return E.expandRule({ start: s, allDay: !!m.start.date, rrule: rule }, 500).map((t) => {
      const o = (exc[m.id] || {})[t] || {};
      const inst = Object.assign(clone(m), { id: m.id + '_' + compact(t), recurringEventId: m.id, originalStartTime: m.start.date ? { date: E.dateKey(t) } : { dateTime: iso(t) } });
      delete inst.recurrence;
      if (m.start.date) { inst.start = { date: E.dateKey(t) }; inst.end = { date: E.dateKey(t + len) }; } else { inst.start = { dateTime: iso(t) }; inst.end = { dateTime: iso(t + len) }; }
      setFields(inst, o); inst.updated = iso(Math.max(Date.parse(m.updated), o.upd || 0));
      if (o.status === 'cancelled') inst.status = 'cancelled';
      return inst;
    });
  }
  const findInst = (c, id) => { const m = store[c][id.split('_')[0]]; return m && instancesOf(m).find((i) => i.id === id); };
  const Cal = {
    list(c, o) {
      c = calId(c);
      if (!store[c]) throw Object.assign(new Error('Not Found'), { code: 404 });
      const items = Object.values(store[c]).filter((e) => e && e.id);
      if (o.privateExtendedProperty) { const [k, v] = o.privateExtendedProperty.split('='); return { items: items.filter((e) => ((e.extendedProperties || {}).private || {})[k] === v) }; }
      if (o.updatedMin) {
        const t = Date.parse(o.updatedMin);
        const hit = items.some((e) => Date.parse(e.updated) >= t) || Object.keys(exc).some((s) => store[c][s] && Object.values(exc[s]).some((x) => (x.upd || 0) >= t)) || tomb[c] >= t;
        return { items: hit ? [{ id: 'x' }] : [] };
      }
      const a = Date.parse(o.timeMin), b = Date.parse(o.timeMax);
      if (o.singleEvents === 'false') return { items: items.filter((e) => e.recurrence) };
      const out = [];
      items.forEach((e) => { (e.recurrence ? instancesOf(e) : [e]).forEach((i) => { if (ms(i.end) > a && ms(i.start) < b) out.push(i); }); });
      return { items: out };
    },
    get(c, id) { c = calId(c); const e = (store[c] && store[c][id]) || (store[c] && findInst(c, id)); if (!e) throw Object.assign(new Error('Not Found'), { code: 404 }); return clone(e); },
    insert(res, c) { c = calId(c); const id = 'ev' + nid++; const e = { id, status: 'confirmed', updated: iso(G.now()) }; setFields(e, res); store[c][id] = e; return e; },
    patch(res, c, id) {
      c = calId(c);
      if (store[c][id]) { setFields(store[c][id], res); store[c][id].updated = iso(G.now()); return store[c][id]; }
      const inst = findInst(c, id); if (!inst) throw Object.assign(new Error('Not Found'), { code: 404 });
      const t = ms(inst.originalStartTime.dateTime ? inst.originalStartTime : { date: inst.originalStartTime.date });
      exc[inst.recurringEventId] = exc[inst.recurringEventId] || {};
      const o = exc[inst.recurringEventId][t] = Object.assign(exc[inst.recurringEventId][t] || {}, clone(res), { upd: G.now() });
      return Object.assign(findInst(c, id), { updated: iso(o.upd) });
    },
    move(c, id, dest) { c = calId(c); if (!store[c][id]) throw Object.assign(new Error('Not Found'), { code: 404 }); store[dest][id] = store[c][id]; delete store[c][id]; tomb[c] = G.now(); store[dest][id].updated = iso(G.now()); return store[dest][id]; },
    remove(c, id) {
      c = calId(c);
      if (store[c][id]) { delete store[c][id]; tomb[c] = G.now(); return; }
      const inst = findInst(c, id); if (!inst) throw Object.assign(new Error('deleted'), { code: 410 });
      const t = ms(inst.originalStartTime.dateTime ? inst.originalStartTime : { date: inst.originalStartTime.date });
      exc[inst.recurringEventId] = exc[inst.recurringEventId] || {}; exc[inst.recurringEventId][t] = { status: 'cancelled', upd: G.now() };
    },
    instances(c, id, o) { c = calId(c); const b = o.timeMax ? Date.parse(o.timeMax) : Infinity; return { items: instancesOf(store[c][id]).filter((i) => ms(i.start) < b && i.status !== 'cancelled') }; },
  };
  const sleep = (n) => new Promise((r) => setTimeout(r, n));
  G.http = async function (method, url, headers, body) {
    const u = new URL(url), p = u.pathname.replace('/calendar/v3', '').split('/').map(decodeURIComponent), q = Object.fromEntries(u.searchParams);
    const b = body ? JSON.parse(body) : null;
    G.calls++;
    const entry = { method, path: u.pathname.replace('/calendar/v3', ''), q, b, n: G.calls };
    G.log.push(entry);
    if (G.latency) await sleep(G.latency);
    const f = G.fail && G.fail(entry);   // { status, text } = answer instead; { lose: true } = do it, but the answer is lost
    if (f && !f.lose) return { status: f.status, text: JSON.stringify({ error: { message: f.text || 'fail' } }) };
    let out;
    try {
      if (p[1] === 'users') { const id = p[4]; out = id === 'primary' ? { id: 'me@x' } : { items: CALS }; }
      else if (p[1] === 'colors') out = { event: { 1: { background: '#a4bdfc' }, 5: { background: '#fbd75b' }, 11: { background: '#dc2127' } } };
      else if (p[1] === 'calendars' && !p[3]) out = {};
      else {
        const c = p[2], id = p[4], sub = p[5];
        if (!id && method === 'GET') {
          const r = Cal.list(c, q);
          if (G.pageSize && r.items.length > G.pageSize) { const at = +(q.pageToken || 0); out = { items: r.items.slice(at, at + G.pageSize), nextPageToken: at + G.pageSize < r.items.length ? String(at + G.pageSize) : undefined }; }
          else out = r;
        }
        else if (!id && method === 'POST') out = Cal.insert(b, c);
        else if (sub === 'instances') out = Cal.instances(c, id, q);
        else if (sub === 'move') out = Cal.move(c, id, q.destination);
        else if (method === 'GET') out = Cal.get(c, id);
        else if (method === 'PATCH') out = Cal.patch(b, c, id);
        else if (method === 'DELETE') { Cal.remove(c, id); out = null; }
      }
    } catch (e) {
      const st = e.code || (/Not Found/.test(e.message) ? 404 : 400);
      return { status: st, text: JSON.stringify({ error: { message: e.message } }) };
    }
    if (f && f.lose) return { status: 503, text: JSON.stringify({ error: { message: 'Service Unavailable' } }) };
    return out == null ? { status: 204, text: '' } : { status: 200, text: JSON.stringify(out) };
  };
  // "Inside Google Calendar": edits and deletes made by the user there, not through Scaffold.
  G.edit = (cal, id, fields) => Cal.patch(fields, cal, id);
  G.remove = (cal, id) => Cal.remove(cal, id);
  G.add = (cal, fields) => Cal.insert(fields, cal);
  G.store = store; G.CALS = CALS; G.find = (cal, fn) => Object.values(store[cal]).filter((e) => e && e.id).find(fn);
  G.all = (cal) => Object.values(store[cal]).filter((e) => e && e.id);
  G.writes = () => G.log.filter((x) => x.method !== 'GET').length;
  return G;
}
module.exports = { create };
