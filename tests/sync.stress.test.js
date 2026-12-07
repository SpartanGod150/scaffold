// Stress test of event syncing: the real sync code (shared/calsync.js + shared/gbridge.js + the engine) against a fake Google
// (tests/fakegoogle.js), with two devices that share Scaffold's records (like Firebase does), a Google clock that can disagree
// with the computer's, slow and failing answers, and edits made "inside Google Calendar".
// Run: node tests/sync.stress.test.js            (exit code 1 when any check fails)
'use strict';
const E = require('../shared/engine.js'), CalSync = require('../shared/calsync.js'), GBridge = require('../shared/gbridge.js'), Fake = require('./fakegoogle.js');
const sleep = (n) => new Promise((r) => setTimeout(r, n));
const MIN = 60000, H = 3600000, DAY = 86400000;

let G, A, B, devs;
class Dev {
  constructor(name) {
    this.name = name; this.state = E.emptyState(); this.local = {};
    const gb = GBridge.create({ http: (m, u, h, b) => G.http(m, u, h, b), token: async () => 'tok', backoff: [1, 1, 1] });
    this.run = CalSync.make((url, body) => gb.handle(body));
  }
  put(rec, offline) { const p = E.opPut('events', rec, this.name, Date.now()); E.stampChg(this.state, p.events[rec.id]); if (offline) { E.merge(this.state, JSON.parse(JSON.stringify(p))); this.held = (this.held || []).concat([p]); } else this.share(p); return p.events[rec.id]; }   // stampChg: what the app does when an edit is saved; offline: kept on this device only until deliver()
  deliver() { (this.held || []).forEach((p) => this.share(p)); this.held = []; }   // stampChg: what the app does when an edit is saved
  del(rec, extra) { const p = E.opDel('events', Object.assign({}, rec, extra || {}), this.name, Date.now()); this.share(p); }
  share(p) { devs.forEach((d) => E.merge(d.state, JSON.parse(JSON.stringify(p)))); }   // Scaffold's own sync: everyone gets every record
  async sync() {
    const r = await this.run.syncOnce({ url: 'google', secret: '', state: this.state, gev: this.state.gev, local: this.local, Engine: E, by: this.name, apply: (p) => this.share(p) });
    this.state.gev = r.gev; return r;
  }
  async pull() {   // a device that only reads Google (it isn't the one sending)
    const res = await this.run.pull('google', '', this.state.gev); this.state.gev = this.run.toGev(res, this.state.todos || {}, this.state.gev); return res;
  }
  evs() { return Object.values(E.eventsFor(this.state)).filter((e) => !e.del); }
  byTitle(t) { return this.evs().filter((e) => e.title === t); }
}
function fresh() { G = Fake.create(); A = new Dev('mac'); B = new Dev('phone'); devs = [A, B]; }

const results = [];
let cur = null;
function check(name, ok, detail) { cur.checks.push({ name, ok: !!ok, detail: ok ? '' : detail || '' }); }
async function scenario(title, fn) {
  cur = { title, checks: [] };
  try { fresh(); await fn(); } catch (e) { cur.checks.push({ name: 'the scenario ran to the end', ok: false, detail: String(e && e.stack || e).split('\n').slice(0, 3).join(' | ') }); }
  results.push(cur);
}

const T0 = (() => { const d = new Date(Date.now() + 2 * DAY); d.setHours(10, 0, 0, 0); return d.getTime(); })();
const rec = (o) => Object.assign({ id: 'e' + Math.random().toString(36).slice(2, 8), title: 'Meeting', cal: 'me@x', start: T0, end: T0 + H, desc: '', color: '', allDay: false }, o);
const gOf = (cal, id) => G.all(cal).find((e) => e.id === id);
const gTitles = (cal) => G.all(cal).map((e) => e.summary).sort();

