// Runs the real bridge script (ui/gcal-script.js, v2) against a fake Google Calendar API, through desktop/calendar.js.
// Run: node tests/gcal.v2.test.js        (Apps Script bridge)
//      node tests/gcal.v2.test.js api    (Sign in with Google: shared/gbridge.js talking REST to the same fake)
const API_MODE = process.argv[2] === 'api';
const http = require('http'), assert = require('assert'), crypto = require('crypto');
const E = require('../shared/engine.js'), Cal = require('../desktop/calendar.js');
global.window = {}; require('../ui/gcal-script.js');
const SECRET = 's3cret', SRC = window.GCAL_SCRIPT.replace('__SECRET__', SECRET);

// ---------- fake Calendar advanced service ----------
let clock = Date.now();
const tick = () => (clock = Math.max(Date.now(), clock + 1));
const CALS = [
  { id: 'me@x', summary: 'Me', backgroundColor: '#9fe1e7', accessRole: 'owner', primary: true },
  { id: 'work@x', summary: 'Work', backgroundColor: '#f83a22', accessRole: 'writer' },
  { id: 'hol@x', summary: 'Holidays', backgroundColor: '#16a765', accessRole: 'reader' },
];
const store = { 'me@x': {}, 'work@x': {}, 'hol@x': {} }, exc = {};   // exc[series][ostartMs] = override | { status: 'cancelled' }
let nid = 1;
const calId = (c) => (c === 'primary' ? 'me@x' : c);
const ms = (t) => (t.dateTime ? Date.parse(t.dateTime) : E.at(E.fromKey(t.date), '00:00'));
const compact = (t) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
function setFields(ev, res) { for (const k of Object.keys(res)) { if (res[k] === null) delete ev[k]; else if (k === 'extendedProperties') { const pr = Object.assign({}, (ev[k] || {}).private || {}, (res[k] || {}).private || {}); for (const kk of Object.keys(pr)) if (pr[kk] === null) delete pr[kk]; ev[k] = { private: pr }; }   /* like Google: private properties merge, null removes */ else if (k === 'start' || k === 'end') { ev[k] = Object.assign({}, ev[k] || {}, res[k]); for (const kk of Object.keys(ev[k])) if (ev[k][kk] === null) delete ev[k][kk]; } else ev[k] = JSON.parse(JSON.stringify(res[k])); } }
function instancesOf(m) {
  const s = ms(m.start), len = ms(m.end) - s, rule = (m.recurrence || []).join('\n');
  return E.expandRule({ start: s, allDay: !!m.start.date, rrule: rule }, 500).map((t) => {
    const o = (exc[m.id] || {})[t] || {};
    const inst = Object.assign(JSON.parse(JSON.stringify(m)), { id: m.id + '_' + compact(t), recurringEventId: m.id, originalStartTime: m.start.date ? { date: E.dateKey(t) } : { dateTime: new Date(t).toISOString() } });
    delete inst.recurrence;
    if (m.start.date) { inst.start = { date: E.dateKey(t) }; inst.end = { date: E.dateKey(t + len) }; } else { inst.start = { dateTime: new Date(t).toISOString() }; inst.end = { dateTime: new Date(t + len).toISOString() }; }
    setFields(inst, o); inst.updated = new Date(Math.max(Date.parse(m.updated), o.upd || 0)).toISOString();
    return inst;
  });
}
function findInst(c, id) { const [series] = id.split('_'); const m = store[c][series]; return m && instancesOf(m).find((i) => i.id === id); }
const Calendar = {
  CalendarList: { list: () => ({ items: CALS }) },
  Colors: { get: () => ({ event: { 1: { background: '#a4bdfc' }, 5: { background: '#fbd75b' }, 11: { background: '#dc2127' } } }) },
  Events: {
    list(c, o) {
      c = calId(c);
      let items = Object.values(store[c]);
      if (o.privateExtendedProperty) { const [k, v] = o.privateExtendedProperty.split('='); return { items: items.filter((e) => ((e.extendedProperties || {}).private || {})[k] === v) }; }
      if (o.updatedMin) { const t = Date.parse(o.updatedMin); const hit = items.some((e) => Date.parse(e.updated) >= t) || Object.keys(exc).some((s) => store[c][s] && Object.values(exc[s]).some((x) => (x.upd || 0) >= t)) || (store[c]._deleted || 0) >= t; return { items: hit ? [{ id: 'x' }] : [] }; }
      const a = Date.parse(o.timeMin), b = Date.parse(o.timeMax);
      if (!o.singleEvents) return { items: items.filter((e) => e.id && e.recurrence) };
      const out = [];
      items.forEach((e) => { if (!e.id) return; (e.recurrence ? instancesOf(e) : [e]).forEach((i) => { if (ms(i.end) > a && ms(i.start) < b) out.push(i); }); });
      return { items: out };
    },
    get(c, id) { c = calId(c); const e = store[c][id] || findInst(c, id); if (!e) throw new Error('404 Not Found'); return JSON.parse(JSON.stringify(e)); },
    insert(res, c) { c = calId(c); const id = 'ev' + nid++; const e = { id, status: 'confirmed', updated: new Date(tick()).toISOString() }; setFields(e, res); store[c][id] = e; return e; },
    patch(res, c, id) {
      c = calId(c);
      if (store[c][id]) { setFields(store[c][id], res); store[c][id].updated = new Date(tick()).toISOString(); return store[c][id]; }
      const inst = findInst(c, id); if (!inst) throw new Error('404 Not Found');
      const t = ms(inst.originalStartTime.dateTime ? inst.originalStartTime : { date: inst.originalStartTime.date });
      exc[inst.recurringEventId] = exc[inst.recurringEventId] || {};
      const o = exc[inst.recurringEventId][t] = Object.assign(exc[inst.recurringEventId][t] || {}, JSON.parse(JSON.stringify(res)), { upd: tick() });
      return Object.assign(findInst(c, id), { updated: new Date(o.upd).toISOString() });
    },
    move(c, id, dest) { c = calId(c); store[dest][id] = store[c][id]; delete store[c][id]; store[dest][id].updated = new Date(tick()).toISOString(); return store[dest][id]; },
    remove(c, id) {
      c = calId(c);
      if (store[c][id]) { delete store[c][id]; store[c]._deleted = tick(); return; }
      const inst = findInst(c, id); if (!inst) throw new Error('410 deleted');
      const t = ms(inst.originalStartTime.dateTime ? inst.originalStartTime : { date: inst.originalStartTime.date });
      exc[inst.recurringEventId] = exc[inst.recurringEventId] || {}; exc[inst.recurringEventId][t] = { status: 'cancelled', upd: tick() };
    },
    instances(c, id, o) { c = calId(c); const b = o.timeMax ? Date.parse(o.timeMax) : Infinity; return { items: instancesOf(store[c][id]).filter((i) => ms(i.start) < b && i.status !== 'cancelled') }; },
  },
};
// cancelled instances are reported with status 'cancelled' (the script skips them)
const pad = (n) => String(n).padStart(2, '0');
const Utilities = {
  DigestAlgorithm: { MD5: 'md5' },
  computeDigest: (alg, s) => [...crypto.createHash('md5').update(s).digest()],
  base64Encode: (bytes) => Buffer.from(bytes).toString('base64'),
  formatDate(d, tz, f) {
    const Y = d.getUTCFullYear(), M = pad(d.getUTCMonth() + 1), D = pad(d.getUTCDate()), h = pad(d.getUTCHours()), m = pad(d.getUTCMinutes()), s = pad(d.getUTCSeconds());
    if (f === 'yyyyMMdd') return '' + Y + M + D;
    if (f === 'yyyy-MM-dd') return Y + '-' + M + '-' + D;
    return '' + Y + M + D + 'T' + h + m + s + 'Z';
  },
};
// calendars themselves (v3: editing calendars)
const CALCOL = { 1: { background: '#ac725e' }, 14: { background: '#9fe1e7' }, 3: { background: '#f83a22' }, 10: { background: '#16a765' }, 22: { background: '#f691b2' } };
Calendar.Colors.get = ((g) => () => Object.assign(g(), { calendar: CALCOL }))(Calendar.Colors.get);
const findCal = (id) => CALS.find((c) => c.id === id);
Calendar.Calendars = {
  insert(r) { const id = 'new' + nid++ + '@x'; CALS.push({ id, summary: r.summary, backgroundColor: '#9fc6e7', accessRole: 'owner' }); store[id] = {}; return { id }; },
  patch(r, id) { const c = findCal(id); if (!c || c.accessRole !== 'owner') throw new Error('Forbidden'); if (r.summary) c.summary = r.summary; return c; },
  remove(id) { const c = findCal(id); if (!c || c.accessRole !== 'owner' || c.primary) throw new Error('Forbidden'); CALS.splice(CALS.indexOf(c), 1); delete store[id]; },
};
Calendar.CalendarList.insert = (r) => { CALS.push({ id: r.id, summary: 'Shared ' + r.id, backgroundColor: '#cabdbf', accessRole: 'reader' }); store[r.id] = {}; return { id: r.id }; };
Calendar.CalendarList.remove = (id) => { const c = findCal(id); CALS.splice(CALS.indexOf(c), 1); delete store[id]; };
Calendar.CalendarList.patch = (r, id) => { const c = findCal(id); if (r.colorId) c.backgroundColor = CALCOL[r.colorId].background; else if (r.backgroundColor) c.backgroundColor = r.backgroundColor; return c; };
const LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }), getUserLock: () => ({ waitLock() {}, releaseLock() {} }) };
const ContentService = { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ s, setMimeType() { return this; } }) };
const doPost = new Function('Calendar', 'Utilities', 'LockService', 'ContentService', 'CacheService', SRC + '\nreturn doPost;')(Calendar, Utilities, LockService, ContentService, {});


