/* Two-way Google Calendar sync rounds (moved from desktop/calendar.js so the phone can run them too).
   Every device pulls Google itself (-45 to +300 days) into its own copy; only edits travel through Scaffold's sync.
   One device at a time pushes Scaffold-made events to Google. make(call): call(url, body) -> Promise<reply> talks to the
   bridge: the user's Apps Script web app, or url 'google' = Google directly (shared/gbridge.js). */
(function (root) {
'use strict';
const DAY = 86400000;
function make(call) {
function hashId(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
// Tasks no longer have a time of their own (they show through their designated events), so none goes up any more:
// the ones put on Google by older versions are removed there.
function todoSlot() { return null; }

/* Google events -> this device's own copy, keyed like Scaffold events. res = the bridge's pull reply (or, from an old
   caller, its events array); prev = the last copy (kept when the bridge says nothing changed).
   Bridge v2 entries: { id, v: 2, gid, cal, title, desc, start, end, allDay, color, ro (read-only calendar), series, ostart, rrule, gupd }.
   Old bridge: { id, gid, title, start, end, allDay, ro (= repeating), gupd }. "_cals" holds the calendar list and colors, "_meta" the pull info.
   Events that are Scaffold tasks on Google (sid = a task id) are left out: they show as tasks. */
const FROM = 45 * DAY, TO = 300 * DAY;
function midnight(key) { const p = String(key).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).getTime(); }
function parseJ(t) { try { return t ? JSON.parse(t) : null; } catch (e) { return null; } }
function toGev(res, todos, prev) {
  if (Array.isArray(res)) res = { events: res };
  if (res.same && prev && prev._meta) return Object.assign({}, prev, { _meta: Object.assign({}, prev._meta, { at: res.now || Date.now(), v: res.v || prev._meta.v }) });   // v: a script update shows even when nothing changed
  const gev = {}, v2 = res.v >= 2, cals = {};
  (res.cals || []).forEach((c) => { cals[c.id] = c; });
  let n = 0;
  for (const g of res.events || []) {
    if (g.sid && todos[g.sid]) continue;
    n++;
    if (!v2) {
      const key = g.gid + '|' + (g.rec ? g.start : ''), id = g.sid || ('g_' + hashId(key));
      gev[id] = { id, gid: g.gid, title: g.title, start: g.start, end: g.end, allDay: !!g.allDay, ro: !!g.rec, gupd: g.upd };
      continue;
    }
    const id = !g.series && g.sid ? g.sid : 'g_' + hashId(g.gid);
    gev[id] = { id, v: 2, gid: g.gid, cal: g.cal, title: g.title, desc: g.desc || '', allDay: !!g.allDay,
      start: g.allDay ? midnight(g.sd) : g.start, end: g.allDay ? midnight(g.ed) : g.end, color: g.color || '', ro: !!(cals[g.cal] || {}).ro,
      series: g.series || '', ostart: typeof g.ostart === 'string' && g.ostart ? midnight(g.ostart) : (g.ostart || 0),
      rrule: g.series ? (res.rules || {})[g.series] || '' : '', gupd: g.upd };
    // Link / restriction mode / reminders stored on the Google event itself (they survive any loss of Scaffold's own records)
    const jl = parseJ(g.lk), jr = parseJ(g.rm);
    if (jl && jl.k) gev[id].glink = jl;
    if (g.md) gev[id].gmode = g.md;
    if (Array.isArray(jr) && jr.length) gev[id].grem = jr;
  }
  // A calendar Google couldn't be asked for this time keeps what this device last saw of it.
  const failed = res.failed || [];
  if (v2 && failed.length && prev) for (const k of Object.keys(prev)) if (k[0] !== '_' && prev[k] && failed.indexOf(prev[k].cal) >= 0 && !gev[k]) { gev[k] = prev[k]; n++; }
  if (v2) gev._cals = { list: res.cals || [], colors: res.colors || {} };
  // win = the stretch of time this read covered; failed = calendars that couldn't be read (an event of theirs can't be called deleted)
  gev._meta = { v: res.v || 1, sig: res.sig || '', at: res.now || Date.now(), full: res.now || Date.now(), n, win: res.from ? [res.from, res.to] : null, failed };
  return gev;
}
// prev: the last copy; asks the bridge "anything new?" unless the last full read is over 6 h old.
async function pull(url, secret, prev) {
  const now = Date.now(), m = prev && prev._meta, req = { secret, op: 'pull', from: now - FROM, to: now + TO };
  if (m && m.v >= 2 && m.sig && m.at && now - (m.full || 0) < 6 * 3600e3) { req.since = m.at; req.sig = m.sig; req.from = m.full - FROM; req.to = m.full + TO; }
  const res = await call(url, req);
  if (res.same && m) res.full = m.full;
  return res;
}
function evCount(gev) { return (gev._meta && gev._meta.n) || Object.keys(gev).filter((k) => k[0] !== '_').length; }
function keyOf(t) { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

/* One sync round on the computer that owns the Google link. ctx: { url, secret, state, local, Engine, by, apply(patch) }.
   Pulls Google into this device's copy (returned as gev; never sent through sync), pushes Scaffold-made or edited events
   and one-time tasks with a time. local.calMap = { todoId: { gid, sig } } remembers which tasks are on Google. */
async function syncOnce(ctx) {
  const { url, secret, state, local, Engine, by, apply } = ctx, prevGev = ctx.gev || state.gev;
  const now = Date.now(), from = now - 14 * DAY, to = now + 120 * DAY;
  let res = await pull(url, secret, prevGev), google = res.events || [];
  if (!res.same && ctx.onPull) ctx.onPull(toGev(res, state.todos || {}, prevGev));   // show Google's events now, before sending edits
  const events = state.events || {}, todos = state.todos || {}, tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  local.calMap = local.calMap || {};
  const seen = {}, patch = { events: {}, todos: {} };
  let pulled = 0, pushed = 0;

  for (const g of google) {
    seen[g.gid + '|' + (g.rec ? g.start : '')] = 1;
    if (g.sid && todos[g.sid]) { // a task that lives on Google: edits there move the task
      const t = todos[g.sid], slot = todoSlot(Engine, t), m = local.calMap[g.sid];
      seen['todo:' + g.sid] = 1;
      if (m && g.upd > (m.upd || 0) && g.upd > (t.ts || 0) && slot && (slot.start !== g.start || slot.end !== g.end)) {
        const c = JSON.parse(JSON.stringify(t));
        c.date = Engine.dateKey(g.start); c.start = Engine.hhmm(g.start); c.due = Engine.hhmm(g.end);
        Object.assign(patch.todos, Engine.opPut('todos', c, by, now).todos);
        local.calMap[g.sid] = { gid: g.gid, upd: g.upd, sig: JSON.stringify(todoSlot(Engine, c)) };
        pulled++;
      }
    }
  }

  // Scaffold-side changes go up (events made or edited in Scaffold, on any device).
  let changed = false;
  const fails = [];   // one event Google refuses must not hold up the others (or get the ones before it sent again)
  const cfg = state.cfg || {};
  // An event put in a calendar made in Scaffold carries "new:calop:…" until Google has made that calendar.
  const opRec = (k) => (patch.cfg && patch.cfg[k]) || cfg[k];
  function realCal(c) {
    c = c || '';
    if (c.indexOf('new:') !== 0) return c;
    const o = opRec(c.slice(4));
    if (o && o.newId) return o.newId;
    return o && !o.del && !o.err ? null : '';   // null = that calendar isn't on Google yet; a failed request falls back to the main one
  }
  let waiting = 0;
  async function pushEvents() {
  waiting = 0;
  for (const id of Object.keys(events)) {
    if (patch.events[id]) continue;   // already handled this round
    let e = events[id];
    if (e.ro || (e.synced && e.synced >= (e.ts || 0))) continue;   // already on Google
    const cal = realCal(e.cal), oldCal = realCal(e.oldCal);
    if ((cal === null || oldCal === null) && !(e.del && !e.gid)) { waiting++; continue; }   // after its calendar is made (later this round)
    if (cal !== (e.cal || '') || oldCal !== (e.oldCal || '')) e = Object.assign({}, e, { cal: cal || '', oldCal: oldCal || '' });
    try {
    if (e.del) {
      if (e.gid) await call(url, { secret, op: 'delete', gid: e.gid, cal: e.cal || '', scope: e.scope || '', series: e.series || '', ostart: e.allDay && e.ostart ? keyOf(e.ostart) : (e.ostart || '') });
      Object.assign(patch.events, { [id]: Object.assign({}, e, { synced: Math.max(now, e.ts || 0) + 3, ts: Math.max(now, e.ts || 0) + 3, by, pushed: Date.now() }) });
    } else {
      const r = await call(url, { secret, op: 'upsert', sid: id, gid: e.gid || '', cal: e.cal || '', oldCal: e.oldCal || '', title: e.title, desc: e.desc, color: e.color || '',
        start: e.start, end: e.end, allDay: !!e.allDay, sd: e.allDay ? keyOf(e.start) : '', ed: e.allDay ? keyOf(e.end) : '', tz, clr: e.clr ? 1 : 0,
        rrule: e.rrule || '', ex: (e.ex || []).map((t) => (e.allDay ? keyOf(t) : t)), revive: e.revive ? 1 : 0, keepRule: !!e.keepRule, chg: e.chg || null, link: e.link || null, mode: e.mode == null ? null : e.mode, rem: e.rem || null, scope: e.scope || '', series: e.series || '', ostart: e.allDay && e.ostart ? keyOf(e.ostart) : (e.ostart || '') });
      if (r.warn) { patch.cfg = patch.cfg || {}; patch.cfg.labelnote = { id: 'labelnote', text: r.warn, event: e.title, at: now, ts: now, by }; }   // what Google said about a custom color (for whoever looks into it)
      Object.assign(patch.events, { [id]: Object.assign({}, e, { gid: r.gid, gupd: r.upd, synced: Math.max(now, e.ts || 0) + 3, ts: Math.max(now, e.ts || 0) + 3, by, pushed: Date.now() }) });
    }
    pushed++; changed = true;
    } catch (err) {
      // "Delete this and following" that Google refuses because nothing is left from that day on: it already holds.
      const gone = e.del && e.scope === 'following' && /Bad Request/i.test(err.message) && e.series && e.ostart &&
        !(res.same ? Object.values(prevGev || {}) : google).some((g) => g && g.series === e.series && (typeof g.ostart === 'number' && g.ostart ? g.ostart : g.start) >= e.ostart);
      if (gone) { Object.assign(patch.events, { [id]: Object.assign({}, e, { synced: Math.max(now, e.ts || 0) + 3, ts: Math.max(now, e.ts || 0) + 3, by }) }); continue; }
      fails.push(`“${e.title}”: ${err.message}`); console.error('calendar push', id, err.message);
    }
  }
  }
  await pushEvents();
  for (const id of Object.keys(todos)) {
    if (patch.todos[id]) continue; // just moved from Google this round
    const slot = todoSlot(Engine, todos[id]), m = local.calMap[id];
    if (!slot) {
      if (m && m.gid) { try { await call(url, { secret, op: 'delete', gid: m.gid }); delete local.calMap[id]; pushed++; } catch (err) { fails.push(`task “${todos[id].title}”: ${err.message}`); } }
      continue;
    }
    const sig = JSON.stringify(slot);
    if (m && m.sig === sig && seen['todo:' + id]) continue;
    const r = await call(url, { secret, op: 'upsert', sid: id, gid: (m && m.gid) || '', title: slot.title, start: slot.start, end: slot.end, allDay: false });
    local.calMap[id] = { gid: r.gid, upd: r.upd, sig };
    pushed++;
  }
  // Calendar edits queued from any device (cfg records "calop:…"): rename, color, create, delete, subscribe, unsubscribe.
  let created = false;
  for (const k of Object.keys(cfg)) {
    const o = cfg[k];
    if (k.indexOf('calop:') !== 0 || !o || o.del || o.done || o.err) continue;
    patch.cfg = patch.cfg || {};
    try {
      const r = await call(url, { secret, op: 'cal-' + o.op, cal: o.cal || '', name: o.name || '', color: o.color || '', id: o.sub || '', tz });
      patch.cfg[k] = Object.assign({}, o, { done: now, newId: (r && r.id) || '', ts: Math.max(now, o.ts || 0) + 3, by, pushed: Date.now() });   // newer than the request even if that device's clock runs ahead
      if (o.op === 'delete' || o.op === 'unsub') {   // its events are gone from Google: Scaffold's own copies must not be sent back
        for (const id of Object.keys(events)) { const e = events[id]; if (e && !e.del && e.cal === o.cal) patch.events[id] = Object.assign({}, e, { del: true, synced: Math.max(now, e.ts || 0) + 3, ts: Math.max(now, e.ts || 0) + 3, by }); }
      }
      if (o.op === 'create' && r && r.id) created = true;
      changed = true; pushed++;
    } catch (err) {
      patch.cfg[k] = Object.assign({}, o, { err: /unknown op/i.test(err.message) ? 'old-script' : err.message, ts: Math.max(now, o.ts || 0) + 3, by });
      fails.push(`calendar change: ${err.message}`); console.error('calendar op', k, err.message);
    }
  }
  if (waiting && created) await pushEvents();   // events in a calendar Google just made
  if (Object.keys(patch.events).length || Object.keys(patch.todos).length || patch.cfg) apply(patch);
  if (changed) res = await pull(url, secret, null);   // so this device shows Google's new version right away
  const gev = toGev(res, state.todos || {}, prevGev);
  return { gev, v: gev._meta.v, status: `synced ${new Date().toTimeString().slice(0, 5)} · ${evCount(gev)} Google events` + (pulled || pushed ? ` · ${pulled} in, ${pushed} out` : '') +
    (fails.length ? ` · ⚠️ ${fails.length} couldn't go to Google: ${fails.slice(0, 2).join(' · ')}` : '') +
    ((gev._meta.failed || []).length ? ` · ⚠️ couldn't read ${gev._meta.failed.map((id) => ((gev._cals.list.find((c) => c.id === id) || {}).name) || id).slice(0, 2).join(', ')}` : ''), fails };
}

  return { syncOnce, todoSlot, pull, toGev, hashId, evCount };
}


const CalSync = { make };
if (typeof module !== 'undefined' && module.exports) module.exports = CalSync; else root.CalSync = CalSync;
})(typeof window !== 'undefined' ? window : this);
