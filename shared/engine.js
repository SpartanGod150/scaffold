/* Scaffold engine: the rules every device follows.
   Used by the UI, the desktop app and the Claude command. android/src/.../Engine.java mirrors it: keep both in sync.

   State is a set of last-writer-wins records, so any two copies merge the same way on every device:
   tasks    habits (kept under the old name so existing data still works)
   todos    tasks: done once, optional deadline, optional project (old repeating ones are turned into habits)
   (both have an optional project. A record whose type was changed, single <-> habit, is deleted with to: { k, id } = the record it became)
   projects user projects, optionally linked to a vault project
   events   calendar events (two-way with Google Calendar through the desktop bridge)
   notes    reminder notes that pop up every N minutes until dismissed
   acks     note dismissals { noteId: { at } }
   vault    catalog of active Obsidian projects, published by the desktops
   comps    completions { id@period }, snoozes { id@day }, log { id: event }, pause { on }
   offs     habit days switched on or off by hand { id@day (or id@period): { v: 'off' | 'on' | '' } }; an off day doesn't count
   sess     sessions of designated periods (events linked to a task, habit or project)
   modes    restriction modes; devs: each device's name, platform and installed apps (for editing its lists from anywhere) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var MIN = 60000, DAY = 1440 * MIN;
  var NAG_STOP = '23:30';
  var MAX_SNOOZES = 2;
  var SNOOZE_MIN = 10;
  // Built-in instant sync (Firebase), used unless the shared settings name another one (cfg.fb). Every user's messages are
  // encrypted with their own sync code, under a topic made from it, so users never see each other's data.
  var FB_DEFAULT = 'https://scaffold-sync-default-rtdb.firebaseio.com';
  function fbUrl(state) { var f = state && state.cfg && state.cfg.fb; return f && !f.del && f.url ? f.url : FB_DEFAULT; }
  // The dev's own devices (cfg.dev, set only in the dev's sync data) get every small update and the dev-only tools.
  // Everyone else (testers) only gets the versions promoted in the repo's stable.txt, and never sees the dev tools.
  function devMode(state) { var d = state && state.cfg && state.cfg.dev; return !!(d && !d.del && d.on); }
  // Strict features (0.7, user's picks): one switch for every device. Off: no deadline locks and no restriction modes (the
  // settings stay, they just do nothing). Starts on for the dev's devices, off for everyone else until they turn it on.
  function strictOn(state) { var r = state && state.cfg && state.cfg.strict; return r && !r.del ? !!r.on : devMode(state); }
  // "Sign in with Google": cfg.google = { rt (refresh key), email, by (the device that signed in) }, shared by all devices.
  function google(state) { var g = state && state.cfg && state.cfg.google; return g && !g.del && g.rt ? g : null; }
  /* The one device that sends Scaffold's calendar edits to Google (every device reads Google itself). A computer that
     checked in within 3 days if there is one (they run all the time; the lowest id, so all devices agree), else the
     device that signed in, else any recently seen device. */
  function gPusher(state, now) {
    var g = google(state); if (!g) return '';
    var d = (state && state.devs) || {}, seen = {}, plat = {}, IDLE = 3 * 864e5;
    Object.keys(d).forEach(function (k) {
      var r = d[k]; if (!r || r.del) return;
      var base = k.split('#')[0]; seen[base] = Math.max(seen[base] || 0, r.ts || 0);
      if (r.platform) plat[base] = r.platform;
    });
    var live = Object.keys(seen).filter(function (id) { return now - seen[id] < IDLE; }).sort();
    var pcs = live.filter(function (id) { return plat[id] === 'mac' || plat[id] === 'win'; });
    if (pcs.length) return pcs[0];
    if (g.by && (live.indexOf(g.by) >= 0 || !live.length)) return g.by;
    return live[0] || g.by || '';
  }
  var MAPS = ['tasks', 'todos', 'projects', 'events', 'notes', 'acks', 'vault', 'comps', 'snoozes', 'log', 'cfg', 'marks', 'sess', 'modes', 'devs', 'offs', 'steps'];   // cfg.relay = Google backup mailbox {url, secret}; marks = "Show in monthly" per event (key: event id, or 'gid:'+gid for repeating Google events)

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateKey(t) { var d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function at(t, hhmm) {
    var d = new Date(t), p = String(hhmm || '00:00').split(':');
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), +p[0] || 0, +p[1] || 0, 0, 0).getTime();
  }
  function fromKey(key) { var p = String(key).split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12).getTime(); }
  function addDays(t, n) { var d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12).getTime(); }
  function daysBetween(a, b) { return Math.round((fromKey(dateKey(b)) - fromKey(dateKey(a))) / DAY); }
  function midnightAfter(t) { var d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0).getTime(); }
  function compKey(taskId, day) { return taskId + '@' + day; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function hhmm(t) { var d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }

  function emptyState() {
    var s = { v: 2, pause: { on: false, ts: 0, by: '' } };
    MAPS.forEach(function (m) { s[m] = {}; });
    return s;
  }

  function newer(a, b) {
    if (!a) return false;
    if (!b) return true;
    var ta = a.ts || 0, tb = b.ts || 0;
    if (ta !== tb) return ta > tb;
    return (a.by || '') > (b.by || '');
  }

  function merge(into, inc) {
    var changed = false;
    if (!inc) return false;
    _evEnd.s = null;   // the event ends below were read from the old state
    MAPS.forEach(function (m) {
      if (!inc[m]) return;
      into[m] = into[m] || {};
      Object.keys(inc[m]).forEach(function (k) {
        if (m === 'events' && inc[m][k] && into[m][k]) {   // two devices that changed different fields of one event keep both
          var r = combineEv(inc[m][k], into[m][k]);
          if (r) { if (r !== into[m][k]) { into[m][k] = r; changed = true; } return; }
        }
        if (newer(inc[m][k], into[m][k])) { into[m][k] = inc[m][k]; changed = true; }
      });
    });
    if (inc.steps || inc.comps) settleSteps(into, inc);
    if (inc.pause && newer(inc.pause, into.pause)) { into.pause = inc.pause; changed = true; }
    return changed;
  }

  // ---------- complex tasks: a list of small tasks ----------
  // task.steps: [{ i: id, t: title, d: description (optional) }], instead of its description. Their ticks are their own records,
  // state.steps: '<the task's tick key>#<i>' = { on }, so two devices can tick different ones and each period starts unticked.
  // The task is done once all are ticked (its own tick, in comps, is written then) and open again once one is unticked.
  function stepsOf(task) { return task && task.steps && task.steps.length ? task.steps : null; }
  function stepRec(state, key, i) { var r = (state.steps || {})[key + '#' + i]; return r && !r.none ? r : null; }
  // A small task is one line. A description from when they had one stays in it.
  function stepText(x) { return x.t + (x.d ? ': ' + String(x.d).replace(/\s*\n\s*/g, ' ') : ''); }
  // One period of the list: [{ i, t, on }]. No record: ticked if the task itself is done (it was finished before it had the list).
  function stepList(state, id, t, done) {
    var s = stepsOf((state.todos || {})[id] || (state.tasks || {})[id]); if (!s) return null;
    var key = itemKey(state, id, t), all = done || doneAt(state, id, t);
    return s.map(function (x) { var r = done ? null : stepRec(state, key, x.i); return { i: x.i, t: stepText(x), on: r ? !!r.on : all }; });
  }
  // Two devices can each tick one of the last small tasks without knowing of the other: every device then draws the same
  // conclusion from the same records (nothing to send).
  function settleSteps(state, inc) {
    var keys = {}, comps = state.comps = state.comps || {};
    Object.keys(inc.steps || {}).forEach(function (k) { keys[k.slice(0, k.lastIndexOf('#'))] = 1; });
    Object.keys(inc.comps || {}).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).forEach(function (key) {
      var id = key.slice(0, key.lastIndexOf('@')), s = stepsOf((state.todos || {})[id] || (state.tasks || {})[id]); if (!s) return;
      var c = comps[key], done = !!(c && !c.undone), all = true, off = false, last = null;
      s.forEach(function (x) { var r = stepRec(state, key, x.i); if (!r) { all = false; return; } if (!r.on) { all = false; off = true; } if (newer(r, last)) last = r; });
      if (all && !done && newer(last, c)) comps[key] = { kind: 'full', ts: last.ts, by: last.by };
      else if (off && done) comps[key] = { undone: true, ts: (c.ts || 0) + 1, by: c.by };
    });
  }
  // The whole list on or off, along with the task's own tick (patch).
  function withSteps(state, id, key, on, by, now, patch) {
    var s = state && stepsOf((state.todos || {})[id] || (state.tasks || {})[id]);
    if (s) { patch.steps = {}; s.forEach(function (x) { patch.steps[key + '#' + x.i] = { on: !!on, ts: now, by: by }; }); }
    return patch;
  }
  // Ticks or unticks one small task, in the period of t (default: now).
  function opStep(state, id, i, on, by, now, t) {
    t = t || now;
    var key = itemKey(state, id, t), was = doneAt(state, id, t), p = { steps: {} }, all = true;
    stepList(state, id, t).forEach(function (x) {
      var v = x.i === i ? !!on : x.on; if (!v) all = false;
      if (x.i === i || (was && !stepRec(state, key, x.i))) p.steps[key + '#' + x.i] = { on: v, ts: now, by: by };
    });
    if (all !== was) p.comps = opSetDone(id, key.slice(key.lastIndexOf('@') + 1), all, by, now, state).comps;
    return p;
  }
  // After the list was edited (old = the task before): a small task added to a finished task opens it again; taking out the last open one finishes it.
  function opStepsEdited(state, id, old, by, now) {
    var had = {}, os = stepsOf(old), ls = stepList(state, id, now); if (!ls || !os) return null;
    os.forEach(function (x) { had[x.i] = 1; });
    var key = itemKey(state, id, now), was = doneAt(state, id, now), fresh = ls.filter(function (x) { return !had[x.i]; });
    if (was && fresh.length) {
      var p = one('comps', key, { undone: true, ts: now, by: by }); p.steps = {};
      ls.forEach(function (x) { p.steps[key + '#' + x.i] = { on: !!had[x.i], ts: now, by: by }; });
      return p;
    }
    return !was && ls.every(function (x) { return x.on; }) ? opComplete(id, 'full', by, now, state) : null;
  }
  // Groups of small tasks (0.9.17): task.grps = { v: 'col' | 'row', t: [titles], g: { <small task id>: 0-2 } }. Beside the plain list, so older
  // versions keep it. A small task they added goes with the one before it. l: anything with ids, in the list's order.
  function stepGroups(r, l) {
    var g = r && r.grps, by = {}, cur = 0; l = l || []; if (!g) return [{ t: '', l: l }];
    l.forEach(function (x) { var n = (g.g || {})[x.i]; if (n != null) cur = Math.max(0, Math.min(2, +n || 0)); (by[cur] = by[cur] || []).push(x); });
    return [0, 1, 2].map(function (n) { return { t: String((g.t || [])[n] || ''), l: by[n] || [] }; }).filter(function (x) { return x.t || x.l.length; });
  }
  // The groups as lines: a title, or an empty line, between them.
  function groupLines(r, l, line, title) {
    var o = []; stepGroups(r, l).forEach(function (g, n) { if (g.t) o.push(title ? title(g.t) : g.t); else if (n) o.push(''); g.l.forEach(function (x) { o.push(line(x)); }); }); return o.join('\n');
  }
  // What a notification says about a task: its list, or its description.
  function taskText(state, id, t) {
    var r = (state.todos || {})[id] || (state.tasks || {})[id], ls = stepList(state, id, t);
    return ls ? groupLines(r, ls, function (x) { return (x.on ? '☑ ' : '☐ ') + x.t; }) : r && r.desc ? plainNote(r.desc).trim() : '';
  }

  // ---------- habits ----------
  // Habits repeat forever and keep a record of each period. repeat: 'weekdays' (the default: on the picked weekdays,
  // none = every day; each day is a period), 'week' (dueDay 0=Mon..6=Sun), 'month' (dueDay 1..31), 'every' (every N days from date).
  function weekdayOk(task, t) {
    var wd = new Date(t).getDay();
    return !task.days || !task.days.length || task.days.indexOf(wd) >= 0;
  }
  // The box of a weekly / monthly habit ends on its deadline day and the next one starts at 00:00 the day after (user, 2026-12-22:
  // deadline Sunday = Mon → Sun; deadline the 15th = 16th → 15th). No deadline: Sun → Sat, or the calendar month.
  // Keys: 'W' + first day, 'M' + the deadline's month.
  function habitBox(task, rep, t) {
    var dd = hasDue(task, 'habit') && task.dueDay != null && task.dueDay !== '' ? +task.dueDay : null, d = new Date(t), end;
    if (rep === 'week') {
      end = addDays(t, (((dd == null ? 5 : dd) + 1) % 7 - d.getDay() + 7) % 7);
      var first = dateKey(addDays(end, -6));
      return { key: 'W' + first, first: first, deadline: dateKey(end) };
    }
    var endOf = function (y, m) { var last = new Date(y, m + 1, 0).getDate(); return new Date(y, m, Math.min(dd || last, last), 12).getTime(); };
    var y = d.getFullYear(), m = d.getMonth();
    if (dateKey(t) > dateKey(endOf(y, m))) m++;
    end = dateKey(endOf(y, m));
    return { key: 'M' + end.slice(0, 7), first: dateKey(addDays(endOf(y, m - 1), 1)), deadline: end };
  }
  // The tick of one box of a habit. Ticks saved before the boxes ended on their deadline (weeks Sun → Sat, calendar months),
  // or before the deadline day was changed, count for the box that holds the day they were done. A record saved for the box itself always wins.
  function oldTick(state, id, p, week, skip) {
    var best = null, look = function (key, a, b) {
      var c = key !== skip && (state.comps || {})[key]; if (!c || c.undone) return;
      var d = c.on || dateKey(c.ts || 0); d = d < a ? a : d > b ? b : d;
      if (d >= p.first && d <= p.deadline && (!best || (c.ts || 0) > (best.ts || 0))) best = c;
    };
    if (week) for (var k = -6; k <= 6; k++) { if (!k) continue; var x = addDays(fromKey(p.first), k), a = dateKey(x); look(compKey(id, 'W' + a), a, dateKey(addDays(x, 6))); }
    else [p.first.slice(0, 7), p.deadline.slice(0, 7)].forEach(function (mk, i, all) { if (!i || mk !== all[0]) look(compKey(id, mk), mk + '-01', mk + '-31'); });
    return best;
  }
  function boxTick(state, task, id, p) {
    var c = (state.comps || {})[compKey(id, p.key)], rep = task && task.repeat;
    if (c || (rep !== 'week' && rep !== 'month')) return c || null;
    c = oldTick(state, id, p, rep === 'week'); if (c) return c;
    // Ticked late in its old week / month, and the next box has a tick of its own: it stays here, so no old tick is lost.
    var end = fromKey(p.deadline), ok = compKey(id, rep === 'week' ? 'W' + dateKey(addDays(end, -new Date(end).getDay())) : p.deadline.slice(0, 7)), o = (state.comps || {})[ok];
    if (!o || o.undone || (o.on || dateKey(o.ts || 0)) <= p.deadline) return null;
    var n = habitBox(task, rep, addDays(end, 1)), nc = (state.comps || {})[compKey(id, n.key)] || oldTick(state, id, n, rep === 'week', ok);
    return nc && !nc.undone ? o : null;
  }
  // The tick that counts for a habit or task at time t.
  function tickOf(state, id, t) {
    var h = !(state.todos || {})[id] && (state.tasks || {})[id], p = h && habitPeriod(h, t);
    return p ? boxTick(state, h, id, p) : (state.comps || {})[itemKey(state, id, t)] || null;
  }
  function doneAt(state, id, t) { var c = tickOf(state, id, t); return !!(c && !c.undone); }
  function schedPeriod(task, t) {
    if (!task || task.del || task.active === false) return null;
    var today = dateKey(t), rep = task.repeat || 'weekdays';
    if (today < (task.from || '0000-00-00')) return null;
    if (rep === 'week' || rep === 'month') return habitBox(task, rep, t);
    if (rep === 'every') return periodOf({ repeat: 'days', every: task.every, date: task.date || task.from }, t);
    if (!weekdayOk(task, t)) return null;
    return { key: today, first: today, deadline: today };
  }
  // ---------- "At the end of the event": the deadline is when the event linked to the habit / task ends ----------
  // The project of a task or habit: that project's events can pick it for a session (sess.tasks).
  function projOf(state, k, id) { var x = ((k === 'todo' ? state.todos : k === 'habit' ? state.tasks : null) || {})[id]; return (x && x.project) || ''; }
  // Looked up per state for a few seconds (merge() clears it): { 'YYYY-MM-DD' (the day a linked block starts): when the last one that day ends }.
  var _evEnd = { s: null, t: 0, m: {} };
  function eventEnd(state, k, id, day) {
    var c = _evEnd, now = Date.now();
    if (c.s !== state || now - c.t > 3000) c = _evEnd = { s: state, t: now, m: {} };
    var key = k + ':' + id, map = c.m[key];
    if (!map) {
      map = c.m[key] = {};
      var ix = linkIndex(state), evs = eventsFor(state), sess = state.sess || {}, pid = projOf(state, k, id);
      Object.keys(evs).forEach(function (eid) {
        var e = evs[eid]; if (!e || e.del) return;
        var L = linkOf(ix, e); if (!L) return;
        var rec = k === 'todo' ? (state.todos || {})[id] : null;
        if (isPast(rec, L.o) || isPast(rec, sessKey(L, e))) return;
        if (L.link.k !== k || L.link.id !== id) {
          var s = sess[sessKey(L, e)];
          if (!(L.link.k === 'project' && L.link.id === pid && s && (s.tasks || []).indexOf(id) >= 0)) return;
        }
        var d = dateKey(e.start), en = e.end || e.start;
        if (!map[d] || en > map[d]) map[d] = en;
        if (!e.allDay) (map.starts = map.starts || []).push(e.start);
      });
    }
    return map[day] || 0;
  }
  // ---------- starting a complex task ----------
  // By hand: steps['<id>@start#go'] = { on, at, mode }. By its event: when one starts (only events after `cx`, when it got its list;
  // all-day ones don't start it). It runs until its list is finished (a habit's: any later day's list), or Stop All.
  // The mode of a start by hand (as it was then) also ends when a different mode starts; an event's mode is the event's own.
  function startKey(id) { return id + '@start#go'; }
  function startEnded(state, id, t0, now) {
    var p = state.pause, comps = state.comps || {}, pre = id + '@';
    if ((p && (p.ts || 0) > t0) || doneAt(state, id, now)) return true;
    return Object.keys(comps).some(function (k) { return k.indexOf(pre) === 0 && (comps[k].ts || 0) > t0 && itemKey(state, id, comps[k].ts) === k; });
  }
  function startOf(state, id, now) {
    var h = (state.tasks || {})[id], t = (state.todos || {})[id] || h; if (!t || t.del || t.active === false || !stepsOf(t)) return null;
    var g = (state.steps || {})[startKey(id)];
    if (g && g.on && !g.none && g.at <= now && !startEnded(state, id, g.at, now)) return { at: g.at, hand: true, mode: g.mode || '' };
    if (!t.cx) return null;
    var off = g && !g.on && !g.none ? g.off || 0 : 0;   // stopped by hand: an event that had already started doesn't start it again
    var k = (state.todos || {})[id] ? 'todo' : 'habit', best = 0; eventEnd(state, k, id, '');
    (_evEnd.m[k + ':' + id].starts || []).forEach(function (s) { if (s <= now && s > t.cx && s > off && s > best) best = s; });
    return best && !startEnded(state, id, best, now) ? { at: best, hand: false, mode: '' } : null;
  }
  function opStart(id, mode, by, now) { return one('steps', startKey(id), { on: true, at: now, mode: mode || '', ts: now, by: by }); }
  // Stopped by hand: not started any more. The ticks stay, and it is neither done nor missed.
  function opStop(id, by, now) { return one('steps', startKey(id), { on: false, off: now, ts: now, by: by }); }
  // A deadline lock took over: the modes started by hand are over for good (the lock itself leaves no trace once it ends).
  function opStartsOver(state, by, now) {
    var a = activeMode(state, now), p = null, st = state.steps || {}; if (!a || a.src !== 'lock') return null;
    Object.keys(st).forEach(function (k) { var g = st[k]; if (/@start#go$/.test(k) && g.on && g.mode && g.mode !== a.mode.id && g.at < a.start) (p = p || { steps: {} }).steps[k] = { on: true, at: g.at, mode: '', ts: now, by: by }; });
    return p;
  }
  function startModes(state, now, r) {
    var st = state.steps || {}, all = Object.keys(st).filter(function (k) { return /@start#go$/.test(k) && st[k].on && !st[k].none && st[k].mode; }).sort(), mo = (state.cfg || {}).modeOn, out = [];
    all.forEach(function (k) {
      var id = k.slice(0, -9), g = startOf(state, id, now), t = (state.todos || {})[id] || (state.tasks || {})[id]; if (!g || !g.hand || !g.mode) return;
      if (mo && !mo.del && mo.mode && mo.mode !== g.mode && (mo.at || 0) > g.at) return;
      if (all.some(function (o) { return o !== k && st[o].mode !== g.mode && st[o].at > g.at && st[o].at <= now; })) return;
      if (modeEvents(state, now, g.at).some(function (e) { return e.mode !== g.mode && modeById(state, e.mode); })) return;
      if (r.items.some(function (i) { return i.dueToday && lockOf(i.task) && (i.task.lockMode || 'full') !== g.mode && i.due > g.at && i.due <= now && !(i.done && ((state.comps || {})[i.key] || {}).ts <= i.due); })) return;
      out.push({ id: id, at: g.at, mode: g.mode, title: t.title || '' });
    });
    return out;
  }
  // One day of a habit: its period (null = nothing scheduled), whether it counts by default, any by-hand switch, and whether it counts now.
  // By default a day counts when it is scheduled, and (with the deadline at the end of the event) when an event is linked that day.
  // A by-hand switch (state.offs) turns a day off, or on (even one that isn't scheduled).
  function offOf(state, task, p, day) {
    var offs = state.offs || {}, o = offs[compKey(task.id, p ? p.key : day)];
    if (o || !p) return o;
    var end = fromKey(p.deadline);   // held before the boxes ended on their deadline: the week / month that had this deadline
    return task.repeat === 'week' ? offs[compKey(task.id, 'W' + dateKey(addDays(end, -new Date(end).getDay())))] : task.repeat === 'month' ? offs[compKey(task.id, p.deadline.slice(0, 7))] : null;
  }
  function habitDay(task, t, state) {
    var p = schedPeriod(task, t), day = dateKey(t), rep = task && (task.repeat || 'weekdays');
    if (!task) return { p: null, def: false, v: '', on: false };
    var def = !!p;
    if (p && state && task.id && task.dueMode === 'event' && rep === 'weekdays' && task.dueOn !== false && !eventEnd(state, 'habit', task.id, day)) def = false;
    var o = state && task.id && !task.del && task.active !== false ? offOf(state, task, p, day) : null, v = (o && o.v) || '';
    if (!p && v === 'on' && rep === 'weekdays' && !task.del && task.active !== false && day >= (task.from || '0000-00-00')) p = { key: day, first: day, deadline: day };
    return { p: p, def: def, v: v, on: !p ? false : v === 'on' ? true : v === 'off' ? false : def };
  }
  function habitPeriod(task, t, state) { var d = habitDay(task, t, state); return d.on ? d.p : null; }
  function scheduledOn(task, t) { return !!habitPeriod(task, t); }

  // ---------- how hard Scaffold pushes (habits and tasks alike) ----------
  // push: 'off' | 'nudge' (notifications) | 'nag' (pop-ups), every `remind` minutes inside the reminder window rfrom–rto,
  // every day until it is done. lock: every device locks at the deadline until it is done (needs a deadline).
  // Habit deadline: dueOn + due (a time each day of the period's deadline day; blank = end of day). Task deadline: date + due.
  // Older records had level 1–4 (3 = lock at deadline, 4 = lock from start) and a start–due window: read the same way here.
  function pushOf(task, kind) {
    if (task.push) return task.push;
    if (kind === 'todo' && !task.date && (task.repeat || 'none') === 'none') return 'off';   // old someday tasks never reminded
    return (task.level || 1) === 1 ? 'nudge' : 'nag';
  }
  function lockOf(task) { return task.lock != null ? !!task.lock : (task.level || 1) >= 3; }
  function hasDue(task, kind) {
    if (kind === 'todo') return !!task.date || (task.repeat || 'none') !== 'none';
    return task.dueOn != null ? !!task.dueOn : !!task.due;
  }
  function remindWindow(task) { return { from: task.rfrom || task.start || '09:00', to: task.rto || task.due || '21:00' }; }

  // "All day" (0.9.17): kept as 00:00 to 00:00, which every version reads as the whole day. Then nothing stops the reminders: not the
  // last minute of the day, nor 23:30 on the deadline's day (that hour still ends the lock).
  function wholeDay(from, to) { return from === '00:00' && (to <= from || to >= '23:59'); }

  // Timing of one item on the day of `now`, for a period p ({key, first, deadline}; deadline null = none).
  function timing(task, kind, p, now, state) {
    var push = pushOf(task, kind), rw = remindWindow(task), day = dateKey(now), end = midnightAfter(now) - MIN;
    var evDue = state && task.dueMode === 'event' && p.deadline && task.id && hasDue(task, kind) ? eventEnd(state, kind, task.id, p.deadline) : 0;   // no linked event that day: a task falls back to the end of the day
    var due = p.deadline && hasDue(task, kind) ? (evDue || at(fromKey(p.deadline), task.dueMode === 'event' ? '23:59' : task.due || '23:59')) : 0, dueToday = !!due && p.deadline === day;
    var start = push === 'off' ? at(now, '00:00') : at(now, rw.from), rEnd = rw.to <= rw.from ? end : Math.min(end, at(now, rw.to));
    var stop = dueToday ? Math.min(Math.max(at(now, NAG_STOP), due + 30 * MIN), end) : rEnd;
    return { start: start, due: due || end, hasDue: !!due, dueToday: dueToday, rEnd: rEnd, stop: stop, push: push, lock: lockOf(task) && dueToday, future: !!due && p.deadline > day };
  }

  // When to remind: every `remind` minutes inside the window (every 10 min in the last hour before a deadline that day),
  // exactly at the deadline, then every 20 min while late. No reminders when push is off.
  function reminderTimes(task, w) {
    if (w.push === 'off') return [];
    var rw = remindWindow(task), full = wholeDay(rw.from, rw.to), night = midnightAfter(w.start), lateEnd = full ? night : w.stop;
    if (w.began) {   // a started complex task: when it started, then every `remind` minutes until it is done, at any hour
      var o = [], ev = Math.max(1, task.remind || 30) * MIN, d0 = at(w.start, '00:00'), d1 = midnightAfter(w.start), x = w.began;
      if (x < d0) x += Math.ceil((d0 - x) / ev) * ev;
      for (; x < d1 && o.length < 1500; x += ev) o.push(x);
      if (w.dueToday) for (x = w.due; x < lateEnd; x += 20 * MIN) o.push(x);
      return o.sort(function (a, b) { return a - b; });
    }
    var out = [], every = Math.max(1, task.remind || 30), lastHour = w.dueToday ? w.due - 60 * MIN : Infinity;
    var rEnd = full ? night : w.rEnd, end = w.dueToday ? Math.min(rEnd, w.due) : rEnd, t = w.start;
    // Every N days (N > 1): reminders only on every Nth day, counted from the day the item was last saved.
    var nd = every >= 1440 ? Math.round(every / 1440) : 1;
    if (nd > 1 && ((daysBetween(task.ts || 0, w.start) % nd) + nd) % nd !== 0) end = t;
    while (t < end && out.length < 1500) {
      out.push(t);
      var nt = t + (t >= lastHour ? Math.min(10, every) : every) * MIN;
      if (t < lastHour && nt > lastHour) nt = lastHour;
      t = nt;
    }
    if (w.dueToday) for (t = w.due; t < lateEnd && out.length < 1500; t += 20 * MIN) out.push(t);
    return out;
  }

  // ---------- tasks (todos) ----------
  // A task is done once and then it is gone. date = its deadline day (none = no deadline), due = the deadline time.
  // periodOf also serves habits that repeat every N days, and old repeating tasks until they are turned into habits.
  // repeat: 'none', 'custom' (picked weekdays), 'week' (dueDay 0=Mon..6=Sun), 'month' (dueDay 1..31), 'days' (every N days from date)
  function periodOf(todo, t) {
    var rep = todo.repeat || 'none', today = dateKey(t);
    if (rep === 'week') {
      // Weeks run Sunday → Saturday (dueDay stays 0=Mon..6=Sun; Sunday is the week's first day). No dueDay = Saturday.
      var sun = addDays(t, -new Date(t).getDay()), dd = todo.dueDay == null ? 5 : +todo.dueDay;
      return { key: 'W' + dateKey(sun), first: dateKey(sun), deadline: dateKey(addDays(sun, (dd + 1) % 7)) };
    }
    if (rep === 'month') {
      var m = new Date(t), last = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
      var day = Math.min(todo.dueDay ? +todo.dueDay : last, last);
      return { key: today.slice(0, 7), first: today.slice(0, 8) + '01', deadline: today.slice(0, 8) + pad(day) };
    }
    if (rep === 'custom') {   // on the picked weekdays (days: 0=Sun..6=Sat; none = every day), each day is its own period
      var wd = new Date(t).getDay();
      if (todo.days && todo.days.length && todo.days.indexOf(wd) < 0) return null;
      return { key: 'C' + today, first: today, deadline: today };
    }
    if (rep === 'days') {
      var n = Math.max(1, +todo.every || 2), anchor = todo.date || todo.from || today;
      if (today < anchor) return null;
      var idx = Math.floor(daysBetween(fromKey(anchor), t) / n), first = addDays(fromKey(anchor), idx * n);
      return { key: 'D' + dateKey(first), first: dateKey(first), deadline: dateKey(addDays(first, n - 1)) };
    }
    if (!todo.date) return null;
    return { key: 'once', first: todo.date, deadline: todo.date };
  }

  function todoActive(todo) { return todo && !todo.del && todo.active !== false; }

  // ---------- today ----------
  // Habits show on their days (every day of a longer period until it is done). A task shows on its deadline day and after it
  // until done; before it (or with no deadline) only while it has reminders. A finished task stays on the day it was finished.
  function compute(state, now) {
    var day = dateKey(now), paused = !!(state.pause && state.pause.on), items = [];
    var comps = state.comps || {}, snoozes = state.snoozes || {};
    function push(id, task, kind, key, p) {
      var c = kind === 'habit' ? boxTick(state, task, id, p) : comps[key], done = !!(c && !c.undone), w = timing(task, kind, p, now, state);
      var sKey = compKey(id, day), s = snoozes[sKey], snoozedUntil = s && s.until > now ? s.until : 0;
      var status = done ? 'done' : w.hasDue && now >= w.due ? 'late' : now < w.start ? 'upcoming' : 'open';
      var it = {
        id: id, type: kind, task: task, key: key, sKey: sKey, start: w.start, due: w.due, stop: w.stop, rEnd: w.rEnd,
        hasDue: w.hasDue, dueToday: w.dueToday, future: w.future, push: w.push, deadlineDay: w.hasDue ? p.deadline : null,
        status: status, done: done, doneKind: done ? (c.kind || 'full') : null,
        snoozedUntil: snoozedUntil, snoozesLeft: MAX_SNOOZES - (s ? s.n || 0 : 0),
        locked: !paused && !done && w.lock && now >= w.due && now < w.stop && !snoozedUntil
      };
      var g = done ? null : startOf(state, id, now); if (g) it.began = g.at;
      items.push(it);
    }
    Object.keys(state.tasks || {}).forEach(function (id) {
      var task = state.tasks[id], p = habitPeriod(task, now, state);
      if (p) push(id, task, 'habit', compKey(id, p.key), p);
    });
    Object.keys(state.todos || {}).forEach(function (id) {
      var todo = state.todos[id];
      if (!todoActive(todo)) return;
      if ((todo.repeat || 'none') !== 'none') {   // old repeating task
        if (day < (todo.from || '0000-00-00')) return;
        var rp = periodOf(todo, now);
        if (rp) push(id, todo, 'todo', compKey(id, rp.key), rp);
        return;
      }
      var key = compKey(id, 'once'), c = comps[key];
      if (c && !c.undone) { if (dateKey(c.ts || 0) === day) push(id, todo, 'todo', key, { key: 'once', deadline: todo.date || null }); return; }
      if (todo.date ? todo.date > day && pushOf(todo, 'todo') === 'off' : pushOf(todo, 'todo') === 'off') return;
      push(id, todo, 'todo', key, { key: 'once', deadline: todo.date || null });
    });
    items.sort(function (a, b) { return (a.due - b.due) || (a.start - b.start) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
    var lock = null, done = 0;
    var strict = strictOn(state);
    items.forEach(function (it) { if (strict && it.locked && !lock) lock = it; if (it.done) done++; });
    var notes = pendingNotes(state, now);
    return { day: day, paused: paused, items: items, lock: lock, done: done, total: items.length, notes: notes, next: nextEvent(state, items, now, paused) };
  }

  function nextEvent(state, items, now, paused) {
    var best = midnightAfter(now) + 1000;
    if (paused) return best;
    items.forEach(function (it) {
      if (it.done) return;
      var cands = reminderTimes(it.task, it).concat([it.start], it.dueToday ? [it.due, it.stop] : []);
      if (it.snoozedUntil) cands.push(it.snoozedUntil);
      cands.forEach(function (t) { if (t > now && t < best) best = t; });
    });
    Object.keys(state.notes || {}).forEach(function (id) {
      var n = notePops(state.notes[id], now);
      if (n.next && n.next > now && n.next < best) best = n.next;
    });
    return best;
  }

  // Reminders that fall in (from, to]. At most one per item; stale ones (over 30 min old) are skipped.
  // Nag reminders pop up; nudges are notifications, except at and after a deadline.
  function dueReminders(state, from, to) {
    var r = compute(state, to);
    if (r.paused) return [];
    from = Math.max(from, to - 30 * MIN);
    var out = [];
    r.items.forEach(function (it) {
      if (it.done || it.snoozedUntil) return;
      var hit = 0;
      reminderTimes(it.task, it).forEach(function (t) { if (t > from && t <= to) hit = t; });
      var s = (state.snoozes || {})[it.sKey];
      if (s && s.until > from && s.until <= to) hit = Math.max(hit, s.until);
      if (hit) out.push({ id: it.id, item: it, at: hit, popup: it.push === 'nag' || (it.dueToday && hit >= it.due) });
    });
    return out;
  }

  // Started complex tasks this device hasn't shown yet (seen = { id: the start it showed }): however late the news arrives, their first
  // pop-up still appears here while they run. Not when someone already answered it ("Later", a snooze) on another device.
  function newStarts(r, state, seen) {
    if (r.paused) return [];
    return r.items.filter(function (it) {
      var a = (state.acks || {})['pop:' + it.id];
      return it.began && !it.done && !it.snoozedUntil && it.push !== 'off' && seen[it.id] !== it.began && !(a && a.at >= it.began);
    }).map(function (it) { return { id: it.id, item: it, at: it.began, popup: it.push === 'nag' }; });
  }
  // The next start already known (0 = none), for devices that sleep until their next alarm: an event that starts a complex task, or a
  // start by hand from a device whose clock is a little ahead.
  function nextStart(state, now) {
    if (state.pause && state.pause.on) return 0;
    var best = 0, take = function (t) { if (t > now && (!best || t < best)) best = t; };
    ['tasks', 'todos'].forEach(function (col) {
      Object.keys(state[col] || {}).forEach(function (id) {
        var t = state[col][id], g = (state.steps || {})[startKey(id)], k = col === 'todos' ? 'todo' : 'habit';
        if (!t || t.del || t.active === false || !stepsOf(t) || (k === 'todo' && doneAt(state, id, now))) return;
        if (g && g.on && !g.none) take(g.at);
        if (!t.cx) return;
        eventEnd(state, k, id, ''); (_evEnd.m[k + ':' + id].starts || []).forEach(function (s) { if (s > t.cx) take(s); });
      });
    });
    return best;
  }

  // ---------- reminder notes ----------
  // days: weekdays (0=Sun..6=Sat) the note is active; none = every day. A window that crosses midnight belongs to the day it starts.
  function dayOk(note, t) { var ds = note.days; return !ds || !ds.length || ds.indexOf(new Date(t).getDay()) >= 0; }
  function inHours(note, t) {
    var from = note.from || '00:00', to = note.to || '24:00', x = hhmm(t);
    if (from === to) return dayOk(note, t);
    if (from < to) return x >= from && x < to && dayOk(note, t);
    return (x >= from && dayOk(note, t)) || (x < to && dayOk(note, addDays(t, -1)));
  }
  // First moment after t when the note's window opens (0 = never).
  function nextOpen(note, t) {
    var from = note.from || '00:00', to = note.to || '24:00', s = from === to ? '00:00' : from;
    for (var d = 0; d <= 8; d++) { var w = at(addDays(t, d), s); if (w > t && inHours(note, w)) return w; }
    return 0;
  }
  // Latest window end (exclusive) at or before t (0 = none in the last 9 days).
  function prevClose(note, t) {
    var from = note.from || '00:00', to = note.to || '24:00', best = 0;
    for (var d = 0; d <= 9; d++) {
      var D = addDays(t, -d); if (!dayOk(note, D)) continue;
      var e = from === to ? at(addDays(D, 1), '00:00') : from < to ? at(D, to) : at(addDays(D, 1), to);
      if (e <= t && e > best) best = e;
    }
    return best;
  }
  // Pops at anchor + k*every, only inside the note's active hours and days. last = latest pop at or before now.
  function notePops(note, now) {
    if (!note || note.del || note.active === false) return { last: 0, next: 0 };
    var every = Math.max(1, +note.every || 60) * MIN, anchor = note.anchor || note.ts || 0;
    if (now < anchor) return { last: 0, next: anchor };
    var k = Math.floor((now - anchor) / every), last = anchor + k * every, next = last + every;
    for (var j = 0; j < 500 && last >= anchor && !inHours(note, last); j++) {
      var e = prevClose(note, last); if (!e) { last = 0; break; }
      last -= Math.max(1, Math.ceil((last - e + 1) / every)) * every;
    }
    if (last < anchor || !inHours(note, last)) last = 0;
    for (var i = 0; i < 500 && !inHours(note, next); i++) {
      var w = nextOpen(note, next); if (!w) { next = 0; break; }
      next += Math.max(1, Math.ceil((w - next) / every)) * every;
    }
    if (next && !inHours(note, next)) next = 0;
    return { last: last, next: next };
  }
  // Note text is light Markdown (a tab per indent level; # heading, - bullet, 1. numbered, - [ ] checklist, **bold** *italic* ~~strike~~ ++underline++).
  // A note's title: its own, or the first line of its text.
  function noteTitle(n) { var t = String((n && n.title) || '').trim(); return t || plainNote((n && n.text) || '').trim().split('\n')[0]; }
  // plainNote: the same text without the marks, for notifications.
  function plainNote(text) {
    return String(text || '').split('\n').map(function (l) {
      var ind = /^\t*/.exec(l)[0]; l = l.slice(ind.length);
      return ind.replace(/\t/g, '  ') + l.replace(/^(#{1,2} |- \[[ xX]\] |- |\d+\. )/, function (m) { return /\[[xX]\]/.test(m) ? '☑ ' : /\[ \]/.test(m) ? '☐ ' : /^- /.test(m) ? '• ' : /^\d/.test(m) ? m : ''; })
        .replace(/\\(.)|\*\*|~~|\+\+|\*/g, function (m, c) { return c || ''; });
    }).join('\n');
  }
  function pendingNotes(state, now) {
    if (state.pause && state.pause.on) return [];
    var out = [];
    Object.keys(state.notes || {}).forEach(function (id) {
      var note = state.notes[id], p = notePops(note, now), ack = (state.acks || {})[id];
      if (p.last && (!ack || ack.at < p.last)) out.push({ id: id, note: note, since: p.last });
    });
    out.sort(function (a, b) { return a.since - b.since || (a.id < b.id ? -1 : 1); });
    return out;
  }

  // ---------- operations: each returns a patch to merge locally and broadcast ----------
  function one(map, key, val) { var p = {}; p[map] = {}; p[map][key] = val; return p; }
  function opPut(map, rec, by, now) {
    var t = JSON.parse(JSON.stringify(rec));
    if (!t.id) t.id = uid();
    if (!t.from && (map === 'tasks' || map === 'todos')) t.from = dateKey(now);
    if (map === 'notes' && !t.anchor) t.anchor = now;
    t.ts = now; t.by = by;
    return one(map, t.id, t);
  }
  function opDel(map, rec, by, now) {
    var t = JSON.parse(JSON.stringify(rec)); t.del = true; t.ts = now; t.by = by;
    return one(map, t.id, t);
  }
  function opTask(task, by, now) { return opPut('tasks', task, by, now); }
  function opDelete(task, by, now) { return opDel('tasks', task, by, now); }
  // Changes the type of a task: kind = what it is now ('todo' = single, 'habit'), rec = the new record (its fields already fit the new type).
  // The old record is deleted and points to the new one (liveLink). A tick that counts now is carried over; templates' links move too.
  // The old record's history stays under its own id, so undoing the change brings all of it back.
  function opTurn(state, kind, id, rec, by, now) {
    var from = kind === 'habit' ? 'tasks' : 'todos', to = kind === 'habit' ? 'todo' : 'habit', map = to === 'habit' ? 'tasks' : 'todos';
    var gone = JSON.parse(JSON.stringify(state[from][id])), n = JSON.parse(JSON.stringify(rec)), c = tickOf(state, id, now);
    if (!n.id || n.id === id) n.id = uid();   // a new id: an id lives in one of the two lists only
    delete n.from; delete n.del; delete n.to;
    gone.to = { k: to, id: n.id };
    var patch = opPut(map, n, by, now);
    patch[from] = opDel(from, gone, by, now)[from];
    var p = to === 'habit' ? schedPeriod(patch.tasks[n.id], now) : { key: 'once' }, ok = itemKey(state, id, now);
    if (p) (stepsOf(n) || []).forEach(function (x) { var r = stepRec(state, ok, x.i); if (r) (patch.steps = patch.steps || {})[compKey(n.id, p.key) + '#' + x.i] = { on: !!r.on, ts: now, by: by }; });
    var go = startOf(state, id, now); if (go && go.hand) (patch.steps = patch.steps || {})[startKey(n.id)] = { on: true, at: go.at, mode: go.mode, ts: now, by: by };
    if (c && !c.undone) {
      if (p && (to === 'todo' || (c.on || dateKey(c.ts || 0)) >= p.first)) { patch.comps = {}; patch.comps[compKey(n.id, p.key)] = { kind: 'full', ts: now, by: by }; }
    }
    Object.keys(state.cfg || {}).forEach(function (k) {
      var t = state.cfg[k], hit = false; if (k.indexOf('tpl:') !== 0 || !t || t.del) return;
      t = JSON.parse(JSON.stringify(t));
      (t.items || []).forEach(function (x) { if (x.link && x.link.k === kind && x.link.id === id) { x.link.k = to; x.link.id = n.id; hit = true; } });
      if (hit) { patch.cfg = patch.cfg || {}; patch.cfg[k] = opPut('cfg', t, by, now).cfg[t.id]; }
    });
    return patch;
  }
  // "Do it again" on a finished favorite: open again, without its old deadline; what was linked to it so far stays done, on its own.
  function opAgain(state, id, by, now) {
    var t = JSON.parse(JSON.stringify(state.todos[id])), past = (t.past || []).slice(), ix = linkIndex(state), evs = eventsFor(state), sess = state.sess || {};
    function add(k) { if (k && past.indexOf(k) < 0) past.push(k); }
    [evs, state.events || {}].forEach(function (m) {
      Object.keys(m).forEach(function (eid) { var e = m[eid], L = e && !e.del ? linkOf(ix, e.id ? e : Object.assign({ id: eid }, e)) : null; if (L && L.link.k === 'todo' && L.link.id === id) add(L.o); });
    });
    Object.keys(sess).forEach(function (k) { if (sess[k] && !sess[k].del && (sess[k].tasks || []).indexOf(id) >= 0) add(k); });
    if (past.length) t.past = past;
    t.date = ''; t.due = ''; delete t.dueMode; delete t.monthly; t.from = dateKey(now);
    var patch = opPut('todos', t, by, now); var un = opUndo(id, by, now, state); patch.comps = un.comps; if (un.steps) patch.steps = un.steps;
    return patch;
  }
  function itemKey(state, id, now) {
    var todo = (state.todos || {})[id], habit = (state.tasks || {})[id];
    if (todo) { var p = (todo.repeat || 'none') !== 'none' ? periodOf(todo, now) : null; return compKey(id, p ? p.key : 'once'); }
    var hp = habit && habitPeriod(habit, now);
    return compKey(id, hp ? hp.key : dateKey(now));
  }
  function opComplete(id, kind, by, now, state) { var k = state ? itemKey(state, id, now) : compKey(id, dateKey(now)); return withSteps(state, id, k, true, by, now, one('comps', k, { kind: kind || 'full', ts: now, by: by })); }
  function opUndo(id, by, now, state) { var k = state ? itemKey(state, id, now) : compKey(id, dateKey(now)); return withSteps(state, id, k, false, by, now, one('comps', k, { undone: true, ts: now, by: by })); }
  function opSnooze(state, id, by, now) {
    var key = compKey(id, dateKey(now)), s = (state.snoozes || {})[key], n = s ? s.n || 0 : 0;
    if (n >= MAX_SNOOZES) return null;
    return one('snoozes', key, { n: n + 1, until: now + SNOOZE_MIN * MIN, ts: now, by: by });
  }
  function opPause(on, by, now) {
    var p = one('log', uid(), { type: on ? 'stop' : 'resume', ts: now, by: by });
    p.pause = { on: !!on, ts: now, by: by };
    return p;
  }
  function opAck(noteId, by, now) { return one('acks', noteId, { at: now, ts: now, by: by }); }

  // ---------- stats (habit tracker) ----------
  // The day a completion shows on: when it was done (on = set by hand in the history), kept inside its period.
  function compDay(c, p) { var d = c.on || dateKey(c.ts || 0); return d < p.first ? p.first : d > p.deadline ? p.deadline : d; }
  // Every instance of a habit from its first day (from) to today, newest first: { key, first, deadline, day (shown on), s }.
  // s: 'full' | 'tiny' | 'miss' | 'pending' (still open). Paused habits keep their history; it follows the current schedule.
  function habitHistory(state, id, now) {
    var task = (state.tasks || {})[id]; if (!task) return [];
    var tk = {}; for (var f in task) tk[f] = task[f]; tk.active = true; tk.del = false;
    var out = [], seen = {}, today = dateKey(now), from = task.from || dateKey(task.ts || now);
    for (var t = at(now, '12:00'), n = 0; dateKey(t) >= from && n < 1500; t = addDays(t, -1), n++) {
      var hd = habitDay(tk, t, state), p = hd.p;
      if (!p || seen[p.key]) continue; seen[p.key] = 1;
      var c = boxTick(state, tk, id, p), done = !!(c && !c.undone), s;
      if (!hd.on) s = 'off';   // switched off by hand, or no event linked that day: it doesn't count
      else if (done) s = c.kind === 'tiny' ? 'tiny' : 'full';
      else if (p.deadline > today || (p.deadline === today && now < timing(tk, 'habit', p, now, state).due)) s = 'pending';
      else s = 'miss';
      out.push({ key: p.key, first: p.first, deadline: p.deadline, day: done && s !== 'off' ? compDay(c, p) : p.deadline > today ? today : p.deadline, s: s, off: !hd.on, defOff: !hd.def });
    }
    return out;
  }
  // Mark one instance (period key) done or not done by hand: fixing a misclick, or something done but never marked.
  function opSetDone(id, key, done, by, now, state) {
    var p = null; ((state && habitHistory(state, id, now)) || []).forEach(function (x) { if (x.key === key) p = x; });
    var on = p ? (p.deadline < dateKey(now) ? p.deadline : dateKey(now)) : undefined;
    return withSteps(state, id, compKey(id, key), done, by, now, one('comps', compKey(id, key), done ? { kind: 'full', ts: now, by: by, on: on } : { undone: true, ts: now, by: by }));
  }

  // Hold a day (or a week / month square) in the habit tracking: it stops counting, or counts again. A by-hand switch that
  // just restores the default is cleared. A day with no square (not scheduled) is switched on.
  function opToggleOff(state, id, key, by, now) {
    var e = null; habitHistory(state, id, now).forEach(function (x) { if (x.key === key) e = x; });
    var off = e ? e.off : true, defOff = e ? e.defOff : true, want = off ? 'on' : 'off';
    return one('offs', compKey(id, key), { v: want === (defOff ? 'off' : 'on') ? '' : want, ts: now, by: by });
  }

  // One square per CYCLE of a habit (a day for daily habits, a week for weekly ones, a month for monthly ones), not per day.
  // `days` is how many cycles to show (the last ones, oldest first). The streak counts cycles in a row, from the newest.
  function stats(state, now, days) {
    days = days || 28;
    var tasks = [], sum = 0, count = 0;
    Object.keys(state.tasks || {}).forEach(function (id) {
      var task = state.tasks[id];
      if (task.del) return;
      var tSum = 0, tCount = 0, streak = 0, hist = habitHistory(state, id, now);
      var cells = hist.slice(0, days).reverse().map(function (h) { return { day: h.day, key: h.key, s: h.s === 'off' ? 'none' : h.s }; });
      // The % comes from the habit's last 10 times (done or missed; still-open ones don't count), not from a window of days.
      hist.filter(function (h) { return h.s !== 'pending' && h.s !== 'off'; }).slice(0, 10).forEach(function (h) {
        tCount++; tSum += h.s === 'full' ? 1 : h.s === 'tiny' ? 0.5 : 0;
      });
      for (var j = 0; j < hist.length; j++) {
        var cs = hist[j].s;
        if (cs === 'off' || cs === 'pending') continue;
        if (cs === 'miss') break;
        streak++;
      }
      if (task.active !== false && !task.test) { sum += tSum; count += tCount; }   // the big ring: active habits' last 10 times together
      tasks.push({ id: id, task: task, cells: cells, week: tCount ? tSum / tCount : null, streak: streak });
    });
    var stops = 0, weekAgo = now - 7 * DAY;
    Object.keys(state.log || {}).forEach(function (k) { var e = state.log[k]; if (e.type === 'stop' && e.ts > weekAgo) stops++; });
    return { week: count ? sum / count : null, tasks: tasks, stops: stops };
  }

  // Project progress: share of its tasks done (current period for recurring ones).
  function projectProgress(state, pid, now) {
    var total = 0, done = 0;
    Object.keys(state.todos || {}).forEach(function (id) {
      var t = state.todos[id];
      if (!todoActive(t) || t.project !== pid) return;
      total++;
      var c = (state.comps || {})[itemKey(state, id, now)];
      if (c && !c.undone) done++;
    });
    return { total: total, done: done };
  }

  // ---------- calendar events ----------
  // Google events are pulled by each device into state.gev (local only, never synced; keys starting with "_" hold the
  // calendar list and colors). state.events holds what was made or edited in Scaffold; an edit wins over the Google copy
  // until Google has the newer version. Edits of a repeating event carry scope ('one' | 'following' | 'all'), series and
  // ostart (the occurrence's original start); 'following' / 'all' edits show on the other occurrences right away.
  // A new repeating event (rrule) shows its occurrences locally until Google has it.
  // ---------- an edit of one event says which fields it changed (user, 2026-12-08: stress test) ----------
  // chg = ['title', 'desc', 'color', 'cal', 'time', 'rrule', 'link', 'mode', 'rem']. Only those go to Google (a change made in
  // Google Calendar in the meantime stays), and two devices that changed different things of one event keep both changes.
  var EV_FIELDS = { title: ['title'], desc: ['desc'], color: ['color', 'clr'], cal: ['cal', 'oldCal'], time: ['allDay', 'start', 'end'], rrule: ['rrule', 'keepRule', 'ex'], link: ['link'], mode: ['mode'], rem: ['rem'] };
  var EV_CMP = { title: ['title'], desc: ['desc'], color: ['color'], cal: ['cal'], time: ['allDay', 'start', 'end'], rrule: ['rrule', 'ex'], link: ['link'], mode: ['mode'], rem: ['rem'] };
  function evNorm(v) { return v == null || v === '' || v === false ? null : v; }
  function sameField(x, y, f) { return EV_CMP[f].every(function (k) { return JSON.stringify(evNorm(x[k])) === JSON.stringify(evNorm(y[k])); }); }
  function takeField(dst, src, f) { EV_FIELDS[f].forEach(function (k) { if (src[k] === undefined) delete dst[k]; else dst[k] = JSON.parse(JSON.stringify(src[k])); }); }
  function evPending(r) { return !(r.synced && r.synced >= (r.ts || 0)); }
  function evWide(r) { return !!(r.series && r.scope && r.scope !== 'one'); }
  // rec = the record about to be saved; the version it was made from is the record already there, or the Google copy shown.
  // Sets rec.chg for an edit of an event that is already on Google (a new event, a repeating-series change and a deletion are left alone).
  function stampChg(state, rec) {
    if (!rec || rec.del || evWide(rec)) return rec;
    delete rec.fts;
    var prev = (state.events || {})[rec.id] || (state.gev || {})[rec.id];
    if (!prev || !(rec.gid || prev.gid) || prev.del || evWide(prev)) return rec;
    var prevPending = (state.events || {})[rec.id] && evPending(prev);
    if (prevPending && !Array.isArray(prev.chg)) { delete rec.chg; return rec; }   // an unsent full record: the next one is full too
    var chg = Object.keys(EV_FIELDS).filter(function (f) { return !sameField(prev, rec, f); });
    if (prevPending) (prev.chg || []).forEach(function (f) { if (chg.indexOf(f) < 0) chg.push(f); });
    rec.chg = chg;
    return rec;
  }
  // Two records of one event meet. null = no special handling (the newer record wins as always).
  function combineEv(a, b) {
    var n = newer(a, b) ? a : b, o = n === a ? b : a;
    if (n.del || o.del || !Array.isArray(n.chg) || !Array.isArray(o.chg) || evWide(n) || evWide(o) || !evPending(o)) return null;
    var R = JSON.parse(JSON.stringify(n)), nPend = evPending(n), take = [], fts = JSON.parse(JSON.stringify(n.fts || {}));
    o.chg.forEach(function (f) {
      var to = (o.fts && o.fts[f]) || o.ts || 0, tn = n.chg.indexOf(f) >= 0 ? ((n.fts && n.fts[f]) || n.ts || 0) : -1;
      if (!(to > tn || (to === tn && tn >= 0 && (o.by || '') > (n.by || '')))) return;
      if (sameField(n, o, f) && !(nPend && n.chg.indexOf(f) < 0)) return;
      take.push(f); takeField(R, o, f); fts[f] = to;
    });
    if (!take.length) return n;
    if (nPend) { take.forEach(function (f) { if (R.chg.indexOf(f) < 0) R.chg.push(f); }); R.fts = fts; }
    else { R.chg = take; R.fts = fts; R.ts = (n.ts || 0) + 1; R.by = o.by; delete R.synced; delete R.pushed; }   // already on Google without these: they go up again
    return R;
  }
  function gkey(e) { return e.gid + '|' + (e.ro && e.v !== 2 ? e.start : ''); }   // old bridge: one id for every occurrence
  // True when the last full read of Google covered this event's time and calendar, was made well after it was sent, and didn't have it.
  function goneFromGoogle(m, e) {
    if (!m || !m.win || (m.full || 0) < (e.pushed || 0) + 120000) return false;
    if (!((e.start < m.win[1]) && ((e.end || e.start) > m.win[0]))) return false;
    var cal = e.cal || '';
    if (cal.indexOf('new:') === 0) return false;
    if ((m.failed || []).length && (!cal || cal === 'primary' || m.failed.indexOf(cal) >= 0)) return false;
    return true;
  }
  function eventsFor(state) {
    var out = {}, gev = state.gev || {}, byGid = {}, spread = [], series = [];
    // pushed = when Google finished this change. Until this device has read Google after that, its copy is older than
    // the change (it may still hold deleted or moved occurrences, or miss new ones), so Scaffold's version still shows.
    var gat = (gev._meta && gev._meta.at) || 0, fresh = function (e) { return !e.pushed || gat >= e.pushed; };
    Object.keys(gev).forEach(function (id) { if (id.charAt(0) === '_') return; out[id] = gev[id]; byGid[gkey(gev[id])] = id; });
    Object.keys(state.events || {}).forEach(function (id) {
      var e = state.events[id], wide = e.series && e.scope && e.scope !== 'one';
      if ((wide || e.rrule) && e.synced && e.synced >= (e.ts || 0) && fresh(e)) return;   // on Google now: its own copies show
      var gid = e.gid ? byGid[gkey(e)] : null, sent = !!(e.synced && e.synced >= (e.ts || 0));
      // Sent to Google and nothing edited since: Google's copy is the truth whenever it is the version that was sent or a later
      // one. Compared by Google's own "updated" time, never by this computer's clock, so an edit made in Google Calendar always
      // shows (user, 2026-12-08: stress test; with a clock a few minutes off it used to hide Google's edits for good).
      if (gid && sent && !e.del && e.gupd != null && (gev[gid].gupd || 0) >= e.gupd) return;
      if (gid && (gev[gid].gupd || 0) >= (e.ts || 0)) return;   // Google already has this version (or newer)
      // Sent to Google, and a full read of Google made well after that doesn't have it (its calendar was readable and the time
      // is inside what was read): it was deleted in Google Calendar, so it's gone here too.
      if (!gid && e.gid && sent && !e.del && !(wide || e.rrule) && !(e.series && e.scope !== 'one') && goneFromGoogle(gev._meta, e)) { delete out[id]; return; }
      if (gid) delete out[gid];
      if (out[id] && (out[id].gupd || 0) >= (e.ts || 0)) return;
      if (wide) spread.push(e);
      if (e.del) { delete out[id]; return; }
      out[id] = e;
      if (e.rrule && !e.series) series.push(e);
    });
    spread.forEach(function (e) {
      // e.chg = the fields that edit really changed: only those reach the other events (no chg = every field, as before)
      var has = function (f) { return !e.chg || e.chg.indexOf(f) >= 0; };
      Object.keys(out).forEach(function (k) {
        var g = out[k], os = g.ostart || g.start;
        if (g === e || g.series !== e.series || (g.gupd || 0) >= (e.ts || 0) || (e.scope === 'following' && os < e.ostart)) return;
        if (e.del) { delete out[k]; return; }
        var c = {}; for (var f in g) c[f] = g[f];
        if (has('title')) c.title = e.title;
        if (has('desc')) c.desc = e.desc;
        // cwas = { to, from: [colors] }: a color changed everywhere it is used, so occurrences with another color keep theirs
        if (has('color') && !(e.cwas && e.cwas.to === e.color && e.cwas.from.indexOf(String(g.color || '').toLowerCase()) < 0)) c.color = e.color;
        if (has('cal')) c.cal = e.cal;
        if (has('time') && !e.allDay && !g.allDay) { c.start = os + (e.start - e.ostart); c.end = c.start + (e.end - e.start); }
        out[k] = c;
      });
    });
    series.forEach(function (e) {
      if (Array.isArray(e.ex) && e.ex.indexOf(e.start) >= 0) delete out[e.id];
      expandRule(e, 400).forEach(function (t) {
        if (t === e.start) return;
        var c = {}; for (var f in e) c[f] = e[f];
        c.id = e.id + '~' + dateKey(t); c.virt = e.id; c.start = t; c.end = t + (e.end - e.start);
        out[c.id] = c;
      });
    });
    return out;
  }

  // ---------- designated periods: events linked to a task, a habit or a project ----------
  // A Scaffold event carries link { k: 'todo' | 'habit' | 'project' | '' (unlinked), id, o (the first linked event's id) }.
  // Google's copies have no link: they find it through the Scaffold record by id, gid or series (the newest record wins).
  // sess holds each session (one occurrence): key o@YYYY-MM-DD → { done: when "End Session" was pressed, tasks: [task ids] (project sessions) }.
  function linkIndex(state) {
    var ix = {}, ev = state.events || {};
    ix['s:'] = state;   // for liveLink
    // Oldest change first, so a later change that only touched the link doesn't undo an earlier one of the mode.
    Object.keys(ev).sort(function (a, b) { return ((ev[a] && ev[a].ts) || 0) - ((ev[b] && ev[b].ts) || 0); }).forEach(function (id) {
      var e = ev[id];
      if (!e || e.del || (!e.link && e.mode == null)) return;
      var ownL = !e.chg || e.chg.indexOf('link') >= 0, ownM = !e.chg || e.chg.indexOf('mode') >= 0;
      var ent = { link: e.link || null, o: (e.link && e.link.o) || id, mode: e.mode, ts: e.ts || 0 };
      ix['i:' + id] = ent;
      // series-wide keys: only what this change really set (the rest stays what the series already had)
      function wide(key, base) {
        if (!ownL && !ownM) return;
        var b = base || { link: null, o: id, mode: undefined };
        ix[key] = { link: ownL ? ent.link : b.link, o: ownL ? ent.o : b.o, mode: ownM ? e.mode : b.mode, ts: ent.ts };
      }
      if (e.gid) ix['g:' + e.gid] = ent;   // for a split ("this and following") this is the new series: it has what its record has
      if (e.series && e.scope && e.scope !== 'one') wide('g:' + e.series, ix['g:' + e.series]);
    });
    carrySplits(state, ix, function (e) { return e.chg ? (e.chg.indexOf('link') >= 0 || e.chg.indexOf('mode') >= 0) : !!(e.link || e.mode != null); });
    return ix;
  }
  // A "this and following" change splits a repeating event: Google gives the new part its own id (e.gid), different from
  // the series it came from (e.series). When that change didn't carry its own link / mode / reminders (a drag doesn't),
  // the new part inherits the old part's, so it doesn't lose them from that day on (user, 2026-12-05). Splits of splits too.
  function carrySplits(state, ix, own) {
    var ev = state.events || {}, ids = Object.keys(ev);
    for (var pass = 0, moved = true; moved && pass < 10; pass++) {
      moved = false;
      ids.forEach(function (id) {
        var e = ev[id];
        if (!e || e.del || e.scope !== 'following' || !e.series || !e.gid || e.gid === e.series || own(e)) return;
        var from = ix['g:' + e.series];
        if (from && !ix['g:' + e.gid]) { ix['g:' + e.gid] = from; moved = true; }
      });
    }
  }
  // The settings entry (link / mode) of an event: its own record, its own Google id, or its repeating series.
  function entryOf(ix, e) { return ix['i:' + (e.virt || e.id)] || (e.gid && ix['g:' + e.gid]) || (e.series && ix['g:' + e.series]) || null; }
  // Favorites: a single that can be done again ("Do it again"). Its events up to then belong to the time it was finished: past holds
  // where they start from (link.o) and the project sessions it was in (session keys). They stay done and are no longer the task's.
  function isPast(todo, key) { return !!(todo && todo.past && key && todo.past.indexOf(key) >= 0); }
  // A single turned into a habit (or back) is a new record; the old one says which (to). Events linked to the old one follow it,
  // so changing the type never has to rewrite the events themselves.
  function liveLink(state, link) {
    for (var n = 0; link && n < 20; n++) {
      var m = link.k === 'todo' ? 'todos' : link.k === 'habit' ? 'tasks' : '', r = m && state && (state[m] || {})[link.id];
      if (!r || !r.del || !r.to || !r.to.id || isPast(r, link.o)) break;
      link = { k: r.to.k, id: r.to.id, o: link.o };
    }
    return link;
  }
  // A task and the events linked to it are a group: they share the task's description (or small tasks), reminders and restriction
  // mode, kept on the task's record. grp = it shares them; solo = where the events start from (link.o) that were linked before 0.9
  // and still have details of their own. A deleted task still answers, so its events keep what they had.
  function groupOf(state, link) {
    var l = link && liveLink(state, link), r = l && (l.k === 'todo' ? state.todos : l.k === 'habit' ? state.tasks : null);
    r = r && r[l.id];
    return r && r.grp && !isPast(r, l.o) && !(r.solo && l.o && r.solo.indexOf(l.o) >= 0) ? r : null;
  }
  // The shared text of an event of a group, for notifications (null: it isn't in one).
  function groupText(state, e, t) { var L = linkOf(linkIndex(state), e); return L && groupOf(state, L.link) ? taskText(state, L.link.id, t) : null; }
  function linkOf(ix, e) {
    var L = rawLinkOf(ix, e), to = L && liveLink(ix['s:'], L.link);
    return !L || to === L.link ? L : { link: to, o: L.o, mode: L.mode, ts: L.ts };
  }
  function rawLinkOf(ix, e) {
    var L = entryOf(ix, e);
    if (L && L.link && L.link.k) return L;
    // Last resort: the link stored on the Google event itself (extendedProperties), so it survives any loss of Scaffold's
    // own records (a series split, a record cleaned up, a new device) (user, 2026-12-06: events keep unlinking).
    if (!(L && L.link && L.link.k === '') && e.glink && e.glink.k) return { link: e.glink, o: e.glink.o || e.series || e.id, mode: e.gmode != null ? e.gmode : (L ? L.mode : undefined), ts: 0 };
    return null;
  }
  function sessKey(L, e) { return L.o + '@' + dateKey(e.ostart || e.start); }
  // A time block counts as done once its task / habit is done for the cycle the block falls in (undoing that undoes this too).
  function linkDone(state, link, t) {
    if (!link || !link.id || (link.k !== 'todo' && link.k !== 'habit')) return false;
    if (link.k === 'todo' && isPast((state.todos || {})[link.id], link.o)) return true;
    return doneAt(state, link.id, t);
  }
  // The time blocks of one task / habit / project between from and to, soonest first. A task also gets the project
  // sessions it was given. Each: { e (the event), key (its session key), start, end, done (session ended), via ('project' or '') }.
  function blocksFor(state, k, id, from, to) {
    var ix = linkIndex(state), evs = eventsFor(state), sess = state.sess || {}, out = [], pid = projOf(state, k, id);
    Object.keys(evs).forEach(function (eid) {
      var e = evs[eid];
      if (!e || e.del || e.start >= to || (e.end || e.start) <= from) return;
      var L = linkOf(ix, e); if (!L) return;
      var key = sessKey(L, e), s = sess[key], via = '', rec = k === 'todo' ? (state.todos || {})[id] : null;
      if (isPast(rec, L.o) || isPast(rec, key)) return;
      if (L.link.k !== k || L.link.id !== id) {
        if (!(L.link.k === 'project' && L.link.id === pid && s && (s.tasks || []).indexOf(id) >= 0)) return;
        via = 'project';
      }
      out.push({ e: e, link: L.link, key: key, start: e.start, end: e.end || e.start, done: !!(s && s.done) || linkDone(state, L.link, e.start), via: via });
    });
    out.sort(function (a, b) { return a.start - b.start; });
    return out;
  }
  // Every linked block between from and to (for the calendar and the Today session card).
  function linkedBlocks(state, from, to) {
    var ix = linkIndex(state), evs = eventsFor(state), sess = state.sess || {}, out = [];
    Object.keys(evs).forEach(function (eid) {
      var e = evs[eid];
      if (!e || e.del || e.start >= to || (e.end || e.start) <= from) return;
      var L = linkOf(ix, e); if (!L) return;
      var key = sessKey(L, e), s = sess[key];
      out.push({ e: e, link: L.link, key: key, start: e.start, end: e.end || e.start, done: !!(s && s.done) || linkDone(state, L.link, e.start), tasks: (s && s.tasks) || [] });
    });
    out.sort(function (a, b) { return a.start - b.start; });
    return out;
  }

  // ---------- restriction modes ----------
  // modes: { name, emoji, color, list: 'black' (block the listed) | 'white' (block all but the listed), dev: { deviceId: { apps: [ids], sites: [domains] } } }.
  // Full Lock is built in: a white list with nothing on it. Only one mode runs at a time: a deadline lock's mode (lockMode, Full Lock
  // by default) wins; otherwise the newest of the hand-picked mode (cfg.modeOn { mode, at, until (0 = until turned off) }) and the
  // running events with a mode. When the newest ends, the one it replaced comes back. Unblockable apps / sites per device: cfg.unblock.
  var FULL_LOCK = { id: 'full', name: 'Full Lock', emoji: '🔒', color: '#ff7a90', list: 'white', dev: {}, builtin: true };
  function modeById(state, id) { if (id === 'full') return FULL_LOCK; var m = id && (state.modes || {})[id]; return m && !m.del ? m : null; }
  function modeOfRec(ix, e) {
    var Lg = linkOf(ix, e), g = Lg && ix['s:'] && groupOf(ix['s:'], Lg.link); if (g) return g.mode || '';
    if (e.mode != null) return e.mode;
    var L = entryOf(ix, e);
    if (L && L.mode != null) return L.mode || '';
    return e.gmode || '';   // stored on the Google event itself
  }
  // Events running at `now` that turn on a mode. Scaffold's own records count until Google has them; Google's copies find their
  // mode through those records (by id, gid or series), like links do.
  // since: those that started after it instead, over or not.
  function modeEvents(state, now, since) {
    var hit = function (a, b) { return a <= now && (since == null ? now < b : a > since); };
    var ix = linkIndex(state), out = [], gev = state.gev || {}, local = state.events || {}, mine = {};
    Object.keys(local).forEach(function (id) {
      var e = local[id];
      if (!e || (e.synced && e.synced >= (e.ts || 0))) return;
      mine['i:' + id] = 1; if (e.gid) mine['g:' + e.gid] = 1;
      if (e.del) return;
      var len = (e.end || e.start) - e.start, m = modeOfRec(ix, e);
      if (!m) return;
      (e.rrule && !e.series ? expandRule(e, 400) : [e.start]).forEach(function (t) { if (hit(t, t + len)) out.push({ id: id, start: t, end: t + len, mode: m, title: e.title || '' }); });
    });
    Object.keys(gev).forEach(function (id) {
      var g = gev[id];
      if (id.charAt(0) === '_' || !g || mine['i:' + id] || (g.gid && mine['g:' + g.gid])) return;
      if (hit(g.start, g.end || g.start)) { var m = modeOfRec(ix, g); if (m) out.push({ id: id, start: g.start, end: g.end, mode: m, title: g.title || '' }); }
    });
    return out;
  }
  // ---------- event reminders ----------
  // rem: [{ m: minutes before the start (0 = when it starts), push: 'nudge' (notification) | 'nag' (pop-up) }] on Scaffold's own
  // event record; never sent to Google. Google's copies find them through the newest record that has rem (by id, gid or series),
  // like modes do; repeating events get them on every occurrence. rem: [] = reminders removed.
  function remIndex(state) {
    var ix = {}, ev = state.events || {};
    function put(k, e) { if (!ix[k] || (ix[k].ts || 0) < (e.ts || 0)) ix[k] = e; }
    Object.keys(ev).forEach(function (id) {
      var e = ev[id];
      if (!e || e.del || !e.rem) return;
      var own = !e.chg || e.chg.indexOf('rem') >= 0;
      put('i:' + id, e);
      if (e.gid) put('g:' + e.gid, e);
      if (own && e.series && e.scope && e.scope !== 'one') put('g:' + e.series, e);
    });
    carrySplits(state, ix, function (e) { return e.chg ? e.chg.indexOf('rem') >= 0 : !!e.rem; });
    return ix;
  }
  function remOf(ix, e, id) {
    if (e.rem) return e.rem;
    var L = ix['i:' + (e.virt || id)] || (e.gid && ix['g:' + e.gid]) || (e.series && ix['g:' + e.series]);
    return L ? L.rem : (e.grem || []);   // grem: stored on the Google event itself
  }
  // "All events start with a nag" (user, 2026-12-25; cfg.evstart, on unless switched off): an event has a Nag at its start without anything
  // being kept on it. Not all-day events, nothing before the day this came, not calendars that are hidden. Removing it from an event is kept
  // in marks, never on the event (so nothing goes to Google): 'nst:i:'+id for one event, 'nst:g:'+series for a repeating one, with rules
  // [{ from, off, at }]: the last rule from <= start counts. Of the two, the one set last wins.
  var NAG_FROM = '2026-12-25';
  function startNagOn(state) { var c = (state.cfg || {}).evstart; return !(c && !c.del && c.on === false); }
  function nstRules(state, series) {
    var m = state.marks || {}, ok = function (k) { var r = m['nst:g:' + k]; return r && !r.del && r.rules ? r.rules : null; }, r = ok(series), ev = state.events || {};
    // Google calls the new part of a split series <old id>_R<date>; one made here before Google had it is known by its own record.
    for (var s = series, n = 0; !r && n < 10; n++) {
      var up = s.replace(/_R\d{8}(T\d{6}Z?)?$/, ''), from = '';
      if (up === s) Object.keys(ev).some(function (id) {
        var e = ev[id]; if (!e || e.del || e.gid !== s) return false;
        if (e.rrule && !e.series) { var o = m['nst:i:' + id]; if (o && !o.del) r = [{ from: 0, off: !!o.off, at: o.at || 0 }]; return !!r; }
        if (e.scope === 'following' && e.series && e.series !== s) { from = e.series; return true; }
        return false;
      });
      if (r) return r;
      s = up !== s ? up : from; if (!s) return null;
      r = ok(s);
    }
    return r;
  }
  function startNagOff(state, e, id, st) {
    var o = (state.marks || {})['nst:i:' + (e.virt || id)], off = !!(o && !o.del && o.off), at0 = o && !o.del ? o.at || 0 : -1;
    var best = null; if (e.series) (nstRules(state, e.series) || []).forEach(function (r) { if (r.from <= st && (!best || r.from >= best.from)) best = r; });
    return best && (best.at || 0) > at0 ? !!best.off : off;
  }
  // rs: the event's own reminders that count from its start. One at the start already: that one is enough.
  function startNag(state, e, id, st, rs) {
    if (e.allDay || !startNagOn(state) || dateKey(st) < NAG_FROM || (rs || []).some(function (r) { return !(+r.m > 0); })) return false;
    var c = e.cal && (state.marks || {})['cal:' + e.cal]; if (c && !c.del && c.hidden) return false;
    return !startNagOff(state, e, id, st);
  }
  // Removes the automatic Nag from an event, or gives it back. scope (repeating events): 'one' | 'following' | 'all'.
  function opStartNag(state, e, off, scope, by, now) {
    if (!e.series || scope === 'one') return opPut('marks', { id: 'nst:i:' + (e.virt || e.id), off: !!off, at: now }, by, now);
    var from = scope === 'following' ? e.start : 0, rules = (from && nstRules(state, e.series) || []).filter(function (r) { return r.from < from; });
    return opPut('marks', { id: 'nst:g:' + e.series, rules: rules.concat([{ from: from, off: !!off, at: now }]) }, by, now);
  }
  // Marks that hang on a record Scaffold may clean up later get one under the series' own name.
  function moveStartNags(state, by, now) {
    var ev = state.events || {}, m = state.marks || {}, p = null, some = Object.keys(m).some(function (k) { return k.indexOf('nst:') === 0; });
    if (some) Object.keys(ev).forEach(function (id) {
      var e = ev[id]; if (!e || e.del || !e.gid || m['nst:g:' + e.gid] || !((e.rrule && !e.series) || (e.scope === 'following' && e.series && e.series !== e.gid))) return;
      var r = nstRules(state, e.gid); if (r) (p = p || { marks: {} }).marks['nst:g:' + e.gid] = opPut('marks', { id: 'nst:g:' + e.gid, rules: r }, by, now).marks['nst:g:' + e.gid];
    });
    return p;
  }
  // Every reminder moment in (lo, hi]: { id, start, end, at, m, popup, title, allDay }. Scaffold's records count until this
  // device has read Google after they were pushed; Google's copies count otherwise.
  function remHits(state, lo, hi) {
    var ix = remIndex(state), lx = linkIndex(state), out = [], gev = state.gev || {}, local = state.events || {}, mine = {};
    var gat = (gev._meta && gev._meta.at) || 0;
    function add(id, e, starts) {
      var L = linkOf(lx, e), g = L && groupOf(state, L.link), len = (e.end || e.start) - e.start;
      var rs = g ? (g.rem || []).filter(function (r) { return r.at === 'start'; }) : remOf(ix, e, id);   // linked: the task's reminders that count from the event's start
      starts.forEach(function (st) {
        if (st > lo && st <= hi && startNag(state, e, id, st, rs)) {   // the automatic one
          var lk = L && (L.link.k === 'todo' || L.link.k === 'habit') ? L.link : null;
          if (!(lk && linkDone(state, lk, st))) out.push({ id: id, start: st, end: st + len, at: st, m: 0, popup: true, title: e.title || '', allDay: false, auto: lk ? lk.k + ':' + lk.id : 'event' });
        }
        if (!rs) return;
        rs.forEach(function (r) {
          var m = Math.max(0, +r.m || 0), t = st - m * MIN;
          if (t > lo && t <= hi && !(g && doneAt(state, L.link.id, st))) out.push({ id: id, start: st, end: st + len, at: t, m: m, popup: r.push === 'nag', title: e.title || '', allDay: !!e.allDay });
        });
      });
    }
    Object.keys(local).forEach(function (id) {
      var e = local[id];
      if (!e || (e.synced && e.synced >= (e.ts || 0) && (!e.pushed || gat >= e.pushed))) return;
      mine['i:' + id] = 1; if (e.gid) mine['g:' + e.gid] = 1;
      if (e.del) return;
      add(id, e, e.rrule && !e.series ? expandRule(e, 400) : [e.start]);
    });
    Object.keys(gev).forEach(function (id) {
      var g = gev[id];
      if (id.charAt(0) === '_' || !g || mine['i:' + id] || (g.gid && mine['g:' + g.gid])) return;
      add(id, g, [g.start]);
    });
    return out;
  }
  // ---------- "In Advance" reminders of habits and tasks: rem = [{ m: minutes before the deadline, push }], like events. at: 'start' =
  // before the start of its linked events instead (each event once) ----------
  // The deadline of a habit / task on day D: { key: the period's key, due } or null (no deadline that day).
  function dueOnDay(state, kind, id, D) {
    var t = ((kind === 'habit' ? state.tasks : state.todos) || {})[id], d = fromKey(D), p = null;
    if (!t || !hasDue(t, kind)) return null;
    if (kind === 'habit') p = habitPeriod(t, d, state);
    else if (todoActive(t) && ((t.repeat || 'none') === 'none' || D >= (t.from || '0000-00-00'))) p = (t.repeat || 'none') === 'none' && t.date !== D ? null : periodOf(t, d);
    if (!p || p.deadline !== D) return null;
    var c = kind === 'habit' ? boxTick(state, t, id, p) : (state.comps || {})[compKey(id, p.key)];
    return { key: compKey(id, p.key), done: !!(c && !c.undone), due: timing(t, kind, p, d, state).due };
  }
  // Every In Advance reminder in (lo, hi] of a habit / task that isn't done yet. ref = its id, start = end = the deadline.
  function dueHits(state, lo, hi) {
    var out = [];
    [['habit', state.tasks], ['todo', state.todos]].forEach(function (g) {
      Object.keys(g[1] || {}).forEach(function (id) {
        var t = g[1][id]; if (!t || t.del || !t.rem || !t.rem.length || !hasDue(t, g[0])) return;
        t.rem.forEach(function (r) {
          if (r.at === 'start') return;   // counts from the start of its events (remHits)
          var m = Math.max(0, +r.m || 0), last = dateKey(hi + m * MIN);
          // a deadline at the end of an event can fall after midnight: it belongs to the day the event starts
          for (var d = addDays(lo + m * MIN, t.dueMode === 'event' ? -1 : 0); dateKey(d) <= last; d = addDays(d, 1)) {
            var x = dueOnDay(state, g[0], id, dateKey(d)), at0 = x ? x.due - m * MIN : 0;
            if (x && at0 > lo && at0 <= hi && !x.done) out.push({ id: g[0] + ':' + id, kind: g[0], ref: id, icon: t.emoji || '⏰', start: x.due, end: x.due, at: at0, m: m, popup: r.push === 'nag', title: t.title || '', allDay: false });
          }
        });
      });
    });
    return out;
  }
  // Event reminders and In Advance reminders due in (from, to]: one per occurrence (a pop-up if any of its due reminders is a Nag). Stale ones
  // (over 30 min old) are skipped; nothing while Scaffold is stopped. key = id@start (the pop-up's address).
  function eventReminders(state, from, to) {
    if (state.pause && state.pause.on) return [];
    var by = {}, out = [];
    from = Math.max(from, to - 30 * MIN);
    var dh = dueHits(state, from, to), rec = {};
    var hits = remHits(state, from, to), autos = hits.some(function (h) { return h.auto && h.auto !== 'event'; });
    if (dh.length || autos) dueReminders(state, from, to).forEach(function (x) { rec[x.item.type + ':' + x.id] = x.popup ? 2 : 1; });
    dh = dh.filter(function (h) { return (rec[h.id] || 0) < (h.popup ? 2 : 1); });   // the item's Recurrent reminder goes off right now too: one is enough
    // the event's task pops up by itself right now: no second one for its event
    if (autos) hits = hits.filter(function (h) { return !h.auto || h.auto === 'event' || !(rec[h.auto] === 2 || dh.some(function (d) { return d.id === h.auto && d.popup; })); });
    hits.concat(dh).forEach(function (h) {
      var k = h.id + '@' + h.start, o = by[k];
      if (!o) { h.key = k; by[k] = h; out.push(h); return; }
      if (h.popup) o.popup = true;
      if (h.at > o.at) { o.at = h.at; o.m = h.m; }
    });
    out.sort(function (a, b) { return a.at - b.at || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0); });
    return out;
  }
  // The next event reminder after now (within a day; 0 = none), for devices that sleep until their next alarm.
  function nextEventReminder(state, now) {
    if (state.pause && state.pause.on) return 0;
    var best = 0;
    remHits(state, now, now + DAY).concat(dueHits(state, now, now + DAY)).forEach(function (h) { if (!best || h.at < best) best = h.at; });
    return best;
  }
  // When the pop-up `key` (id@start) last had a reason to show: closing an earlier one ("in 15 min") doesn't close the one at the start.
  function lastEventReminder(state, key, now) {
    var best = 0, kind = /^(habit|todo):/.test(key), from = now - 8 * DAY;
    (kind ? dueHits(state, from, now) : remHits(state, from, now)).forEach(function (h) { if (h.id + '@' + h.start === key && h.popup && h.at > best) best = h.at; });
    return best;
  }
  // "When it starts" pop-ups don't stack: the one of an event is over once a later event's has gone off (seen or not). Events that start
  // together each keep theirs; reminders sent before the start, all-day events and habits / tasks are left as they are.
  function startPopOver(state, key, now) {
    if (/^(habit|todo):/.test(key)) return false;
    var st = +key.slice(key.lastIndexOf('@') + 1);
    if (!st || lastEventReminder(state, key, now) !== st) return false;
    return remHits(state, st, now).some(function (h) { return h.popup && !h.m && !h.allDay; });
  }
  function remLead(m) {
    m = +m || 0;
    if (!m) return '';
    if (m % 1440 === 0) return m / 1440 + (m === 1440 ? ' day' : ' days');
    if (m % 60 === 0) return m / 60 + (m === 60 ? ' hour' : ' hours');
    return m + ' min';
  }
  // "Starts in 15 min · 10:00–11:00", "Starting now · 10:00–11:00", "Starts in 1 day · All day".
  function remWhen(h) {
    if (h.kind) return (h.m ? 'Due in ' + remLead(h.m) : 'Due now') + ' · ' + hhmm(h.start);
    var span = h.allDay ? 'All day' : hhmm(h.start) + '–' + hhmm(h.end);
    return (h.m ? 'Starts in ' + remLead(h.m) : h.allDay ? 'Today' : 'Starting now') + ' · ' + span;
  }

  // The mode running now: { mode, src: 'lock' | 'event' | 'task' (a complex task started by hand) | 'manual', start, until (0 = no set end), item / event, title } or null.
  function activeMode(state, now, r) {
    if ((state.pause && state.pause.on) || !strictOn(state)) return null;
    r = r || compute(state, now);
    if (r.lock) return { mode: modeById(state, r.lock.task.lockMode || 'full') || FULL_LOCK, src: 'lock', start: r.lock.due, until: 0, item: r.lock.id, title: r.lock.task.title || '' };
    var best = null;
    function cand(c) { if (!best || c.start > best.start || (c.start === best.start && (c.src === 'event' && best.src !== 'event' || (c.src === best.src && (c.event || '') > (best.event || ''))))) best = c; }
    var mo = (state.cfg || {}).modeOn;
    if (mo && !mo.del && mo.mode && (!mo.until || mo.until > now) && (mo.at || 0) <= now) { var mm = modeById(state, mo.mode); if (mm) cand({ mode: mm, src: 'manual', start: mo.at || 0, until: mo.until || 0, title: '' }); }
    startModes(state, now, r).forEach(function (s) { var m = modeById(state, s.mode); if (m) cand({ mode: m, src: 'task', start: s.at, until: 0, item: s.id, title: s.title }); });
    modeEvents(state, now).forEach(function (e) { var m = modeById(state, e.mode); if (m) cand({ mode: m, src: 'event', start: e.start, until: e.end, event: e.id, title: e.title }); });
    return best;
  }
  // Why a mode or a lock is on, for everything that shows one (user, 2026-12-24: every pop-up says which event or element triggers it).
  // It only explains: activeMode decides. say = line without the name. [{ src, id, what, emoji, title, color, line, say, ends, short, until, start, mode, dev }]: the first
  // one is in force, the others are on too and take over when it ends. null = no mode. me: this device's id.
  var MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function whenSay(t, now) {   // 16:00 · midnight · tomorrow, 02:00 · Dec 25, 16:00
    if (t === midnightAfter(now)) return 'midnight';
    var d = new Date(t); return (dateKey(t) === dateKey(now) ? '' : dateKey(t) === dateKey(midnightAfter(now)) ? 'tomorrow, ' : MON3[d.getMonth()] + ' ' + d.getDate() + ', ') + hhmm(t);
  }
  function whenAt(t, now) { var s = whenSay(t, now), i = s.indexOf(', '); return i < 0 ? 'at ' + s : (s.charAt(0) === 't' ? '' : 'on ') + s.slice(0, i) + ' at ' + s.slice(i + 2); }   // at 16:00 · tomorrow at 02:00 · on Dec 25 at 16:00
  function whyMode(state, now, r, me) {
    r = r || compute(state, now);
    var a = activeMode(state, now, r); if (!a) return null;
    var rest = [];
    try {
      r.items.forEach(function (i) { if (i.locked && !(a.src === 'lock' && i.id === a.item)) rest.push({ src: 'lock', item: i.id, title: i.task.title, start: i.due, until: 0, mode: modeById(state, i.task.lockMode || 'full') || FULL_LOCK }); });
      var more = [], mo = (state.cfg || {}).modeOn;
      if (mo && !mo.del && mo.mode && (!mo.until || mo.until > now) && (mo.at || 0) <= now) more.push({ src: 'manual', start: mo.at || 0, until: mo.until || 0, title: '', mode: modeById(state, mo.mode) });
      startModes(state, now, r).forEach(function (s) { more.push({ src: 'task', item: s.id, title: s.title, start: s.at, until: 0, mode: modeById(state, s.mode) }); });
      modeEvents(state, now).forEach(function (e) { more.push({ src: 'event', event: e.id, title: e.title, start: e.start, until: e.end, mode: modeById(state, e.mode) }); });
      rest = rest.concat(more.filter(function (c) { return c.mode && !(c.src === a.src && c.start === a.start && (c.item || c.event || '') === (a.item || a.event || '')); }).sort(function (x, y) { return y.start - x.start; }));
    } catch (e) { rest = []; }
    return [a].concat(rest).map(function (c) {
      try { return whySay(state, now, c, me); }
      catch (e) { return { src: c.src, id: '', what: 'Mode', emoji: '🛡️', title: c.title || 'Unknown', color: '', line: 'Scaffold can’t tell what turned it on', say: 'Scaffold can’t tell what turned it on', ends: 'Stop all ends it', short: 'Scaffold can’t tell what turned it on', until: 0, start: c.start || 0, mode: c.mode, dev: '' }; }
    });
  }
  function whySay(state, now, c, me) {
    var o = { src: c.src, id: c.item || c.event || '', start: c.start || 0, until: c.until || 0, mode: c.mode, dev: '' };
    var habit = (state.tasks || {})[o.id], t = c.src === 'event' ? null : habit || (state.todos || {})[o.id], by = '', q = function (s) { return '“' + s + '”'; };
    if (c.src === 'lock' || c.src === 'task') {
      var many = !!(t && stepsOf(t)); o.what = (many ? 'Complex ' : '') + (habit ? 'habit' : 'task'); o.what = o.what.charAt(0).toUpperCase() + o.what.slice(1);
      o.title = String(c.title || '').trim() || o.what + ' with no name'; o.emoji = t && t.emoji || (habit ? '🔁' : '✅'); o.color = t && t.color || '';
      var end = many ? 'every small task is checked' : 'it is done', low = o.what.toLowerCase();
      if (c.src === 'lock') { o.line = 'Your ' + low + ' ' + q(o.title) + ' passed its deadline (' + whenSay(c.start, now) + ')'; o.say = 'Passed its deadline (' + whenSay(c.start, now) + ')'; o.short = o.what + ' ' + q(o.title) + ' passed its deadline (' + whenSay(c.start, now) + ')'; }
      else { by = ((state.steps || {})[startKey(o.id)] || {}).by; o.line = 'You started your ' + low + ' ' + q(o.title) + ' ' + whenAt(c.start, now); o.say = 'Started ' + whenAt(c.start, now); o.short = o.what + ' ' + q(o.title) + ', until ' + end; }
      o.ends = 'Ends when ' + end;
    } else if (c.src === 'event') {
      o.what = 'Event'; o.title = String(c.title || '').trim() || 'Event with no name'; o.emoji = '📅';
      var ev = (state.events || {})[o.id] || (state.gev || {})[o.id]; o.color = ev && /^#/.test(ev.color || '') ? ev.color : '';
      o.line = 'Your event ' + q(o.title) + ' is on until ' + whenSay(c.until, now); o.say = 'Started ' + whenAt(c.start, now); o.ends = 'Ends ' + whenAt(c.until, now); o.short = 'Event ' + q(o.title) + ', until ' + whenSay(c.until, now);
    } else {
      o.what = 'By hand'; o.title = 'Turned on by hand'; o.emoji = '✋'; o.color = c.mode.color || ''; by = ((state.cfg || {}).modeOn || {}).by;
      o.line = o.say = 'You started it by hand ' + whenAt(c.start, now); o.ends = c.until ? 'Ends ' + whenAt(c.until, now) : 'Ends when you turn it off'; o.short = 'Turned on by hand, until ' + (c.until ? whenSay(c.until, now) : 'you turn it off');
    }
    var d = by && me && by !== me && (state.devs || {})[by]; if (d && d.name) { o.dev = d.name; o.line += ' from ' + d.name; o.say += ' from ' + d.name; }
    return o;
  }
  function unblockOf(state, dev) { var u = (state.cfg || {}).unblock; return u && !u.del && u.dev && u.dev[dev] ? u.dev[dev] : null; }   // null: not set yet, the device's preset applies
  function modeList(mode, dev) { var d = (mode && mode.dev || {})[dev] || {}; return { apps: d.apps || [], sites: d.sites || [] }; }
  // preset: this device's default unblockables { apps, sites }, used until the user sets the list.
  function appBlocked(state, act, dev, app, preset) {
    if (!act || !app) return false;
    var u = unblockOf(state, dev) || preset || {};
    if ((u.apps || []).indexOf(app) >= 0) return false;
    var listed = modeList(act.mode, dev).apps.indexOf(app) >= 0;
    return act.mode.list === 'white' ? !listed : listed;
  }
  // Websites (computers): new tabs, the browser's own pages and search always work; only actual websites are blocked.
  function parseUrl(text) {
    var t = String(text || '').trim();
    if (!t) return { host: '', path: '/' };
    var m = /^([a-z][a-z0-9+.-]*):\/\/([^\/?#]*)([^?#]*)/i.exec(t);
    if (!m) { if (/^[a-z]+:/i.test(t) && !/^[\w.-]+:\d/.test(t)) return { host: '', path: '/', internal: true }; m = /^()([^\/?#\s]*)([^?#\s]*)/.exec(t); if (!m || m[2].indexOf('.') < 0) return { host: '', path: '/', internal: true }; }
    var scheme = (m[1] || 'https').toLowerCase();
    if (scheme !== 'http' && scheme !== 'https') return { host: '', path: '/', internal: true };
    return { host: m[2].toLowerCase().replace(/^.*@/, '').replace(/:\d+$/, '').replace(/^www\./, ''), path: m[3] || '/' };
  }
  function isSearch(u) {
    var h = u.host, p = u.path;
    if (/^google\.[a-z.]+$/.test(h)) return /^\/(search|webhp)?\/?$/.test(p);
    if (h === 'bing.com' || h === 'ecosia.org' || h === 'yandex.com' || h === 'yandex.ru') return /^\/(search)?\/?$/.test(p);
    return h === 'duckduckgo.com' || h === 'search.brave.com' || h === 'search.yahoo.com' || h === 'startpage.com';
  }
  function siteMatch(host, list) {
    return list.some(function (s) { var x = parseUrl(s).host || String(s).toLowerCase().trim(); return x && (host === x || host.slice(-x.length - 1) === '.' + x); });
  }
  function siteBlocked(state, act, dev, url, preset) {
    if (!act) return false;
    var u = parseUrl(url);
    if (!u.host || isSearch(u)) return false;
    var ub = unblockOf(state, dev) || preset || {};
    if (siteMatch(u.host, ub.sites || [])) return false;
    var listed = siteMatch(u.host, modeList(act.mode, dev).sites);
    return act.mode.list === 'white' ? !listed : listed;
  }

  // Repeat rules (Google's RRULE). The simple ones Scaffold can edit: daily, weekly on days, monthly, yearly; ends by count or date.
  var RDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  function parseRule(text) {
    var m = /(?:^|\n)RRULE:([^\n]*)/.exec(text || ''); if (!m) return null;
    var o = {}; m[1].split(';').forEach(function (p) { var kv = p.split('='); o[kv[0]] = kv[1] || ''; });
    var r = { freq: (o.FREQ || '').toLowerCase(), days: o.BYDAY ? o.BYDAY.split(',').map(function (d) { return RDAYS.indexOf(d); }) : [], count: o.COUNT ? +o.COUNT : 0, until: '' };
    if (o.UNTIL) {
      var u = o.UNTIL;
      if (u.length > 8) { r.untilMs = Date.UTC(+u.slice(0, 4), +u.slice(4, 6) - 1, +u.slice(6, 8), +u.slice(9, 11), +u.slice(11, 13), +u.slice(13, 15)); r.until = dateKey(r.untilMs); }
      else r.until = u.slice(0, 4) + '-' + u.slice(4, 6) + '-' + u.slice(6, 8);
    }
    r.simple = ['daily', 'weekly', 'monthly', 'yearly'].indexOf(r.freq) >= 0 && (!o.INTERVAL || o.INTERVAL === '1') && (r.freq === 'weekly' || !o.BYDAY) &&
      r.days.every(function (d) { return d >= 0; }) && Object.keys(o).every(function (k) { return ['FREQ', 'BYDAY', 'COUNT', 'UNTIL', 'INTERVAL', 'WKST'].indexOf(k) >= 0; });
    return r;
  }
  // r: { freq, days (weekly, 0=Sun), count, until (YYYY-MM-DD, last day included) }
  function buildRule(r, allDay) {
    if (!r || !r.freq) return '';
    var s = 'RRULE:FREQ=' + r.freq.toUpperCase();
    if (r.freq === 'weekly' && r.days && r.days.length) s += ';BYDAY=' + r.days.slice().sort().map(function (d) { return RDAYS[d]; }).join(',');
    if (r.count) s += ';COUNT=' + r.count;
    else if (r.until) {
      if (allDay) s += ';UNTIL=' + r.until.replace(/-/g, '');
      else { var u = new Date(at(fromKey(r.until), '23:59') + 59000); s += ';UNTIL=' + u.getUTCFullYear() + pad(u.getUTCMonth() + 1) + pad(u.getUTCDate()) + 'T' + pad(u.getUTCHours()) + pad(u.getUTCMinutes()) + pad(u.getUTCSeconds()) + 'Z'; }
    }
    return s;
  }
  // Start times of the first occurrences (at most max) of event e with e.rrule. e.ex = starts taken out one by one (a
  // template replaced that day before Google had the series); they still count for COUNT.
  function expandRule(e, max) {
    var out = ruleStarts(e, max);
    return Array.isArray(e.ex) && e.ex.length ? out.filter(function (t) { return e.ex.indexOf(t) < 0; }) : out;
  }
  function ruleStarts(e, max) {
    var r = parseRule(e.rrule), out = [], hm = hhmm(e.start), d0 = new Date(e.start);
    if (!r || !r.simple) return [e.start];
    for (var i = 0; i < 800 && out.length < max; i++) {
      var day = addDays(e.start, i), dd = new Date(day), ok;
      if (r.freq === 'daily') ok = true;
      else if (r.freq === 'weekly') ok = r.days.length ? r.days.indexOf(dd.getDay()) >= 0 : dd.getDay() === d0.getDay();
      else if (r.freq === 'monthly') ok = dd.getDate() === d0.getDate();
      else ok = dd.getDate() === d0.getDate() && dd.getMonth() === d0.getMonth();
      if (!ok) continue;
      var t = e.allDay ? at(day, '00:00') : at(day, hm);
      if (r.untilMs ? t > r.untilMs : r.until && dateKey(day) > r.until) break;
      out.push(t);
      if (r.count && out.length >= r.count) break;
    }
    return out;
  }
  // ---------- templates (0.8) ----------
  // A template is a cfg record 'tpl:…': { name, emoji, color, kind: 'day' | 'chain', items }.
  // day: n + unit ('days' | 'weeks' | 'months'), lock (weeks: Sunday's events only land on Sundays…); items { i, d (day of the
  //   template, from 0), a, b (minutes from midnight; b can pass 1440), allDay } + the event's own fields.
  // chain: items { i, len (minutes) } one after the other, no fixed hours.
  // Applying leaves one cfg record per day ('tday:YYYY-MM-DD' { tpl, from, key, ev }) or per chain ('tch:…' { tpl, start, ev });
  // ev = { item: { e: event id, s: what it looked like } }, so a later edit of the template reaches the days still to come.
  function tplDays(t) { return Math.max(1, +t.n || 1) * (t.unit === 'months' ? 31 : t.unit === 'weeks' ? 7 : 1); }
  function addMonths(key, k) {
    var d = new Date(fromKey(key)), y = d.getFullYear(), m = d.getMonth() + k, last = new Date(y, m + 1, 0).getDate();
    return dateKey(new Date(y, m, Math.min(d.getDate(), last), 12).getTime());
  }
  // Which day of the template lands on `key` when it is applied from `from` on (it starts over when the range is longer).
  function tplIndex(t, from, key) {
    var off = daysBetween(fromKey(from), fromKey(key)), n = Math.max(1, +t.n || 1);
    if (t.unit === 'months') { var k = 0; while (addMonths(from, k + 1) <= key) k++; return 31 * (k % n) + daysBetween(fromKey(addMonths(from, k)), fromKey(key)); }   // a month at a time: a shorter month cuts the end
    if (t.unit === 'weeks' && t.lock) return (new Date(fromKey(from)).getDay() + off) % (7 * n);
    return off % tplDays(t);
  }
  function minuteOf(key, m) { return at(addDays(fromKey(key), Math.floor(m / 1440)), pad(Math.floor((m % 1440) / 60)) + ':' + pad(m % 60)); }
  function byStart(x, y) { return x.start - y.start || x.end - y.end; }
  // The template's events for one day: [{ item, start, end }]
  function tplEvents(t, from, key) {
    var d = tplIndex(t, from, key);
    return (t.items || []).filter(function (x) { return (x.d || 0) === d; }).map(function (x) { return x.allDay ? { item: x, start: minuteOf(key, 0), end: minuteOf(key, 1440) } : { item: x, start: minuteOf(key, x.a), end: minuteOf(key, x.b) }; }).sort(byStart);
  }
  function chainEvents(t, start) { var s = start; return (t.items || []).map(function (x) { var e = { item: x, start: s, end: s + Math.max(1, +x.len || 1) * MIN }; s = e.end; return e; }); }
  // What applying takes away. win = { days: [keys] } (whole days: the events that start on them; one running in from the night
  // before stays) or { from, to } (a chain: an event only partly inside keeps the part outside). can(e): templates may replace it.
  // → { del: [ids], cut: [{ id, parts: [[start, end], …] }], stay: [ids] (in the way, but not replaceable) }
  function tplSweep(evs, win, can) {
    var out = { del: [], cut: [], stay: [] }, on = {};
    (win.days || []).forEach(function (k) { on[k] = 1; });
    Object.keys(evs).forEach(function (id) {
      var e = evs[id]; if (!e || e.del) return;
      var end = e.end || e.start, wide = e.allDay ? end - e.start > DAY * 1.5 : end - e.start >= DAY;
      if (win.days) {
        if (wide) { for (var t = e.start; t < end; t = addDays(t, 1)) if (!on[dateKey(t)]) return; }   // several days, not all of them picked: it stays
        else if (!on[dateKey(e.start)]) return;
        (can(e) ? out.del : out.stay).push(id);
      } else {
        if (e.allDay || wide || e.start >= win.to || end <= win.from) return;
        if (!can(e)) return out.stay.push(id);
        var parts = []; if (e.start < win.from) parts.push([e.start, win.from]); if (end > win.to) parts.push([win.to, end]);
        if (parts.length) out.cut.push({ id: id, parts: parts }); else out.del.push(id);
      }
    });
    return out;
  }
  function tplSig(e) { return JSON.stringify([e.title || '', !!e.allDay, e.start, e.end]); }
  // An edited template on something it was applied to (run). Left alone: what already started, and what was changed or deleted by hand.
  // → { put: [{ e: event id, w: wanted, was: old item (null = a new event) }], del: [ids], ev: the run's new ev }
  function tplUpdate(old, nu, run, evs, now, newId) {
    var want = function (t) { var m = {}; (run.start ? chainEvents(t, run.start) : tplEvents(t, run.from, run.key)).forEach(function (w) { m[w.item.i] = w; }); return m; };
    var W = want(nu), O = want(old), out = { put: [], del: [], ev: {} };
    Object.keys(run.ev || {}).forEach(function (i) {
      var r = run.ev[i], cur = evs[r.e], w = W[i], o = O[i];
      out.ev[i] = r;
      if (!cur || cur.start <= now || tplSig(cur) !== r.s) return;
      if (!w) { out.del.push(r.e); delete out.ev[i]; return; }
      if (w.start <= now || (o && JSON.stringify(w) === JSON.stringify(o))) return;
      out.put.push({ e: r.e, w: w, was: o ? o.item : {} });
      out.ev[i] = { e: r.e, s: tplSig({ title: w.item.title, allDay: w.item.allDay, start: w.start, end: w.end }) };
    });
    Object.keys(W).forEach(function (i) {
      var w = W[i]; if ((run.ev || {})[i] || O[i] || w.start <= now) return;
      var id = newId(); out.put.push({ e: id, w: w, was: null });
      out.ev[i] = { e: id, s: tplSig({ title: w.item.title, allDay: w.item.allDay, start: w.start, end: w.end }) };
    });
    return out;
  }
  // Old pulled copies (unchanged since they came from Google, or deletions Google already has) are dropped: each device now pulls Google itself.
  // Kept for good: a record with a link, restriction mode or reminders (Google knows none of these), and a record of a
  // "this and following" / "all events" change (it says how a repeating event was split: the links of the new part depend on it).
  // Cleaning those up was why events kept losing their habit (user, 2026-12-06).
  function isPulledCopy(e, now) { return !!(e && e.gid && !e.link && e.mode == null && !e.rem && !(e.series && e.scope && e.scope !== 'one') && e.synced && e.synced >= (e.ts || 0) && (e.ts || 0) < now - 3600000); }   // older than 1 h: every device has pulled the Google version by then   // older than 1 h: every device has pulled the Google version by then
  function dropPulledCopies(state, now) {
    var n = 0;
    Object.keys(state.events || {}).forEach(function (k) { if (isPulledCopy(state.events[k], now)) { delete state.events[k]; n++; } });
    return n;
  }

  // Everything that falls on a given day, for the calendar.
  // evs (optional): the events to look through, when the caller already has them (all of them, or just the ones that may touch
  // that day); without it they are built here, which is slow with thousands of events when it happens once per day shown.
  function dayAgenda(state, t, evs) {
    var day = dateKey(t), start = at(t, '00:00'), end = midnightAfter(t), out = []; evs = evs || eventsFor(state);
    Object.keys(evs).forEach(function (id) {
      var e = evs[id];
      if (e.del || e.task) return;
      if (e.start < end && (e.end || e.start) > start) out.push({ kind: 'event', id: id, rec: e, t: e.allDay ? start : e.start });
    });
    Object.keys(state.todos || {}).forEach(function (id) {   // task deadlines (habits and tasks themselves show through their designated events)
      var td = state.todos[id];
      if (!todoActive(td) || (td.repeat || 'none') !== 'none' || td.date !== day) return;
      var c = (state.comps || {})[compKey(id, 'once')];
      out.push({ kind: 'todo', id: id, rec: td, t: at(t, td.due || '23:59'), done: !!(c && !c.undone) });
    });
    out.sort(function (a, b) { return a.t - b.t; });
    return out;
  }

  // Vault catalog records may be split in parts (key#n); join them back per project.
  function vaultProjects(state) {
    var by = {};
    Object.keys(state.vault || {}).forEach(function (k) {
      var r = state.vault[k];
      if (r.del) return;
      var base = k.split('#')[0];
      var p = by[base] || (by[base] = { key: base, items: [], parts: [] });
      p.parts.push(r);
      if (r.name) { p.name = r.name; p.path = r.path; p.desc = r.desc || ''; p.total = r.total; }
    });
    return Object.keys(by).map(function (k) {
      var p = by[k];
      p.parts.sort(function (a, b) { return (a.part || 0) - (b.part || 0); });
      p.parts.forEach(function (r) { p.items = p.items.concat(r.items || []); });
      delete p.parts;
      return p;
    }).filter(function (p) { return p.name; }).sort(function (a, b) { return a.name.localeCompare(b.name); });
  }

  // ---------- sync helpers: split a patch into pieces small enough for one relay message ----------
  function chunks(patch, maxRaw) {
    maxRaw = maxRaw || 2600;
    var out = [], cur = {}, size = 2;
    function flush() { if (Object.keys(cur).length) out.push(cur); cur = {}; size = 2; }
    if (patch.pause) { cur.pause = patch.pause; size += JSON.stringify(patch.pause).length + 10; }
    MAPS.forEach(function (m) {
      if (!patch[m]) return;
      Object.keys(patch[m]).forEach(function (k) {
        var len = JSON.stringify(patch[m][k]).length + k.length + 8;
        if (size + len > maxRaw && size > 2) flush();
        cur[m] = cur[m] || {};
        cur[m][k] = patch[m][k];
        size += len + m.length;
      });
    });
    flush();
    return out;
  }

  // When an event record's last occurrence ends (Infinity: a repeating event with no end).
  function lastEnd(e) {
    var base = e.end || e.start || 0;
    if (!e.rrule) return base;
    var r = parseRule(e.rrule);
    if (!r || !r.simple) return Infinity;
    if (r.untilMs) return r.untilMs;
    if (r.until) return at(fromKey(r.until), '23:59');
    if (r.count) { var l = ruleStarts(e, r.count); return l.length ? l[l.length - 1] + ((e.end || e.start) - e.start) : base; }
    return Infinity;
  }
  // Full state minus old completions and events, for snapshots.
  function snapshot(state, now) {
    var cut = dateKey(now - 40 * DAY), s = JSON.parse(JSON.stringify(state));
    Object.keys(s.comps || {}).forEach(function (k) { var p = k.split('@')[1] || ''; if (/^\d{4}-\d\d-\d\d$/.test(p) && p < cut) delete s.comps[k]; });
    Object.keys(s.steps || {}).forEach(function (k) { var p = (k.split('@')[1] || '').split('#')[0]; if (/^\d{4}-\d\d-\d\d$/.test(p) ? p < cut : p !== 'once' && (s.steps[k].ts || 0) < now - 400 * DAY) delete s.steps[k]; });
    Object.keys(s.snoozes || {}).forEach(function (k) { if ((k.split('@')[1] || '') < cut) delete s.snoozes[k]; });
    Object.keys(s.events || {}).forEach(function (k) {
      var e = s.events[k];
      // A repeating event started long ago is still running: its record (and its link) is kept, only ended ones go.
      if (lastEnd(e) < now - 40 * DAY || isPulledCopy(e, now)) delete s.events[k];
    });
    delete s.gev;
    return s;
  }

  return {
    MIN: MIN, DAY: DAY, MAPS: MAPS, MAX_SNOOZES: MAX_SNOOZES, SNOOZE_MIN: SNOOZE_MIN,
    fbUrl: fbUrl, FB_DEFAULT: FB_DEFAULT, devMode: devMode, strictOn: strictOn, entryOf: entryOf, lastEnd: lastEnd, google: google, gPusher: gPusher, pad: pad, dateKey: dateKey, fromKey: fromKey, addDays: addDays, daysBetween: daysBetween, at: at, hhmm: hhmm, compKey: compKey, uid: uid, emptyState: emptyState,
    newer: newer, merge: merge, eventsFor: eventsFor, stampChg: stampChg, parseRule: parseRule, buildRule: buildRule, expandRule: expandRule, dropPulledCopies: dropPulledCopies, isPulledCopy: isPulledCopy, scheduledOn: scheduledOn, habitPeriod: habitPeriod, pushOf: pushOf, lockOf: lockOf, hasDue: hasDue, timing: timing, reminderTimes: reminderTimes, periodOf: periodOf,
    compute: compute, habitHistory: habitHistory, opSetDone: opSetDone, opToggleOff: opToggleOff, tickOf: tickOf, doneAt: doneAt, eventEnd: eventEnd, habitDay: habitDay, dueReminders: dueReminders, eventReminders: eventReminders, startNagOn: startNagOn, startNag: startNag, startNagOff: startNagOff, opStartNag: opStartNag, moveStartNags: moveStartNags, lastEventReminder: lastEventReminder, startPopOver: startPopOver, dueOnDay: dueOnDay, nextEventReminder: nextEventReminder, remOf: remOf, remIndex: remIndex, remLead: remLead, remWhen: remWhen, notePops: notePops, pendingNotes: pendingNotes, plainNote: plainNote, stats: stats,
    tplDays: tplDays, tplIndex: tplIndex, tplEvents: tplEvents, chainEvents: chainEvents, tplSweep: tplSweep, tplSig: tplSig, tplUpdate: tplUpdate,
    projectProgress: projectProgress, dayAgenda: dayAgenda, linkIndex: linkIndex, linkOf: linkOf, liveLink: liveLink, opTurn: opTurn, opAgain: opAgain, isPast: isPast, sessKey: sessKey, linkDone: linkDone, blocksFor: blocksFor, linkedBlocks: linkedBlocks, FULL_LOCK: FULL_LOCK, modeById: modeById, modeEvents: modeEvents, activeMode: activeMode, whyMode: whyMode, unblockOf: unblockOf, modeList: modeList, appBlocked: appBlocked, siteBlocked: siteBlocked, parseUrl: parseUrl, vaultProjects: vaultProjects, itemKey: itemKey,
    noteTitle: noteTitle, stepText: stepText, startOf: startOf, newStarts: newStarts, nextStart: nextStart, startKey: startKey, stepGroups: stepGroups, groupLines: groupLines, wholeDay: wholeDay, opStart: opStart, opStop: opStop, opStartsOver: opStartsOver, groupOf: groupOf, groupText: groupText, stepsOf: stepsOf, stepList: stepList, opStep: opStep, opStepsEdited: opStepsEdited, taskText: taskText, chunks: chunks, snapshot: snapshot,
    opPut: opPut, opDel: opDel, opTask: opTask, opDelete: opDelete, opComplete: opComplete, opUndo: opUndo, opSnooze: opSnooze, opPause: opPause, opAck: opAck
  };
});