// ---------- REST adapter: the same fake, reached the way shared/gbridge.js calls Google ----------
function rest(method, url, headers, body) {
  const u = new URL(url), p = u.pathname.replace('/calendar/v3', '').split('/').map(decodeURIComponent), q = {};
  u.searchParams.forEach((v, k) => { q[k] = v === 'true' ? true : v === 'false' ? false : v; });
  const b = body ? JSON.parse(body) : null;
  let out;
  try {
    if (headers.Authorization !== 'Bearer tok') { const e = new Error('401'); e.code = 401; throw e; }
    if (p[1] === 'users') {   // /users/me/calendarList[/id]
      const id = p[4];
      if (method === 'GET' && !id) out = Calendar.CalendarList.list();
      else if (method === 'GET' && id === 'primary') out = { id: 'me@x' };
      else if (method === 'POST') out = Calendar.CalendarList.insert(b);
      else if (method === 'DELETE') out = (Calendar.CalendarList.remove(id), null);
      else if (method === 'PATCH') out = Calendar.CalendarList.patch(b, id);
    } else if (p[1] === 'colors') out = Calendar.Colors.get();
    else if (p[1] === 'calendars' && !p[3]) {   // /calendars[/id]
      if (method === 'POST') out = Calendar.Calendars.insert(b);
      else if (method === 'PATCH') out = Calendar.Calendars.patch(b, p[2]);
      else if (method === 'DELETE') out = (Calendar.Calendars.remove(p[2]), null);
    } else {   // /calendars/c/events[/id[/instances|/move]]
      const c = p[2], id = p[4], sub = p[5];
      if (!id && method === 'GET') out = Calendar.Events.list(c, q);
      else if (!id && method === 'POST') out = Calendar.Events.insert(b, c);
      else if (sub === 'instances') out = Calendar.Events.instances(c, id, q);
      else if (sub === 'move') out = Calendar.Events.move(c, id, q.destination);
      else if (method === 'GET') out = Calendar.Events.get(c, id);
      else if (method === 'PATCH') out = Calendar.Events.patch(b, c, id);
      else if (method === 'DELETE') out = (Calendar.Events.remove(c, id), null);
    }
  } catch (e) {
    const st = e.code || (/404|Not Found/.test(e.message) ? 404 : /410/.test(e.message) ? 410 : /Forbidden/.test(e.message) ? 403 : 400);
    return Promise.resolve({ status: st, text: JSON.stringify({ error: { message: e.message } }) });
  }
  return Promise.resolve(out == null ? { status: 204, text: '' } : { status: 200, text: JSON.stringify(out) });
}
if (API_MODE) {
  const GBridge = require('../shared/gbridge.js');
  let expired = true;   // the first call has no token yet: checks the 401 -> fresh token -> retry path
  Cal.setGoogle(GBridge.create({ http: rest, token: async () => (expired ? 'old' : 'tok'), expire: () => { expired = false; } }));
}

