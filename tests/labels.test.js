// Custom event colors (Google "labels") through shared/gbridge.js, against a small fake of the Calendar REST API.
'use strict';
const assert = require('assert');
const GBridge = require('../shared/gbridge.js');

function fake(opts) {
  opts = opts || {};
  const cals = { 'me@x': { id: 'me@x', summary: 'Me', backgroundColor: '#9fe1e7', accessRole: 'owner', primary: true, labelProperties: { eventLabels: [] } },
                 'ro@x': { id: 'ro@x', summary: 'Shared', backgroundColor: '#cabdbf', accessRole: 'writer', labelProperties: { eventLabels: [] } } };
  const store = { 'me@x': {}, 'ro@x': {} }, log = []; let n = 1;
  const COLORS = { event: { 1: { background: '#a4bdfc' }, 5: { background: '#fbd75b' }, 11: { background: '#dc2127' } } };
  const http = async (method, url, headers, body) => {
    const u = new URL(url), p = u.pathname.replace('/calendar/v3', '').split('/').map(decodeURIComponent), b = body ? JSON.parse(body) : null, q = Object.fromEntries(u.searchParams);
    log.push({ method, path: u.pathname, q, b });
    const ok = (o) => ({ status: 200, text: JSON.stringify(o) }), err = (c, m) => ({ status: c, text: JSON.stringify({ error: { message: m } }) });
    if (p[1] === 'colors') return ok(COLORS);
    if (p[1] === 'users') return ok({ items: Object.values(cals).map((c) => ({ id: c.id, summary: c.summary, backgroundColor: c.backgroundColor, accessRole: c.accessRole, primary: !!c.primary })) });
    if (p[1] === 'calendars' && !p[3]) {
      const c = cals[p[2]];
      if (method === 'GET') return ok({ id: c.id, labelProperties: c.labelProperties });
      if (method === 'PATCH') { if (c.accessRole !== 'owner') return err(403, 'Forbidden'); c.labelProperties = b.labelProperties; return ok(c); }
    }
    const cal = p[2], id = p[4];
    if (b && b.eventLabelId !== undefined && (opts.noLabels || q.eventLabelVersion !== '1')) return err(400, 'Invalid value for: eventLabelId');
    if (q.eventLabelVersion && opts.noLabels) return err(400, 'Unknown name "eventLabelVersion"');
    if (q.fields && /eventLabelId/.test(q.fields) && opts.noLabels) return err(400, 'Invalid field selection eventLabelId');
    if (!id && method === 'GET') {
      if (q.singleEvents === 'false') return ok({ items: [] });
      return ok({ items: Object.values(store[cal]).map((e) => Object.assign({}, e)) });
    }
    if (!id && method === 'POST') { const e = Object.assign({ id: 'g' + n++, updated: new Date().toISOString() }, b); store[cal][e.id] = e; return ok(e); }
    if (method === 'PATCH') { const e = store[cal][id]; Object.keys(b).forEach((k) => { if (b[k] === '' && k === 'eventLabelId') delete e[k]; else if (b[k] === null) delete e[k]; else e[k] = b[k]; }); e.updated = new Date().toISOString(); return ok(e); }
    if (method === 'GET') return ok(store[cal][id]);
    return err(404, 'Not Found');
  };
  return { http, cals, store, log };
}
const T0 = Date.parse('2026-12-10T09:00:00Z');
const base = (o) => Object.assign({ op: 'upsert', sid: 's' + Math.random(), gid: '', cal: 'me@x', title: 'Ev', desc: '', allDay: false, start: T0, end: T0 + 3600000, tz: 'UTC', color: '' }, o);

(async () => {
  // 1. a custom color becomes a label on the calendar; the event points at it
  let f = fake(), g = GBridge.create({ http: f.http, token: async () => 'tok' });
  const a = await g.handle(base({ color: '#FF00AA', title: 'A' }));
  assert.strictEqual(f.cals['me@x'].labelProperties.eventLabels.length, 1, 'one label made');
  const lab = f.cals['me@x'].labelProperties.eventLabels[0];
  assert.strictEqual(lab.backgroundColor, '#ff00aa'); assert.ok(/^[0-9a-f-]{36}$/.test(lab.id), 'uuid id');
  assert.strictEqual(f.store['me@x'][a.gid].eventLabelId, lab.id);
  assert.ok(!f.store['me@x'][a.gid].colorId, 'no colorId on a labeled event');
  assert.ok(f.log.some((r) => r.method === 'POST' && /events/.test(r.path) && r.q.eventLabelVersion === '1'), 'write used eventLabelVersion=1');
  // 2. the same color on another event reuses the label
  await g.handle(base({ color: '#ff00aa', title: 'B' }));
  assert.strictEqual(f.cals['me@x'].labelProperties.eventLabels.length, 1, 'label reused');
  // 3. reading gives the color back as hex
  const pulled = await g.handle({ op: 'pull', from: T0 - 86400000, to: T0 + 86400000 });
  assert.deepStrictEqual(pulled.events.map((e) => e.color).sort(), ['#ff00aa', '#ff00aa']);
  assert.ok(pulled.events.every((e) => e.lab === undefined), 'label id not passed on');
  // 4. a custom color switched to a standard one: the label comes off (its own request), the colorId goes on
  await g.handle(base({ gid: a.gid, color: '5', clr: 1, title: 'A' }));
  const ea = f.store['me@x'][a.gid]; assert.strictEqual(ea.colorId, '5'); assert.ok(!ea.eventLabelId, 'label removed');
  // a standard color without clr never touches labels
  f.log.length = 0; await g.handle(base({ gid: a.gid, color: '5', title: 'A2' }));
  assert.ok(!f.log.some((r) => r.q.eventLabelVersion), 'no label traffic for standard colors');
  // 5. a calendar we don't own: no label can be made, the nearest standard color is used and nothing throws
  const r5 = await g.handle(base({ cal: 'ro@x', color: '#d01010', title: 'C' }));
  assert.strictEqual(f.store['ro@x'][r5.gid].colorId, '11', 'nearest standard (tomato)'); assert.ok(/nearest standard/.test(r5.warn), 'the fallback is reported');
  // 6. Google without labels at all: writes and reads go on, with the nearest standard color
  f = fake({ noLabels: true }); g = GBridge.create({ http: f.http, token: async () => 'tok' });
  const r6 = await g.handle(base({ color: '#fbd000', title: 'D' }));
  assert.strictEqual(f.store['me@x'][r6.gid].colorId, '5', 'fell back to banana'); assert.ok(r6.warn, 'the fallback is reported');
  const p6 = await g.handle({ op: 'pull', from: T0 - 86400000, to: T0 + 86400000 });
  assert.strictEqual(p6.events.length, 1); assert.strictEqual(p6.events[0].color, '5');
  console.log('custom event color checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