(async () => {
  // ------------------------------------------------------------------ edits made inside Google Calendar
  for (const [label, skew] of [['clocks agree', 0], ['Google clock 10 min behind the computer', -10 * MIN], ['Google clock 10 min ahead of the computer', 10 * MIN], ['computer 15 min off', -15 * MIN]]) {
    for (const withLink of [false, true]) {
      await scenario(`Edit in Google Calendar of an event made in Scaffold${withLink ? ' (linked to a habit)' : ''}, ${label}`, async () => {
        G.skew = skew;
        const e = A.put(rec(Object.assign({ title: 'Plan' }, withLink ? { link: { k: 'habit', id: 'h1', o: 'x' } } : {})));
        await A.sync();
        const gid = A.state.events[e.id].gid; check('it reached Google', !!gid && !!gOf('me@x', gid), 'no gid');
        await sleep(40);
        G.edit('me@x', gid, { summary: 'Plan (changed in Google)', start: { dateTime: new Date(T0 + 2 * H).toISOString() }, end: { dateTime: new Date(T0 + 3 * H).toISOString() } });
        const r = await A.sync(); await B.pull();
        for (const d of [A, B]) {
          const v = d.evs().filter((x) => x.gid === gid || x.id === e.id);
          check(`${d.name}: shows Google's title`, v.length === 1 && v[0].title === 'Plan (changed in Google)', 'shows ' + JSON.stringify(v.map((x) => x.title)));
          check(`${d.name}: shows Google's time`, v.length === 1 && v[0].start === T0 + 2 * H, 'start moved by ' + (v[0] ? (v[0].start - T0) / H : '?') + ' h');
        }
      });
    }
  }
  for (const skew of [0, -10 * MIN, 10 * MIN]) {
    await scenario(`The cheap "anything new?" check finds an edit made in Google (Google clock ${skew / MIN} min)`, async () => {
      G.skew = skew;
      G.add('me@x', { summary: 'Dentist', start: { dateTime: new Date(T0).toISOString() }, end: { dateTime: new Date(T0 + H).toISOString() } });
      await A.sync(); await sleep(30);
      const g = G.all('me@x')[0];
      G.edit('me@x', g.id, { summary: 'Dentist (moved)' });
      await A.sync();
      check('the next round already shows the edit', A.byTitle('Dentist (moved)').length === 1, 'still shows ' + JSON.stringify(A.evs().map((x) => x.title)));
    });
  }
  await scenario('Event deleted inside Google Calendar (made in Scaffold)', async () => {
    const e = A.put(rec({ title: 'Gone soon' })), l = A.put(rec({ title: 'Gone soon, linked', link: { k: 'habit', id: 'h1', o: 'y' } }));
    await A.sync(); await sleep(40);
    for (const x of [e, l]) G.remove('me@x', A.state.events[x.id].gid);
    await A.sync(); await B.pull();
    check('right away it may still show (Google could still be answering)', true);
    for (const k of Object.keys(A.state.events)) { A.state.events[k].pushed -= 5 * MIN; B.state.events[k].pushed -= 5 * MIN; }   // some minutes later
    await A.sync(); await B.pull();
    check('A no longer shows the plain one', A.byTitle('Gone soon').length === 0, 'still there');
    check('A no longer shows the linked one', A.byTitle('Gone soon, linked').length === 0, 'still there');
    check('B no longer shows either', B.byTitle('Gone soon').length + B.byTitle('Gone soon, linked').length === 0, 'still there');
    const before = G.writes(); await A.sync(); check('and nothing is sent to Google again', G.writes() === before, (G.writes() - before) + ' writes');
  });
  await scenario('Edit in Google Calendar of an event that came from Google and was edited in Scaffold once', async () => {
    const g = G.add('me@x', { summary: 'Lunch', start: { dateTime: new Date(T0).toISOString() }, end: { dateTime: new Date(T0 + H).toISOString() } });
    await A.sync(); const shown = A.byTitle('Lunch')[0];
    await sleep(20); A.put(Object.assign({}, shown, { title: 'Lunch with Sam' })); await A.sync(); await sleep(40);
    check('Google got the new title', gOf('me@x', g.id).summary === 'Lunch with Sam', gOf('me@x', g.id).summary);
    G.edit('me@x', g.id, { summary: 'Lunch with Sam and Kim' }); await A.sync(); await B.pull();
    check('A shows the later Google edit', A.byTitle('Lunch with Sam and Kim').length === 1, JSON.stringify(A.evs().map((x) => x.title)));
    check('B shows it', B.byTitle('Lunch with Sam and Kim').length === 1, JSON.stringify(B.evs().map((x) => x.title)));
  });
  await scenario('Edit in Google Calendar of one day of a repeating event made in Scaffold', async () => {
    const s = A.put(rec({ title: 'Run', rrule: 'RRULE:FREQ=DAILY;COUNT=5', start: T0, end: T0 + H / 2 }));
    await A.sync(); await sleep(40);
    const days = A.evs().filter((x) => x.title === 'Run').sort((a, b) => a.start - b.start);
    check('five days on Google', days.length === 5, days.length + ' days');
    G.edit('me@x', days[2].gid, { summary: 'Run (race day)' }); G.remove('me@x', days[3].gid);
    await A.sync(); await B.pull();
    for (const d of [A, B]) {
      const t = d.evs().filter((x) => /^Run/.test(x.title)).sort((a, b) => a.start - b.start).map((x) => x.title);
      check(`${d.name}: sees the renamed day and the deleted day`, JSON.stringify(t) === JSON.stringify(['Run', 'Run', 'Run (race day)', 'Run']), JSON.stringify(t));
    }
  });
  await scenario('Event moved to another calendar inside Google Calendar', async () => {
    const e = A.put(rec({ title: 'Move me' })); await A.sync(); await sleep(40);
    const gid = A.state.events[e.id].gid; const Fk = G.store;
    const ev = Fk['me@x'][gid]; delete Fk['me@x'][gid]; Fk['work@x'][gid] = ev; ev.updated = new Date(G.now()).toISOString();
    await A.sync(); await B.pull();
    for (const d of [A, B]) { const v = d.byTitle('Move me'); check(`${d.name}: one copy, in Work`, v.length === 1 && v[0].cal === 'work@x', JSON.stringify(v.map((x) => x.cal))); }
  });

  // ------------------------------------------------------------------ two edits meeting
  await scenario('Scaffold edits the title while Google changed the time (edit made before Scaffold had pulled)', async () => {
    const e = A.put(rec({ title: 'Call' })); await A.sync(); await sleep(40);
    const gid = A.state.events[e.id].gid;
    G.edit('me@x', gid, { start: { dateTime: new Date(T0 + 3 * H).toISOString() }, end: { dateTime: new Date(T0 + 4 * H).toISOString() } });
    A.put(Object.assign({}, A.state.events[e.id], { title: 'Call (renamed)' }));   // the old time is still in this copy
    await A.sync();
    const g = gOf('me@x', gid);
    check('title changed on Google', g.summary === 'Call (renamed)', g.summary);
    check("Google's time change is kept", Date.parse(g.start.dateTime) === T0 + 3 * H, 'time went back to ' + (Date.parse(g.start.dateTime) - T0) / H + ' h after the original');
  });
  await scenario('Two devices edit different things of one event before hearing of each other', async () => {
    const e = A.put(rec({ title: 'Trip' })); await A.sync(); await sleep(40);
    const base = A.state.events[e.id], gid = base.gid;
    A.put(Object.assign({}, base, { title: 'Trip to Rome' }), true); await sleep(5);
    B.put(Object.assign({}, base, { color: '11' }), true);
    A.deliver(); B.deliver();   // now they hear of each other
    for (const d of [A, B]) { const r = d.state.events[e.id]; check(`${d.name} holds both edits`, r.title === 'Trip to Rome' && r.color === '11', JSON.stringify([r.title, r.color])); }
    check('both devices hold the same record', JSON.stringify(A.state.events[e.id]) === JSON.stringify(B.state.events[e.id]), JSON.stringify([A.state.events[e.id], B.state.events[e.id]]));
    await A.sync(); const g = gOf('me@x', gid);
    check('Google gets the title', g.summary === 'Trip to Rome', 'title is "' + g.summary + '"');
    check('Google gets the color', g.colorId === '11', 'color is ' + g.colorId);
  });
  await scenario('An edit made offline, after another device already sent a newer edit', async () => {
    const e = A.put(rec({ title: 'Picnic' })); await A.sync(); await sleep(40);
    const base = A.state.events[e.id], gid = base.gid;
    B.put(Object.assign({}, base, { color: '5' }), true); await sleep(5);   // the phone is offline
    A.put(Object.assign({}, base, { title: 'Picnic in the park' })); await A.sync();   // the computer's later edit is already on Google
    B.deliver();   // the phone comes back
    for (const d of [A, B]) { const r = d.state.events[e.id]; check(`${d.name} holds both edits`, r.title === 'Picnic in the park' && r.color === '5', JSON.stringify([r.title, r.color])); }
    await A.sync(); const g = gOf('me@x', gid);
    check('Google ends with both', g.summary === 'Picnic in the park' && g.colorId === '5', JSON.stringify([g.summary, g.colorId]));
    const w = G.writes(); await A.sync(); await A.sync();
    check('and then nothing is sent again (no ping-pong between the devices)', G.writes() === w, (G.writes() - w) + ' more writes');
  });
  await scenario('The same field edited on two devices: the later edit wins everywhere', async () => {
    const e = A.put(rec({ title: 'Gym' })); await A.sync(); await sleep(40);
    const base = A.state.events[e.id];
    A.put(Object.assign({}, base, { title: 'Gym (A)' }), true); await sleep(5);
    B.put(Object.assign({}, base, { title: 'Gym (B)' }), true);
    A.deliver(); B.deliver(); await A.sync();
    check('the later one (B) wins on both', A.state.events[e.id].title === 'Gym (B)' && B.state.events[e.id].title === 'Gym (B)', JSON.stringify([A.state.events[e.id].title, B.state.events[e.id].title]));
    check('on Google too', G.all('me@x').map((x) => x.summary).join() === 'Gym (B)', G.all('me@x').map((x) => x.summary).join());
  });
  await scenario('An edit made while the last one is still being sent', async () => {
    G.latency = 12;
    const e = A.put(rec({ title: 'First' }));
    const round = A.sync();
    await sleep(25);   // the request for "First" is in flight
    A.put(Object.assign({}, A.state.events[e.id], { title: 'Second' }));
    await round; G.latency = 0;
    check('A still holds the second edit', A.state.events[e.id].title === 'Second', 'holds "' + A.state.events[e.id].title + '"');
    await A.sync();
    check('Google ends with the second edit', G.all('me@x').map((x) => x.summary).join() === 'Second', gTitles('me@x').join());
  });
  await scenario('Delete in Scaffold while Google already deleted it', async () => {
    const e = A.put(rec({ title: 'Twice gone' })); await A.sync(); await sleep(40);
    G.remove('me@x', A.state.events[e.id].gid);
    A.del(A.state.events[e.id]); const r = await A.sync();
    check('no error', !r.fails.length, JSON.stringify(r.fails));
    const w = G.writes(); await A.sync(); check('and nothing tried again', G.writes() === w, '');
  });

  // ------------------------------------------------------------------ failures
  await scenario('Google keeps the event but the answer is lost; the next round must not make a second one', async () => {
    const e = A.put(rec({ title: 'Once only' })); let first = true;
    G.fail = (x) => { if (x.method === 'POST' && first) { first = false; return { lose: true }; } };
    const r1 = await A.sync(); const r2 = await A.sync(); await A.sync();
    check('only one copy on Google', G.all('me@x').filter((x) => x.summary === 'Once only').length === 1, G.all('me@x').length + ' copies');
    check('the failure was reported once, then fixed', r1.fails.length === 1 && !r2.fails.length, JSON.stringify([r1.fails, r2.fails]));
  });
  await scenario('One calendar refuses to be read', async () => {
    G.add('me@x', { summary: 'Mine', start: { dateTime: new Date(T0).toISOString() }, end: { dateTime: new Date(T0 + H).toISOString() } });
    G.add('work@x', { summary: 'Theirs', start: { dateTime: new Date(T0).toISOString() }, end: { dateTime: new Date(T0 + H).toISOString() } });
    G.fail = (x) => (x.method === 'GET' && /calendars\/work@x\/events/.test(decodeURIComponent(x.path)) ? { status: 403, text: 'Forbidden' } : null);
    let err = ''; try { await A.sync(); } catch (e) { err = String(e.message); }
    check('the sync round does not fail', !err, err);
    check("the other calendars' events still show", A.byTitle('Mine').length === 1, 'shows ' + JSON.stringify(A.evs().map((x) => x.title)));
    const e = A.put(rec({ title: 'New while broken' })); try { await A.sync(); } catch (x) {}
    check('and new events still reach Google', G.all('me@x').some((x) => x.summary === 'New while broken'), 'not sent');
  });
  await scenario('Google answers "too many requests" for a while', async () => {
    for (let i = 0; i < 6; i++) A.put(rec({ title: 'Bulk ' + i, start: T0 + i * H, end: T0 + i * H + H / 2 }));
    let n = 0; G.fail = (x) => (x.method !== 'GET' && n++ < 3 ? { status: 429, text: 'Rate Limit Exceeded' } : null);
    let r = await A.sync(); const first = G.all('me@x').length;
    for (let i = 0; i < 4 && G.all('me@x').length < 6; i++) { await sleep(5); r = await A.sync(); }
    check('every event gets there, none twice', G.all('me@x').length === 6, G.all('me@x').length + ' on Google');
    check('a short hiccup from Google is retried within the same round', first === 6, first + ' of 6 after the first round');
  });

  // ------------------------------------------------------------------ volume
  await scenario('Many events (800 from Scaffold + 1500 already in Google)', async () => {
    G.pageSize = 250;
    for (let i = 0; i < 1500; i++) G.add(['me@x', 'work@x', 'hol@x'][i % 3], { summary: 'G' + i, start: { dateTime: new Date(T0 + (i % 200) * H).toISOString() }, end: { dateTime: new Date(T0 + (i % 200) * H + H / 2).toISOString() } });
    for (let i = 0; i < 800; i++) A.state.events['b' + i] = { id: 'b' + i, title: 'S' + i, cal: 'me@x', start: T0 + (i % 150) * H, end: T0 + (i % 150) * H + H / 2, ts: Date.now() + i, by: 'mac' };
    let t = Date.now(); const c0 = G.calls; const r1 = await A.sync(); const first = Date.now() - t, calls1 = G.calls - c0;
    check('everything pushed', Object.values(A.state.events).every((e) => e.synced), Object.values(A.state.events).filter((e) => !e.synced).length + ' not sent');
    check('all there afterwards', A.evs().length === 2300, A.evs().length + ' events shown');
    t = Date.now(); const c1 = G.calls; await A.sync(); const idle = Date.now() - t, calls2 = G.calls - c1;
    t = Date.now(); for (let i = 0; i < 20; i++) E.eventsFor(A.state); const draw = (Date.now() - t) / 20;
    check('drawing the calendar stays fast', draw < 60, draw.toFixed(1) + ' ms per redraw');
    cur.note = `first round ${first} ms and ${calls1} requests (${(calls1 / 800).toFixed(1)} per new event), idle round ${idle} ms and ${calls2} requests, redraw ${draw.toFixed(1)} ms`;
  });
  await scenario('Nothing changed: no writes, no churn', async () => {
    A.put(rec({ title: 'Still' })); await A.sync(); await A.sync();
    const w = G.writes(); await A.sync(); await A.sync(); await B.pull();
    check('no write requests in idle rounds', G.writes() === w, (G.writes() - w) + ' writes');
    check('exactly one event on each device', A.evs().length === 1 && B.evs().length === 1, A.evs().length + '/' + B.evs().length);
  });

  // ------------------------------------------------------------------ report
  let bad = 0, total = 0;
  for (const s of results) {
    const f = s.checks.filter((c) => !c.ok); total += s.checks.length; bad += f.length;
    console.log((f.length ? '❌ ' : '✅ ') + s.title + (s.note ? '\n     ' + s.note : ''));
    f.forEach((c) => console.log('     ✗ ' + c.name + (c.detail ? ' — ' + c.detail : '')));
  }
  console.log(`\n${total - bad}/${total} checks passed in ${results.length} scenarios`);
  process.exitCode = bad ? 1 : 0;
})();