// ---------- HTTP wrapper (same redirect dance as Apps Script) ----------
const results = {}; let rid = 1;
const srv = http.createServer((req, res) => {
  if (req.method === 'GET') { res.setHeader('Content-Type', 'application/json'); return res.end(results[req.url.split('=')[1]]); }
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    let out; try { out = doPost({ postData: { contents: body } }).s; } catch (e) { out = JSON.stringify({ error: String(e && e.stack || e) }); }
    const id = rid++; results[id] = out; res.writeHead(302, { Location: '/r?id=' + id }); res.end();
  });
});

if (process.env.SERVE) {   // manual mode: serve the fake Google with a few events (for testing a device against it)
  const d = E.addDays(Date.now(), 0), at = (k, h) => E.at(E.addDays(d, k), h);
  store['work@x'].w1 = { id: 'w1', summary: 'Standup', description: 'Room 4', colorId: '5', start: { dateTime: new Date(at(0, '09:00')).toISOString() }, end: { dateTime: new Date(at(0, '09:30')).toISOString() }, updated: new Date(tick()).toISOString() };
  store['hol@x'].h1 = { id: 'h1', summary: 'Holiday', start: { date: E.dateKey(at(1, '12:00')) }, end: { date: E.dateKey(at(2, '12:00')) }, updated: new Date(tick()).toISOString() };
  store['me@x'].s1 = { id: 's1', summary: 'Gym', recurrence: ['RRULE:FREQ=DAILY;COUNT=4'], start: { dateTime: new Date(at(0, '18:00')).toISOString() }, end: { dateTime: new Date(at(0, '19:00')).toISOString() }, updated: new Date(tick()).toISOString() };
  srv.listen(+process.env.SERVE, () => console.log('fake Google on', process.env.SERVE));
} else srv.listen(0, async () => {
  const url = API_MODE ? 'google' : 'http://127.0.0.1:' + srv.address().port + '/exec';
  const state = E.emptyState(), local = {};
  const run = async () => { const r = await Cal.syncOnce({ url, secret: SECRET, state, local, Engine: E, by: 'mac', apply: (p) => E.merge(state, p) }); state.gev = r.gev; return r; };
  const evs = () => Object.values(E.eventsFor(state));
  const put = (rec) => E.merge(state, E.opPut('events', rec, 'phone', tick()));
  const day = E.addDays(Date.now(), 2), at = (k, h) => E.at(E.addDays(day, k), h);
  let pass = 0; const ok = () => pass++;
  try {
    // Google side: one event in Work (yellow), one weekly series in Me, one holiday
    store['work@x'].w1 = { id: 'w1', summary: 'Standup', description: 'Room 4', colorId: '5', start: { dateTime: new Date(at(0, '09:00')).toISOString() }, end: { dateTime: new Date(at(0, '09:30')).toISOString() }, updated: new Date(tick()).toISOString() };
    store['hol@x'].h1 = { id: 'h1', summary: 'Holiday', start: { date: E.dateKey(at(1, '12:00')) }, end: { date: E.dateKey(at(2, '12:00')) }, updated: new Date(tick()).toISOString() };
    store['me@x'].s1 = { id: 's1', summary: 'Gym', recurrence: ['RRULE:FREQ=DAILY;COUNT=4'], start: { dateTime: new Date(at(0, '18:00')).toISOString() }, end: { dateTime: new Date(at(0, '19:00')).toISOString() }, updated: new Date(tick()).toISOString() };
    let r = await run();
    assert.strictEqual(r.v, 3);
    const g = state.gev;
    assert.deepStrictEqual(g._cals.list.map((c) => c.name + (c.ro ? '(ro)' : '')), ['Me', 'Work', 'Holidays(ro)']);
    const su = evs().find((e) => e.title === 'Standup');
    assert.ok(su.cal === 'work@x' && su.color === '5' && su.desc === 'Room 4' && !su.ro); ok();
    const hol = evs().find((e) => e.title === 'Holiday');
    assert.ok(hol.allDay && hol.ro && E.hhmm(hol.start) === '00:00'); ok();
    let gym = evs().filter((e) => e.title === 'Gym').sort((a, b) => a.start - b.start);
    assert.strictEqual(gym.length, 4); assert.ok(gym.every((e) => e.series === 's1' && /COUNT=4/.test(e.rrule) && e.ostart === e.start)); ok();

    // nothing changed: cheap answer, same copy
    const before = JSON.stringify(Object.keys(state.gev).sort());
    r = await run(); assert.ok(/synced/.test(r.status)); assert.strictEqual(JSON.stringify(Object.keys(state.gev).sort()), before); ok();

    // Scaffold: new event in Work, red, with a description
    put({ id: 'sc1', title: 'Review', cal: 'work@x', color: '11', desc: 'notes', start: at(1, '14:00'), end: at(1, '15:00') });
    await run();
    const rv = evs().find((e) => e.title === 'Review');
    assert.ok(rv && rv.id === 'sc1' && rv.cal === 'work@x' && rv.color === '11' && rv.desc === 'notes'); ok();

    // Scaffold: weekly series on 2 days, 4 times; shows locally before the push
    const ws = at(0, '07:00'), wd = new Date(ws).getDay();
    put({ id: 'sc2', title: 'Run', start: ws, end: ws + 1800e3, rrule: E.buildRule({ freq: 'weekly', days: [wd, (wd + 2) % 7], count: 4 }, false) });
    assert.strictEqual(evs().filter((e) => e.title === 'Run').length, 4, 'local preview of the series'); ok();
    await run();
    let run4 = evs().filter((e) => e.title === 'Run');
    assert.strictEqual(run4.length, 4); assert.ok(run4.every((e) => e.series && !e.virt), 'Google copies replace the preview'); ok();

    // Edit one occurrence
    gym = evs().filter((e) => e.title === 'Gym').sort((a, b) => a.start - b.start);
    put(Object.assign({}, gym[1], { title: 'Gym (legs)', scope: 'one' }));
    await run();
    assert.deepStrictEqual(evs().filter((e) => /^Gym/.test(e.title)).sort((a, b) => a.start - b.start).map((e) => e.title), ['Gym', 'Gym (legs)', 'Gym', 'Gym']); ok();

    // All events: move the 3rd one hour later -> every occurrence moves (shows right away, then from Google)
    gym = evs().filter((e) => /^Gym/.test(e.title)).sort((a, b) => a.start - b.start);
    put(Object.assign({}, gym[2], { title: 'Gym', start: gym[2].start + 3600e3, end: gym[2].end + 3600e3, scope: 'all', keepRule: true }));
    assert.ok(evs().filter((e) => e.series === 's1').every((e) => E.hhmm(e.start) === '19:00'), 'shown right away'); ok();
    await run();
    gym = evs().filter((e) => e.series === 's1').sort((a, b) => a.start - b.start);
    assert.strictEqual(gym.length, 4); assert.ok(gym.every((e) => E.hhmm(e.start) === '19:00'), 'Google moved them'); ok();

    // This and following from the 3rd: rename -> 2 old + 2 new, still 4 in total
    put(Object.assign({}, gym[2], { title: 'Swim', scope: 'following', keepRule: true }));
    await run();
    const all = evs().filter((e) => /^(Gym|Swim)/.test(e.title)).sort((a, b) => a.start - b.start);
    assert.deepStrictEqual(all.map((e) => e.title.replace(' (legs)', '')), ['Gym', 'Gym', 'Swim', 'Swim']);
    assert.ok(/UNTIL=/.test(store['me@x'].s1.recurrence[0]), 'old series ends'); ok();

    // Delete one occurrence, then all of a series
    const sw = all.filter((e) => e.title === 'Swim');
    E.merge(state, E.opDel('events', Object.assign({}, sw[0], { scope: 'one' }), 'phone', tick()));
    await run();
    assert.strictEqual(evs().filter((e) => e.title === 'Swim').length, 1); ok();
    run4 = evs().filter((e) => e.title === 'Run');
    E.merge(state, E.opDel('events', Object.assign({}, run4[0], { scope: 'all' }), 'phone', tick()));
    assert.strictEqual(evs().filter((e) => e.title === 'Run').length, 0, 'gone right away'); ok();
    await run();
    assert.strictEqual(evs().filter((e) => e.title === 'Run').length, 0); ok();

    // Move a single event to another calendar
    const rv2 = evs().find((e) => e.title === 'Review');
    put(Object.assign({}, rv2, { cal: 'me@x', oldCal: 'work@x' }));
    await run();
    assert.strictEqual(evs().find((e) => e.title === 'Review').cal, 'me@x'); assert.ok(!store['work@x'][rv2.gid]); ok();

    // Editing calendars (queued from any device as cfg "calop:" records; the Mac does them)
    const op = (o) => E.merge(state, E.opPut('cfg', Object.assign({ id: 'calop:' + nid++, at: tick() }, o), 'phone', tick()));
    op({ op: 'rename', cal: 'me@x', name: 'Ariel' }); op({ op: 'color', cal: 'me@x', color: '#f691b2' });
    op({ op: 'create', name: 'Study', color: '#16a765' }); op({ op: 'sub', sub: 'friend@x' });
    await run();
    const names = () => state.gev._cals.list.map((c) => c.name + ':' + c.color + ':' + (c.owner ? 'own' : 'other'));
    assert.ok(names().includes('Ariel:#f691b2:own'), 'renamed + recolored'); assert.ok(names().includes('Study:#16a765:own'), 'created with its color');
    assert.ok(names().includes('Shared friend@x:#cabdbf:other'), 'subscribed'); ok();
    const ops = () => Object.keys(state.cfg).filter((k) => k.indexOf('calop:') === 0).map((k) => state.cfg[k]);
    assert.ok(ops().every((o) => o.done && o.pushed && !o.err), 'every change marked done ' + JSON.stringify(ops())); ok();
    const study = state.gev._cals.list.find((c) => c.name === 'Study').id;
    put({ title: 'Exam prep', cal: study, start: E.at(E.addDays(Date.now(), 2), '10:00'), end: E.at(E.addDays(Date.now(), 2), '11:00') });
    await run();
    assert.ok(evs().some((e) => e.title === 'Exam prep' && e.cal === study)); ok();
    // A new calendar and an event in it, made together: the event waits for the calendar, then goes in it
    const tripOp = 'calop:' + nid++;
    E.merge(state, E.opPut('cfg', { id: tripOp, op: 'create', name: 'Trip', color: '#16a765', at: tick() }, 'phone', tick()));
    put({ id: 'trip1', title: 'Flight', cal: 'new:' + tripOp, start: E.at(E.addDays(Date.now(), 3), '08:00'), end: E.at(E.addDays(Date.now(), 3), '10:00') });
    r = await run();
    const trip = state.gev._cals.list.find((c) => c.name === 'Trip');
    assert.ok(trip, 'calendar made'); assert.strictEqual(state.events.trip1.cal, trip.id, 'event points at the real calendar');
    assert.ok(Object.values(store[trip.id]).some((e) => e.summary === 'Flight'), 'event is in it on Google'); assert.ok(!r.fails.length, JSON.stringify(r.fails)); ok();
    op({ op: 'delete', cal: study }); op({ op: 'unsub', cal: 'friend@x' }); op({ op: 'delete', cal: 'me@x' });
    await run();
    assert.ok(!state.gev._cals.list.some((c) => c.id === study || c.id === 'friend@x'), 'deleted + unsubscribed'); assert.ok(!evs().some((e) => e.title === 'Exam prep')); ok();
    assert.ok(ops().some((o) => o.op === 'delete' && o.cal === 'me@x' && o.err), 'the main calendar can\'t be deleted: reported, not retried forever'); ok();
    await run(); assert.strictEqual(Object.values(state.events).filter((e) => e.cal === study && !e.del).length, 0, 'its Scaffold copies are not sent back'); ok();

    // Editing one thing of a moved occurrence and applying it to the others changes only that thing (user, 2026-12-06):
    // a daily 07:00 series, one day moved to 09:00 ("only this"), then a color-only change for "All events".
    store['me@x'].y1 = { id: 'y1', summary: 'Yoga', description: 'Mat', colorId: '3', recurrence: ['RRULE:FREQ=DAILY;COUNT=5'], start: { dateTime: new Date(at(0, '07:00')).toISOString() }, end: { dateTime: new Date(at(0, '08:00')).toISOString() }, updated: new Date(tick()).toISOString() };
    await run();
    let yoga = evs().filter((e) => e.series === 'y1').sort((a, b) => a.start - b.start);
    assert.strictEqual(yoga.length, 5);
    put(Object.assign({}, yoga[1], { start: yoga[1].start + 2 * 3600e3, end: yoga[1].end + 2 * 3600e3, scope: 'one' }));
    await run();
    yoga = evs().filter((e) => e.series === 'y1').sort((a, b) => a.start - b.start);
    assert.strictEqual(E.hhmm(yoga[1].start), '09:00', 'one day moved');
    const moved = yoga[1];
    clock += 50;   // a real edit comes seconds after the last sync stamped the record
    put(Object.assign({}, moved, { color: '9', scope: 'all', keepRule: true, chg: ['color'] }));
    yoga = evs().filter((e) => e.series === 'y1').sort((a, b) => a.start - b.start);
    assert.ok(yoga.filter((e) => e.id !== moved.id).every((e) => E.hhmm(e.start) === '07:00' && e.color === '9' && e.title === 'Yoga'), 'right away: others keep 07:00, take only the color');
    await run();
    yoga = evs().filter((e) => e.series === 'y1').sort((a, b) => a.start - b.start);
    // (the old dev-only Apps Script bridge applies the whole record; only the real Google API path is held to this)
    if (API_MODE) assert.ok(yoga.filter((e) => e.start !== moved.start).every((e) => E.hhmm(e.start) === '07:00'), 'from Google: others still at 07:00');
    if (API_MODE) { const y1 = store['me@x'].y1; assert.strictEqual(y1.colorId, '9', 'color reached the series'); assert.strictEqual(new Date(y1.start.dateTime).getTime(), at(0, '07:00'), 'the series start was not moved'); assert.strictEqual(y1.description, 'Mat'); }
    ok();
    // Same for "This and following": the new series starts at that day's own 07:00 slot, with the old title and description.
    if (API_MODE) {
      yoga = evs().filter((e) => e.series === 'y1').sort((a, b) => a.start - b.start);
      const third = yoga.find((e) => E.hhmm(e.start) === '07:00' && e.start > moved.start);
      clock += 50;
      put(Object.assign({}, third, { color: '5', scope: 'following', keepRule: true, chg: ['color'] }));
      await run();
      if (API_MODE) {
        const fresh = Object.values(store['me@x']).filter((e) => e.summary === 'Yoga' && e.id !== 'y1' && e.recurrence);
        assert.strictEqual(fresh.length, 1, 'one new series');
        assert.strictEqual(fresh[0].colorId, '5'); assert.strictEqual(fresh[0].description, 'Mat');
        assert.strictEqual(new Date(fresh[0].start.dateTime).getTime(), third.start, 'starts at that occurrence\'s own slot (07:00)');
      }
      if (API_MODE) assert.ok(evs().filter((e) => /^Yoga/.test(e.title) && e.start > moved.start).every((e) => E.hhmm(e.start) === '07:00'), 'later days stay at 07:00');
      ok();
    }
    // The link / mode / reminders are stored on the Google event itself, so they survive the loss of Scaffold's records
    // (a series split, a record cleaned up, a new device): only the real Google API path stores them (user, 2026-12-06).
    if (API_MODE) {
      put({ id: 'wk1', title: 'Walk', start: at(0, '12:00'), end: at(0, '12:30'), rrule: 'RRULE:FREQ=DAILY;COUNT=6', cal: 'me@x', link: { k: 'habit', id: 'hz', o: 'wk1' }, mode: 'full', rem: [{ m: 10, push: 'nag' }] });
      await run();
      const wk = Object.values(store['me@x']).find((e) => e.summary === 'Walk' && e.recurrence);
      assert.ok(wk, 'the series is on Google');
      const pr = wk.extendedProperties.private;
      assert.deepStrictEqual(JSON.parse(pr.scaffoldLink), { k: 'habit', id: 'hz', o: 'wk1' }); assert.strictEqual(pr.scaffoldMode, 'full'); assert.deepStrictEqual(JSON.parse(pr.scaffoldRem), [{ m: 10, push: 'nag' }]);
      assert.strictEqual(pr.scaffoldId, 'wk1', 'its own id is still there');
      // every local record is gone (as if cleaned up, or this were a new device): the copies still know their link
      for (const k of Object.keys(state.events)) if (state.events[k].title === 'Walk') delete state.events[k];
      await run();
      let walks = evs().filter((e) => e.title === 'Walk').sort((a, b) => a.start - b.start);
      assert.strictEqual(walks.length, 6);
      assert.ok(walks.every((e) => { const L = E.linkOf(E.linkIndex(state), e); return L && L.link.id === 'hz' && L.o === 'wk1' && L.mode === 'full'; }), 'link + mode come back from Google');
      assert.deepStrictEqual(E.remOf(E.remIndex(state), walks[2], walks[2].id), [{ m: 10, push: 'nag' }], 'reminders too');
      // "This and following" from the 3rd, by a record with no link at all (a drag): the new series gets the old one's stored settings
      clock += 50;
      put(Object.assign({}, walks[2], { start: walks[2].start + 3600e3, end: walks[2].end + 3600e3, scope: 'following', keepRule: true, chg: ['time'] }));
      await run();
      const fresh = Object.values(store['me@x']).filter((e) => e.summary === 'Walk' && e.recurrence && e.id !== wk.id);
      assert.strictEqual(fresh.length, 1, 'a new series');
      assert.deepStrictEqual(JSON.parse(fresh[0].extendedProperties.private.scaffoldLink), { k: 'habit', id: 'hz', o: 'wk1' }, 'the new series carries the link');
      for (const k of Object.keys(state.events)) if (state.events[k].title === 'Walk') delete state.events[k];
      await run();
      walks = evs().filter((e) => e.title === 'Walk');
      assert.ok(walks.length >= 4 && walks.every((e) => { const L = E.linkOf(E.linkIndex(state), e); return L && L.link.id === 'hz'; }), 'every part of the split series is still linked, with no records at all');
      ok();
    }
    // Templates: a day taken out of a series Google doesn't have yet; replaced events brought back by Undo
    if (API_MODE) {
      put({ id: 'tp1', title: 'Stretch', start: at(1, '06:00'), end: at(1, '06:30'), rrule: 'RRULE:FREQ=DAILY;COUNT=4', cal: 'me@x', ex: [at(2, '06:00')] });
      put({ id: 'tp2', title: 'Errand', start: at(1, '20:00'), end: at(1, '20:30'), cal: 'me@x' });
      await run();
      const sr = Object.values(store['me@x']).find((e) => e.summary === 'Stretch');
      assert.deepStrictEqual(sr.recurrence, ['RRULE:FREQ=DAILY;COUNT=4', 'EXDATE:' + compact(at(2, '06:00'))], 'the day is left out on Google'); ok();
      const day = evs().filter((e) => e.title === 'Stretch').sort((a, b) => a.start - b.start)[2], one = evs().find((e) => e.title === 'Errand');
      const del = (e) => { clock += 50; E.merge(state, E.opDel('events', Object.assign({}, e, e.series ? { scope: 'one' } : {}), 'A', tick())); };
      const back = (e) => { clock += 50; put(Object.assign({}, e, { revive: 1, synced: undefined, gupd: undefined }, e.series ? { scope: 'one', keepRule: true } : {})); };
      del(day); del(one); await run();
      assert.ok(!evs().some((e) => e.title === 'Errand') && !evs().some((e) => e.title === 'Stretch' && e.start === day.start), 'replaced');
      back(day); back(one); await run(); await run();
      assert.strictEqual(evs().filter((e) => e.title === 'Errand').length, 1, 'back, once'); assert.ok(evs().some((e) => e.title === 'Stretch' && e.start === day.start), 'the day of the series too');
      assert.strictEqual(Object.values(store['me@x']).filter((e) => e.summary === 'Errand').length, 1, 'and on Google'); ok();
    }
    // The same at the engine level: a link / mode set for "all" doesn't carry the edited event's other settings
    const lk = E.emptyState();
    lk.events.m1 = { id: 'm1', title: 'T', gid: 'S1_a', series: 'S1', scope: 'all', start: 1, end: 2, link: { k: 'habit', id: 'h1', o: 'm1' }, mode: 'full', chg: ['color'], ts: 5, by: 'A' };
    assert.strictEqual(E.linkOf(E.linkIndex(lk), { id: 'x', gid: 'S1_b', series: 'S1' }), null, 'a color-only change sets no series link');
    lk.events.m1.chg = ['link'];
    const L = E.linkOf(E.linkIndex(lk), { id: 'x', gid: 'S1_b', series: 'S1' });
    assert.ok(L && L.link.id === 'h1' && L.mode === undefined, 'a link-only change sets the link, not the mode'); ok();

    console.log(pass + ' bridge v2 checks passed' + (API_MODE ? ' (Google API)' : ''));
  } catch (e) { console.error('FAIL', e); process.exitCode = 1; }
  srv.close();
});
