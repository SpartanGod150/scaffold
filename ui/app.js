/* Scaffold UI: one codebase for Android (WebView), desktop (Electron) and the browser preview. */
(function () {
  'use strict';
  var B = window.AndroidBridge || window.ScaffoldBridge || window.DevBridge;
  var E = window.Engine;
  var PLATFORM = B.platform();
  var $app = document.getElementById('app');
  var $modal = document.getElementById('modal-root');

  var S = { state: null, local: null, r: null, view: 'today', mode: 'main', modeTask: '', modalOpen: false, project: '', calMonth: null, calDay: null, noteSeen: {} };
  try { var launch = JSON.parse(B.getLaunch()); S.mode = launch.mode || 'main'; S.modeTask = launch.task || ''; } catch (e) {}
  if (S.mode === 'join') { S.joinAtStart = S.modeTask; S.mode = 'main'; S.modeTask = ''; }   // opened from a join link (phone)
  try { var saved = localStorage.getItem('scaffold-view'); if (saved) S.view = saved; } catch (e) {}
  if (S.view === 'habits') { S.view = 'tasks'; try { localStorage.setItem('scaffold-view', 'tasks'); localStorage.setItem('scaffold-tasks', 'habit'); } catch (e) {} }   // its own tab until 0.8
  if (['today', 'calendar', 'tasks', 'notes', 'settings'].indexOf(S.view) < 0) S.view = 'today';
  // Quick Access is the starting page, also after being away: 5 minutes with the window closed, minimized or behind others, or
  // 15 minutes with the computer's screen off (user, 2026-12-22). Not when a notification opened Scaffold.
  var AWAY = 5 * 60000, AWAY_OFF = 15 * 60000;
  function launchInfo() { try { return JSON.parse(B.getLaunch()) || {}; } catch (e) { return {}; } }
  (function () {
    var l = launchInfo(), seen = {}; try { seen = JSON.parse(localStorage.getItem('scaffold-seen')) || {}; } catch (e) {}
    var reopened = l.boot && seen.boot === l.boot && Date.now() - seen.t < AWAY;   // computers: the window was closed a moment ago, Scaffold itself kept running
    if (!reopened && !l.notif) S.view = 'quick';
  })();

  var EMOJIS = ['📖', '📚', '🪥', '🛏️', '🏃', '🧘', '💧', '🚿', '🧹', '🍳', '✍️', '💻', '🎨', '🎸', '🧠', '🌙', '☀️', '🥗', '📝', '📞', '🧺', '🐶', '🎮', '💊', '🛒', '🔧', '💰', '✉️', '🎯', '🚀', '🏠', '🎲'];
  var COLORS = ['#7c9cff', '#5ed3a8', '#ffb86b', '#ff7a90', '#c58cff', '#5cc8ff', '#ffd75e', '#9be36b'];
  var DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  var WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var DAYNAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var PUSH = {
    off: { icon: '🔕', name: 'Off', desc: 'No recurrent reminders.' },
    nudge: { icon: '🔔', name: 'Nudge', desc: 'Notifications.' },
    nag: { icon: '📣', name: 'Nag', desc: 'Pop-ups that take over the screen.' }
  };
  function strict() { return !!(S.state && E.strictOn(S.state)); }   // Presence features switch (Settings → Setup; called "strict" in the code)
  function pushIcons(t, kind) { var p = PUSH[E.pushOf(t, kind)] || PUSH.nudge; var adv = E.hasDue(t, kind) && (t.rem || []).length; return (adv && p === PUSH.off ? '⏳' : p.icon + (adv ? '⏳' : '')) + (strict() && E.lockOf(t) && E.hasDue(t, kind) ? '🔒' : ''); }
  function pushLabel(t, kind) { var p = PUSH[E.pushOf(t, kind)] || PUSH.nudge; var adv = E.hasDue(t, kind) && (t.rem || []).length ? '⏳ In advance' : ''; return (adv && p === PUSH.off ? adv : p.icon + ' ' + p.name + (adv ? ' · ' + adv : '')) + (strict() && E.lockOf(t) && E.hasDue(t, kind) ? ' · 🔒 lock at deadline' : ''); }
  var TEMPLATES = [
    { emoji: '🪥', title: 'Brush teeth', dueOn: true, due: '08:00', rfrom: '07:00', rto: '08:00', push: 'nag', lock: true, remind: 15, color: '#5cc8ff' },
    { emoji: '🛏️', title: 'Make the bed', dueOn: true, due: '09:00', rfrom: '07:00', rto: '09:00', push: 'nag', lock: false, remind: 30, color: '#c58cff' },
    { emoji: '📖', title: 'Read', dueOn: true, due: '21:30', rfrom: '20:00', rto: '21:30', push: 'nag', lock: true, remind: 30, color: '#ffb86b' },
    { emoji: '📚', title: 'Study', dueOn: true, due: '18:00', rfrom: '14:00', rto: '18:00', push: 'nag', lock: true, remind: 45, color: '#7c9cff' },
    { emoji: '💻', title: 'Work on a project', dueOn: true, due: '20:00', rfrom: '15:00', rto: '20:00', push: 'nag', lock: false, remind: 60, color: '#5ed3a8' },
    { emoji: '🧹', title: 'Tidy up', dueOn: true, due: '21:00', rfrom: '18:00', rto: '21:00', push: 'nag', lock: false, remind: 45, color: '#ffd75e' }
  ];
  var WORDS = ('amber anchor apple arrow aspen atlas badge bamboo basil beacon berry birch blaze bloom breeze brook cabin cactus candle canyon cedar cherry cliff clover cobalt comet coral cosmic cotton crane crystal dawn delta dune eagle echo ember fable falcon fern fjord flame forest fox frost galaxy garnet ginger glacier grove harbor hazel honey indigo iris island ivory jade jasmine jungle kayak kite lagoon lantern lemon lily lotus lunar maple marble meadow mint mist moss nebula nectar north oak ocean olive onyx orbit otter panda pearl pebble pepper pine planet plum polar prism quartz raven reef river robin ruby saffron sage salt sierra silver sky snow solar spruce star stone storm sunny thunder tiger topaz tulip tundra valley velvet violet willow winter wolf zephyr').split(' ');

  // ---------- helpers ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function hm(t) { return E.hhmm(t); }
  function dur(ms) {
    ms = Math.max(0, ms); var m = Math.round(ms / 60000);
    if (m < 60) return m + ' min';
    var h = Math.floor(m / 60); m = m % 60;
    if (h >= 48) return Math.round(h / 24) + ' days';
    return h + 'h' + (m ? ' ' + E.pad(m) : '');
  }
  function clock(ms) { ms = Math.max(0, ms); var s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + E.pad(s % 60); }
  function now() { return Date.now(); }
  function by() { return S.local.deviceId; }
  function stampEvents(patch) { if (patch.events) Object.keys(patch.events).forEach(function (id) { E.stampChg(S.state, patch.events[id]); }); }   // which fields an edit of an event changed: only those go to Google
  // quiet: follows from another change (the shared text of linked events), so it is no undo step of its own.
  function apply(patch, quiet) { if (!patch) return; if (quiet) { keepSettings(patch); stampEvents(patch); } else if (!S.undoing) { joinLinks(patch); keepSettings(patch); stampEvents(patch); celebrateHook(patch); recordUndo(patch); try { setTimeout(function () { permHints(patch); }, 400); } catch (e) {} } else stampEvents(patch); B.apply(JSON.stringify(patch)); try { E.merge(S.state, JSON.parse(JSON.stringify(patch))); } catch (e) {} if (patch.events || patch.cfg) gSoon(); if (S.evDl && patch.events) evDeadlineHook(patch); if (!quiet) groupSoon(patch); }

  // ---- A task and its linked events are a group (0.9): one description (or list of small tasks), reminders and mode, kept on the
  // task (E.groupOf). Google shows the description of each event, so a change there is written into the events too.
  function descOf(r) { return String((r && r.desc) || '').replace(/\s+$/, ''); }
  function startRem(l) { return normRem(l).filter(function (x) { return x.at === 'start'; }).map(function (x) { return { m: x.m, push: x.push }; }); }
  // The details an event has on its own record.
  function ownDetails(e) {
    var L = E.entryOf(E.linkIndex(S.state), e);
    return { desc: descMd(e.desc), mode: e.mode != null ? e.mode : (L && L.mode) || e.gmode || '', rem: normRem(E.remOf(E.remIndex(S.state), e, e.id) || []) };
  }
  // The task's record once it shares. Its own details stay (user, 2026-12-22); what it doesn't have comes from the event, so nothing is lost.
  function joined(rec, own, fresh) {
    var c = clone(rec);
    if (own && (!c.grp || fresh)) {
      if (!E.stepsOf(c) && !descOf(c) && own.desc) c.desc = own.desc;
      if (!c.mode && own.mode) c.mode = own.mode;
      if (!(c.rem || []).length && (own.rem || []).length) c.rem = own.rem.map(function (x) { return { m: x.m, push: x.push, at: 'start' }; });
    }
    c.grp = 1; return c;
  }
  function linkedOs(k, id) { var o = {}; E.blocksFor(S.state, k, id, 0, 1e15).forEach(function (b) { if (!b.via && b.link.o) o[b.link.o] = 1; }); return Object.keys(o); }
  // A task about to be edited that doesn't share yet: starts from its own details and its next event's.
  function joinTask(kind, t) {
    if (!t.id || t.grp) return t;
    var bl = E.blocksFor(S.state, kind, t.id, 0, 1e15).filter(function (b) { return !b.via; }); if (!bl.length) return t;
    var nx = bl.filter(function (b) { return b.end > now(); })[0] || bl[bl.length - 1];
    return joined(t, ownDetails(nx.e));
  }
  // A new link to a task that doesn't share yet: from now on it does, with this event only (the ones linked before join when edited).
  function joinLinks(patch) {
    if (!patch.events) return;
    var ix = null;
    Object.keys(patch.events).forEach(function (id) {
      var c = patch.events[id], L = c && !c.del && c.link; if (!L || (L.k !== 'todo' && L.k !== 'habit')) return;
      var m = L.k === 'todo' ? 'todos' : 'tasks', rec = (patch[m] && patch[m][L.id]) || linkRec(L); if (!rec || rec.del || rec.grp) return;
      ix = ix || E.linkIndex(S.state);
      var was = E.linkOf(ix, { id: id, gid: c.gid, series: c.series, virt: c.virt, glink: c.glink }); if (was && was.link.id === L.id) return;
      var n = joined(rec, { desc: descMd(c.desc), mode: c.mode || '', rem: c.rem || [] }), solo = linkedOs(L.k, L.id).filter(function (o) { return o !== L.o; });
      if (solo.length) n.solo = solo;
      (patch[m] = patch[m] || {})[L.id] = E.opPut(m, n, by(), now())[m][L.id];
    });
  }
  // The shared text as Google keeps it. t: which period's ticks (none = nothing ticked).
  function groupHtml(r, id, t) {
    if (!E.stepsOf(r)) return descOf(r) ? descHtml(descOf(r)) : '';
    var l = t ? E.stepList(S.state, id, t) : null, on = {}; (l || []).forEach(function (x) { on[x.i] = x.on; });
    return descHtml(E.groupLines(r, r.steps, function (x) { return '- [' + (on[x.i] ? 'x' : ' ') + '] ' + mdEsc(E.stepText(x)); }, function (s) { return '**' + mdEsc(s) + '**'; }));
  }
  var grpQ = {}, grpT = 0;
  function groupSoon(patch) {
    ['tasks', 'todos', 'steps', 'events'].forEach(function (m) { Object.keys(patch[m] || {}).forEach(function (k) { var c = patch[m][k]; if (m === 'events') { if (c && !c.del && c.link && c.link.id) grpQ[c.link.id] = 1; } else grpQ[m === 'steps' ? k.slice(0, k.lastIndexOf('@')) : k] = 1; }); });
    if (!grpT && Object.keys(grpQ).length) grpT = setTimeout(groupSync, 0);
  }
  // Writes the shared text into the events whose text differs: not the ones that are over, except in the period being ticked. A
  // repeating event gets it once for the whole series; the days of the current period get their own ticks.
  function groupSync() {
    var ids = grpQ, evs = E.eventsFor(S.state), ix = E.linkIndex(S.state), n = now(), out = {}, ser = {}; grpQ = {}; grpT = 0;
    var same = function (a, b) { return (a || '') === (b || '') || descMd(a) === descMd(b); };
    var put = function (e, html, scope, base) {
      var c = clone(e), pr = S.state.events[e.id]; delete c.synced; delete c.gupd; delete c.pushed; delete c.chg; c.desc = html;
      if (e.series) { c.scope = scope; c.keepRule = true; if (scope !== 'one') c.chg = ['desc']; }
      if (pr && pr.series && pr.scope && pr.scope !== 'one' && !pr.del && !(pr.synced && pr.synced >= (pr.ts || 0))) {   // a change of the whole series Google doesn't have yet: the text goes along with it
        c = clone(pr); c.desc = base; if (c.chg && c.chg.indexOf('desc') < 0) c.chg.push('desc');
      }
      out[c.id] = E.opPut('events', c, by(), n).events[c.id];
    };
    Object.keys(evs).forEach(function (eid) {
      var e = evs[eid], L = e && !e.del && !e.ro ? E.linkOf(ix, e) : null; if (!L || !ids[L.link.id]) return;
      var g = E.groupOf(S.state, L.link), id = L.link.id; if (!g || g.del) return;
      var cur = E.itemKey(S.state, id, e.start) === E.itemKey(S.state, id, n), over = (e.end || e.start) <= n;
      if (e.virt || (e.rrule && !e.series)) {   // repeating, still only in Scaffold: one record holds them all
        var b = S.state.events[e.virt || e.id], h0 = groupHtml(g, id); if (b && !b.del && !out[b.id] && !same(b.desc, h0)) put(b, h0); return;
      }
      if (over && !cur) return;
      if (!e.series) { var h = groupHtml(g, id, e.start); if (!same(e.desc, h)) put(e, h); return; }
      var x = ser[e.series + '|' + id] || (ser[e.series + '|' + id] = { g: g, id: id, cur: [], rest: [] }); (cur ? x.cur : x.rest).push(e);
    });
    Object.keys(ser).forEach(function (k) {
      var x = ser[k], base = groupHtml(x.g, x.id), far = x.rest.filter(function (e) { return !same(e.desc, base); })[0];
      if (far) put(far, base, 'all', base);
      x.cur.forEach(function (e) {   // its own record counts, not a whole-series change shown over it until Google has both
        var h = groupHtml(x.g, x.id, e.start), o = S.state.events[e.id], have = o && !o.del && o.scope === 'one' ? o.desc : e.desc; if (!same(have, h) && (E.stepsOf(x.g) || !far)) put(e, h, 'one', base); });
    });
    if (Object.keys(out).length) apply({ events: out }, true);
  }

  // An event's link (to a habit / task / project), restriction mode and reminders live in Scaffold's own records: Google knows
  // none of them. A drag, resize or group move builds its record from the Google copy, which has none, so the new record
  // replaced the one holding them (same id), or started a split series without them (user, 2026-12-06: "habit events keep
  // unlinking"). So every event record written without them inherits what the event already has. An explicit value stays
  // as written (the editor's "unlink" is link { k: '' }, "no mode" is '', "no reminders" is []).
  function keepSettings(patch) {
    if (!patch.events) return;
    var ix = null, rx = null;
    Object.keys(patch.events).forEach(function (id) {
      var c = patch.events[id]; if (!c || c.del) return;
      var gl = c.glink, gm = c.gmode, gr = c.grem;   // what the Google copy carries (stored on the Google event); not kept in the record itself
      delete c.glink; delete c.gmode; delete c.grem;
      if (c.link !== undefined && c.mode !== undefined && c.rem !== undefined) return;
      ix = ix || E.linkIndex(S.state); rx = rx || E.remIndex(S.state);
      var key = { id: id, gid: c.gid, series: c.series, virt: c.virt }, L = E.entryOf(ix, key);
      if (L) {
        if (c.link === undefined && L.link) c.link = JSON.parse(JSON.stringify(L.link));
        if (c.mode === undefined && L.mode != null) c.mode = L.mode;
      }
      if (c.rem === undefined) { var r = E.remOf(rx, key, id); if (r && r.length) c.rem = JSON.parse(JSON.stringify(r)); }
      if (c.link === undefined && gl && gl.k) c.link = gl;
      if (c.mode === undefined && gm) c.mode = gm;
      if (c.rem === undefined && gr && gr.length) c.rem = gr;
    });
  }

  // ---- Undo / redo (Ctrl/⌘+Z, Ctrl+Y / ⌘⇧Z) for everything you change: events (made, edited, moved, deleted), tasks, habits,
  // notes, modes, completions… Each step remembers how the changed records were before; undoing writes them back as a
  // new change (so it reaches every device and Google too). Changes made within 0.4 s of each other are one step.
  // Not undoable: Emergency stop, sync settings and calendar-list edits (those go through their own buttons).
  var UNDO_MAPS = ['tasks', 'todos', 'projects', 'events', 'notes', 'acks', 'comps', 'snoozes', 'marks', 'sess', 'modes', 'cfg', 'steps'];
  var UNDO = [], REDO = [];
  function clone(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }
  function recordUndo(patch) {
    var before = {}, after = {}, any = false;
    UNDO_MAPS.forEach(function (m) {
      if (!patch[m]) return;
      Object.keys(patch[m]).forEach(function (k) {
        if (m === 'cfg' && /^(calop:|relay$|fb$)/.test(k)) return;
        var prev = (S.state[m] || {})[k];
        if (!prev && m === 'events') prev = (S.state.gev || {})[k];   // a Google event edited here for the first time: its Google version
        (before[m] = before[m] || {})[k] = prev ? clone(prev) : null;
        (after[m] = after[m] || {})[k] = clone(patch[m][k]); any = true;
      });
    });
    if (!any) return;
    var t = Date.now(), last = UNDO[UNDO.length - 1];
    if (last && t - last.at < 400) {   // same action: keep the oldest "before", the newest "after"
      Object.keys(before).forEach(function (m) { last.before[m] = last.before[m] || {}; Object.keys(before[m]).forEach(function (k) { if (!(k in last.before[m])) last.before[m][k] = before[m][k]; }); });
      Object.keys(after).forEach(function (m) { last.after[m] = Object.assign(last.after[m] || {}, after[m]); });
      last.at = t;
    } else UNDO.push({ before: before, after: after, at: t });
    if (UNDO.length > 100) UNDO.shift();
    REDO = [];
  }
  // Writes one side of a step back as a new change. A record that didn't exist is removed (a task completion is un-done).
  // Google bookkeeping (gid) is kept from the current record, so nothing is duplicated or orphaned on Google.
  function writeBack(side) {
    var p = {}, t = now(), me = by();
    Object.keys(side).forEach(function (m) {
      Object.keys(side[m]).forEach(function (k) {
        var cur = (S.state[m] || {})[k], r = side[m][k];
        if (r) { r = clone(r); delete r.synced; delete r.gupd; delete r.pushed; if (cur && cur.gid && !r.gid) r.gid = cur.gid; delete r.del; if (side[m][k].del) r.del = true; }
        else if (m === 'comps') r = { undone: true };
        else if (m === 'steps') r = { none: true };
        else if (m === 'snoozes') r = { n: 0, until: 0 };
        else if (m === 'acks') r = { at: 0 };
        else { r = cur ? clone(cur) : { id: k }; delete r.synced; delete r.gupd; delete r.pushed; r.del = true; }
        var w = m === 'events' && cur && cur.scope === 'all' && cur.cwas && cur.cwas.to === cur.color && r.series === cur.series ? cur : null;
        if (w && !r.del) { r.scope = 'all'; r.keepRule = true; r.chg = ['color']; r.cwas = { to: r.color || '', from: colorKeys(colorHex(w.color)) }; if (!/^#/.test(r.color || '')) r.clr = 1; }   // a color changed on a whole series
        if (m === 'events' && r.series && !r.scope) r.scope = 'one';
        if (m === 'events' && cur && cur.del && !r.del && r.gid) { r.revive = 1; delete r.chg; if (r.series) r.keepRule = true; }   // brought back: Google has it as deleted
        else delete r.revive;
        r.id = r.id || k; r.ts = t; r.by = me;
        (p[m] = p[m] || {})[k] = r;
      });
    });
    S.undoing = true; try { apply(p); } finally { S.undoing = false; }
  }
  function undoStep() { var u = UNDO.pop(); if (!u) return toast('Nothing to undo'); REDO.push(u); writeBack(u.before); toast('↩️ Undone'); }
  function redoStep() { var u = REDO.pop(); if (!u) return toast('Nothing to redo'); UNDO.push(u); u.at = 0; writeBack(u.after); toast('↪️ Redone'); }
  document.addEventListener('keydown', function (e) {
    var mod = (e.ctrlKey || e.metaKey) && !e.altKey; if (!mod || (e.code !== 'KeyZ' && e.code !== 'KeyY')) return;
    var t = e.target; if (t && (/INPUT|TEXTAREA|SELECT/.test(t.nodeName) || t.isContentEditable)) return;   // text boxes keep their own undo
    if (S.modalOpen || document.querySelector('.top-layer')) return e.preventDefault();   // or the browser would undo in the box behind the question
    if (S.mode !== 'main' && S.mode) return;
    e.preventDefault();
    if (e.code === 'KeyZ' && !e.shiftKey) undoStep(); else redoStep();
  });
  // ---------- keyboard: Esc, Enter, 1-5, arrows, S, H / ? (user, 2026-12-23) ----------
  // One place decides for the whole program. Esc closes the top thing only; with nothing open it goes to Quick Access. Enter goes
  // on or confirms. 1-5 open the tabs in the order of the bar, S Settings, H or ? the list (openKeys: keep it in step). Lock screens, reminders and pop-up notes ignore all of them.
  // keyAct only decides (tests/keys.test.js runs it alone); keyRun looks at the screen and does it. Drop-down lists and the
  // editors' Enter / Backspace steps (wireTabs) handle their keys first.
  var ENTER_OK = /^(▶ Start|Turn on|Make it longer|Discard|Leave)$/;   // confirmations that delete, stop or undo something wait for a click
  /*keyAct*/
  function keyAct(k, c) {
    if (k === 'Escape') {
      if (c.menu) return 'menu';
      if (c.qaDrag) return 'qaDrag';
      if (c.drag) return '';
      if (c.layer) return 'layer';
      if (c.blocked) return '';
      if (c.editor) return c.dirty ? 'discard' : 'editor';   // unsaved changes: ask first
      if (c.pv) return 'pv';
      if (c.typing) return 'blur';
      if (c.tplEdit) return 'tplCancel';
      if (c.sel) return 'sel';
      return c.view === 'quick' ? '' : 'quick';
    }
    if (k === 'Enter') {
      if (c.layer) return c.native ? '' : c.blocked || c.held || !c.primary ? 'swallow' : 'confirm';   // never the button underneath
      return !c.blocked && !c.menu && !c.drag && !c.editor && c.pv && !c.typing && !c.onButton ? 'pvNext' : '';
    }
    if (c.blocked || c.menu || c.drag || c.layer || c.editor || c.pv || c.tplEdit || c.typing) return '';
    if (/^[1-9]$/.test(k)) return +k > c.tabs ? '' : 'tab';
    if (k === 'ArrowLeft' || k === 'ArrowRight') return c.view === 'calendar' && !c.tpl && !c.inField ? k === 'ArrowLeft' ? 'calPrev' : 'calNext' : '';
    return k === 's' ? 'settings' : k === 'h' || k === '?' ? 'keys' : '';
  }
  /*/keyAct*/
  function typingIn(t) { return !!t && (t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.nodeName) || (t.nodeName === 'INPUT' && !/^(checkbox|radio|button|submit|range)$/.test(t.type))); }
  function topLayer() { var l = document.querySelectorAll('.top-layer'); return l[l.length - 1] || null; }
  // ---------- hover hints (user, 2026-12-23) ----------
  // data-tip="text" (and data-keys="Ctrl|B") on anything shows Scaffold's own hint. Never the title attribute: the system's box would show.
  // Mouse: after a moment, right away when the last one just closed. Keyboard: on reaching the button with Tab or arrows. Never on touch.
  // Where a hint goes: above, else below; beside a button in a vertical bar. Always inside the window (W x H).
  function tipPlace(b, w, h, W, H, side) {
    var g = 8, m = 6, cl = function (v, max) { return Math.max(m, Math.min(v, max - m)); };
    if (side) {
      var y = cl(b.top + b.height / 2 - h / 2, H - h);
      if (b.left - g - w >= m) return { x: b.left - g - w, y: y };
      if (b.right + g + w <= W - m) return { x: b.right + g, y: y };
    }
    return { x: cl(b.left + b.width / 2 - w / 2, W - w), y: b.top - g - h >= m ? b.top - g - h : b.bottom + g + h <= H - m ? b.bottom + g : cl(b.top - g - h, H - h) };
  }
  (function () {
    var box = null, el = null, mute = '', timer = 0, shut = 0, watch = 0, mx = 0, my = 0, qx = 0, qy = 0, keyed = 0, ax = 0, ay = 0;
    var sig = function (x) { return x ? x.getAttribute('data-tip') + '|' + (x.getAttribute('data-id') || '') + (x.getAttribute('data-k') || '') : ''; };
    var under = function () { var x = document.elementFromPoint(mx, my); return x && x.closest('[data-tip]'); };
    function hide() {
      clearTimeout(timer); clearInterval(watch); timer = watch = 0; el = null;
      if (box && box.classList.contains('on')) { box.classList.remove('on'); shut = Date.now(); }
    }
    function place() {
      var bar = el.closest('.rte-bar'), p = tipPlace(el.getBoundingClientRect(), box.offsetWidth, box.offsetHeight, window.innerWidth, window.innerHeight, !!bar && bar.offsetHeight > bar.offsetWidth);
      box.style.left = Math.round(p.x) + 'px'; box.style.top = Math.round(p.y) + 'px';
    }
    function show() {
      timer = 0; if (!el || !el.isConnected) return hide();
      if (!box) { box = document.createElement('div'); box.className = 'tip'; box.setAttribute('aria-hidden', 'true'); }   // screen readers get the text from the button (below)
      if (box.parentNode !== document.body || box.nextSibling) document.body.appendChild(box);
      box.textContent = ''; var t = document.createElement('span'); t.textContent = el.getAttribute('data-tip'); box.appendChild(t);   // textContent: names you typed are never read as HTML
      var ks = el.getAttribute('data-keys');
      if (ks) { var k = document.createElement('span'); k.className = 'tip-k'; ks.split('|').forEach(function (x) { var b = document.createElement('kbd'); b.textContent = x; k.appendChild(b); }); box.appendChild(k); }
      box.style.left = box.style.top = '0px'; place(); box.classList.add('on');
      clearInterval(watch); watch = setInterval(function () {   // the page was drawn again: follow the new button, or close
        if (el && el.isConnected && el.getClientRects().length) { if (moved()) stop(); return; }
        var was = sig(el), n = under(); if (n && sig(n) === was) { el = n; spot(); place(); } else hide();
      }, 120);
    }
    function spot() { var b = el.getBoundingClientRect(); ax = b.left; ay = b.top; }
    function moved() { if (!el || !el.isConnected) return false; var b = el.getBoundingClientRect(); return Math.abs(b.left - ax) + Math.abs(b.top - ay) > 2; }
    function aim(x, now_) { hide(); el = x; spot(); if (now_ || Date.now() - shut < 250) show(); else timer = setTimeout(show, 450); }
    document.addEventListener('pointerover', function (e) {
      if (e.pointerType === 'touch') return hide();
      mx = e.clientX; my = e.clientY; if (e.buttons) return;
      var x = e.target.closest && e.target.closest('[data-tip]');
      if (mute && Math.abs(mx - qx) + Math.abs(my - qy) < 4) return hide();   // just clicked, and the page was drawn again under a still mouse
      if (!x) { mute = ''; return hide(); }
      if (sig(x) === mute) return;   // stays closed until the mouse leaves the button
      mute = ''; if (el && (x === el || (!el.isConnected && sig(x) === sig(el)))) { if (x !== el) { el = x; spot(); if (!timer) place(); } return; }
      if (!x.getAttribute('data-tip')) return hide(); aim(x);
    }, true);
    document.addEventListener('pointermove', function (e) { mx = e.clientX; my = e.clientY; }, { capture: true, passive: true });
    document.documentElement.addEventListener('pointerleave', function () { mute = ''; hide(); });
    var stop = function () { mute = sig(el || under()) || '-'; qx = mx; qy = my; hide(); };
    document.addEventListener('pointerdown', function (e) { mx = e.clientX; my = e.clientY; stop(); }, true);
    ['scroll', 'wheel'].forEach(function (t) { document.addEventListener(t, function () {   // only when the button itself moved: the calendar scrolls its own hours
      if (moved()) stop();
    }, { capture: true, passive: true }); });
    window.addEventListener('blur', hide); window.addEventListener('resize', hide);
    // Only closes: the key still does what it does (Esc closes the editor at once).
    document.addEventListener('keydown', function (e) { if (el) stop(); keyed = /^(Tab|Arrow)/.test(e.key) ? Date.now() : 0; }, true);
    document.addEventListener('focusin', function (e) {
      var x = e.target; if (Date.now() - keyed > 200 || !x.matches || !x.matches('[data-tip]') || typingIn(x)) return;
      aim(x, true);
    });
    document.addEventListener('focusout', function (e) { if (e.target === el) hide(); });
    // Screen readers: the hint names a button that only has an icon, and describes one that has words.
    new MutationObserver(function () {
      document.querySelectorAll('button[data-tip]:not([aria-label]):not([aria-description]), [role=button][data-tip]:not([aria-label])').forEach(function (b) {
        b.setAttribute(/\p{L}{2}/u.test(b.textContent) ? 'aria-description' : 'aria-label', b.getAttribute('data-tip'));
      });
    }).observe(document.documentElement, { childList: true, subtree: true });
  })();

  // What an editor holds, to know if something was changed. Taken when it opens; changing the type rebuilds the editor, which counts as a change.
  var edBase = null;
  function edSig(f) {
    return JSON.stringify([[].map.call(f.querySelectorAll('input, select, textarea'), function (i) { return /checkbox|radio/.test(i.type) ? i.checked : i.value; }),
      [].map.call(f.querySelectorAll('[contenteditable]'), function (x) { return x.innerHTML.replace(/<br>|<div><\/div>|<p><\/p>/g, ''); }),
      [].map.call(f.querySelectorAll('.cg-b.on'), function (b) { return colorHex(b.getAttribute('data-k')); }),
      [].map.call(f.querySelectorAll('button.on:not([data-etab])'), function (b) { return b.getAttribute('data-id') || b.dataset.emoji || b.dataset.color || b.dataset.day || b.textContent; })]);
  }
  new MutationObserver(function () {
    var f = document.getElementById('editor'); if (!f) { edBase = null; return; }
    if (edBase && edBase.f === f) return;
    var b = edBase = { f: f, sig: null, dirty: !!edBase };
    setTimeout(function () { if (f.isConnected) b.sig = edSig(f); }, 0);
  }).observe($modal, { childList: true });
  function edDirty() { return !!edBase && !S.calSheet && (edBase.dirty || (edBase.sig != null && edBase.sig !== edSig(edBase.f))); }
  document.addEventListener('keydown', function (e) {
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || e.ctrlKey || e.metaKey || e.altKey) return;
    var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;   // caps lock
    if (!/^(Escape|Enter|[1-9]|ArrowLeft|ArrowRight|s|h|\?)$/.test(k) || (e.shiftKey && k !== '?')) return;   // ? needs Shift on most keyboards
    var t = e.target, layer = topLayer(), tabs = $app.querySelectorAll('nav.tabs .tab'), typing = typingIn(t), onButton = !!(t && t.closest && t.closest('button, a, summary'));
    var primary = layer && layer.querySelector('[data-yes], [data-ok], [data-use], .modal-actions .btn.primary:not([data-keep])');
    var act = keyAct(k, {
      menu: !!document.getElementById('cal-menu'), qaDrag: !!S.qaCancel, drag: !!S.dragging, layer: !!layer,
      blocked: !$app.querySelector('main.view'),   // lock, reminder, pop-up note, first-run setup
      editor: !!$modal.querySelector('#editor'), dirty: e.key === 'Escape' && edDirty(), pv: !!S.pv, tplEdit: !!(S.tpl && S.tpl.ed && S.view === 'calendar'), tpl: !!S.tpl, inField: !!t && t.nodeName === 'INPUT',
      sel: S.view === 'calendar' && selCount() > 0, view: S.view, typing: typing, onButton: onButton, tabs: tabs.length,
      native: !!layer && layer.contains(t) && (onButton || t.nodeName === 'TEXTAREA' || t.isContentEditable || (t.nodeName === 'INPUT' && !!t.form)),
      primary: !!primary && !primary.disabled, held: !!primary && primary.hasAttribute('data-held')
    });
    if (!act) return;
    e.preventDefault(); if (e.repeat) return;   // a key held down acts once
    if (act === 'menu') closeCalMenu();
    else if (act === 'qaDrag') S.qaCancel();
    else if (act === 'layer') { if (layer._close) return layer._close(); if (layer.id === 'steps-box') return closeSteps(); var no = layer.querySelector('[data-no]'); if (no) no.click(); }
    else if (act === 'editor') $modal.querySelector('[data-close]').click();
    else if (act === 'discard') {
      if (typing) t.blur();   // or typing would go on in the box behind the question
      confirmBox('Discard changes?', 'What you changed here isn’t saved.', 'Discard', function () { var x = $modal.querySelector('[data-close]'); if (x) x.click(); }, true, true);
      topLayer().addEventListener('click', function (ev) { if (typing && t.isConnected && !ev.target.closest('[data-yes]') && (ev.target === this || ev.target.closest('[data-no]'))) t.focus(); });
    }
    else if (act === 'pv') pvClose();
    else if (act === 'blur') t.blur();
    else if (act === 'tplCancel') A.tplCancel();
    else if (act === 'sel') { S.calSel = {}; render(); }
    else if (act === 'quick') A.nav('quick');
    else if (act === 'confirm') primary.click();
    else if (act === 'pvNext') { if (!(e.repeat && !S.pv.pick)) A.pvNext(); }
    else if (act === 'tab') tabs[+k - 1].click();
    else if (act === 'calPrev' || act === 'calNext') A[act]();
    else if (act === 'settings') A.nav('settings');
    else if (act === 'keys') openKeys();
  });

  // The list of shortcuts (H or ?). Only what exists: change it together with the keys.
  function openKeys() {
    var mac = /Mac|iP(hone|ad)/.test(navigator.platform), mod = mac ? '⌘ ' : 'Ctrl ', sh = mod + (mac ? '⇧ ' : 'Shift '), al = mod + (mac ? '⌥ ' : 'Alt '), desk = PLATFORM === 'desktop', n = $app.querySelectorAll('nav.tabs .tab').length;
    var sec = function (t, L) { return '<h3>' + t + '</h3><dl class="keys">' + L.map(function (x) { return '<dt>' + x[0].split('|').map(function (k) { return '<kbd>' + k + '</kbd>'; }).join(' ') + '</dt><dd>' + x[1] + '</dd>'; }).join('') + '</dl>'; };
    var el = document.createElement('div'); el.className = 'modal-bg top-layer';
    el.innerHTML = '<div class="modal small"><h2>Shortcuts</h2>' +
      sec('Anywhere', [['1|–|' + n, 'Open a tab'], ['Esc', 'Close or cancel. Nothing open: Quick Access'], ['Enter', 'Confirm or continue'], ['S', 'Settings'], ['H|?', 'This list'], [mod + 'Z', 'Undo'], [mod + 'Y', 'Redo']].concat(desk ? [[(mac ? '⌘ ⌥ ⇧ ' : 'Ctrl Alt Shift ') + 'K', 'Emergency stop']] : [])) +
      sec('Calendar', [['←|→', 'Previous / next']].concat(desk ? [[mod + 'C', 'Copy the picked events'], [mod + 'V', 'Paste them'], ['Delete', 'Delete the picked events']] : [])) +
      sec('Editors', [['Enter', 'Next step. On the last one: save'], ['Backspace', 'Back one step, when not typing'], ['Enter', 'In small tasks: new line'], ['↑ ↓', 'In small tasks: the line above or below'], ['Tab', 'In small tasks: move right (' + sh + 'Tab: left)']]) +
      sec('In a text', [[mod + 'B', '<b>Bold</b>'], [mod + 'I', '<i>Italic</i>'], [mod + 'U', '<u>Underline</u>'], [sh + 'X', '<s>Strikethrough</s>'], [sh + '8', 'Bullet list'], [sh + '7', 'Numbered list'], [sh + '9', 'Checklist'], [al + '1|' + al + '2', 'Headings'], [al + '0', 'Normal text'], ['Tab|' + (mac ? '⇧ ' : 'Shift ') + 'Tab', 'Indent / outdent']]) +
      '<div class="modal-actions"><span class="sp"></span><button class="btn primary" data-no>Close</button></div></div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) { if (e.target.closest('[data-no]') || e.target === el) el.remove(); });
  }

  function item(id) { return S.r.items.filter(function (i) { return i.id === id; })[0]; }
  function taskColor(t) { return (t && t.color) || '#7c9cff'; }
  function live(map) { var m = S.state[map] || {}; return Object.keys(m).map(function (k) { return m[k]; }).filter(function (x) { return !x.del; }); }
  // apply(), when what follows reads the result: on a computer the new state arrives a moment later.
  function applyNow(p) { apply(p); E.merge(S.state, clone(p)); S.ev = null; S.evIx = null; }
  function rec(id) { return (S.state.tasks || {})[id] || (S.state.todos || {})[id]; }
  function niceDay(key) {
    var t = E.fromKey(key), today = E.dateKey(now());
    if (key === today) return 'today';
    if (key === E.dateKey(E.addDays(now(), 1))) return 'tomorrow';
    if (key === E.dateKey(E.addDays(now(), -1))) return 'yesterday';
    var d = new Date(t), diff = Math.round((t - E.fromKey(today)) / E.DAY);
    if (diff > 0 && diff < 7) return DAYNAMES[d.getDay()];
    return DAYNAMES[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3);
  }
  function calMove(dir) {
    var v = calView(), t = E.fromKey(calAnchor()), d = new Date(t);
    if (v === 'range') { var rg = calRange(); S.calRange = { from: E.dateKey(E.addDays(E.fromKey(rg.from), (rg.n > 7 ? Math.ceil(rg.n / 7) * 7 : rg.n) * dir)), n: rg.n }; saveRange(); return render(); }
    if (v === 'month') t = new Date(d.getFullYear(), d.getMonth() + dir, 1, 12).getTime();
    else t = E.addDays(t, v === 'week' ? 7 * dir : dir);
    S.calDay = E.dateKey(t); render();
  }
  // Every event (Google's copy + Scaffold's own), built once per state: it is big (thousands of events) and used by most views.
  function evAll() { return S.ev || (S.ev = E.eventsFor(S.state)); }
  function projectOf(t) { var p = t && t.project ? (S.state.projects || {})[t.project] : null; return p && !p.del ? p : null; }

  // The whole state (with this device's 2 MB copy of Google Calendar) is only fetched and parsed again when it changed: the
  // bridge's rev() changes with every write. Without rev() (older bridges) it is fetched on every call, as before.
  function load() {
    var rev = B.rev ? String(B.rev()) : null;
    if (!S.state || rev === null || rev !== S.rev) {
      S.state = JSON.parse(B.getState()); S.rev = rev;
      E.MAPS.forEach(function (m) { S.state[m] = S.state[m] || {}; });
      S.ev = null; S.evIx = null;
    }
    S.local = JSON.parse(B.getLocal());
    S.r = E.compute(S.state, now());
    S.lb = null; S.gc = null;
    S.act = E.activeMode(S.state, now(), S.r);
    if (S.act && S.act.src === 'lock' && E.opStartsOver(S.state, by(), now())) setTimeout(function () { apply(E.opStartsOver(S.state, by(), now()), true); }, 0);
  }

  // ---------- actions ----------
  var A = {
    done: function (id, kind) {
      var r = rec(id);
      if (E.stepsOf(r)) return openSteps(id);   // only its list can finish a complex task
      apply(E.opComplete(id, kind || 'full', by(), now(), S.state));
      if (r && r.test) apply(E.opDelete(r, by(), now() + 1));
      toast(kind === 'tiny' ? '🌱 Tiny win counted' : '✅ Done!');
      if (S.mode === 'remind' || S.mode === 'evremind') B.closeWindow();
    },
    undo: function (id) { if (E.stepsOf(rec(id))) return openSteps(id); apply(E.opUndo(id, by(), now(), S.state)); },
    // The "Task Completed" box next to the time square (Tasks and Habits lists): done for now / this period, with Undo.
    tickDone: function (id) {
      if (E.stepsOf(rec(id))) return openSteps(id);
      var was = E.doneAt(S.state, id, now());
      if (was) { A.undo(id); toastUndo('Marked as not done', function () { A.done(id); }); }
      else { A.done(id); toastUndo('✅ Marked as done', function () { A.undo(id); }); }
    },
    stopTask: function (id) {
      if (!E.startOf(S.state, id, now())) return render();
      if (stopHeld(id)) return toast(STOP_WHY);
      apply(E.opStop(id, by(), now())); if (S.stepsBox) paintSteps(); toast('■ Stopped. Your ticks stay');
    },
    steps: function (id) { openSteps(id); },
    step: function (id, k) {   // k: small task | the moment whose period it is (0 = now)
      var i = k.slice(0, k.lastIndexOf('|')), t = +k.slice(k.lastIndexOf('|') + 1) || now(), x = (E.stepList(S.state, id, t) || []).filter(function (y) { return y.i === i; })[0]; if (!x) return;
      var was = E.doneAt(S.state, id, t), o = S.stepsBox; applyNow(E.opStep(S.state, id, i, !x.on, by(), now(), t)); paintLive();
      if (was || !E.doneAt(S.state, id, t)) return paintSteps();
      closeSteps(); if (o && o.onDone) return o.onDone();
      toastUndo('✅ Done!', undoStep);
      if (S.mode === 'remind' || S.mode === 'evremind') B.closeWindow();
    },
    stepsClose: function () { closeSteps(); },
    start: function (id) {
      var t = rec(id); if (!t || E.startOf(S.state, id, now())) return;
      if (S.r.paused) return toast('Everything is stopped. Resume first.');
      var m = strict() && t.mode ? allModes().filter(function (x) { return x.id === t.mode; })[0] : null, held = m && S.act && (S.act.src === 'event' || S.act.src === 'lock') && S.act.mode.id !== m.id;
      var go = function () { apply(E.opStart(id, m && !held ? m.id : '', by(), now())); closeSteps(); openSteps(id); toast('▶ Started' + (held ? '. ' + S.act.mode.name + ' Mode stays on.' : '')); };
      if (!m || held) return go();
      confirmBox('Start “' + t.title + '”?', (m.emoji || '🛡️') + ' ' + m.name + ' Mode stays on until every small task is checked.', '▶ Start', go);
    },
    snooze: function (id) {
      var p = E.opSnooze(S.state, id, by(), now());
      if (!p) return toast('No snoozes left today');
      apply(p); toast('⏸ Snoozed for ' + E.SNOOZE_MIN + ' min');
      if (S.mode === 'remind' || S.mode === 'evremind') B.closeWindow();
    },
    stopAll: function () {
      confirmBox('⛔ Stop Scaffold everywhere?', 'Every device goes back to normal: no locks, no pop-ups, no reminders, no notes. It stays off until you press Resume.', 'Stop everything', function () {
        apply(E.opPause(true, by(), now()));
      }, true);
    },
    resume: function () { apply(E.opPause(false, by(), now())); toast('▶️ Scaffold is back on'); },
    whatsapp: function () { B.openWhatsApp(); },
    dialer: function () { B.openDialer(); },
    openApp: function (pkg) { B.openApp(pkg); },
    appPicker: function () { openAppPicker(); },
    addToProject: function (pid) { addTasksToProject(pid); },
    close: function () {
      // "Later" on a task / habit pop-up closes it on every device (like "Got it" on notes).
      if (S.mode === 'remind' && S.modeTask) apply(E.opAck('pop:' + S.modeTask, by(), now()));
      B.closeWindow();
    },
    evGot: function () {   // closes this event reminder on every device (the key names the occurrence)
      if (S.mode === 'evremind' && S.modeTask) apply(E.opAck('evpop:' + S.modeTask, by(), now()));
      B.closeWindow();
    },
    openKeys: function () { openKeys(); },
    setSec: function (id) { S.setSec = id || ''; render(); window.scrollTo(0, 0); },
    nav: function (v) { if (S.pv) pvEnd(); if (S.tpl && !S.tpl.ed && v === 'calendar') S.tpl = null; if (v === 'settings') S.setSec = ''; if (v !== 'calendar') { S.calSel = {}; S.selSig = ''; } S.view = v; S.project = ''; try { if (v !== 'quick') localStorage.setItem('scaffold-view', v); } catch (e) {} render(); window.scrollTo(0, 0); },
    editHabit: function (id) { openHabitEditor(id && S.state.tasks[id] ? JSON.parse(JSON.stringify(S.state.tasks[id])) : null); },   // no id: the Habits list's ＋
    favTodo: function (id) {
      var t = S.state.todos[id]; if (!t) return;
      var c = clone(t); if (c.fav) delete c.fav; else c.fav = true;
      apply(E.opPut('todos', c, by(), now())); render(); toast(c.fav ? '⭐ Saved as Favorite' : 'Removed from Favorites');
    },
    again: function (id) { if (!S.state.todos[id]) return; apply(E.opAgain(S.state, id, by(), now())); render(); toastUndo('↻ Ready to do again', undoStep); },
    newTask: function (id, k) { openTodoEditor(k ? JSON.parse(k) : null); },
    tkSec: function (v) { lsSet('scaffold-tasks', v); render(); window.scrollTo(0, 0); },
    tkAll: function () { lsSet('scaffold-tasks-all', tkAll() ? '' : '1'); render(); window.scrollTo(0, 0); },
    template: function (i) { openHabitEditor(Object.assign({}, TEMPLATES[i])); },
    toggleHabit: function (id) { var h = S.state.tasks[id]; if (!h) return; var c = JSON.parse(JSON.stringify(h)); c.active = h.active === false; apply(E.opPut('tasks', c, by(), now())); toast(c.active ? '▶️ Habit on' : '⏸ Habit paused'); },
    editTodo: function (id, k) { openTodoEditor(id && S.state.todos[id] ? JSON.parse(JSON.stringify(S.state.todos[id])) : (k ? JSON.parse(k) : null)); },
    editProject: function (id) { openProjectEditor(id && S.state.projects[id] ? JSON.parse(JSON.stringify(S.state.projects[id])) : null); },
    openProject: function (id) { S.project = id; render(); window.scrollTo(0, 0); },
    backProjects: function () { S.project = ''; render(); },
    bringIn: function (key) {
      var vp = E.vaultProjects(S.state).filter(function (p) { return p.key === key; })[0]; if (!vp) return;
      var id = 'p_' + key;
      apply(E.opPut('projects', { id: id, name: vp.name, emoji: '🗂️', color: COLORS[Math.abs(hash(key)) % COLORS.length], vault: key, vaultPath: vp.path }, by(), now()));
      S.project = id; render(); toast('🗂️ ' + vp.name + ' is in Scaffold');
    },
    vaultTask: function (idx) {
      var p = S.state.projects[S.project], vp = p && vaultOf(p); if (!vp) return;
      var text = vp.items[+idx];
      openTodoEditor({ title: cleanItem(text), project: p.id, vault: { key: p.vault, path: vp.path, item: text }, emoji: '🎯', color: p.color });
    },
    editNote: function (id) { openNoteEditor(id && S.state.notes[id] ? JSON.parse(JSON.stringify(S.state.notes[id])) : null); },
    toggleNote: function (id) { var n = S.state.notes[id]; if (!n) return; var c = JSON.parse(JSON.stringify(n)); c.active = n.active === false; if (c.active) c.anchor = now(); apply(E.opPut('notes', c, by(), now())); },
    noteEdit: function (id) { S.noteEdit = id; render(); },
    noteEditCancel: function () { S.noteEdit = null; S.noteRte = null; render(); },
    noteEditSave: function (id) {
      var n = S.state.notes[id], rte = S.noteRte; if (!n || !rte) return;
      var text = rte.value();
      if (!E.plainNote(text).trim()) return toast('The note is empty');
      var c = JSON.parse(JSON.stringify(n)); c.anchor = c.anchor || c.ts; c.text = text;
      S.noteEdit = null; S.noteRte = null;
      apply(E.opPut('notes', c, by(), now())); render(); toast('Saved');
    },
    tickDesc: function (id, line) {   // a checklist box in a task's or habit's description, on its pop-up or lock screen
      var m = S.state.todos[id] ? 'todos' : 'tasks', r = S.state[m][id]; if (!r || !r.desc) return;
      var c = JSON.parse(JSON.stringify(r)); c.desc = noteTick(c.desc, +line); apply(E.opPut(m, c, by(), now()));
    },
    tickNote: function (id, line) { var n = S.state.notes[id]; if (!n) return; var c = JSON.parse(JSON.stringify(n)); c.anchor = c.anchor || c.ts; c.text = noteTick(c.text, +line); apply(E.opPut('notes', c, by(), now())); },
    dismissNote: function (id) { apply(E.opAck(id, by(), now())); delete S.noteSeen[id]; if (S.mode === 'note' && !E.pendingNotes(S.state, now()).filter(function (n) { return n.id !== id; }).length) B.closeWindow(); },
    calPrev: function () { calMove(-1); },
    calNext: function () { calMove(1); },
    calToday: function () { S.calDay = null; S.calScroll = null; if (calView() === 'range') { S.calRange = { from: E.dateKey(now()), n: calRange().n }; saveRange(); } render(); },
    calPick: function (key) {
      var tg = S.clickEv && S.clickEv.target && S.clickEv.target.closest ? S.clickEv.target : null;
      var c = tg && tg.closest('[data-sel]'), cell = tg && tg.closest('.cal-day');
      // Shift+click on an event inside a month day box picks it; a plain click opens it.
      if (c && S.clickEv.shiftKey && PLATFORM === 'desktop') return toggleSel(c.getAttribute('data-sel'));
      if (c) return A.editEvent(c.getAttribute('data-sel'));
      // A month day's number: that day's week (the same in the new event preview).
      if (cell && tg.closest('.cal-day > b')) { S.calDay = key; S.calView = 'week'; lsSet('scaffold-calview', 'week'); return render(); }
      // A month day box: a new all-day event on that day. "+N more" and the week view's day headers still open the day.
      if (cell && !(tg.closest('.chip.more'))) { var d0 = E.at(E.fromKey(key), '00:00'); return openEventEditor({ title: '', allDay: true, start: d0, end: E.at(E.addDays(d0, 1), '00:00') }); }
      S.calDay = key; S.calView = 'day'; lsSet('scaffold-calview', 'day'); render(); },
    calView: function (v) { if (v === 'range' && !calRange()) return; if (v !== 'range' && calView() === 'range') S.calDay = calRange().from; S.calView = v; if (!(S.pv && S.pv.out)) lsSet('scaffold-calview', v); render(); },
    calCals: function () { openCalendars(); },
    calMenu: function (id, k, el) { calMenu(id, el); },
    calNew: function () {
      promptBox('New calendar', 'Name', '', 'Create', function (name) {
        if (!name) return;
        calOp('create', { name: name, color: CAL_PAL[Math.abs(hash(name)) % CAL_PAL.length] }); calRefresh(); toast('📅 Creating “' + name + '” in Google…');
      });
    },
    calSub: function () {
      promptBox('Subscribe to a calendar', 'Their email address, or the calendar ID (Google: the calendar’s Settings → Integrate calendar)', '', 'Add', function (v) {
        if (!v) return; calOp('sub', { sub: v.trim() }); calRefresh(); toast('📅 Adding it from Google…');
      });
    },
    calJump: function (key) {
      if (S.mmDragged && Date.now() - S.mmDragged < 400) return;
      // A click opens that day's whole week (Sunday → Saturday); Shift+click opens just the day.
      var v = S.clickEv && S.clickEv.shiftKey ? 'day' : 'week';
      S.calView = v; lsSet('scaffold-calview', v);
      S.calDay = key; S.miniMonth = null; render();
    },
    miniPrev: function () { var m = S.miniMonth; S.miniMonth = new Date(m.getFullYear(), m.getMonth() - 1, 1); render(); },
    miniNext: function () { var m = S.miniMonth; S.miniMonth = new Date(m.getFullYear(), m.getMonth() + 1, 1); render(); },
    calShow: function (el) { apply(E.opPut('marks', { id: 'cal:' + el.getAttribute('data-id'), hidden: !el.checked }, by(), now())); },
    calMode: function (m) { S.calList = m === 'list'; lsSet('scaffold-callist', S.calList ? '1' : '0'); render(); },
    dayTag: function (k, x, el) { var r = el.getBoundingClientRect(); dayMenu(el, r.left, r.bottom + 4, true); },
    templates: function () { S.tpl = { ed: null }; S.calSel = {}; render(); window.scrollTo(0, 0); },
    tplBack: function () { S.tpl = null; render(); },
    tplNew: function () { tplNew(); },
    tplEdit: function (id) { var t = (S.state.cfg || {})[id]; if (!t) return; S.tpl = { ed: clone(t), page: 0 }; render(); window.scrollTo(0, 0); },
    tplApply: function (id) { var t = (S.state.cfg || {})[id]; if (t) tplApply(t); },
    tplDel: function (id) { var t = (S.state.cfg || {})[id]; if (t) confirmBox('Delete “' + t.name + '”?', 'The days it was applied to keep their events.', 'Delete', function () { apply(E.opDel('cfg', t, by(), now())); render(); toastUndo('Template deleted', undoThis(), 8000); }, true); },
    tplInfo: function () { tplInfoBox(S.tpl.ed, 'OK', function (t) { S.tpl.ed = t; S.tpl.dirty = true; render(); }); },
    tplCopy: function () { tplCopyDay(); },
    tplPage: function (n) { S.tpl.page = (S.tpl.page || 0) + (+n); render(); },
    tplCancel: function () { var out = function () { S.tpl = S.tpl.back ? null : { ed: null }; render(); }; if (S.tpl.dirty) confirmBox('Leave without saving?', S.tpl.isNew ? 'This template isn’t saved yet.' : 'Your changes to this template will be lost.', 'Leave', out, true, true); else out(); },
    tplSave: function () { tplSave(); },
    chainAdd: function () { tplItemEdit({ len: 60 }, true); },
    chainLen: function (i, by5) { var x = tplItem(i); x.len = Math.max(5, Math.min(1435, (by5 > 0 ? Math.floor(x.len / 5) : Math.ceil(x.len / 5)) * 5 + (+by5))); S.tpl.dirty = true; render(); },
    pvNext: function () { if (S.pv.pick) pvWithPick(); else pvGo({ blank: true }); },   // Continue, or Skip: the day and the time are typed
    pvClose: function () { pvClose(); },
    editEvent: function (id) {
      if (!id) { S.calSel = {}; return previewEvent(); }   // ＋ Event: first the calendar preview
      if (S.clickEv && S.clickEv.shiftKey && PLATFORM === 'desktop' && S.view === 'calendar') return toggleSel(id);   // Shift+click: add to / drop from the selection
      if (selCount()) S.calSel = {};
      var all = evAll(), e = id && all[id] ? JSON.parse(JSON.stringify(all[id])) : null;
      if (e && e.virt) e = JSON.parse(JSON.stringify(S.state.events[e.virt]));   // not on Google yet: edit the whole series
      if (e) { delete e.synced; delete e.gupd; }
      openEventEditor(e);
    },
    period: function (kid) {
      var i = kid.indexOf(':'), k = kid.slice(0, i), id = kid.slice(i + 1);
      var bl = myBlocks(k, id).filter(function (b) { return b.end > now(); });
      if (!bl.length) return newPeriod(k, id);
      S.calHi = { k: k, id: id }; S.view = 'calendar'; S.project = '';
      S.calDay = E.dateKey(bl[0].start); S.calScroll = Math.max(0, (new Date(bl[0].start).getHours() - 1) * HOUR_PX);
      if (calView() !== 'week' && calView() !== 'day') { S.calView = 'week'; lsSet('scaffold-calview', 'week'); }
      closeModal(); window.scrollTo(0, 0);
    },
    addPeriod: function () { if (S.calHi) newPeriod(S.calHi.k, S.calHi.id); },
    hiOff: function () { S.calHi = null; render(); },
    sessEnd: function (key) { sessPut(key, { done: now() }); toast('⏹ Session ended'); if (S.modalOpen) closeModal(); },
    sessConclude: function (key, id) { if (viaSteps(id, 0, function () { A.sessConclude(key, id); })) return; concludeTask(id); sessPut(key, { done: now() }); toast('✅ Task concluded'); if (S.modalOpen) closeModal(); },
    sessHabit: function (key, id) { if (viaSteps(id, sessDayT(key), function () { A.sessHabit(key, id); })) return; var p = sessPeriod(key, id); if (p) apply(E.opSetDone(id, p, true, by(), now(), S.state)); sessPut(key, { done: now() }); toast('✅ Done for the Day'); if (S.modalOpen) closeModal(); },
    sessHabitUndo: function (key, id) { if (E.stepsOf(rec(id))) return openSteps(id, sessDayT(key)); var p = sessPeriod(key, id); if (p) apply(E.opSetDone(id, p, false, by(), now(), S.state)); toast('Undone'); if (S.modalOpen) closeModal(); },
    sessReopen: function (key) { sessPut(key, { done: 0 }); toast('Session reopened'); if (S.modalOpen) closeModal(); },
    sessTick: function (key, id) { if (viaSteps(id, 0, function () { A.sessTick(key, id); })) return; concludeTask(id); toast('✅ Task concluded'); if (S.modalOpen) closeModal(); },
    sessHabitTick: function (key, id) {   // a habit picked for a project's session: done for the session's day, the session goes on
      if (E.stepsOf(rec(id))) return openSteps(id, sessDayT(key));
      var p = sessPeriod(key, id), on = !E.doneAt(S.state, id, sessDayT(key)); if (p) apply(E.opSetDone(id, p, on, by(), now(), S.state));
      toast(on ? '✅ Done for the Day' : 'Undone'); if (S.modalOpen) closeModal();
    },
    sessAdd: function (key, pid) {
      var have = ((S.state.sess || {})[key] || {}).tasks || [];
      pickTasks('Add tasks to this session', openTasksOf(pid, sessDayT(key)).filter(function (t) { return have.indexOf(t.id) < 0; }), function (ids) { sessPut(key, { tasks: have.concat(ids) }); if (S.modalOpen) closeModal(); });
    },
    editMode: function (id) { openModeEditor(id && S.state.modes[id] ? JSON.parse(JSON.stringify(S.state.modes[id])) : null); },
    editUnblock: function (id) { openUnblockEditor(id); },
    modeOn: function (id) { if (S.act && S.act.src !== 'manual') return toast('A mode from an event, a started task or a deadline lock is on'); turnOnBox(id); },
    modeOff: function () { if (!S.act || S.act.src !== 'manual') return; apply(E.opPut('cfg', { id: 'modeOn', mode: '', at: now(), until: 0 }, by(), now())); toast('Mode off'); },
    modeChip: function () {
      var a = S.act; if (!a) return;
      if (a.src !== 'manual') { S.view = 'modes'; return render(); }   // its page says what triggers it and when it ends
      confirmBox('Turn off ' + a.mode.name + ' Mode?', ((whyNow() || [{}])[0].line || 'You turned it on by hand') + '.', 'Turn off', function () { A.modeOff(); });
    },
    guardAct: function (what, id) { B.guard(what, id); },
    histToggle: function (id, key) {
      var x = E.habitHistory(S.state, id, now()).filter(function (i) { return i.key === key; })[0]; if (!x) return;
      if (x.s === 'off') return toast('Off day. Hold it to turn it on.');
      if (E.stepsOf(rec(id)) && E.itemKey(S.state, id, now()) === E.compKey(id, key)) return openSteps(id, 0, null, function () { paintTrack(id); });
      var was = x.s === 'full' || x.s === 'tiny';
      var put = function (v) { var p = E.opSetDone(id, key, v, by(), now(), S.state); apply(p); E.merge(S.state, p); S.ev = null; S.evIx = null; paintTrack(id); };
      put(!was);
      toastUndo(was ? 'Marked as not done' : '✅ Marked as done', function () { put(was); });
    },
    // Hold a day in the habit tracking: it stops counting (an "off day"), or counts again.
    histHold: function (id, key) {
      var h = E.habitHistory(S.state, id, now()).filter(function (i) { return i.key === key; })[0], wasOff = h ? h.off : true;
      var put = function () { var p = E.opToggleOff(S.state, id, key, by(), now()); if (p) { apply(p); paintTrack(id); } };
      put(); toastUndo(wasOff ? '📅 Turned on' : '💤 Off day: it won’t count', put);
    },
    perm: function (n) { B.openPermission(n); },
    test: function (k) {
      if (k === 'lock') {
        var d = new Date(); d.setSeconds(0, 0);
        apply(E.opTask({ title: 'Test lock: tap “I did it”', emoji: '🧪', dueOn: true, due: hm(d), rfrom: hm(d), rto: hm(d), days: [d.getDay()], push: 'nag', lock: true, remind: 30, color: '#ff7a90', test: true }, by(), now()));
        toast('🧪 Test lock sent to all devices');
      } else if (k === 'remind') {
        var p = { log: {} }; p.log[E.uid()] = { type: 'test-remind', ts: now(), by: by() };
        apply(p); toast('🧪 Test reminder sent to all devices');
      } else { if (k === 'update') { S.updClick = now(); S.updShow = 0; S.updStale = 0; paintUpd(); } B.test(k); }
    },
    copyCode: function () { copy(S.local.syncCode); },
    newCode: function () {
      var a = new Uint32Array(5); crypto.getRandomValues(a);
      var code = [0, 1, 2, 3].map(function (i) { return WORDS[a[i] % WORDS.length]; }).join('-') + '-' + (1000 + a[4] % 9000);
      B.setLocal('syncCode', JSON.stringify(code));
    },
    joinCode: function () {
      var raw = (document.getElementById('join-code').value || '').trim();
      if (Pair.valid(raw)) return joinWith(raw);   // the 6-character code from "Add a device"
      var v = raw.toLowerCase().replace(/\s+/g, '-');
      if (!/^[a-z]+(-[a-z]+){3}-\d{4}$/.test(v)) return toast('Type the 6-character code from your other device, like K7M-Q2P');
      B.setLocal('syncCode', JSON.stringify(v)); toast('🔗 Joined');
    },
    addDevice: function () { addDeviceBox(); },
    setupName: function () { B.setLocal('deviceName', JSON.stringify((document.getElementById('setup-name').value || '').trim() || 'Device')); setupNext(1); },
    setupJoin: function (v) { S.setupJoin = v === '1'; render(); },
    setupFirst: function () { A.newCode(); setupNext(2); },
    setupGo: function (v) { if (+v === 2 && !S.local.syncCode) return; setupNext(+v); },
    setupStrict: function () { apply(E.opPut('cfg', { id: 'strict', on: true }, by(), now())); toast('🔒 Presence features on'); setupNext(5); },
    startNag: function () { var on = !E.startNagOn(S.state); apply(E.opPut('cfg', { id: 'evstart', on: on }, by(), now())); toast(on ? '📣 Every event starts with a nag' : 'Automatic event nags off'); },
    toggleStrict: function () {
      if (!strict()) return confirmBox('Turn on presence features?', 'Scaffold will be able to lock your devices and block apps. You can always use ⛔ Stop all.', 'Turn on', function () { apply(E.opPut('cfg', { id: 'strict', on: true }, by(), now())); toast('🔒 Presence features on'); });
      if ((S.r.lock && !S.r.paused) || E.activeMode(S.state, now(), S.r)) return toast('Can’t turn off while a lock or mode is running');
      apply(E.opPut('cfg', { id: 'strict', on: false }, by(), now())); toast('Presence features off');
    },
    fullCode: function () { S.showFull = !S.showFull; render(); },
    leaveSync: function () { confirmBox('Disconnect sync?', 'This device keeps its data but stops syncing.', 'Disconnect', function () { B.setLocal('syncCode', '""'); }); },
    saveName: function () { B.setLocal('deviceName', JSON.stringify(document.getElementById('dev-name').value.trim() || 'Device')); toast('Saved'); },
    saveBlocklist: function () {
      var list = document.getElementById('blocklist').value.split(/[,\n]/).map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
      B.setLocal('blocklist', JSON.stringify(list)); toast('Saved');
    },
    autostart: function (el) { B.setLocal('autostart', JSON.stringify(el.checked)); },
    celebrate: function (el) { B.setLocal('celebrate', JSON.stringify(el.checked)); if (el.checked && B.celebrate) B.celebrate(); },
    saveVault: function () { B.setLocal('vaultPath', JSON.stringify(document.getElementById('vault-path').value.trim())); toast('Looking for your projects…'); },
    gSignIn: function () { if (!B.google) return toast('Update Scaffold to sign in with Google'); B.google('signin'); S.local.gsign = { busy: true }; render(); },
    webReload: function () { B.reloadApp(); },
    webPushOn: function () { B.enablePush().then(function (e) { toast(e ? '⚠️ ' + e : '✅ Reminders will arrive while Scaffold is closed'); render(); }); },
    webPushOff: function () { B.disablePush().then(function () { toast('Turned off'); render(); }); },
    webNotif: function () { B.askNotifications().then(function (p) { toast(p === 'granted' ? '🔔 Notifications are on' : p === 'denied' ? 'Notifications are blocked: allow them in your browser or phone settings' : 'Notifications aren’t available here'); render(); }); },
    gCancel: function () { B.google('cancel'); S.local.gsign = {}; render(); },
    gSignOut: function () {
      confirmBox('Disconnect Google Calendar?', PLATFORM === 'web' ? 'On this device: Google events leave Scaffold. Nothing is deleted from Google.' : 'On every device: Google events leave Scaffold, and Scaffold stops sending events to Google. Nothing is deleted from Google.', 'Disconnect', function () { B.google('signout'); toast('Disconnected'); });
    },
    copyScript: function () { copy(window.GCAL_SCRIPT.replace('__SECRET__', S.local.calSecret || '')); },
    saveFb: function () {
      var v = document.getElementById('fb-url').value.trim().replace(/\/+$/, '');
      if (v && !/^https:\/\/[\w.-]+\.(firebaseio\.com|firebasedatabase\.app)$/.test(v)) return toast('Paste the database URL, like https://name-default-rtdb.firebaseio.com');
      apply(E.opPut('cfg', { id: 'fb', url: v }, by(), now())); toast(v ? '⚡ Instant sync on: every device gets it in a moment' : 'Instant sync off');
    },
    saveCal: function () {
      var v = document.getElementById('cal-url').value.trim();
      if (v && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(v)) return toast('Paste the Web app URL ending in /exec');
      B.setLocal('calUrl', JSON.stringify(v)); toast(v ? '📅 Connecting…' : 'Disconnected');
    }
  };
  function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; }
  function copy(text) { try { navigator.clipboard.writeText(text); toast('Copied'); } catch (e) { toast('Could not copy'); } }
  function cleanItem(t) { return String(t).replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g, function (_, a, b) { return b || a; }).replace(/#\w+/g, '').replace(/\s+/g, ' ').trim().slice(0, 80); }
  function vaultOf(p) { return p && p.vault ? E.vaultProjects(S.state).filter(function (v) { return v.key === p.vault; })[0] : null; }

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-a]'); if (!el || el.disabled) return;
    if (S.dragEnded && Date.now() - S.dragEnded < 400 && el.closest('.cal-grid')) { e.preventDefault(); return; }
    // A lock or reminder that just popped up ignores clicks for a moment: a click meant for something else must not dismiss it.
    if (S.guardUntil > Date.now() && el.closest('.block, .remind') && /^(done|step|snooze|evGot)$/.test(el.getAttribute('data-a'))) { e.preventDefault(); return; }
    var fn = A[el.getAttribute('data-a')];
    if (fn) { e.preventDefault(); e.stopPropagation(); S.clickEv = e; fn(el.getAttribute('data-id'), el.getAttribute('data-k'), el); S.clickEv = null; }
  });
  document.addEventListener('change', function (e) {
    var el = e.target.closest('[data-change]'); if (el && A[el.getAttribute('data-change')]) A[el.getAttribute('data-change')](el);
  });

  // ---------- render ----------
  // Phones: a pop-up or note left alone for a minute closes (it kept the screen on, draining the battery while the user
  // is asleep or away); its notification stays. Any touch or key press starts the minute again.
  var POP_IDLE = 60000;
  function popIdle(on) {
    if (!on) { clearTimeout(S.popIdleT); S.popIdleT = 0; return; }
    if (!S.popIdleT) S.popIdleT = setTimeout(function () { S.popIdleT = 0; if (B.popupTimeout) B.popupTimeout(); }, POP_IDLE);
  }
  ['pointerdown', 'keydown', 'input'].forEach(function (ev) {
    document.addEventListener(ev, function () { if (S.popIdleT) { clearTimeout(S.popIdleT); S.popIdleT = 0; popIdle(true); } }, true);
  });
  function render() {
    load();
    if (S.qaAway && !S.modalOpen) { S.qaAway = false; S.qaBack = true; }   // Quick Access's "New…" window closed: zoom in again
    document.body.className = 'p-' + PLATFORM + ' m-' + S.mode;
    var notes = S.r.notes;
    popIdle(PLATFORM === 'android' && !!(notes.length || ((S.mode === 'remind' || S.mode === 'evremind') && !(S.r.lock && !S.r.paused))));
    if (notes.length && (S.mode === 'note' || PLATFORM === 'android' || PLATFORM === 'web')) return paint(noteView(notes[0], notes.length));
    if (S.mode === 'note') return B.closeWindow();
    var lockHere = S.r.lock && !S.r.paused && PLATFORM !== 'web';   // a browser can't lock anything
    if (lockHere) return paint(blockView(S.r.lock));
    if (S.mode === 'closeprog') return paint(closeProgView());
    if (S.mode === 'block') { S.mode = 'main'; if (PLATFORM === 'desktop') return B.closeWindow(); }
    if (S.mode === 'evremind') { var evk = (S.state.acks || {})['evpop:' + S.modeTask], evp = !S.r.paused && !(evk && evk.at >= E.lastEventReminder(S.state, S.modeTask, now())) && !E.startPopOver(S.state, S.modeTask, now()) && (/^(habit|todo):/.test(S.modeTask) ? advRemindView(S.modeTask) : evRemindView(S.modeTask)); return evp ? paint(evp) : B.closeWindow(); }
    if (S.mode === 'remind') {
      var it = item(S.modeTask), ak = (S.state.acks || {})['pop:' + S.modeTask];
      if (!S.popAt) S.popAt = now();
      if (ak && ak.at > S.popAt - 60000) return B.closeWindow();   // "Later" tapped on another device (this round)
      if (it && it.began) S.popBeg = S.modeTask;
      if (it && !it.began && S.popBeg === S.modeTask) return B.closeWindow();   // stopped here or on another device
      if (it && !it.done && !S.r.paused) return paint(remindView(it));
      return B.closeWindow();
    }
    if (S.mode === 'main' && setupStep()) return paint(setupView());
    paint(shell());
  }
  var appsSent = false;
  function paint(html) {
    if (S.mode === 'main' && S.state) try { adoptDevice(); moveMarks(); } catch (e) {}
    if (!appsSent && S.mode === 'main' && S.state) { appsSent = true; setTimeout(function () { try { publishAndroidApps(); } catch (e) {} }, 3000); }
    var full = /^<section class="(block|remind)/.exec(html), key = full ? full[1] + (S.r.lock ? S.r.lock.id : S.modeTask) : '';
    if (key && key !== S.guardKey) { S.guardUntil = Date.now() + 1500; S.guardKey = key; } else if (!key) S.guardKey = '';
    // Keep the scroll position of the same pop-up / note / description across a repaint (e.g. after ticking a box).
    var keep = {}; $app.querySelectorAll('[data-sk]').forEach(function (el) { if (el.scrollTop) keep[el.getAttribute('data-sk')] = el.scrollTop; });
    if (!/^<section class="block/.test(html)) closeAppPicker();   // the lock ended: no app picker without it
    var qz = qaBefore(); $app.innerHTML = html; qaAfter(qz);
    $app.querySelectorAll('[data-sk]').forEach(function (el) { var v = keep[el.getAttribute('data-sk')]; if (v) el.scrollTop = v; });
    paintSteps(); paintLive(); tick(); wireTimeline(); wireMini(); wireMonth(); wireSwipe(); sizeMarks(); fitHead(); fitMonth(); fitHead(); wirePv(); wireTpl(); wireQuick(); showMade();
    var ne = $app.querySelector('.note-edit .rte'); if (ne) { S.noteRte = wireRte(ne, $app.querySelector('.note-edit .rte-bar')); ne.focus(); }
  }

  function shell() {
    var views = { quick: quickView, today: todayView, calendar: calendarView, tasks: tasksView, notes: notesView, modes: modesView, settings: settingsView };
    var tabs = [['today', '☀️', 'Today'], ['calendar', '📅', 'Calendar'], ['tasks', '✅', 'Tasks'], ['notes', '📌', 'Notes'], ['modes', '🛡️', 'Modes']];
    var nav = tabs.map(function (t) { return '<button class="tab' + (S.view === t[0] ? ' on' : '') + '" data-a="nav" data-id="' + t[0] + '"><span>' + t[1] + '</span>' + t[2] + '</button>'; }).join('');
    return '<header class="top">' +
      '<div class="brand"><span class="logo"></span> Scaffold</div><div class="top-r">' +
      modeChip() + (S.r.paused ? '<button class="pill go" data-a="resume">▶ Resume</button>' : '<button class="pill stop" data-a="stopAll">⛔ Stop all</button>') +
      (S.view === 'quick' ? '' : '<button class="gear qa-ic" data-a="nav" data-id="quick" data-tip="Quick Access" aria-label="Quick Access">' + QI.quick + '</button>') +
      '<button class="gear' + (S.view === 'settings' ? ' on' : '') + '" data-a="nav" data-id="settings" data-tip="Settings">⚙️</button></div>' +
      '</header>' +
      (S.r.lock && !S.r.paused ? '<div class="banner lockb">🔒 ' + esc((whyNow() || [{ short: S.r.lock.task.title + ' is overdue' }])[0].short) + ': every device is in ' + esc(lockModeName(S.r.lock.task)) + ' Mode' + ' until it is done.</div>' : '') +
      (S.r.notes.length && PLATFORM !== 'android' && PLATFORM !== 'web' ? '<div class="banner noteb">📌 ' + S.r.notes.length + ' note' + (S.r.notes.length > 1 ? 's' : '') + ' waiting: ' + esc(E.noteTitle(S.r.notes[0].note).slice(0, 60)) + '</div>' : '') +
      (S.r.paused ? '<div class="banner">Scaffold is <b>OFF on every device</b>. Nothing will lock or pop up until you press Resume.</div>' : '') +
      '<main class="view">' + views[S.view]() + '</main>' +
      '<nav class="tabs">' + nav + '</nav>';
  }

  function ring(frac, size, stroke, color, inner) {
    var r = (size - stroke) / 2, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(1, frac || 0)));
    return '<div class="ring" style="width:' + size + 'px;height:' + size + 'px">' +
      '<svg viewBox="0 0 ' + size + ' ' + size + '"><circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" stroke-width="' + stroke + '" class="ring-bg"/>' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" stroke-width="' + stroke + '" stroke="' + color + '" stroke-dasharray="' + c + '" stroke-dashoffset="' + off + '" class="ring-fg" transform="rotate(-90 ' + size / 2 + ' ' + size / 2 + ')"/></svg>' +
      '<div class="ring-in">' + inner + '</div></div>';
  }
  function pctColor(p) { return p == null ? '#7c9cff' : p >= 80 ? '#5ed3a8' : p >= 50 ? '#ffb86b' : '#ff7a90'; }

  // ---------- Quick Access: the starting page ----------
  // A click on a small button makes something new; holding or dragging it shows an eye further out: it slides along
  // the line to the eye and nowhere else, and dropping it there opens that tab instead. Let go anywhere else, it slides back. The big one opens Today.
  // On computers it opens as soon as the button reaches the eye, without the drop (user, 2026-12-25).
  function qi(p) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; }
  var QI = {
    quick: qi('<circle cx="12" cy="12" r="3.6" fill="currentColor"/>' + [[4.5, 5.5], [19.5, 5.5], [4.5, 18.5], [19.5, 18.5]].map(function (d) { return '<rect x="' + (d[0] - 1.6) + '" y="' + (d[1] - 1.6) + '" width="3.2" height="3.2" rx=".7" transform="rotate(45 ' + d[0] + ' ' + d[1] + ')"/>'; }).join('')),
    sun: qi('<circle cx="12" cy="12" r="4.2" fill="currentColor"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3 7 7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"/>'),
    modes: qi('<path d="M3.5 11 12 4l8.5 7"/><path d="M5.8 9.6V20h12.4V9.6"/><path d="M10 20v-5.5h4V20"/>'),
    calendar: qi('<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 2.8v4M16 2.8v4"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" stroke-width="2.4"/>'),
    notes: qi('<rect x="5" y="4.5" width="14" height="16.5" rx="2.2"/><path d="M9 2.8v3.4M12 2.8v3.4M15 2.8v3.4M8.6 11h6.8M8.6 14h6.8M8.6 17h4"/>'),
    tasks: qi('<path d="M20 11.5V18a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 18V6.5A2.5 2.5 0 0 1 6 4h9.5"/><path d="m8.5 11.5 3.3 3.3L21 5"/>'),
    eye: qi('<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/>')
  };
  var QB = [['modes', -1, -1, '#ffb86b', 'New restriction mode', 'Modes'], ['calendar', 1, -1, '#7c9cff', 'New event', 'Calendar'], ['notes', -1, 1, '#c58cff', 'New note', 'Notes'], ['tasks', 1, 1, '#5ed3a8', 'New task', 'Tasks']];
  function quickView() {
    return '<section class="qa' + (isMobile() ? ' ph' : '') + (S.qaAway ? ' away' : '') + '"><div class="qa-in"><svg class="qa-line" aria-hidden="true"><line/></svg><span class="qa-eye">' + QI.eye + '</span>' +
      '<button type="button" class="qa-today" data-a="nav" data-id="today" data-tip="Today" aria-label="Today">' + QI.sun + '</button>' +
      QB.map(function (b) { return '<button type="button" class="qa-b" data-q="' + b[0] + '" style="--c:' + b[3] + ';--x:' + b[1] + ';--y:' + b[2] + '" data-tip="' + b[4] + '" aria-label="' + b[4] + '" aria-description="Drag outwards to open ' + b[5] + '">' + QI[b[0]] + '</button>'; }).join('') + '</div></section>';
  }
  // Two kinds of device: mobile (phone and tablet) and computers. What is made for the phone is for the tablet too (user, 2026-12-25).
  function isMobile() { return PLATFORM === 'android' || (PLATFORM !== 'desktop' && matchMedia('(pointer: coarse)').matches); }
  // What the styles call a phone: every mobile device, and a computer's window that narrow.
  function sizeMarks() { [520, 560].forEach(function (w) { document.documentElement.classList.toggle('w' + w, isMobile() || matchMedia('(max-width: ' + w + 'px)').matches); }); }
  sizeMarks(); window.addEventListener('resize', sizeMarks);
  function calm() { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  // Quick Access zooms out when it is left and zooms in when it comes back (styles.css, .qa-ghost and .qa-zin). The page being left is a
  // copy that fades on top, so the new one works right away. A "New…" window opened from it covers it: it zooms out behind the window
  // (class away) and back in when the window closes. Leaving midway goes on from the size it has at that moment.
  function qaBefore() {
    var main = $app.querySelector('main.view'), qa = main && main.querySelector('.qa');
    var go = !qa && S.view === 'quick' && document.querySelector('.qa-ghost.out'), gc = go && getComputedStyle(go), gz = gc && { at: gc.transform, op: gc.opacity };   // coming back while it still zooms out
    if (!qa !== (S.view !== 'quick')) document.querySelectorAll('.qa-ghost').forEach(function (g) { g.remove(); });   // turned around midway; a plain redraw lets it finish
    if (!main || calm() || document.hidden) return null;
    if (qa) { var c = getComputedStyle(qa), z = { qa: qa, at: c.transform, op: c.opacity }; qa.style.animation = qa.style.transition = 'none'; qa.style.transform = 'none'; z.box = qa.getBoundingClientRect(); return z; }
    if (S.view !== 'quick') return null;
    var sc = []; main.querySelectorAll('*').forEach(function (e) { if (e.scrollTop || e.scrollLeft) sc.push([e, e.scrollTop, e.scrollLeft]); });   // moving it forgets them
    return { page: main, box: main.getBoundingClientRect(), mid: gz, sc: sc };
  }
  function qaAfter(z) {
    var main = $app.querySelector('main.view'), qa = main && main.querySelector('.qa'), back = S.qaBack; S.qaBack = false; if (!z || !main) return;
    if (qa) {
      if (z.page) { qaGhost(z.page, z.box, 'page'); z.sc.forEach(function (x) { x[0].scrollTop = x[1]; x[0].scrollLeft = x[2]; }); if (z.mid) { qa.style.setProperty('--from', z.mid.at === 'none' ? 'scale(1)' : z.mid.at); qa.style.setProperty('--op', z.mid.op); } qa.classList.add('qa-zin'); }
      else if (S.qaAway) { if (+z.op > 0) { qa.style.transition = 'none'; qa.style.transform = z.at; qa.style.opacity = z.op; qa.offsetWidth; qa.style.transition = qa.style.transform = qa.style.opacity = ''; } }   // redrawn while it zooms out: goes on
      else if (back || +z.op < 1) { qa.style.setProperty('--from', z.at === 'none' ? 'scale(1)' : z.at); qa.style.setProperty('--op', z.op); qa.classList.add('qa-zin'); }
      return;
    }
    if (!z.qa) return;
    if (+z.op) { z.qa.className = 'qa' + (isMobile() ? ' ph' : ''); z.qa.style.cssText = ''; var g = qaGhost(z.qa, z.box, 'out'); g.style.setProperty('--from', z.at === 'none' ? 'scale(1)' : z.at); g.style.setProperty('--op', z.op); }   // else it was already away behind a window
    main.classList.add('qa-next'); setTimeout(function () { main.classList.remove('qa-next'); }, 900);
  }
  function qaGhost(el, box, kind) {
    var g = document.createElement('div'); g.className = 'qa-ghost ' + kind; g.setAttribute('aria-hidden', 'true'); g.setAttribute('inert', '');
    g.style.left = box.left + 'px'; g.style.top = box.top + 'px'; g.style.width = box.width + 'px'; g.style.height = box.height + 'px';
    g.appendChild(el); document.body.appendChild(g);
    var fin = function (e) { if (!e || e.target === g) g.remove(); };
    g.addEventListener('animationend', fin); setTimeout(fin, 900);   // a slow phone starts it late; a hidden window never ends it
    return g;
  }
  function quickNew(k) {
    if (k === 'calendar') A.editEvent(); else if (k === 'notes') A.editNote(); else if (k === 'modes') A.editMode(); else A.newTask();
    var q = $app.querySelector('main .qa'); if (!q || !S.modalOpen) return;
    var c = getComputedStyle(q), t = c.transform, o = c.opacity; q.classList.remove('qa-zin'); q.style.transform = t; q.style.opacity = o; q.offsetWidth;   // still zooming in: goes on from there
    S.qaAway = true; q.style.transform = q.style.opacity = ''; q.classList.add('away');
  }
  // The mouse is still down when the new page is already there: letting go must not click anything on it.
  function eatClick() {
    var eat = function (e) { e.preventDefault(); e.stopPropagation(); }, off = function () { document.removeEventListener('click', eat, true); document.removeEventListener('pointerdown', off, true); document.removeEventListener('pointerup', up, true); };
    var up = function () { setTimeout(off, 0); };
    document.addEventListener('click', eat, true); document.addEventListener('pointerdown', off, true); document.addEventListener('pointerup', up, true);
  }
  function wireQuick() {
    var box = $app.querySelector('.qa-in'); if (!box) return;
    var eye = box.querySelector('.qa-eye'), svg = box.querySelector('.qa-line'), line = svg.firstChild, skip = 0, back = null, desk = !isMobile();   // back: ends a slide back at once
    box.querySelectorAll('.qa-b').forEach(function (b) {
      var q = QB.filter(function (x) { return x[0] === b.getAttribute('data-q'); })[0], d = null;
      // p = how far along the line it is, in px (0 = its place, d.L = the eye).
      function draw(d) {
        var dx = d.ux * d.p, dy = d.uy * d.p;
        line.setAttribute('x1', d.bx + dx); line.setAttribute('y1', d.by + dy); line.setAttribute('x2', d.ex); line.setAttribute('y2', d.ey);
        b.style.setProperty('--dx', dx + 'px'); b.style.setProperty('--dy', dy + 'px'); eye.classList.toggle('hit', d.hit);
      }
      function show() {
        if (!d || d.on) return; if (!b.isConnected) { d = null; return; }   // the page was redrawn under the finger: holding a button that is gone would stop all redraws
        if (back) back(); d.on = true; S.dragging = true; S.qaCancel = function () { end(false); };
        var R = box.getBoundingClientRect(), r = b.getBoundingClientRect(), cx = r.left + r.width / 2, w = b.offsetWidth;
        d.bx = cx - R.left; d.by = r.top - R.top + r.height / 2;
        var far = Math.max(w, Math.min(w * 1.82, (q[1] < 0 ? cx : window.innerWidth - cx) - 22));   // the eye stays on screen
        d.ex = d.bx + q[1] * far; d.ey = d.by + q[2] * far; d.L = far * Math.SQRT2; d.ux = q[1] * Math.SQRT1_2; d.uy = q[2] * Math.SQRT1_2;
        eye.style.left = d.ex + 'px'; eye.style.top = d.ey + 'px'; box.style.setProperty('--qc', q[3]); box.classList.add('hold'); b.classList.add('held'); draw(d);
        try { navigator.vibrate && navigator.vibrate(10); } catch (e) {}
      }
      function end(go) {
        if (!d) return; var was = d; d = null; clearTimeout(was.timer); if (!was.on) return;
        S.qaCancel = null; skip = Date.now(); var open = go && was.hit, from = was.p, t0 = performance.now(), guard;
        var fin = function () {
          if (back !== fin) return; back = null; clearTimeout(guard); S.dragging = false; was.p = 0; draw(was); b.classList.remove('held');
          render();   // what arrived meanwhile
        };
        if (open) { S.dragging = false; return A.nav(q[0]); }   // it zooms out from where it was dropped
        back = fin; was.hit = false; box.classList.remove('hold');   // the line and the eye fade out (styles.css)
        if (calm()) return fin();
        guard = setTimeout(fin, 400);   // a hidden window gets no animation frames
        (function step(t) {
          if (back !== fin) return; var k = Math.min(1, Math.max(0, (t - t0) / 220)); was.p = from * Math.pow(1 - k, 3); draw(was);
          if (k < 1) requestAnimationFrame(step); else fin();
        })(t0);
      }
      b.addEventListener('pointerdown', function (e) {
        if (e.button) return; d = { x: e.clientX, y: e.clientY, p: 0, hit: false }; d.timer = setTimeout(show, 280);
        try { b.setPointerCapture(e.pointerId); } catch (x) {}
      });
      b.addEventListener('pointermove', function (e) {
        if (!d) return; if (e.pointerType === 'mouse' && !e.buttons) return end(false);   // let go where this window couldn't see it
        var dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (!d.on) { if (Math.abs(dx) + Math.abs(dy) < 9) return; show(); }
        d.p = Math.min(d.L, Math.max(0, dx * d.ux + dy * d.uy)); d.hit = d.p > (desk ? d.L - b.offsetWidth / 2 - 10 : d.L * .62); draw(d);   // desk: its side touches the eye
        if (desk && d.hit) { eatClick(); end(true); }
      });
      b.addEventListener('pointerup', function () { end(true); });
      b.addEventListener('pointercancel', function () { end(false); });
      b.addEventListener('lostpointercapture', function () { end(false); });   // after a normal release there is nothing left to end
      b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      b.addEventListener('click', function () { if (Date.now() - skip < 400) return; quickNew(q[0]); });
    });
  }

  // ---------- Today ----------
  function todayView() {
    var r = S.r, st = E.stats(S.state, now(), 7);
    if (!live('tasks').length && !live('todos').length) return welcome();
    var pct = st.week == null ? null : Math.round(st.week * 100);
    var isLater = function (i) { return i.type === 'todo' && !i.done && i.status !== 'late' && (i.future || !i.hasDue); };
    var todayItems = r.items.filter(function (i) { return !isLater(i); }), later = r.items.filter(isLater);
    var sessions = blocksNow().map(sessionCard).join('');
    var next = todayItems.filter(function (i) { return !i.done; })[0];
    var hero = '<section class="hero">' +
      ring(pct == null ? 0 : pct / 100, 132, 12, pctColor(pct), '<b>' + (pct == null ? '–' : pct + '%') + '</b><small>habits · last 10</small>') +
      '<div class="hero-txt"><div class="big">' + r.done + ' / ' + r.total + ' <span>done</span></div>' +
      '<div class="goal">Goal: <b>80%</b> of habits, every week</div>' +
      (next ? '<div class="next">Next: ' + esc(next.task.emoji) + ' <b>' + esc(next.task.title) + '</b> · ' + (next.status === 'late' ? '<span class="late-t">late</span>' : next.hasDue ? '<span data-left="' + next.due + '"></span> left' : 'today') + '</div>' : (r.total ? '<div class="next good">Everything done today 🎉</div>' : '')) +
      '</div></section>';
    var pending = function (list) { return list.filter(function (i) { return !i.done; }).concat(list.filter(function (i) { return i.done; })); };
    // Computers: the day's timeline on the left, today's tasks and habits on the right; "due later" below both (styles.css).
    return hero + '<div class="today-split"><section class="today-cal">' + calTimeline([E.dateKey(now())], true) + '</section>' +
      '<section class="cards">' + sessions + (todayItems.length ? pending(todayItems).map(card).join('') : sessions ? '' : '<p class="empty">Nothing due today. Enjoy it.</p>') + '</section></div>' +
      (later.length ? '<h3 class="mt">Due later or no deadline</h3><section class="cards">' + later.map(card).join('') + '</section>' : '');
  }

  function welcome() {
    return '<section class="welcome"><h1>Hi! 👋</h1><p>Scaffold keeps you on track across your phone, tablet and computers.</p>' +
      '<p><b>✅ Tasks</b>: a <b>Single</b> is done once, with or without a deadline. A <b>Habit</b> is done again and again (every day, on set days, every week…). Both can be grouped in projects.<br><b>📌 Notes</b>: thoughts that pop up until you read them.<br><b>📅 Calendar</b>: all of it, plus your Google Calendar.</p>' +
      '<h3>Quick start: a habit</h3><div class="tpl-grid">' + TEMPLATES.map(function (t, i) {
        return '<button class="tpl" data-a="template" data-id="' + i + '" style="--c:' + t.color + '"><span>' + t.emoji + '</span>' + esc(t.title) + '<small>' + pushLabel(t, 'habit') + '</small></button>';
      }).join('') + '</div><div class="row-btns"><button class="btn" data-a="newTask">＋ Task</button><button class="btn" data-a="editNote">＋ Note</button></div></section>';
  }

  function statusChip(it) {
    if (it.done) return '<span class="chip done">' + (it.doneKind === 'tiny' ? '🌱 tiny win' : '✓ done') + '</span>';
    if (it.locked) return '<span class="chip lock">🔒 locked</span>';
    if (it.snoozedUntil) return '<span class="chip">⏸ until ' + hm(it.snoozedUntil) + '</span>';
    if (it.status === 'late') return '<span class="chip late">late · ' + (it.dueToday ? 'since ' + hm(it.due) : 'was due ' + niceDay(it.deadlineDay)) + '</span>';
    if (it.future) return '<span class="chip">due ' + niceDay(it.deadlineDay) + (it.task.due && it.task.due !== '23:59' ? ' ' + hm(it.due) : '') + '</span>';
    if (!it.hasDue) return '<span class="chip">no deadline</span>';
    if (it.status === 'upcoming') return '<span class="chip">reminders from ' + hm(it.start) + '</span>';
    return '<span class="chip open">⏳ <span data-left="' + it.due + '"></span> left</span>';
  }

  function actions(it, compact) {
    if (it.done) return '<button class="btn ghost sm" data-a="undo" data-id="' + it.id + '">' + (E.stepsOf(it.task) ? '☑ Open list' : 'Undo') + '</button>';
    var t = it.task, h = '';
    if (!E.stepsOf(t)) h += '<button class="btn primary" data-a="done" data-id="' + it.id + '">✓ I did it</button>';
    else if (!it.inList) h += '<button class="btn primary" data-a="steps" data-id="' + it.id + '">☑ Open list · ' + stepCount(it.id) + '</button>' + (E.startOf(S.state, it.id, now()) ? stopBtn(it.id, 'btn') : '<button class="btn" data-a="start" data-id="' + it.id + '">▶ Start</button>');
    if (!compact && it.status !== 'upcoming' && (it.push !== 'off' || it.locked) && it.snoozesLeft > 0 && !it.snoozedUntil) h += '<button class="btn ghost sm" data-a="snooze" data-id="' + it.id + '">⏸ ' + E.SNOOZE_MIN + ' min (' + it.snoozesLeft + ' left)</button>';
    return h;
  }

  function card(it) {
    var t = it.task, proj = projectOf(t);
    var frac = it.status === 'late' ? 1 : it.dueToday ? Math.max(0, now() - it.start) / Math.max(1, it.due - it.start) : 0;
    var when = it.dueToday ? 'by ' + hm(it.due) + ' · ' : '';
    return '<article class="card s-' + it.status + (it.done ? ' is-done' : '') + '" style="--c:' + taskColor(t) + '">' +
      '<div class="card-top"><div class="emoji">' + esc(t.emoji || '•') + '</div>' +
      '<div class="card-main"><div class="kind">' + (it.type === 'habit' ? '🔁 Habit' : '✅ Task') + (proj ? ' · ' + esc(proj.emoji || '') + ' ' + esc(proj.name) : '') + '</div><h3>' + esc(t.title) + '</h3><div class="meta">' + when + pushLabel(t, it.type) + '</div>' +
      statusChip(it) + '</div>' + (it.done ? '' : periodSquare(it.type, it.id, t)) + '</div>' +
      (!it.done && it.dueToday && Math.round(frac * 100) > 0 ? '<div class="time-bar"><i style="width:' + Math.round(frac * 100) + '%"></i></div>' : '') +
      '<div class="card-actions">' + actions(it) + '</div></article>';
  }


  // ---------- designated periods (events linked to a task, habit or project) and their sessions ----------
  function allBlocks() { if (!S.lb) S.lb = E.linkedBlocks(S.state, now() - E.DAY, now() + 120 * E.DAY); return S.lb; }
  function blockMatch(b, k, id) {
    var td = k === 'todo' && (S.state.todos || {})[id];
    if (td && (E.isPast(td, b.link.o) || E.isPast(td, b.key))) return false;   // from before "Do it again"
    if (b.link.k === k && b.link.id === id) return true;
    var it = td || (k === 'habit' && (S.state.tasks || {})[id]);
    return !!(it && b.link.k === 'project' && b.link.id === it.project && (b.tasks || []).indexOf(id) >= 0);
  }
  function myBlocks(k, id) { return allBlocks().filter(function (b) { return blockMatch(b, k, id); }); }
  function linkRec(L) { var m = { todo: 'todos', habit: 'tasks', project: 'projects' }[L.k]; var r = m && (S.state[m] || {})[L.id]; return r && !r.del ? r : null; }
  function blocksNow() { var n = now(); return allBlocks().filter(function (b) { return b.start <= n && b.end > n && !b.done && linkRec(b.link); }); }
  // The square next to a task or habit: dotted and empty when it has no time blocks, else its next session.
  function periodSquare(k, id, t) {
    var bl = myBlocks(k, id).filter(function (b) { return b.end > now() && !b.done; }), nx = bl[0], kid = k + ':' + id;
    if (!nx) return '<button class="psq" data-a="period" data-id="' + esc(kid) + '" data-tip="Designate a time period"></button>';
    var d = new Date(nx.start), diff = Math.round((E.fromKey(E.dateKey(nx.start)) - E.fromKey(E.dateKey(now()))) / E.DAY);
    var day = nx.start <= now() ? 'Now' : diff === 0 ? 'Today' : diff < 7 ? DAYNAMES[d.getDay()] : d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3);
    var rep = !!(nx.e.rrule || nx.e.series || nx.e.virt);
    return '<button class="psq on" data-a="period" data-id="' + esc(kid) + '" style="--c:' + taskColor(t) + ';--ink:' + inkOn(taskColor(t)) + '" data-tip="' + bl.length + ' time block' + (bl.length > 1 ? 's' : '') + '"><b>' + day + '</b><small>' + (nx.start <= now() ? 'until ' + hm(nx.end) : hm(nx.start)) + '</small>' + (rep ? '<i>↻</i>' : '') + '</button>';
  }
  // Session buttons, on the Today card while the block runs and in the event's pop-up.
  function sessionControls(b) {
    var L = b.link, r = linkRec(L), key = esc(b.key); if (!r) return '';
    // A session is one day (key = first block id @ day): "Done for the Day" counts for that day, also when marked later.
    var dayT = sessDayT(b.key);
    var done = function (id) { var td = (S.state.todos || {})[id]; return E.isPast(td, L.k === 'todo' ? L.o : b.key) || E.doneAt(S.state, id, dayT); };
    var end = b.done ? '<button type="button" class="chip done undoable" data-a="sessReopen" data-id="' + key + '" data-tip="Tap to undo">✓ Session ended</button>' : '<button type="button" class="btn ghost sm" data-a="sessEnd" data-id="' + key + '">⏹ End Session</button>';
    if (L.k === 'todo') return '<div class="sess-acts">' + end + (done(L.id) ? '<span class="chip done">✓ Task concluded</span>' : '<button type="button" class="btn primary sm" data-a="sessConclude" data-id="' + key + '" data-k="' + esc(L.id) + '">✓ Task Concluded</button>') + '</div>';
    if (L.k === 'habit') return '<div class="sess-acts">' + end + (done(L.id) ? '<button type="button" class="chip done undoable" data-a="sessHabitUndo" data-id="' + key + '" data-k="' + esc(L.id) + '" data-tip="Tap to undo">✓ Done for the Day</button>' : '<button type="button" class="btn primary sm" data-a="sessHabit" data-id="' + key + '" data-k="' + esc(L.id) + '">✓ Done for the Day</button>') + '</div>';
    var ts = (b.tasks || []).filter(function (id) { var t = rec(id); return t && !t.del; }), all = ts.every(done);
    return '<div class="sess-tasks">' + (ts.length ? ts.map(function (id) {
        var t = rec(id), h = !(S.state.todos || {})[id];
        return done(id) && h ? '<button type="button" class="st dn" data-a="sessHabitTick" data-id="' + key + '" data-k="' + esc(id) + '" data-tip="Tap to undo">☑ 🔁 ' + esc(t.title) + '</button>' : h ? '<button type="button" class="st" data-a="sessHabitTick" data-id="' + key + '" data-k="' + esc(id) + '">☐ 🔁 ' + esc(t.title) + '</button>' : done(id) ? '<span class="st dn">☑ ' + esc(t.title) + '</span>' : '<button type="button" class="st" data-a="sessTick" data-id="' + key + '" data-k="' + esc(id) + '">☐ ' + esc(t.title) + '</button>';
      }).join('') : '<span class="muted">No tasks picked for this session.</span>') + '</div>' +
      '<div class="sess-acts">' + end + (all ? '<button type="button" class="btn sm" data-a="sessAdd" data-id="' + key + '" data-k="' + esc(L.id) + '">＋ Add tasks</button>' : '') + '</div>';
  }
  function sessionCard(b) {
    var r = linkRec(b.link);
    return '<article class="card sess" style="--c:' + taskColor(r) + '"><div class="card-top"><div class="emoji">' + esc(r.emoji || '🗂️') + '</div><div class="card-main">' +
      '<div class="kind">🟢 Session now · ' + hm(b.start) + '–' + hm(b.end) + '</div><h3>' + esc(r.title || r.name) + '</h3><div class="meta">' + esc(b.e.title) + '</div></div></div>' +
      '<div class="card-actions">' + sessionControls(b) + '</div></article>';
  }
  function hiBar() {
    var hi = S.calHi, r = hi && linkRec(hi); if (!r) return '';
    return '<div class="hi-bar" style="--c:' + taskColor(r) + '"><span>Time blocks of <b>' + esc((r.emoji ? r.emoji + ' ' : '') + (r.title || r.name)) + '</b></span><span class="sp"></span>' +
      '<button class="btn sm" data-a="addPeriod">＋ Add period</button><button class="btn ghost sm" data-a="hiOff">✕</button></div>';
  }
  // "Deadline: at the end of the event" needs an event linked to the habit / task. Picking it without one saves the item (with a fixed
  // deadline for now) and opens "new event" for it, as the square next to it does; once that event is saved, the deadline switches to the event's end.
  function needEvent(f, t, k, was) {
    if (was && E.blocksFor(S.state, was.kind, was.id, 0, 1e15).length) return false;   // its type is being changed: its events come along
    if (t.id && E.blocksFor(S.state, k, t.id, 0, 1e15).length) return false;
    if (!f.reportValidity()) { f.dueMode.value = 'time'; return true; }
    f.dueMode.value = 'time'; t.id = t.id || E.uid();
    S.evDl = { k: k, id: t.id, at: now() };
    f.requestSubmit();
    toast('Pick the time for it: its deadline will follow the event');
    newPeriod(k, t.id);
    return true;
  }
  function evDeadlineHook(patch) {
    var d = S.evDl; if (!d || now() - d.at > 3600000) { S.evDl = null; return; }
    var hit = Object.keys(patch.events).some(function (id) { var c = patch.events[id]; return c && !c.del && c.link && c.link.k === d.k && c.link.id === d.id; });
    if (!hit) return;
    S.evDl = null;
    setTimeout(function () {
      var m = d.k === 'habit' ? 'tasks' : 'todos', r = (S.state[m] || {})[d.id]; if (!r || r.del) return;
      var c = JSON.parse(JSON.stringify(r)); c.dueMode = 'event'; c.due = ''; if (d.k === 'habit') c.dueOn = true;
      apply(E.opPut(m, c, by(), now())); toast('⏰ Deadline: the end of the event');
    }, 0);
  }
  function newPeriod(k, id) {
    var r = linkRec({ k: k, id: id }); if (!r) return;
    previewEvent({ title: r.title || r.name, link: { k: k, id: id } });
  }
  function sessDayT(key) { var d = String(key || '').split('@')[1]; return d ? E.at(E.fromKey(d), '12:00') : now(); }
  // The habit's period that the session's day belongs to (a weekly habit: that week), as the habit history keys it.
  function sessPeriod(key, id) { var k = E.itemKey(S.state, id, sessDayT(key)); return k ? k.slice(k.indexOf('@') + 1) : ''; }
  function sessPut(key, ch) { var o = JSON.parse(JSON.stringify((S.state.sess || {})[key] || {})); delete o.ts; delete o.by; o.id = key; for (var f in ch) o[f] = ch[f]; apply(E.opPut('sess', o, by(), now())); }
  // "Task Concluded": the task is done and its later time blocks go (a repeating one is cut where the next block would be).
  function concludeTask(id) {
    apply(E.opComplete(id, 'full', by(), now(), S.state));
    var later = E.blocksFor(S.state, 'todo', id, now(), now() + 400 * E.DAY).filter(function (b) { return !b.via && b.start > now(); }), seen = {};
    later.forEach(function (b) {
      var e = b.e, g = e.virt || (e.rrule && !e.series ? e.id : '') ? 'v:' + (e.virt || e.id) : e.series ? 's:' + e.series : 'i:' + e.id;
      if (seen[g]) return; seen[g] = 1;
      if (g.charAt(0) === 'v') {   // still only in Scaffold: end the repeat the day before
        var base = S.state.events[e.virt || e.id]; if (!base) return;
        if (base.start > now()) return apply(E.opDel('events', base, by(), now()));
        var rr = E.parseRule(base.rrule); if (!rr || !rr.simple) return;
        var c0 = JSON.parse(JSON.stringify(base)); c0.rrule = E.buildRule({ freq: rr.freq, days: rr.days, count: 0, until: E.dateKey(E.addDays(e.start, -1)) }, c0.allDay);
        return apply(E.opPut('events', c0, by(), now()));
      }
      var c = JSON.parse(JSON.stringify(e)); delete c.synced; delete c.gupd;
      if (e.series) c.scope = 'following';
      apply(E.opDel('events', c, by(), now()));
    });
  }
  function pickTasks(title, list, fn) {
    var el = document.createElement('div');
    el.className = 'modal-bg top-layer';
    el.innerHTML = '<div class="modal small"><h2>' + esc(title) + '</h2>' + (list.length ? '<div class="apps">' + list.map(function (t) { return '<label class="check sm"><input type="checkbox" value="' + esc(t.id) + '"> ' + esc(((S.state.tasks || {})[t.id] ? '🔁 ' : '') + (t.emoji || '') + ' ' + t.title) + '</label>'; }).join('') + '</div>' : '<p class="muted">No other open tasks in this project.</p>') +
      '<div class="modal-actions"><span class="sp"></span><button class="btn ghost" data-no>Cancel</button><button class="btn primary" data-yes>Add</button></div></div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      if (e.target.closest('[data-yes]')) { var ids = [].map.call(el.querySelectorAll('input:checked'), function (x) { return x.value; }); el.remove(); if (ids.length) fn(ids); }
      else if (e.target.closest('[data-no]') || e.target === el) el.remove();
    });
  }
  // What a project's session can pick: its open tasks, and its habits of that day.
  function openTasksOf(pid, day) { return live('todos').filter(function (t) { var c = (S.state.comps || {})[E.itemKey(S.state, t.id, now())]; return t.project === pid && (t.repeat || 'none') === 'none' && !(c && !c.undone); }).concat(live('tasks').filter(function (h) { return h.project === pid && h.active !== false && E.habitDay(h, day, S.state).on && !E.doneAt(S.state, h.id, day); })); }

  // ---------- full-screen modes ----------
  function blockView(it) {
    var t = it.task, isLate = now() >= it.due;
    return '<section class="block" data-sk="b:' + esc(t.id || '') + '" style="--c:' + taskColor(t) + '">' +
      '<div class="block-emoji">' + esc(t.emoji || '🔒') + '</div>' +
      '<div class="block-kicker">🔒 Your devices are locked until you do this</div>' +
      '<h1>' + esc(t.title) + '</h1>' + (whyBlock({ bare: true }) || '<div class="block-sub">' + (isLate ? 'Deadline was ' + hm(it.due) + ' · <span data-ago="' + it.due + '"></span> ago' : 'Due ' + hm(it.due)) + '</div>') + (stepsHtml(it.id) || descBox(t)) +
      '<div class="block-actions">' + actions(inList(it)) + '</div>' +
      '<div class="block-foot"><button class="btn wa" data-a="whatsapp">💬 WhatsApp</button>' + lockApps(t) +
      '<button class="link" data-a="stopAll">Emergency stop (all devices)</button></div></section>';
  }
  // Phone: the home screen is covered during a lock, so the allowed apps open from here.
  var appNames = null;
  function lockApps(t) {
    if (PLATFORM !== 'android') return '';
    if (!appNames) { appNames = {}; listApps().forEach(function (a) { appNames[a.pkg] = a.label; }); }
    var n = lockAppList().length;
    return '<button class="btn wa" data-a="dialer">📞 Phone</button>' + (n ? '<button class="btn wa" data-a="appPicker">📱 Allowed apps (' + n + ')</button>' : '');
  }
  function lockAppList() {
    var ub = E.unblockOf(S.state, myDev()) || androidPreset();
    return (ub.apps || []).filter(function (p) { return appNames[p] && !/whatsapp|com\.scaffold/.test(p); })
      .sort(function (a, b) { return appNames[a].localeCompare(appNames[b], undefined, { numeric: true, sensitivity: 'base' }); });
  }
  // The allowed apps during a lock, laid out like a home screen: icons + names, a page at a time (swipe or tap the dots).
  var iconCache = {};
  function appIconOf(p) { if (iconCache[p] === undefined) { try { iconCache[p] = (B.appIcon && B.appIcon(p)) || ''; } catch (e) { iconCache[p] = ''; } } return iconCache[p]; }
  function closeAppPicker() { var o = document.getElementById('app-pick'); if (o) o.remove(); }
  function openAppPicker() {
    closeAppPicker();
    var list = lockAppList(); if (!list.length) return;
    var cols = window.innerWidth >= 600 ? 6 : 4, rows = Math.max(2, Math.floor((window.innerHeight - 170) / 108)), per = cols * rows, pages = [];
    for (var i = 0; i < list.length; i += per) pages.push(list.slice(i, i + per));
    var o = document.createElement('div'); o.id = 'app-pick'; o.className = 'app-pick';
    o.innerHTML = '<div class="ap-head"><b>Allowed apps</b><button class="x" data-ap="close">✕</button></div>' +
      '<div class="ap-pages">' + pages.map(function (pg) {
        return '<div class="ap-page" style="grid-template-columns:repeat(' + cols + ',1fr)">' + pg.map(function (p) {
          var ic = appIconOf(p);
          return '<button class="ap-app" data-ap="open" data-id="' + esc(p) + '">' + (ic ? '<img src="' + ic + '" alt="">' : '<span class="ap-ph">' + esc(appNames[p].charAt(0)) + '</span>') + '<span class="ap-n">' + esc(appNames[p]) + '</span></button>';
        }).join('') + '</div>';
      }).join('') + '</div>' +
      (pages.length > 1 ? '<div class="ap-dots">' + pages.map(function (_, j) { return '<button data-ap="page" data-id="' + j + '"' + (j ? '' : ' class="on"') + '></button>'; }).join('') + '</div>' : '');
    document.body.appendChild(o);
    var box = o.querySelector('.ap-pages');
    box.addEventListener('scroll', function () { var j = Math.round(box.scrollLeft / box.clientWidth); o.querySelectorAll('.ap-dots button').forEach(function (d, k) { d.classList.toggle('on', k === j); }); });
    o.addEventListener('click', function (e) {
      var b = e.target.closest('[data-ap]'); if (!b) return; e.stopPropagation();
      var w = b.getAttribute('data-ap');
      if (w === 'close') closeAppPicker();
      else if (w === 'page') box.scrollTo({ left: +b.getAttribute('data-id') * box.clientWidth, behavior: calm() ? 'auto' : 'smooth' });
      else if (w === 'open') { closeAppPicker(); B.openApp(b.getAttribute('data-id')); }
    });
  }

  // ---------- complex tasks: the list of small tasks ----------
  // ▶ Start of a complex task, or since when it runs.
  // ■ Stop. Not while the task holds a mode on: only finishing it or Stop all turns that off (user, 2026-12-22).
  function stopHeld(id) {
    return (whyNow() || []).some(function (x) { if (x.src === 'task') return x.id === id; var e = x.src === 'event' && evAll()[x.id], L = e && E.linkOf(E.linkIndex(S.state), e); return !!L && L.link.id === id; });
  }
  function stopBtn(id, cls) { var h = stopHeld(id); return '<button type="button" class="' + cls + ' cx-stop"' + (h ? ' aria-disabled="true" data-tip="' + STOP_WHY + '"' : '') + ' data-a="stopTask" data-id="' + esc(id) + '">■ Stop</button>'; }
  var STOP_WHY = 'Its mode is on: finish the list, or use Stop all';
  function startPart(id) {
    var g = E.startOf(S.state, id, now()); if (E.doneAt(S.state, id, now())) return '';
    var on = S.act && S.act.src === 'task' && S.act.item === id;
    return g ? '<p class="muted cx-on">▶ Started ' + (E.dateKey(g.at) === E.dateKey(now()) ? '' : niceDay(E.dateKey(g.at)) + ' ') + hm(g.at) + (on ? ' · ' + esc((S.act.mode.emoji || '🛡️') + ' ' + S.act.mode.name) + ' Mode until it is done' : '') + stopBtn(id, 'btn sm') + '</p>'
      : '<button type="button" class="btn primary cx-go" data-a="start" data-id="' + esc(id) + '">▶ Start</button>';
  }
  function liveSteps(id, t) { return '<div data-steps-live="' + esc(id) + '|' + t + '">' + stepsHtml(id, t) + '</div>'; }   // inside an open editor: repainted after a tick
  function paintLive() { document.querySelectorAll('[data-steps-live]').forEach(function (el) { var v = el.getAttribute('data-steps-live'), i = v.lastIndexOf('|'); el.innerHTML = stepsHtml(v.slice(0, i), +v.slice(i + 1)); }); }
  function inList(it) { return Object.assign({}, it, { inList: true }); }   // its list is already on screen: no "Open list" button
  function stepCount(id, t) { var l = E.stepList(S.state, id, t || now()) || []; return l.filter(function (x) { return x.on; }).length + '/' + l.length; }
  // How a small task looks: task.look = { <its id>: { p: its text, m: the text with marks (**bold**…), n: indent 1-4 } }. Kept on the task, beside
  // the plain list: a version from before 0.9.17 shows the plain text and hands this back untouched. Text changed there: only the indent still counts.
  function stepLook(r, x) { var k = (r && r.look && r.look[x.i]) || {}; return { n: Math.max(0, Math.min(MAX_INDENT, +k.n || 0)), m: k.m && k.p === x.t ? String(k.m) : '' }; }
  // t: the moment whose period it shows (none = now). ro: only shown, not ticked here.
  function stepsHtml(id, t, ro) {
    var l = E.stepList(S.state, id, t || now()), r = rec(id); if (!l) return '';
    return '<div class="cx-steps' + (l.some(function (x) { return /\*\*/.test(stepLook(r, x).m || ''); }) ? ' fm' : '') + '" data-sk="st:' + esc(id) + '">' + E.stepGroups(r, l).map(function (g, n) { return (g.t ? '<h4 class="cx-sec">' + esc(g.t) + '</h4>' : n ? '<hr class="cx-sec">' : '') + g.l.map(function (x) {
      var tag = ro ? 'div' : 'button', k = stepLook(r, x);
      return '<' + tag + ' class="step' + (x.on ? ' on' : '') + '"' + (k.n ? ' style="--n:' + k.n + '"' : '') + (ro ? '' : ' type="button" role="checkbox" aria-checked="' + x.on + '" data-a="step" data-id="' + esc(id) + '" data-k="' + esc(x.i) + '|' + (t || 0) + '"') + '><i>' + (x.on ? '✓' : '') + '</i><span><b>' + (k.m ? mdInline(k.m) : esc(x.t)) + '</b>' + '</span></' + tag + '>';
    }).join(''); }).join('') + '</div>';
  }
  // The list in a box of its own, over whatever is open. onDone: what finishing it from here does instead of the usual "Done!".
  function openSteps(id, t, onDone, onClose) { closeSteps(); S.stepsBox = { id: id, t: t || 0, onDone: onDone, onClose: onClose }; paintSteps(); }
  function closeSteps() { var o = S.stepsBox, el = document.getElementById('steps-box'); S.stepsBox = null; if (el) el.remove(); if (o && o.onClose) o.onClose(); }
  function viaSteps(id, t, fn) { if (!E.stepsOf(rec(id)) || E.doneAt(S.state, id, t || now())) return false; openSteps(id, t, fn); return true; }
  function paintSteps() {
    var o = S.stepsBox, el = document.getElementById('steps-box'); if (!o) return;
    var r = rec(o.id); if (!r || r.del || !E.stepsOf(r)) return closeSteps();
    var top = el && el.querySelector('.cx-steps') ? el.querySelector('.cx-steps').scrollTop : 0;
    if (!el) {
      el = document.createElement('div'); el.id = 'steps-box'; el.className = 'modal-bg top-layer';
      el.addEventListener('click', function (e) { if (e.target === el) closeSteps(); });
      document.body.appendChild(el);
    }
    el.innerHTML = '<div class="modal small" style="--c:' + taskColor(r) + '"><div class="sec-head"><h2>' + esc((r.emoji ? r.emoji + ' ' : '') + r.title) + '</h2><span class="muted">' + stepCount(o.id, o.t) + '</span><button type="button" class="x" data-a="stepsClose">✕</button></div>' + stepsHtml(o.id, o.t) + (o.t && E.itemKey(S.state, o.id, o.t) !== E.itemKey(S.state, o.id, now()) ? '' : startPart(o.id)) + '</div>';
    el.querySelector('.cx-steps').scrollTop = top;
  }

  function remindView(it) {
    var t = it.task;
    var when = it.status === 'late' ? 'Late · deadline was ' + (it.dueToday ? '' : niceDay(it.deadlineDay) + ' ') + hm(it.due) : !it.hasDue ? 'No deadline' : it.future ? 'Due ' + niceDay(it.deadlineDay) + ' ' + hm(it.due) : 'Due ' + hm(it.due) + ' · <span data-left="' + it.due + '"></span> left';
    var lockWarn = (strict() && E.lockOf(t) && it.hasDue && it.status !== 'late') ? '<div class="warn">🔒 Devices lock at ' + hm(it.due) + (it.future ? ' on ' + niceDay(it.deadlineDay) : '') + ' if this is not done.</div>' : '';
    return '<section class="remind" data-sk="r:' + esc(t.id || '') + '" style="--c:' + taskColor(t) + '"><div class="remind-emoji">' + esc(t.emoji) + '</div>' +
      '<h2>' + esc(t.title) + '</h2>' + (stepsHtml(it.id) || descBox(t)) + '<div class="remind-sub">' + when + '</div>' + lockWarn +
      '<div class="remind-actions">' + actions(inList(it)) + '<button class="btn ghost sm" data-a="close">Later</button></div></section>';
  }

  // An In Advance reminder's pop-up. key = 'habit:id@deadline' or 'todo:id@deadline'. "I did it" only when that deadline is the
  // one a tick would count for now (a daily habit's reminder can come the day before).
  function advRemindView(key) {
    var i = key.lastIndexOf('@'), j = key.indexOf(':'), kind = key.slice(0, j), id = key.slice(j + 1, i), due = +key.slice(i + 1), t = rec(id);
    if (!t || t.del || !due) return '';
    var it = item(id), cur = null, day = E.dateKey(due);
    [day, E.dateKey(E.addDays(due, -1))].forEach(function (d) { var x = E.dueOnDay(S.state, kind, id, d); if (!cur && x && x.due === due) cur = x; });
    if (!cur) return '';   // the deadline was moved or removed
    if (cur.done) return '';   // done meanwhile
    var act = it && it.key === cur.key ? actions(inList(it), true) : E.itemKey(S.state, id, now()) === cur.key ? actions({ id: id, task: t, inList: true }, true) : '', mine = E.itemKey(S.state, id, now()) === cur.key;
    var when = (due > now() ? 'Due in <span data-left="' + due + '"></span> · ' : 'Late · deadline was ') + (day === E.dateKey(now()) ? '' : cap(niceDay(day)) + ' ') + hm(due);
    var lockWarn = strict() && E.lockOf(t) && due > now() ? '<div class="warn">🔒 Devices lock at ' + hm(due) + (day === E.dateKey(now()) ? '' : ' on ' + niceDay(day)) + ' if this is not done.</div>' : '';
    return '<section class="remind" data-sk="r:' + esc(id) + '" style="--c:' + taskColor(t) + '"><div class="remind-emoji">' + esc(t.emoji || '⏰') + '</div><h2>' + esc(t.title) + '</h2>' + (stepsHtml(id, due, !mine) || descBox(t)) +
      '<div class="remind-sub">' + when + '</div>' + lockWarn + '<div class="remind-actions">' + act + '<button class="btn ' + (act ? 'ghost sm' : 'primary big') + '" data-a="evGot">Got it</button></div></section>';
  }

  // An event reminder's pop-up (Nag). key = event id @ occurrence start.
  function evRemindView(key) {
    var i = String(key).lastIndexOf('@'), id = key.slice(0, i), st = +key.slice(i + 1);
    var e = (S.state.events || {})[id] || (S.state.gev || {})[id]; if (!e || !st) return '';
    var en = st + ((e.end || e.start) - e.start), day = E.dateKey(st) === E.dateKey(now()) ? '' : cap(niceDay(E.dateKey(st))) + ' · ';
    var sub = e.allDay ? day + 'All day' : (st > now() ? 'Starts in <span data-left="' + st + '"></span> · ' : en > now() ? 'Happening now · ' : '') + day + hm(st) + '–' + hm(en);
    var L = E.linkOf(E.linkIndex(S.state), Object.assign({ id: id }, e)), g = L && E.groupOf(S.state, L.link), desc = g ? descOf(g) : descMd(e.desc), list = g ? stepsHtml(L.link.id, st) : '';
    return '<section class="remind" style="--c:' + evColor(e) + '"><div class="remind-emoji">📅</div><h2>' + esc(e.title) + '</h2>' +
      (list ? list : desc ? '<div class="task-desc md ev-desc">' + mdHtml(desc) + '</div>' : '') + '<div class="remind-sub">' + sub + '</div>' +
      '<div class="remind-actions"><button class="btn primary big" data-a="evGot">Got it</button></div></section>';
  }

  // Note colors show stronger than they are kept (user, 2026-12-24: "all the notes colors more saturated"). The kept ones stay as they
  // were, so nothing changes in the data or on older versions. noteVivid: kept -> shown. notePale: shown -> kept (the color picker).
  function satTo(hex, f) {
    var v = [1, 3, 5].map(function (i) { return parseInt(hex.substr(i, 2), 16); }), mx = Math.max.apply(null, v), s = mx ? (mx - Math.min.apply(null, v)) / mx : 0;
    if (!(s > 0)) return hex;
    var k = f(s) / s; return '#' + v.map(function (x) { return p2(Math.max(0, Math.min(255, Math.round(mx - (mx - x) * k))).toString(16)); }).join('');
  }
  function noteVivid(hex) { return satTo(hex, function (s) { return s <= .6 ? s * 1.4 : .84 + (s - .6) * .4; }); }
  function notePale(hex) { return satTo(hex, function (s) { return s <= .84 ? s / 1.4 : .6 + (s - .84) * 2.5; }); }
  function noteShown(n) { return noteVivid(noteColor(n)); }
  // Its title on top; without one, its first line looks like it (styles.css, .note-first).
  function noteHead(n) { return n.title ? '<div class="note-title">' + esc(n.title) + '</div>' : ''; }
  function noteCls(n) { return n.title ? '' : ' note-first'; }
  function noteSheet(n, body) { return '<div class="pad' + (darkInk(noteShown(n)) ? ' dark' : '') + '"><div class="pad-in">' + noteHead(n) + '<div class="note-lines">' + body + '</div></div></div>'; }
  function noteView(p, count) {
    var n = p.note, key = p.id + '@' + p.since;
    if (!S.noteSeen[p.id] || S.noteSeen[p.id].key !== key) S.noteSeen[p.id] = { key: key, at: now() };
    var hold = Math.max(0, +n.hold || 0) * 1000, until = S.noteSeen[p.id].at + hold;
    var edit = S.noteEdit === p.id, locked = until > now();
    return '<section class="note-pop' + (edit ? ' ed' : '') + '" style="--c:' + noteShown(n) + '"><div class="note-kicker">📌 Note' + (count > 1 ? ' · 1 of ' + count : '') + '</div>' +
      (edit   // the same sheet as in the note editor (user, 2026-12-24)
        ? '<div class="note-edit">' + rteBar() + noteSheet(n, '<div class="note-text rte md" data-sk="n:' + esc(p.id) + '" contenteditable="true" spellcheck="true" data-ph="Write the note">' + mdHtml(n.text) + '</div>') + '</div>' +
          '<div class="note-btns"><button class="btn ghost" data-a="noteEditCancel">Cancel</button><button class="btn primary" data-a="noteEditSave" data-id="' + p.id + '">Save</button></div>'
        : noteSheet(n, '<div class="note-text md' + noteCls(n) + '" data-sk="n:' + esc(p.id) + '">' + mdHtml(n.text, p.id) + '</div>') +
          '<div class="note-meta">Comes back every ' + everyLabel(n.every) + '</div>' +
          '<div class="note-btns"><button class="btn ghost big" data-a="noteEdit" data-id="' + p.id + '" data-hold="' + until + '" data-done="✏️ Edit"' + (locked ? ' disabled' : '') + '>✏️ Edit</button>' +
          '<button class="btn primary big" data-a="dismissNote" data-id="' + p.id + '" data-hold="' + until + '"' + (locked ? ' disabled' : '') + '>' + (locked ? 'Read it… <span data-holdleft="' + until + '"></span>' : 'Got it') + '</button></div>') +
      '<div class="block-foot"><button class="link" data-a="stopAll">Emergency stop (all devices)</button></div></section>';
  }
  function everyLabel(m) { m = +m || 60; return m % 1440 === 0 ? (m / 1440 === 1 ? 'day' : m / 1440 + ' days') : m % 60 === 0 ? (m / 60 === 1 ? 'hour' : m / 60 + ' hours') : m + ' min'; }


  // ---------- Calendar ----------
  // ---------- Calendar: month / week / day ----------
  // The anchor day (S.calDay) drives every view; ‹ › move it by a month, week or day.
  var HOUR_PX = 44, EV_COLOR = '#5cc8ff';
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function calView() { var v = S.calView || lsGet('scaffold-calview') || 'month'; return v === 'range' && !calRange() ? 'week' : v; }
  // Custom range picked by dragging on the mini month: up to 7 days = columns, more = whole weeks in a month-style grid.
  function calRange() { if (S.calRange === undefined) { try { S.calRange = JSON.parse(lsGet('scaffold-calrange') || 'null'); } catch (e) { S.calRange = null; } } return S.calRange && S.calRange.from && S.calRange.n > 0 ? S.calRange : null; }
  function saveRange() { lsSet('scaffold-calrange', JSON.stringify(S.calRange)); }
  function rangeKeys(rg) { var ks = []; for (var i = 0; i < rg.n; i++) ks.push(E.dateKey(E.addDays(E.fromKey(rg.from), i))); return ks; }
  function shortDay(k) { var d = new Date(E.fromKey(k)); return MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getDate(); }
  function calList() { return S.calList != null ? S.calList : lsGet('scaffold-callist') === '1'; }
  function calAnchor() { return calView() === 'range' ? calRange().from : S.calDay || E.dateKey(now()); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function weekStart(key) { var t = E.fromKey(key); return E.addDays(t, -new Date(t).getDay()); }   // weeks run Sunday → Saturday
  // "Show in monthly" lives in state.marks (events from Google can't carry it); repeating Google events share one mark.
  function markKey(e) { return e.series ? 'gid:' + e.series : e.ro && e.gid ? 'gid:' + e.gid : e.virt || e.id; }
  // Google calendars and colors (bridge v2). Hidden calendars are hidden on every device (marks 'cal:'+id).
  // Google's API still sends its old palette; these are the colors Google Calendar shows today.
  var GCOLORS = { 1: '#7986cb', 2: '#33b679', 3: '#8e24aa', 4: '#e67c73', 5: '#f6bf26', 6: '#f4511e', 7: '#039be5', 8: '#616161', 9: '#3f51b5', 10: '#0b8043', 11: '#d50000' };
  var CAL_COLORS = { '#ac725e': '#795548', '#d06b64': '#e67c73', '#f83a22': '#d50000', '#fa573c': '#f4511e', '#ff7537': '#ef6c00', '#ffad46': '#f09300', '#42d692': '#009688', '#16a765': '#0b8043',
    '#7bd148': '#7cb342', '#b3dc6c': '#c0ca33', '#fbe983': '#e4c441', '#fad165': '#f6bf26', '#92e1c0': '#33b679', '#9fe1e7': '#039be5', '#9fc6e7': '#4285f4', '#4986e7': '#3f51b5',
    '#9a9cff': '#7986cb', '#b99aff': '#b39ddb', '#c2c2c2': '#616161', '#cabdbf': '#a79b8e', '#cca6ac': '#ad1457', '#f691b2': '#d81b60', '#cd74e6': '#8e24aa', '#a47ae2': '#9e69af' };
  function calColor(c) { var x = (c && c.color || '').toLowerCase(); return CAL_COLORS[x] || (c && c.color) || EV_COLOR; }
  var GCOLOR_NAMES = { 1: 'Lavender', 2: 'Sage', 3: 'Grape', 4: 'Flamingo', 5: 'Banana', 6: 'Tangerine', 7: 'Peacock', 8: 'Graphite', 9: 'Blueberry', 10: 'Basil', 11: 'Tomato' };
  function gcalInfo() { return ((S.state.gev || {})._cals) || null; }
  // Google's calendars, with edits made here shown right away (until this device has read Google after the Mac sent them).
  function calOps() {
    var c = S.state.cfg || {}, gat = ((S.state.gev || {})._meta || {}).at || 0;
    return Object.keys(c).filter(function (k) { return k.indexOf('calop:') === 0; }).map(function (k) { return c[k]; })
      .filter(function (o) { return o && !o.del && !o.err && (!o.done || gat < (o.pushed || o.done)); }).sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
  }
  function gcals() {
    if (S.gc) return S.gc;
    var g = gcalInfo(), list = (g ? g.list || [] : []).map(function (c) { return Object.assign({}, c); });
    calOps().forEach(function (o) {
      var c = list.filter(function (x) { return x.id === o.cal; })[0];
      if (o.op === 'rename' && c) c.name = o.name;
      else if (o.op === 'color' && c) c.color = o.color;
      else if ((o.op === 'delete' || o.op === 'unsub') && c) list.splice(list.indexOf(c), 1);
      else if (o.op === 'create') list.push({ id: 'new:' + o.id, name: o.name, color: o.color, owner: true, pending: true });
      else if (o.op === 'sub') list.push({ id: o.sub, name: o.sub, ro: true, owner: false, pending: true });
    });
    return (S.gc = list);
  }
  function calOwned(c) { return c.owner != null ? !!c.owner : !c.ro; }
  var CAL_PAL = Object.keys(CAL_COLORS);   // Google's calendar colors (the API's names for them; shown as CAL_COLORS)
  function applyNow(p) { apply(p); E.merge(S.state, p); S.gc = null; S.ev = null; S.evIx = null; }
  function calOp(op, f) { var o = Object.assign({ id: 'calop:' + E.uid(), op: op, at: now() }, f); applyNow(E.opPut('cfg', o, by(), now())); return o; }
  function calOpErr() { var c = S.state.cfg || {}; return Object.keys(c).some(function (k) { return k.indexOf('calop:') === 0 && c[k] && c[k].err === 'old-script' && !c[k].del; }); }
  function gcal(id) { var l = gcals(); for (var i = 0; i < l.length; i++) if (l[i].id === id || (!id && l[i].primary)) return l[i]; return null; }
  function palette() { return GCOLORS; }
  function calHidden(id) { var c = id || (gcal('') || {}).id; var r = (S.state.marks || {})['cal:' + c]; return !!(r && !r.del && r.hidden); }
  function evColor(e) { if (e.color && GCOLORS[e.color]) return GCOLORS[e.color]; if (/^#[0-9a-f]{6}$/i.test(e.color || '')) return e.color; var c = gcal(e.cal || ''); return c ? calColor(c) : EV_COLOR; }
  function inkOn(hex) { var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex || ''); if (!m) return '#0f1117'; var l = (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) / 255; return l > 0.6 ? '#0f1117' : '#ffffff'; }
  // Which events may touch each day (built once per state): the month view asks for every day, and looking through all the
  // events for each one made it slow on a phone. dayAgenda still checks the exact times.
  function evDayIx() {
    if (S.evIx) return S.evIx;
    var all = evAll(), ix = { wide: [] };
    Object.keys(all).forEach(function (id) {
      var e = all[id]; if (!e || e.del || e.task) return;
      var d = E.fromKey(E.dateKey(e.start)), last = E.dateKey(e.end || e.start), k = E.dateKey(d), n = 0;
      while (k <= last && n < 400) { (ix[k] || (ix[k] = [])).push(id); d = E.addDays(d, 1); k = E.dateKey(d); n++; }
      if (k <= last) ix.wide.push(id);
    });
    return (S.evIx = ix);
  }
  function shownAgenda(t) {
    var all = evAll(), ix = evDayIx(), ids = (ix[E.dateKey(t)] || []).concat(ix.wide), c = {};
    ids.forEach(function (id) { c[id] = all[id]; });
    return E.dayAgenda(S.state, t, c).filter(function (a) { return a.kind !== 'event' || !calHidden(a.rec.cal); }); }
  function markRec(e) { var r = (S.state.marks || {})[markKey(e)]; return r && !r.del ? r : null; }
  function monthlyOn(e) { var r = markRec(e); return !!(r && r.monthly); }
  function markPut(e, ch) { var r = Object.assign({}, markRec(e), ch, { id: markKey(e) }); return E.opPut('marks', r, by(), now()); }
  // A repeating event made here gets new ids once Google has it: its mark (monthly, substitutable) moves along.
  function moveMarks() {
    if (S.marksAt === S.state) return; S.marksAt = S.state;
    var m = S.state.marks || {}, p = null;
    Object.keys(m).forEach(function (k) {
      var e = m[k] && !m[k].del && (S.state.events || {})[k], to = e && !e.del && e.gid && e.rrule && !e.series ? 'gid:' + e.gid : ''; if (!to || m[to]) return;
      var r = Object.assign({}, m[k], { id: to }); p = mergePatch(p || {}, E.opPut('marks', r, by(), now()));
    });
    var q = E.moveStartNags(S.state, by(), now()); if (q) p = mergePatch(p || {}, q);
    if (p) { S.undoing = true; try { apply(p); } finally { S.undoing = false; } }
  }

  function calendarView() {
    if (S.tpl) return tplView();
    var v = calView(), key = calAnchor(), d = new Date(E.fromKey(key)), title;
    // Picked events are dropped when the shown days change (another week, month or view), so nothing moves out of sight.
    var sig = v + '|' + (v === 'month' ? key.slice(0, 7) : v === 'week' ? E.dateKey(weekStart(key)) : v === 'range' ? key + '+' + calRange().n : key);
    if (S.selSig !== sig) { S.selSig = sig; S.calSel = {}; }
    if (v === 'month') title = MONTHS[d.getMonth()] + ' ' + d.getFullYear();
    else if (v === 'week') {
      var a = new Date(weekStart(key)), b = new Date(E.addDays(weekStart(key), 6));
      title = MONTHS[a.getMonth()].slice(0, 3) + ' ' + a.getDate() + ' – ' + (a.getMonth() !== b.getMonth() ? MONTHS[b.getMonth()].slice(0, 3) + ' ' : '') + b.getDate();
    } else if (v === 'range') {
      var rk = rangeKeys(calRange()), a2 = new Date(E.fromKey(rk[0])), b2 = new Date(E.fromKey(rk[rk.length - 1]));
      title = shortDay(rk[0]) + ' – ' + (a2.getMonth() !== b2.getMonth() ? shortDay(rk[rk.length - 1]) : b2.getDate());
    } else title = cap(niceDay(key)) + (/^(today|tomorrow|yesterday)$/.test(niceDay(key)) ? ' · ' + DAYNAMES[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3) : '');
    var short = v === 'day' && /^(today|tomorrow|yesterday)$/.test(niceDay(key)) ? cap(niceDay(key)) + ' · ' + d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3) : v === 'month' ? MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getFullYear() : '';
    var seg = function (items, act, cur) { return '<div class="seg">' + items.map(function (x) { return '<button class="seg-b' + (x[0] === cur ? ' on' : '') + '" data-a="' + act + '" data-id="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>'; };
    var body;
    if (v === 'month') body = monthGrid(key);
    else if (v === 'week') { var ks = []; for (var i = 0; i < 7; i++) ks.push(E.dateKey(E.addDays(weekStart(key), i))); body = calTimeline(ks); }
    else if (v === 'range') { var rr = calRange(); body = rr.n <= 7 ? calTimeline(rangeKeys(rr)) : weeksGrid(rangeKeys(rr)); }
    else body = calList() && !S.pv ? dayList(key) : calTimeline([key]);
    var cal = S.local.cal || {};
    var pv = S.pv;
    return '<div class="cal-layout' + (pv && pv.out ? ' noside' : '') + '">' + (pv && pv.out ? '' : calSide(v, key)) + '<div class="cal-main' + (pv ? ' pv' : ' ch-a') + '">' +
      '<div class="sec-head cal-top"><h2>' + (short ? '<span class="ch-l">' + esc(title) + '</span><span class="ch-s">' + esc(short) + '</span>' : '<span>' + esc(title) + '</span>') + (v === 'day' ? dayTag(key) : '') + '</h2>' +
      '<div class="row-btns"><button class="btn ghost sm" data-a="calPrev" aria-label="Previous">‹</button><button class="btn ghost sm" data-a="calToday">Today</button><button class="btn ghost sm" data-a="calNext" aria-label="Next">›</button></div></div>' +
      '<div class="cal-bar">' + seg([['month', 'Month'], ['week', 'Week'], ['day', 'Day']].concat(calRange() ? [['range', calRange().n + ' days']] : []), 'calView', v) +
      (v === 'day' && !pv ? seg([['cv', 'Timeline'], ['list', 'List']], 'calMode', calList() ? 'list' : 'cv').replace('class="seg"', 'class="seg ch-m"') +
        '<button class="btn ghost sm ch-mode" data-a="calMode" data-id="' + (calList() ? 'cv' : 'list') + '" aria-label="' + (calList() ? 'Show as a timeline' : 'Show as a list') + '">' + (calList() ? CH_IC.line : CH_IC.list) + '</button>' : '') +
      (gcals().length ? '<button class="btn ghost sm cal-cals-btn" data-a="calCals" aria-label="Calendars">' + CH_IC.cals + '<span>Calendars</span></button>' : '') +
      '<span class="cal-acts">' + (pv ? pvButtons() : '<button class="btn ghost sm ch-tp" data-a="templates" aria-label="Templates">' + CH_IC.tpl + '<span>Templates</span></button><button class="btn primary sm ch-ev" data-a="editEvent" aria-label="New event">＋<span> Event</span></button>') + '</span></div>' + hiBar() + body +
      '<div class="legend cal-legend">' + (pv ? '<span class="lg-note pv-hint">' + pvHint(v) + '</span>' : cal.status ? '<span class="lg-note">Google: ' + esc(cal.status) + '</span>' : '<span class="lg-note">Google Calendar: not connected (Settings)</span>') + '</div></div></div>';
  }

  // The calendar's header on phones takes two rows (user, 2026-12-23): Calendars and Templates are icons there. So on tablets; computers keep the words (CSS, .w560).
  // Another version, with the view as a drop-down and the words kept, is in the git history (branch cal-header).
  var CH_IC = {
    list: qi('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>'),
    line: qi('<path d="M4 4v16"/><rect x="8" y="5" width="12" height="5" rx="1.5"/><rect x="8" y="14" width="9" height="5" rx="1.5"/>'),
    cals: qi('<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4M8.5 15l2.3 2.3 4.7-4.6"/>'),
    tpl: qi('<rect x="8" y="8" width="12.5" height="12.5" rx="2.5"/><path d="M16 8V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v7.5A2.5 2.5 0 0 0 6 16h2M11.5 12.5H17M11.5 16H15"/>')
  };
  // Both rows shrink in steps until they fit (narrow phone, large system text, a long date).
  function fitHead() {
    var m = $app.querySelector('.cal-main.ch-a'); if (!m) return;
    var top = m.querySelector('.cal-top'), bar = m.querySelector('.cal-bar'), h = top.querySelector('h2'), phone = document.documentElement.classList.contains('w560');
    var over = function (x) { return x.scrollWidth > x.clientWidth + 1; };
    top.classList.remove('t1', 't2', 't3'); bar.classList.remove('t1', 't2', 't3'); if (!phone) return;
    ['t1', 't2', 't3'].forEach(function (t) { if (over(h) || over(top)) top.classList.add(t); if (over(bar)) bar.classList.add(t); });
  }

  // Wide screens: mini month (today filled, the shown day / week marked; tap = jump there, same view) + calendar checkboxes.
  function calSide(v, key) {
    var today = E.dateKey(now()), a = new Date(E.fromKey(key)), m = S.miniMonth && S.miniKey === key ? S.miniMonth : new Date(a.getFullYear(), a.getMonth(), 1);
    S.miniMonth = m; S.miniKey = key;
    var first = new Date(m.getFullYear(), m.getMonth(), 1, 12), start = E.addDays(first.getTime(), -first.getDay());
    var ws = E.dateKey(weekStart(key)), we = E.dateKey(E.addDays(weekStart(key), 6)), cells = '';
    if (v === 'range') { var rk = rangeKeys(calRange()); ws = rk[0]; we = rk[rk.length - 1]; v = 'week'; }
    for (var i = 0; i < 42; i++) {
      var t = E.addDays(start, i), k = E.dateKey(t), d = new Date(t);
      var inSel = v === 'week' ? k >= ws && k <= we : v === 'day' ? k === key : false;
      cells += '<button class="mm-d' + (d.getMonth() !== m.getMonth() ? ' out' : '') + (k === today ? ' today' : '') + (inSel ? ' sel' : '') + (k === key ? ' anchor' : '') +
        (v === 'week' && k === ws ? ' s0' : '') + (v === 'week' && k === we ? ' s1' : '') + '" data-a="calJump" data-id="' + k + '" data-mm="' + k + '">' + d.getDate() + '</button>';
    }
    var list = gcals();
    return '<aside class="cal-side"><div class="mm"><div class="mm-h"><b>' + MONTHS[m.getMonth()] + ' ' + m.getFullYear() + '</b><span><button class="mm-n" data-a="miniPrev">‹</button><button class="mm-n" data-a="miniNext">›</button></span></div>' +
      '<div class="mm-g">' + DAYNAMES.map(function (w) { return '<i>' + w[0] + '</i>'; }).join('') + cells + '</div></div>' +
      (list.length ? '<div class="cs">' + calGroups(list, false) + '</div>' : '') + '</aside>';
  }

  // "My calendars" (yours) and "Other calendars" (subscribed): show / hide, ⋮ menu, ＋ to add. inModal: the phone's Calendars sheet.
  function calGroups(list, inModal) {
    var row = function (c) {
      return '<div class="cs-c' + (c.pending ? ' pend' : '') + '"><label><input type="checkbox" data-change="calShow" data-id="' + esc(c.id) + '"' + (calHidden(c.id) ? '' : ' checked') + (c.pending ? ' disabled' : '') + ' style="--c:' + esc(calColor(c)) + '"><span>' + esc(c.name) + '</span></label>' +
        (c.pending ? '<small class="muted">…</small>' : '<button type="button" class="cs-more" data-a="calMenu" data-id="' + esc(c.id) + '" data-tip="Options">⋮</button>') + '</div>';
    };
    var head = function (title, add, tip) { return '<h4 class="cs-h">' + title + '<button type="button" class="cs-add" data-a="' + add + '" data-tip="' + tip + '">＋</button></h4>'; };
    return head('My calendars', 'calNew', 'Create a new calendar') + list.filter(calOwned).map(row).join('') +
      head('Other calendars', 'calSub', 'Subscribe to a calendar') + list.filter(function (c) { return !calOwned(c); }).map(row).join('') +
      (calOpErr() ? '<p class="muted cs-warn">⚠️ Calendar changes need the updated Google script: Settings → Google Calendar.</p>' : '');
  }
  function monthCell(t, label, out, lanes) {
    var k = E.dateKey(t), chips = [], due = false;
    shownAgenda(t).forEach(function (a) {
      if (a.kind === 'event' && monthlyOn(a.rec)) { if (!multiDay(a.rec)) { var dn = evDone(a.rec); chips.push('<i class="chip ev' + (dn ? ' sdn' : '') + mDrag(a) + ' data-sel="' + esc(a.id) + '" style="background:' + evColor(a.rec) + ';color:' + inkOn(evColor(a.rec)) + '">' + (dn ? '✓ ' : '') + esc(a.rec.title) + '</i>'); } }
      else if (a.kind === 'todo' && a.rec.monthly && !a.done) { due = true; chips.push('<i class="chip dl">' + esc(a.rec.title) + ' Deadline</i>'); }
    });
    // Every event goes in; fitChips() hides what doesn't fit the box and shows "+N more" instead.
    var shown = chips.length ? chips.concat('<i class="chip more" style="display:none"></i>') : chips;
    return '<button class="cal-day' + (k === E.dateKey(now()) ? ' today' : '') + (due ? ' due' : '') + (out ? ' out' : '') + '" style="--lanes:' + lanes + '" data-a="calPick" data-id="' + k + '"><b>' + label + '</b>' + dayTag(k) + '<span class="chips">' + shown.join('') + '</span></button>';
  }
  // One week row of the month grid. days: 7 of { t, label, out } or null (blank). Multi-day events are bars across it.
  function monthWeek(days) {
    var real = days.filter(Boolean), keys = real.map(function (x) { return E.dateKey(x.t); }), c0 = days.indexOf(real[0]);
    var bars = dayBars(keys, function (r) { return multiDay(r) && monthlyOn(r); });
    // Each day keeps free only the lanes its own bars use, so a day without bars starts its event lines at the top (like the others).
    function used(x) { var n = 0, i = days.indexOf(x) - c0; bars.forEach(function (b) { if (b.i0 <= i && i <= b.i1 && b.lane + 1 > n) n = b.lane + 1; }); return n; }
    return '<div class="cal-week" style="--lanes:' + bars.lanes + '">' + days.map(function (x) { return x ? monthCell(x.t, x.label, x.out, used(x)) : '<i class="cal-blank"></i>'; }).join('') +
      bars.map(function (b) {
        var c = evColor(b.a.rec);
        var dn = evDone(b.a.rec); return '<button class="chip ev mbar' + (dn ? ' sdn' : '') + (b.cl ? ' bar cl' : '') + (b.cr ? ' bar cr' : '') + mDrag(b.a) + ' data-a="editEvent" data-id="' + b.a.id + '" style="--c0:' + (c0 + b.i0) + ';--n:' + (b.i1 - b.i0 + 1) + ';--lane:' + b.lane + ';background:' + c + ';color:' + inkOn(c) + '">' + (dn ? '✓ ' : '') + esc(b.a.rec.title) + '</button>';
      }).join('') + '</div>';
  }
  // Month view: events can be dragged to another day (same time). Not repeats made here (edit the series) or read-only calendars.
  function mDrag(a) { var r = a.rec; return (S.calSel && S.calSel[a.id] ? ' picked' : '') + (!r.ro && !r.virt ? ' mdrag" data-ev="' + esc(a.id) + '"' : '"'); }
  function weekRows(days) { var out = ''; for (var i = 0; i < days.length; i += 7) out += monthWeek(days.slice(i, i + 7)); return out; }
  function monthGrid(key) {
    var m = new Date(E.fromKey(key));
    var first = new Date(m.getFullYear(), m.getMonth(), 1), offset = first.getDay(), daysIn = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    var days = [];
    for (var i = 0; i < offset; i++) days.push(null);
    for (var dn = 1; dn <= daysIn; dn++) days.push({ t: new Date(m.getFullYear(), m.getMonth(), dn, 12).getTime(), label: dn });
    while (days.length % 7) days.push(null);
    return '<div class="cal-head">' + DAYNAMES.map(function (w) { return '<i>' + w + '</i>'; }).join('') + '</div><div class="cal-grid month">' + weekRows(days) + '</div>';
  }
  // More than 7 days picked: the whole weeks that hold them, like Google; days outside the pick are dimmed.
  function weeksGrid(keys) {
    var a = weekStart(keys[0]), b = E.addDays(weekStart(keys[keys.length - 1]), 6), days = [];
    for (var t = a; t <= b; t = E.addDays(t, 1)) { var k = E.dateKey(t), d = new Date(t); days.push({ t: t, label: d.getDate() === 1 || t === a ? MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getDate() : d.getDate(), out: keys.indexOf(k) < 0 }); }
    return '<div class="cal-head">' + DAYNAMES.map(function (w) { return '<i>' + w + '</i>'; }).join('') + '</div><div class="cal-grid month">' + weekRows(days) + '</div>';
  }

  // The day as a list (the old agenda), without "(repeating)".
  function dayList(key) {
    var rows = shownAgenda(E.fromKey(key)).map(function (a) {
      var r = a.rec;
      if (a.kind === 'event') return '<button class="ag-row ev" data-a="editEvent" data-id="' + a.id + '" style="--c:' + evColor(r) + '"><span class="ag-t">' + (r.allDay ? 'all day' : hm(r.start) + '–' + hm(r.end)) + '</span><span class="ag-x">' + (r.gid ? '<i class="gtag">G</i>' : '📅') + ' ' + esc(r.title) + '</span></button>';
      if (a.kind === 'todo') return '<button class="ag-row td' + (a.done ? ' dn' : '') + '" data-a="editTodo" data-id="' + a.id + '" style="--c:' + taskColor(r) + '"><span class="ag-t">⏰ ' + esc(r.due || 'end of day') + '</span><span class="ag-x">' + (a.done ? '✓ ' : '') + esc(r.emoji || '✅') + ' ' + esc(r.title) + '</span></button>';
      return '<button class="ag-row hb' + (a.done ? ' dn' : '') + '" data-a="editHabit" data-id="' + a.id + '" style="--c:' + taskColor(r) + '"><span class="ag-t">' + esc(r.start || '') + '</span><span class="ag-x">' + (a.done ? '✓ ' : '') + '🔁 ' + esc(r.title) + '</span></button>';
    }).join('');
    return '<section class="agenda">' + (rows || '<p class="empty">Nothing on this day.</p>') + '</section>';
  }

  // Side-by-side columns for blocks that overlap in time.
  function layoutDay(items) {
    items.sort(function (x, y) { return x.s - y.s || y.e - x.e; });
    var cluster = [], ends = [], cEnd = 0;
    function flush() { cluster.forEach(function (it) { it.cols = ends.length; }); cluster = []; ends = []; cEnd = 0; }
    items.forEach(function (it) {
      if (cluster.length && it.s >= cEnd) flush();
      var c = -1; for (var i = 0; i < ends.length; i++) if (ends[i] <= it.s) { c = i; break; }
      if (c < 0) { c = ends.length; ends.push(it.e); } else ends[c] = it.e;
      it.col = c; cluster.push(it); cEnd = Math.max(cEnd, it.e);
    });
    flush();
    // Like Google: a block spreads right over empty columns; one with a later block beside it still reaches most of
    // the way under that block (its title stays readable on the left), and later columns are drawn on top.
    items.forEach(function (it) {
      var bc = it.cols;
      items.forEach(function (o) { if (o !== it && o.col > it.col && o.col < bc && o.s < it.e && o.e > it.s) bc = o.col; });
      it.left = it.col / it.cols; it.right = bc >= it.cols ? 1 : Math.min(1, (bc + 0.7) / it.cols);
    });
    return items;
  }
  // Events that take whole days (all-day, or 24 h and longer) show as one bar across the days they cover.
  function multiDay(r) { return r.allDay || (r.end || 0) - r.start >= E.DAY; }
  // Bars for a run of consecutive days: [{ a, i0, i1, lane, cl, cr }] (cl / cr: it goes on before / after the run).
  function dayBars(keys, pick) {
    var by = {}, out = [];
    keys.forEach(function (k, i) {
      shownAgenda(E.fromKey(k)).forEach(function (a) {
        if (a.kind !== 'event' || !pick(a.rec)) return;
        if (by[a.id]) by[a.id].i1 = i; else out.push(by[a.id] = { a: a, i0: i, i1: i });
      });
    });
    var first = E.at(E.fromKey(keys[0]), '00:00'), last = E.at(E.addDays(E.fromKey(keys[keys.length - 1]), 1), '00:00'), lanes = [];
    out.sort(function (x, y) { return x.i0 - y.i0 || (y.i1 - y.i0) - (x.i1 - x.i0); });
    out.forEach(function (b) {
      var l = 0; while (lanes[l] != null && lanes[l] >= b.i0) l++;
      lanes[l] = b.i1; b.lane = l; b.cl = b.a.rec.start < first; b.cr = (b.a.rec.end || 0) > last;
    });
    out.lanes = lanes.length;
    return out;
  }

  // An event whose task / habit is done (or whose session ended): shown faded with a ✓, in the all-day row and the month too.
  var _dix = null;
  function evDone(r) {
    if (!_dix) { _dix = E.linkIndex(S.state); setTimeout(function () { _dix = null; }, 0); }   // one look-up per drawing
    var L = E.linkOf(_dix, r), ss = L && (S.state.sess || {})[E.sessKey(L, r)]; return !!(L && ((ss && ss.done) || E.linkDone(S.state, L.link, r.start)));
  }

  // Week / day timeline: events solid, habits dotted and see-through (done ones stronger). Tap empty time = new event.
  function calTimeline(keys, viewOnly) {
    var today = E.dateKey(now()), heads = '', cols = '', ix = E.linkIndex(S.state), hi = !viewOnly && S.calHi;
    var bars = dayBars(keys, multiDay), anyAll = bars.length > 0;
    keys.forEach(function (k) {
      var t = E.fromKey(k), d0 = E.at(t, '00:00'), d1 = E.at(E.addDays(t, 1), "00:00"), items = [];
      shownAgenda(t).forEach(function (a) {
        var r = a.rec;
        if (a.kind === 'event') {
          if (multiDay(r)) return;   // in the all-day row
          var s = Math.max(r.start, d0), e = Math.min(r.end || r.start + 30 * E.MIN, d1);
          var L = E.linkOf(ix, r), sk = L ? E.sessKey(L, r) : '', ss = sk ? (S.state.sess || {})[sk] : null;
          items.push({ a: a, s: s, e: Math.max(e, s + 15 * E.MIN), color: evColor(r), drag: !viewOnly && !r.ro && !r.virt, rsz: (r.end || 0) <= d1, rs: r.start, re: r.end || r.start + 30 * E.MIN,
            link: L && L.link, sdone: !!(ss && ss.done) || !!(L && E.linkDone(S.state, L.link, r.start)), hi: !!(hi && L && blockMatch({ link: L.link, tasks: (ss && ss.tasks) || [] }, hi.k, hi.id)) });
        }
      });
      var d = new Date(t);
      heads += '<div class="cv-dh' + (k === today ? ' today' : '') + '" data-a="calPick" data-id="' + k + '"><small>' + DAYNAMES[d.getDay()] + '</small><b>' + d.getDate() + '</b>' + (viewOnly ? '' : dayTag(k)) + '</div>';
      var blocks = layoutDay(items).map(function (it) {
        var a = it.a, r = a.rec, top = (it.s - d0) / 3600000 * HOUR_PX, h = Math.max(6, (it.e - it.s) / 3600000 * HOUR_PX - 2);   // true to the time: a 15-minute block is half a 30-minute one (the text shrinks, the box doesn't grow)
        var cls = 'cv-ev ' + (a.kind === 'habit' ? 'hb' + (a.done ? ' dn' : '') : 'ev') + (it.drag ? ' drag' : '') + (h < 34 ? ' short' : '') + (h < 20 ? ' tiny' : '') + (it.link ? ' lk' : '') + (it.sdone ? ' sdn' : '') + (it.hi ? ' hi' : '') + (it.col > 0 ? ' ov' : '') + (a.kind === 'event' && S.calSel && S.calSel[a.id] ? ' picked' : '');
        var lr = it.link ? linkRec(it.link) : null;
        var act = a.kind === 'habit' ? 'editHabit' : 'editEvent';
        return '<div class="' + cls + '" data-a="' + act + '" data-id="' + a.id + '" data-ev="' + a.id + '" data-s="' + it.rs + '" data-e="' + it.re + '" style="top:' + top + 'px;height:' + h + 'px;left:calc(' + (it.left * 100) + '% + 1px);width:calc(' + ((it.right - it.left) * 100) + '% - 3px);z-index:' + (2 + it.col) + ';--c:' + it.color + ';--ink:' + inkOn(it.color) + (h < 20 ? ';--fs:' + Math.max(5, Math.floor((h - 1) / 1.05)) + 'px' : '') + '">' +
          '<b>' + ((a.kind === 'habit' && a.done) || it.sdone ? '✓ ' : '') + esc((lr && lr.emoji ? lr.emoji + ' ' : '') + r.title) + '</b><small>' + hm(it.rs) + '–' + hm(it.re) + '</small>' + (it.drag && it.rsz ? '<i class="rs"></i>' : '') + '</div>';
      }).join('');
      var nowLine = k === today ? '<i class="cv-now" style="top:' + ((now() - d0) / 3600000 * HOUR_PX) + 'px"></i>' : '';
      cols += '<div class="cv-col' + (k === today ? ' today' : '') + '" data-day="' + k + '">' + blocks + nowLine + '</div>';
    });
    var hours = ''; for (var hh = 1; hh < 24; hh++) hours += '<i style="top:' + hh * HOUR_PX + 'px">' + (hh < 10 ? '0' : '') + hh + ':00</i>';
    var grid = 'grid-template-columns: 44px repeat(' + keys.length + ', minmax(0, 1fr))';
    return '<div class="cv n' + keys.length + (viewOnly ? ' cv-view' : '') + (hi ? ' hiing' : '') + '" style="--h:' + HOUR_PX + 'px">' +
      (keys.length > 1 ? '<div class="cv-row" style="' + grid + '"><i></i>' + heads + '</div>' : '') +
      (anyAll ? '<div class="cv-row cv-alls" style="' + grid + '"><i class="cv-gut" style="grid-row:1 / span ' + bars.lanes + '">all day</i>' + bars.map(function (b) {
        var c = evColor(b.a.rec);
        var dn = evDone(b.a.rec); return '<button class="chip ev bar' + (dn ? ' sdn' : '') + (b.cl ? ' cl' : '') + (b.cr ? ' cr' : '') + (S.calSel && S.calSel[b.a.id] ? ' picked' : '') + '" data-a="editEvent" data-id="' + b.a.id + '" style="grid-column:' + (b.i0 + 2) + ' / ' + (b.i1 + 3) + ';grid-row:' + (b.lane + 1) + ';background:' + c + ';color:' + inkOn(c) + '">' + (dn ? '✓ ' : '') + esc(b.a.rec.title) + '</button>';
      }).join('') + '</div>' : '') +
      '<div class="cv-scroll"><div class="cv-body" style="' + grid + ';height:' + 24 * HOUR_PX + 'px"><div class="cv-hours">' + hours + '</div>' + cols + '</div></div></div>';
  }

  // After each paint: keep the timeline's scroll position, wire taps on empty time and drag to move / resize events.
  // Drag across the mini month to pick the days to show (any run of days, e.g. Fri–Tue). A plain tap still jumps.
  function wireMini() {
    var g = $app.querySelector('.mm-g'); if (!g) return;
    var d0 = null, d1 = null;
    var keyAt = function (e) { var el = document.elementFromPoint(e.clientX, e.clientY); el = el && el.closest('[data-mm]'); return el && g.contains(el) ? el.getAttribute('data-mm') : null; };
    var paintSel = function () { var a = d0 < d1 ? d0 : d1, b = d0 < d1 ? d1 : d0; g.querySelectorAll('[data-mm]').forEach(function (x) { var k = x.getAttribute('data-mm'); x.classList.toggle('drag', k >= a && k <= b); }); };
    g.addEventListener('pointerdown', function (e) { var k = keyAt(e); if (!k || (e.pointerType === 'mouse' && e.button !== 0)) return; d0 = d1 = k; try { g.setPointerCapture(e.pointerId); } catch (x) {} });
    g.addEventListener('pointermove', function (e) { if (!d0) return; var k = keyAt(e); if (k && k !== d1) { d1 = k; paintSel(); } });
    var end = function (e) {
      if (!d0) return; var a = d0 < d1 ? d0 : d1, b = d0 < d1 ? d1 : d0; d0 = null;
      // A plain tap: the pointer capture above sends the click to the grid, not the day, so jump from here.
      if (a === b) { S.clickEv = e; A.calJump(a); S.clickEv = null; S.mmDragged = Date.now(); return; }
      S.mmDragged = Date.now();
      var n = Math.round((E.fromKey(b) - E.fromKey(a)) / E.DAY) + 1;
      if (n === 7 && E.dateKey(weekStart(a)) === a) { S.calDay = a; S.calView = 'week'; lsSet('scaffold-calview', 'week'); }
      else { S.calRange = { from: a, n: n }; saveRange(); S.calView = 'range'; lsSet('scaffold-calview', 'range'); }
      S.miniMonth = null; render();
    };
    g.addEventListener('pointerup', end); g.addEventListener('pointercancel', function () { d0 = null; paintSel && g.querySelectorAll('.drag').forEach(function (x) { x.classList.remove('drag'); }); });
  }
  // The calendar fills the window: only the timeline scrolls, never the page.
  function fitTimeline() {
    var sc = $app.querySelector('.cal-main .cv-scroll'); if (!sc) return;
    sc.style.height = '320px'; sc.style.maxHeight = 'none';
    var cs = getComputedStyle($app), padB = parseFloat(cs.paddingBottom) || 0, r = sc.getBoundingClientRect();
    var below = $app.getBoundingClientRect().bottom - padB - r.bottom;
    sc.style.height = Math.max(260, Math.floor(innerHeight - (r.top + scrollY) - below - padB)) + 'px';
  }
  // The month grid fills the window too: the weeks share the height left below the header (never shorter than before).
  function fitMonth() {
    var g = $app.querySelector('.cal-main .cal-grid.month'); if (!g) return;
    var rows = Array.prototype.slice.call(g.children).filter(function (x) { return x.classList.contains('cal-week'); }); if (!rows.length) return;
    rows.forEach(function (w) { w.style.height = ''; });
    var leg = g.parentNode.querySelector('.cal-legend'), cs = getComputedStyle($app), padB = parseFloat(cs.paddingBottom) || 0, r = g.getBoundingClientRect();
    var below = leg ? leg.getBoundingClientRect().height + 12 : 0, gap = parseFloat(getComputedStyle(g).rowGap) || 4;
    var avail = Math.floor(innerHeight - (r.top + scrollY) - below - padB - 6), h = Math.floor((avail - gap * (rows.length - 1)) / rows.length);
    // Each week gets its share of the window, never less than a box with its multi-day bars and two event lines.
    rows.forEach(function (w) { var lanes = +w.style.getPropertyValue('--lanes') || 0; w.style.height = Math.max(h, 76 + lanes * 18) + 'px'; });
    fitChips(g);
  }
  // Shows as many event lines as fit each day box; the rest become "+N more".
  function fitChips(g) {
    g.querySelectorAll('.cal-day').forEach(function (d) {
      var box = d.querySelector('.chips'); if (!box) return;
      var all = Array.prototype.slice.call(box.children).filter(function (x) { return !x.classList.contains('more'); }), more = box.querySelector('.chip.more');
      if (!all.length || !more) return;
      all.forEach(function (x) { x.style.display = ''; }); more.style.display = 'none';
      var limit = d.getBoundingClientRect().bottom - 4, fit = 0;
      all.forEach(function (x) { if (x.getBoundingClientRect().bottom <= limit) fit++; });
      if (fit >= all.length) return;
      var keep = Math.max(0, fit - 1);
      all.forEach(function (x, i) { if (i >= keep) x.style.display = 'none'; });
      more.textContent = '+' + (all.length - keep) + ' more'; more.style.display = '';
    });
  }
  window.addEventListener('resize', function () { fitHead(); fitTimeline(); fitMonth(); fitHead(); });
  // ---- Several events at once (computers): Shift+click picks them; dragging one moves them all; Ctrl/⌘+C, Ctrl/⌘+V copies them.
  function selCount() { return S.calSel ? Object.keys(S.calSel).length : 0; }
  function toggleSel(id) {
    S.calSel = S.calSel || {};
    if (S.calSel[id]) delete S.calSel[id]; else S.calSel[id] = 1;
    render();
    if (selCount() > 1 && !S.selHinted) { S.selHinted = true; toast(selCount() + ' events picked · drag one to move all · ' + (IS_MAC ? '⌘' : 'Ctrl+') + 'C / ' + (IS_MAC ? '⌘' : 'Ctrl+') + 'V to copy · Esc to drop'); }
  }
  function mergePatch(into, p) { Object.keys(p || {}).forEach(function (k) { if (p[k] && typeof p[k] === 'object' && !Array.isArray(p[k])) into[k] = Object.assign(into[k] || {}, p[k]); else into[k] = p[k]; }); return into; }
  // Moves every picked event by whole days and minutes. Each keeps its length; crossing midnight carries it into the next day.
  // Read-only calendars and repeats not on Google yet stay put. Repeating ones share one "This / following / all" question.
  function moveSel(days, mins) {
    var all = evAll(), list = [];
    Object.keys(S.calSel || {}).forEach(function (id) {
      var ev = all[id]; if (!ev || ev.ro || ev.virt || ev.del) return;
      var c = JSON.parse(JSON.stringify(ev)), len = (ev.end || ev.start) - ev.start; delete c.synced; delete c.gupd;
      c.start = E.at(E.addDays(ev.start, days), hm(ev.start)) + (ev.allDay ? 0 : mins * E.MIN);
      c.end = ev.allDay ? E.at(E.addDays(ev.end || ev.start, days), '00:00') : c.start + len;
      list.push(c);
    });
    if (!list.length) return render();
    var go = function (scope) {
      var p = {};
      list.forEach(function (c) { delete c.chg; if (c.series) { c.scope = scope; c.keepRule = true; if (scope !== 'one') c.chg = ['time']; } mergePatch(p, E.opPut('events', c, by(), now())); });
      apply(p);
    };
    if (list.some(function (c) { return c.series; })) return scopeBox('Change repeating events', false, go, render);
    go('');
  }
  // Right-click on a picked event: actions for the whole selection.
  document.addEventListener('contextmenu', function (e) {
    if (!calKeysOn(e.target) || !selCount()) return;
    var el = e.target.closest('[data-sel], .cv-ev[data-ev], .chip.ev[data-a="editEvent"]'); if (!el) return;
    var id = el.getAttribute('data-sel') || el.getAttribute('data-id'); if (!S.calSel[id]) return;
    e.preventDefault(); selMenu(e.clientX, e.clientY);
  });
  function selMenu(x, y) {
    closeCalMenu();
    var n = selCount(), m = document.createElement('div'); m.className = 'cal-menu'; m.id = 'cal-menu';
    m.innerHTML = '<b class="cm-t">' + n + ' event' + (n > 1 ? 's' : '') + ' picked</b>' +
      '<button type="button" data-cm="move">📅 Move all events to…</button>' +
      '<button type="button" data-cm="tpl">📋 Save in template…</button>' +
      '<button type="button" class="cm-danger" data-cm="delete">🗑️ Delete all events</button>';
    document.body.appendChild(m);
    m.style.left = Math.max(8, Math.min(window.innerWidth - m.offsetWidth - 8, x)) + 'px';
    m.style.top = Math.max(8, Math.min(window.innerHeight - m.offsetHeight - 8, y)) + 'px';
    m.addEventListener('click', function (e) {
      e.stopPropagation();
      var b = e.target.closest('button'); if (!b) return;
      closeCalMenu();
      var w = b.getAttribute('data-cm'); if (w === 'move') moveSelTo(); else if (w === 'tpl') selToTpl(); else delSel();
    });
    setTimeout(function () { document.addEventListener('click', outsideCalMenu, true); }, 0);
  }
  // The picked events that can be changed: read-only calendars and repeats not on Google yet stay as they are.
  function selEditable() {
    var all = evAll(), out = [];
    Object.keys(S.calSel || {}).forEach(function (id) { var ev = all[id]; if (ev && !ev.ro && !ev.virt && !ev.del) out.push(ev); });
    return out;
  }
  // "Move all events to…": the earliest picked event goes to that day (same time); the others keep their distance from it.
  function moveSelTo() {
    var list = selEditable(); if (!list.length) return toast('These events can’t be moved here');
    var first = list.reduce(function (a, b) { return b.start < a.start ? b : a; });
    dateBox('Move ' + list.length + ' event' + (list.length > 1 ? 's' : '') + ' to', 'The earliest one goes to this day. The others keep their distance from it.', E.dateKey(first.start), 'Move', function (k) {
      var days = Math.round((E.fromKey(k) - E.fromKey(E.dateKey(first.start))) / E.DAY);
      if (days) moveSel(days, 0);
    });
  }
  function delSel() {
    var list = selEditable(), skip = selCount() - list.length; if (!list.length) return toast('These events can’t be deleted here');
    var go = function (scope) {
      var p = {};
      list.forEach(function (ev) { var c = JSON.parse(JSON.stringify(ev)); if (c.series) c.scope = scope; mergePatch(p, E.opDel('events', c, by(), now())); });
      apply(p); S.calSel = {}; render();
      toast('🗑️ ' + list.length + ' event' + (list.length > 1 ? 's' : '') + ' deleted' + (skip ? ' (' + skip + ' read-only kept)' : '') + ' · ' + (IS_MAC ? '⌘Z' : 'Ctrl+Z') + ' to undo');
    };
    var rep = list.some(function (ev) { return ev.series; });
    if (rep) return scopeBox('Delete repeating events', false, go, null, true);
    confirmBox('Delete ' + list.length + ' event' + (list.length > 1 ? 's' : '') + '?', 'They are removed from every device' + (list.some(function (ev) { return ev.gid; }) ? ' and from Google Calendar' : '') + '.', 'Delete', function () { go(''); }, true);
  }
  // A one-date question (like promptBox).
  function dateBox(title, text, value, ok, fn) {
    var el = document.createElement('div');
    el.className = 'modal-bg top-layer';
    el.innerHTML = '<form class="modal small"><h2>' + esc(title) + '</h2><p class="muted">' + esc(text) + '</p><label class="field">Day<input type="date" name="v" required value="' + esc(value || '') + '"></label>' +
      '<div class="modal-actions"><span class="sp"></span><button type="button" class="btn ghost" data-no>Cancel</button><button class="btn primary">' + esc(ok) + '</button></div></form>';
    document.body.appendChild(el);
    var f = el.querySelector('form'); f.v.focus();
    f.addEventListener('submit', function (e) { e.preventDefault(); var v = f.v.value; if (!v) return; el.remove(); fn(v); });
    el.addEventListener('click', function (e) { if (e.target.closest('[data-no]') || e.target === el) el.remove(); });
  }
  function copySel() {
    var all = evAll(), ix = E.linkIndex(S.state), rix = E.remIndex(S.state), out = [];
    Object.keys(S.calSel || {}).forEach(function (id) {
      var ev = all[id]; if (!ev || ev.del) return;
      var L = E.linkOf(ix, ev), Lm = ix['i:' + (ev.virt || ev.id)] || (ev.gid && ix['g:' + ev.gid]) || (ev.series && ix['g:' + ev.series]);
      var base = ev.virt && S.state.events[ev.virt];
      out.push({ title: ev.title || '', allDay: !!ev.allDay, start: ev.start, end: ev.end || ev.start + 30 * E.MIN, cal: ev.cal || '', ro: !!ev.ro, color: ev.color || '', desc: ev.desc || '',
        rrule: ev.rrule || (base && base.rrule) || '', link: L && L.link && L.link.k ? { k: L.link.k, id: L.link.id } : null,
        mode: ev.mode != null ? ev.mode : (Lm && Lm.mode) || '', rem: E.remOf(rix, ev, ev.id) || [] });
    });
    if (!out.length) return;
    S.calClip = out; toast('📋 ' + out.length + ' event' + (out.length > 1 ? 's' : '') + ' copied');
  }
  // Where a paste lands: the time under the mouse (week / day view), the day under it (month view: same times),
  // otherwise the next quarter hour from now. The earliest copied event goes there; the others keep their distance from it.
  function pasteSpot() {
    var m = S.mouse, el = m && document.elementFromPoint(m.x, m.y);
    var col = el && el.closest('.cal-main .cv-col');
    if (col) { var y = m.y - col.getBoundingClientRect().top, mins = Math.max(0, Math.min(23 * 60 + 45, Math.round(y / HOUR_PX * 4) * 15)); return { t: E.at(E.fromKey(col.dataset.day), (mins / 60 | 0) + ':' + (mins % 60)) }; }
    var cell = el && el.closest('.cal-grid .cal-day[data-id]');
    if (cell) return { day: cell.getAttribute('data-id') };
    return { t: Math.ceil((now() + 1) / (15 * E.MIN)) * 15 * E.MIN };
  }
  function pasteClip() {
    var clip = S.calClip; if (!clip || !clip.length) return;
    var spot = pasteSpot(), first = Math.min.apply(null, clip.map(function (c) { return c.start; }));
    var cals = gcals().filter(function (c) { return !c.ro; }), mine = (gcal('') || {}).id || '';
    var go = function (keepRule) {
      var p = {}, ids = {};
      clip.forEach(function (c) {
        var n = { id: E.uid(), title: c.title, allDay: c.allDay, color: c.color };
        var shift = spot.day ? E.daysBetween(E.fromKey(E.dateKey(first)), E.fromKey(spot.day)) : E.daysBetween(E.fromKey(E.dateKey(first)), E.fromKey(E.dateKey(spot.t)));
        if (c.allDay) { var nd = Math.max(1, Math.round((c.end - c.start) / E.DAY)); n.start = E.at(E.addDays(c.start, shift), '00:00'); n.end = E.at(E.addDays(n.start, nd), '00:00'); }
        else { n.start = spot.day ? E.at(E.addDays(c.start, shift), hm(c.start)) : spot.t + (c.start - first); n.end = n.start + (c.end - c.start); }
        if (cals.length) n.cal = !c.ro && cals.some(function (x) { return x.id === c.cal; }) ? c.cal : mine;
        if (c.desc) n.desc = c.desc;
        if (keepRule && c.rrule) n.rrule = c.rrule;
        if (c.link) n.link = { k: c.link.k, id: c.link.id, o: n.id };
        if (c.mode) n.mode = c.mode;
        if (c.rem && c.rem.length) n.rem = c.rem;
        mergePatch(p, E.opPut('events', n, by(), now())); ids[n.id] = 1;
      });
      apply(p); S.calSel = ids; load(); render();
      toast('📋 ' + clip.length + ' event' + (clip.length > 1 ? 's' : '') + ' pasted' + (spot.day ? '' : ' · ' + niceDay(E.dateKey(spot.t)) + ' ' + hm(spot.t)));
    };
    if (!clip.some(function (c) { return c.rrule; })) return go(false);
    var el = document.createElement('div');
    el.className = 'modal-bg top-layer';
    el.innerHTML = '<div class="modal small"><h2>Paste repeating events</h2><p>Keep their “Repeat” setting, or paste them as one-time events?</p>' +
      '<div class="modal-actions"><span class="sp"></span><button class="btn ghost" data-no>Cancel</button><button class="btn" data-once>Doesn’t repeat</button><button class="btn primary" data-keep>Keep repeat</button></div></div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      if (e.target.closest('[data-keep]')) { el.remove(); go(true); }
      else if (e.target.closest('[data-once]')) { el.remove(); go(false); }
      else if (e.target.closest('[data-no]') || e.target === el) el.remove();
    });
  }
  document.addEventListener('mousemove', function (e) { S.mouse = { x: e.clientX, y: e.clientY }; }, { passive: true });
  // The Mac menu's Copy / Paste (and some keyboards) send copy / paste events instead of the key press.
  function calKeysOn(t) { return PLATFORM === 'desktop' && S.view === 'calendar' && !S.pv && !S.tpl && !S.modalOpen && !document.querySelector('.top-layer') && !(t && (/INPUT|TEXTAREA|SELECT/.test(t.nodeName) || t.isContentEditable)); }
  document.addEventListener('copy', function (e) { var ws = window.getSelection(); if (!calKeysOn(e.target) || !selCount() || (ws && String(ws).trim())) return; e.preventDefault(); copySel(); });
  document.addEventListener('paste', function (e) { if (!calKeysOn(e.target) || !S.calClip || !S.calClip.length) return; e.preventDefault(); pasteClip(); });
  document.addEventListener('keydown', function (e) {
    if (PLATFORM !== 'desktop' || S.view !== 'calendar' || S.pv || S.tpl || S.modalOpen || document.querySelector('.top-layer')) return;
    var t = e.target; if (t && (/INPUT|TEXTAREA|SELECT/.test(t.nodeName) || t.isContentEditable)) return;
    var mod = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
    if ((e.key === 'Backspace' || e.key === 'Delete') && selCount() && !mod) { e.preventDefault(); delSel(); return; }   // the same as "Delete all events" in the right-click menu
    if (mod && e.code === 'KeyC' && selCount()) { var ws = window.getSelection(); if (ws && String(ws).trim()) return; e.preventDefault(); copySel(); return; }
    if (mod && e.code === 'KeyV' && S.calClip && S.calClip.length) { e.preventDefault(); pasteClip(); }
  });

  // Phone and tablet: a swipe to the left opens the next day, week or month (the view shown), to the right the previous one (user, 2026-12-25).
  // Not from the screen's edges (Android's back gesture), not while an event is held, not on what scrolls sideways by itself.
  var SWIPE_EDGE = 32;
  function swipeAxis(dx, dy) { return Math.abs(dx) + Math.abs(dy) < 10 ? '' : Math.abs(dx) > Math.abs(dy) * 1.5 ? 'x' : 'y'; }
  function swipeDir(dx, ms, w) { var a = Math.abs(dx); return a > Math.min(110, w * .22) || (a > 36 && a / Math.max(1, ms) > .45) ? (dx < 0 ? 1 : -1) : 0; }
  function wireSwipe() {
    var main = $app.querySelector('.cal-main'); if (!main || S.view !== 'calendar' || S.tpl || !isMobile()) return;
    main.classList.add('swipe');
    var d = null, parts = function (m) { return Array.prototype.filter.call(m.children, function (x) { return !x.matches('.cal-top, .cal-bar, .cal-legend, .hi-bar'); }); };
    function sideways(el) { for (; el && el !== main; el = el.parentElement) if (el.scrollWidth > el.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true; return false; }
    function put(x) { if (!calm()) parts(main).forEach(function (el) { el.style.transform = x ? 'translateX(' + x + 'px)' : ''; }); }
    function slide(m, from, op) { if (!calm()) parts(m).forEach(function (el) { if (el.animate) el.animate([{ transform: 'translateX(' + from + 'px)', opacity: op }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' }); }); }
    main.addEventListener('touchstart', function (e) {
      if (d && d.on) return stop(0); d = null; if (e.touches.length !== 1 || S.dragging) return;
      var t = e.touches[0]; if (t.clientX < SWIPE_EDGE || t.clientX > innerWidth - SWIPE_EDGE || e.target.closest('.cal-bar, .evd-e, .evp-new, input, select') || sideways(e.target)) return;
      d = { x: t.clientX, y: t.clientY, at: Date.now(), dx: 0, on: false };
    }, { passive: true });
    main.addEventListener('touchmove', function (e) {
      if (!d) return; if (e.touches.length !== 1) return stop(0);
      var t = e.touches[0], dx = t.clientX - d.x;
      if (!d.on) {
        if (S.dragging) { d = null; return; }   // held long enough to move an event
        var ax = swipeAxis(dx, t.clientY - d.y); if (!ax) return; if (ax === 'y' || !e.cancelable) { d = null; return; }
        d.on = true; S.dragging = true;
      }
      e.preventDefault(); d.dx = dx; put(dx);
    }, { passive: false });
    function stop(dir) {
      if (!d) return; var was = d; d = null; if (!was.on) return;
      S.dragging = false; S.dragEnded = Date.now(); put(0);
      if (dir) { calMove(dir); var m = $app.querySelector('.cal-main'); if (m) slide(m, dir * innerWidth * .5, 0); }
      else { render(); var n = $app.querySelector('.cal-main'); if (n) slide(n, was.dx, 1); }   // back in place, with what arrived meanwhile
    }
    main.addEventListener('touchend', function () { if (d) stop(swipeDir(d.dx, Date.now() - d.at, innerWidth)); });
    main.addEventListener('touchcancel', function () { stop(0); });
  }

  // Drag an event in the month grid to another day: it keeps its time (or stays all day) and its length.
  function wireMonth() {
    var grid = $app.querySelector('.cal-grid.month'); if (!grid || S.pv) return;
    var d = null;
    function dayAt(x, y) { var els = document.elementsFromPoint(x, y); for (var i = 0; i < els.length; i++) if (els[i].classList.contains('cal-day')) return els[i]; return null; }
    grid.addEventListener('pointerdown', function (e) {
      var el = e.target.closest('.mdrag'); if (!el || (e.pointerType === 'mouse' && e.button !== 0)) return;
      var from = dayAt(e.clientX, e.clientY); if (!from) return;
      d = { el: el, id: el.getAttribute('data-ev'), from: from.getAttribute('data-id'), x: e.clientX, y: e.clientY, on: false, touch: e.pointerType !== 'mouse', pid: e.pointerId, over: null };
      if (S.calSel && S.calSel[d.id] && selCount() > 1) d.group = true;
      if (d.touch) d.timer = setTimeout(function () { if (d && !d.on) { begin(e.clientX, e.clientY); try { navigator.vibrate && navigator.vibrate(15); } catch (x) {} } }, 380);
    });
    function begin(x, y) {
      d.on = true; S.dragging = true; d.el.classList.add('dragsrc');
      if (d.group) grid.querySelectorAll('.picked').forEach(function (x) { x.classList.add('dragsrc'); });
      var r = d.el.getBoundingClientRect(), g = d.el.cloneNode(true);
      g.className += ' drag-ghost'; g.removeAttribute('data-a'); g.style.cssText += ';position:fixed;left:' + r.left + 'px;top:' + r.top + 'px;width:' + Math.min(r.width, 220) + 'px;height:' + r.height + 'px;margin:0';
      d.dx = x - r.left; d.dy = y - r.top; d.ghost = g; document.body.appendChild(g);
      try { grid.setPointerCapture(d.pid); } catch (z) {}
    }
    function mark(cell) { if (d.over === cell) return; if (d.over) d.over.classList.remove('drop'); d.over = cell; if (cell) cell.classList.add('drop'); }
    grid.addEventListener('pointermove', function (e) {
      if (!d) return;
      if (!d.on) { if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 6) return; if (d.touch) { clearTimeout(d.timer); d = null; return; } begin(e.clientX, e.clientY); }
      e.preventDefault();
      d.ghost.style.left = (e.clientX - d.dx) + 'px'; d.ghost.style.top = (e.clientY - d.dy) + 'px';
      mark(dayAt(e.clientX, e.clientY));
    });
    grid.addEventListener('touchmove', function (e) { if (d && d.on) e.preventDefault(); }, { passive: false });
    function end(e) {
      if (!d) return;
      clearTimeout(d.timer);
      var was = d; d = null;
      if (!was.on) return;
      S.dragging = false; S.dragEnded = Date.now();
      if (was.ghost) was.ghost.remove();
      var cell = e && e.type === 'pointerup' ? dayAt(e.clientX, e.clientY) : null, to = cell && cell.getAttribute('data-id');
      var dd = to ? E.daysBetween(E.fromKey(was.from), E.fromKey(to)) : 0;
      if (!dd) return render();
      if (was.group) return moveSel(dd, 0);
      var ev = evAll()[was.id]; if (!ev) return render();
      var c = JSON.parse(JSON.stringify(ev)); delete c.synced; delete c.gupd;
      c.start = E.at(E.addDays(ev.start, dd), hm(ev.start)); c.end = E.at(E.addDays(ev.end || ev.start, dd), hm(ev.end || ev.start));
      if (c.series) return scopeBox('Change repeating event', false, function (scope) { delete c.chg; c.scope = scope; c.keepRule = true; if (scope !== 'one') c.chg = ['time']; apply(E.opPut('events', c, by(), now())); }, render);
      apply(E.opPut('events', c, by(), now()));
    }
    grid.addEventListener('pointerup', end);
    grid.addEventListener('pointercancel', function (e) { if (d && !d.on) { clearTimeout(d.timer); d = null; } else end(e); });
  }
  function wireTimeline() {
    var sc = $app.querySelector('.cv-scroll'); if (!sc || (S.tpl && S.view === 'calendar')) return;
    var n = new Date(), start = Math.max(0, Math.min((n.getHours() - 1.5) * HOUR_PX, 24 * HOUR_PX));
    if (sc.closest('.cv-view')) {   // Today page: look only; taps on blocks open them, editing happens in the Calendar
      if (S.todayScroll == null || S.todayScrollDay !== E.dateKey(now())) { S.todayScroll = start; S.todayScrollDay = E.dateKey(now()); }
      sc.scrollTop = S.todayScroll;
      sc.addEventListener('scroll', function () { S.todayScroll = sc.scrollTop; });
      return;
    }
    fitTimeline();
    if (S.calScroll == null) { S.calScroll = start; if (n.getHours() < 8) S.calScroll = 7 * HOUR_PX; }
    sc.scrollTop = S.calScroll;
    sc.addEventListener('scroll', function () { S.calScroll = sc.scrollTop; });
    if (S.pv) return;   // the preview has its own clicks (wirePv)
    var body = sc.querySelector('.cv-body'), d = null;
    body.addEventListener('click', function (e) {
      if (S.dragEnded && Date.now() - S.dragEnded < 400) { e.preventDefault(); e.stopPropagation(); return; }
      var col = e.target.closest('.cv-col');
      if (!col || e.target.closest('.cv-ev')) return;
      if (selCount()) { S.calSel = {}; render(); return; }   // a click on empty time first ends the selection
      var y = e.clientY - col.getBoundingClientRect().top, mins = Math.max(0, Math.min(23 * 60 + 30, Math.floor(y / HOUR_PX * 2) * 30));
      var s = E.fromKey(col.dataset.day); s = E.at(s, (mins / 60 | 0) + ':' + (mins % 60));
      openEventEditor({ title: '', allDay: false, start: s, end: s + 60 * E.MIN });
    });
    body.addEventListener('pointerdown', function (e) {
      var el = e.target.closest('.cv-ev.drag'); if (!el || (e.pointerType === 'mouse' && e.button !== 0)) return;
      var colsEls = Array.prototype.slice.call(body.querySelectorAll('.cv-col')), col = el.parentNode;
      d = { el: el, id: el.dataset.ev, mode: e.target.classList.contains('rs') ? 'resize' : 'move', x: e.clientX, y: e.clientY, top: el.offsetTop, h: el.offsetHeight,
        colW: col.getBoundingClientRect().width, ci: colsEls.indexOf(col), n: colsEls.length, s: +el.dataset.s, e: +el.dataset.e, dm: 0, dc: 0, on: false, touch: e.pointerType !== 'mouse', pid: e.pointerId };
      // A selected event drags the whole selection with it.
      if (d.mode === 'move' && S.calSel && S.calSel[d.id] && selCount() > 1)
        d.group = Array.prototype.slice.call(body.querySelectorAll('.cv-ev.picked')).filter(function (x) { return x !== el; }).map(function (x) { return { el: x, top: x.offsetTop, s: +x.dataset.s, e: +x.dataset.e }; });
      if (d.touch) d.timer = setTimeout(function () { if (d && !d.on) { begin(); try { navigator.vibrate && navigator.vibrate(15); } catch (x) {} } }, 380);
    });
    function begin() { d.on = true; S.dragging = true; d.el.classList.add('dragging'); (d.group || []).forEach(function (g) { g.el.classList.add('dragging'); }); try { d.el.setPointerCapture(d.pid); } catch (x) {} }
    body.addEventListener('pointermove', function (e) {
      if (!d) return;
      var dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.on) { if (Math.abs(dx) + Math.abs(dy) < 6) return; if (d.touch) { clearTimeout(d.timer); d = null; return; } begin(); }
      e.preventDefault();
      var dm = Math.round(dy / (HOUR_PX / 4)) * 15;
      if (d.mode === 'move') {
        d.dc = d.n > 1 ? Math.max(-d.ci, Math.min(d.n - 1 - d.ci, Math.round(dx / d.colW))) : 0;
        d.dm = dm;
        d.el.style.top = (d.top + dm / 60 * HOUR_PX) + 'px';
        d.el.style.transform = 'translateX(' + d.dc * d.colW + 'px)';
        (d.group || []).forEach(function (g) {
          g.el.style.top = (g.top + dm / 60 * HOUR_PX) + 'px'; g.el.style.transform = 'translateX(' + d.dc * d.colW + 'px)';
          var gl = g.el.querySelector('small'); if (gl) gl.textContent = hm(g.s + dm * E.MIN) + '–' + hm(g.e + dm * E.MIN);
        });
      } else {
        d.dm = Math.max(dm, 15 - Math.round((d.e - d.s) / E.MIN));
        d.el.style.height = Math.max(6, d.h + d.dm / 60 * HOUR_PX) + 'px';
      }
      var lab = d.el.querySelector('small'), ns = d.mode === 'move' ? d.s + d.dm * E.MIN : d.s, ne = d.e + d.dm * E.MIN;
      if (lab) lab.textContent = hm(ns) + '–' + hm(ne);
    });
    body.addEventListener('touchmove', function (e) { if (d && d.on) e.preventDefault(); }, { passive: false });
    function end() {
      if (!d) return;
      clearTimeout(d.timer);
      var was = d; d = null;
      if (!was.on) return;
      S.dragging = false; S.dragEnded = Date.now();
      if (!was.dm && !was.dc) return render();
      if (was.group) return moveSel(was.dc, was.dm);
      var ev = evAll()[was.id]; if (!ev) return render();
      var c = JSON.parse(JSON.stringify(ev)); delete c.synced; delete c.gupd;
      if (was.mode === 'move') { var ds = was.dm * E.MIN; c.start = E.at(E.addDays(c.start, was.dc), hm(c.start)) + ds; c.end = c.start + (ev.end - ev.start); }
      else c.end = ev.end + was.dm * E.MIN;
      if (c.series) return scopeBox('Change repeating event', false, function (scope) { delete c.chg; c.scope = scope; c.keepRule = true; if (scope !== 'one') c.chg = ['time']; apply(E.opPut('events', c, by(), now())); }, render);
      apply(E.opPut('events', c, by(), now()));
    }
    body.addEventListener('pointerup', end);
    body.addEventListener('pointercancel', function () { if (d && !d.on) { clearTimeout(d.timer); d = null; } else end(); });
  }

  // ---------- Tasks: singles, habits and projects ----------
  // One list at a time (the switch at the top), or on a computer all three side by side ("Show all").
  var TK_SECS = [['single', '✅ Single'], ['habit', '🔁 Habits'], ['project', '🗂️ Projects']];
  function tkSec() { var v = lsGet('scaffold-tasks'); return v === 'habit' || v === 'project' ? v : 'single'; }
  function tkAll() { return PLATFORM === 'desktop' && lsGet('scaffold-tasks-all') === '1'; }
  function tasksView() {
    if (S.project && S.state.projects[S.project] && !S.state.projects[S.project].del) return projectView(S.state.projects[S.project]);
    var cur = tkSec(), all = tkAll(), draw = { single: singlesList, habit: habitsList, project: projectsList };
    return '<div class="tk-top">' + (all ? '<h2>Tasks</h2>' : '<div class="seg tk-seg">' + TK_SECS.map(function (x) { return '<button class="seg-b' + (x[0] === cur ? ' on' : '') + '" data-a="tkSec" data-id="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>') +
      (PLATFORM === 'desktop' ? '<button class="btn ghost sm" data-a="tkAll">' + (all ? 'Show one' : 'Show all') + '</button>' : '') + '</div>' +
      (all ? '<div class="tk-cols">' + TK_SECS.map(function (x) { return '<section>' + draw[x[0]]() + '</section>'; }).join('') + '</div>' : draw[cur]());
  }
  function projectsList() {
    var projects = live('projects').sort(function (a, b) { return (a.deadline || '9999').localeCompare(b.deadline || '9999') || a.name.localeCompare(b.name); });
    var brought = {}; projects.forEach(function (p) { if (p.vault) brought[p.vault] = 1; });
    var vault = isDev() ? E.vaultProjects(S.state).filter(function (v) { return !brought[v.key]; }) : [];   // Obsidian: the dev's devices only
    return '<div class="sec-head"><h2>Projects</h2><button class="btn primary sm" data-a="editProject">＋ Project</button></div>' +
      (projects.length ? '<div class="proj-grid">' + projects.map(projectCard).join('') + '</div>' : '<p class="empty">No projects yet.</p>') +
      (vault.length ? '<details class="vault"><summary>🗂️ From your Obsidian vault (' + vault.length + ' active)</summary>' + vault.map(function (v) {
        return '<div class="row vrow"><span class="row-main"><b>' + esc(v.name) + '</b><small>' + (v.total || v.items.length) + ' open items' + (v.desc ? ' · ' + esc(v.desc.slice(0, 70)) : '') + '</small></span><button class="btn sm" data-a="bringIn" data-id="' + esc(v.key) + '">Bring in</button></div>';
      }).join('') + '</details>' : '');
  }
  function singlesList() {
    var todos = live('todos').filter(function (t) { return !t.test; });
    var today = E.dateKey(now()), groups = { fav: [], now: [], later: [], repeat: [], someday: [], done: [] };
    todos.forEach(function (t) {
      var rep = t.repeat || 'none', c = (S.state.comps || {})[E.itemKey(S.state, t.id, now())], done = c && !c.undone;
      if (t.fav && rep === 'none') groups.fav.push(t);
      else if (rep !== 'none') groups.repeat.push(t);
      else if (done) groups.done.push(t);
      else if (!t.date) groups.someday.push(t);
      else if (t.date <= today) groups.now.push(t);
      else groups.later.push(t);
    });
    groups.later.sort(function (a, b) { return a.date.localeCompare(b.date); });
    var doneAt = function (t) { var c = (S.state.comps || {})[E.compKey(t.id, 'once')]; return (c && c.ts) || 0; };
    groups.done.sort(function (a, b) { return doneAt(b) - doneAt(a); });
    function sec(title, list) { return list.length ? '<h3 class="mt">' + title + '</h3><div class="grid-cards">' + list.map(todoRow).join('') + '</div>' : ''; }
    return '<div class="sec-head"><h2>Singles</h2><button class="btn primary sm" data-a="editTodo">＋ Task</button></div>' +
      (todos.length ? sec('⭐ Favorites', groups.fav.sort(function (a, b) { return a.title.localeCompare(b.title); })) + sec('Today and overdue', groups.now) + sec('Coming up', groups.later) + sec('Repeating (old: will become habits)', groups.repeat) + sec('No deadline', groups.someday) + sec('Done', groups.done.slice(0, 10)) : '<p class="empty">No singles yet.</p>');
  }

  function todoWhen(t) {
    var rep = t.repeat || 'none', by = t.dueEnd ? 'end of day' : (t.due || '21:00');
    if (rep === 'custom') { var full = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], ds = (t.days || []).slice().sort(); return (ds.length && ds.length < 7 ? ds.map(function (d) { return full[d]; }).join(', ') : 'Every day') + ' · by ' + by; }
    if (rep === 'week') return 'Every week · by ' + WEEKDAYS[t.dueDay == null ? 5 : +t.dueDay] + ' ' + by;
    if (rep === 'month') return 'Every month · by day ' + (t.dueDay || 'last') + ' ' + by;
    if (rep === 'days') return 'Every ' + (t.every || 2) + ' days · by ' + by;
    if (!t.date) return 'No deadline';
    return 'Due ' + niceDay(t.date) + (t.due && t.due !== '23:59' ? ' ' + t.due : '');
  }
  function tickBox(id, done) {
    var hb = (S.state.tasks || {})[id];
    if (hb && !E.habitPeriod(hb, now(), S.state)) return '<span class="tickbox off" data-tip="Nothing due today"></span>';   // a habit's off day (or paused): nothing to tick
    if (done == null) done = E.doneAt(S.state, id, now());
    return '<button class="tickbox' + (done ? ' on' : '') + '" data-a="tickDone" data-id="' + esc(id) + '" data-tip="' + (done ? 'Completed: tap to undo' : 'Task Completed') + '" aria-label="Task Completed">' + (done ? '✓' : '') + '</button>';
  }
  function stepNote(t) { return E.stepsOf(t) ? ' · ☑ ' + stepCount(t.id) : ''; }
  function todoRow(t) {
    var proj = projectOf(t), c = (S.state.comps || {})[E.itemKey(S.state, t.id, now())], done = c && !c.undone;
    var late = !done && (t.repeat || 'none') === 'none' && t.date && t.date < E.dateKey(now());
    var star = (t.repeat || 'none') !== 'none' ? '' : '<button class="fav-b' + (t.fav ? ' on' : '') + '" data-a="favTodo" data-id="' + t.id + '" data-tip="' + (t.fav ? 'Remove from Favorites' : 'Save as Favorite') + '" aria-label="Favorite">' + (t.fav ? '★' : '☆') + '</button>';
    return '<div class="row-wrap">' + (star ? '<div class="fav-card">' : '') + '<button class="row' + (done ? ' dn' : '') + '" data-a="editTodo" data-id="' + t.id + '" style="--c:' + taskColor(t) + '">' +
      '<span class="emoji sm">' + esc(t.emoji || '✅') + '</span><span class="row-main"><b>' + (done ? '✓ ' : '') + esc(t.title) + '</b><small' + (late ? ' class="late-t"' : '') + '>' + esc(todoWhen(t)) + stepNote(t) + (proj ? ' · ' + esc(proj.name) : '') + '</small></span>' +
      '<span class="row-lvl">' + pushIcons(t, 'todo') + '</span></button>' + star + (star ? '</div>' : '') + (done ? (t.fav ? '<button class="btn sm" data-a="again" data-id="' + t.id + '">↻ Do it again</button>' : '') : periodSquare('todo', t.id, t)) + tickBox(t.id, done) + '</div>';
  }

  // A project's progress: from its tasks (done / all) by default, or a percentage the user sets by hand.
  function projPct(p, pr) { return p.manual ? Math.max(0, Math.min(100, Math.round(+p.progress || 0))) : pr.total ? Math.round(pr.done / pr.total * 100) : 0; }
  function habitsOf(pid) { return live('tasks').filter(function (t) { return t.project === pid && !t.test; }); }
  function projectCard(p) {
    var pr = E.projectProgress(S.state, p.id, now()), frac = projPct(p, pr) / 100;
    return '<button class="proj" data-a="openProject" data-id="' + p.id + '" style="--c:' + taskColor(p) + '"><span class="proj-e">' + esc(p.emoji || '🗂️') + '</span><b>' + esc(p.name) + '</b>' +
      '<small>' + (p.manual ? projPct(p, pr) + '% · ' : '') + pr.done + '/' + pr.total + ' tasks' + (habitsOf(p.id).length ? ' · ' + habitsOf(p.id).length + ' habit' + (habitsOf(p.id).length > 1 ? 's' : '') : '') + (p.deadline ? ' · due ' + esc(niceDay(p.deadline)) : '') + (p.vault && isDev() ? ' · 🗂️ vault' : '') + '</small>' +
      '<span class="pbar"><i style="width:' + Math.round(frac * 100) + '%"></i></span></button>';
  }

  function projectView(p) {
    var pr = E.projectProgress(S.state, p.id, now());
    var todos = live('todos').filter(function (t) { return t.project === p.id; }), habits = habitsOf(p.id);
    var vp = vaultOf(p), used = {};
    todos.forEach(function (t) { if (t.vault && t.vault.item) used[t.vault.item] = 1; });
    var dd = p.deadline ? Math.round((E.fromKey(p.deadline) - E.fromKey(E.dateKey(now()))) / E.DAY) : null;
    return '<div class="sec-head"><button class="btn ghost sm" data-a="backProjects">‹ Projects</button><button class="btn ghost sm" data-a="editProject" data-id="' + p.id + '">Edit</button></div>' +
      '<section class="hero proj-hero" style="--c:' + taskColor(p) + '"><span class="proj-e big">' + esc(p.emoji || '🗂️') + '</span><div class="hero-txt"><div class="big">' + esc(p.name) + '</div>' +
      '<div class="goal">' + (p.manual ? projPct(p, pr) + '% done (set by hand) · ' : '') + pr.done + ' of ' + pr.total + ' tasks done' + (p.deadline ? ' · deadline ' + esc(niceDay(p.deadline)) + (dd != null ? (dd >= 0 ? ' (' + dd + ' days left)' : ' <span class="late-t">(' + (-dd) + ' days late)</span>') : '') : '') + '</div>' +
      '<span class="pbar"><i style="width:' + projPct(p, pr) + '%"></i></span></div></section>' +
      '<div class="sec-head"><h3>Tasks</h3><span class="sp"></span><button class="btn sm" data-a="addToProject" data-id="' + p.id + '">＋ Add existing task</button><button class="btn primary sm" data-a="newTask" data-k="' + esc(JSON.stringify({ project: p.id, color: p.color })) + '">＋ New task</button></div>' +
      (todos.length ? todos.map(todoRow).join('') : habits.length ? '' : '<p class="empty">No tasks in this project yet.</p>') +
      (habits.length ? '<h3 class="mt">Habits</h3><div class="grid-cards wide">' + habitRows(habits, E.stats(S.state, now(), 28)) + '</div>' : '') +
      (p.vault && isDev() ? '<h3 class="mt">🗂️ Development items in the vault</h3>' + (vp ? (vp.items.length ? '<p class="muted">Pick the ones you want to turn into tasks.' + (vp.total > vp.items.length ? ' Showing ' + vp.items.length + ' of ' + vp.total + '.' : '') + '</p>' + vp.items.map(function (it, i) {
        return '<div class="row vrow' + (used[it] ? ' dn' : '') + '"><span class="row-main"><span>' + esc(cleanItem(it)) + '</span></span>' + (used[it] ? '<span class="chip done">task</span>' : '<button class="btn sm" data-a="vaultTask" data-id="' + i + '">＋ Task</button>') + '</div>';
      }).join('') : '<p class="empty">No open Development items.</p>') : '<p class="muted">Waiting for a computer to read this project from the vault…</p>') : '');
  }

  // ---------- Habits ----------
  function habitsList() {
    var st = E.stats(S.state, now(), 28), pct = st.week == null ? null : Math.round(st.week * 100);
    var hadTiny = st.tasks.some(function (x) { return x.cells.some(function (c) { return c.s === 'tiny'; }); });
    var rows = habitRows(live('tasks').filter(function (t) { return !t.test; }), st);
    return '<div class="sec-head"><h2>Habits</h2><button class="btn primary sm" data-a="editHabit">＋ Habit</button></div>' +
      '<section class="hero">' + ring(pct == null ? 0 : pct / 100, 110, 11, pctColor(pct), '<b>' + (pct == null ? '–' : pct + '%') + '</b><small>last 10 times</small>') +
      '<div class="hero-txt"><div class="big">' + (pct == null ? 'No data yet' : pct >= 80 ? 'On target 🎯' : 'Goal: 80%') + '</div>' +
      (hadTiny ? '<div class="goal">Full = 1 · 🌱 old tiny win = ½</div>' : '') + '<div class="goal">⛔ Emergency stops this week: <b>' + st.stops + '</b></div></div></section>' +
      '<div class="legend"><span><i class="h-full"></i>done</span>' + (hadTiny ? '<span><i class="h-tiny"></i>tiny</span>' : '') + '<span><i class="h-miss"></i>missed</span><span><i class="h-none"></i>held</span><span class="lg-note">1 square per time · newest last →</span></div>' +
      (rows ? '<div class="grid-cards wide">' + rows + '</div>' : '<p class="empty">No habits yet.</p>') +
      '<h3 class="mt">Templates</h3><div class="tpl-grid">' + TEMPLATES.map(function (t, i) {
        return '<button class="tpl" data-a="template" data-id="' + i + '" style="--c:' + t.color + '"><span>' + t.emoji + '</span>' + esc(t.title) + '<small>' + pushLabel(t, 'habit') + '</small></button>';
      }).join('') + '</div>';
  }
  function habitRows(list, st) {
    var byId = {}, lockedId = S.r.lock && S.r.lock.id; st.tasks.forEach(function (x) { byId[x.id] = x; });
    return list.sort(function (a, b) { return ((a.active === false) - (b.active === false)) || (a.due || '').localeCompare(b.due || ''); }).map(function (t) {
      var x = byId[t.id], on = t.active !== false, proj = projectOf(t);
      var p = x && x.week != null ? Math.round(x.week * 100) + '%' : '–';
      // Title on its own line across the card; below it: % over streak, the time block, and the check button over the active switch.
      return '<div class="stat-row' + (on ? '' : ' off') + '" style="--c:' + taskColor(t) + '"><div class="stat-in">' +
        '<button class="habit-open" ' + (t.id === lockedId ? 'disabled data-tip="Locked habits cannot be edited"' : 'data-a="editHabit" data-id="' + t.id + '"') + '><span class="emoji sm">' + esc(t.emoji) + '</span><span class="row-main"><b>' + esc(t.title) + '</b><small>' + esc(habitWhen(t)) + stepNote(t) + (proj ? ' · ' + esc(proj.name) : '') + ' · ' + pushIcons(t, 'habit') + '</small></span></button>' +
        '<div class="stat-head"><div class="stat-nums"><span class="stat-num">' + p + '</span>' + (x && x.streak ? '<span class="streak">🔥 ' + x.streak + '</span>' : '') + '</div>' +
        periodSquare('habit', t.id, t) +
        '<div class="stat-act">' + tickBox(t.id) + '<button class="switch' + (on ? ' on' : '') + '" data-a="toggleHabit" data-id="' + t.id + '" data-tip="' + (on ? 'Active' : 'Paused') + '"><i></i></button></div></div>' +
        (x ? '<div class="heat">' + x.cells.map(function (c) { return '<i class="h-' + c.s + '" data-tip="' + c.day + '"></i>'; }).join('') + '</div>' : '') + '</div></div>';
    }).join('');
  }


  // ---------- Restriction modes ----------
  function myDev() { return S.local.deviceId || ''; }
  function allModes() { return [E.FULL_LOCK].concat(live('modes').sort(function (a, b) { return (a.name || '').localeCompare(b.name || ''); })); }
  function lockModeName(t) { var m = E.modeById(S.state, t.lockMode || 'full') || E.FULL_LOCK; return m.name; }
  function androidPreset() { return { apps: ['com.whatsapp', 'com.whatsapp.w4b', 'com.scaffold.app'], sites: [] }; }
  // Same as desktop/modes.js PRESET: the browsers Scaffold can filter, WhatsApp and Scaffold.
  function presetFor(d) { return d.platform === 'android' ? androidPreset() : d.platform === 'mac' ? { apps: ['com.operasoftware.Opera', 'com.operasoftware.OperaGX', 'com.google.Chrome', 'com.microsoft.edgemac', 'com.brave.Browser', 'com.vivaldi.Vivaldi', 'com.apple.Safari', 'net.whatsapp.WhatsApp', 'desktop.WhatsApp', 'com.scaffold.desktop'], sites: ['web.whatsapp.com'] } : { apps: ['opera.exe', 'chrome.exe', 'msedge.exe', 'firefox.exe', 'brave.exe', 'vivaldi.exe', 'whatsapp.exe', 'scaffold.exe'], sites: ['web.whatsapp.com'] }; }
  // Devices that published their apps (records may be split in parts: id#n). This device is listed even before it has.
  function devices() {
    var by = {}, d = S.state.devs || {};
    Object.keys(d).forEach(function (k) {
      var r = d[k]; if (!r || r.del) return;
      var base = k.split('#')[0], x = by[base] || (by[base] = { id: base, parts: [], seen: 0 });
      x.seen = Math.max(x.seen, r.ts || 0);
      if (k.slice(-5) === '#seen') return;
      x.parts.push(r); if (r.name) { x.name = r.name; x.platform = r.platform; }
    });
    var out = Object.keys(by).map(function (k) {
      var x = by[k]; x.parts.sort(function (a, b) { return (a.part || 0) - (b.part || 0); });
      x.apps = [].concat.apply([], x.parts.map(function (r) { return r.apps || []; })); delete x.parts;
      x.inactive = x.id !== myDev() && now() - x.seen > DEV_IDLE; return x;
    }).filter(function (x) { return x.name; });
    if (myDev() && !by[myDev()] && PLATFORM !== 'web') out.push({ id: myDev(), name: S.local.deviceName || 'This device', platform: PLATFORM === 'android' ? 'android' : /mac/i.test(navigator.platform) ? 'mac' : 'win', apps: PLATFORM === 'android' ? listApps().map(function (a) { return { id: a.pkg, label: a.label }; }) : [] });
    return out.sort(function (a, b) { return (a.id === myDev() ? -1 : 0) - (b.id === myDev() ? -1 : 0) || (a.inactive ? 1 : 0) - (b.inactive ? 1 : 0) || a.name.localeCompare(b.name); });
  }
  var DEV_ICON = { android: '📱', mac: '💻', win: '🖥️', web: '🌐' };
  // A device that hasn't checked in for 3 days (uninstalled, or off) shows as inactive. Each running Scaffold checks in every 6 h.
  var DEV_IDLE = 3 * 864e5;
  function devTag(d) { return d.inactive ? ' <small class="dev-off" data-tip="Not seen since ' + esc(niceDay(E.dateKey(d.seen))) + '. It comes back by itself if Scaffold runs there again.">· inactive</small>' : ''; }
  // After a reinstall: this device is already listed under its old id (same hardware key) → take that id back, drop the new one.
  function adoptDevice() {
    if (S.adopted || !S.local.hw || !S.local.syncCode || !myDev()) return;
    var d = S.state.devs || {}, best = null, mine = myDev();
    Object.keys(d).forEach(function (k) { var r = d[k], base = k.split('#')[0]; if (r && !r.del && r.hw === S.local.hw && base !== mine && (!best || (r.ts || 0) > best.ts)) best = { id: base, ts: r.ts || 0 }; });
    if (!best) return;
    S.adopted = true;
    var p = { devs: {} }, t = now();
    Object.keys(d).forEach(function (k) { if (k.split('#')[0] === mine && !d[k].del) p.devs[k] = { id: k, del: true, ts: t, by: by() }; });
    if (Object.keys(p.devs).length) apply(p);
    B.setLocal('deviceId', JSON.stringify(best.id)); S.local.deviceId = best.id;
    var old = (d[best.id] || {}).name; toast('🔗 Reconnected as ' + (old || 'this device') + ' (same device as before)');
  }
  // Phones and tablets publish their apps from here (computers do it from the desktop app).
  function publishAndroidApps() {
    if (PLATFORM !== 'android' || !myDev() || !S.local.syncCode) return;
    var apps = listApps().map(function (a) { return { id: a.pkg, label: a.label }; }).sort(function (a, b) { return a.label.localeCompare(b.label); });
    var cur = (S.state.devs || {})[myDev()], sig = JSON.stringify(apps.map(function (a) { return a.id; })) + (S.local.deviceName || '');
    if (cur && cur.sig === sig && now() - (cur.ts || 0) < 7 * E.DAY) return;
    var per = 40, parts = Math.max(1, Math.ceil(apps.length / per)), p = { devs: {} }, t = now();
    for (var i = 0; i < parts; i++) { var r = { id: i ? myDev() + '#' + i : myDev(), part: i, apps: apps.slice(i * per, (i + 1) * per), ts: t, by: by() }; if (!i) { r.name = S.local.deviceName || 'Phone'; r.platform = 'android'; r.parts = parts; r.sig = sig; if (S.local.hw) r.hw = S.local.hw; } p.devs[r.id] = r; }
    apply(p);
  }
  // What triggers the mode or lock in force, the same block on every screen that shows one (user, 2026-12-24).
  function whyNow() { if (!S.act) return null; if (S.whyOf === S.act) return S.whyIs; S.whyOf = S.act; try { return S.whyIs = E.whyMode(S.state, now(), S.r, myDev()); } catch (e) { return S.whyIs = null; } }
  function whyColor(x) { var c = x.src === 'event' && evAll()[x.id]; c = c ? evColor(c) : x.color; return /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#7c9cff'; }
  function whyBlock(o) {   // o.bare: the screen already shows the name and icon in big letters
    var w = whyNow(), x = w && w[0]; if (!x) return '';
    var set = w.length > 1 && w.every(function (y) { return y.until; }) ? Math.max.apply(null, w.map(function (y) { return y.until; })) : 0, last = function (y) { return set && y.until === set ? ' <em>ends last</em>' : ''; };
    return '<div class="why" style="--c:' + whyColor(x) + '"><div class="why-top"><span class="why-k">' + esc(x.src === 'manual' ? 'Turned on by hand' : x.what) + last(x) + '</span><span class="why-m">' + esc((x.mode.emoji || '🛡️') + ' ' + x.mode.name) + '</span></div>' +
      (o && o.bare || x.src === 'manual' ? '' : '<div class="why-t"><span>' + esc(x.emoji) + '</span><b>' + esc(x.title) + '</b></div>') +
      '<div class="why-l">' + esc(x.say) + (x.src === 'lock' ? ' · <span data-ago="' + x.start + '"></span> ago' : '') + '.</div><div class="why-e">' + esc(x.ends) + ', or with ⛔ ' + (S.mode === 'block' || S.r.lock ? 'Emergency stop' : 'Stop all') + '.</div>' +
      (w.length > 1 ? '<div class="why-also"><small>Also on. ' + (w.length > 2 ? 'These take' : 'It takes') + ' over when the first one ends:</small>' + w.slice(1).map(function (y) {
        return '<div class="why-o" style="--c:' + whyColor(y) + '"><span>' + esc(y.emoji) + '</span><div><b>' + esc(y.src === 'manual' ? y.title : y.what + ': ' + y.title) + '</b>' + last(y) + '<small>' + esc((y.mode.emoji || '🛡️') + ' ' + y.mode.name + ' · ' + y.ends) + '</small></div></div>'; }).join('') + '</div>' : '') + '</div>';
  }
  function modeChip() {
    var a = S.act; if (!a) return '';
    return '<button class="pill mode-chip" data-a="modeChip" style="--c:' + esc(a.mode.color || '#7c9cff') + '" data-tip="' + esc((whyNow() || [{ short: '' }])[0].short) + '">' + esc(a.mode.emoji || '🛡️') + ' ' + esc(a.mode.name) + (a.until ? '<small> · until ' + hm(a.until) + '</small>' : '') + '</button>';
  }
  function modeSummary(m) {
    var ds = devices().map(function (d) { var l = E.modeList(m, d.id); return (DEV_ICON[d.platform] || '•') + ' ' + l.apps.length + (d.platform !== 'android' ? ' + ' + l.sites.length + ' sites' : ''); }).join(' · ');
    return m.builtin ? 'Blocks everything except the unblockable apps' : (m.list === 'white' ? 'Allows only: ' : 'Blocks: ') + ds;
  }
  function modesView() {
    var a = S.act, eventOn = a && a.src !== 'manual';
    var head = '<div class="sec-head"><h2>Restriction modes</h2><button class="btn primary sm" data-a="editMode">＋ Mode</button></div>' +
      (strict() ? '' : '<div class="callout"><p>🔒 Presence features are off, so modes don’t block anything. You can still make and edit them. To use them, turn on <b>Presence features</b> in Settings → Setup.</p></div>') +
      (a ? '<section class="hero mode-hero" style="--c:' + esc(a.mode.color || '#7c9cff') + '"><span class="proj-e big">' + esc(a.mode.emoji || '🛡️') + '</span><div class="hero-txt"><div class="big">' + esc(a.mode.name) + ' Mode is on</div>' +
        whyBlock() +
        (a.src === 'manual' ? '<button class="btn sm" data-a="modeOff">Turn off</button>' : '') + '</div></section>' : '<p class="muted">No mode is on. Turn one on below, or give an event a mode in the calendar.</p>');
    var rows = allModes().map(function (m) {
      var on = a && a.mode.id === m.id;
      return '<div class="row-wrap"><button class="row' + (on ? ' on' : '') + '" ' + (m.builtin ? '' : 'data-a="editMode" data-id="' + esc(m.id) + '"') + ' style="--c:' + esc(m.color || '#7c9cff') + '"><span class="emoji sm">' + esc(m.emoji || '🛡️') + '</span><span class="row-main"><b>' + esc(m.name) + (on ? ' · on' : '') + '</b><small>' + esc(modeSummary(m)) + '</small></span></button>' +
        (on || !strict() ? '' : '<button class="btn sm" data-a="modeOn" data-id="' + esc(m.id) + '"' + (eventOn ? ' disabled data-tip="A mode from an event, a started task or a deadline lock is on"' : '') + '>Turn on</button>') + '</div>';
    }).join('');
    var ub = devices().map(function (d) {
      var u = E.unblockOf(S.state, d.id), set = u || presetFor(d), names = {}; (d.apps || []).forEach(function (x) { names[x.id] = x.label; });
      var list = (set.apps || []).filter(function (id) { return names[id]; }).map(function (id) { return names[id]; }).concat(d.platform !== 'android' ? set.sites || [] : []);
      return '<button class="row" data-a="editUnblock" data-id="' + esc(d.id) + '"><span class="emoji sm">' + (DEV_ICON[d.platform] || '•') + '</span><span class="row-main"><b>' + esc(d.name) + (d.id === myDev() ? ' (this device)' : '') + devTag(d) + '</b><small>' + esc(list.join(', ') || 'Nothing') + (u ? '' : ' · preset') + '</small></span></button>';
    }).join('');
    return head + '<h3 class="mt">Modes</h3><div class="grid-cards">' + rows + '</div>' +
      '<h3 class="mt">🔓 Unblockable</h3><p class="muted">No mode ever blocks these, on each device.</p><div class="grid-cards">' + ub + '</div>' +
      (devices().length < 2 ? '<p class="muted">Other devices show up here once they run this version.</p>' : '');
  }
  function appPicker(d, chosen, name) {
    var apps = (d.apps || []).slice(), have = {}; apps.forEach(function (x) { have[x.id] = 1; });
    chosen.forEach(function (id) { if (!have[id]) apps.push({ id: id, label: id }); });
    return '<input class="app-filter" type="search" placeholder="Search apps…" data-for="' + esc(name) + '">' +
      '<div class="apps" data-list="' + esc(name) + '">' + (apps.length ? apps.map(function (x) { return '<label class="check sm"><input type="checkbox" name="' + esc(name) + '" value="' + esc(x.id) + '"' + (chosen.indexOf(x.id) >= 0 ? ' checked' : '') + '> ' + esc(x.label) + '</label>'; }).join('') : '<p class="muted">This device hasn’t sent its app list yet.</p>') + '</div>';
  }
  function wireFilters(f) {
    f.addEventListener('input', function (e) {
      var inp = e.target.closest('.app-filter'); if (!inp) return;
      var q = inp.value.toLowerCase(), box = f.querySelector('[data-list="' + inp.getAttribute('data-for') + '"]');
      box.querySelectorAll('label').forEach(function (l) { l.style.display = !q || l.textContent.toLowerCase().indexOf(q) >= 0 ? '' : 'none'; });
    });
  }
  function sitesText(list) { return esc((list || []).join('\n')); }
  function readSites(v) { return String(v || '').split(/[\s,]+/).map(function (x) { return E.parseUrl(x).host || ''; }).filter(Boolean).filter(function (x, i, a) { return a.indexOf(x) === i; }); }
  function openModeEditor(m) {
    var isNew = !m || !m.id, t = Object.assign({ name: '', emoji: '🎨', color: COLORS[4], list: 'black', dev: {} }, m || {}), ds = devices();
    $modal.innerHTML = modalShell(isNew ? 'New mode' : 'Edit mode',
      '<label class="field">Name<input name="name" required maxlength="40" value="' + esc(t.name) + '" placeholder="e.g. Drawing"></label>' + emojiField(t) + colorField(t) +
      '<div class="field">How it works<div class="levels two-l">' + [['black', '⛔', 'Block these', 'Everything else stays open.'], ['white', '✅', 'Allow only these', 'Everything else is blocked.']].map(function (x) {
        return '<label class="lvl' + (t.list === x[0] ? ' on' : '') + '"><input type="radio" name="list" value="' + x[0] + '"' + (t.list === x[0] ? ' checked' : '') + '><span class="lvl-ic">' + x[1] + '</span><span><b>' + x[2] + '</b><small>' + x[3] + '</small></span></label>';
      }).join('') + '</div></div>' +
      ds.map(function (d, i) {
        var l = E.modeList(t, d.id);
        return '<details class="dev-box"' + (i === 0 ? ' open' : '') + '><summary>' + (DEV_ICON[d.platform] || '•') + ' ' + esc(d.name) + devTag(d) + ' <small>' + l.apps.length + ' apps' + (d.platform !== 'android' ? ', ' + l.sites.length + ' sites' : '') + '</small></summary>' +
          '<div class="field">Apps' + appPicker(d, l.apps, 'a_' + d.id) + '</div>' +
          (d.platform !== 'android' ? '<label class="field">Websites <small>(one per line, e.g. youtube.com; searching always works)</small><textarea name="s_' + esc(d.id) + '" rows="3">' + sitesText(l.sites) + '</textarea></label>' : '') + '</details>';
      }).join('') + '<p class="muted">The unblockable apps are never blocked, whatever is picked here.</p>', !isNew);
    var f = wire(t, function (fd) {
      t.name = fd.get('name').trim(); t.list = fd.get('list') || 'black'; t.dev = t.dev || {};
      ds.forEach(function (d) { t.dev[d.id] = { apps: fd.getAll('a_' + d.id), sites: d.platform !== 'android' ? readSites(fd.get('s_' + d.id)) : [] }; });
      var mp = E.opPut('modes', t, by(), now()); apply(mp); if (isNew) made('modes', Object.keys(mp.modes)[0]); else closeModal(); toast(isNew ? '🛡️ Mode added' : 'Saved');
    }, function () { confirmBox('Delete “' + t.name + '” Mode?', 'Events and locks that use it stop using it.', 'Delete', function () { apply(E.opDel('modes', t, by(), now())); closeModal(); }); });
    wireFilters(f);
  }
  function openUnblockEditor(devId) {
    var d = devices().filter(function (x) { return x.id === devId; })[0]; if (!d) return;
    var cur = E.unblockOf(S.state, d.id) || presetFor(d);
    $modal.innerHTML = modalShell('🔓 Unblockable · ' + esc(d.name),
      '<p class="muted">No mode ever blocks these on ' + esc(d.name) + '.' + (d.platform !== 'android' ? ' Keep the browser here: blocked websites freeze inside it.' : '') + '</p>' +
      '<div class="field">Apps' + appPicker(d, cur.apps || [], 'ua') + '</div>' +
      (d.platform !== 'android' ? '<label class="field">Websites <small>(one per line)</small><textarea name="us" rows="3">' + sitesText(cur.sites) + '</textarea></label>' : ''), false);
    var f = wire({}, function (fd) {
      var u = JSON.parse(JSON.stringify((S.state.cfg || {}).unblock || { id: 'unblock', dev: {} })); delete u.ts; delete u.by; delete u.del; u.id = 'unblock'; u.dev = u.dev || {};
      u.dev[d.id] = { apps: fd.getAll('ua'), sites: d.platform !== 'android' ? readSites(fd.get('us')) : [] };
      apply(E.opPut('cfg', u, by(), now())); closeModal(); toast('Saved');
    });
    wireFilters(f);
  }
  function turnOnBox(id) {
    var m = E.modeById(S.state, id); if (!m) return;
    var el = document.createElement('div');
    el.className = 'modal-bg top-layer';
    el.innerHTML = '<div class="modal small"><h2>' + esc((m.emoji || '🛡️') + ' ' + m.name) + '</h2><p>Turn it on for:</p><div class="row-btns dur">' +
      [[30, '30 min'], [60, '1 hour'], [120, '2 hours'], [0, 'Until I turn it off']].map(function (x) { return '<button class="btn" data-min="' + x[0] + '">' + x[1] + '</button>'; }).join('') +
      '</div><div class="modal-actions"><span class="sp"></span><button class="btn ghost" data-no>Cancel</button></div></div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-min]');
      if (b) { var mins = +b.getAttribute('data-min'), t = now(); el.remove(); apply(E.opPut('cfg', { id: 'modeOn', mode: id, at: t, until: mins ? t + mins * E.MIN : 0 }, by(), t)); toast('🛡️ ' + m.name + ' Mode is on'); }
      else if (e.target.closest('[data-no]') || e.target === el) el.remove();
    });
  }
  // Computers: the "Close this Program" pop-up (one row per program open when the mode started).
  function closeProgView() {
    var g = S.local.guard || {}, list = g.list || [];
    if (!list.length) { setTimeout(function () { B.closeWindow(); }, 300); return '<section class="remind"><p class="muted">Nothing to close.</p></section>'; }
    var most = Math.max.apply(null, list.map(function (p) { return p.waits || 0; }));
    var all = list.length > 1 ? '<div class="cp-all"><button class="btn primary" data-a="guardAct" data-id="freezeAll">🧊 Freeze All Programs</button>' +
      (most < 3 ? '<button class="btn" data-a="guardAct" data-id="waitAll">⏳ Give me 2 minutes' + (most ? ' (' + (3 - most) + ' left)' : '') + '</button>' : '') + '</div>' : '';
    return '<section class="closeprog"><h2>🛡️ ' + esc(S.act ? S.act.mode.name : g.mode) + ' Mode is on</h2>' + whyBlock() + '<p class="muted">These programs are blocked now. Save your work, then choose.</p>' + all +
      list.map(function (p) {
        return '<div class="cp-row"><b>' + esc(p.name) + '</b><div class="row-btns"><button class="btn primary sm" data-a="guardAct" data-id="close" data-k="' + esc(p.id) + '">Close Now</button>' +
          (p.waits < 3 ? '<button class="btn sm" data-a="guardAct" data-id="wait" data-k="' + esc(p.id) + '">Give me 2 minutes' + (p.waits ? ' (' + (3 - p.waits) + ' left)' : '') + '</button>' : '') +
          '<button class="btn ghost sm" data-a="guardAct" data-id="freeze" data-k="' + esc(p.id) + '">🧊 Freeze program instead</button></div></div>';
      }).join('') + '</section>';
  }

  // ---------- Notes ----------
  function notesView() {
    var notes = live('notes').sort(function (a, b) { return ((a.active === false) - (b.active === false)) || (a.every || 0) - (b.every || 0); });
    return '<div class="sec-head"><h2>Notes</h2><button class="btn primary sm" data-a="editNote">＋ Note</button></div>' +
      '<p class="muted">Each note pops up on every device at its own rhythm and stays until you tap “Got it”.</p>' +
      (notes.length ? '<div class="grid-cards">' + notes.map(function (n) {
        var on = n.active !== false, p = E.notePops(n, now());
        return '<div class="note-row' + (on ? '' : ' off') + '" style="--c:' + noteShown(n) + '"><button class="note-open" data-a="editNote" data-id="' + n.id + '">' + noteHead(n) + '<span class="note-body md' + noteCls(n) + '">' + mdHtml(n.text) + '</span>' +
          '<small>🔁 every ' + everyLabel(n.every) + ' · ⏳ ' + (+n.hold || 0) + ' s · 🕗 ' + (E.wholeDay(n.from || '00:00', n.to || '24:00') ? 'all day' : esc(n.from || '00:00') + '–' + esc(n.to || '24:00')) + (n.days && n.days.length && n.days.length < 7 ? ' · ' + n.days.map(function (d) { return DAYNAMES[d]; }).join(' ') : '') + (on && p.next ? ' · next ' + (E.dateKey(p.next) === E.dateKey(now()) ? hm(p.next) : niceDay(E.dateKey(p.next)) + ' ' + hm(p.next)) : '') + '</small></button>' +
          '<button class="switch' + (on ? ' on' : '') + '" data-a="toggleNote" data-id="' + n.id + '"><i></i></button></div>';
      }).join('') + '</div>' : '<p class="empty">No notes yet. Add things you must not forget.</p>');
  }

  // ---------- Settings ----------
  // The dev's own devices (shared flag cfg.dev): dev-only tools show, every small update installs.
  function isDev() { return E.devMode(S.state); }
  // Settings in groups (user, 2026-12-01): Setup, This device, Updates, and Developer on the dev's devices only.
  // No Emergency stop panel: the top bar's "Stop all" / "Resume" button does it.
  // "What's new" for the latest main version (user, 2026-12-01: Claude drafts each one, the user approves; small updates get none).
  var WHATS_NEW = { v: '0.8', items: [
    '<b>New events start on the calendar:</b> press ＋ Event, then click or drag a time block. “Skip” lets you type the time instead.',
    '<b>Templates</b> (next to ＋ Event): build a day, or a chain of events, once, then apply it to any days. Undo if it isn’t what you wanted.',
    '<b>Make a template</b> from scratch, from a day you already had, or by dragging in your habits and tasks. On a computer, also from selected events (right-click → Save in template…).',
    '<b>Changed plans?</b> Each day shows its template. Click it to swap the whole day for another one.',
    '<b>Substitutable by template</b> (event editor, Basics): choose which events a template may replace.',
    '<b>Month view:</b> click a day’s number to open its week, or its box to add an all-day event.',
    '<b>Event colors</b> are a grid: drag to reorder. Changing or deleting a color updates every event that uses it.'
  ] };
  function whatsNewPanel() {
    return '<section class="panel"><h3>✨ What’s new in ' + WHATS_NEW.v + '</h3><ul class="whats-new">' + WHATS_NEW.items.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul></section>';
  }
  var PERMS = [['usage', 'App blocker: usage access', 'Lets Scaffold see which app is open, so it can lock apps. Bank apps don’t mind this one.'],
      ['overlay', 'App blocker: display over other apps', 'Lets the lock screen, notes and pop-ups come to the front.'],
      ['notifications', 'Notifications', 'Reminders and the status bar.'],
      ['fullScreen', 'Full-screen pop-ups', 'Lets reminders and notes take over the screen.'],
      ['exactAlarm', 'Exact alarms', 'Reminders on time, to the minute.'],
      ['battery', 'No battery limits', 'Keeps Scaffold running in the background all the time.'],
      ['installs', 'Install updates', 'Lets Scaffold update itself when a new version comes out.']];
  // The phone's permissions (Settings → This device, and the last setup step).
  function permsPanel(L) {
    var P = PERMS;
    return '<section class="panel"><h3>📱 Permissions</h3>' + P.map(function (p) {
      var ok = L.perms[p[0]];
      return '<div class="perm"><span class="perm-ic">' + (ok ? '✅' : '⚠️') + '</span><span class="perm-txt"><b>' + p[1] + '</b><small>' + p[2] + '</small></span>' + (ok ? '' : '<button class="btn sm" data-a="perm" data-id="' + p[0] + '">Turn on</button>') + '</div>';
    }).join('') + (!isDev() ? '' : '<div class="perm"><span class="perm-ic">' + (L.perms.grayscale ? '✅' : '➖') + '</span><span class="perm-txt"><b>Grey screen while locked (optional)</b><small>' + (L.perms.grayscale ? 'On: the screen turns grey during locks.' : 'Needs a one-time computer command; see the setup guide.') + '</small></span></div>') +
      '<button class="btn ghost sm" data-a="perm" data-id="appInfo">Open app info</button></section>';
  }
  function setupSum(L) {
    var g = E.google(S.state), bits = [L.syncCode ? (/connected/.test(L.sync && L.sync.status || '') ? 'Devices connected' : 'Devices: ' + ((L.sync && L.sync.status) || '…')) : 'Devices not connected'];
    bits.push(g ? 'Google ' + (g.email || 'connected') : 'Google off'); bits.push(strict() ? 'Presence on' : 'Presence off');
    return bits.join(' · ');
  }
  // Settings: a list of sections; tapping one opens it as its own page (‹ Settings goes back). S.setSec = the open one.
  function settingsView() {
    var L = S.local, h = '', secs = [];
    function setGroup(id, icon, title, sum, body) { if (body) secs.push({ id: id, icon: icon, title: title, sum: sum, body: body }); return ''; }
    // ---- Setup: this device's name, sync between devices, Google Calendar
    var setup = '<section class="panel"><h3>🔗 Sync between devices</h3>';
    if (L.syncCode) {
      setup += '<p class="muted">Status: <span class="dot ' + (/connected/.test(L.sync && L.sync.status) ? 'ok' : '') + '"></span>' + esc(L.sync && L.sync.status || '…') + '</p>' +
        '<div class="row-btns"><button class="btn primary" data-a="addDevice">＋ Add a device</button><button class="btn ghost sm" data-a="leaveSync">Disconnect</button></div>' +
        '<p class="muted"><a href="#" data-a="fullCode">' + (S.showFull ? 'Hide full code' : 'Show full code') + '</a></p>' +
        (S.showFull ? '<div class="code" data-a="copyCode">' + esc(L.syncCode) + '</div>' : '');
    } else {
      setup += '<p><b>Already use Scaffold on another device?</b> There, open Settings → Setup → <b>＋ Add a device</b>. Then scan its QR code with this phone’s camera, or type its code here:</p>' +
        '<div class="join"><input id="join-code" placeholder="K7M-Q2P" autocapitalize="characters" autocomplete="off" spellcheck="false"><button class="btn primary" data-a="joinCode">Join</button></div>' +
        '<p><b>First device?</b></p><button class="btn" data-a="newCode">Start syncing</button>';
    }
    setup += '<label class="field">This device<input id="dev-name" value="' + esc(L.deviceName) + '"></label><button class="btn ghost sm" data-a="saveName">Save name</button></section>';
    setup += googlePanel();
    var stOn = strict(), running = !!((S.r.lock && !S.r.paused) || E.activeMode(S.state, now(), S.r));
    if (PLATFORM !== 'web') setup += '<section class="panel"><h3>🔒 Presence features</h3><p>Let Scaffold lock your devices until a task is done, and block apps and websites during events. When off, Scaffold only reminds you.</p>' +
      '<label class="check"><button type="button" class="switch' + (stOn ? ' on' : '') + '" data-a="toggleStrict"' + (stOn && running ? ' disabled' : '') + '><i></i></button> ' + (stOn ? 'On' : 'Off') + '</label>' +
      (stOn && running ? '<p class="muted">Can’t be turned off while a lock or mode is running. ⛔ Stop all still works.</p>' : '') + '</section>';
    setGroup('setup', '🔗', 'Setup', setupSum(L), setup);
    // ---- Events: a Nag when each one starts (user, 2026-12-25), the same on every device
    var sn = E.startNagOn(S.state);
    setGroup('events', '📣', 'Events', 'Start with a nag: ' + (sn ? 'on' : 'off'), '<section class="panel"><h3>📣 All events start with a nag</h3><p>A pop-up shows on every device when an event starts. All-day events don’t get one.</p>' +
      '<label class="check"><button type="button" class="switch' + (sn ? ' on' : '') + '" data-a="startNag" aria-label="All events start with a nag"><i></i></button> ' + (sn ? 'On' : 'Off') + '</label>' +
      '<p class="muted">To turn it off for one event, open the event and delete the reminder. Reminders you added yourself always stay.</p></section>');
    // ---- This device: start with the computer, permissions
    var dev = '';
    if (L.perms) dev += permsPanel(L);
    if (PLATFORM === 'desktop') {
      var V = L.vault || {}, C = L.cal || {};
      dev += '<section class="panel"><h3>💻 This computer</h3><label class="check"><input type="checkbox" data-change="autostart"' + (L.autostart ? ' checked' : '') + '> Start Scaffold when the computer starts</label>' +
        '<p class="muted">What gets blocked is set in 🛡️ Modes. Emergency stop shortcut: <b>Ctrl+Alt+Shift+K</b> (⌘ on Mac).</p></section>';
    }
    if (PLATFORM === 'web') dev += webNotifPanel(L);
    if (PLATFORM === 'android') dev += '<section class="panel"><h3>📳 Vibration</h3><label class="check"><input type="checkbox" data-change="celebrate"' + (L.celebrate !== false ? ' checked' : '') + '> Vibrate when I mark something done</label></section>';
    setGroup('device', PLATFORM === 'desktop' ? '💻' : '📱', 'This device', PLATFORM === 'desktop' ? (L.autostart ? 'Starts with the computer' : 'Permissions and startup') : PLATFORM === 'web' ? 'Notifications' : 'Permissions', dev);
    // ---- Shortcuts: opens the same list as H or ? (user, 2026-12-23). Not on phones and tablets
    if (PLATFORM === 'desktop' || (PLATFORM === 'web' && !matchMedia('(pointer: coarse)').matches)) secs.push({ id: 'keys', act: 'openKeys', icon: '⌨️', title: 'Shortcuts', sum: 'Press H or ? anywhere' });
    // ---- Updates: the update button + what the latest main version brought
    var U = L.update || {};
    var up = '<section class="panel"><h3>⬆️ Updates</h3><p>Version <b>' + esc(L.version || '?') + '</b>. ' + (PLATFORM === 'web' ? 'The web version is always the newest one each time you open it.' : PLATFORM === 'android' ? 'New versions download by themselves; Android may ask you to tap Install.' : 'New versions install by themselves, never during a lock.') + '</p>' +
      (U.status ? '<p class="muted">Last check: ' + esc(U.status) + (U.checked ? ' (' + new Date(U.checked).toLocaleString() + ')' : '') + '</p>' : '') +
      (PLATFORM === 'web' ? '<div class="row-btns"><button class="btn" data-a="webReload">Reload now</button></div>' : '<div class="row-btns" id="updBox">' + updBtn() + '</div>') + '</section>';
    up += whatsNewPanel();
    setGroup('updates', '⬆️', 'Updates', 'Version ' + (L.version || '?') + (U.status ? ' · ' + U.status : ''), up);
    // ---- Developer (the dev's devices only): Firebase address, Obsidian, Apps Script
    if (isDev()) {
      var dv = '';
      if (L.syncCode) dv += '<section class="panel"><h3>⚡ Instant sync</h3>' + (function () {   // dev only: everyone else uses the built-in sync
          var fb = S.state.cfg && S.state.cfg.fb, url = fb && !fb.del ? fb.url || '' : '';
          return '<label class="field" style="margin-top:12px">⚡ Instant sync (Firebase database URL) <small>' + (url ? 'set once, shared with every device' : 'not set: devices use the slower backup routes') + '</small>' +
            '<div class="join"><input id="fb-url" value="' + esc(url) + '" placeholder="https://name-default-rtdb.firebaseio.com" autocapitalize="off" autocomplete="off"><button class="btn" data-a="saveFb">Save</button></div></label>';
        }()) + '</section>';
      if (PLATFORM === 'desktop') {
        dv += '<section class="panel"><h3>🗂️ Obsidian vault</h3><p>Scaffold lists your <b>active</b> vault projects in Tasks, and ticks their Development items when you finish the matching task.</p>' +
        '<label class="field">Vault folder<input id="vault-path" value="' + esc(L.vaultPath || V.path || '') + '" placeholder="/path/to/Second Brain"></label><button class="btn ghost sm" data-a="saveVault">Save and scan</button>' +
        '<p class="muted">Status: ' + esc(V.status || 'not scanned yet') + '</p></section>';
        if (!E.google(S.state)) dv += '<section class="panel"><h3>📜 Apps Script bridge (dev)</h3>' + (L.calUrl
        ? (L.scriptOld || (L.scriptV && L.scriptV < 3) || calOpErr() || /Calendar API/.test(C.status || '') ? '<div class="callout"><p>⚠️ <b>Your Google script needs an update</b> (editing calendars: rename, colors, new, delete, subscribe). About 2 minutes:</p><ol class="steps">' +
            '<li><button class="btn sm" data-a="copyScript">Copy new script</button></li>' +
            '<li>Open <b>script.google.com</b> → your Scaffold project. Select all the code, delete it, paste.</li>' +
            '<li>On the left, next to <b>Services</b>, click <b>+</b> → <b>Google Calendar API</b> → <b>Add</b>.</li>' +
            '<li><b>Deploy → Manage deployments</b> → ✏️ (edit) → Version: <b>New version</b> → <b>Deploy</b>. Allow access if Google asks. The URL stays the same.</li></ol></div>' : '') +
          '<p class="muted">Status: <span class="dot ' + (/ok|synced/.test(C.status || '') ? 'ok' : '') + '"></span>' + esc(C.status || 'connecting…') + '</p><label class="field">Bridge URL<input id="cal-url" value="' + esc(L.calUrl) + '"></label><button class="btn ghost sm" data-a="saveCal">Save</button>'
        : '<p>Events you add or change on either side show up on the other. One-time setup, about 5 minutes:</p><ol class="steps">' +
          '<li>Open <b>script.google.com</b> → <b>New project</b>.</li>' +
          '<li>Delete what is there and paste the bridge script: <button class="btn sm" data-a="copyScript">Copy script</button></li>' +
          '<li>On the left, next to <b>Services</b>, click <b>+</b> → <b>Google Calendar API</b> → <b>Add</b>.</li>' +
          '<li><b>Deploy → New deployment</b> → type <b>Web app</b>. Execute as <b>Me</b>, access <b>Anyone</b>. Deploy, then allow access to your calendar.</li>' +
          '<li>Copy the <b>Web app URL</b> and paste it here:</li></ol>' +
          '<div class="join"><input id="cal-url" placeholder="https://script.google.com/macros/s/…/exec"><button class="btn" data-a="saveCal">Connect</button></div>' +
          '<p class="muted">Do this on one computer only. The script only works with the secret key built into it.</p>') + '</section>';
      }
      setGroup('dev', '🛠️', 'Developer', 'Instant sync, Obsidian, Apps Script', dv);
    }
    var open = secs.filter(function (x) { return x.id === S.setSec; })[0];
    if (open) h = '<div class="sec-head"><button class="btn ghost sm" data-a="setSec" data-id="">‹ Settings</button><h2>' + open.icon + ' ' + open.title + '</h2></div><div class="panels">' + open.body + '</div>';
    else h = '<div class="sec-head"><h2>Settings</h2></div><div class="set-list">' + secs.map(function (x) { return '<button type="button" class="set-row" data-a="' + (x.act || 'setSec') + '" data-id="' + x.id + '"><span class="set-ic">' + x.icon + '</span><span class="set-tx"><b>' + x.title + '</b><small>' + esc(x.sum || '') + '</small></span><span class="set-go">›</span></button>'; }).join('') + '</div>';
    h += '<p class="muted center">Scaffold ' + esc(L.version || '') + ' · ' + esc(PLATFORM) + ' · ' + esc(L.deviceId) + '</p>';
    return h;
  }


  // Web version: what notifications need on this device (iPhone: the app must be on the Home Screen first).
  function webNotifPanel(L) {
    var W = L.web || {}, h = '<section class="panel"><h3>🔔 Notifications</h3>';
    if (!W.supported) return h + '<p>' + (W.ios && !W.standalone ? 'On iPhone, first add Scaffold to your Home Screen: tap <b>Share</b> (the square with an arrow), then <b>Add to Home Screen</b>. Open it from there.' : 'This browser can’t show notifications.') + '</p></section>';
    if (W.permission === 'granted') h += '<p>✅ Notifications are on. They show while Scaffold is open or in the background.</p>';
    else if (W.permission === 'denied') h += '<p>⚠️ Notifications are blocked for Scaffold. Turn them on in your ' + (W.ios ? 'iPhone’s Settings → Notifications → Scaffold' : 'browser’s site settings') + '.</p>';
    else h += '<p>Let Scaffold remind you.' + (W.ios && !W.standalone ? ' On iPhone this works once Scaffold is on your Home Screen (Share → Add to Home Screen).' : '') + '</p><button class="btn primary" data-a="webNotif">Turn on notifications</button>';
    if (W.permission === 'granted' && W.push) h += W.pushOn ? '<p>✅ Reminders also arrive while Scaffold is closed (a computer that is on sends them).</p><button class="btn ghost sm" data-a="webPushOff">Turn off</button>'
      : '<p>Get reminders even when Scaffold is closed? A computer that is on has to be connected to your devices to send them.</p><button class="btn primary" data-a="webPushOn">Turn on reminders while closed</button>';
    if (W.pushErr) h += '<p class="muted">⚠️ ' + esc(W.pushErr) + '</p>';
    return h + '<p class="muted">Pop-ups appear inside Scaffold while it is open. A browser can’t lock your device or block apps, so those features aren’t here.</p>' +
      '<button class="btn ghost sm" data-a="test" data-id="remind">Send a test reminder</button></section>';
  }
  // The web version signs in to Google on its own (Google gives a browser one hour of access at a time) and only reads:
  // edits made here reach Google through a computer or an Android phone that is signed in.
  function webGooglePanel() {
    var L = S.local, G = L.gsign || {}, C = L.cal || {}, on = !!L.gtok, live = !!(L.gtok && L.gtok.ok), shared = E.google(S.state);
    var h = '<section class="panel"><h3>📅 Google Calendar</h3>';
    if (!L.webClient) return h + '<p class="muted">Google Calendar on the web version isn’t available yet.</p></section>';
    if (on) {
      h += '<p>' + (live ? '✅ Your Google events show on this device.' : '⏳ Google access ended (it lasts one hour). Tap Reconnect.') + '</p>';
      if (C.status) h += '<p class="muted">Status: <span class="dot ' + (/read/.test(C.status) ? 'ok' : '') + '"></span>' + esc(C.status) + '</p>';
      h += '<div class="row-btns"><button class="btn' + (live ? ' ghost sm' : ' primary') + '" data-a="gSignIn">Reconnect</button><button class="btn ghost sm" data-a="gSignOut">Disconnect</button></div>';
    } else {
      h += '<p>Your Google Calendar events show up here. Events you make in Scaffold reach Google through your computer or Android phone' + (shared ? ' (they’re signed in)' : ' once one of them is signed in') + '.</p>';
      if (G.busy) return h + '<p>⏳ <b>Finish signing in on Google’s page.</b></p><button class="btn ghost sm" data-a="gCancel">Cancel</button></section>';
      if (G.err) h += '<p class="muted">⚠️ ' + esc(G.err) + '</p>';
      h += '<button class="btn" data-a="gSignIn">Sign in with Google</button><p class="muted">Google may say it hasn’t verified Scaffold yet. Tap <b>Advanced → Go to Scaffold</b> to continue.</p>';
    }
    return h + '</section>';
  }

  /* "Sign in with Google": one sign-in covers every device (shared through the encrypted sync). */
  function googlePanel() {
    if (PLATFORM === 'web') return webGooglePanel();
    var L = S.local, g = E.google(S.state), G = L.gsign || {}, C = L.cal || {};
    var h = '<section class="panel"><h3>📅 Google Calendar</h3>';
    if (g) {
      h += '<p>✅ Connected' + (g.email ? ' as <b>' + esc(g.email) + '</b>' : '') + '. Covers all your devices.</p>';
      if (G.dead) h += '<div class="callout"><p>⚠️ <b>Google ended the sign-in.</b> Sign in again to keep your calendar in sync.</p><button class="btn" data-a="gSignIn">Sign in again</button></div>';
      if (C.status) h += '<p class="muted">Status: <span class="dot ' + (/synced|read/.test(C.status) ? 'ok' : '') + '"></span>' + esc(C.status) + '</p>';
      return h + '<button class="btn ghost sm" data-a="gSignOut">Disconnect</button></section>';
    }
    h += '<p>Your Google Calendar events show up in Scaffold, and events you make in Scaffold go to Google. Sign in once, on any device.</p>';
    if (G.busy) return h + '<p>⏳ <b>Finish signing in on Google\u2019s page</b> in your browser.</p><button class="btn ghost sm" data-a="gCancel">Cancel</button></section>';
    if (G.err) h += '<p class="muted">⚠️ ' + esc(G.err) + '</p>';
    return h + '<button class="btn" data-a="gSignIn">Sign in with Google</button>' +
      '<p class="muted">Google may say it hasn\u2019t verified Scaffold yet. Tap <b>Advanced → Go to Scaffold</b> to continue.</p></section>';
  }

  // ---------- editors ----------
  function sel(v, cur) { return String(v) === String(cur) ? ' selected' : ''; }
  function emojiField(t) { return '<div class="field">Picture<div class="emoji-grid" data-emoji-grid>' + emojiButtons(t) + '</div></div>'; }
  function colorField(t) { return '<div class="field">Color<div class="color-row" data-color-row>' + colorButtons(t) + '</div></div>'; }
  // Reminders (off / nudge / nag) with their window, plus the lock toggle (only with a deadline).
  function pushField(t, kind) {
    var cur = E.pushOf(t, kind), rw = { from: t.rfrom || t.start || '09:00', to: t.rto || t.due || '21:00' };
    var every = +(t.remind || 30), pre = [1, 5, 15, 30, 45, 60, 90, 120], custom = pre.indexOf(every) < 0;
    return '<div class="field">🔁 Recurrent <small>(repeats until it is done)</small><div class="levels three">' + ['off', 'nudge', 'nag'].map(function (k) {
        return '<label class="lvl' + (cur === k ? ' on' : '') + '"><input type="radio" name="push" value="' + k + '"' + (cur === k ? ' checked' : '') + '><span class="lvl-ic">' + PUSH[k].icon + '</span><span><b>' + PUSH[k].name + '</b><small>' + PUSH[k].desc + '</small></span></label>';
      }).join('') + '</div></div>' +
      '<div class="f-rem"><div class="two"><label class="field">Remind me every<select name="remind">' + pre.map(function (m) { return '<option value="' + m + '"' + (!custom && every === m ? ' selected' : '') + '>' + m + (m === 1 ? ' minute' : ' minutes') + '</option>'; }).join('') +
      '<option value="custom"' + (custom ? ' selected' : '') + '>Custom…</option></select></label>' +
      '<div class="field f-remind">Every<div class="pair">' + unitPick('remindN', 'remindU', every) + '</div></div></div>' +
      '<div class="field">Reminder window' + (kind === 'todo' ? ' <small>(every day until it is done)</small>' : '') + winPair(t, 'rfrom', 'rto', rw.from, rw.to, 'to', ['09:00', '21:00']) + '</div></div>' +
      '<div class="field f-adv">⏳ In Advance <small>(before the deadline, or before its linked events; each reminds once)</small><div class="erems">' + normRem(t.rem).map(function (r) { return remRow(r, true); }).join('') + '</div>' +
      '<button type="button" class="btn sm" data-erem-add>＋ Add Reminder</button><p class="muted f-advnote">This task has no deadline: only the ones before an event’s start work. Set a deadline in the When tab.</p></div>';
  }
  // A reminder window: two times and "All day" (user, 2026-12-24). All day is kept as 00:00 to 00:00, and the two times in win0, so they
  // come back when it is turned off. def: the times when there are none to go back to.
  function winPair(t, a, b, from, to, mid, def) {
    var on = E.wholeDay(from, to), w = on && t.win0 && t.win0.length === 2 ? t.win0 : on ? def : [from, to], dis = on ? ' disabled' : '';
    return '<div class="pair win' + (on ? ' all' : '') + '"><input type="time" name="' + a + '" value="' + esc(w[0]) + '"' + dis + '><span>' + mid + '</span><input type="time" name="' + b + '" value="' + esc(w[1]) + '"' + dis + '>' +
      '<label class="win-all"><input type="checkbox" role="switch" name="wall"' + (on ? ' checked' : '') + '>All day<i class="tk-sw"></i></label></div>';
  }
  function winRead(f, t, a, b, def) {
    var x = f[a].value || def[0], y = f[b].value || def[1];
    if (f.wall.checked) { t.win0 = [x, y]; t[a] = t[b] = '00:00'; } else { delete t.win0; t[a] = x; t[b] = y; }
  }
  document.addEventListener('change', function (e) {
    if (e.target.name !== 'wall') return; var p = e.target.closest('.win'), on = e.target.checked;
    p.classList.toggle('all', on); p.querySelectorAll('[name]:not([name=wall]), .dtp').forEach(function (x) { x.disabled = on; });
  });
  // 🔒 Lock at deadline (only while Presence features are on)
  function lockField(t) {
    return '<div class="field dl-row"' + (strict() ? '' : ' style="display:none"') + '><label class="check f-lock"><input type="checkbox" name="lock"' + (E.lockOf(t) ? ' checked' : '') + '> 🔒 Lock at deadline <small class="f-locknote">(needs a deadline with a time)</small></label>' +
      '<label class="f-lockmode">with <select name="lockMode">' + allModes().map(function (m) { return '<option value="' + esc(m.id) + '"' + sel(m.id, t.lockMode || 'full') + '>' + esc((m.emoji || '🛡️') + ' ' + m.name) + '</option>'; }).join('') + '</select></label></div>';
  }
  // Number + minutes / hours / days (stored in minutes). Unnamed fields when nm is '' (read through the DOM).
  function unitSplit(m) { m = Math.max(1, +m || 1); return m % 1440 === 0 ? { n: m / 1440, u: 1440 } : m % 60 === 0 ? { n: m / 60, u: 60 } : { n: m, u: 1 }; }
  function unitPick(nm, um, m, cls) {
    var x = unitSplit(m), c = cls || '';
    return '<input type="number"' + (nm ? ' name="' + nm + '"' : '') + ' class="u-n' + c + '" min="1" max="999" value="' + x.n + '">' +
      '<select' + (um ? ' name="' + um + '"' : '') + ' class="u-u' + c + '">' + [[1, 'minutes'], [60, 'hours'], [1440, 'days']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === x.u ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
  }
  function listApps() { if (PLATFORM !== 'android') return []; try { return JSON.parse(B.listApps()); } catch (e) { return []; } }
  // Hold (0.5 s) a day / square of the habit tracking: A.histHold. The click that follows a hold is dropped.
  function wireHold(root) {
    var tm = null, fired = false, x0 = 0, y0 = 0;
    root.addEventListener('pointerdown', function (e) {
      var c = e.target.closest('[data-hold]'); if (!c) return;
      fired = false; x0 = e.clientX; y0 = e.clientY; clearTimeout(tm);
      tm = setTimeout(function () { fired = Date.now(); A.histHold(c.getAttribute('data-id'), c.getAttribute('data-hold')); }, 500);
    });
    root.addEventListener('pointermove', function (e) { if (tm && Math.abs(e.clientX - x0) + Math.abs(e.clientY - y0) > 10) { clearTimeout(tm); tm = null; } });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { root.addEventListener(n, function () { clearTimeout(tm); tm = null; }); });
    root.addEventListener('click', function (e) { if (fired && Date.now() - fired < 1500 && e.target.closest('[data-hold], .hx-grid')) { e.stopPropagation(); e.preventDefault(); } fired = false; }, true);   // the square is repainted by the hold, so its click may land on the grid
    root.addEventListener('contextmenu', function (e) { if (e.target.closest('[data-hold]')) e.preventDefault(); });
  }
  // Tabs for the habit and task editors: every field stays in the one form (so saving reads them all); a tab only shows its own part.
  function etabs(list) { return '<div class="seg etabs">' + list.map(function (x, i) { return '<button type="button" class="seg-b' + (i ? '' : ' on') + '" data-etab="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>'; }
  function epane(id, html, on) { return '<div class="etab" data-etab-pane="' + id + '"' + (on ? '' : ' style="display:none"') + '>' + html + '</div>'; }
  // opts.start: the tab it opens on; opts.stay: going back (Backspace) stops there.
  // opts.next (event editor): a "Next ›" button, and Enter moves to the next tab instead of saving, until the last tab.
  function wireTabs(f, onTab, opts) {
    f.classList.add('tabbed');   // every tab keeps the same modal size (CSS)
    var tabs = function () { return [].slice.call(f.querySelectorAll('[data-etab]:not([data-etab=track]):not([hidden])')); }, nb = null;   // Tracking isn't a step of editing
    var cur = function () { var t = tabs(), h = f.querySelector('[data-etab].on'), i = h && h.hidden ? -1 : 0;   // -1: a page without a tab (an event's When); the first tab comes next
      t.forEach(function (b, k) { if (b.classList.contains('on')) i = k; }); return i; };
    function sync() { if (nb) nb.style.display = cur() >= tabs().length - 1 ? 'none' : ''; }
    function show(id) {
      f.querySelectorAll('[data-etab]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-etab') === id); });
      f.querySelectorAll('[data-etab-pane]').forEach(function (p) { p.style.display = p.getAttribute('data-etab-pane') === id ? '' : 'none'; });
      var a = f.querySelector('.modal-actions'); if (a) a.style.display = id === 'track' ? 'none' : '';
      sync(); if (onTab) onTab(id);
    }
    function next() {
      var t = tabs(), i = cur(); if (i >= t.length - 1) return false;
      show(t[i + 1].getAttribute('data-etab'));
      if (PLATFORM !== 'android' && !matchMedia('(pointer: coarse)').matches) { var el = f.querySelector('[data-etab-pane="' + t[i + 1].getAttribute('data-etab') + '"] input:not([type=hidden]), [data-etab-pane="' + t[i + 1].getAttribute('data-etab') + '"] .dd'); if (el && el.classList.contains('dd')) { if (document.activeElement) document.activeElement.blur(); } else if (el) el.focus(); }   // on a list, Enter would open it instead of going on
      return true;
    }
    function prev() {
      var t = tabs(), i = cur(); if (i <= 0 || (opts.stay && t[i].getAttribute('data-etab') === opts.start)) return false;
      show(t[i - 1].getAttribute('data-etab')); return true;
    }
    if (opts && opts.next) {
      var act = f.querySelector('.modal-actions'), save = act && act.querySelector('button.primary');
      if (save) { nb = document.createElement('button'); nb.type = 'button'; nb.className = 'btn'; nb.setAttribute('data-etab-next', ''); nb.textContent = 'Next ›'; act.insertBefore(nb, save); sync(); }
      // Enter: next tab (not in a text area or a button). Backspace: back one tab when nothing is being typed in
      // (nothing picked, or an empty text box). Both also work with nothing focused. Not while a picker or box is open.
      var onKey = function (e) {
        if (!f.isConnected) return document.removeEventListener('keydown', onKey, true);
        if ((e.key !== 'Enter' && e.key !== 'Backspace') || e.shiftKey || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
        if (document.querySelector('.modal-bg.top-layer')) return;
        if (e.target && e.target.closest && e.target.closest('.cx-ed')) return;   // the small tasks use these keys themselves
        var t = e.target, inForm = t && f.contains(t), idle = !t || t === document.body || t === document.documentElement;
        if (!inForm && !idle) return;
        if (e.key === 'Enter') {
          if (inForm && (t.tagName !== 'INPUT' || t.type === 'submit' || t.type === 'button')) return;
          if (next()) e.preventDefault();
          else if (save) { e.preventDefault(); if (!e.repeat) save.click(); }   // the last tab: the same as pressing Save
          return;
        }
        if (inForm && (t.isContentEditable || t.tagName === 'SELECT' || (/^(INPUT|TEXTAREA)$/.test(t.tagName) && !/^(checkbox|radio|button|submit|range)$/.test(t.type) && t.value !== ''))) return;   // typing: Backspace edits the text
        if (prev()) e.preventDefault();
      };
      document.addEventListener('keydown', onKey, true);
    }
    f.addEventListener('click', function (e) { var b = e.target.closest('[data-etab]'); if (b) show(b.getAttribute('data-etab')); if (e.target.closest('[data-etab-next]')) next(); });
    f.addEventListener('invalid', function (e) { var p = e.target.closest && e.target.closest('[data-etab-pane]'); if (p) show(p.getAttribute('data-etab-pane')); }, true);   // a required field on another tab opens its tab
    if (opts && opts.start) show(opts.start);
  }
  // "Deadline at": a fixed time, or the end of the event linked to the habit / task (the deadline then follows the event when it moves).
  function dlModeField(t) {
    return '<label class="field f-dlmode">Deadline at<select name="dueMode"><option value="time"' + sel('time', t.dueMode === 'event' ? 'event' : 'time') + '>A fixed time</option><option value="event"' + sel('event', t.dueMode === 'event' ? 'event' : 'time') + '>At the end of the event</option></select></label>';
  }
  function dlNote() { return '<p class="muted f-dlevent">Uses the events linked to this item (link one from the event). If more than one is linked on a day, the last one counts.</p>'; }
  function modalShell(title, body, canDelete) {
    return '<div class="modal-bg"><form class="modal" id="editor"><div class="sec-head"><h2>' + title + '</h2><button type="button" class="x" data-close>✕</button></div>' + body +
      '<div class="modal-actions">' + (canDelete ? '<button type="button" class="btn danger sm" data-del>Delete</button>' : '') + '<span class="sp"></span><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary">Save</button></div></form></div>';
  }
  // Shared wiring: picture, color, weekday chips, level highlight, close, delete.
  function wire(t, onSave, onDelete, onChange) {
    S.modalOpen = true;
    var f = document.getElementById('editor');
    f.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-close')) closeModal();
      else if (b.dataset.emoji) { t.emoji = b.dataset.emoji; f.querySelectorAll('.ep').forEach(function (x) { x.classList.toggle('on', x === b); }); }
      else if (b.hasAttribute('data-emoji-more')) pickEmoji(t.emoji, function (em) { t.emoji = em; f.querySelector('[data-emoji-grid]').innerHTML = emojiButtons(t); });
      else if (b.dataset.color) { t.color = b.dataset.color; f.querySelectorAll('.cp').forEach(function (x) { x.classList.toggle('on', x === b); }); }
      else if (b.hasAttribute('data-color-more')) pickColor(t.color, function (c) { t.color = c; saveColor(c); f.querySelector('[data-color-row]').innerHTML = colorButtons(t); f.dispatchEvent(new Event('input')); });
      else if (b.classList.contains('cl-card')) cardClick(f, b);
      else if (b.hasAttribute('data-cl-exp')) { var row = b.closest('.cl').querySelector('.cl-row'); row.classList.toggle('wrap'); b.textContent = row.classList.contains('wrap') ? 'Show less' : 'Show all'; }
      else if (b.dataset.day) { t.days = t.days || []; var d = +b.dataset.day, i = t.days.indexOf(d); if (i >= 0) t.days.splice(i, 1); else t.days.push(d); t.days.sort(); b.classList.toggle('on'); }
      else if (b.hasAttribute('data-del') && onDelete) onDelete();
    });
    f.addEventListener('change', function (e) {
      if (f.remind && f.querySelector('.f-remind')) f.querySelector('.f-remind').style.display = f.remind.value === 'custom' ? '' : 'none';
      pushVis(f);
      if (onChange) onChange(f, e);
      paintLvls(f);
    });
    if (f.querySelector('.f-adv')) wireRem(f, true);
    f.addEventListener('input', function (e) { if (e.target.name === 'due') pushVis(f); });
    // Save never fails without a word (2026-12-24): what is missing is said and its tab opens; an error is shown and everything stays in the window.
    f.noValidate = true;
    f.addEventListener('submit', function (e) {
      e.preventDefault(); saveErr(f, '');
      var bad = badField(f); if (bad) { goField(f, bad); return toast(bad.validity.valueMissing && /^(title|name)$/.test(bad.name) ? 'Give it a ' + bad.name + ' first' : bad.validationMessage || 'Check this field'); }
      try { onSave(new FormData(f), f); } catch (x) { console.error(x); saveErr(f, 'It couldn’t be saved, because of an error in Scaffold. Nothing you wrote is lost: it is all still here. (' + ((x && x.message) || x) + ')'); }
    });
    if (f.remind && f.querySelector('.f-remind')) f.querySelector('.f-remind').style.display = f.remind.value === 'custom' ? '' : 'none';
    pushVis(f);
    if (onChange) onChange(f, {});
    return f;
  }
  // The big choice buttons (type, Complex, reminders, a mode's list) always show what is really picked, each on its own (2026-12-24: picking
  // a reminder made Single and Complex look off).
  function paintLvls(f) { f.querySelectorAll('.lvl').forEach(function (x) { var i = x.querySelector('input'); if (i) x.classList.toggle('on', i.checked); }); }
  function saveErr(f, msg) {
    var b = f.querySelector('.save-err'); if (!msg) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('p'); b.className = 'save-err'; b.setAttribute('role', 'alert'); f.insertBefore(b, f.querySelector('.modal-actions')); }
    b.textContent = '⚠️ ' + msg;
  }
  // The first field that isn't right. One that is switched off by another choice (not just on another tab) doesn't count: it isn't used.
  function badField(f) {
    return [].filter.call(f.elements, function (x) {
      if (!x.willValidate || x.validity.valid) return false;
      for (var n = x; n && n !== f; n = n.parentElement) if (!n.hasAttribute('data-etab-pane') && getComputedStyle(n).display === 'none') return false;
      return true;
    })[0];
  }
  function openPane(f, id) { var b = f.querySelector('[data-etab="' + id + '"]'); if (b && (!b.hidden || id === 'when') && !b.classList.contains('on')) b.click(); }
  function goField(f, x) { var p = x.closest('[data-etab-pane]'); if (p) openPane(f, p.getAttribute('data-etab-pane')); x.focus(); }
  // Reminder fields only for Nudge / Nag; the lock only with a deadline (f.dl: task deadline, f.dueOn: habit deadline).
  function pushVis(f) {
    var pv = f.querySelector('input[name="push"]:checked'), rem = f.querySelector('.f-rem'); if (!rem) return;
    rem.style.display = pv && pv.value !== 'off' ? '' : 'none';
    var dl = f.dl || f.dueOn, adv = f.querySelector('.f-adv'), dead = !dl || dl.checked;
    if (adv) { adv.querySelector('.f-advnote').style.display = dead ? 'none' : ''; }
    var has = !dl || (dl.checked && (!!(f.due && f.due.value) || (f.dueMode && f.dueMode.value === 'event' && (!f.repeat || f.repeat.value === 'weekdays'))));   // "by the end of the day" can't lock
    if (f.lock) { f.lock.disabled = !has; f.querySelector('.f-lock').classList.toggle('off', !has); f.querySelector('.f-locknote').style.display = has ? 'none' : ''; f.querySelector('.f-lockmode').style.display = has && f.lock.checked ? '' : 'none'; }
  }
  function readDone(t, fd, apps) {
    var rm = readRem(document.getElementById('editor')); if (rm.length) t.rem = rm; else delete t.rem; if (fd.get('tmode')) t.mode = fd.get('tmode'); else delete t.mode;
    t.push = fd.get('push') || 'off'; t.lock = !!fd.get('lock'); winRead(document.getElementById('editor'), t, 'rfrom', 'rto', ['09:00', '21:00']);
    delete t.tiny; delete t.level; delete t.start; delete t.dueEnd; delete t.desktop; delete t.allowApps; t.lockMode = fd.get('lockMode') || 'full';
    t.remind = fd.get('remind') === 'custom' ? Math.min(30 * 1440, Math.max(1, Math.round(+fd.get('remindN') || 30) * (+fd.get('remindU') || 1))) : +fd.get('remind');
  }

  function habitWhen(t) {
    var rep = t.repeat || 'weekdays', by = E.hasDue(t, 'habit') ? ' · by ' + (t.dueMode === 'event' ? 'the end of the event' : t.due && t.due !== '23:59' ? t.due : 'end of day') : '';
    if (rep === 'week') return 'Every week' + (E.hasDue(t, 'habit') ? ' · by ' + WEEKDAYS[t.dueDay == null ? 5 : +t.dueDay] + ' ' + (t.due && t.due !== '23:59' ? t.due : '') : '');
    if (rep === 'month') return 'Every month' + (E.hasDue(t, 'habit') ? ' · by day ' + (t.dueDay || 'last') + ' ' + (t.due && t.due !== '23:59' ? t.due : '') : '');
    if (rep === 'every') return 'Every ' + (t.every || 2) + ' days' + by;
    return ((t.days && t.days.length && t.days.length < 7) ? t.days.map(function (d) { return DAYNAMES[d]; }).join(' ') : 'Every day') + by;
  }
  // Details shown with the task when it's time to do it: notifications, the reminder pop-up and the lock screen.
  // Same editor as notes: formatting buttons, and the box grows as you write.
  function wireDesc() { return wireRte($modal.querySelector('.rte'), $modal.querySelector('.rte-bar')); }
  function readDesc(t, rte) { var d = rte.value(); if (E.plainNote(d).trim()) t.desc = d.replace(/\s+$/, ''); else delete t.desc; }
  function descBox(t) { return t.desc ? '<div class="task-desc md" data-sk="d:' + esc(t.id || '') + '">' + mdHtml(t.desc, t.id, 'tickDesc') + '</div>' : ''; }

  // A task is a Single (done once: state.todos) or a Habit (repeats: state.tasks). Both editors start with the same Type tab.
  // o: { start: tab it opens on, was: { kind, id } when an existing task's type is being changed (it happens on Save),
  //      isNew, back: { kind, t } what the other type's fields were, so switching back and forth loses nothing }
  var TYPE_DEF = { habit: function () { return { emoji: '📖', color: COLORS[0], push: 'nag', remind: 30 }; }, todo: function () { return { emoji: '✅', color: COLORS[1], push: 'nudge', remind: 120 }; } };
  // The task page (user, 2026-12-23): on the left the task's own card (icon, title, star), Single / Habit / Complex and the notepad; the tabs
  // on the right. Phones: the card and the three buttons stay on top, and the notepad is the first tab. The event page's layout (.ev-ed).
  function taskSide(kind, t, star) {
    var cx = !!E.stepsOf(t);
    return '<div class="ev-side"><div class="row tk-card"><button type="button" class="emoji sm tk-ic" data-tk-icon></button>' +
      '<input name="title" class="tk-title" required maxlength="' + (kind === 'habit' ? 60 : 80) + '" value="' + esc(t.title) + '" placeholder="Title" aria-label="Title" autocomplete="off">' +
      (star ? '<button type="button" class="fav-b tk-star' + (t.fav ? ' on' : '') + '" data-fav data-tip="Favorite" aria-label="Favorite" aria-pressed="' + !!t.fav + '">' + (t.fav ? '★' : '☆') + '</button>' : '') + '</div>' +
      '<div class="tk-type ty-pick" role="group" aria-label="Type of task">' + [['todo', '✅', 'Single', 'One-time task'], ['habit', '🔁', 'Habit', 'Recurrent task']].map(function (x) {
        return '<label class="lvl' + (x[0] === kind ? ' on' : '') + '"><input type="radio" name="ttype" value="' + x[0] + '"' + (x[0] === kind ? ' checked' : '') + '><span class="lvl-ic">' + x[1] + '</span><span><b>' + x[2] + '</b><small>' + x[3] + '</small></span></label>';
      }).join('') + '<label class="lvl tk-cx' + (cx ? ' on' : '') + '"><input type="checkbox" role="switch" name="cx"' + (cx ? ' checked' : '') + '><span class="lvl-ic">☑️</span><span><b>Complex</b><small>A list of small tasks</small></span><i class="tk-sw"></i></label></div>' +
      '<div class="tk-text">' + notePad(taskColor(t), '', t.desc || '', 'Description', 'Description (shows in its notifications, pop-up and lock screen)', '<div class="cx-ed"><div class="cx-list"></div><button type="button" class="btn sm" data-cx-add>＋ Small task</button></div>') + '</div></div>';
  }
  function envPane(t) {
    return epane('env', '<label class="field">🛡️ Restriction mode <small>(from Start until every small task is checked, and while its linked event runs)</small><select name="tmode"><option value="">None</option>' + allModes().map(function (m) { return '<option value="' + esc(m.id) + '"' + sel(m.id, t.mode || '') + '>' + esc((m.emoji || '🛡️') + ' ' + m.name) + '</option>'; }).join('') + '</select></label>');
  }
  function taskTabs(track) { return etabs([['desc', 'Description'], ['basics', 'Basics'], ['when', 'When'], ['remind', 'Reminders'], ['env', 'Environment']].concat(track ? [['track', 'Tracking']] : [])) + epane('desc', ''); }
  // The card follows what is picked; t is the record being edited. No icon picked: blank here, the type's own once saved (taskIcon).
  function wireTaskPage(f, t, start) {
    var ic = f.querySelector('[data-tk-icon]'), card = f.querySelector('.tk-card'), pad = f.querySelector('.pad'), envTab = f.querySelector('[data-etab="env"]');
    f.classList.add('ev-ed', 'tk-ed');
    var paint = function () {
      var c = taskColor(t); card.style.setProperty('--c', c); pad.style.setProperty('--c', c); pad.classList.toggle('dark', lum(/^#[0-9a-f]{6}$/i.test(c) ? c : '#7c9cff') < .12);
      ic.textContent = t.emoji || ''; ic.classList.toggle('on', !!t.emoji); ic.setAttribute('data-id', t.emoji || ''); ic.setAttribute('aria-label', t.emoji ? 'Icon ' + t.emoji : 'Pick an icon'); ic.setAttribute('data-tip', t.emoji ? 'Change the icon' : 'Pick an icon');
      envTab.hidden = !(f.cx.checked && strict());
      f.querySelector('[data-etab="desc"]').textContent = f.cx.checked ? 'Small tasks' : 'Description';
    };
    paint();
    wireTabs(f, function (id) { if (id === 'track') paintTrack(t.id); var on = f.querySelector('[data-etab].on'), bar = on && on.parentNode; if (bar && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = on.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2; }, { next: true, start: start && !f.querySelector('[data-etab="' + start + '"]').hidden ? start : 'desc' });
    var place = sideTab(f, 'desc', f.querySelector('.tk-text'));
    var fit = function () { if (!f.isConnected) return window.removeEventListener('resize', fit); place(); }; window.addEventListener('resize', fit); place();
    ic.addEventListener('click', function () { pickEmoji(t.emoji, function (em) { t.emoji = em; paint(); }, true); });
    f.addEventListener('click', function () { setTimeout(paint, 0); }); f.addEventListener('input', paint);
    f.cx.addEventListener('change', function () { paint(); var on = f.querySelector('[data-etab].on'); (on.hidden ? f.querySelector('[data-etab="basics"]') : on).click(); });
    fitKeyboard(f.parentNode);
  }
  function taskIcon(kind, t) { if (!t.emoji) t.emoji = TYPE_DEF[kind]().emoji; }
  // A tab whose content sits in the left column on computers (box) and is a real tab on phones and narrow windows. Returns what moves it.
  function sideTab(f, id, box) {
    var wide = matchMedia('(min-width: 860px)'), pane = f.querySelector('[data-etab-pane="' + id + '"]'), tab = f.querySelector('[data-etab="' + id + '"]'), kids = (pane.firstChild ? pane : box);
    return function () {
      var w = wide.matches, to = w ? box : pane; if (!pane || (tab.hidden === w && kids === to)) return;
      var clean = edBase && edBase.f === f && edBase.sig != null && !edDirty();
      if (kids !== to) { while (kids.firstChild) to.appendChild(kids.firstChild); kids = to; }
      tab.hidden = w; if (clean) edBase.sig = edSig(f);
      var on = f.querySelector('[data-etab].on'); if (on) (on === tab && w ? f.querySelector('[data-etab="basics"]') : on).click();   // Next / Save follow the tabs that are left
    };
  }
  function projField(t) {
    return '<div class="field cl-group"><input type="hidden" name="project" value="' + esc(projectOf(t) ? t.project : '') + '">' + cardRow('Project', [{ v: '', emoji: '∅', name: 'None' }].concat(live('projects').map(function (p) { return { v: p.id, emoji: p.emoji || '🗂️', name: p.name, color: p.color }; })), projectOf(t) ? t.project : '') + '</div>';
  }
  // The same task as the other type: what both types have stays, the deadline and the repeat are translated.
  function asType(t, to, back, isNew) {
    var n = back ? clone(back) : {}, from = to === 'habit' ? 'todo' : 'habit', d0 = TYPE_DEF[from](), d1 = TYPE_DEF[to]();
    ['title', 'emoji', 'color', 'desc', 'steps', 'look', 'grps', 'mode', 'push', 'remind', 'rfrom', 'rto', 'win0', 'rem', 'lock', 'lockMode', 'kind', 'minutes', 'project', 'vault'].forEach(function (k) { if (t[k] === undefined) delete n[k]; else n[k] = clone(t[k]); });
    if (isNew) ['color', 'push', 'remind'].forEach(function (k) { if (t[k] === d0[k]) n[k] = d1[k]; });   // untouched defaults become the other type's
    if (back) return n;
    var on = E.hasDue(t, from), rep = t.repeat || 'none';
    n.due = on ? t.due || '' : ''; if (on && t.dueMode === 'event') n.dueMode = 'event';
    if (to === 'todo') { n.repeat = 'none'; n.date = on ? E.dateKey(now()) : ''; return n; }
    n.dueOn = on; n.active = true; n.days = [];
    n.repeat = rep === 'week' || rep === 'month' ? rep : rep === 'days' ? 'every' : 'weekdays';   // only old repeating tasks have one
    if (rep === 'custom') n.days = (t.days || []).slice();
    if (rep === 'week' || rep === 'month') n.dueDay = t.dueDay;
    if (rep === 'days') { n.every = t.every || 2; n.date = t.date || t.from || ''; }
    return n;
  }
  function hasHistory(id) { return E.habitHistory(S.state, id, now()).some(function (x) { return x.s === 'full' || x.s === 'tiny' || x.s === 'miss'; }); }
  function wireType(f, kind, t, o, isNew, read) {
    f.addEventListener('change', function (e) {
      if (e.target.name !== 'ttype' || e.target.value === kind) return;
      var to = e.target.value, go = function () {
        read(new FormData(f));
        var orig = o.was || (t.id && !isNew ? { kind: kind, id: t.id } : null), b = o.back, n = asType(t, to, b && b.kind === to ? b.t : null, isNew);
        if (orig && orig.kind === to) n.id = orig.id; else delete n.id;
        var tab = f.querySelector('[data-etab].on'), no = { start: tab && tab.getAttribute('data-etab') !== 'track' ? tab.getAttribute('data-etab') : '', was: orig && orig.kind !== to ? orig : null, back: { kind: kind, t: clone(t) } };
        var had = (document.activeElement || {}).name === 'ttype', cx = f.cx.checked; if (to === 'habit') openHabitEditor(n, no); else openTodoEditor(n, no);
        var nx = document.getElementById('editor').cx; if (cx && !nx.checked) nx.click();   // Complex stays on, also with no small task written yet
        if (had) document.querySelector('#editor [name=ttype]:checked').focus({ preventScroll: true });   // the arrow keys go on working
      };
      if (kind === 'habit' && t.id && !isNew && hasHistory(t.id)) {
        f.querySelectorAll('[name=ttype]').forEach(function (x) { x.checked = x.value === kind; }); paintLvls(f);
        return confirmBox('Turn this habit into a Single?', 'Its tracking (squares, percentage and streak) will be lost once you save.', 'Turn into a Single', go, true);
      }
      go();
    });
  }
  // Saves the editor's record; when the type was changed, the old record is replaced (its events come along).
  function putTask(kind, t, was) { return was ? E.opTurn(S.state, was.kind, was.id, t, by(), now()) : E.opPut(kind === 'habit' ? 'tasks' : 'todos', t, by(), now()); }
  // After saving: an edited list can open a finished task again, or finish it.
  function saveTask(kind, t, was) {
    t.grp = 1; delete t.solo;   // edited: all its linked events share its details now
    var old = !was && t.id ? S.state[kind === 'habit' ? 'tasks' : 'todos'][t.id] : null, p = putTask(kind, t, was); applyNow(p);
    if (old) { var q = E.opStepsEdited(S.state, t.id, old, by(), now()); if (q) apply(q); }
    return p;
  }

  // "Complexity": a list of small tasks instead of the description. Turning it on makes each line of the description a small
  // task; turning it off makes the list the description again, one line per small task.
  // A small task from a line of text: t the plain text, m the same with its marks (only when it has some), n the indent.
  function inlineStep(s, n, i) {
    var el = document.createElement('div'); el.innerHTML = mdInline(s); var t = el.textContent.trim(), m = mdFromInline(el).trim();
    return { i: i || E.uid(), t: t, m: m === mdEsc(t) ? '' : m, n: n || 0 };
  }
  function descToSteps(d) {
    return String(d || '').split('\n').map(function (l) { var b = mdLine(l), num = b.t === 'ol' ? /^\t*(\d+\. )/.exec(l)[1] : ''; return inlineStep(num + b.s.trim().replace(/^(☑|☐|•) /, ''), b.i); }).filter(function (x) { return x.t; });
  }
  function stepsToDesc(l) { return l.map(function (x) { var s = x.m || mdEsc(x.t); return '\t'.repeat(x.n || 0) + (/^(#{1,2} |[-*] |\d+\. )/.test(s) ? '\\' + s : s); }).join('\n'); }
  // Returns { read(t) }: writes the list (or the description) into the record; '' or what is missing.
  function wireCx(f, t, drte) {
    var MAX_GRP = 3, titles = ['', '', ''], view = (t.grps || {}).v === 'row' ? 'row' : 'col', curG = null, hist = [], fut = [], lastK = '', lastT = 0;
    var list = (E.stepsOf(t) || []).map(function (x) { var o = { i: x.i, t: E.stepText(x) }; return Object.assign(o, stepLook(t, o)); }), box = f.querySelector('.cx-list'), rte = f.querySelector('.rte'), pad = f.querySelector('.ne'), bar = f.querySelector('.cx-bar'), was = null, goal = null;
    if (t.grps && list.length) { var gs = E.stepGroups(t, list); list = []; gs.forEach(function (g, n) { titles[n] = g.t; g.l.forEach(function (x) { x.g = n; list.push(x); }); }); }
    function row(x) {
      return '<div class="cx-row" data-i="' + esc(x.i) + '" data-n="' + (x.n || 0) + '" style="--n:' + (x.n || 0) + '"><span class="cx-grip" data-tip="Drag to move">⠿</span><div class="cx-in"><div class="cx-t' + (x.t ? '' : ' blank') + '" contenteditable="true" spellcheck="true" enterkeyhint="next" role="textbox" aria-label="Small task" data-ph="e.g. Brush teeth">' + (x.m ? mdInline(x.m) : esc(x.t)) + '</div></div>' +
        '<button type="button" class="cx-b" data-cx-x data-tip="Remove">✕</button></div>';
    }
    function grpHtml(title, rows) { return '<div class="cx-grp"><input class="cx-gt" maxlength="60" placeholder="Title (optional)" aria-label="Title of this group" autocomplete="off" value="' + esc(title) + '"><div class="cx-rows">' + rows + '</div></div>'; }
    function paint() {
      var n = 1; list.forEach(function (x) { n = Math.max(n, (x.g || 0) + 1); }); titles.forEach(function (x, i) { if (x) n = Math.max(n, i + 1); });
      var h = ''; for (var i = 0; i < n; i++) { var l = list.filter(function (x) { return (x.g || 0) === i; }); h += grpHtml(titles[i] || '', l.map(row).join('') || (n > 1 ? row({ i: E.uid(), t: '' }) : '')); }
      box.innerHTML = h; curG = null; shape();
    }
    function grps() { return [].slice.call(box.children); }
    function rows(g) { return [].slice.call((g || box).querySelectorAll('.cx-row')); }
    function near(el, d) { var l = rows(); return l[l.indexOf(el) + d] || null; }
    function shape() { var n = box.children.length; box.className = 'cx-list' + (n > 1 ? ' many as-' + view : '') + (n > 2 ? ' g3' : '') + (n === 1 && box.querySelector('.cx-gt').value ? ' titled' : ''); paintBar(); }
    function grpNow() { var x = here(); return x ? x.closest('.cx-grp') : curG && curG.isConnected ? curG : box.lastElementChild; }
    // Undo and redo for the whole list (typing, new lines, split, merge…): the browser's own only knows one line.
    function caret() { var x = here(); return x ? { i: rows().indexOf(x.closest('.cx-row')), o: side(x).length } : null; }
    function putAt(c) {
      var el = c && rows()[c.i]; if (!el) return; put(el, true); var x = el.querySelector('.cx-t'), w = document.createTreeWalker(x, 4), n, o = c.o;
      while ((n = w.nextNode())) { if (o <= n.length) { var s = window.getSelection(), r = document.createRange(); r.setStart(n, o); r.collapse(true); s.removeAllRanges(); s.addRange(r); return; } o -= n.length; }
    }
    function snap() { pull(); return { l: list, t: titles.slice(), v: view, c: caret() }; }
    function key(s) { return JSON.stringify([s.l.map(function (x) { return [x.i, x.t, x.m || '', x.n, x.g]; }), s.t, s.v]); }
    function keep(kind) {
      var at = Date.now(); if (kind && kind === lastK && at - lastT < 800) { lastT = at; return; }
      lastK = kind || ''; lastT = at; fut = []; var s = snap(); if (!hist.length || key(hist[hist.length - 1]) !== key(s)) { hist.push(s); if (hist.length > 200) hist.shift(); }
    }
    function step(from, to) {
      var cur = snap(), s; lastK = ''; do { s = from.pop(); } while (s && key(s) === key(cur)); if (!s) return;
      to.push(cur); list = s.l; titles = s.t.slice(); view = s.v; paint(); putAt(s.c);
    }
    // A new group from the line with the cursor on. From a group's first line, or with no cursor: a new empty one.
    function split() {
      if (box.children.length >= MAX_GRP) return toast('Up to ' + MAX_GRP + ' groups'); keep();
      var c = caret(), x = here(), el = x && x.closest('.cx-row'), g = grpNow(), d = document.createElement('div'); d.innerHTML = grpHtml('', ''); d = d.firstChild; box.insertBefore(d, g.nextSibling);
      var to = d.querySelector('.cx-rows'), mv = []; for (var q = el && el.previousElementSibling ? el : null; q; q = q.nextElementSibling) mv.push(q);
      if (mv.length) mv.forEach(function (y) { to.appendChild(y); }); else { to.innerHTML = row({ i: E.uid(), t: '' }); if (!rows(g).length) g.querySelector('.cx-rows').innerHTML = row({ i: E.uid(), t: '' }); }
      curG = d; tidy(); shape(); if (mv.length) putAt(c); else if (el) put(to.firstChild, false);
    }
    // The group joins the one before it (the first: the one after joins it). Both titles stay.
    function merge() {
      if (box.children.length < 2) return toast('There is only one group'); keep();
      var c = here(), el = c && c.closest('.cx-row'), o = el && side(c).length, g = grpNow(), pv = g.previousElementSibling; if (!pv) { pv = g; g = g.nextElementSibling; }
      var a = pv.querySelector('.cx-gt'), b = g.querySelector('.cx-gt').value.trim(), to = pv.querySelector('.cx-rows'), blank = function (y) { return !txt(y.querySelector('.cx-t')) && y !== el; };
      a.value = a.value.trim() && b ? a.value.trim() + ' + ' + b : a.value.trim() || b;
      rows(g).forEach(function (y) { if (!blank(y)) to.appendChild(y); }); if (rows(pv).length > 1) rows(pv).forEach(function (y) { if (blank(y)) y.remove(); });
      g.remove(); curG = pv; tidy(); shape(); if (el && el.isConnected) putAt({ i: rows().indexOf(el), o: o });
    }
    function swap() { if (box.children.length < 2) return toast('Split the list first'); keep(); var c = caret(); view = view === 'col' ? 'row' : 'col'; shape(); if (c) putAt(c); }
    function txt(el) { return el.textContent.replace(/\u200B/g, '').replace(/\u00a0/g, ' ').trim(); }
    function lvl(el) { return +el.getAttribute('data-n') || 0; }
    function setLvl(el, n) { n = Math.max(0, Math.min(MAX_INDENT, n)); el.setAttribute('data-n', n); el.style.setProperty('--n', n); }
    // One level deeper than the line above, at most. After a line went or moved, the ones left hanging come back.
    function deepest(el) { var pv = el.previousElementSibling; return pv ? lvl(pv) + 1 : 0; }
    function tidy() { rows().forEach(function (el) { if (lvl(el) > deepest(el)) setLvl(el, deepest(el)); }); }
    function pull() {
      list = []; titles = ['', '', '']; grps().forEach(function (g, n) { titles[n] = g.querySelector('.cx-gt').value.trim(); rows(g).forEach(function (el) { var x = inlineStep(mdFromInline(el.querySelector('.cx-t')), lvl(el), el.getAttribute('data-i')); x.g = n; list.push(x); }); }); return list;
    }
    function add(after, quiet) {   // quiet: no cursor in it, or a phone's keyboard opens
      if (!after) after = rows(grpNow()).pop(); var d = document.createElement('div'), pv = after; d.innerHTML = row({ i: E.uid(), t: '', n: pv ? lvl(pv) : 0 }); d = d.firstChild;
      (after ? after.parentNode : grpNow().querySelector('.cx-rows')).insertBefore(d, after ? after.nextSibling : null); if (!quiet) put(d, false); return d;
    }
    // The last line of a group gone: so is the group, unless it has a title.
    function drop(el) {
      var g = el.closest('.cx-grp'); el.remove();
      if (box.children.length > 1 && !rows(g).length) { if (g.querySelector('.cx-gt').value.trim()) g.querySelector('.cx-rows').innerHTML = row({ i: E.uid(), t: '' }); else { g.remove(); shape(); } }
      tidy();
    }
    // The cursor in a line: at its start or its end.
    function put(el, end) {
      var x = el.querySelector('.cx-t'), r = document.createRange(), s = window.getSelection(); x.focus({ preventScroll: true });
      r.selectNodeContents(x); r.collapse(!end); s.removeAllRanges(); s.addRange(r); el.scrollIntoView({ block: 'nearest' });
    }
    function here() { var s = window.getSelection(), n = s.rangeCount ? s.getRangeAt(0).startContainer : null; n = n && (n.nodeType === 1 ? n : n.parentElement); n = n && n.closest('.cx-t'); return n && box.contains(n) ? n : null; }
    // How much text the line has before (or after) the cursor.
    function side(x, after) { var r = window.getSelection().getRangeAt(0), q = document.createRange(); q.selectNodeContents(x); if (after) q.setStart(r.endContainer, r.endOffset); else q.setEnd(r.startContainer, r.startOffset); return q.toString().replace(/\u200B/g, ''); }
    // The arrows go from line to line as in one text (user, 2026-12-24). Inside a line that wraps they move in it first.
    function arrow(e, x) {
      var s = window.getSelection(), el = x.closest('.cx-row'), up = e.key === 'ArrowUp', v = up || e.key === 'ArrowDown', back = up || e.key === 'ArrowLeft', to = near(el, back ? -1 : 1);
      if (!v) {
        goal = null; if (!s.isCollapsed || side(x, !back)) return;
        var g = el.closest('.cx-grp'), og = back ? g.previousElementSibling : g.nextElementSibling, y0 = el.getBoundingClientRect().top;   // side by side: to the column next to it, at the same height
        if (og && getComputedStyle(box).display === 'grid') to = rows(og).sort(function (a, b) { return Math.abs(a.getBoundingClientRect().top - y0) - Math.abs(b.getBoundingClientRect().top - y0); })[0] || to;
        if (!to) return; e.preventDefault(); return put(to, back);
      }
      var r = s.getRangeAt(0).cloneRange(); r.collapse(back); var c = r.getClientRects()[0], b = x.getBoundingClientRect(), q = document.createRange(); q.selectNodeContents(x);
      if (!c || !c.height) c = { left: b.left + 8, top: b.top, bottom: b.bottom, height: b.height };
      if (goal == null) goal = c.left;
      var rs = [].slice.call(q.getClientRects()).filter(function (y) { return y.height; }), mid = (c.top + c.bottom) / 2;
      if (rs.some(function (y) { return up ? y.bottom <= mid : y.top >= mid; }) || !to) return;   // another row of the same line, or no line there: the browser's own move
      e.preventDefault(); put(to, up);
      var nx = to.querySelector('.cx-t'), nr = document.createRange(); nr.selectNodeContents(nx); if (!txt(nx)) return;
      var ys = [].slice.call(nr.getClientRects()).filter(function (y) { return y.height; }), nb = nx.getBoundingClientRect(), y = up ? Math.max.apply(null, ys.map(function (z) { return z.bottom; })) - 4 : Math.min.apply(null, ys.map(function (z) { return z.top; })) + 4;
      var p = document.caretRangeFromPoint ? document.caretRangeFromPoint(Math.max(nb.left + 1, Math.min(nb.right - 2, goal)), y) : null;
      if (p && nx.contains(p.startContainer)) { s.removeAllRanges(); s.addRange(p); }
    }
    function indent(el, dir) { if (dir < 0 || lvl(el) < deepest(el)) setLvl(el, lvl(el) + dir); }
    function fmt(cmd) {
      var x = here(); if (!x) return toast('Click a small task first');
      keep(); if (cmd === 'indent' || cmd === 'outdent') indent(x.closest('.cx-row'), cmd === 'indent' ? 1 : -1); else document.execCommand(cmd, false, null);
      paintBar();
    }
    function paintBar() {
      if (!bar.isConnected) return document.removeEventListener('selectionchange', paintBar);
      var x = f.cx.checked && here();
      bar.querySelectorAll('[data-fmt]').forEach(function (b) { var k = b.getAttribute('data-fmt'), on = false; if (x && !/dent$/.test(k)) try { on = document.queryCommandState(k); } catch (e) {} b.classList.toggle('on', on); });
      var n = box.children.length, set = function (k, off, tip) { var b = bar.querySelector('[data-grp="' + k + '"]'); b.setAttribute('aria-disabled', off); b.setAttribute('data-tip', tip); b.setAttribute('aria-label', tip); };
      set('split', n >= MAX_GRP, n >= MAX_GRP ? 'Up to ' + MAX_GRP + ' groups' : 'New group from this line'); set('merge', n < 2, n < 2 ? 'Only one group' : 'Join with the group before'); set('view', n < 2, n < 2 ? 'Split the list first' : view === 'col' ? 'Show as rows' : 'Show as columns');
      bar.querySelector('.cx-view').classList.toggle('to-row', view === 'col');   // the picture is what a click gives
    }
    document.addEventListener('selectionchange', paintBar);
    bar.addEventListener('mousedown', function (e) { e.preventDefault(); });   // the cursor, the selection and the keyboard stay as they are
    bar.addEventListener('click', function (e) { var b = e.target.closest('[data-fmt]'); if (b) { e.preventDefault(); fmt(b.getAttribute('data-fmt')); } b = e.target.closest('[data-grp]'); if (b) { e.preventDefault(); ({ split: split, merge: merge, view: swap })[b.getAttribute('data-grp')](); } });
    function vis() { var on = f.cx.checked; pad.classList.toggle('cx', on); f.cx.closest('.lvl').classList.toggle('on', on); }   // the pad holds one or the other (CSS)
    f.cx.addEventListener('change', function () {
      // Turned on and off again with nothing changed in between: exactly what was there comes back (formatting, descriptions).
      var same = function (l) { return JSON.stringify(l.map(function (x) { return [x.t, x.m || '', x.n || 0, x.g || 0]; })); }, d;
      if (f.cx.checked) { d = drte.value(); var back = was && was.d === d; list = back ? was.l : descToSteps(d); titles = back && was.gt ? was.gt.slice() : ['', '', '']; was = { d: d, l: list, gt: titles.slice(), html: rte.innerHTML }; hist = []; fut = []; paint(); vis(); if (!rows().length) add(null, true); }   // only shows the list: nobody is thrown into typing (user, 2026-12-23)
     
      else {
        pull(); var l = list.filter(function (x) { return x.t; });
        if (was && was.html && same(was.l) === same(l) && String(was.gt) === String(titles)) rte.innerHTML = was.html;
        else { d = titles.map(function (s, n) { var y = l.filter(function (x) { return x.g === n; }); return (s ? '**' + mdEsc(s) + '**' + (y.length ? '\n' : '') : '') + stepsToDesc(y); }).filter(Boolean).join('\n'); rte.innerHTML = d ? mdHtml(d) : '<div data-t="p"><br></div>'; }
        was = { d: drte.value(), l: l, gt: titles.slice(), html: rte.innerHTML }; vis();
      }
    });
    f.addEventListener('click', function (e) {
      var b = e.target.closest('button'), el = b && b.closest('.cx-row'); if (!b) return;
      if (b.hasAttribute('data-cx-add')) { keep(); add(); }
      else if (b.hasAttribute('data-cx-x')) { keep(); drop(el); }
    });
    function enter(x) { keep(); var el = x.closest('.cx-row'); if (txt(x)) add(el); else if (lvl(el)) indent(el, -1); }   // next small task; in an empty one: back to the left
    // In an empty line: remove it. At the start of an indented one: back to the left. False: only the text changes.
    function erase(x) {
      var el = x.closest('.cx-row'), pv = near(el, -1); if (!window.getSelection().isCollapsed || side(x)) return false;
      if (!txt(x) && pv) { keep(); drop(el); put(pv, true); return true; }
      if (lvl(el)) { keep(); indent(el, -1); return true; }
      return false;
    }
    box.addEventListener('focusin', function (e) { curG = e.target.closest('.cx-grp'); });
    box.addEventListener('keydown', function (e) {   // undo, redo, and a group's title
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyZ' || (e.code === 'KeyY' && !e.shiftKey))) { e.preventDefault(); return e.code === 'KeyZ' && !e.shiftKey ? step(hist, fut) : step(fut, hist); }
      var i = e.target.closest('.cx-gt'); if (!i || e.isComposing || e.keyCode === 229 || e.ctrlKey || e.metaKey || e.altKey) return;
      var g = i.closest('.cx-grp'), up = e.key === 'ArrowUp' && g.previousElementSibling; if (e.key !== 'Enter' && e.key !== 'ArrowDown' && !up) return;
      e.preventDefault(); e.stopPropagation(); put(up ? rows(g.previousElementSibling).pop() : rows(g)[0], !!up);
    });
    box.addEventListener('beforeinput', function (e) {
      if (/^history/.test(e.inputType)) { e.preventDefault(); return e.inputType === 'historyUndo' ? step(hist, fut) : step(fut, hist); }
      var r = e.target.closest('.cx-row') || e.target.closest('.cx-grp'); keep(e.inputType.slice(0, 6) + (e.target.closest('.cx-gt') ? 't' : '') + (r ? [].indexOf.call(box.querySelectorAll('.cx-row, .cx-grp'), r) : ''));
    });
    box.addEventListener('keydown', function (e) {
      var x = e.target.closest('.cx-t'); if (!x || e.isComposing || e.keyCode === 229) return;
      var mod = e.ctrlKey || e.metaKey, cmd = null;
      if (/^Arrow/.test(e.key)) { if (!mod && !e.shiftKey && !e.altKey) arrow(e, x); else goal = null; return; }
      if (!/^(Shift|Control|Alt|Meta)$/.test(e.key)) goal = null;
      if (e.key === 'Enter') { e.preventDefault(); return enter(x); }
      if (e.key === 'Backspace' && !mod && !e.altKey) { if (erase(x)) e.preventDefault(); return; }
      if (e.key === 'Tab' && !mod && !e.altKey) cmd = e.shiftKey ? 'outdent' : 'indent';
      else if (mod && !e.shiftKey && !e.altKey) cmd = { KeyB: 'bold', KeyI: 'italic', KeyU: 'underline' }[e.code];
      else if ((mod && e.shiftKey && !e.altKey && e.code === 'KeyX') || (!mod && e.altKey && e.shiftKey && e.code === 'Digit5')) cmd = 'strikeThrough';
      if (cmd) { e.preventDefault(); fmt(cmd); }
    });
    box.addEventListener('beforeinput', function (e) {   // phone keyboards: their Enter and Backspace may only come here
      var x = e.target.closest('.cx-t'), k = e.inputType; if (!x) return;
      if (k === 'insertParagraph' || k === 'insertLineBreak') { e.preventDefault(); enter(x); }
      else if (k === 'deleteContentBackward') { if (!e.isComposing && erase(x)) e.preventDefault(); }
      else if (k === 'insertFromDrop') e.preventDefault();
    });
    box.addEventListener('input', function (e) {
      var x = e.target.closest('.cx-t'); if (!x) return; goal = null;
      x.querySelectorAll('[style]').forEach(function (y) { y.removeAttribute('style'); }); if (!x.textContent && x.firstChild && !e.isComposing) x.textContent = ''; x.classList.toggle('blank', !x.textContent);
    });
    box.addEventListener('pointerdown', function () { goal = null; });
    box.addEventListener('paste', function (e) {   // several lines pasted: one small task each
      var x = e.target.closest('.cx-t'), cd = e.clipboardData, md = '', h; if (!x || !cd) return; e.preventDefault();
      try { md = cd.getData('application/x-scaffold-md') || ''; } catch (y) {}
      if (!md && (h = cd.getData('text/html'))) md = htmlToMd(h);
      var tx = cd.getData('text/plain'), ls = descToSteps(md || plainToMd(tx)); if (!ls.length) return;
      if (ls.length < 2) { if (md) document.execCommand('insertHTML', false, ls[0].m ? mdInline(ls[0].m) : esc(ls[0].t)); else document.execCommand('insertText', false, tx.replace(/\s*[\r\n]+\s*/g, ' ')); return; }
      keep(); var el = x.closest('.cx-row'), base = lvl(el);
      ls.forEach(function (y) { var g = el.querySelector('.cx-t'); if (txt(g)) { el = add(el, true); g = el.querySelector('.cx-t'); } g.innerHTML = y.m ? mdInline(y.m) : esc(y.t); g.classList.remove('blank'); setLvl(el, base + y.n); });
      tidy(); put(el, true);
    });
    box.addEventListener('pointerdown', function (e) {   // drag to reorder
      var g = e.target.closest('.cx-grip'); if (!g) return; e.preventDefault();
      keep(); var el = g.closest('.cx-row'), id = e.pointerId; el.classList.add('drag');
      function mv(ev) {
        if (ev.pointerId !== id) return;
        var far = function (g) { var q = g.getBoundingClientRect(); return Math.max(q.left - ev.clientX, ev.clientX - q.right, 0) + Math.max(q.top - ev.clientY, ev.clientY - q.bottom, 0); };
        var g = grps().sort(function (a, b) { return far(a) - far(b); })[0], to = g.querySelector('.cx-rows');
        var nx = rows(g).filter(function (y) { if (y === el) return false; var q = y.getBoundingClientRect(); return ev.clientY < q.top + q.height / 2; })[0] || null;
        if (el.parentNode !== to || (nx ? nx.previousElementSibling !== el : to.lastElementChild !== el)) to.insertBefore(el, nx);
      }
      function up(ev) {
        if (ev.pointerId !== id) return; el.classList.remove('drag'); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
        grps().forEach(function (q) { if (!rows(q).length) q.querySelector('.cx-rows').innerHTML = row({ i: E.uid(), t: '' }); }); tidy();   // a group left empty can still be written in
      }
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    });
    paint(); vis();
    return { read: function (t) {
      if (!f.cx.checked) { delete t.steps; delete t.look; delete t.grps; delete t.cx; readDesc(t, drte); return; }
      if (!E.stepsOf(t) || !t.cx) t.cx = now();   // its events start it from now on
      var l = pull().filter(function (x) { return x.t; }), k = {}; delete t.desc; delete t.look; delete t.grps;
      t.steps = l.map(function (x) { return { i: x.i, t: x.t }; });
      l.forEach(function (x) { if (x.m || x.n) { k[x.i] = { p: x.t }; if (x.m) k[x.i].m = x.m; if (x.n) k[x.i].n = x.n; t.look = k; } });
      var used = [0, 1, 2].filter(function (n) { return titles[n] || l.some(function (x) { return x.g === n; }); });   // groups with nothing in them aren't kept
      if (used.length > 1 || (used.length && titles[used[0]])) { t.grps = { v: view, t: used.map(function (n) { return titles[n]; }), g: {} }; l.forEach(function (x) { t.grps.g[x.i] = used.indexOf(x.g); }); }
    }, missing: function () { return f.cx.checked && !pull().some(function (x) { return x.t; }); } };
  }

  function openHabitEditor(task, o) {
    o = o || {};
    var isNew = (!task || !task.id) && !o.was;
    var t = joinTask('habit', Object.assign({ title: '', days: [], allowApps: [], active: true }, TYPE_DEF.habit(), { emoji: '' }, task || {}));
    var apps = listApps(), r = t.repeat || 'weekdays', dueOn = E.hasDue(t, 'habit');
    $modal.innerHTML = modalShell(isNew ? 'New task' : 'Edit task', taskSide('habit', t) + taskTabs(!isNew && !o.was) + envPane(t) +
      epane('basics', projField(t) + colorField(t), true) +
      epane('when',
        '<label class="field">Repeats<select name="repeat"><option value="weekdays"' + sel('weekdays', r) + '>Every day / on set days</option><option value="week"' + sel('week', r) + '>Every week</option><option value="month"' + sel('month', r) + '>Every month</option><option value="every"' + sel('every', r) + '>Every few days</option></select></label>' +
        '<div class="field f-days">Days <small>(none selected = every day)</small><div class="day-row">' + DAYS.map(function (d, i) { return '<button type="button" class="dp' + ((t.days || []).indexOf(i) >= 0 ? ' on' : '') + '" data-day="' + i + '">' + d + '</button>'; }).join('') + '</div></div>' +
        '<div class="two"><label class="field f-dueday-w">By which day<select name="dueDayW">' + [6, 0, 1, 2, 3, 4, 5].map(function (i) { return '<option value="' + i + '"' + sel(i, t.dueDay == null ? 5 : t.dueDay) + '>' + WEEKDAYS[i] + '</option>'; }).join('') + '</select></label>' +
        '<label class="field f-dueday-m">By which day of the month<input type="number" name="dueDayM" min="1" max="31" value="' + esc(r === 'month' ? t.dueDay || 28 : 28) + '"></label>' +
        '<label class="field f-every">Every how many days<input type="number" name="every" min="2" max="365" value="' + esc(t.every || 2) + '"></label></div>' +
        '<div class="two dl-top"><div class="field dl-row"><label class="check"><input type="checkbox" name="dueOn"' + (dueOn ? ' checked' : '') + '> ⏰ Deadline</label></div>' + dlModeField(t) + '</div>' + dlNote() +
        '<div class="two f-dl"><label class="field f-dltime">Time <input type="time" name="due" value="' + esc(dueOn && t.due !== '23:59' ? t.due || '' : '') + '"> <small>(blank = end of the day)</small></label></div>' +
        lockField(t) +
        '<label class="check"><input type="checkbox" name="active"' + (t.active !== false ? ' checked' : '') + '> Active (turn off to pause this habit)</label>') +
      epane('remind', pushField(t, 'habit')) +
      (isNew || o.was ? '' : epane('track', '<div class="hab-track"></div>')), !isNew);
    var drte = wireDesc(), cx = wireCx(document.getElementById('editor'), t, drte);
    wireTaskPage(document.getElementById('editor'), t, o.start);
    if (!isNew && !o.was) wireHold($modal);
    function read(fd) {
      t.title = fd.get('title').trim(); cx.read(t); t.project = fd.get('project') || ''; t.repeat = fd.get('repeat'); t.dueOn = !!fd.get('dueOn'); t.due = t.dueOn ? fd.get('due') || '' : '';
      if (t.dueOn && t.repeat === 'weekdays' && fd.get('dueMode') === 'event') { t.dueMode = 'event'; t.due = ''; } else delete t.dueMode;
      if (t.repeat !== 'weekdays') t.days = [];
      if (t.repeat === 'week') t.dueDay = +fd.get('dueDayW');
      if (t.repeat === 'month') t.dueDay = Math.min(31, Math.max(1, +fd.get('dueDayM') || 28));
      if (t.repeat === 'every') { t.every = Math.max(2, +fd.get('every') || 2); if (!t.date) t.date = E.dateKey(now()); }
      t.active = !!fd.get('active'); readDone(t, fd, apps); if (!t.dueOn || (!t.due && t.dueMode !== 'event')) t.lock = false;
    }
    var f0 = wire(t, function (fd) {
      if (cx.missing()) { openPane(f0, 'desc'); return toast('Add at least one small task, or turn Complex off'); }
      read(fd); taskIcon('habit', t); var hp = saveTask('habit', t, o.was); if (isNew) made('tasks', Object.keys(hp.tasks)[0], 'habit'); else closeModal(); toast(isNew ? '✨ Habit added' : o.was ? '🔁 It’s a habit now' : 'Saved');
    }, function () {
      if (o.was) return delWas(o.was);
      confirmBox('Delete “' + t.title + '”?', 'Its history stays in the tracker until it ages out.', 'Delete', function () { apply(E.opDel('tasks', t, by(), now())); closeModal(); }); },
    function (f, e) {
      if (e && e.target && e.target.name === 'dueMode' && f.dueMode.value === 'event' && needEvent(f, t, 'habit', o.was)) return;
      var rep = f.repeat.value;
      f.querySelector('.f-days').style.display = rep === 'weekdays' ? '' : 'none';
      f.querySelector('.f-dueday-w').style.display = rep === 'week' ? '' : 'none';
      f.querySelector('.f-dueday-m').style.display = rep === 'month' ? '' : 'none';
      f.querySelector('.f-every').style.display = rep === 'every' ? '' : 'none';
      var on = f.dueOn.checked;
      f.querySelectorAll('.f-dl').forEach(function (x) { x.style.display = on ? '' : 'none'; });
      var ev = rep === 'weekdays' && f.dueMode.value === 'event';   // "end of the event" only for habits of set days (each day has its own event)
      f.querySelector('.f-dlmode').style.display = on && rep === 'weekdays' ? '' : 'none';
      f.querySelector('.f-dlevent').style.display = on && ev ? '' : 'none';
      f.querySelector('.f-dltime').style.display = ev ? 'none' : '';
    });
    wireType(f0, 'habit', t, o, isNew, read);
  }
  // Delete pressed while the type is being changed (not saved yet): deletes the task as it still is.
  function delWas(was) {
    var m = was.kind === 'habit' ? 'tasks' : 'todos', r = S.state[m][was.id]; if (!r) return closeModal();
    confirmBox('Delete “' + r.title + '”?', 'This removes the task from every device.', 'Delete', function () { apply(E.opDel(m, r, by(), now())); closeModal(); });
  }

  // "Habit Tracking": every instance since the habit started, as month calendars (newest first). Tap one to flip it.
  function paintTrack(id) { var el = $modal.querySelector('.hab-track'); if (!el) return; el.style.setProperty('--c', taskColor(S.state.tasks[id])); el.innerHTML = habitTrackHtml(id); }
  function habitTrackHtml(id) {
    var t = S.state.tasks[id]; if (!t) return '';
    var h = E.habitHistory(S.state, id, now()), byDay = {}, done = 0, counted = 0, today = E.dateKey(now());
    h.forEach(function (x) { byDay[x.day] = x; if (x.s !== 'pending' && x.s !== 'off') { counted++; if (x.s !== 'miss') done++; } });
    var from = t.from || (h.length ? h[h.length - 1].first : today), long = (t.repeat || 'weekdays') !== 'weekdays';
    var names = { full: 'done', tiny: 'tiny win', miss: 'not done', pending: 'still open', off: 'off day' };
    if (long) return instTrackHtml(id, t, h, from, done, counted, names, today);
    var m = new Date(E.fromKey(today)), stop = new Date(E.fromKey(from)), out = '';
    m = new Date(m.getFullYear(), m.getMonth(), 1, 12); stop = new Date(stop.getFullYear(), stop.getMonth(), 1, 12);
    for (var guard = 0; m >= stop && guard < 60; guard++) {
      var cells = '', daysIn = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
      for (var i = 0; i < m.getDay(); i++) cells += '<i></i>';
      for (var d = 1; d <= daysIn; d++) {
        var k = E.dateKey(new Date(m.getFullYear(), m.getMonth(), d, 12).getTime()), x = byDay[k], td = k === today ? ' today' : '';
        if (x) cells += '<button type="button" class="hx hx-' + x.s + td + '" data-a="histToggle" data-id="' + esc(id) + '" data-k="' + esc(x.key) + '" data-hold="' + esc(x.key) + '" data-tip="' + esc((long ? 'Period ' + x.first + ' → ' + x.deadline : k) + ': ' + names[x.s] + (x.s === 'off' ? ' (hold to turn it on)' : ' (tap to change, hold to turn it off)')) + '">' + d + '</button>';
        else cells += '<i class="hx hx-' + (k > today ? 'future' : k < from ? 'before' : 'off') + td + '"' + (k < from ? '' : ' data-id="' + esc(id) + '" data-hold="' + k + '" data-tip="Hold to turn this day on"') + '>' + d + '</i>';
      }
      out += '<div class="hx-month"><b>' + MONTHS[m.getMonth()] + ' ' + m.getFullYear() + '</b><div class="hx-grid">' + DAYNAMES.map(function (w) { return '<i class="hx-h">' + w[0] + '</i>'; }).join('') + cells + '</div></div>';
      m = new Date(m.getFullYear(), m.getMonth() - 1, 1, 12);
    }
    return '<p class="muted">' + done + ' of ' + counted + ' done since ' + esc(niceDay(from)) + (long ? ' · one square per ' + ((t.repeat === 'week') ? 'week' : t.repeat === 'month' ? 'month' : 'period') : '') + '. Tap a square to switch it between done and not done. Hold a square to turn that day off (it stops counting) or back on.</p>' +
      '<div class="legend"><span><i class="h-full"></i>done</span><span><i class="h-miss"></i>not done</span><span><i class="hx-lg-open"></i>still open</span><span><i class="h-none"></i>off day (doesn’t count)</span></div>' + out;
  }

  // Weekly, monthly and every-few-days habits: one square per instance (a week, a month, a run of days), not per day.
  // Grouped by month (by year for monthly habits), newest group first; squares run oldest → newest like a calendar.
  function instTrackHtml(id, t, h, from, done, counted, names, today) {
    var monthly = t.repeat === 'month', groups = [], byG = {};
    var short = function (k) { var d = new Date(E.fromKey(k)); return MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getDate(); };
    h.forEach(function (x) {
      var g = monthly ? x.deadline.slice(0, 4) : x.first.slice(0, 7);
      if (!byG[g]) { byG[g] = []; groups.push(g); }
      byG[g].unshift(x);
    });
    var out = groups.map(function (g) {
      var d = new Date(E.fromKey(g.length === 4 ? g + '-01-01' : g + '-01'));
      var cells = byG[g].map(function (x) {
        var a = new Date(E.fromKey(x.first)), end = x.deadline, b = new Date(E.fromKey(end));
        var label = monthly ? MONTHS[b.getMonth()].slice(0, 3) : a.getDate() + '–' + b.getDate();
        var td = x.first <= today && today <= end ? ' today' : '';
        return '<button type="button" class="hx hx-r hx-' + x.s + td + '" data-a="histToggle" data-id="' + esc(id) + '" data-k="' + esc(x.key) + '" data-hold="' + esc(x.key) + '" data-tip="' + esc(short(x.first) + ' → ' + short(end) + ': ' + names[x.s] + ' (tap to change)') + '">' + label + '</button>';
      }).join('');
      return '<div class="hx-month"><b>' + (g.length === 4 ? g : MONTHS[d.getMonth()] + ' ' + d.getFullYear()) + '</b><div class="hx-grid">' + cells + '</div></div>';
    }).join('');
    var per = t.repeat === 'week' ? 'week' : monthly ? 'month' : (t.every || 2) + ' days';
    return '<p class="muted">' + done + ' of ' + counted + ' done since ' + esc(niceDay(from)) + ' · one square per ' + per + '. Tap a square to switch it between done and not done. Hold a square to turn it off (it stops counting) or back on.</p>' +
      '<div class="legend"><span><i class="h-full"></i>done</span><span><i class="h-miss"></i>not done</span><span><i class="hx-lg-open"></i>still open</span><span><i class="h-none"></i>off (doesn’t count)</span></div>' + out;
  }

  function openTodoEditor(task, o) {
    o = o || {};
    var isNew = (!task || !task.id) && !o.was;
    var t = joinTask('todo', Object.assign({ title: '', date: '', due: '', allowApps: [] }, TYPE_DEF.todo(), { emoji: '' }, task || {}));
    var apps = listApps(), old = (t.repeat || 'none') !== 'none', dl = !!t.date && !old;
    $modal.innerHTML = modalShell(isNew ? 'New task' : 'Edit task',
      taskSide('todo', t, !old) + taskTabs() + envPane(t) +
      epane('basics',
        (t.vault && isDev() ? '<p class="muted">🗂️ From the vault: “' + esc(cleanItem(t.vault.item)) + '”. Finishing it ticks it in Obsidian.</p>' : '') +
        (old ? '<p class="muted">🔁 This is an old repeating task (' + esc(todoWhen(t)) + '). To make it a habit, change its type.</p>' : '') +
        projField(t) + colorField(t), true) +
      epane('when', old ? '<p class="muted">An old repeating task keeps its schedule until it becomes a habit.</p>' + lockField(t) :
        '<div class="two dl-top"><div class="field dl-row"><label class="check"><input type="checkbox" name="dl"' + (dl ? ' checked' : '') + '> ⏰ Deadline</label></div>' + dlModeField(t) + '</div>' + dlNote() +
        '<div class="two f-dl"><label class="field">Day <input type="date" name="date" value="' + esc(t.date || E.dateKey(now())) + '"></label>' +
        '<label class="field f-dltime">Time <input type="time" name="due" value="' + esc(t.due && t.due !== '23:59' ? t.due : '') + '"> <small>(blank = end of the day)</small></label></div>' +
        lockField(t) +
        '<label class="check f-monthly"><input type="checkbox" name="monthly"' + (t.monthly ? ' checked' : '') + '> Show in monthly <small>(marks the deadline day in the month view)</small></label>' +
        (isNew ? '<div class="f-blk"><label class="check"><input type="checkbox" name="blk"> 📅 Set a designated time for it <small>(makes an event on that day)</small></label>' +
          '<div class="two f-blk-f"><label class="field">Starts<input type="time" name="bstart" value="' + hm(Math.ceil((now() + 1) / 3600000) * 3600000) + '"></label>' +
          '<label class="field">Length<select name="blen">' + [[15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1 hour'], [90, '1½ hours'], [120, '2 hours'], [180, '3 hours']].map(function (o) { return '<option value="' + o[0] + '"' + sel(o[0], 60) + '>' + o[1] + '</option>'; }).join('') + '</select></label></div></div>' : '')) +
      epane('remind', pushField(t, 'todo')), !isNew);
    var drte = wireDesc(), cx = wireCx(document.getElementById('editor'), t, drte);
    wireTaskPage(document.getElementById('editor'), t, o.start);
    function read(fd) {
      t.title = fd.get('title').trim(); cx.read(t); t.project = fd.get('project') || '';
      if (!old) {
        var on = !!fd.get('dl');
        t.repeat = 'none'; t.date = on ? fd.get('date') : ''; t.due = on ? fd.get('due') || '' : ''; t.monthly = on && !!fd.get('monthly');
        if (on && fd.get('dueMode') === 'event') { t.dueMode = 'event'; t.due = ''; } else delete t.dueMode;
        ['days', 'dueDay', 'every'].forEach(function (k) { delete t[k]; });
      }
      readDone(t, fd, apps); if (!old && (!t.date || (!t.due && t.dueMode !== 'event'))) t.lock = false;
    }
    var f0 = wire(t, function (fd) {
      if (cx.missing()) { openPane(f0, 'desc'); return toast('Add at least one small task, or turn Complex off'); }
      if (!old && fd.get('dl') && !fd.get('date')) { openPane(f0, 'when'); return toast('Pick the deadline day'); }
      read(fd); taskIcon('todo', t);
      var blk = isNew && !old && t.date && fd.get('blk') ? { start: fd.get('bstart'), len: +fd.get('blen') || 60 } : null;
      if (blk && !blk.start) { openPane(f0, 'when'); return toast('Pick the start time'); }
      var tp = saveTask('todo', t, o.was);
      if (blk) {   // a designated time, made together with the task: an event linked to it
        var tid = Object.keys(tp.todos)[0], evid = E.uid(), s0 = E.at(E.fromKey(t.date), blk.start), gc = gcal(''), ev = { id: evid, title: t.title, allDay: false, start: s0, end: s0 + blk.len * 60000, link: { k: 'todo', id: tid, o: evid } };
        if (gc && !gc.ro) ev.cal = gc.id;
        apply(E.opPut('events', ev, by(), now()));
      }
      if (isNew) made('tasks', Object.keys(tp.todos)[0], 'single'); else closeModal(); toast(isNew ? (blk ? '✨ Task and its time added' : '✨ Task added') : o.was ? '✅ It’s a single now' : 'Saved');
    }, function () { if (o.was) return delWas(o.was); confirmBox('Delete “' + t.title + '”?', 'This removes the task from every device.', 'Delete', function () { apply(E.opDel('todos', t, by(), now())); closeModal(); }); },
    function (f, e) {
      if (!f.dl) return;
      if (e && e.target && e.target.name === 'dueMode' && f.dueMode.value === 'event' && needEvent(f, t, 'todo', o.was)) return;
      var on = f.dl.checked;
      f.querySelectorAll('.f-dl').forEach(function (x) { x.style.display = on ? '' : 'none'; });
      f.querySelector('.f-monthly').style.display = on ? '' : 'none';
      var bk = f.querySelector('.f-blk'); if (bk) { bk.style.display = on ? '' : 'none'; bk.querySelector('.f-blk-f').style.display = f.blk.checked ? '' : 'none'; }
      f.querySelector('.f-dlmode').style.display = on ? '' : 'none';
      var ev = f.dueMode.value === 'event'; f.querySelector('.f-dlevent').style.display = on && ev ? '' : 'none'; f.querySelector('.f-dltime').style.display = ev ? 'none' : '';
    });
    f0.addEventListener('click', function (e) {
      var b = e.target.closest('[data-fav]'); if (!b) return;
      if (t.fav) delete t.fav; else t.fav = true;
      b.classList.toggle('on', !!t.fav); b.setAttribute('aria-pressed', !!t.fav); b.textContent = t.fav ? '★' : '☆';
    });
    wireType(f0, 'todo', t, o, isNew, read);
  }

  // "＋ Add existing task": pick open tasks to move into this project (tasks in another project say where they are now).
  function addTasksToProject(pid) {
    var p = S.state.projects[pid]; if (!p) return;
    var names = {}; live('projects').forEach(function (x) { names[x.id] = (x.emoji || '') + ' ' + x.name; });
    var open = live('todos').filter(function (t) { var c = (S.state.comps || {})[E.itemKey(S.state, t.id, now())]; return !t.test && t.project !== pid && !(c && !c.undone); })
      .concat(live('tasks').filter(function (t) { return !t.test && t.project !== pid; }))
      .sort(function (a, b) { return (a.project ? 1 : 0) - (b.project ? 1 : 0) || (a.title || '').localeCompare(b.title || ''); });
    var el = document.createElement('div'); el.className = 'modal-bg top-layer';
    el.innerHTML = '<form class="modal small"><h2>Add tasks to ' + esc(p.name) + '</h2>' + (open.length ? '<div class="pick-list">' + open.map(function (t) {
      return '<label class="check"><input type="checkbox" name="t" value="' + esc(t.id) + '"> ' + esc((t.emoji ? t.emoji + ' ' : '') + t.title) + (S.state.tasks[t.id] ? ' <small class="muted">🔁 habit</small>' : '') + (t.project && names[t.project] ? ' <small class="muted">(now in ' + esc(names[t.project]) + ')</small>' : '') + '</label>';
    }).join('') + '</div>' : '<p class="muted">No other open tasks.</p>') +
      '<div class="modal-actions"><span class="sp"></span><button type="button" class="btn ghost" data-no>Cancel</button>' + (open.length ? '<button class="btn primary">Add</button>' : '') + '</div></form>';
    document.body.appendChild(el);
    var f = el.querySelector('form');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var ids = [].slice.call(f.querySelectorAll('input[name=t]:checked')).map(function (x) { return x.value; }); el.remove();
      if (!ids.length) return;
      var patch = {}; ids.forEach(function (id) { var m = S.state.todos[id] ? 'todos' : 'tasks', c = JSON.parse(JSON.stringify(S.state[m][id])); c.project = pid; mergePatch(patch, E.opPut(m, c, by(), now())); });
      apply(patch); render(); toast('➕ ' + ids.length + ' task' + (ids.length > 1 ? 's' : '') + ' added to ' + p.name);
    });
    el.addEventListener('click', function (e) { if (e.target.closest('[data-no]') || e.target === el) el.remove(); });
  }
  function openProjectEditor(p) {
    var isNew = !p || !p.id;
    var t = Object.assign({ name: '', emoji: '🚀', color: COLORS[4], deadline: '' }, p || {});
    $modal.innerHTML = modalShell(isNew ? 'New project' : 'Edit project',
      '<label class="field">Name<input name="name" required maxlength="60" value="' + esc(t.name) + '" placeholder="e.g. Move apartments"></label>' +
      '<label class="field">Deadline <small>(optional)</small><input type="date" name="deadline" value="' + esc(t.deadline || '') + '"></label>' +
      '<div class="field">Progress bar<label class="check"><input type="radio" name="pmode" value="auto"' + (t.manual ? '' : ' checked') + '> From the tasks (done out of all)</label>' +
        '<label class="check"><input type="radio" name="pmode" value="manual"' + (t.manual ? ' checked' : '') + '> I set it myself</label>' +
        '<div class="f-prog"' + (t.manual ? '' : ' style="display:none"') + '><input type="range" name="progress" min="0" max="100" step="5" value="' + (+t.progress || 0) + '"> <b class="prog-v">' + (+t.progress || 0) + '%</b></div></div>' +
      (t.vault && isDev() ? '<p class="muted">🗂️ Linked to the vault project at ' + esc(t.vaultPath || '') + '.</p>' : '') + emojiField(t) + colorField(t), !isNew);
    var pf = $modal.querySelector('form');
    pf.addEventListener('change', function (e) { if (e.target.name === 'pmode') pf.querySelector('.f-prog').style.display = e.target.value === 'manual' ? '' : 'none'; });
    pf.addEventListener('input', function (e) { if (e.target.name === 'progress') pf.querySelector('.prog-v').textContent = e.target.value + '%'; });
    wire(t, function (fd) {
      t.name = fd.get('name').trim(); t.deadline = fd.get('deadline') || '';
      t.manual = fd.get('pmode') === 'manual'; t.progress = t.manual ? +fd.get('progress') || 0 : (t.progress || 0);
      var patch = E.opPut('projects', t, by(), now());
      apply(patch); closeModal(); toast(isNew ? '✨ Project added' : 'Saved');
      if (isNew) { S.project = Object.keys(patch.projects)[0]; render(); }
    }, function () {
      confirmBox('Delete project “' + t.name + '”?', 'Its tasks stay, without a project.' + (t.vault ? ' The vault project is not touched.' : ''), 'Delete', function () { apply(E.opDel('projects', t, by(), now())); S.project = ''; closeModal(); });
    });
  }

  // ---------- Note text: light Markdown <-> formatted blocks ----------
  // Stored text, one block per line: "# " heading, "## " subheading, "- " bullet, "1. " numbered, "- [ ] " / "- [x] " checklist.
  // Inline: **bold** *italic* ~~strike~~ ++underline++, "\" escapes a mark. Blocks are <div data-t="p|h1|h2|ul|ol|cl" data-c="1 if ticked">.
  var MD_TAG = { '**': 'b', '*': 'i', '~~': 's', '++': 'u' };
  function mdInline(s) {
    var toks = [], re = /\\([\s\S])|\*\*|~~|\+\+|\*/g, m, last = 0;
    while ((m = re.exec(s))) {
      if (m.index > last) toks.push({ text: s.slice(last, m.index) });
      toks.push(m[1] !== undefined ? { text: m[1] } : { mark: m[0] });
      last = re.lastIndex;
    }
    if (last < s.length) toks.push({ text: s.slice(last) });
    var count = {}; toks.forEach(function (t) { if (t.mark) count[t.mark] = (count[t.mark] || 0) + 1; });
    var seen = {}; toks.forEach(function (t) { if (t.mark) { seen[t.mark] = (seen[t.mark] || 0) + 1; if (count[t.mark] % 2 && seen[t.mark] === count[t.mark]) { t.text = t.mark; delete t.mark; } } });   // unpaired last mark: literal
    var out = '', stack = [];
    toks.forEach(function (t) {
      if (!t.mark) { out += esc(t.text); return; }
      var tag = MD_TAG[t.mark], i = stack.lastIndexOf(tag);
      if (i < 0) { stack.push(tag); out += '<' + tag + '>'; return; }
      var above = stack.splice(i);
      for (var k = above.length - 1; k >= 0; k--) out += '</' + above[k] + '>';
      above.slice(1).forEach(function (a) { stack.push(a); out += '<' + a + '>'; });
    });
    for (var k = stack.length - 1; k >= 0; k--) out += '</' + stack[k] + '>';
    return out;
  }
  var MAX_INDENT = 4;
  function mdLine(l) {
    var ind = /^\t*/.exec(l)[0].length, r = mdLineType(l.slice(ind)); r.i = Math.min(MAX_INDENT, ind); return r;
  }
  function mdLineType(l) {
    var m;
    if ((m = /^## (.*)$/.exec(l))) return { t: 'h2', s: m[1] };
    if ((m = /^# (.*)$/.exec(l))) return { t: 'h1', s: m[1] };
    if ((m = /^- \[([ xX])\](?: (.*))?$/.exec(l))) return { t: 'cl', c: m[1] !== ' ', s: m[2] || '' };
    if ((m = /^[-*] (.*)$/.exec(l))) return { t: 'ul', s: m[1] };
    if ((m = /^\d+\. (.*)$/.exec(l))) return { t: 'ol', s: m[1] };
    return { t: 'p', s: l };
  }
  // tick: note id when checklist lines can be ticked (pop-up).
  // Numbered lines count per indent level (a deeper line in between doesn't restart the count).
  function olCounter() { var counts = []; return function (t, lvl) { counts.length = lvl + 1; counts[lvl] = t === 'ol' ? (counts[lvl] || 0) + 1 : 0; return counts[lvl]; }; }
  function mdHtml(text, tick, act) {
    var num = olCounter();
    return String(text || '').split('\n').map(function (l, i) {
      var b = mdLine(l), inner = mdInline(b.s), n = num(b.t, b.i);
      return '<div data-t="' + b.t + '"' + (b.i ? ' data-i="' + b.i + '"' : '') + (b.t === 'ol' ? ' data-n="' + n + '"' : '') + (b.c ? ' data-c="1"' : '') + (tick && b.t === 'cl' ? ' data-a="' + (act || 'tickNote') + '" data-id="' + esc(tick) + '" data-k="' + i + '"' : '') + '>' + (inner || '<br>') + '</div>';
    }).join('');
  }
  function mdEsc(s) { return s.replace(/[\\*]/g, '\\$&').replace(/~~/g, '\\~\\~').replace(/\+\+/g, '\\+\\+'); }
  function mdFromInline(node) {
    var out = '';
    node.childNodes.forEach(function (c) {
      if (c.nodeType === 3) { out += mdEsc(c.data.replace(/\u200B/g, '').replace(/\u00a0/g, ' ')); return; }
      if (c.nodeType !== 1) return;
      var inner = mdFromInline(c), tag = c.nodeName.toLowerCase();
      if (!inner) return;
      var mk = { b: '**', strong: '**', i: '*', em: '*', u: '++', s: '~~', strike: '~~', del: '~~' }[tag];
      out += mk ? mk + inner + mk : inner;
    });
    return out;
  }
  function mdFromEditor(ed) {
    var num = olCounter(), lines = [];
    ed.childNodes.forEach(function (b) {
      if (b.nodeType !== 1) return;
      var t = b.dataset.t || 'p', s = mdFromInline(b).replace(/^\t+/, ''), lvl = +b.dataset.i || 0, n = num(t, lvl);
      if (t === 'p' && /^(#{1,2} |[-*] |\d+\. )/.test(s)) s = '\\' + s;
      lines.push('\t'.repeat(lvl) + ({ h1: '# ', h2: '## ', ul: '- ', ol: n + '. ', cl: b.dataset.c === '1' ? '- [x] ' : '- [ ] ' }[t] || '') + s);
    });
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    return lines.join('\n');
  }
  function noteTick(text, line) {
    var ls = String(text || '').split('\n');
    if (ls[line] && /^\t*- \[[ xX]\]/.test(ls[line])) ls[line] = ls[line].replace(/^(\t*)- \[([ xX])\]/, function (m, ind, c) { return ind + (c === ' ' ? '- [x]' : '- [ ]'); });
    return ls.join('\n');
  }

  // Plain text pasted into a note: read as Markdown (bullets, numbers, checklists, headings, **bold**…), indents of 4 spaces = one level.
  function plainToMd(t) {
    return String(t || '').replace(/\r/g, '').split('\n').map(function (l) {
      var m = /^((?:\t| {4}| {2}(?=[-*+] |\d+\. ))*)(.*)$/.exec(l), lvl = (m[1].match(/\t| {4}| {2}/g) || []).length, body = m[2];
      body = body.replace(/^#{3,6} /, '## ').replace(/^\+ /, '- ');
      return '\t'.repeat(Math.min(MAX_INDENT, lvl)) + body;
    }).join('\n').replace(/\n+$/, '');
  }
  // Formatted text from another app (web page, Google Docs, Word…): blocks, lists, checkboxes, headings, bold / italic / underline / strikethrough.
  function htmlToMd(html) {
    var doc; try { doc = new DOMParser().parseFromString(html, 'text/html'); } catch (e) { return ''; }
    var own = doc.body.querySelectorAll('div[data-t]');
    if (own.length) { var box0 = document.createElement('div'); own.forEach(function (d) { if (!d.parentElement.closest('[data-t]')) box0.appendChild(document.importNode(d, true)); }); return mdFromEditor(box0); }
    var blocks = [], cur = null, BLOCK = /^(p|div|h[1-6]|li|blockquote|pre|tr|section|article|header|footer|ul|ol|table|dl|dt|dd|figure|hr)$/;
    function open(t, lvl, c) { cur = { t: t, i: Math.min(MAX_INDENT, lvl), c: c, runs: [] }; blocks.push(cur); }
    function close() { cur = null; }
    function fmtOf(el, f) {
      var tag = el.nodeName.toLowerCase(), st = el.style || {}, fw = st.fontWeight, fs = st.fontStyle, td = (st.textDecoration || '') + ' ' + (st.textDecorationLine || '');
      f = Object.assign({}, f);
      if (/^(b|strong)$/.test(tag)) f.b = 1; if (/^(i|em)$/.test(tag)) f.i = 1; if (tag === 'u' || tag === 'ins') f.u = 1; if (/^(s|strike|del)$/.test(tag)) f.s = 1;
      if (/^h[1-6]$/.test(tag)) f.b = 0;
      if (fw) f.b = fw === 'bold' || fw === 'bolder' || +fw >= 600 ? 1 : 0;
      if (fs) f.i = fs === 'italic' || fs === 'oblique' ? 1 : 0;
      if (/underline/.test(td)) f.u = 1; if (/line-through/.test(td)) f.s = 1; if (/none/.test(td) && !/underline|line-through/.test(td)) { f.u = 0; f.s = 0; }
      return f;
    }
    function walk(n, f, lists) {
      if (n.nodeType === 3) {
        var tx = n.data.replace(/[\s\u00a0]+/g, ' ');
        if (!cur) { if (!tx.trim()) return; open('p', Math.max(0, lists.length - 1)); }
        if (!cur.runs.length) tx = tx.replace(/^ /, '');
        if (tx) cur.runs.push({ k: (f.b ? 'b' : '') + (f.i ? 'i' : '') + (f.u ? 'u' : '') + (f.s ? 's' : ''), s: tx });
        return;
      }
      if (n.nodeType !== 1) return;
      var tag = n.nodeName.toLowerCase();
      if (/^(script|style|head|meta|title|template|noscript)$/.test(tag)) return;
      if (tag === 'br') { var lv = cur ? cur.i : 0; open('p', lv); return; }
      if (tag === 'input' && /checkbox/i.test(n.type || '') && cur) { cur.t = 'cl'; cur.c = n.checked || n.hasAttribute('checked'); return; }
      var ff = fmtOf(n, f), isBlock = BLOCK.test(tag), L = lists;
      if (tag === 'ul' || tag === 'ol') L = lists.concat(tag);
      if (isBlock) {
        close();
        if (tag === 'li') {
          var lt = lists[lists.length - 1] || 'ul', chk = n.getAttribute('data-task') != null || /task-list-item/.test(n.className || '');
          open(lt, Math.max(0, lists.length - 1));
          if (chk) { cur.t = 'cl'; cur.c = /^[xX]$/.test(n.getAttribute('data-task') || '') || !!n.querySelector('input[type=checkbox][checked]'); }
        } else if (/^h1$/.test(tag)) open('h1', 0); else if (/^h[2-6]$/.test(tag)) open('h2', 0);
      }
      n.childNodes.forEach(function (c) {
        if (isBlock && tag === 'li' && c.nodeType === 1 && /^(ul|ol)$/i.test(c.nodeName)) { walk(c, ff, L); return; }
        if (isBlock && !cur && c.nodeType === 3 && c.data.trim() && tag !== 'li') open('p', Math.max(0, lists.length - 1));
        walk(c, ff, L);
      });
      if (isBlock) close();
    }
    walk(doc.body, {}, []);
    var box = document.createElement('div');
    blocks.forEach(function (bk) {
      var d = document.createElement('div'); d.dataset.t = bk.t; if (bk.i) d.dataset.i = bk.i; if (bk.t === 'cl' && bk.c) d.dataset.c = '1';
      var runs = []; bk.runs.forEach(function (r) { var p = runs[runs.length - 1]; if (p && p.k === r.k) p.s += r.s; else runs.push({ k: r.k, s: r.s }); });
      if (runs.length) runs[runs.length - 1].s = runs[runs.length - 1].s.replace(/ $/, '');
      runs.forEach(function (r) {
        var node = document.createTextNode(r.s);
        ['s', 'u', 'i', 'b'].forEach(function (k) { if (r.k.indexOf(k) >= 0) { var w = document.createElement(k); w.appendChild(node); node = w; } });
        d.appendChild(node);
      });
      if (!d.textContent.trim() && bk.t === 'p') { if (box.lastChild && !box.lastChild.textContent.trim()) return; }
      box.appendChild(d);
    });
    while (box.firstChild && !box.firstChild.textContent.trim()) box.removeChild(box.firstChild);
    return mdFromEditor(box);
  }

  var IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || '');
  // [what it does, icon, name, its keys]
  var K_MOD = IS_MAC ? '⌘' : 'Ctrl', K_SH = IS_MAC ? '⇧' : 'Shift';
  var RTE_TOOLS = [['bold', '<b>B</b>', 'Bold', K_MOD + '|B'], ['italic', '<i>I</i>', 'Italic', K_MOD + '|I'], ['underline', '<u>U</u>', 'Underline', K_MOD + '|U'], ['strikeThrough', '<s>S</s>', 'Strikethrough', IS_MAC ? '⌘|⇧|X' : 'Alt|Shift|5'],
    ['|'], ['ul', '•', 'Bullets', K_MOD + '|' + K_SH + '|8'], ['ol', '1.', 'Numbered', K_MOD + '|' + K_SH + '|7'], ['cl', '☑', 'Checklist', K_MOD + '|' + K_SH + '|9'], ['h1', 'H', 'Heading', IS_MAC ? '⌘|⌥|1' : 'Ctrl|Alt|1'], ['|'], ['outdent', '⇤', 'Move left', 'Shift|Tab'], ['indent', '⇥', 'Move right', 'Tab']];
  // Groups of small tasks (user, 2026-12-24): where the types of line are for a text.
  var CX_TOOLS = '<button type="button" class="rte-b cx-gb" data-grp="split">Split+</button><button type="button" class="rte-b cx-gb" data-grp="merge">Merge−</button><button type="button" class="rte-b cx-gb cx-view" data-grp="view"><i></i></button>';
  // small: for small tasks, which are all the same type of line: the middle buttons go (user, 2026-12-24).
  function rteBar(small) { return '<div class="rte-bar' + (small ? ' cx-bar' : '') + '">' + (small ? RTE_TOOLS.slice(0, 5).concat([['grp'], ['|']], RTE_TOOLS.slice(-2)) : RTE_TOOLS).map(function (t) { return t[0] === 'grp' ? CX_TOOLS : t[0] === '|' ? '<i class="rte-sep"></i>' : '<button type="button" class="rte-b" data-fmt="' + t[0] + '" data-tip="' + esc(t[2]) + '" data-keys="' + esc(t[3]) + '">' + t[1] + '</button>'; }).join('') + '</div>'; }
  function rteField(text, label, ph) {
    return '<div class="field">' + (label || 'Note') + rteBar() + rteBox(text, ph) + '</div>';
  }
  function evPad(h) { return '<div class="pad ev-pad"><div class="pad-in">' + h + '</div></div>'; }
  function rteBox(text, ph) {
    return '<div class="rte md" contenteditable="true" spellcheck="true" data-ph="' + esc(ph || 'e.g. Reply to João about Saturday') + '">' + (text ? mdHtml(text) : '<div data-t="p"><br></div>') + '</div>';
  }
  // The notepad (0.9.4): the formatting buttons beside the sheet. head: what stands above the line (a note's title); more: what else the sheet can hold.
  function notePad(c, head, md, label, ph, more) {
    return '<div class="ne' + (head ? '' : ' bare') + '">' + rteBar() + (more ? rteBar(true) : '') + '<div class="pad" style="--c:' + esc(c) + '"><div class="pad-in">' + head +
      '<div class="rte md" contenteditable="true" spellcheck="true" role="textbox" aria-multiline="true" aria-label="' + label + '" data-ph="' + esc(ph) + '">' + (md ? mdHtml(md) : '<div data-t="p"><br></div>') + '</div>' + more + '</div></div></div>';
  }
  function wireRte(ed, bar) {
    try { document.execCommand('styleWithCSS', false, false); } catch (e) {}
    var LIST = { ul: 1, ol: 1, cl: 1 };
    function sel() { var s = window.getSelection(); return s.rangeCount && ed.contains(s.getRangeAt(0).startContainer) ? s.getRangeAt(0) : null; }
    function blockOf(n) { while (n && n.parentNode !== ed) { if (n === ed) return null; n = n.parentNode; } return n && n.nodeType === 1 ? n : null; }
    function caretAt(node, off) { var r = document.createRange(); r.setStart(node, off); r.collapse(true); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }
    function fill(b) { if (!b.textContent.replace(/\u200B/g, '') && !b.querySelector('br')) b.innerHTML = '<br>'; }
    // Own undo / redo: the browser's own history misses Tab, Enter and pastes (they change the page directly),
    // so every change goes through here. Typing groups into one step until a pause or a switch between typing and deleting.
    var hist = [], fut = [], lastType = 0, lastKind = '';
    function posOf(node, off) {
      var b = blockOf(node); if (!b) return null;
      var x = document.createRange(); x.setStart(b, 0); try { x.setEnd(node, off); } catch (e) { return null; }
      return { b: Array.prototype.indexOf.call(ed.children, b), o: x.toString().length };
    }
    function nodeAt(p) {
      var b = ed.children[p.b] || ed.lastElementChild; if (!b) return [ed, 0];
      var w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT), tx, k = p.o;
      while ((tx = w.nextNode())) { if (k <= tx.data.length) return [tx, k]; k -= tx.data.length; }
      return [b, b.childNodes.length];
    }
    function snap() { var r = sel(); return { h: ed.innerHTML, a: r && posOf(r.startContainer, r.startOffset), z: r && posOf(r.endContainer, r.endOffset) }; }
    function restore(st) {
      ed.innerHTML = st.h;
      if (st.a) { var A = nodeAt(st.a), Z = st.z ? nodeAt(st.z) : A, r = document.createRange(); r.setStart(A[0], A[1]); try { r.setEnd(Z[0], Z[1]); } catch (e) { r.collapse(true); } var ws = window.getSelection(); ws.removeAllRanges(); ws.addRange(r); }
      blank(); paintBar(); lastType = 0;
    }
    function save() { var st = snap(); lastType = 0; if (hist.length && hist[hist.length - 1].h === st.h) return; hist.push(st); if (hist.length > 300) hist.shift(); fut = []; }
    function undo() { var cur = snap(); while (hist.length && hist[hist.length - 1].h === cur.h) hist.pop(); if (!hist.length) return; fut.push(cur); restore(hist.pop()); }
    function redo() { if (!fut.length) return; hist.push(snap()); restore(fut.pop()); }
    function setType(b, t, ticked) { b.dataset.t = t; if (t === 'cl') b.dataset.c = ticked ? '1' : '0'; else delete b.dataset.c; }
    function before(r, b) { var x = document.createRange(); x.setStart(b, 0); x.setEnd(r.startContainer, r.startOffset); return x; }
    function normalize() {
      var s = window.getSelection(), an = s.anchorNode, ao = s.anchorOffset, run = null, moved = false;
      Array.prototype.slice.call(ed.childNodes).forEach(function (c) {
        if (c.nodeType === 1 && c.nodeName === 'DIV') { run = null; if (!c.dataset.t) c.dataset.t = 'p'; return; }
        if (c.nodeType === 3 && !c.data.trim() && !run) { if (!c.data) ed.removeChild(c); return; }
        if (!run) { run = document.createElement('div'); run.dataset.t = 'p'; ed.insertBefore(run, c); }
        run.appendChild(c); moved = true;
      });
      if (!ed.firstElementChild) { ed.innerHTML = '<div data-t="p"><br></div>'; caretAt(ed.firstChild, 0); }
      blank();
      ed.querySelectorAll('[style]').forEach(function (x) { x.removeAttribute('style'); });
      if (moved && an && ed.contains(an)) try { caretAt(an, ao); } catch (e) {}
    }
    function blank() { var f = ed.firstElementChild; ed.classList.toggle('blank', ed.children.length === 1 && f.dataset.t === 'p' && !f.textContent.replace(/\u200B/g, '')); }
    function blocksInSel(r) {
      var a = blockOf(r.startContainer), z = blockOf(r.endContainer), out = [];
      if (!a) return out;
      for (var b = a; b; b = b.nextElementSibling) { out.push(b); if (b === z || !z) break; }
      return out;
    }
    function block(t) {
      var r = sel(); if (!r) { ed.focus(); r = sel(); if (!r) return; }
      save();
      var bs = blocksInSel(r), all = bs.every(function (b) { return b.dataset.t === t; });
      bs.forEach(function (b) { setType(b, all ? 'p' : t); });
      renumber(); paintBar();
    }
    function renumber() { var num = olCounter(); Array.prototype.forEach.call(ed.children, function (b) { var n = num(b.dataset.t, +b.dataset.i || 0); if (b.dataset.t === 'ol') b.dataset.n = n; else delete b.dataset.n; }); }
    function setIndent(b, lvl) { lvl = Math.max(0, Math.min(MAX_INDENT, lvl)); if (lvl) b.dataset.i = lvl; else delete b.dataset.i; }
    function indent(dir) {
      var r = sel(); if (!r) { ed.focus(); r = sel(); if (!r) return; }
      save();
      blocksInSel(r).forEach(function (b) { setIndent(b, (+b.dataset.i || 0) + dir); });
      renumber();
    }
    function fmt(cmd) {
      if (cmd === 'indent' || cmd === 'outdent') return indent(cmd === 'indent' ? 1 : -1);
      if (LIST[cmd] || cmd === 'h1' || cmd === 'h2' || cmd === 'p') return block(cmd === 'p' ? 'p' : cmd);
      save(); document.execCommand(cmd, false, null); normalize(); paintBar();
    }
    function enter(noSave) {
      var r = sel(); if (!r) return;
      if (!noSave) save();
      if (!r.collapsed) r.deleteContents();
      normalize(); r = sel(); if (!r) return;
      var b = blockOf(r.startContainer); if (!b) return;
      var t = b.dataset.t || 'p';
      if (LIST[t] && !b.textContent.replace(/\u200B/g, '').trim()) {   // Enter on an empty list line: move it left, then end the list
        if (+b.dataset.i) setIndent(b, +b.dataset.i - 1); else setType(b, 'p');
        renumber(); paintBar(); return;
      }
      var x = document.createRange(); x.setStart(r.startContainer, r.startOffset); x.setEnd(b, b.childNodes.length);
      var frag = x.extractContents(), nb = document.createElement('div');
      setType(nb, t === 'h1' || t === 'h2' ? 'p' : t, false); setIndent(nb, +b.dataset.i || 0);
      nb.appendChild(frag);
      if (!nb.textContent.replace(/\u200B/g, '')) nb.innerHTML = '<br>';
      fill(b); b.parentNode.insertBefore(nb, b.nextSibling);
      var first = nb.firstChild; while (first && first.nodeType === 1 && first.firstChild && first.nodeName !== 'BR') first = first.firstChild;
      caretAt(first && first.nodeType === 3 ? first : nb, 0);
      nb.scrollIntoView({ block: 'nearest' });
      renumber(); paintBar();
    }
    // Typing marks: "- " "* " bullet, "1. " numbered, "[] " "[ ] " "- [ " checklist ("[x] " ticked), "# " "## " heading; **b** *i* ~~s~~ ++u++.
    // added: how many characters the last input put just before the caret (keyboards may insert whole words at once).
    var BLOCK_MARKS = [[/^[-*] /, 'ul'], [/^\d+\. /, 'ol'], [/^\[[xX]\] /, 'cl', 1], [/^(\[\] |\[ \] |\[ )/, 'cl'], [/^## /, 'h2'], [/^# /, 'h1']];
    var UL_MARKS = [[/^\[[xX]\] /, 'cl', 1], [/^(\[\] |\[ \] |\[ )/, 'cl']];
    var INLINE_MARKS = [[/\*\*([^*\s](?:[^*]*[^*\s])?)\*\*/g, 'b'], [/~~([^~]+)~~/g, 's'], [/\+\+([^+]+)\+\+/g, 'u'], [/(^|[^*\\])\*([^*\s](?:[^*]*[^*\s])?)\*(?!\*)/g, 'i']];
    function marks(added) {
      var r = sel(); if (!r || !r.collapsed) return;
      var b = blockOf(r.startContainer); if (!b) return;
      added = Math.max(1, added || 1);
      var t = b.dataset.t || 'p', pre = before(r, b).toString().replace(/\u00a0/g, ' ').replace(/\u200B/g, '');
      if (t === 'cl' && b.dataset.fresh && /^\] ?/.test(pre)) {   // "- [ ] ": the "] " after the box already made
        if (/^\] /.test(pre)) { delete b.dataset.fresh; cut(b, 2); }
        return;
      }
      var list = t === 'p' ? BLOCK_MARKS : t === 'ul' ? UL_MARKS : t === 'h1' ? [[/^# /, 'h2']] : [];
      for (var i = 0; i < list.length; i++) {
        var m = list[i][0].exec(pre);
        if (m && pre.length - added < m[0].length) {   // the mark was just typed
          setType(b, list[i][1], list[i][2]); cut(b, m[0].length);
          if (list[i][1] === 'cl' && !list[i][2]) b.dataset.fresh = '1'; else delete b.dataset.fresh;
          if (list[i][1] === 'cl' && b.dataset.fresh && /^\] /.test(before(sel(), b).toString())) { delete b.dataset.fresh; cut(b, 2); }
          paintBar(); return marks(added - m[0].length);
        }
      }
      if (b.dataset.fresh && pre.length > 1) delete b.dataset.fresh;
      r = sel(); var n = r.startContainer, off = r.startOffset;
      if (n.nodeType !== 3) return;
      var s = n.data.slice(0, off), from = Math.max(0, off - added - 4), best = null;
      INLINE_MARKS.forEach(function (im) {
        im[0].lastIndex = 0; var m;
        while ((m = im[0].exec(s))) {
          var lead = im[1] === 'i' ? m[1].length : 0, start = m.index + lead, end = m.index + m[0].length;
          if (end > from && (!best || end < best.end)) best = { start: start, end: end, inner: im[1] === 'i' ? m[2] : m[1], tag: im[1] };
        }
      });
      if (!best) return;
      var x = document.createRange(); x.setStart(n, best.start); x.setEnd(n, best.end);
      var tail = document.createRange(); tail.setStart(n, best.end); tail.setEnd(n, off);
      var rest = tail.toString(); tail.deleteContents(); x.deleteContents();
      var el = document.createElement(best.tag); el.textContent = best.inner;
      x.insertNode(el);
      var after = document.createTextNode(rest || '\u200B'); el.parentNode.insertBefore(after, el.nextSibling);
      caretAt(after, after.data.length); paintBar();
      if (rest) marks(rest.length);
    }
    // Deletes the first n characters of block b (the typed mark); the caret stays where it was.
    function cut(b, n) {
      var r = sel(), keep = r ? Math.max(0, before(r, b).toString().length - n) : 0;
      var w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT), tx, left = n;
      while (left > 0 && (tx = w.nextNode())) { var k = Math.min(left, tx.data.length); tx.deleteData(0, k); left -= k; }
      if (!b.textContent) { b.innerHTML = '<br>'; caretAt(b, 0); return; }
      w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      while ((tx = w.nextNode())) { if (keep <= tx.data.length) return caretAt(tx, keep); keep -= tx.data.length; }
      caretAt(b, b.childNodes.length);
    }
    function paintBar() {
      if (!ed.isConnected) { document.removeEventListener('selectionchange', paintBar); return; }
      var r = sel(), b = r && blockOf(r.startContainer), t = b ? b.dataset.t : '';
      bar.querySelectorAll('[data-fmt]').forEach(function (x) {
        var k = x.dataset.fmt, on = false;
        if (LIST[k] || k === 'h1') on = t === k || (k === 'h1' && t === 'h2');
        else if (r && k !== 'indent' && k !== 'outdent') try { on = document.queryCommandState(k); } catch (e) {}
        x.classList.toggle('on', on);
      });
    }
    bar.addEventListener('mousedown', function (e) { if (e.target.closest('[data-fmt]')) e.preventDefault(); });   // keep the caret in the note
    bar.addEventListener('click', function (e) {
      var x = e.target.closest('[data-fmt]'); if (!x) return;
      e.preventDefault(); if (!sel()) { ed.focus(); var last = ed.lastElementChild; if (last) caretAt(last, last.childNodes.length); }
      var k = x.dataset.fmt;
      if (k === 'h1') { var cb = blockOf((sel() || {}).startContainer), ct = cb ? cb.dataset.t : ''; k = ct === 'h1' ? 'h2' : ct === 'h2' ? 'p' : 'h1'; }   // H cycles: heading → subheading → normal
      fmt(k);
    });
    ed.addEventListener('beforeinput', function (e) {
      var ly = topLayer(); if (ly && !ly.contains(ed)) { e.preventDefault(); return; }   // a question is open on top (the Mac menu's Undo still comes here)
      if (e.inputType === 'historyUndo') { e.preventDefault(); undo(); return; }
      if (e.inputType === 'historyRedo') { e.preventDefault(); redo(); return; }
      if (e.inputType !== 'insertParagraph' && e.inputType !== 'insertLineBreak' && e.inputType !== 'insertFromPaste') {
        var kind = /^delete/.test(e.inputType) ? 'del' : 'ins', t0 = Date.now();
        if (t0 - lastType > 1000 || kind !== lastKind || /^(format|insertReplacementText|deleteBy)/.test(e.inputType)) save();
        lastType = t0; lastKind = kind;
      }
      if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') { e.preventDefault(); enter(); return; }
      if (e.inputType === 'deleteContentBackward') {
        var r = sel(); if (!r || !r.collapsed) return;
        var b = blockOf(r.startContainer);
        if (b && !before(r, b).toString().replace(/\u200B/g, '')) {
          if (b.dataset.t !== 'p') { e.preventDefault(); setType(b, 'p'); delete b.dataset.fresh; renumber(); paintBar(); }
          else if (+b.dataset.i) { e.preventDefault(); setIndent(b, +b.dataset.i - 1); }
        }
      }
    });
    ed.addEventListener('input', function (e) { normalize(); renumber(); if (!e.isComposing && /^insert/.test(e.inputType || 'insert') && e.inputType !== 'insertFromPaste') marks(e.data ? e.data.length : 1); });
    ed.addEventListener('compositionend', function (e) { var k = e.data ? e.data.length : 1; setTimeout(function () { marks(k); }, 0); });
    ed.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); enter(); return; }
      var zk = (e.ctrlKey || e.metaKey) && !e.altKey ? e.code : '';
      if (zk === 'KeyZ' && !e.shiftKey) { e.preventDefault(); undo(); return; }
      if ((zk === 'KeyZ' && e.shiftKey) || (zk === 'KeyY' && !e.shiftKey)) { e.preventDefault(); redo(); return; }
      if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); indent(e.shiftKey ? -1 : 1); return; }
      var mod = e.ctrlKey || e.metaKey, c = e.code, cmd = null;
      if (mod && !e.shiftKey && !e.altKey) cmd = { KeyB: 'bold', KeyI: 'italic', KeyU: 'underline' }[c];
      else if (mod && e.shiftKey && !e.altKey) cmd = { Digit8: 'ul', Digit7: 'ol', Digit9: 'cl', KeyX: 'strikeThrough' }[c];
      else if (mod && e.altKey && !e.shiftKey) cmd = { Digit1: 'h1', Digit2: 'h2', Digit0: 'p' }[c];
      else if (!mod && e.altKey && e.shiftKey && c === 'Digit5') cmd = 'strikeThrough';
      if (cmd) { e.preventDefault(); fmt(cmd); }
    });
    // Copy / cut / paste keep the formatting: Scaffold's own format inside Scaffold, formatted HTML from other apps,
    // and plain text read as Markdown (Obsidian copies its notes that way). A paste is one undo step.
    function selMd(r) {
      var a = blockOf(r.startContainer), z = blockOf(r.endContainer), box = document.createElement('div');
      if (!a || !z) return '';
      if (a === z) {
        var whole = !before(r, a).toString().replace(/\u200B/g, '') && r.toString().length >= a.textContent.replace(/\u200B/g, '').length;
        var d = document.createElement('div'); d.dataset.t = whole ? a.dataset.t || 'p' : 'p';
        if (whole && a.dataset.i) d.dataset.i = a.dataset.i; if (whole && a.dataset.c) d.dataset.c = a.dataset.c;
        d.appendChild(r.cloneContents()); box.appendChild(d);
      } else box.appendChild(r.cloneContents());
      return mdFromEditor(box);
    }
    function toClip(e) {
      var r = sel(), cd = e.clipboardData; if (!r || r.collapsed || !cd) return false;
      var md = selMd(r); e.preventDefault();
      cd.setData('text/plain', E.plainNote(md)); cd.setData('text/html', mdHtml(md));
      try { cd.setData('application/x-scaffold-md', md); } catch (x) {}
      return true;
    }
    ed.addEventListener('copy', function (e) { toClip(e); });
    ed.addEventListener('cut', function (e) { if (!toClip(e)) return; save(); sel().deleteContents(); normalize(); renumber(); blank(); paintBar(); lastType = 0; });
    function insertMd(md) {
      var r = sel(); if (!r) { ed.focus(); r = sel(); if (!r) return; }
      save();
      if (!r.collapsed) { r.deleteContents(); normalize(); r = sel(); if (!r) return; }
      var b = blockOf(r.startContainer); if (!b) return;
      var box = document.createElement('div'); box.innerHTML = mdHtml(md);
      var nbs = Array.prototype.slice.call(box.children); if (!nbs.length) return;
      var x = document.createRange(); x.setStart(r.startContainer, r.startOffset); x.setEnd(b, b.childNodes.length);
      var tail = x.extractContents(), first = nbs[0], empty = !b.textContent.replace(/\u200B/g, '');
      if (empty) { b.innerHTML = ''; if (nbs.length > 1 || first.dataset.t !== 'p') { setType(b, first.dataset.t, first.dataset.c === '1'); setIndent(b, +first.dataset.i || 0); } }
      while (first.firstChild) { if (first.firstChild.nodeName === 'BR') first.removeChild(first.firstChild); else b.appendChild(first.firstChild); }
      var last = b, ref = b.nextSibling;
      for (var i = 1; i < nbs.length; i++) { ed.insertBefore(nbs[i], ref); last = nbs[i]; }
      if (last !== b && !last.textContent) last.innerHTML = '';
      var mark = document.createTextNode('\u200B'); last.appendChild(mark); last.appendChild(tail);
      if (last.lastChild && last.lastChild.nodeName === 'BR' && last.textContent.replace(/\u200B/g, '')) last.removeChild(last.lastChild);
      fill(b); fill(last); caretAt(mark, 1);
      renumber(); normalize(); blank(); paintBar(); lastType = 0;
      mark.parentNode && mark.scrollIntoView && last.scrollIntoView({ block: 'nearest' });
    }
    ed.addEventListener('paste', function (e) {
      e.preventDefault();
      var cd = e.clipboardData || window.clipboardData; if (!cd) return;
      var md = '';
      try { md = cd.getData('application/x-scaffold-md') || ''; } catch (x) {}
      if (!md) { var h = cd.getData('text/html'); if (h) md = htmlToMd(h); }
      if (!md) md = plainToMd(cd.getData('text/plain') || '');
      if (md) insertMd(md);
    });
    // Tick a checklist box in the editor by tapping it.
    ed.addEventListener('click', function (e) {
      var b = blockOf(e.target);
      if (b && b.dataset.t === 'cl' && e.clientX - b.getBoundingClientRect().left < 26) { save(); b.dataset.c = b.dataset.c === '1' ? '0' : '1'; e.preventDefault(); }
    });
    document.addEventListener('selectionchange', paintBar);
    blank();
    return { value: function () { return mdFromEditor(ed); }, set: function (md) { ed.innerHTML = md ? mdHtml(md) : '<div data-t="p"><br></div>'; } };
  }

  // Keeps an editor inside the part of the screen the on-screen keyboard leaves free (class kb: little height is left).
  function fitKeyboard(bg) {
    var vv = window.visualViewport, m = bg.querySelector('.modal'); if (!vv) return;
    var fit = function () {
      if (!bg.isConnected) { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); return; }
      if (vv.scale > 1.05) return;   // zoomed in with two fingers
      bg.style.top = vv.offsetTop + 'px'; bg.style.bottom = 'auto'; bg.style.height = vv.height + 'px'; bg.style.setProperty('--vh', vv.height + 'px');
      var kb = vv.height < 520, ed = document.activeElement; m.classList.toggle('kb', kb);
      if (kb && ed && ed.closest && ed.closest('.pad')) m.querySelector('.ne').scrollTop = 0;   // the pad and its buttons stay in view
    };
    vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
    m.addEventListener('focusin', function () { setTimeout(fit, 50); }); fit();
  }
  function lum(c) { var v = [1, 3, 5].map(function (i) { var x = parseInt(c.substr(i, 2), 16) / 255; return x <= .03928 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4); }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }
  function darkInk(c) { return lum(c) < .12; }   // lighter lines, or they vanish on the paper
  function openNoteEditor(n) {
    var isNew = !n || !n.id;
    var t = Object.assign({ text: '', every: 60, hold: 5, from: '08:00', to: '23:00', days: [], color: COLORS[6], active: true }, n || {});
    var unit = t.every % 1440 === 0 ? 1440 : t.every % 60 === 0 ? 60 : 1;
    // The notepad (user, 2026-12-23): formatting | pad | settings. Phones and narrow windows: the settings go below.
    $modal.innerHTML = modalShell(isNew ? 'New note' : 'Edit note', notePad(noteShown(t), '<input name="title" class="pad-t" maxlength="80" placeholder="Title (optional)" data-tip="Without a title, the first line is used" aria-label="Title (optional)" value="' + esc(t.title || '') + '">', t.text, 'Note', 'e.g. Reply to João about Saturday', '').replace(/<\/div>$/, '') +
      '<div class="ne-set"><div class="field">Color<div data-ncolor-grid></div><div class="cg-foot"><button type="button" class="btn sm" data-ncolor-more>＋ New</button><button type="button" class="btn sm" data-ncolor-edit>Edit colors</button></div></div>' +
      '<div class="field">Pop up every<div class="pair"><input type="number" name="n" min="1" max="999" value="' + (t.every / unit) + '"><select name="unit"><option value="1"' + sel(1, unit) + '>minutes</option><option value="60"' + sel(60, unit) + '>hours</option><option value="1440"' + sel(1440, unit) + '>days</option></select></div></div>' +
      '<div class="field">Active days <small>(none selected = every day)</small><div class="day-row">' + DAYS.map(function (d, i) { return '<button type="button" class="dp' + ((t.days || []).indexOf(i) >= 0 ? ' on' : '') + '" data-day="' + i + '">' + d + '</button>'; }).join('') + '</div></div>' +
      '<div class="field">Only between' + winPair(t, 'from', 'to', t.from || '00:00', t.to || '24:00', 'and', ['08:00', '23:00']) + '</div>' +
      '<label class="field ne-hold">Can\'t dismiss for the first (seconds)<input type="number" name="hold" min="0" max="600" value="' + esc(t.hold) + '"></label>' +
      '<label class="check"><input type="checkbox" name="active"' + (t.active !== false ? ' checked' : '') + '> Active</label></div></div>', !isNew);
    var rte = wireRte($modal.querySelector('.rte'), $modal.querySelector('.rte-bar')), pad = $modal.querySelector('.pad');
    $modal.querySelector('.modal').classList.add('note-ed'); fitKeyboard($modal.querySelector('.modal-bg'));
    var tint = function () { var c = noteShown(t); pad.style.setProperty('--c', c); pad.classList.toggle('dark', darkInk(c)); };
    startNoteColors();
    var recolored = function (hex, to) { if (noteColor(t) === hex) t.color = to; };
    var grid = colorGrid($modal.querySelector('[data-ncolor-grid]'), { pal: NOTE_PAL, cur: function () { return noteColor(t); }, recolored: recolored, pick: function (k) { t.color = k; }, drawn: tint });
    $modal.querySelector('[data-ncolor-more]').addEventListener('click', function () { pickColor(noteShown(t), function (c) { c = notePale(c); t.color = c; saveColor(c, NOTE_PAL); grid.open(); }); });
    $modal.querySelector('[data-ncolor-edit]').addEventListener('click', function () { colorManager({ pal: NOTE_PAL, recolored: recolored, changed: grid.draw }); });
    wire(t, function (fd) {
      var text = rte.value();
      if (!E.plainNote(text).trim()) return toast('Write the note first');
      var every = Math.max(1, (+fd.get('n') || 1) * (+fd.get('unit') || 1));
      if (every !== t.every || isNew || (fd.get('active') && t.active === false)) t.anchor = now();
      var nt = String(fd.get('title') || '').trim(); if (nt) t.title = nt; else delete t.title;
      t.text = text; t.every = every; t.hold = Math.max(0, +fd.get('hold') || 0);
      winRead(document.getElementById('editor'), t, 'from', 'to', ['00:00', '24:00']); t.active = !!fd.get('active');
      if (!t.days || t.days.length === 7) t.days = [];
      var np = E.opPut('notes', t, by(), now()); apply(np); if (isNew) made('notes', Object.keys(np.notes)[0]); else closeModal(); toast(isNew ? '📌 Note added' : 'Saved');
    }, function () { confirmBox('Delete this note?', 'It stops popping up on every device.', 'Delete', function () { apply(E.opDel('notes', t, by(), now())); closeModal(); }); });
  }

  // "This event / This and following events / All events", like Google. ruleChanged: a new repeat rule can't apply to one occurrence.
  function scopeBox(title, ruleChanged, fn, onCancel, del) {
    var el = document.createElement('div'), opts = (ruleChanged ? [] : [['one', 'This event']]).concat([['following', 'This and following events'], ['all', 'All events']]);
    el.className = 'modal-bg top-layer';
    el.innerHTML = '<div class="modal small"><h2>' + esc(title) + '</h2><div class="scope-list">' + opts.map(function (o, i) {
      return '<label class="check"><input type="radio" name="scope" value="' + o[0] + '"' + (i === 0 ? ' checked' : '') + '> ' + o[1] + '</label>'; }).join('') + '</div>' +
      '<div class="modal-actions"><span class="sp"></span><button class="btn ghost" data-no>Cancel</button><button class="btn ' + (del ? 'danger' : 'primary') + '" data-yes' + (del ? ' data-held' : '') + '>' + (del ? 'Delete' : 'OK') + '</button></div></div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      if (e.target.closest('[data-yes]')) { var v = el.querySelector('input[name=scope]:checked').value; el.remove(); fn(v); }
      else if (e.target.closest('[data-no]') || e.target === el) { el.remove(); if (onCancel) onCancel(); }
    });
  }

  // Show / hide each Google calendar (on every device).
  function openCalendars() {
    $modal.innerHTML = '<div class="modal-bg"><form class="modal" id="editor"><div class="sec-head"><h2>Calendars</h2><button type="button" class="x" data-close>✕</button></div>' +
      '<div class="cs cs-modal">' + calGroups(gcals(), true) + '</div>' +
      '<p class="muted">Hiding a calendar hides it on every device. It stays in Google.</p><div class="modal-actions"><span class="sp"></span><button type="button" class="btn primary" data-close>Done</button></div></form></div>';
    S.modalOpen = true; S.calSheet = true;
    var f = document.getElementById('editor');
    f.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) { S.calSheet = false; closeModal(); } });
  }

  function calRefresh() { if (S.calSheet && S.modalOpen) { var b = $modal.querySelector('.cs-modal'); if (b) b.innerHTML = calGroups(gcals(), true); } else paint(shell()); }
  // The ⋮ menu of one calendar, like Google's: Display this only, rename, colors, delete / unsubscribe.
  function calMenu(id, anchor) {
    closeCalMenu();
    var c = gcals().filter(function (x) { return x.id === id; })[0]; if (!c) return;
    var own = calOwned(c), cur = (c.color || '').toLowerCase();
    var m = document.createElement('div'); m.className = 'cal-menu'; m.id = 'cal-menu';
    m.innerHTML = '<b class="cm-t">' + esc(c.name) + '</b>' +
      '<button type="button" data-cm="only">👁️ Display this only</button>' +
      (own ? '<button type="button" data-cm="rename">✏️ Rename</button>' : '') +
      '<div class="cm-pal">' + CAL_PAL.map(function (k) { return '<button type="button" class="cm-sw' + (k === cur || CAL_COLORS[k] === cur ? ' on' : '') + '" data-cmc="' + k + '" style="background:' + CAL_COLORS[k] + '"></button>'; }).join('') + '</div>' +
      (own ? (c.primary ? '' : '<button type="button" class="cm-danger" data-cm="delete">🗑️ Delete</button>') : '<button type="button" class="cm-danger" data-cm="unsub">➖ Unsubscribe</button>');
    document.body.appendChild(m);
    var r = anchor.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + 'px';
    m.style.top = Math.max(8, Math.min(window.innerHeight - h - 8, r.bottom + 4)) + 'px';
    m.addEventListener('click', function (e) {
      e.stopPropagation();
      var b = e.target.closest('button'); if (!b) return;
      var a = b.getAttribute('data-cm'), col = b.getAttribute('data-cmc');
      closeCalMenu();
      if (col) { calOp('color', { cal: id, color: col }); calRefresh(); return; }
      if (a === 'only') {
        var p = { marks: {} };
        gcals().forEach(function (x) { Object.assign(p.marks, E.opPut('marks', { id: 'cal:' + x.id, hidden: x.id !== id }, by(), now()).marks); });
        applyNow(p); calRefresh(); return;
      }
      if (a === 'rename') return promptBox('Rename calendar', 'Name', c.name, 'Save', function (v) { if (v && v !== c.name) { calOp('rename', { cal: id, name: v }); calRefresh(); } });
      if (a === 'delete') return confirmBox('Delete “' + c.name + '”?', 'The calendar and all its events are deleted from Google, for good.', 'Delete', function () { calOp('delete', { cal: id }); calRefresh(); toast('🗑️ Deleting it from Google…'); }, true);
      if (a === 'unsub') return confirmBox('Unsubscribe from “' + c.name + '”?', 'It leaves your list in Google too. The calendar itself stays with its owner.', 'Unsubscribe', function () { calOp('unsub', { cal: id }); calRefresh(); }, true);
    });
    setTimeout(function () { document.addEventListener('click', outsideCalMenu, true); }, 0);
  }
  function outsideCalMenu(e) { var m = document.getElementById('cal-menu'); if (!m || !m.contains(e.target)) closeCalMenu(); }
  function closeCalMenu() { var m = document.getElementById('cal-menu'); if (m) m.remove(); document.removeEventListener('click', outsideCalMenu, true); }
  // A one-line text question (like confirmBox).
  function promptBox(title, label, value, ok, fn) {
    var el = document.createElement('div');
    el.className = 'modal-bg top-layer';
    el.innerHTML = '<form class="modal small"><h2>' + esc(title) + '</h2><label class="field">' + esc(label) + '<input name="v" maxlength="200" value="' + esc(value || '') + '" autocomplete="off"></label>' +
      '<div class="modal-actions"><span class="sp"></span><button type="button" class="btn ghost" data-no>Cancel</button><button class="btn primary">' + esc(ok) + '</button></div></form>';
    document.body.appendChild(el);
    var f = el.querySelector('form'), inp = f.v; inp.focus(); inp.select();
    f.addEventListener('submit', function (e) { e.preventDefault(); var v = inp.value.trim(); el.remove(); fn(v); });
    el.addEventListener('click', function (e) { if (e.target.closest('[data-no]') || e.target === el) el.remove(); });
  }

  function repeatText(rule) {
    var r = E.parseRule(rule); if (!r) return '';
    if (!r.simple) return 'Custom repeat (change it in Google Calendar)';
    var t = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' }[r.freq];
    if (r.freq === 'weekly' && r.days.length) t += ' on ' + r.days.map(function (d) { return DAYNAMES[d]; }).join(', ');
    return t + (r.count ? ', ' + r.count + ' times' : r.until ? ', until ' + niceDay(r.until) : '');
  }
  function sameRule(a, b, start) {
    var x = E.parseRule(a), y = E.parseRule(b), wd = [new Date(start).getDay()];
    if (!x || !y) return !x === !y;
    var dx = x.freq === 'weekly' && !x.days.length ? wd : x.days, dy = y.freq === 'weekly' && !y.days.length ? wd : y.days;
    return x.freq === y.freq && dx.slice().sort().join() === dy.slice().sort().join() && x.count === y.count && x.until === y.until;
  }
  // Event descriptions are kept the way Google keeps them (simple HTML); the editor uses the notes' Markdown.
  // Google has no checklists or headings: checklist lines go as ☐ / ☑ (and come back as checklists), headings as bold.
  function descMd(html) {
    html = String(html || ''); if (!html.trim()) return '';
    var md = /<[a-z][\s\S]*?>/i.test(html) ? htmlToMd(html) : html.replace(/\r/g, '').split('\n').map(mdEsc).join('\n');
    return md.split('\n').map(function (l) { var m = /^(\t*)([☐☑])\s?(.*)$/.exec(l); return m ? m[1] + '- [' + (m[2] === '☐' ? ' ' : 'x') + '] ' + m[3] : l; }).join('\n').replace(/\s+$/, '');
  }
  function descHtml(md) {
    var out = '', stack = [];
    function closeTo(i, tag) { while (stack.length && (stack[stack.length - 1].i > i || (stack[stack.length - 1].i === i && stack[stack.length - 1].tag !== tag))) out += '</li></' + stack.pop().tag + '>'; }
    String(md || '').split('\n').forEach(function (l) {
      var b = mdLine(l), inner = mdInline(b.s);
      if (b.t === 'ul' || b.t === 'ol') {
        closeTo(b.i, b.t);
        var top = stack[stack.length - 1];
        if (top && top.i === b.i && top.tag === b.t) out += '</li><li>' + inner;
        else { if (!stack.length) out = out.replace(/<br>$/, ''); stack.push({ tag: b.t, i: b.i }); out += '<' + b.t + '><li>' + inner; }   // a list starts its own line
        return;
      }
      closeTo(-1);
      out += (b.t === 'cl' ? (b.c ? '☑ ' : '☐ ') + inner : b.t === 'h1' || b.t === 'h2' ? '<b>' + inner + '</b>' : inner) + '<br>';
    });
    closeTo(-1);
    return out.replace(/(<br>)+$/, '');
  }
  function plainDesc(html) { return String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\n{3,}/g, '\n\n').trim(); }

  // Event reminders: [{ m: minutes before the start, push: 'nudge' | 'nag' }], sorted, no repeats.
  var REM_PRE = [[0, 'On the start of the event'], [5, '5 minutes before'], [15, '15 minutes before'], [30, '30 minutes before'], [60, '1 hour before']];
  function normRem(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (r) { var m = Math.max(0, +r.m || 0), p = r.push === 'nag' ? 'nag' : 'nudge', a = r.at === 'start' ? 'start' : '', x = { m: m, push: p }; if (a) x.at = a; if (!seen[m + p + a]) { seen[m + p + a] = 1; out.push(x); } });
    return out.sort(function (a, b) { return a.m - b.m || (a.at || '').localeCompare(b.at || '') || (a.push < b.push ? -1 : 1); });
  }
  // adv: a habit's / task's row, or a linked event's: each says what it counts back from, the deadline or the event's start.
  function remRow(r, adv) {
    var m = Math.max(0, +r.m || 0), custom = !REM_PRE.some(function (o) { return o[0] === m; });
    return '<div class="erem"><select class="erem-w">' + REM_PRE.map(function (o) { return '<option value="' + o[0] + '"' + (!custom && o[0] === m ? ' selected' : '') + '>' + (!adv ? o[1] : o[0] ? o[1].replace('minutes', 'min') : 'At') + '</option>'; }).join('') +
      '<option value="custom"' + (custom ? ' selected' : '') + '>Custom</option></select>' +
      '<span class="erem-c"' + (custom ? '' : ' style="display:none"') + '>' + unitPick('', '', custom ? m : 10).replace('>minutes<', '>min<') + '<span>before</span></span>' +
      (adv ? '<select class="erem-a"><option value=""' + (r.at !== 'start' ? ' selected' : '') + '>deadline</option><option value="start"' + (r.at === 'start' ? ' selected' : '') + '>event</option></select>' : '') +
      '<select class="erem-p"><option value="nudge"' + (r.push !== 'nag' ? ' selected' : '') + '>🔔 Nudge</option><option value="nag"' + (r.push === 'nag' ? ' selected' : '') + '>📣 Nag</option></select>' +
      '<span class="erem-b"><button type="button" class="x erem-dup" data-tip="Duplicate" aria-label="Duplicate reminder">' + DUP + '</button><button type="button" class="x erem-x" data-tip="Remove" aria-label="Remove reminder">✕</button></span></div>';
  }
  // "All events start with a nag": a row like the others. Left as it is, nothing is kept; changed, it becomes the event's own reminder.
  function autoRem(adv, ro) {
    var h = remRow({ m: 0, push: 'nag', at: 'start' }, adv).replace('class="erem"', 'class="erem" data-auto');
    return ro ? h.replace(/<select /g, '<select disabled ').replace(/<button type="button" class="x erem-dup".*?<\/button>/, '') : h;
  }
  function autoRow(row) { var a = row.querySelector('.erem-a'); return row.hasAttribute('data-auto') && row.querySelector('.erem-w').value === '0' && row.querySelector('.erem-p').value === 'nag' && (!a || a.value === 'start'); }
  // The reminder rows of an editor: add, remove, "Custom…". Read them with readRem(f).
  function wireRem(f, adv) {
    f.addEventListener('change', function (e) { if (e.target.classList.contains('erem-w')) e.target.closest('.erem').querySelector('.erem-c').style.display = e.target.value === 'custom' ? '' : 'none'; });
    f.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-erem-add')) f.querySelector('.erems').insertAdjacentHTML('beforeend', remRow(Object.assign({ m: 0, push: 'nudge' }, defAt(f) ? { at: 'start' } : {}), typeof adv === 'function' ? adv() : adv));
      if (b.classList.contains('erem-x')) b.closest('.erem').remove();
      if (b.classList.contains('erem-dup')) {   // an exact copy right below, with what is picked now
        var row = b.closest('.erem'), t = document.createElement('div'); t.innerHTML = remRow({ m: 0 }, !!row.querySelector('.erem-a'));
        var n = t.firstChild; ['.erem-w', '.u-n', '.u-u', '.erem-a', '.erem-p'].forEach(function (q) { var x = row.querySelector(q); if (x) n.querySelector(q).value = x.value; });
        n.querySelector('.erem-c').style.display = row.querySelector('.erem-w').value === 'custom' ? '' : 'none'; row.after(n);
      }
    });
  }
  // A new row counts from the event's start in an event, and in a task with no deadline.
  function defAt(f) { var d = f.dl || f.dueOn; return !d || !d.checked; }
  function readRem(f) {
    var out = [];
    f.querySelectorAll('.erem').forEach(function (row) {
      if (autoRow(row)) return;   // the automatic one isn't kept on the event
      var w = row.querySelector('.erem-w').value, m = w === 'custom' ? Math.max(1, Math.round(+row.querySelector('.u-n').value || 1)) * (+row.querySelector('.u-u').value || 1) : +w;
      var a = row.querySelector('.erem-a'), x = { m: Math.min(m, 365 * 1440), push: row.querySelector('.erem-p').value }; if (a && a.value === 'start') x.at = 'start'; out.push(x);
    });
    return normRem(out);
  }
  // ---------- New event: the calendar itself is the preview (0.8.2) ----------
  // ＋ Event turns the calendar on screen into the preview: its events fade and a click picks the time (a day's number = all day;
  // in the month: the day's box = all day, its number = its week). From another page the calendar opens the same way, without its
  // sidebar, and that page comes back at the end. Skip (Continue, once a time is picked) goes on without one.
  // S.pv = { base: what the event already has (title, link), pick: { day, a, b } in minutes, out: what to go back to, ed: the editor is open }
  var DUP = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>';
  var PENCIL = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-6"/><path d="M18.4 2.6a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z"/></svg>';
  function clockOf(m) { m = ((m % 1440) + 1440) % 1440; return p2(m / 60 | 0) + ':' + p2(m % 60); }
  function atMin(dk, m) { return E.at(E.addDays(E.fromKey(dk), Math.floor(m / 1440)), clockOf(m)); }
  function previewEvent(base) {
    var out = null;
    if (S.view !== 'calendar') {
      out = { view: S.view, top: window.scrollY, calView: S.calView, calDay: S.calDay, calScroll: S.calScroll, tpl: S.tpl };
      S.view = 'calendar'; S.calView = 'week'; S.calDay = null; S.calScroll = null;
    }
    S.tpl = null; S.calSel = {}; S.pv = { base: base || {}, pick: null, out: out };
    $modal.innerHTML = ''; S.modalOpen = false; render(); if (out) window.scrollTo(0, 0);
  }
  function pvEnd() {
    var o = S.pv && S.pv.out; S.pv = null; if (!o) return;
    S.view = o.view; S.calView = o.calView; S.calDay = o.calDay; S.calScroll = o.calScroll; S.tpl = o.tpl; S.pvTop = o.top;
  }
  function pvClose() { pvEnd(); render(); if (S.pvTop != null) { window.scrollTo(0, S.pvTop); S.pvTop = null; } }
  function pvName() { var b = S.pv.base, lr = b.link ? linkRec(b.link) : null; return (lr && lr.emoji ? lr.emoji + ' ' : '') + (b.title || 'New event'); }
  function pvGo(ev) { S.pv.ed = true; openEventEditor(Object.assign({}, S.pv.base, ev)); }
  function pvWithPick() { var p = S.pv.pick; pvGo({ allDay: false, start: atMin(p.day, p.a), end: atMin(p.day, p.b) }); }
  function pvAllDay(k) { S.pv.pick = null; pvGo({ allDay: true, start: atMin(k, 0), end: atMin(k, 1440) }); }
  function pvHint(v) {
    var p = S.pv.pick, d = p && new Date(E.fromKey(p.day)), n = S.pv.base.title ? '<b>' + esc(pvName()) + '</b> · ' : '';
    if (p) return n + '<b>' + DAYNAMES[d.getDay()] + ', ' + shortDay(p.day) + '</b> ' + clockOf(p.a) + '–' + clockOf(p.b);
    return n + ((v ? v === 'month' || (v === 'range' && calRange().n > 7) : $app.querySelector('.cal-main .cal-grid')) ? 'Pick a day for all day. Its number = its week.' : 'Pick a time. A day’s number = all day.');
  }
  // The buttons that stand where "＋ Event" was.
  function pvButtons() {
    return '<button type="button" class="btn ghost sm" data-a="pvClose">Cancel</button><button type="button" class="btn sm pv-go' + (S.pv.pick ? ' primary' : '') + '" data-a="pvNext">' + (S.pv.pick ? 'Continue ›' : 'Skip ›') + '</button>';
  }
  function pvPaint() {   // after the pick changed: the block, the line below and the Continue button
    var h = $app.querySelector('.pv-hint'), n = $app.querySelector('[data-a="pvNext"]'), old = $app.querySelector('.evp-new'), p = S.pv.pick;
    if (h) h.innerHTML = pvHint(); if (n) { n.classList.toggle('primary', !!p); n.textContent = p ? 'Continue ›' : 'Skip ›'; } if (old) old.remove();
    var col = p && $app.querySelector('.cal-main .cv-col[data-day="' + p.day + '"]'); if (!col) return;
    var el = document.createElement('div'); el.className = 'evp-new';
    el.style.top = p.a / 60 * HOUR_PX + 'px'; el.style.height = Math.max(10, (p.b - p.a) / 60 * HOUR_PX - 2) + 'px';
    el.innerHTML = '<i class="evp-h t" data-h="a"></i><b>' + esc(pvName()) + '</b><small>' + clockOf(p.a) + '–' + clockOf(p.b) + '</small><i class="evp-h b" data-h="b"></i>';
    col.appendChild(el);
  }
  function minsAt(col, y, r) { return Math.max(0, Math.min(1440, r((y - col.getBoundingClientRect().top) / HOUR_PX * 60))); }
  function to15(m) { return Math.round(m / 15) * 15; }
  function to30(m) { return Math.min(1410, Math.floor(m / 30) * 30); }
  function wirePv() {
    var main = S.pv && $app.querySelector('.cal-main.pv'); if (!main) return;
    // Nothing of the calendar's own events reacts here. The days keep their key for the clicks below.
    main.querySelectorAll('.cal-grid [data-a], .cv [data-a]').forEach(function (x) { if (x.matches('.cal-day, .cv-dh')) x.setAttribute('data-pday', x.getAttribute('data-id')); x.removeAttribute('data-a'); });
    pvPaint();
    var body = main.querySelector('.cv-body, .cal-grid'), d = null, dragged = 0;
    var place = function (col, y) { var a = minsAt(col, y, to30); S.pv.pick = { day: col.dataset.day, a: a, b: Math.min(1440, a + 60) }; pvPaint(); };
    // Drawing the block: press on empty time (a mouse can keep going to stretch it), then drag it or its two ends.
    body.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var nw = e.target.closest('.evp-new'), col = e.target.closest('.cv-col'); if (!col) return;
      if (!nw && e.pointerType !== 'mouse') return;   // a finger on empty time may be scrolling: the tap (click) places the block
      var h = e.target.closest('.evp-h'), mode = nw ? h ? h.dataset.h : 'move' : 'new', p = S.pv.pick;
      d = { mode: mode, col: col, x: e.clientX, y: e.clientY, a: p && p.a, b: p && p.b, on: false }; S.dragging = true;
      try { body.setPointerCapture(e.pointerId); } catch (x) {}
      e.preventDefault();
    });
    body.addEventListener('pointermove', function (e) {
      if (!d) return;
      if (!d.on) { if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 5) return; d.on = true; if (d.mode === 'new') { place(d.col, d.y); d.a = S.pv.pick.a; } }
      var p = S.pv.pick;
      if (d.mode === 'new') p.b = Math.max(d.a + 15, minsAt(d.col, e.clientY, to15));
      else if (d.mode === 'a') p.a = Math.min(d.b - 15, minsAt(d.col, e.clientY, to15));
      else if (d.mode === 'b') p.b = Math.max(d.a + 15, minsAt(d.col, e.clientY, to15));
      else {
        var len = d.b - d.a; p.a = Math.max(0, Math.min(1440 - len, d.a + to15((e.clientY - d.y) / HOUR_PX * 60))); p.b = p.a + len;
        body.querySelectorAll('.cv-col').forEach(function (c) { var r = c.getBoundingClientRect(); if (e.clientX >= r.left && e.clientX < r.right) p.day = c.dataset.day; });
      }
      pvPaint();
    });
    var end = function (e) {
      if (!d) return; var was = d; d = null; dragged = Date.now(); S.dragging = false;
      if (!was.on && was.mode === 'new' && e.type === 'pointerup') place(was.col, was.y);
    };
    body.addEventListener('pointerup', end); body.addEventListener('pointercancel', end);
    main.addEventListener('click', function (e) {
      if (Date.now() - dragged < 400) return;
      var day = e.target.closest('[data-pday]'), col = e.target.closest('.cv-col'), k = day && day.getAttribute('data-pday');
      if (day && day.matches('.cal-day') && e.target.closest('b')) { S.calDay = k; S.calView = 'week'; if (!S.pv.out) lsSet('scaffold-calview', 'week'); return render(); }
      if (day) return pvAllDay(k);
      if (col && !e.target.closest('.evp-new')) place(col, e.clientY);
    });
  }

  // ---------- Templates (0.8) ----------
  // The rules (which template day lands where, what is replaced, what an edit changes) are in engine.js. Here: the screens.
  // S.tpl = { ed: null } (the list) or { ed: the template being edited, page, dirty }.
  function tplList() { var c = S.state.cfg || {}; return Object.keys(c).filter(function (k) { return k.indexOf('tpl:') === 0 && c[k] && !c[k].del; }).map(function (k) { return c[k]; }).sort(function (a, b) { return (a.name || '').localeCompare(b.name || ''); }); }
  function tplName(t) { return (t.emoji ? t.emoji + ' ' : '') + (t.name || 'Template'); }
  function tplColor(t) { return t.color || '#7c9cff'; }
  function mins(m) { return dur(m * E.MIN); }
  function chainLen(t) { return (t.items || []).reduce(function (n, x) { return n + Math.max(1, +x.len || 1); }, 0); }
  function tplSpan(t) {
    if (t.kind === 'chain') return t.items && t.items.length ? mins(chainLen(t)) : 'No events yet';
    var n = Math.max(1, +t.n || 1), u = t.unit || 'days';
    return n + ' ' + (n === 1 ? u.slice(0, -1) : u) + (u === 'weeks' ? t.lock ? ' · locked to weekdays' : ' · any weekday' : '');
  }
  function tplView() {
    if (S.tpl.ed) return S.tpl.ed.kind === 'chain' ? chainView() : tplEditView();
    var L = tplList();
    return '<div class="cal-layout noside"><div class="tm-main"><div class="sec-head cal-top"><h2>Templates</h2></div>' +
      '<div class="cal-bar"><button class="btn ghost sm" data-a="tplBack">‹ Calendar</button><span class="sp"></span><button class="btn primary sm" data-a="tplNew">＋ Template</button></div>' +
      (L.length ? '<div class="tm-cards">' + L.map(function (t) {
        var it = (t.items || []).slice(); if (t.kind !== 'chain') it.sort(function (a, b) { return (a.d || 0) - (b.d || 0) || (a.a || 0) - (b.a || 0); });
        return '<div class="tm-card" style="--c:' + esc(tplColor(t)) + '"><button class="tm-open" data-a="tplEdit" data-id="' + esc(t.id) + '"><b>' + esc(tplName(t)) + '</b><small>' + (t.kind === 'chain' ? 'Event Chain' : 'Full Day') + ' · ' + esc(tplSpan(t)) + '</small>' +
          '<span class="tm-its">' + it.slice(0, 5).map(function (x) { return '<i style="--e:' + esc(evColor(x)) + '">' + esc(x.title) + '</i>'; }).join('') + (it.length > 5 ? '<em>+' + (it.length - 5) + ' more</em>' : it.length ? '' : '<em>No events yet</em>') + '</span></button>' +
          '<div class="tm-act"><button class="btn primary sm" data-a="tplApply" data-id="' + esc(t.id) + '">Apply</button><button class="btn ghost sm" data-a="tplEdit" data-id="' + esc(t.id) + '">Edit</button><span class="sp"></span><button class="btn ghost sm" data-a="tplDel" data-id="' + esc(t.id) + '">Delete</button></div></div>';
      }).join('') + '</div>' : '<p class="empty">No templates yet.<br>A template is a set of events you can put on your days, like “Work Day” or “Free Day”.</p>') + '</div></div>';
  }
  function tplHead(t, title, nav) {
    return '<div class="sec-head cal-top"><h2><i class="tm-dot" style="background:' + esc(tplColor(t)) + '"></i>' + esc(title) + '</h2>' + (nav || '') + '</div>' +
      '<div class="cal-bar"><button class="btn ghost sm" data-a="tplInfo">' + esc((t.kind === 'chain' ? 'Event Chain' : tplSpan(t))) + ' <span class="tm-pen">' + PENCIL + '</span></button>' +
      (t.kind === 'chain' ? '' : '<button class="btn ghost sm" data-a="tplCopy">Copy a day…</button>') +
      '<span class="cal-acts"><button class="btn ghost sm" data-a="tplCancel">Cancel</button><button class="btn primary sm" data-a="tplSave">Save</button></span></div>';
  }
  // The days of the template on screen: at most 7 at a time (a week or a month template turns page by page).
  function tplPages(t) {
    var out = [], tot = E.tplDays(t), block = t.unit === 'months' ? 31 : tot;
    for (var b = 0; b < tot; b += block) for (var d = b; d < Math.min(tot, b + block); d += 7) { var p = []; for (var i = d; i < Math.min(d + 7, b + block, tot); i++) p.push(i); out.push(p); }
    return out;
  }
  function tplDayName(t, d) {
    if (t.unit === 'weeks' && t.lock) return (t.n > 1 ? 'Week ' + ((d / 7 | 0) + 1) + ' · ' : '') + DAYNAMES[d % 7];
    if (t.unit === 'months') return (t.n > 1 ? 'Month ' + ((d / 31 | 0) + 1) + ' · ' : '') + 'Day ' + (d % 31 + 1);
    return 'Day ' + (d + 1);
  }
  function tplEditView() {
    var t = S.tpl.ed, pages = tplPages(t), tot = E.tplDays(t), at = S.tpl.page = Math.max(0, Math.min(S.tpl.page || 0, pages.length - 1)), ds = pages[at], heads = '', cols = '', alls = '', any = false;
    ds.forEach(function (d, i) {
      var nm = tplDayName(t, d).split(' · '), items = [];
      heads += '<div class="cv-dh tm-dh" data-tday="' + d + '" data-tip="Add an all-day event"><small>' + (nm[1] ? esc(nm[0]) : '&nbsp;') + '</small><b>' + esc(nm[1] || nm[0]) + '</b></div>';
      var al = (t.items || []).filter(function (x) { return x.allDay && (x.d || 0) === d; }); any = any || al.length;
      alls += '<div class="tm-all">' + al.map(function (x) { var c = evColor(x); return '<button class="chip ev" data-titem="' + esc(x.i) + '" style="background:' + c + ';color:' + inkOn(c) + '">' + esc(x.title) + '</button>'; }).join('') + '</div>';
      (t.items || []).forEach(function (x) {
        if (x.allDay) return;
        if ((x.d || 0) === d) items.push({ x: x, s: x.a, e: Math.min(1440, x.b), more: x.b > 1440 });
        if (x.b > 1440 && tot > 1 && (x.d || 0) === (d + tot - 1) % tot) items.push({ x: x, s: 0, e: x.b - 1440, tail: true });
      });
      cols += '<div class="cv-col" data-tcol="' + d + '">' + layoutDay(items).map(function (it) {
        var h = Math.max(6, (it.e - it.s) / 60 * HOUR_PX - 2), c = evColor(it.x), lr = it.x.link ? linkRec(it.x.link) : null;
        return '<div class="cv-ev ev' + (it.tail ? ' tm-tail' : ' drag') + (h < 34 ? ' short' : '') + (h < 20 ? ' tiny' : '') + (it.col > 0 ? ' ov' : '') + '" data-titem="' + esc(it.x.i) + '" style="top:' + it.s / 60 * HOUR_PX + 'px;height:' + h + 'px;left:calc(' + it.left * 100 + '% + 1px);width:calc(' + (it.right - it.left) * 100 + '% - 3px);z-index:' + (2 + it.col) + ';--c:' + c + ';--ink:' + inkOn(c) + (h < 20 ? ';--fs:' + Math.max(5, Math.floor((h - 1) / 1.05)) + 'px' : '') + '">' +
          '<b>' + esc((lr && lr.emoji ? lr.emoji + ' ' : '') + it.x.title) + '</b><small>' + clockOf(it.x.a) + '–' + clockOf(it.x.b) + '</small>' + (it.tail || it.more ? '' : '<i class="rs"></i>') + '</div>';
      }).join('') + '</div>';
    });
    var hours = ''; for (var hh = 1; hh < 24; hh++) hours += '<i style="top:' + hh * HOUR_PX + 'px">' + p2(hh) + ':00</i>';
    var grid = 'grid-template-columns: 44px repeat(' + ds.length + ', minmax(0, 1fr))';
    var nav = pages.length > 1 ? '<div class="row-btns"><button class="btn ghost sm" data-a="tplPage" data-id="-1"' + (at ? '' : ' disabled') + '>‹</button><button class="btn ghost sm" data-a="tplPage" data-id="1"' + (at < pages.length - 1 ? '' : ' disabled') + '>›</button></div>' : '';
    var side = tplSide();
    return '<div class="cal-layout noside"><div class="cal-main tm-ed' + (side ? ' has-src' : '') + '">' + tplHead(t, tplName(t), nav) + side +
      '<div class="cv n' + ds.length + '" style="--h:' + HOUR_PX + 'px"><div class="cv-row" style="' + grid + '"><i></i>' + heads + '</div>' + (any ? '<div class="cv-row cv-alls" style="' + grid + '"><i class="cv-gut">all day</i>' + alls + '</div>' : '') +
      '<div class="cv-scroll"><div class="cv-body" style="' + grid + ';height:' + 24 * HOUR_PX + 'px"><div class="cv-hours">' + hours + '</div>' + cols + '</div></div></div>' +
      '<div class="legend cal-legend"><span class="lg-note pv-hint">' + (side ? 'Drag a habit or a task onto a day, or click a time' : 'Click a time to add an event') + '. A day’s name = all day.</span></div></div></div>';
  }
  // The habits and the open tasks, to drag into the template. ✓ = the template has it already (it can go in again).
  function tplSide() {
    var has = {}; (S.tpl.ed.items || []).forEach(function (x) { if (x.link && x.link.k) has[x.link.k + ':' + x.link.id] = 1; });
    var row = function (k, r) {
      var id = k + ':' + r.id, off = k === 'habit' && r.active === false;
      return '<button type="button" class="tm-src' + (off ? ' off' : '') + '" data-src="' + esc(id) + '" style="--c:' + esc(taskColor(r)) + '" data-tip="Drag it into the template' + (off ? ' (paused habit)' : '') + '"><span>' + esc((r.emoji ? r.emoji + ' ' : '') + r.title) + '</span>' + (has[id] ? '<i>✓</i>' : '') + '</button>';
    };
    var habits = live('tasks').filter(function (x) { return !x.test; }).sort(function (a, b) { return ((a.active === false) - (b.active === false)) || (a.due || '').localeCompare(b.due || ''); });
    var todos = live('todos').filter(function (x) { var c = (S.state.comps || {})[E.itemKey(S.state, x.id, now())]; return !x.test && ((x.repeat && x.repeat !== 'none') || !(c && !c.undone)); }).sort(function (a, b) { return (a.date || '9999').localeCompare(b.date || '9999'); });
    if (!habits.length && !todos.length) return '';
    return '<div class="tm-side">' + (habits.length ? '<h4>Habits</h4>' + habits.map(row.bind(null, 'habit')).join('') : '') + (todos.length ? '<h4>Tasks</h4>' + todos.map(row.bind(null, 'todo')).join('') : '') + '</div>';
  }
  // A new template event for a habit or task, linked to it (like "designate a time"), with its description.
  function srcItem(id) {
    var i = id.indexOf(':'), L = { k: id.slice(0, i), id: id.slice(i + 1) }, r = linkRec(L); if (!r) return null;
    var x = { title: r.title, link: L }; if (r.desc && String(r.desc).trim()) x.desc = descHtml(String(r.desc).replace(/\s+$/, '')); return x;
  }
  // Dragging from the list. to = { over(x, y, item): shows where it lands, → truthy when it can; out(): hides it; drop(item); click(item) }.
  // A finger: across the list's own scrolling direction, or press and hold.
  function wireSrc(main, to) {
    var side = main.querySelector('.tm-side'), d = null, ended = 0; if (!side) return;
    side.scrollTop = S.tpl.sy || 0; side.scrollLeft = S.tpl.sx || 0;
    side.addEventListener('scroll', function () { if (S.tpl) S.tpl.sy = side.scrollTop, S.tpl.sx = side.scrollLeft; });
    side.addEventListener('contextmenu', function (e) { if (e.target.closest('.tm-src')) e.preventDefault(); });
    side.addEventListener('click', function (e) { var b = e.target.closest('[data-src]'); if (!b || Date.now() - ended < 400) return; var x = srcItem(b.getAttribute('data-src')); if (x) to.click(x); });
    function begin() {
      d.item = srcItem(d.el.getAttribute('data-src')); if (!d.item) { d = null; return; }
      d.on = true; S.dragging = true; d.el.classList.add('dragsrc');
      var g = d.ghost = d.el.cloneNode(true), r = d.el.getBoundingClientRect(); g.className = 'tm-src drag-ghost'; g.style.cssText += ';position:fixed;margin:0;width:' + Math.min(r.width, 220) + 'px'; document.body.appendChild(g);
      try { side.setPointerCapture(d.pid); } catch (x) {}
      move();
    }
    function move() {
      if (!d || !d.on) return;
      d.ok = to.over(d.x, d.y, d.item);
      d.ghost.style.left = d.x - 20 + 'px'; d.ghost.style.top = d.y - 18 + 'px'; d.ghost.style.visibility = d.ok === 'shown' ? 'hidden' : '';
    }
    // Near the top or the bottom of the timeline, it scrolls.
    function edge() {
      if (!d || !d.on) return; var sc = main.querySelector('.cv-scroll'); if (!sc) return;
      var r = sc.getBoundingClientRect(), v = d.x < r.left || d.x > r.right || d.y < r.top || d.y > r.bottom + 30 ? 0 : d.y < r.top + 34 ? -9 : d.y > r.bottom - 34 ? 9 : 0;
      if (v) { sc.scrollTop += v; move(); }
    }
    side.addEventListener('pointerdown', function (e) {
      var el = e.target.closest('[data-src]'); if (!el || d || (e.pointerType === 'mouse' && e.button !== 0)) return;
      d = { el: el, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, pid: e.pointerId, touch: e.pointerType !== 'mouse', on: false };
      if (d.touch) d.timer = setTimeout(function () { if (d && !d.on) { begin(); try { navigator.vibrate && navigator.vibrate(15); } catch (z) {} } }, 380);
      d.roll = setInterval(edge, 30);
    });
    side.addEventListener('pointermove', function (e) {
      if (!d || e.pointerId !== d.pid) return; d.x = e.clientX; d.y = e.clientY;
      if (!d.on) {
        var dx = Math.abs(d.x - d.cx), dy = Math.abs(d.y - d.cy); if (dx + dy < 6) return;
        if (d.touch && (side.scrollWidth > side.clientWidth + 1 || getComputedStyle(side).flexDirection === 'row' ? dx > dy : dy > dx)) return stop();   // scrolling the list
        clearTimeout(d.timer); begin(); return;
      }
      e.preventDefault(); move();
    });
    side.addEventListener('touchmove', function (e) { if (d && d.on) e.preventDefault(); }, { passive: false });
    function stop() { var was = d; d = null; if (was) { clearTimeout(was.timer); clearInterval(was.roll); if (was.ghost) was.ghost.remove(); } return was; }
    function end(e) {
      if (!d || e.pointerId !== d.pid) return; var was = stop(); if (!was.on) return;
      S.dragging = false; ended = Date.now(); was.el.classList.remove('dragsrc');
      if (e.type === 'pointerup' && was.ok) { to.drop(was.item); S.tpl.dirty = true; }
      to.out(); render();
    }
    side.addEventListener('pointerup', end); side.addEventListener('pointercancel', end);
  }
  function tplPush(x) { x.i = E.uid(); (S.tpl.ed.items = S.tpl.ed.items || []).push(x); }
  function chainView() {
    var t = S.tpl.ed, off = 0, side = tplSide();
    return '<div class="cal-layout noside"><div class="tm-main tm-ed' + (side ? ' has-src' : '') + '">' + tplHead(t, tplName(t)) + side +
      '<div class="tm-chain">' + (t.items || []).map(function (x) {
        var from = off; off += Math.max(1, +x.len || 1);
        return '<div class="tm-row" data-crow="' + esc(x.i) + '" style="--c:' + esc(evColor(x)) + '"><span class="tm-grip" data-tip="Drag to reorder"><i></i><i></i><i></i><i></i><i></i><i></i></span><button class="tm-t" data-titem="' + esc(x.i) + '"><b>' + esc(x.title) + '</b><small>' + (from ? 'after ' + mins(from) : 'at the start') + '</small></button>' +
          '<span class="tm-len"><button class="tm-st" data-a="chainLen" data-id="' + esc(x.i) + '" data-k="-5" aria-label="5 minutes less">−</button><b>' + mins(x.len) + '</b><button class="tm-st" data-a="chainLen" data-id="' + esc(x.i) + '" data-k="5" aria-label="5 minutes more">＋</button></span></div>';
      }).join('') + '<button class="btn tm-add" data-a="chainAdd">＋ Event</button></div>' +
      (off ? '<div class="legend cal-legend"><span class="lg-note pv-hint">' + t.items.length + ' event' + (t.items.length > 1 ? 's' : '') + ' · ' + mins(off) + ' in all</span></div>' : '<p class="empty">Events happen one after another.<br>You pick the starting time when you apply it.</p>') + '</div></div>';
  }
  function tplItem(i) { return (S.tpl.ed.items || []).filter(function (x) { return x.i === i; })[0]; }
  // The event editor, on an event of the template (x: an existing one, or { d, a, b } / { len } for a new one).
  function tplItemEdit(x, askWhen) {   // askWhen: nobody picked its time yet, so it opens on When
    var t = S.tpl.ed, old = x.i ? x : null, ev = JSON.parse(JSON.stringify(x)); delete ev.i;
    openEventEditor(Object.assign({ title: '' }, ev), { tpl: t, item: old, x: ev, askWhen: !!askWhen,
      save: function (n) { n.i = old ? old.i : E.uid(); if (old) t.items[t.items.indexOf(old)] = n; else (t.items = t.items || []).push(n); S.tpl.dirty = true; },
      del: function () { t.items.splice(t.items.indexOf(old), 1); S.tpl.dirty = true; closeModal(); } });
  }
  function wireTpl() {
    var main = S.tpl && S.tpl.ed && $app.querySelector('.tm-ed'); if (!main) return;
    if (S.tpl.ed.kind === 'chain') return wireChain(main);
    var sc = main.querySelector('.cv-scroll'), body = sc.querySelector('.cv-body'), t = S.tpl.ed, d = null, ended = 0;
    fitTimeline(); if (S.tpl.scroll == null) S.tpl.scroll = 7 * HOUR_PX; sc.scrollTop = S.tpl.scroll;
    sc.addEventListener('scroll', function () { if (S.tpl) S.tpl.scroll = sc.scrollTop; });
    var add = function (col, a, b) { tplItemEdit({ d: +col.dataset.tcol, a: a, b: b }); };
    main.addEventListener('click', function (e) {
      if (Date.now() - ended < 400) return;
      var it = e.target.closest('[data-titem]'), h = e.target.closest('[data-tday]'), col = e.target.closest('[data-tcol]');
      if (it) return tplItemEdit(tplItem(it.getAttribute('data-titem')));
      if (h) return tplItemEdit({ d: +h.getAttribute('data-tday'), allDay: true, a: 540, b: 600 });
      if (col) { var a = minsAt(col, e.clientY, to30); add(col, a, a + 60); }
    });
    var land = null, block = null;
    var clear = function () { land = null; if (block) { block.remove(); block = null; } main.querySelectorAll('.tm-dh.drop').forEach(function (h) { h.classList.remove('drop'); }); };
    var inside = function (el, x, y) { var q = el.getBoundingClientRect(); return x >= q.left && x < q.right && y >= q.top && y < q.bottom; };
    wireSrc(main, {
      over: function (x, y, it) {
        var h = [].filter.call(main.querySelectorAll('.tm-dh'), function (k) { return inside(k, x, y); })[0];
        if (h) { if (!h.classList.contains('drop')) { clear(); h.classList.add('drop'); } land = { d: +h.getAttribute('data-tday'), allDay: true, a: 540, b: 600 }; return true; }
        var c = inside(sc, x, y) && [].filter.call(body.querySelectorAll('.cv-col'), function (k) { var q = k.getBoundingClientRect(); return x >= q.left && x < q.right; })[0];
        if (!c) { clear(); return false; }
        if (!block) { clear(); block = document.createElement('div'); block.className = 'evp-new tm-land'; block.innerHTML = '<b>' + esc(it.title) + '</b><small></small>'; }
        if (block.parentNode !== c) c.appendChild(block);
        var a = Math.max(0, Math.min(1380, minsAt(c, y - 8, to15))); land = { d: +c.dataset.tcol, a: a, b: a + 60 };
        block.style.top = a / 60 * HOUR_PX + 'px'; block.style.height = HOUR_PX - 2 + 'px'; block.querySelector('small').textContent = clockOf(a) + '–' + clockOf(a + 60);
        return 'shown';
      },
      out: clear,
      drop: function (it) { tplPush(Object.assign(it, land)); },
      click: function (it) {   // no drag: the editor, on the first free hour of the first day on screen
        var day = tplPages(t)[S.tpl.page || 0][0], a = 480, busy = function (m) { return (t.items || []).some(function (x) { return !x.allDay && (x.d || 0) === day && x.a < m + 60 && x.b > m; }); };
        while (a < 1380 && busy(a)) a += 15; if (busy(a)) a = 480;
        tplItemEdit(Object.assign(it, { d: day, a: a, b: a + 60 }), true);
      }
    });
    function begin() { d.on = true; S.dragging = true; if (d.el) d.el.classList.add('dragging'); try { body.setPointerCapture(d.pid); } catch (x) {} }
    body.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var el = e.target.closest('.cv-ev.drag'), col = e.target.closest('.cv-col'), touch = e.pointerType !== 'mouse'; if (!col || (!el && (touch || e.target.closest('.cv-ev')))) return;
      var x = el && tplItem(el.getAttribute('data-titem'));
      d = { el: el, x: x, col: col, mode: !el ? 'new' : e.target.classList.contains('rs') ? 'len' : 'move', cx: e.clientX, cy: e.clientY, pid: e.pointerId, touch: touch, on: false, a: x ? x.a : 0, b: x ? x.b : 0, d: +col.dataset.tcol };
      if (touch) d.timer = setTimeout(function () { if (d && !d.on) { begin(); try { navigator.vibrate && navigator.vibrate(15); } catch (z) {} } }, 380);
    });
    body.addEventListener('pointermove', function (e) {
      if (!d) return;
      if (!d.on) {
        if (Math.abs(e.clientX - d.cx) + Math.abs(e.clientY - d.cy) < 6) return;
        if (d.touch) { clearTimeout(d.timer); d = null; return; }
        if (d.mode === 'new') { d.a = minsAt(d.col, d.cy, to30); d.b = d.a + 60; d.el = document.createElement('div'); d.el.className = 'evp-new'; d.el.innerHTML = '<b>New event</b><small></small>'; d.col.appendChild(d.el); }
        begin();
      }
      e.preventDefault();
      var dm = to15((e.clientY - d.cy) / HOUR_PX * 60);
      if (d.mode === 'move') {
        d.na = Math.max(0, Math.min(1425, d.a + dm)); d.nb = d.na + d.b - d.a; var len = d.b - d.a; if (d.b <= 1440 && d.nb > 1440) { d.nb = 1440; d.na = 1440 - len; }
        body.querySelectorAll('.cv-col').forEach(function (c) { var r = c.getBoundingClientRect(); if (e.clientX >= r.left && e.clientX < r.right) { d.d = +c.dataset.tcol; if (d.el.parentNode !== c) c.appendChild(d.el); } });
      } else { d.na = d.a; d.nb = Math.max(d.a + 15, minsAt(d.col, e.clientY, to15)); }
      d.el.style.top = d.na / 60 * HOUR_PX + 'px'; d.el.style.height = Math.max(6, (Math.min(1440, d.nb) - d.na) / 60 * HOUR_PX - 2) + 'px';
      d.el.querySelector('small').textContent = clockOf(d.na) + '–' + clockOf(d.nb);
    });
    body.addEventListener('touchmove', function (e) { if (d && d.on) e.preventDefault(); }, { passive: false });
    function end(e) {
      if (!d) return; clearTimeout(d.timer); var was = d; d = null; if (!was.on) return;
      S.dragging = false; ended = Date.now();
      if (was.na == null || e.type !== 'pointerup') return render();
      if (was.mode === 'new') return add(was.col, was.na, was.nb);
      was.x.a = was.na; was.x.b = was.nb; was.x.d = was.d; S.tpl.dirty = true; render();
    }
    body.addEventListener('pointerup', end); body.addEventListener('pointercancel', end);
  }
  // The chain: a click edits an event, the grip moves it.
  function wireChain(main) {
    var box = main.querySelector('.tm-chain'), row = null, line = null, at = 0;
    var clear = function () { if (line) { line.remove(); line = null; } };
    wireSrc(main, {   // it goes between two events, where the line shows
      over: function (x, y) {
        var b = box.getBoundingClientRect(), rows = [].slice.call(box.querySelectorAll('.tm-row')); if (x < b.left || x > b.right || y < b.top - 20 || y > Math.max(b.bottom + 60, b.top + 200)) { clear(); return false; }
        at = rows.filter(function (r) { var q = r.getBoundingClientRect(); return y > (q.top + q.bottom) / 2; }).length;
        if (!line) { line = document.createElement('div'); line.className = 'tm-line'; }
        var before = rows[at] || box.querySelector('.tm-add'); if (line.nextSibling !== before) box.insertBefore(line, before);
        return true;
      },
      out: clear,
      drop: function (it) { it.len = 60; tplPush(it); var L = S.tpl.ed.items; L.splice(at, 0, L.pop()); },
      click: function (it) { it.len = 60; tplItemEdit(it, true); }
    });
    main.addEventListener('click', function (e) { var it = e.target.closest('[data-titem]'); if (it) tplItemEdit(tplItem(it.getAttribute('data-titem'))); });
    box.addEventListener('pointerdown', function (e) {
      var g = e.target.closest('.tm-grip'); if (!g || (e.pointerType === 'mouse' && e.button !== 0)) return;
      row = g.closest('.tm-row'); row.classList.add('moving'); S.dragging = true; e.preventDefault(); try { box.setPointerCapture(e.pointerId); } catch (x) {}
    });
    box.addEventListener('pointermove', function (e) {
      if (!row) return;
      [].slice.call(box.querySelectorAll('.tm-row')).some(function (r) {
        if (r === row) return false; var b = r.getBoundingClientRect(); if (e.clientY < b.top || e.clientY > b.bottom) return false;
        box.insertBefore(row, row.compareDocumentPosition(r) & 4 ? r.nextSibling : r); return true;
      });
    });
    var end = function () {
      if (!row) return; row = null; S.dragging = false;
      var t = S.tpl.ed, ids = [].map.call(box.querySelectorAll('.tm-row'), function (r) { return r.getAttribute('data-crow'); });
      if (ids.join() !== t.items.map(function (x) { return x.i; }).join()) { t.items.sort(function (a, b) { return ids.indexOf(a.i) - ids.indexOf(b.i); }); S.tpl.dirty = true; }
      render();
    };
    box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  }
  // Name, emoji (optional, before the name), color, and how long a Full Day template is.
  function tplInfoBox(t, ok, done) {
    var c = { emoji: t.emoji || '', color: tplColor(t), name: t.name || '', n: t.n || 1, unit: t.unit || 'days', lock: t.lock !== false }, day = t.kind !== 'chain';
    var pop = popCard('pop-tpl', '<h3>' + (day ? 'Full Day' : 'Event Chain') + ' template</h3><div class="field">Name<div class="tm-name"><button type="button" class="tm-em" data-em data-tip="Emoji (optional)"></button><input name="nm" maxlength="60" autocomplete="off" placeholder="' + (day ? 'Work Day' : 'After the gym') + '"></div></div>' +
      '<div class="field">Color<div class="color-row" data-cols></div></div>' +
      (day ? '<div class="field">How long<div class="pair"><input type="number" class="tm-n" min="1" max="12"><select class="tm-u"><option value="days">days</option><option value="weeks">weeks</option><option value="months">months (31 days)</option></select></div></div>' +
        '<label class="check tm-lock"><input type="checkbox" class="tm-lk"> Locked to weekdays <small class="muted">(Tuesday’s events only land on Tuesdays)</small></label>' : '') +
      '<div class="pop-act"><span class="sp"></span><button type="button" class="btn ghost" data-no>Cancel</button><button type="button" class="btn primary" data-ok>' + ok + '</button></div>');
    var q = function (s) { return pop.box.querySelector(s); }, nm = q('[name=nm]'); nm.value = c.name;
    var paint = function () {
      q('[data-em]').textContent = c.emoji || '🙂'; q('[data-em]').classList.toggle('none', !c.emoji);
      q('[data-cols]').innerHTML = colorButtons({ color: c.color });
      if (day) q('.tm-lock').style.display = q('.tm-u').value === 'weeks' ? '' : 'none';
    };
    if (day) { q('.tm-n').value = c.n; q('.tm-u').value = c.unit; q('.tm-lk').checked = c.lock; q('.tm-u').addEventListener('change', paint); }
    paint(); if (!c.name) nm.focus();
    var go = function () {
      c.name = nm.value.trim(); if (!c.name) { nm.focus(); return toast('Give it a name'); }
      if (day) { c.n = Math.max(1, Math.min(12, Math.round(+q('.tm-n').value) || 1)); c.unit = q('.tm-u').value; c.lock = q('.tm-lk').checked; }
      var n = Object.assign({}, t, { name: c.name, color: c.color, emoji: c.emoji }); if (!c.emoji) delete n.emoji;
      if (day) { n.n = c.n; n.unit = c.unit; if (c.unit === 'weeks') n.lock = c.lock; else delete n.lock; }
      // Shorter than before: the events of the days that are gone go too.
      var lost = day ? (n.items || []).filter(function (x) { return (x.d || 0) >= E.tplDays(n); }) : [];
      var fin = function () { if (lost.length) n.items = n.items.filter(function (x) { return lost.indexOf(x) < 0; }); pop.close(); done(n); };
      if (lost.length) confirmBox('Make it shorter?', lost.length + (lost.length > 1 ? ' events are' : ' event is') + ' on days that would be gone, and would be removed from the template.', 'Make it shorter', fin, true); else fin();
    };
    pop.box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-no')) pop.close(); else if (b.hasAttribute('data-ok')) go();
      else if (b.dataset.color) { c.color = b.dataset.color; paint(); }
      else if (b.hasAttribute('data-color-more')) pickColor(c.color, function (k) { c.color = k; saveColor(k); paint(); });
      else if (b.hasAttribute('data-em')) { if (c.emoji) { c.emoji = ''; paint(); } else pickEmoji('', function (em) { c.emoji = em; paint(); }); }
    });
    nm.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
  }
  function tplNew() {
    var opt = function (k, ic, t, s) { return '<button type="button" class="tm-opt" data-k="' + k + '"><span>' + ic + '</span><span><b>' + t + '</b><small>' + s + '</small></span></button>'; };
    var pop = popCard('pop-tnew', '<h3>New template</h3>' + opt('day', '☀️', 'Full Day', 'Lasts days, weeks or months. It replaces whole days.') + opt('copy', '📋', 'Full Day, from an existing day', 'Starts with a copy of that day’s events.') +
      opt('chain', '⛓️', 'Event Chain', 'Events one after another. You only pick the starting time.') + '<div class="pop-act"><span class="sp"></span><button type="button" class="btn ghost" data-no>Cancel</button></div>');
    pop.box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return; pop.close();
      var k = b.getAttribute('data-k'); if (!k) return;
      var start = function (items) { tplInfoBox({ id: 'tpl:' + E.uid(), kind: k === 'chain' ? 'chain' : 'day', items: items }, 'Continue', function (t) { S.tpl = { ed: t, page: 0, dirty: true, isNew: true }; render(); window.scrollTo(0, 0); }); };
      if (k !== 'copy') return start([]);
      pickDate(S.calDay || E.dateKey(now()), true, function (dk) { var its = dayItems(dk, 0); if (!its.length) return toast('Nothing on that day'); start(its); });
    });
  }
  // The events of a calendar day as template events. Not the ones that take several days.
  function evPlain(ev) {
    var ix = E.linkIndex(S.state), L = E.linkOf(ix, ev), Lm = E.entryOf(ix, ev), rem = E.remOf(E.remIndex(S.state), ev, ev.id) || [], c = { title: ev.title || '' };
    var mode = ev.mode != null ? ev.mode : (Lm && Lm.mode) || ev.gmode || '';
    if (ev.cal && !ev.ro) c.cal = ev.cal; if (ev.color) c.color = ev.color; if (ev.desc) c.desc = ev.desc;
    if (L && L.link && L.link.k) c.link = { k: L.link.k, id: L.link.id }; if (mode) c.mode = mode; if (rem.length) c.rem = JSON.parse(JSON.stringify(rem));
    return c;
  }
  function dayItems(dk, d) {
    return shownAgenda(E.fromKey(dk)).filter(function (a) { return a.kind === 'event' && E.dateKey(a.rec.start) === dk && !evWide(a.rec); }).map(function (a) { return evItem(a.rec, d); });
  }
  function evWide(r) { var len = (r.end || r.start) - r.start; return r.allDay ? len >= 1.5 * E.DAY : len >= E.DAY; }   // it takes several days
  function evItem(r, d) {
    var x = Object.assign({ i: E.uid(), d: d }, evPlain(r)), n = new Date(r.start);
    if (r.allDay) { x.allDay = true; x.a = 540; x.b = 600; } else { x.a = n.getHours() * 60 + n.getMinutes(); x.b = x.a + Math.max(5, Math.round(((r.end || r.start) - r.start) / E.MIN)); }
    return x;
  }
  // ---- picked events → "Save in template…": a template you have, or a new one. It opens with the events in it; nothing is saved before Save.
  function selToTpl() {
    var all = evAll(), evs = Object.keys(S.calSel || {}).map(function (id) { return all[id]; }).filter(function (e) { return e && !e.del; }).sort(function (a, b) { return a.start - b.start || (a.end || 0) - (b.end || 0); });
    var wide = evs.filter(evWide).length; evs = evs.filter(function (e) { return !evWide(e); });
    if (!evs.length) return toast('Events that take several days can’t go in a template');
    var k0 = E.dateKey(evs[0].start), off = function (e) { return E.daysBetween(E.fromKey(k0), E.fromKey(E.dateKey(e.start))); }, need = off(evs[evs.length - 1]) + 1, dow = new Date(evs[0].start).getDay();
    var timed = evs.filter(function (e) { return !e.allDay; }), many = function (n, w) { return n + ' ' + w + (n > 1 ? 's' : ''); };
    var open = function (t, items, page, isNew, notes) {
      t.items = (t.items || []).concat(items); if (wide) notes.push(many(wide, 'event') + ' left out (several days long)');
      S.calSel = {}; S.tpl = { ed: t, page: 0, dirty: true, isNew: isNew, back: true };
      if (t.kind !== 'chain') { tplPages(t).some(function (p, i) { if (p.indexOf(page) < 0) return false; S.tpl.page = i; return true; }); var a = items.filter(function (x) { return !x.allDay; })[0]; if (a) S.tpl.scroll = Math.max(0, a.a / 60 - 1) * HOUR_PX; }
      render(); window.scrollTo(0, 0); toast('📋 ' + many(items.length, 'event') + ' added. Press Save to keep ' + (items.length > 1 ? 'them' : 'it') + (notes.length ? ' · ' + notes.join(' · ') : ''));
    };
    var chain = function (t, isNew) {
      if (!timed.length) return toast('All-day events can’t go in an Event Chain');
      var gap = timed.some(function (e, i) { return i && e.start > timed[i - 1].end; }), notes = [];
      if (gap) notes.push('the free time between them isn’t kept'); if (timed.length < evs.length) notes.push(many(evs.length - timed.length, 'all-day event') + ' left out');
      open(t, timed.map(function (e) { var x = evItem(e, 0); x.len = Math.min(1439, x.b - x.a); delete x.a; delete x.b; delete x.d; return x; }), 0, isNew, notes);
    };
    // Full Day: which day of the template the first event goes to. Locked to weekdays: its own weekday.
    var full = function (t, isNew) {
      var tot = E.tplDays(t), lock = t.unit === 'weeks' && t.lock;
      if (need > tot) {
        var u = t.unit || 'days', size = tot / Math.max(1, +t.n || 1), n = Math.ceil(need / size); if (n > 12) return toast('These events are too many days apart for this template');
        return confirmBox('Make it longer?', 'These events cover ' + need + ' days, but “' + t.name + '” lasts ' + tplSpan(t).split(' · ')[0] + '. It would last ' + n + ' ' + u + '.', 'Make it longer', function () { t.n = n; t.unit = u; full(t, isNew); });
      }
      var put = function (d0) { open(t, evs.map(function (e) { return evItem(e, (d0 + off(e)) % tot); }), d0, isNew, []); }, at = [];
      for (var d = 0; d < tot; d++) if (lock ? d % 7 === dow : d + need <= tot) at.push(d);
      if (at.length < 2 || isNew) return put(at[0]);
      var pop = popCard('pop-tcopy', '<h3>' + esc(tplName(t)) + '</h3><label class="field">' + (need > 1 ? 'The first event goes on' : evs.length > 1 ? 'They go on' : 'It goes on') + '<select name="to">' + at.map(function (d) { return '<option value="' + d + '">' + tplDayName(t, d) + '</option>'; }).join('') + '</select></label>' +
        '<div class="pop-act"><span class="sp"></span><button type="button" class="btn ghost" data-no>Cancel</button><button type="button" class="btn primary" data-ok>Add</button></div>');
      pop.box.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; if (b.hasAttribute('data-no')) pop.close(); else if (b.hasAttribute('data-ok')) { var v = +pop.box.querySelector('[name=to]').value; pop.close(); put(v); } });
    };
    var opt = function (attr, c, name, sub) { return '<button type="button" class="tm-opt" ' + attr + ' style="--c:' + esc(c) + '"><i class="tm-dot" style="background:' + esc(c) + '"></i>' + '<span><b>' + name + '</b><small>' + sub + '</small></span></button>'; };
    var L = tplList(), pop = popCard('pop-tnew', '<h3>Save in template</h3><p class="muted">' + many(evs.length, 'event') + (need > 1 ? ' · ' + need + ' days' : '') + '</p><div class="tm-list">' +
      L.map(function (t) { return opt('data-t="' + esc(t.id) + '"', tplColor(t), esc(tplName(t)), (t.kind === 'chain' ? 'Event Chain' : 'Full Day') + ' · ' + esc(tplSpan(t))); }).join('') +
      '</div><div class="tm-new"><span>New:</span><button type="button" class="btn sm" data-k="day">＋ Full Day</button>' + (timed.length ? '<button type="button" class="btn sm" data-k="chain">＋ Event Chain</button>' : '') +
      '</div><div class="pop-act"><span class="sp"></span><button type="button" class="btn ghost" data-no>Cancel</button></div>');
    pop.box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return; pop.close();
      var k = b.getAttribute('data-k'), t = b.dataset.t && S.state.cfg[b.dataset.t];
      if (t) { t = JSON.parse(JSON.stringify(t)); return t.kind === 'chain' ? chain(t, false) : full(t, false); }
      if (!k) return;
      tplInfoBox(Object.assign({ id: 'tpl:' + E.uid(), kind: k, items: [] }, k === 'chain' ? {} : { n: need > 12 ? Math.ceil(need / 7) : need, unit: need > 12 ? 'weeks' : 'days' }), 'Continue', function (n) { return k === 'chain' ? chain(n, true) : full(n, true); });
    });
  }
  function tplCopyDay() {
    var t = S.tpl.ed, tot = E.tplDays(t), first = tplPages(t)[S.tpl.page || 0][0];
    if (tot === 1) return pickDate(S.calDay || E.dateKey(now()), true, function (dk) { put(dk, 0); });
    var o = ''; for (var i = 0; i < tot; i++) o += '<option value="' + i + '"' + (i === first ? ' selected' : '') + '>' + tplDayName(t, i) + '</option>';
    var pop = popCard('pop-tcopy', '<h3>Copy a day</h3><label class="field">From the calendar<input type="date" name="from" value="' + (S.calDay || E.dateKey(now())) + '"></label><label class="field">To the template<select name="to">' + o + '</select></label>' +
      '<div class="pop-act"><span class="sp"></span><button type="button" class="btn ghost" data-no>Cancel</button><button type="button" class="btn primary" data-ok>Copy</button></div>');
    pop.box.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; if (b.hasAttribute('data-no')) pop.close(); else if (b.hasAttribute('data-ok')) { var f = pop.box.querySelector('[name=from]').value, to = +pop.box.querySelector('[name=to]').value; if (!f) return; pop.close(); put(f, to); } });
    function put(dk, d) {
      var its = dayItems(dk, d), had = (t.items || []).filter(function (x) { return (x.d || 0) === d; }); if (!its.length) return toast('Nothing on that day');
      var go = function () { t.items = (t.items || []).filter(function (x) { return (x.d || 0) !== d; }).concat(its); S.tpl.dirty = true; render(); toast('📋 ' + its.length + ' event' + (its.length > 1 ? 's' : '') + ' copied'); };
      if (had.length) confirmBox('Replace ' + tplDayName(t, d) + '?', 'It already has ' + had.length + ' event' + (had.length > 1 ? 's' : '') + ' in this template.', 'Replace', go, true); else go();
    }
  }
  // ---- saving: the days still to come follow the template ----
  function tplRuns(id) { var c = S.state.cfg || {}; return Object.keys(c).filter(function (k) { return /^(tday|tch):/.test(k) && c[k] && !c[k].del && c[k].tpl === id; }).map(function (k) { return c[k]; }); }
  function tplFields(c, it) {   // a template event's own fields onto an event record
    var cals = gcals().filter(function (x) { return !x.ro; });
    c.title = it.title || ''; c.allDay = !!it.allDay; c.color = it.color || ''; if (it.desc) c.desc = it.desc;
    if (it.cal && cals.some(function (x) { return x.id === it.cal; })) c.cal = it.cal;
    if (it.link && it.link.k && linkRec(it.link)) c.link = { k: it.link.k, id: it.link.id, o: c.id };
    if (it.mode) c.mode = it.mode; if (it.rem && it.rem.length) c.rem = JSON.parse(JSON.stringify(it.rem));
    return c;
  }
  function putEv(p, c) { ['synced', 'gupd', 'pushed'].forEach(function (k) { delete c[k]; }); mergePatch(p, E.opPut('events', c, by(), now())); }
  function delEv(p, ev) {
    if (ev.virt || (ev.rrule && !ev.series)) {   // one day of a repeating event that Google doesn't have yet: taken out of the series
      var id = ev.virt || ev.id, c = JSON.parse(JSON.stringify((p.events && p.events[id]) || S.state.events[id])); c.ex = (c.ex || []).concat([ev.start]); return putEv(p, c);
    }
    var o = JSON.parse(JSON.stringify(ev)); if (o.series) o.scope = 'one'; mergePatch(p, E.opDel('events', o, by(), now()));
  }
  function tplSave() {
    var t = JSON.parse(JSON.stringify(S.tpl.ed)), old = (S.state.cfg || {})[t.id], p = E.opPut('cfg', t, by(), now()), days = 0, y = E.dateKey(E.addDays(now(), -1)), evs = evAll();
    if (old && !old.del) tplRuns(t.id).forEach(function (run) {
      if (run.key ? run.key < y : run.start < now() - 2 * E.DAY) return;
      var u = E.tplUpdate(old, t, run, evs, now(), E.uid); if (!u.put.length && !u.del.length) return;
      days++;
      u.del.forEach(function (id) { if (evs[id]) delEv(p, evs[id]); });
      u.put.forEach(function (x) {
        var it = x.w.item, c;
        if (!x.was) c = tplFields({ id: x.e }, it);
        else {   // only what changed in the template: a color or a link changed by hand on that day stays
          c = JSON.parse(JSON.stringify(evs[x.e])); var n = tplFields({ id: x.e }, it), ch = function (f) { return JSON.stringify(it[f] || '') !== JSON.stringify(x.was[f] || ''); };
          c.title = n.title; c.allDay = n.allDay;
          if (ch('color')) c.color = n.color; if (ch('desc')) c.desc = n.desc || ''; if (ch('cal') && n.cal && n.cal !== c.cal) { c.oldCal = c.cal || ''; c.cal = n.cal; }
          if (ch('link')) c.link = n.link || { k: '', id: '', o: x.e }; if (ch('mode')) c.mode = n.mode || ''; if (ch('rem')) c.rem = n.rem || [];
        }
        c.start = x.w.start; c.end = x.w.end; putEv(p, c);
      });
      mergePatch(p, E.opPut('cfg', Object.assign({}, run, { ev: u.ev }), by(), now()));
    });
    apply(p); S.ev = null; S.evIx = null; S.tpl = S.tpl.back ? null : { ed: null }; render();   // back: it was opened from the calendar
    if (days) toastUndo('Saved · ' + days + (days > 1 ? ' coming days follow it' : ' coming day follows it'), undoThis(), 8000); else toast('Saved');
  }
  // Undo of one precise step, even if something else changed after it.
  function undoThis() { var u = UNDO[UNDO.length - 1]; return function () { var i = UNDO.indexOf(u); if (i < 0) return toast('Already undone'); UNDO.splice(i, 1); REDO.push(u); writeBack(u.before); toast('↩️ Undone'); render(); }; }

  // ---- applying ----
  // "Substitutable by template" (event editor, Basics): off for events that don't repeat or show in monthly, on for repeating ones and
  // the ones a template placed; what the user picks wins. It lives in state.marks, next to "Show in monthly".
  function tplPlaced() {
    if (S.tplIx && S.tplIx.rev === S.state) return S.tplIx.m;
    var c = S.state.cfg || {}, m = {}; Object.keys(c).forEach(function (k) { if (/^(tday|tch):/.test(k) && c[k] && !c[k].del) Object.keys(c[k].ev || {}).forEach(function (i) { m[c[k].ev[i].e] = 1; }); });
    S.tplIx = { rev: S.state, m: m }; return m;
  }
  function subDefault(e, monthly) { return !monthly && !!(e.rrule || e.series || e.virt || tplPlaced()[e.id]); }
  function subOn(e) { var r = markRec(e); return r && r.sub != null ? !!r.sub : subDefault(e, monthlyOn(e)); }
  function applyRun(t, o) {   // o: { keys: the picked days } or { start }. → what it would do: { patch, gone, over: [events that stay in the way] }
    var all = evAll(), evs = {}, p = {}, placed = [], runs = [];
    Object.keys(all).forEach(function (id) { var e = all[id]; if (e && !e.del && !e.task && !calHidden(e.cal)) evs[id] = e; });
    var from = o.keys && (o.from || o.keys[0]);
    if (o.keys) o.keys.forEach(function (k) { var w = E.tplEvents(t, from, k); placed = placed.concat(w); runs.push({ rec: { id: 'tday:' + k, tpl: t.id, from: from, key: k, ev: {} }, w: w }); });
    else { placed = E.chainEvents(t, o.start); runs.push({ rec: { id: 'tch:' + E.uid(), tpl: t.id, start: o.start, ev: {} }, w: placed }); }
    var sw = E.tplSweep(evs, o.keys ? { days: o.keys } : { from: o.start, to: placed[placed.length - 1].end }, function (e) { return !e.ro && subOn(e); }), gone = {};
    sw.del.forEach(function (id) { gone[id] = 1; delEv(p, evs[id]); });
    sw.cut.forEach(function (x) {   // only the part outside the chain stays
      var e = evs[x.id], fresh = !!(e.virt || (e.rrule && !e.series)), parts = x.parts.slice(); gone[x.id] = 1;
      if (fresh) delEv(p, e); else { var c = JSON.parse(JSON.stringify(e)), a = parts.shift(); delete c.chg; c.start = a[0]; c.end = a[1]; if (c.series) { c.scope = 'one'; c.keepRule = true; } putEv(p, c); }
      parts.forEach(function (q, i) {
        var n = Object.assign({ id: E.uid(), allDay: false, start: q[0], end: q[1] }, evPlain(e)); if (n.link) n.link.o = n.id; if (i || !fresh) delete n.rem;
        putEv(p, n); mergePatch(p, E.opPut('marks', { id: n.id, sub: true, monthly: monthlyOn(e) }, by(), now()));
      });
    });
    runs.forEach(function (r) {
      r.w.forEach(function (w) { var c = tplFields({ id: E.uid() }, w.item); c.start = w.start; c.end = w.end; putEv(p, c); r.rec.ev[w.item.i] = { e: c.id, s: E.tplSig(c) }; });
      mergePatch(p, E.opPut('cfg', r.rec, by(), now()));
    });
    var over = Object.keys(evs).filter(function (id) { var e = evs[id]; return !gone[id] && !e.allDay && placed.some(function (w) { return !w.item.allDay && w.start < e.end && w.end > e.start; }); }).map(function (id) { return evs[id]; }).sort(function (a, b) { return a.start - b.start; });
    return { patch: p, gone: sw.del.length, cut: sw.cut.length, stay: sw.stay.length, over: over, end: placed.length ? placed[placed.length - 1].end : 0 };
  }
  function keysText(ks) { var f = function (k) { return DAYNAMES[new Date(E.fromKey(k)).getDay()] + ', ' + shortDay(k); }; return ks.length === 1 ? f(ks[0]) : f(ks[0]) + ' – ' + f(ks[ks.length - 1]) + ' (' + ks.length + ' days)'; }
  function applyConfirm(t, o) {
    var r = applyRun(t, o), when = o.keys ? keysText(o.keys) : keysText([E.dateKey(o.start)]) + ', ' + hm(o.start) + '–' + hm(r.end);
    var pop = popCard('pop-tsure', '<h3>Are you sure?</h3><p>' + (o.keys ? 'All events from the selected days will be replaced with the template’s events.' : 'The events in this time will be replaced with the template’s events.') + '</p>' +
      '<div class="tm-sum" style="--c:' + esc(tplColor(t)) + '"><b>' + esc(tplName(t)) + '</b><span>' + when + '</span><small>' + ([[r.gone, 'replaced'], [r.cut, 'shortened'], [r.stay, r.stay > 1 ? 'stay' : 'stays']].filter(function (x) { return x[0]; }).map(function (x) { return x[0] + ' event' + (x[0] > 1 ? 's ' : ' ') + x[1]; }).join(' · ') || 'Nothing to replace') + '</small></div>' +
      (r.over.length ? '<div class="tm-warn"><b>⚠️ ' + (r.over.length > 1 ? r.over.length + ' events stay and overlap' : '1 event stays and overlaps') + '</b>' + r.over.slice(0, 4).map(function (e) { return '<span>' + esc(e.title) + ' <small>' + keysText([E.dateKey(e.start)]) + ', ' + hm(e.start) + '–' + hm(e.end) + '</small></span>'; }).join('') + (r.over.length > 4 ? '<small>+' + (r.over.length - 4) + ' more</small>' : '') + '</div>' : '') +
      '<div class="pop-act"><span class="sp"></span><button type="button" class="btn ghost" data-no>Cancel</button><button type="button" class="btn primary" data-ok>Apply</button></div>');
    pop.box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return; pop.close(); if (!b.hasAttribute('data-ok')) return;
      apply(applyRun(t, o).patch); S.ev = null; S.evIx = null; S.calSel = {};
      if (S.tpl) { S.tpl = null; if (calView() !== 'month') { S.calView = 'week'; } S.calDay = o.keys ? o.keys[0] : E.dateKey(o.start); if (o.start) S.calScroll = null; }
      render(); toastUndo(tplName(t) + ' applied', undoThis(), 8000);
    });
  }
  // The Apply button: the days (drag or click), or the starting time of a chain.
  function tplApply(t, o) {
    if (!(t.items || []).length && t.kind === 'chain') return toast('This chain has no events yet');
    if (t.kind === 'chain') return chainWhen(t, o || {});
    if (o && o.keys) return applyConfirm(t, { keys: o.keys, from: o.from });
    var L = E.tplDays(t), td = E.dateKey(now()), a = '', b = '', armed = false, down = null, m = new Date(E.fromKey(td)), y = m.getFullYear(), mo = m.getMonth();
    var plus = function (k, n) { return E.dateKey(E.addDays(E.fromKey(k), n)); };
    var pop = popCard('pop-date pop-days', '<h3>Which days?</h3><div class="dp-head"><button type="button" class="dp-n" data-n="-1">‹</button><b class="dp-t"></b><button type="button" class="dp-n" data-n="1">›</button></div><div class="dp-wd">' + DAYNAMES.map(function (d) { return '<i>' + d.slice(0, 2) + '</i>'; }).join('') + '</div><div class="dp-grid"></div>' +
      '<p class="muted tm-pick"></p><div class="pop-act"><span class="sp"></span><button type="button" class="btn ghost" data-no>Cancel</button><button type="button" class="btn primary" data-ok disabled>Continue ›</button></div>');
    var g = pop.box.querySelector('.dp-grid');
    function keys() { var ks = []; if (a) for (var k = a; k <= b && ks.length < 366; k = plus(k, 1)) ks.push(k); return ks; }
    function paint() {
      pop.box.querySelector('.dp-t').textContent = MONTHS[mo] + ' ' + y;
      var first = new Date(y, mo, 1).getDay(), n = new Date(y, mo + 1, 0).getDate(), h = '';
      for (var i = 0; i < first; i++) h += '<i></i>';
      for (var d = 1; d <= n; d++) { var k = y + '-' + p2(mo + 1) + '-' + p2(d); h += '<button type="button" class="dp-d' + (a && k >= a && k <= b ? ' in' : '') + (k === a || k === b ? ' on' : '') + (k === td ? ' today' : '') + '" data-v="' + k + '">' + d + '</button>'; }
      g.innerHTML = h; pop.box.querySelector('[data-ok]').disabled = !a;
      pop.box.querySelector('.tm-pick').textContent = a ? keysText(keys()) : 'Click a day, or drag across several.';
    }
    var at = function (e) { var x = document.elementFromPoint(e.clientX, e.clientY); x = x && x.closest('[data-v]'); return x && g.contains(x) ? x.getAttribute('data-v') : ''; };
    g.style.touchAction = 'none';
    g.addEventListener('pointerdown', function (e) { var k = at(e); if (!k) return; down = { k: k, moved: false }; try { g.setPointerCapture(e.pointerId); } catch (x) {} });
    g.addEventListener('pointermove', function (e) { if (!down) return; var k = at(e); if (!k || (k === down.k && !down.moved)) return; down.moved = true; a = k < down.k ? k : down.k; b = k < down.k ? down.k : k; paint(); });
    g.addEventListener('pointerup', function () {
      if (!down) return; var w = down; down = null; if (w.moved) { armed = false; return; }
      // A click picks as many days as the template lasts; a second click, later on, sets the last day.
      if (armed && w.k > a) { b = w.k; armed = false; } else { a = w.k; b = plus(a, L - 1); armed = true; } paint();
    });
    g.addEventListener('pointercancel', function () { down = null; });
    pop.box.addEventListener('click', function (e) {
      var x = e.target.closest('button'); if (!x) return;
      if (x.hasAttribute('data-n')) { var q = y * 12 + mo + (+x.getAttribute('data-n')); y = Math.floor(q / 12); mo = q % 12; paint(); }
      else if (x.hasAttribute('data-no')) pop.close(); else if (x.hasAttribute('data-ok')) { pop.close(); applyConfirm(t, { keys: keys() }); }
    });
    paint();
  }
  function chainWhen(t, o) {
    var dk = o.day || E.dateKey(now()), tm = o.time || hm(Math.ceil(now() / (15 * E.MIN)) * 15 * E.MIN);
    var pop = popCard('pop-tcopy', '<h3>' + esc(tplName(t)) + '</h3><label class="field">Day<input type="date" name="d" required value="' + dk + '"></label><label class="field">Starting time<input type="time" name="s" required value="' + tm + '"></label><p class="muted">' + t.items.length + ' event' + (t.items.length > 1 ? 's' : '') + ' · ' + mins(chainLen(t)) + '</p>' +
      '<div class="pop-act"><span class="sp"></span><button type="button" class="btn ghost" data-no>Cancel</button><button type="button" class="btn primary" data-ok>Continue ›</button></div>');
    pop.box.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; if (b.hasAttribute('data-no')) pop.close(); else if (b.hasAttribute('data-ok')) { var d = pop.box.querySelector('[name=d]').value, s = pop.box.querySelector('[name=s]').value; if (!d || !s) return; pop.close(); applyConfirm(t, { start: E.at(E.fromKey(d), s) }); } });
  }
  // The Full Day template a day came from: { t: the template, run: that day's record }. It stays when the day's events are edited by hand.
  function dayTpl(k) { var c = S.state.cfg || {}, run = c['tday:' + k], t = run && !run.del && c[run.tpl]; return t && !t.del ? { t: t, run: run } : null; }
  function dayTag(k) {
    var x = dayTpl(k); if (!x) return ''; var c = tplColor(x.t);
    return '<span class="day-tag" data-a="dayTag" data-id="' + k + '" data-tip="Template: ' + esc(tplName(x.t)) + '" style="--c:' + esc(c) + ';--ink:' + inkOn(c) + '">' + (x.t.emoji ? '<i>' + esc(x.t.emoji) + '</i>' : '') + '<em>' + esc(x.t.name || '') + '</em></span>';
  }
  // o.kind: only the templates of that type. On a day that has a template already, picking the same one puts the day back as it was.
  function tplPick(o) {   // from the calendar's right-click: which template
    var cur = o.keys.length === 1 && o.kind === 'day' ? dayTpl(o.day) : null, L = tplList().filter(function (t) { return !o.kind || (t.kind === 'chain') === (o.kind === 'chain'); });
    var pop = popCard('pop-tnew', '<h3>' + (cur ? 'Change template' : o.kind === 'chain' ? 'Apply an Event Chain' : 'Apply a template') + '</h3><p class="muted">' + keysText(o.keys) + '</p>' + (L.length ? '<div class="tm-list">' + L.map(function (t) {
      return '<button type="button" class="tm-opt' + (cur && cur.t.id === t.id ? ' on' : '') + '" data-t="' + esc(t.id) + '" style="--c:' + esc(tplColor(t)) + '"><i class="tm-dot" style="background:' + esc(tplColor(t)) + '"></i><span><b>' + esc(tplName(t)) + '</b><small>' + (t.kind === 'chain' ? 'Event Chain' : 'Full Day') + ' · ' + esc(tplSpan(t)) + (cur && cur.t.id === t.id ? ' · on this day now' : '') + '</small></span></button>'; }).join('') + '</div>' : '<p class="empty">No templates yet.</p>') +
      '<div class="pop-act"><button type="button" class="btn" data-all>Templates</button><span class="sp"></span><button type="button" class="btn ghost" data-no>Cancel</button></div>');
    pop.box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return; pop.close();
      if (b.hasAttribute('data-all')) return A.templates();
      var t = b.dataset.t && S.state.cfg[b.dataset.t]; if (!t) return;
      tplApply(t, t.kind === 'chain' ? { day: o.day, time: o.time } : { keys: o.keys, from: cur && cur.t.id === t.id ? cur.run.from : '' });
    });
  }
  // Right-click on the days (a finger: hold). A picked range of days is one thing: "Apply template to all".
  // solo: only that day (its tag was clicked).
  function dayMenu(target, x, y, solo) {
    if (S.view !== 'calendar' || S.pv || S.tpl || S.modalOpen || document.querySelector('.top-layer')) return false;
    var el = target.closest('.cal-main h2 .day-tag, .cal-main .cal-day[data-id], .cal-main .cv-dh[data-id], .cal-main .cv-col[data-day], .mm-g [data-mm]'); if (!el) return false;
    var k = el.getAttribute('data-id') || el.getAttribute('data-day'), col = el.matches('.cv-col'), v = calView(), all = null, a = calAnchor();
    if (v === 'range') all = rangeKeys(calRange()); else if (v === 'week') { all = []; for (var i = 0; i < 7; i++) all.push(E.dateKey(E.addDays(weekStart(a), i))); }
    if (all && (solo || all.indexOf(k) < 0)) all = null;
    var m = col ? Math.max(0, Math.min(1425, Math.round((y - el.getBoundingClientRect().top) / HOUR_PX * 4) * 15)) : null, one = { keys: [k], day: k, time: m == null ? '' : clockOf(m) }, many = all && all.length > 1 ? { keys: all, day: k, time: one.time } : null;
    var dn = DAYNAMES[new Date(E.fromKey(k)).getDay()] + ', ' + shortDay(k);
    closeCalMenu();
    var b = document.createElement('div'); b.className = 'cal-menu'; b.id = 'cal-menu';
    var has = dayTpl(k), to = many ? ' to ' + dn : '', chains = tplList().some(function (t) { return t.kind === 'chain'; });
    b.innerHTML = '<b class="cm-t">' + (many ? keysText(all) : dn) + (!many && has ? ' · ' + esc(tplName(has.t)) : '') + '</b>' + (many ? '<button type="button" data-cm="all">📋 Apply template to all</button>' : '') +
      (has ? '<button type="button" data-cm="day">🔄 Change template' + (many ? ' of ' + dn : '') + '</button>' + (chains ? '<button type="button" data-cm="chain">⛓️ Apply an Event Chain' + to + '</button>' : '') : '<button type="button" data-cm="one">📋 Apply template' + to + '</button>');
    document.body.appendChild(b);
    b.style.left = Math.max(8, Math.min(window.innerWidth - b.offsetWidth - 8, x)) + 'px'; b.style.top = Math.max(8, Math.min(window.innerHeight - b.offsetHeight - 8, y)) + 'px';
    b.addEventListener('click', function (e) { e.stopPropagation(); var q = e.target.closest('button'); if (!q) return; closeCalMenu(); var w = q.getAttribute('data-cm'); tplPick(w === 'all' ? many : w === 'one' ? one : Object.assign({ kind: w }, one)); });
    setTimeout(function () { document.addEventListener('click', outsideCalMenu, true); }, 0);
    return true;
  }
  var hold = null, held = 0, touchAt = 0;
  document.addEventListener('contextmenu', function (e) {
    if (e.defaultPrevented || !e.target.closest) return;
    if (Date.now() - touchAt < 1500) { if (e.target.closest('.cal-main, .mm-g')) e.preventDefault(); return; }   // a finger: the hold below does it
    if (dayMenu(e.target, e.clientX, e.clientY)) e.preventDefault();
  });
  document.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' || !e.target.closest) return;
    touchAt = Date.now(); if (hold) clearTimeout(hold.tm); hold = null;
    if (!e.isPrimary || e.target.closest('.mdrag, .cv-ev.drag, .evp-new') || !e.target.closest('.cal-main .cal-day, .cal-main .cv-dh, .cal-main .cv-col, .mm-g')) return;
    hold = { x: e.clientX, y: e.clientY }; var t = e.target;
    hold.tm = setTimeout(function () { var h = hold; hold = null; if (h && dayMenu(t, h.x, h.y)) { held = Date.now(); touchAt = held; try { navigator.vibrate && navigator.vibrate(15); } catch (x) {} } }, 420);
  }, true);
  document.addEventListener('pointermove', function (e) { if (hold && Math.abs(e.clientX - hold.x) + Math.abs(e.clientY - hold.y) > 10) { clearTimeout(hold.tm); hold = null; } }, true);
  ['pointerup', 'pointercancel'].forEach(function (n) { document.addEventListener(n, function () { if (hold) { clearTimeout(hold.tm); hold = null; } if (held) held = Date.now(); }, true); });
  document.addEventListener('click', function (e) { if (!held) return; var was = held; held = 0; if (Date.now() - was < 500 && !e.target.closest('#cal-menu')) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);   // the click that ends the hold

  function minOf(v) { var m = /^(\d{1,2}):(\d\d)/.exec(v || ''); return m ? +m[1] * 60 + +m[2] : 0; }
  function tplWhen(tp) {
    var t = tp.tpl, x = tp.x, n = E.tplDays(t), o = '';
    if (t.kind === 'chain') { var l = x.len || 60; return '<div class="field">How long<div class="pair"><input type="number" name="lh" min="0" max="23" value="' + (l / 60 | 0) + '"><span>h</span><input type="number" name="lm" min="0" max="59" value="' + l % 60 + '"><span>min</span></div></div>'; }
    for (var i = 0; i < n; i++) o += '<option value="' + i + '"' + (i === (x.d || 0) ? ' selected' : '') + '>' + tplDayName(t, i) + '</option>';
    return (n > 1 ? '<label class="field">Day<select name="tday">' + o + '</select></label>' : '') +
      '<div class="two f-t"><label class="field">Starts<input type="time" name="start" required value="' + clockOf(x.a) + '"></label><label class="field">Ends<input type="time" name="end" required value="' + clockOf(x.b) + '"></label></div>';
  }
  function tplRead(tp, f, fd) {
    if (tp.tpl.kind === 'chain') { var l = Math.round((+fd.get('lh') || 0) * 60 + (+fd.get('lm') || 0)); if (l < 1) { f.querySelector('[data-etab="when"]').click(); toast('Set how long it takes'); return null; } return { len: Math.min(l, 1439) }; }
    var x = { d: +fd.get('tday') || 0, a: minOf(fd.get('start')), b: minOf(fd.get('end')) }; if (fd.get('allDay')) x.allDay = true;
    if (x.b < x.a) x.b += 1440;   // it ends on the next day
    if (x.b === x.a) { f.querySelector('[data-etab="when"]').click(); toast('The start and the end are the same'); return null; }
    return x;
  }
  // ---------- The event page's preview: the day around the event (0.9.13) ----------
  // From one hour before the event to one hour after it, always scaled to fit the box. It reads the form, so everything typed or
  // picked shows at once; dragging the block (or its ends) writes the times back to When. All day / 24 h and longer: a list, no hours.
  /*evdDrag*/
  // Where a drag leaves the event: mode 'move' keeps the length, 'a' / 'b' pull the start / the end. Steps of 15 minutes, never shorter than that.
  function evdDrag(mode, s, e, dt, day0) {
    var q = 900000, near = function (x) { return day0 + Math.round((x - day0) / q) * q; };
    if (mode === 'a') return { s: Math.min(e - q, near(s + dt)), e: e };
    if (mode === 'b') return { s: s, e: Math.max(s + q, near(e + dt)) };
    var m = Math.round(dt / q) * q; return { s: s + m, e: e + m };
  }
  // The visible hours while dragging: they follow when the event leaves them (15 minutes of room), and keep their scale.
  function evdView(v, s, e) {
    var q = 900000, len = v.to - v.from, from = v.from;
    if (e + q > from + len) from = e + q - len;
    if (s - q < from) from = s - q;
    return { from: from, to: from + len };
  }
  /*/evdDrag*/
  function wireEvDay(f, o) {
    var side = f.querySelector('.ev-side'), box = side.querySelector('.ev-day'), remTo = side.querySelector('.ev-rem');
    var H1 = 3600000, d = null, cur = null, scale = 1, dropped = 0;
    f.classList.add('ev-ed', 'tabbed'); if (o.ro) f.classList.add('ev-ro');
    var openWhen = function () {   // a second click goes back to the tab that was open
      var b = f.querySelector('[data-etab="' + (box.getAttribute('data-back') || 'basics') + '"]');
      f.querySelector(box.classList.contains('sel') && !(cur && cur.none) && b && !b.hidden ? '[data-etab="' + b.getAttribute('data-etab') + '"]' : '[data-etab="when"]').click();
    };
    if (o.ro) { box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Preview of the day'); }
    else {
      box.setAttribute('role', 'button'); box.tabIndex = 0; box.setAttribute('data-tip', 'Change the time'); box.setAttribute('aria-label', 'Change the time');
      box.addEventListener('click', function () { if (Date.now() - dropped > 400) openWhen(); });   // not the click that ends a drag
      box.addEventListener('keydown', function (e) { if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); e.stopPropagation(); openWhen(); });
    }
    box.innerHTML = '<div class="evd-t"></div><div class="evd-b"></div>';
    var head = box.firstChild, body = box.lastChild;
    // Computers: Reminders live under the preview. Phones and narrow windows: they are a tab.
    var place = o.ro ? function () {} : sideTab(f, 'remind', remTo);
    function read() {
      var dk = f.sdate.value, all = f.allDay.checked, st = f.start.value, ed = f.edate.value || dk, x = { all: all };
      if (!dk || (!all && !st)) return { none: 'Set a time' };
      x.s = E.at(E.fromKey(dk), all ? '00:00' : st);
      x.e = all ? E.at(E.addDays(E.fromKey(ed), 1), '00:00') : f.end.value ? E.at(E.fromKey(ed), f.end.value) : x.s + H1;
      return x.e <= x.s ? { none: 'The end is before the start' } : x;
    }
    function look() {
      var v = f.link ? f.link.value : '', i = v.indexOf(':'), lr = i > 0 ? linkRec({ k: v.slice(0, i), id: v.slice(i + 1) }) : null;
      return { name: (lr && lr.emoji ? lr.emoji + ' ' : '') + (f.title.value.trim() || 'New event'), c: evColor({ color: o.color(), cal: f.cal ? f.cal.value : o.cal }) };
    }
    // The calendar's own events between two moments, without this one.
    function others(from, to) {
      var seen = {}, out = [];
      for (var t = E.fromKey(E.dateKey(from)), n = 0; n < 32 && E.at(t, '00:00') < to; t = E.addDays(t, 1), n++) shownAgenda(t).forEach(function (a) {
        var r = a.rec, e = r.end || r.start + 30 * E.MIN; if (a.kind !== 'event' || a.id === o.id || seen[a.id] || r.start >= to || e <= from) return;
        seen[a.id] = 1; out.push({ r: r, s: r.start, e: Math.max(e, r.start + 15 * E.MIN) });
      });
      return out;
    }
    function name(r) { return (evDone(r) ? '✓ ' : '') + r.title; }
    function style(c) { return '--c:' + c + ';--ink:' + inkOn(c); }
    function draw() {
      if (!f.isConnected) return;
      var x = d && d.on ? cur : cur = read(), me = look(), day = function (t) { return DAYNAMES[new Date(t).getDay()] + ', ' + shortDay(E.dateKey(t)); };
      var pad = f.querySelector('.ev-pad'); if (pad) { pad.style.setProperty('--c', me.c); pad.classList.toggle('dark', lum(/^#[0-9a-f]{6}$/i.test(me.c) ? me.c : '#7c9cff') < .12); }   // the line at the margin: the event's color
      box.classList.toggle('list', !!(x.none || x.all || x.e - x.s >= E.DAY));
      if (x.none) { head.textContent = ''; body.innerHTML = '<div class="evd-set">' + x.none + '</div>'; return; }
      var last = x.all ? E.addDays(x.e, -1) : x.e - 1, many = E.dateKey(x.s) !== E.dateKey(last);
      head.textContent = day(x.s) + (many ? ' – ' + day(last) : '');
      if (box.classList.contains('list')) {
        body.innerHTML = '<div class="evd-row me" style="' + style(me.c) + '"><b>' + esc(me.name) + '</b><small>' + (x.all ? 'All day' : hm(x.s) + '–' + hm(x.e)) + (o.ro ? '' : PENCIL) + '</small></div>' +
          others(x.s, x.e).sort(function (a, b) { return (multiDay(b.r) - multiDay(a.r)) || a.s - b.s; }).slice(0, 40).map(function (it) {
            return '<div class="evd-row" style="' + style(evColor(it.r)) + '"><b>' + esc(name(it.r)) + '</b><small>' + (it.r.allDay ? 'All day' : (many ? DAYNAMES[new Date(it.s).getDay()] + ' ' : '') + hm(it.s) + '–' + hm(it.r.end || it.e)) + '</small></div>';
          }).join('');
        return;
      }
      var v = d && d.on ? d.view : { from: x.s - H1, to: x.e + H1 }, h = body.clientHeight || 200, px = scale = h / (v.to - v.from), hours = '';
      var step = [1, 2, 3, 4, 6, 12].filter(function (n) { return n * H1 * px >= 17; })[0] || 24, d0 = E.at(v.from, '00:00');
      for (var i = 0; i < 72; i++) {
        var t = E.at(E.addDays(d0, i / 24 | 0), p2(i % 24) + ':00'), y = (t - v.from) * px; if (y > h) break;
        if (y < 0 || i % 24 % step) continue;
        hours += '<i class="evd-l" style="top:' + y + 'px"></i>' + (y < 7 || y > h - 7 ? '' : '<i class="evd-h" style="top:' + y + 'px">' + p2(i % 24) + ':00</i>');
      }
      var items = others(v.from, v.to).filter(function (it) { return !multiDay(it.r); }); items.push({ me: 1, s: x.s, e: x.e });
      body.innerHTML = hours + '<div class="evd-c">' + layoutDay(items).map(function (it) {
        if (it.me && it.right < 1) it.right = Math.max(it.left + 1 / it.cols, it.right - 0.7 / it.cols);   // the title of the event beside it stays readable
        var a = Math.max(0, (it.s - v.from) * px), hh = Math.max(5, Math.min(h, (it.e - v.from) * px) - a - 2), sm = hh < 46 ? ' short' : '', fs = hh < 19 ? ';font-size:' + Math.max(6, Math.floor(hh - 3)) + 'px' : '';
        var pos = 'top:' + a + 'px;height:' + hh + 'px;left:' + it.left * 100 + '%;width:calc(' + (it.right - it.left) * 100 + '% - 2px);z-index:' + (it.me ? 40 : 2 + it.col) + ';';
        return '<div class="evd-e' + (it.me ? ' me' : '') + sm + (hh < 19 ? ' tiny' : '') + '" style="' + pos + style(it.me ? me.c : evColor(it.r)) + fs + '"><b>' + esc(it.me ? me.name : name(it.r)) + '</b><small>' + hm(it.s) + '–' + hm(it.me ? it.e : it.r.end || it.e) + (it.me && !o.ro ? PENCIL : '') + '</small>' +
          (it.me && !o.ro ? '<i class="evd-g t" data-h="a"></i><i class="evd-g b" data-h="b"></i>' : '') + '</div>';
      }).join('') + '</div>';
    }
    // Dragging. A mouse starts at once, a finger holds first (as in the rest of the app).
    function begin() { d.on = true; d.view = { from: cur.s - H1, to: cur.e + H1 }; S.dragging = true; box.classList.add('drag'); d.tm = setInterval(edge, 200); }
    function move() {
      var n = evdDrag(d.mode, d.s, d.e, (d.cy - d.y) / d.px + d.roll, E.at(d.s, '00:00'));
      cur = { s: n.s, e: n.e }; d.view = d.mode === 'move' ? evdView(d.view, n.s, n.e) : evdView(d.view, d.mode === 'a' ? n.s : n.e, d.mode === 'a' ? n.s : n.e);
      o.set(n.s, n.e); draw();
    }
    function edge() {   // held above or below the box: it keeps going
      var r = body.getBoundingClientRect(), n = d.cy < r.top - 6 ? -1 : d.cy > r.bottom + 6 ? 1 : 0; if (n && d.moved) { d.roll += n * 15 * E.MIN; move(); }
    }
    body.addEventListener('pointerdown', function (e) {
      var me = e.target.closest('.evd-e.me'), g = e.target.closest('.evd-g'); if (!me || o.ro || d || (e.pointerType === 'mouse' && e.button !== 0)) return;
      d = { mode: g ? g.dataset.h : 'move', pid: e.pointerId, x: e.clientX, y: e.clientY, cy: e.clientY, s: cur.s, e: cur.e, px: scale, roll: 0, touch: e.pointerType !== 'mouse' };
      try { body.setPointerCapture(e.pointerId); } catch (x) {}
      if (d.touch) d.hold = setTimeout(function () { if (d && !d.on) { begin(); try { navigator.vibrate && navigator.vibrate(15); } catch (z) {} } }, 380);
      else e.preventDefault();
    });
    body.addEventListener('pointermove', function (e) {
      if (!d || e.pointerId !== d.pid) return; d.cy = e.clientY;
      if (!d.on) { var far = Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y); if (far < (d.touch ? 10 : 6)) return; if (d.touch) return stop(); begin(); }
      d.moved = true; move();
    });
    function stop() {
      if (!d) return; var was = d; d = null; clearTimeout(was.hold); clearInterval(was.tm); box.classList.remove('drag');
      if (!was.on) return; S.dragging = false; dropped = Date.now();
      if (was.moved) f.sdate.dispatchEvent(new Event('change', { bubbles: true })); draw();
    }
    ['pointerup', 'pointercancel'].forEach(function (n) { body.addEventListener(n, function (e) { if (d && e.pointerId === d.pid) stop(); }); });
    body.addEventListener('contextmenu', function (e) { if (e.target.closest('.me')) e.preventDefault(); });
    f.addEventListener('input', function () { draw(); }); f.addEventListener('change', function () { draw(); });
    var fit = function () { if (!f.isConnected) return window.removeEventListener('resize', fit); place(); draw(); };
    window.addEventListener('resize', fit); fitKeyboard(f.parentNode); place(); draw();
    if (window.ResizeObserver) new ResizeObserver(function () { if (!d) draw(); }).observe(body);
    return function () { draw(); };
  }

  // tp: the event belongs to a template (see tplItemEdit): no date, no repeat; a day + times, or a length in a chain.
  function openEventEditor(ev, tp) {
    var isNew = !ev || !ev.id, day = S.calDay || E.dateKey(now());
    var t = Object.assign({ title: '', allDay: false, start: E.at(E.fromKey(day), '10:00'), end: E.at(E.fromKey(day), '11:00') }, ev || {});
    var blank = !!t.blank; delete t.blank;   // from the preview's Skip: no day and no time until they are typed
    var ro = !!t.ro, dis = ro ? ' disabled' : '', was = isNew ? false : monthlyOn(t);
    var cals = gcals().filter(function (c) { return !c.ro; }), v2 = cals.length > 0, myCal = t.cal || (gcal('') || {}).id || '';
    var rule = E.parseRule(t.rrule), canRule = !rule || rule.simple, desc0 = descMd(t.desc);
    // A new event made for a task or habit starts with its description (a copy: the two boxes aren't linked).
    var linkDesc = function (v) { var i = (v || '').indexOf(':'), r = i > 0 && /^(todo|habit)$/.test(v.slice(0, i)) ? linkRec({ k: v.slice(0, i), id: v.slice(i + 1) }) : null; return r && r.desc ? String(r.desc).replace(/\s+$/, '') : ''; };
    var autoDesc = isNew && !(tp && tp.item) && !desc0 && t.link && t.link.k ? linkDesc(t.link.k + ':' + t.link.id) : '';
    var rf = rule && rule.simple ? rule.freq : rule ? 'custom' : 'none', rdays = rule && rule.days.length ? rule.days : [new Date(t.start).getDay()];
    var rend = rule && rule.count ? 'count' : rule && rule.until ? 'until' : 'never';
    var L0 = isNew ? null : E.linkOf(E.linkIndex(S.state), t), link0 = L0 ? L0.link.k + ':' + L0.link.id : t.link && t.link.k ? t.link.k + ':' + t.link.id : '';
    var sk0 = L0 ? E.sessKey(L0, t) : '', ss0 = sk0 ? (S.state.sess || {})[sk0] : null;
    var ixm = E.linkIndex(S.state), Lm = isNew ? null : ixm['i:' + (t.virt || t.id)] || (t.gid && ixm['g:' + t.gid]) || (t.series && ixm['g:' + t.series]);
    var mode0 = t.mode != null ? t.mode : (Lm && Lm.mode) || '';
    var rem0 = normRem(isNew ? t.rem || [] : E.remOf(E.remIndex(S.state), t, t.id) || []);
    // Linked to a task or habit: the description (or small tasks), reminders and mode shown here are the task's, and saving changes them there.
    var own = { desc: desc0, mode: mode0, rem: rem0 }, ownIs = true;
    var recAt = function (v) { var i = v.indexOf(':'), k = v.slice(0, i); return !tp && !ro && i > 0 && /^(todo|habit)$/.test(k) ? linkRec({ k: k, id: v.slice(i + 1) }) : null; };
    var grpAt = function (v) {
      var x = recAt(v); if (!x) return null;
      if (!L0 || v !== link0) return joined(x, ownIs ? own : null, true);
      if (L0.link.k === 'todo' && E.isPast(x, L0.o)) return null;   // from before "Do it again": it keeps its own
      return E.groupOf(S.state, L0.link) ? clone(x) : joined(x, x.grp ? null : own);
    };
    var G = grpAt(link0);
    if (G && L0) { ownIs = false; own = { desc: E.stepsOf(G) ? descMd(groupHtml(G, L0.link.id, t.start)) : descOf(G), mode: G.mode || '', rem: startRem(G.rem) }; }   // what it keeps if it is unlinked
    // The automatic Nag at the start: shown unless it was removed from this event, or the event has a reminder there already.
    var atStart = function (list, g) { return (list || []).filter(function (r) { return !g || r.at === 'start'; }); }, has0 = function (list, g) { return atStart(list, g).some(function (r) { return !(+r.m > 0); }); };
    var had0 = has0(G ? G.rem : rem0, !!G), auto0 = !tp && E.startNag(S.state, { id: t.id, virt: t.virt, series: isNew ? '' : t.series, cal: myCal, allDay: false }, t.id || '', isNew ? now() : t.start, atStart(G ? G.rem : rem0, !!G)), autoOn = auto0;
    var remRows = function (list, g) { return (autoOn && !has0(list, g) ? autoRem(g, ro) : '') + list.map(function (x) { return remRow(x, g); }).join(''); };
    var orig = JSON.stringify([t.title, t.allDay, t.start, t.end, myCal, t.color || '', desc0, t.rrule || '', link0, mode0, rem0]);
    var sessBox = L0 && !ro && t.start <= now() && linkRec(L0.link) ? '<div class="sess-box"><b>Session</b>' + sessionControls({ e: t, link: L0.link, key: sk0, done: !!(ss0 && ss0.done) || E.linkDone(S.state, L0.link, t.start), tasks: (ss0 && ss0.tasks) || [] }) + '</div>' : '';
    var linkSel = function () {
      var todos = live('todos').filter(function (x) { var c = (S.state.comps || {})[E.itemKey(S.state, x.id, now())]; return !x.test && (!(c && !c.undone) || 'todo:' + x.id === link0); });
      var cd = function (k, d, ic) { return { v: k + ':' + d.id, emoji: d.emoji || ic, name: d.title || d.name, color: d.color }; };
      return '<div class="field cl-group" data-toggle><input type="hidden" name="link" value="' + esc(link0) + '">Linked to <small>(its designated period)</small>' +
        cardRow('Tasks', todos.map(function (x) { return cd('todo', x, '✅'); }), link0) +
        cardRow('Habits', live('tasks').filter(function (x) { return !x.test; }).map(function (x) { return cd('habit', x, '🔁'); }), link0) +
        cardRow('Projects', live('projects').map(function (x) { return cd('project', x, '🗂️'); }), link0) +
        '<p class="muted">Tap the picked card again to unlink it.</p></div>' + (tp ? '' : '<div class="field f-stasks"></div>');
    };
    var evTitle = '<label class="field">Title<input name="title" required maxlength="120" value="' + esc(t.title) + '"' + dis + '></label>',
      evMode = ro ? '' : '<label class="field"' + (strict() ? '' : ' style="display:none"') + '>🛡️ Restriction mode <small>(on while the event runs)</small><select name="emode"><option value="">None</option>' + allModes().map(function (m) { return '<option value="' + esc(m.id) + '"' + sel(m.id, G ? G.mode || '' : mode0) + '>' + esc((m.emoji || '🛡️') + ' ' + m.name) + '</option>'; }).join('') + '</select></label>',
      evCal = v2 && !ro ? '<label class="field">Calendar<select name="cal">' + cals.map(function (c) { return '<option value="' + esc(c.id) + '"' + (c.id === myCal ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select></label>' : '',
      evAllDay = '<label class="check"><input type="checkbox" name="allDay"' + (t.allDay ? ' checked' : '') + dis + '> All day</label>',
      evTimes = '<div class="ev-when"><div class="field">Starts<div class="pair"><input type="date" name="sdate" value="' + (blank ? '' : E.dateKey(t.start)) + '" required' + dis + '><input type="time" name="start" class="f-t" value="' + (blank ? '' : hm(t.start)) + '"' + dis + '></div></div>' +
      '<div class="field">Ends<div class="pair"><input type="date" name="edate" value="' + (blank ? '' : E.dateKey(t.allDay ? Math.max(t.start, t.end - E.DAY) : t.end)) + '" required' + dis + '><input type="time" name="end" class="f-t" value="' + (blank ? '' : hm(t.end)) + '"' + dis + '></div></div></div>',
      evRepeat = ro ? '' : '<label class="field">Repeat<select name="rf"' + (canRule ? '' : ' disabled') + '><option value="none"' + sel('none', rf) + '>Does not repeat</option><option value="daily"' + sel('daily', rf) + '>Daily</option><option value="weekly"' + sel('weekly', rf) + '>Weekly</option><option value="monthly"' + sel('monthly', rf) + '>Monthly</option><option value="yearly"' + sel('yearly', rf) + '>Yearly</option>' + (canRule ? '' : '<option value="custom" selected>' + esc(repeatText(t.rrule)) + '</option>') + '</select></label>' +
        '<div class="field f-rdays">On <div class="day-row">' + DAYS.map(function (d, i) { return '<button type="button" class="dp rdp' + (rdays.indexOf(i) >= 0 ? ' on' : '') + '" data-rday="' + i + '">' + d + '</button>'; }).join('') + '</div></div>' +
        '<div class="two f-rend"><label class="field">Ends<select name="rend"><option value="never"' + sel('never', rend) + '>Never</option><option value="until"' + sel('until', rend) + '>On a date</option><option value="count"' + sel('count', rend) + '>After…</option></select></label>' +
        '<label class="field f-runtil">Last day<input type="date" name="runtil" value="' + esc(rule && rule.until || E.dateKey(E.addDays(t.start, 30))) + '"></label><label class="field f-rcount">Times<input type="number" name="rcount" min="1" max="999" value="' + esc(rule && rule.count || 10) + '"></label></div>',
      evRem = ro ? (auto0 && !t.allDay ? '<div class="field">🔔 Reminders <small>(Scaffold only: every device, not Google)</small><div class="erems">' + remRows([], false) + '</div></div>' : '') : '<div class="field">🔔 Reminders <small>(Scaffold only: every device, not Google)</small><div class="erems">' + remRows(G ? normRem(G.rem) : rem0, !!G) + '</div>' +
        '<button type="button" class="btn sm" data-erem-add>＋ Add Event Reminder</button></div>',
      evColor = ro ? '' : '<div class="field">Color<div data-ecolor-grid></div><div class="cg-foot"><button type="button" class="btn sm cg-cal" data-ecolor-cal><i style="background:' + esc(gcal(myCal) ? calColor(gcal(myCal)) : EV_COLOR) + '"></i>Calendar color</button>' +
        '<button type="button" class="btn sm" data-ecolor-more>＋ New</button><button type="button" class="btn sm" data-ecolor-edit>Edit colors</button></div></div>',
      // The description (or the shared small tasks) lies on the notes' sheet of paper, so it stands out from the page (user, 2026-12-24). The sheet grows; only the page scrolls.
      evDesc = ro ? (desc0 ? '<div class="field">Description</div>' + evPad('<div class="task-desc md">' + mdHtml(desc0) + '</div>') : '') : '<p class="muted f-shared"></p><div class="field f-desc">Description' + rteBar() + '</div>' + evPad(rteBox(G ? descOf(G) : desc0 || autoDesc, 'Details, links, a checklist…') + '<div class="f-list"></div>'),
      evMonthly = '<label class="check"><input type="checkbox" name="monthly"' + (was ? ' checked' : '') + '> Show in monthly</label>',
      evSub = ro ? '' : '<label class="check"><input type="checkbox" name="sub"> Substitutable by template <small class="muted">(applying a template can replace it)</small></label>',
      evSync = ro ? '' : t.gid ? '<p class="muted">Synced with Google Calendar.</p>' : (S.local.calUrl || (S.local.cal || {}).status ? '' : '<p class="muted">Connect Google Calendar on a computer to sync it there too.</p>');
    if (tp) { evRepeat = evMonthly = evSub = evSync = ''; if (tp.tpl.kind === 'chain') evAllDay = ''; evTimes = tplWhen(tp); }
    // Tabs (0.7.22, the user's pick; When first since 0.8.7): When · Basics · Links · Reminders · Environment (called Focus until 0.9.13; only when presence is on). A read-only event has no tabs.
    var evBody = ro ? '<p class="muted">This calendar is read-only. Here you can only choose whether it shows in the month view' + (evRem ? ', and delete its reminder' : '') + '.</p>' + evTitle + evAllDay + evTimes + evDesc + evRem + evMonthly
      : sessBox + etabs([['when', 'When'], ['basics', 'Basics'], ['links', 'Links'], ['remind', 'Reminders']].concat(strict() ? [['env', 'Environment']] : [])) +
        epane('basics', '<div class="ev-tcc"><div>' + evTitle + evCal + '</div>' + evColor + '</div>' + evDesc + evMonthly + evSub + evSync, true) + epane('when', evAllDay + evTimes + evRepeat) +
        epane('links', linkSel()) + epane('remind', evRem) + epane('env', evMode);
    // The event page (user, 2026-12-23): a preview of the day, with Reminders under it, on the left; the tabs on the right. Not for a template's event: it has no date.
    if (!tp) evBody = (ro ? '<div class="etab">' + evBody + '</div>' : evBody) + '<div class="ev-side"><div class="ev-day"></div><div class="ev-rem"></div></div>';
    $modal.innerHTML = modalShell(tp ? tp.item ? 'Edit template event' : 'New template event' : isNew ? 'New event' : ro ? 'Event (read-only calendar)' : 'Edit event', evBody, tp ? !!tp.item : !isNew && !ro);
    // When has no tab (user, 2026-12-23): a click on the preview opens it. A template's event has no preview, so there it stays a tab.
    // It opens on Basics unless the time is still to be set (Skip).
    if (!ro && !tp) $modal.querySelector('[data-etab="when"]').hidden = true;
    if (!ro) wireTabs(document.getElementById('editor'), function (id) { var b = $modal.querySelector('.ev-day'); if (!b) return; b.classList.toggle('sel', id === 'when'); if (id !== 'when') b.setAttribute('data-back', id); }, { next: true, start: blank || (tp && tp.askWhen) ? 'when' : 'basics', stay: isNew && !(tp && tp.item) });
    var evd = null, setWhen = null, f = document.getElementById('editor'), color = t.color || '', rd = rdays.slice(), stasks0 = (ss0 && ss0.tasks) || [];
    var rdMine = false; if (!tp) whenRules(); else if (f.start) { var len0 = minOf(f.end.value) - minOf(f.start.value); f.start.addEventListener('change', function () { f.end.value = clockOf(minOf(f.start.value) + len0); }); f.end.addEventListener('change', function () { len0 = minOf(f.end.value) - minOf(f.start.value); }); }
    function whenRules() {
    // Like Google: moving the start moves the end with it (same length); the end can be on a later day.
    var whenOf = function (dk, tm) { return dk ? E.at(E.fromKey(dk), f.allDay.checked ? '00:00' : tm || '00:00') : null; };
    var s0 = whenOf(f.sdate.value, f.start.value);
    var keepLen = function () {
      if (!f.edate.value || (!f.end.value && !f.allDay.checked)) {   // the end isn't set yet: same day, one hour after the start
        var fill = !f.end.value && f.start.value, day0 = f.sdate.value || E.dateKey(now());
        if (fill) f.end.value = hm(E.at(E.fromKey(day0), f.start.value) + 3600000);
        if (f.sdate.value && (fill || !f.edate.value)) f.edate.value = E.dateKey(E.addDays(E.fromKey(f.sdate.value), f.start.value && f.end.value && f.end.value <= f.start.value ? 1 : 0));
        s0 = whenOf(f.sdate.value, f.start.value); return;
      }
      var ns = whenOf(f.sdate.value, f.start.value); if (ns == null || s0 == null) return;
      var ne = whenOf(f.edate.value, f.end.value), dl = ns - s0; s0 = ns;
      if (ne == null || !dl) return;
      ne += dl; f.edate.value = E.dateKey(ne); if (!f.allDay.checked) f.end.value = hm(ne);
    };
    // Weekly repeat follows the day of a new event, until the user picks the weekdays.
    rdMine = !isNew || !!(rule && rule.days.length);
    f.sdate.addEventListener('change', function () { if (rdMine || !f.sdate.value) return; rd = [new Date(E.fromKey(f.sdate.value)).getDay()]; f.querySelectorAll('.rdp').forEach(function (x) { x.classList.toggle('on', rd.indexOf(+x.getAttribute('data-rday')) >= 0); }); });
    f.sdate.addEventListener('change', keepLen); f.start.addEventListener('change', keepLen);
    f.allDay.addEventListener('change', function () { s0 = whenOf(f.sdate.value, f.start.value); });
    // From the preview: all four at once, so the end isn't moved a second time.
    setWhen = function (s, e) { f.sdate.value = E.dateKey(s); f.start.value = hm(s); f.edate.value = E.dateKey(e); f.end.value = hm(e); s0 = whenOf(f.sdate.value, f.start.value); };
    }
    // "Substitutable by template" follows its default (repeats and isn't in monthly) until it is clicked.
    var mark0 = isNew ? null : markRec(t), subSet = !!(mark0 && mark0.sub != null), subPick = false;
    var subFollow = function () { if (f.sub && !subSet && !subPick) f.sub.checked = subDefault(Object.assign({}, t, { rrule: f.rf && f.rf.value !== 'none' ? 'x' : '', virt: '', series: t.series }), f.monthly.checked); };
    if (f.sub) { if (subSet) f.sub.checked = !!mark0.sub; subFollow(); f.sub.addEventListener('change', function () { subPick = true; }); f.monthly.addEventListener('change', subFollow); f.rf.addEventListener('change', subFollow); }
    // A project event: pick the tasks for this one session.
    var paintSt = function () {
      var box = f.querySelector('.f-stasks'); if (!box || !f.link) return;
      var v = f.link.value, pid = v.indexOf('project:') === 0 ? v.slice(8) : '';
      if (!pid) { box.innerHTML = ''; box.style.display = 'none'; return; }
      var list = openTasksOf(pid, E.at(t.start, '12:00')), ids = {}; list.forEach(function (x) { ids[x.id] = 1; });
      stasks0.forEach(function (id) { var x = rec(id); if (x && !x.del && !ids[id] && x.project === pid) list.push(x); });
      box.style.display = '';
      box.innerHTML = 'Tasks for this session <small>(this day only)</small>' + (list.length ? '<div class="apps">' + list.map(function (x) { return '<label class="check sm"><input type="checkbox" name="stask" value="' + esc(x.id) + '"' + (stasks0.indexOf(x.id) >= 0 ? ' checked' : '') + '> ' + esc(((S.state.tasks || {})[x.id] ? '🔁 ' : '') + (x.emoji || '') + ' ' + x.title) + '</label>'; }).join('') + '</div>' : '<p class="muted">This project has no open tasks.</p>');
    };
    paintSt(); if (f.link) f.link.addEventListener('change', paintSt);
    // Linking a task or habit fills an empty description, or replaces the one it filled itself (until you edit it).
    var drte = ro ? null : wireDesc();
    var paintG = function () {
      var v = f.link ? f.link.value : '', x = G && recAt(v), st = !!(G && E.stepsOf(G));
      f.querySelector('.f-shared').textContent = x ? '🔗 Description, reminders and mode are shared with “' + x.title + '”.' + (st ? ' Its small tasks take the place of the description.' : '') : '';
      f.querySelector('.f-shared').style.display = x ? '' : 'none'; f.querySelector('.f-desc').style.display = f.querySelector('.rte').style.display = st ? 'none' : '';
      f.querySelector('.f-list').innerHTML = st ? liveSteps(v.slice(v.indexOf(':') + 1), t.start) : '';
    };
    if (!tp && drte) {
      paintG();
      f.link.addEventListener('change', function () {
        if (!G) own = { desc: drte.value().replace(/\s+$/, ''), mode: f.emode.value, rem: readRem(f) };
        autoOn = auto0 && (!!f.querySelector('.erem[data-auto]') || has0(readRem(f), !!G));   // deleted here: stays deleted
        G = grpAt(f.link.value);
        drte.set(G ? descOf(G) : own.desc); f.emode.value = G ? G.mode || '' : own.mode;
        f.querySelector('.erems').innerHTML = remRows(G ? normRem(G.rem) : own.rem, !!G); noNag();
        paintG();
      });
    } else if (f.link && drte) f.link.addEventListener('change', function () {   // a template's event: its own copy
      var cur = drte.value().trim(); if (cur && cur !== autoDesc.trim()) return;
      autoDesc = linkDesc(f.link.value); drte.set(autoDesc);
    });
    // All-day events don't get the automatic one: its row hides while "All day" is on.
    var noNag = function () { var r = f.querySelector('.erem[data-auto]'); if (r) r.style.display = f.allDay && f.allDay.checked ? 'none' : ''; };
    noNag(); if (f.allDay) f.allDay.addEventListener('change', noNag);
    // At saving: was the one at the start (the automatic one, or one of its own) deleted? Then this event doesn't get it any more.
    var nagGone = function () { var l = readRem(f), r = f.querySelector('.erem[data-auto]'); return !tp && E.startNagOn(S.state) && !(f.allDay && f.allDay.checked) && (auto0 || had0) && !(r && autoRow(r)) && !has0(l, !!G); };
    wireRem(f, function () { return !!G; });
    // A color changed or deleted for every event while this editor is open: this event follows too.
    var recolored = function (hex, to) {
      if (colorHex(color) === hex) color = to;
      if (!isNew && colorHex(t.color) === hex) { t.color = to; var o = JSON.parse(orig); o[5] = to; orig = JSON.stringify(o); }
    };
    var gridBox = f.querySelector('[data-ecolor-grid]'), calBtn = f.querySelector('[data-ecolor-cal]');
    var grid = gridBox && colorGrid(gridBox, { small: true, avoid: t.id, cur: function () { return color; }, recolored: recolored, pick: function (k) { color = k; }, drawn: function () { calBtn.classList.toggle('on', !color); if (evd) evd(); } });
    f.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-ecolor-cal')) { color = ''; grid.draw(); }
      if (b.hasAttribute('data-ecolor-edit')) colorManager({ avoid: t.id, recolored: recolored, changed: grid.draw });
      if (b.hasAttribute('data-ecolor-more')) {
        pickColor(color ? colorHex(color) : gcal(myCal) ? calColor(gcal(myCal)) : EV_COLOR, function (c) { color = c; saveColor(c); grid.open(); });
      }
      if (b.hasAttribute('data-rday')) { rdMine = true; var d = +b.getAttribute('data-rday'), i = rd.indexOf(d); if (i >= 0) { if (rd.length > 1) rd.splice(i, 1); } else rd.push(d); f.querySelectorAll('.rdp').forEach(function (x) { x.classList.toggle('on', rd.indexOf(+x.getAttribute('data-rday')) >= 0); }); }
    });
    if (!tp) evd = wireEvDay(f, { ro: ro, id: t.id, cal: myCal, color: function () { return color; }, set: setWhen });
    wire(t, function (fd) {
      if (tp) {
        var x = tplRead(tp, f, fd); if (!x) return;
        x.title = fd.get('title').trim(); if (color) x.color = color; if (v2 && fd.get('cal')) x.cal = fd.get('cal');
        var td = drte.value().replace(/\s+$/, ''); if (E.plainNote(td).trim()) x.desc = td === desc0 && t.desc ? t.desc : descHtml(td);
        var tl = fd.get('link') || '', tli = tl.indexOf(':'); if (tl) x.link = { k: tl.slice(0, tli), id: tl.slice(tli + 1) };
        if (fd.get('emode')) x.mode = fd.get('emode'); var tr = readRem(f); if (tr.length) x.rem = tr;
        tp.save(x); return closeModal();
      }
      var monthly = !!fd.get('monthly'), saveMarks = function (e) { var m = {}; if (monthly !== was) m.monthly = monthly; if (subPick) m.sub = f.sub.checked; if (Object.keys(m).length) apply(markPut(e, m)); };
      if (!ro) {
        var need = !fd.get('sdate') ? 'Pick the day of the event' : !fd.get('allDay') && !fd.get('start') ? 'Pick a time, or turn on “All day”' : '';
        if (need) { f.querySelector('[data-etab="when"]').click(); return toast(need); }
        var d = E.fromKey(fd.get('sdate')), d2 = E.fromKey(fd.get('edate') || fd.get('sdate')), c = JSON.parse(JSON.stringify(t));
        c.title = fd.get('title').trim(); c.allDay = !!fd.get('allDay');
        if (c.allDay) { c.start = E.at(d, '00:00'); c.end = E.at(E.addDays(d2, 1), '00:00'); }
        else { c.start = E.at(d, fd.get('start')); c.end = fd.get('end') ? E.at(d2, fd.get('end')) : c.start + 3600000; }
        if (c.end <= c.start) { f.querySelector('[data-etab="when"]').click(); return toast('The end is before the start'); }
        if (v2) { var nc = fd.get('cal') || myCal; if (nc !== myCal) c.oldCal = myCal; c.cal = nc; }
        c.color = color;
        if (/^#/.test(t.color || '') && !/^#/.test(color)) c.clr = 1; else delete c.clr;   // a custom color switched to a standard one: the label comes off on Google
        var descChanged = false;
        if (drte && !G) { var dsc = drte.value().replace(/\s+$/, ''); if (!E.plainNote(dsc).trim()) dsc = ''; if (dsc !== desc0) { c.desc = dsc ? descHtml(dsc) : ''; descChanged = true; } }
        var nf = fd.get('rf') || rf;
        if (nf !== 'custom') c.rrule = nf === 'none' ? '' : E.buildRule({ freq: nf, days: nf === 'weekly' ? rd : [], count: fd.get('rend') === 'count' ? Math.max(1, +fd.get('rcount') || 1) : 0, until: fd.get('rend') === 'until' ? fd.get('runtil') : '' }, c.allDay);
        var ruleChanged = !sameRule(c.rrule, t.rrule, t.start);
        var lv = fd.get('link') || '', li = lv.indexOf(':');
        if (!c.id) c.id = E.uid();
        if (lv) c.link = { k: lv.slice(0, li), id: lv.slice(li + 1), o: (L0 && L0.o) || c.id };
        else if (L0) c.link = { k: '', id: '', o: L0.o }; else delete c.link;
        var stasks = lv.indexOf('project:') === 0 ? fd.getAll('stask') : null, mv = G ? mode0 : fd.get('emode') || '';
        var ng = null, grec = G && recAt(lv), kept = !!L0 && lv === link0;   // kept: it was linked to this one before. A new event started from a task never was, so it takes everything from it.
        if (grec) {
          ng = kept && E.groupOf(S.state, L0.link) ? clone(grec) : joined(grec); if (!E.stepsOf(ng)) readDesc(ng, drte);
          if (fd.get('emode')) ng.mode = fd.get('emode'); else delete ng.mode; var gr = readRem(f); if (gr.length) ng.rem = gr; else delete ng.rem;
          var solo = (grec.grp ? grec.solo || [] : linkedOs(c.link.k, c.link.id)).filter(function (o) { return o !== c.link.o; }); if (solo.length) ng.solo = solo; else delete ng.solo;
          if (!kept) { mv = ng.mode || ''; c.desc = groupHtml(ng, c.link.id, c.start); descChanged = descMd(c.desc) !== desc0; }
        }
        if (mv || mode0) c.mode = mv; else delete c.mode;
        var rv = ng ? (!kept ? startRem(ng.rem) : rem0) : readRem(f); if (rv.length || rem0.length) c.rem = rv; else delete c.rem;
        if (nf === 'custom' || !ruleChanged) { c.rrule = t.rrule || ''; c.keepRule = true; } else delete c.keepRule;
        var changed = isNew || JSON.stringify([c.title, c.allDay, c.start, c.end, c.cal || myCal, c.color || '', c.desc != null ? c.desc : desc0, c.rrule || '', lv, mv, rv]) !== orig;
        var saveTasks = function () { if (stasks && c.link && JSON.stringify(stasks) !== JSON.stringify(stasks0)) sessPut(E.sessKey({ o: c.link.o }, c), { tasks: stasks }); };
        // What this edit really changed. A change applied to other events of a repeating event ("All events", "This and
        // following") carries only these, so the rest of this event (its own time, title, color…) never spreads (user, 2026-12-06).
        var chg = [];
        if (c.title !== t.title) chg.push('title');
        if (c.allDay !== !!t.allDay || c.start !== t.start || c.end !== t.end) chg.push('time');
        if ((c.cal || myCal) !== myCal) chg.push('cal');
        if ((c.color || '') !== (t.color || '')) chg.push('color');
        if (descChanged) chg.push('desc');
        if (ruleChanged) chg.push('rrule');
        if (lv !== link0) chg.push('link');
        if (mv !== mode0) chg.push('mode');
        if (JSON.stringify(rv) !== JSON.stringify(rem0)) chg.push('rem');
        var gone = nagGone() && !E.startNagOff(S.state, t, t.id || '', t.start), noNagOn = function (e, scope) { if (gone) apply(E.opStartNag(S.state, e, true, scope, by(), now())); };
        var save = function (scope) {
          delete c.chg;
          if (scope) { c.scope = scope; if (scope !== 'one' && t.series && !isNew) c.chg = chg; }
          if (!c.series) { if (!c.rrule) delete c.rrule; delete c.keepRule; }
          saveG(); var patch = E.opPut('events', c, by(), now()); t.id = Object.keys(patch.events)[0]; apply(patch); saveTasks(); noNagOn({ id: t.id, virt: t.virt, series: isNew ? '' : t.series, start: t.start }, scope || 'all');
          saveMarks(c);
          S.calDay = fd.get('sdate'); if (isNew) made('calendar', t.id, S.calDay, c.link && c.link.id); else closeModal(); toast(isNew ? '📅 Event added' : 'Saved');
        };
        var saveG = function () { var pk = function (x) { return JSON.stringify([descOf(x), x.mode || '', normRem(x.rem), x.grp || 0, x.solo || []]); }; if (ng && pk(ng) !== pk(grec)) applyNow(E.opPut(c.link.k === 'todo' ? 'todos' : 'tasks', ng, by(), now())); };
        if (changed && t.series) return scopeBox('Edit repeating event', ruleChanged || (c.cal !== myCal), save);
        if (changed) return save();
        // Only the automatic reminder was deleted: the event itself isn't written, so nothing goes to Google.
        if (gone && t.series) return scopeBox('Edit repeating event', false, function (scope) { saveG(); saveTasks(); noNagOn(t, scope); saveMarks(t); closeModal(); toast('Saved'); });
        saveG(); saveTasks(); noNagOn(t, 'all');
      }
      if (ro && nagGone()) {
        var offRo = function (scope) { apply(E.opStartNag(S.state, t, true, scope, by(), now())); saveMarks(t); closeModal(); toast('Saved'); };
        return t.series ? scopeBox('Edit repeating event', false, offRo) : offRo('all');
      }
      saveMarks(t);
      closeModal(); toast(isNew ? '📅 Event added' : 'Saved');
    }, function () {
      if (tp) return tp.del();
      var go = function (scope) { var c = JSON.parse(JSON.stringify(t)); if (scope) c.scope = scope; apply(E.opDel('events', c, by(), now())); closeModal(); };
      if (t.series) return scopeBox('Delete repeating event', false, go, null, true);
      confirmBox('Delete “' + t.title + '”?', t.gid ? 'It is removed from Google Calendar too.' : t.rrule ? 'Every repeat is removed, on every device.' : 'This removes it from every device.', 'Delete', function () { go(''); });
    },
    function (f) {
      f.querySelectorAll('.f-t').forEach(function (x) { x.style.display = f.allDay && f.allDay.checked ? 'none' : ''; });
      if (!f.rf) return;
      var r = f.rf.value;
      f.querySelector('.f-rdays').style.display = r === 'weekly' ? '' : 'none';
      f.querySelector('.f-rend').style.display = r === 'none' || r === 'custom' ? 'none' : '';
      f.querySelector('.f-runtil').style.display = f.rend.value === 'until' ? '' : 'none';
      f.querySelector('.f-rcount').style.display = f.rend.value === 'count' ? '' : 'none';
    });
  }

  // Something new was saved: the window closes on that thing's own screen, not back in Quick Access (user, 2026-12-24). Made from
  // another tab, that tab stays, unless the new thing isn't on it. arg: the day (calendar) or the list (tasks); by: what it was made for.
  function made(tab, id, arg, by) {
    var o = S.pv && S.pv.out, quick = (o ? o.view : S.view) === 'quick', go = function () {
      S.view = tab; S.project = ''; S.tpl = null; if (tab !== 'calendar') S.calSel = {}; try { localStorage.setItem('scaffold-view', tab); } catch (e) {}
      if (tab === 'tasks') lsSet('scaffold-tasks', arg); if (tab === 'calendar') { S.calDay = arg; S.calScroll = null; }
    };
    S.made = { id: id, day: tab === 'calendar' ? arg : '', at: Date.now(), first: true };
    if (quick) { if (o) { S.pv.out = null; S.calView = o.calView; } go(); closeModal(); }
    else { closeModal(); if (!madeEl(id) && !(by && madeEl(by))) { go(); S.made.first = true; render(); } }
  }
  function madeEl(id) { return [].filter.call($app.querySelectorAll('main [data-id]'), function (x) { var v = x.getAttribute('data-id'); return (v === id || v.indexOf(id + '_') === 0) && x.offsetParent; })[0]; }
  // Marks it for a moment and brings it into view, once. A redraw meanwhile goes on from where the mark was.
  function showMade() {
    var m = S.made; if (!m) return; var gone = Date.now() - m.at; if (gone > 2000) { S.made = null; return; }
    var el = madeEl(m.id) || (m.day && $app.querySelector('main .cal-day[data-id="' + m.day + '"]')); if (!el) return;
    if (!/cal-day|evp|cv-/.test(el.className)) el = el.closest('.fav-card, .row, .note-row, .stat-row, .card') || el;
    if (m.first) { m.first = false; el.scrollIntoView({ block: 'center' }); }
    el.style.animationDelay = -gone + 'ms'; el.classList.add('just-made'); setTimeout(function () { el.classList.remove('just-made'); el.style.animationDelay = ''; }, 2000 - gone);
  }
  function closeModal() {
    $modal.innerHTML = ''; S.modalOpen = false;
    if (S.pv && S.pv.ed) return pvClose();   // the event editor opened from the preview: done (or cancelled), back to where it started
    render();
  }

  // ---------- permissions asked at first use (phones, 0.7) ----------
  // The first time a feature is used without a permission it needs, a box lists the missing ones with their Turn on
  // buttons. Once per feature (kept on the device); every permission also stays in Settings → This device.
  function askPerms(key, list, why) {
    var L = S.local; if (PLATFORM !== 'android' || !L.perms) return;
    try { if (localStorage.getItem('scaffold-asked-' + key)) return; } catch (e) { return; }
    var miss = PERMS.filter(function (p) { return list.indexOf(p[0]) >= 0 && !L.perms[p[0]]; });
    if (!miss.length) return;
    try { localStorage.setItem('scaffold-asked-' + key, '1'); } catch (e) {}
    var el = document.createElement('div');
    el.className = 'modal-bg top-layer';
    el.innerHTML = '<div class="modal small"><h2>One more step</h2><p>' + esc(why) + '</p>' + miss.map(function (p) {
      return '<div class="perm"><span class="perm-ic">⚠️</span><span class="perm-txt"><b>' + p[1] + '</b><small>' + p[2] + '</small></span><button class="btn sm" data-a="perm" data-id="' + p[0] + '">Turn on</button></div>';
    }).join('') + '<p class="muted">You can also do this later in Settings → This device.</p><div class="modal-actions"><span class="sp"></span><button class="btn primary" data-no>Done</button></div></div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) { if (e.target === el || e.target.closest('[data-no]')) el.remove(); });
  }
  function permHints(patch) {
    if (PLATFORM !== 'android' || !patch) return;
    var c = patch.cfg || {}, nag = false, nudge = false;
    if (c.strict && c.strict.on) askPerms('presence', ['usage', 'overlay'], 'To lock your devices and block apps, Scaffold needs:');
    ['tasks', 'todos'].forEach(function (m) { Object.keys(patch[m] || {}).forEach(function (id) { var t = patch[m][id]; if (!t || t.del) return; var pu = E.pushOf(t, m === 'tasks' ? 'habit' : 'todo'); if (pu === 'nag') nag = true; else if (pu === 'nudge') nudge = true; (t.rem || []).forEach(function (r) { if (r.push === 'nag') nag = true; else nudge = true; }); }); });
    Object.keys(patch.events || {}).forEach(function (id) { var e = patch.events[id]; if (!e || e.del) return; if (!e.allDay && E.startNagOn(S.state)) nag = true; (e.rem || []).forEach(function (r) { if (r.push === 'nag') nag = true; else nudge = true; }); });
    if (Object.keys(patch.notes || {}).some(function (id) { var n = patch.notes[id]; return n && !n.del; })) askPerms('notes', ['overlay', 'fullScreen', 'notifications'], 'For notes that pop up over other apps, Scaffold needs:');
    if (nag) askPerms('nag', ['fullScreen', 'overlay', 'notifications', 'exactAlarm'], 'For pop-ups that take over the screen, Scaffold needs:');
    else if (nudge) askPerms('remind', ['notifications', 'exactAlarm'], 'For reminders on time, Scaffold needs:');
  }

  // ---------- first-run setup (0.7): name → other devices → Google Calendar → permissions (phones) ----------
  // Shown once per device. Devices that already sync skip it. Progress is kept in this device's own storage.
  function setupGet() { try { return localStorage.getItem('scaffold-setup') || ''; } catch (e) { return 'done'; } }
  function setupSet(v) { try { localStorage.setItem('scaffold-setup', v); } catch (e) {} render(); }
  function setupStep() {
    var v = setupGet();
    if (v === 'done') return 0;
    if (!v) { if (S.local.syncCode) { try { localStorage.setItem('scaffold-setup', 'done'); } catch (e) {} return 0; } return 1; }
    return +v || 0;
  }
  function setupNext(from) { var n = from + 1; if (PLATFORM === 'web' && n > 3) n = 6; else if (n === 4 && PLATFORM !== 'android') n = 5; setupSet(n > 5 ? 'done' : String(n)); }
  function setupView() {
    var st = setupStep(), L = S.local, steps = PLATFORM === 'android' ? [1, 2, 3, 4, 5] : PLATFORM === 'web' ? [1, 2, 3] : [1, 2, 3, 5], h = '<section class="setup"><div class="setup-dots">';
    steps.forEach(function (i) { h += '<i class="' + (i === st ? 'on' : i < st ? 'done' : '') + '"></i>'; });
    h += '</div>';
    if (st === 1) h += '<h1>Welcome to Scaffold 👋</h1><p class="lead">Reminders, pop-ups and focus help, on all your devices.</p>' +
      '<label class="field">Name this device<input id="setup-name" value="' + esc(L.deviceName || '') + '" maxlength="40"></label>' +
      '<div class="setup-btns"><button class="btn primary" data-a="setupName">Next</button></div>';
    else if (st === 2) {
      h += '<h1>Your other devices</h1>';
      if (L.syncCode) h += '<p>✅ This device is connected.</p><div class="setup-btns"><button class="btn primary" data-a="setupGo" data-id="2">Next</button></div>';
      else if (S.setupJoin) h += '<p>On that device, open <b>Settings → Setup → ＋ Add a device</b>. ' + (PLATFORM === 'android' ? 'Scan its QR code with this phone’s camera, or type its code here:' : 'Type the code it shows:') + '</p>' +
        '<div class="join"><input id="join-code" placeholder="K7M-Q2P" autocapitalize="characters" autocomplete="off" spellcheck="false"><button class="btn primary" data-a="joinCode">Join</button></div>' +
        '<div class="setup-btns"><button class="btn ghost" data-a="setupJoin" data-id="0">Back</button></div>';
      else h += '<p class="lead">Do you use Scaffold on another device?</p><div class="setup-btns col"><button class="btn primary" data-a="setupJoin" data-id="1">Yes</button>' +
        '<button class="btn" data-a="setupFirst">No, this is my first</button></div>';
    } else if (st === 3) {
      var g = PLATFORM === 'web' ? (S.local.gtok && S.local.gtok.ok) : E.google(S.state);
      h += '<h1>Google Calendar</h1>' + (g ? '<p>✅ Already connected' + (g.email ? ' as <b>' + esc(g.email) + '</b>' : '') + '.</p><div class="setup-btns"><button class="btn primary" data-a="setupGo" data-id="3">Next</button></div>'
        : '<p class="lead">Show your Google Calendar in Scaffold?</p><p>Events you make in Scaffold go to Google too.</p>' + googlePanel() +
          '<div class="setup-btns"><button class="btn ghost" data-a="setupGo" data-id="3">Skip</button></div>');
    } else if (st === 4) {
      h += '<h1>Permissions</h1><p>You can turn these on or off any time in Settings. If a feature needs one you skipped, it asks when you first use it.</p>' +
        (L.perms ? permsPanel(L) : '') + '<div class="setup-btns"><button class="btn primary" data-a="setupGo" data-id="4">Next</button></div>';
    } else if (st === 5) {   // Presence features (user's pick, 2026-12-04: asked at setup)
      h += '<h1>Presence features</h1>' + (strict() ? '<p>✅ Already on for your devices.</p><div class="setup-btns"><button class="btn primary" data-a="setupGo" data-id="5">Done</button></div>'
        : '<p class="lead">Want Scaffold to be more present?</p><p>It can lock your devices until a task is done, and block apps during events.</p>' +
          '<div class="setup-btns"><button class="btn ghost" data-a="setupGo" data-id="5">Not now</button><button class="btn primary" data-a="setupStrict">Turn on</button></div>');
    }
    return h + '</section>';
  }
  // ---------- connecting devices: "Add a device" (QR + 6-character code) and joining with it ----------
  function joinWith(raw) {
    var c = Pair.norm(raw);
    if (!Pair.valid(c)) return toast('Codes have 6 letters and numbers, like K7M-Q2P');
    toast('🔗 Checking the code…');
    Pair.take(c).then(function (p) {
      if (!p || !p.code) throw new Error('That code didn’t work. Make a new one.');
      if (p.code === S.local.syncCode) return toast('✅ This device is already connected');
      confirmBox('Join your devices?', 'This device will sync with ' + (p.from ? '“' + p.from + '”' : 'your other device') + ' and every device connected to it.' +
        (S.local.syncCode ? ' It stops syncing with the devices it has now.' : ''), 'Join', function () { B.setLocal('syncCode', JSON.stringify(p.code)); toast('🔗 Joined'); });
    }).catch(function (e) { toast('⚠️ ' + (e && e.message || 'No connection')); });
  }
  function addDeviceBox() {
    if (!S.local.syncCode) return toast('Create a sync code first');
    var short = Pair.newShort(), until = Date.now() + Pair.TTL, el = document.createElement('div'), timer = null, done = false;
    el.className = 'modal-bg top-layer';
    el.innerHTML = '<div class="modal small add-dev"><div class="sec-head"><h2>Add a device</h2><button type="button" class="x" data-no>✕</button></div>' +
      '<div class="pair-body"><p class="muted">Getting a code…</p></div></div>';
    document.body.appendChild(el);
    var body = el.querySelector('.pair-body');
    function close() { if (done) return; done = true; clearInterval(timer); el.remove(); Pair.cancel(short); }
    el.addEventListener('click', function (e) { if (e.target === el || e.target.closest('[data-no]')) close(); if (e.target.closest('[data-new]')) { close(); addDeviceBox(); } });
    Pair.offer(short, { code: S.local.syncCode, from: S.local.deviceName || '' }).then(function () {
      if (done) return Pair.cancel(short);
      body.innerHTML = '<div class="pair-qr">' + Pair.qrSvg(Pair.joinUrl(short), 220) + '</div>' +
        '<p><b>📱 Phone:</b> scan this with the camera, then tap <b>Open in Scaffold</b>.</p>' +
        '<p><b>💻 Computer:</b> in Scaffold, open Settings → Setup and type:</p><div class="code pair-code">' + Pair.show(short) + '</div>' +
        '<p class="muted pair-left"></p>';
      var left = body.querySelector('.pair-left');
      function tick() {
        var s = Math.max(0, Math.round((until - Date.now()) / 1000));
        if (s > 0) { left.textContent = 'Works for ' + Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2) + ', once.'; return; }
        clearInterval(timer); Pair.cancel(short);
        body.innerHTML = '<p>This code has expired.</p><button class="btn primary" data-new>Make a new code</button>';
      }
      tick(); timer = setInterval(tick, 1000);
    }, function (e) { body.innerHTML = '<p>⚠️ Couldn’t reach the sync server: ' + esc(e.message || 'no connection') + '</p><button class="btn" data-new>Try again</button>'; });
  }
  function confirmBox(title, text, ok, fn, danger, enter) {   // enter: a red button that Enter may press anyway
    var el = document.createElement('div');
    el.className = 'modal-bg top-layer';
    el.innerHTML = '<div class="modal small"><h2>' + esc(title) + '</h2><p>' + esc(text) + '</p><div class="modal-actions"><span class="sp"></span><button class="btn ghost" data-no>Cancel</button><button class="btn ' + (danger ? 'danger' : 'primary') + '" data-yes' + ((danger && !enter) || !ENTER_OK.test(ok) ? ' data-held' : '') + '>' + esc(ok) + '</button></div></div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      if (e.target.closest('[data-yes]')) { el.remove(); fn(); }
      else if (e.target.closest('[data-no]') || e.target === el) el.remove();
    });
  }

  // A toast with an Undo button (5 s).
  function toastUndo(msg, undo, ms) {
    toast(msg);
    var el = document.getElementById('toast'), b = document.createElement('button');
    b.className = 't-undo'; b.type = 'button'; b.textContent = 'Undo';
    b.onclick = function (e) { e.stopPropagation(); el.className = ''; undo(); };
    el.appendChild(b); el.classList.add('has-undo');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.className = ''; }, ms || 5000);
  }
  var toastTimer;
  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
    el.textContent = msg; el.className = 'show';
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.className = ''; }, 2200);
  }

  // ---------- live clocks ----------
  function tick() {
    var n = now();
    document.querySelectorAll('[data-left]').forEach(function (el) { el.textContent = dur(+el.getAttribute('data-left') - n); });
    document.querySelectorAll('[data-ago]').forEach(function (el) { el.textContent = dur(n - +el.getAttribute('data-ago')); });
    document.querySelectorAll('[data-clock]').forEach(function (el) { el.textContent = clock(+el.getAttribute('data-clock') - n); });
    document.querySelectorAll('[data-holdleft]').forEach(function (el) { el.textContent = Math.ceil((+el.getAttribute('data-holdleft') - n) / 1000) + ' s'; });
    document.querySelectorAll('[data-hold]').forEach(function (el) { if (el.disabled && +el.getAttribute('data-hold') <= n) { el.disabled = false; el.textContent = el.getAttribute('data-done') || 'Got it'; } });
  }
  var lastMinute = -1, lastNotes = '';
  setInterval(function () {
    tick();
    if (!S.local) return;
    var m = new Date().getMinutes();
    var busy = S.modalOpen || S.dragging || S.noteEdit || document.querySelector('.top-layer') || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
    var notesNow = E.pendingNotes(S.state, now()).map(function (n) { return n.id + n.since; }).join();
    if (notesNow !== lastNotes) { lastNotes = notesNow; if (!busy) render(); }
    if (m !== lastMinute) { lastMinute = m; if (!busy) render(); }
  }, 1000);

  /* Phone as the device that sends Scaffold's calendar edits to Google ("Sign in with Google", no computer around: see
     Engine.gPusher). Runs the same sync round as the computers (shared/calsync.js + shared/gbridge.js) while the app is
     open, with the phone's network calls going through the bridge (B.gnet). Computers do this in their main process. */
  var gNet = { n: 0, wait: {}, expire: false }, gRun = null, gBusy = false, gT = null, gAgain = false;
  window.__gdone = function (id, st, text) { var w = gNet.wait[id]; if (w) { delete gNet.wait[id]; w({ status: st, text: text }); } };
  function gnet(kind, method, url, body) { var id = 'g' + (++gNet.n); return new Promise(function (res) { gNet.wait[id] = res; B.gnet(id, kind, method || '', url || '', body || ''); }); }
  function gSync() {
    if (PLATFORM !== 'android' || !B.gnet || !window.GBridge || !window.CalSync || S.mode !== 'main') return;
    if (gBusy) { gAgain = true; return; }
    if (!E.google(S.state) || E.gPusher(S.state, now()) !== myDev()) return;
    if (!gRun) {
      var gb = GBridge.create({
        http: function (m, u, h, b) { return gnet('http', m, u, b); },
        token: function () { var ex = gNet.expire; gNet.expire = false; return gnet('token', ex ? 'expire' : '').then(function (r) { if (r.status !== 200) throw new Error(r.text); return r.text; }); },
        expire: function () { gNet.expire = true; }
      });
      gRun = CalSync.make(function (url, body) { return gb.handle(body); });
    }
    var local = {}; try { local = JSON.parse(localStorage.getItem('scaffold-calmap') || '{}'); } catch (e) {}
    gBusy = true;
    gRun.syncOnce({ url: 'google', secret: '', state: S.state, gev: S.state.gev, local: local, Engine: E, by: myDev(),
      apply: function (p) { B.apply(JSON.stringify(p)); try { E.merge(S.state, JSON.parse(JSON.stringify(p))); S.ev = null; S.evIx = null; } catch (e) {} } })
      .then(function (r) { S.state.gev = r.gev; S.ev = null; S.evIx = null; B.setGev(JSON.stringify(r.gev)); try { localStorage.setItem('scaffold-calmap', JSON.stringify(local)); } catch (e) {} if (!S.modalOpen && !S.dragging) render(); })
      .catch(function (e) { console.error('calendar', e); })
      .then(function () { gBusy = false; if (gAgain) { gAgain = false; gSoon(); } });
  }
  function gSoon() { if (PLATFORM !== 'android') return; clearTimeout(gT); gT = setTimeout(gSync, 3000); }
  setTimeout(gSync, 8000); setInterval(gSync, 3 * 60000);

  // Web version: a reminder pop-up (or "back to the app") drawn inside this page; says no while the user is editing something.
  window.__webMode = function (mode, task) {
    if (mode !== 'main' && (S.modalOpen || S.dragging || S.noteEdit || document.querySelector('.top-layer'))) return false;
    S.mode = mode || 'main'; S.modeTask = task || ''; S.popAt = 0; S.popBeg = ''; render(); return true;
  };
  window.__webModeNow = function () { return S.mode; };
  window.onNative = function () { screenBack(); if (S.dragging || S.noteEdit) { load(); return; } if (!S.modalOpen) render(); else load(); paintUpd(); };
  if (B.onNative) B.onNative(function () { window.onNative(); });   // desktop: the main process says something changed
  // "Check for updates now" button: live state while a check runs, then the result right away.
  function updState() {
    var U = (S.local && S.local.update) || {}, st = U.status || '', mine = S.updClick && (U.checked || 0) >= S.updClick - 2000;
    var m = /downloading version ([\d.]+): (\d+)%/.exec(st);
    if (m && (U.running || mine)) return { k: 'dl', v: m[1], pct: +m[2] };
    if (/ready: tap Install/.test(st)) return { k: 'install', v: (/version ([\d.]+)/.exec(st) || [])[1] || '' };
    if (/^installing/.test(st)) return { k: 'busy', t: st.charAt(0).toUpperCase() + st.slice(1) };
    if (U.running || (S.updClick && !mine) || (mine && /checking/.test(st))) { if (S.updClick && now() - S.updClick > 200000) { S.updStale = 1; S.updShow = now() + 8000; return { k: 'err', t: 'no answer' }; } return { k: 'busy', t: 'Checking for updates…' }; }
    if (mine || (S.updShow && now() < S.updShow)) {
      if (!S.updShow) S.updShow = now() + 8000;
      if (S.updStale) return { k: 'err', t: 'no answer' };
      if (/up to date/.test(st)) return { k: 'ok', t: 'No updates: ' + (S.local.version || '') + ' is the latest' };
      if (/downloaded|updated/.test(st)) return { k: 'ok', t: st.charAt(0).toUpperCase() + st.slice(1) };
      return { k: 'err', t: st.replace(/^(error|update failed):\s*/, '') || 'failed' };
    }
    return { k: 'idle' };
  }
  function updBtn() {
    var u = updState();
    if (S.updClick && u.k !== 'busy' && u.k !== 'dl') S.updClick = 0;
    if (u.k === 'busy') return '<button class="btn upd busy" disabled><span class="spin"></span>' + esc(u.t) + '</button>';
    if (u.k === 'dl') return '<button class="btn upd busy" disabled style="--p:' + u.pct + '%"><span class="spin"></span>Found version ' + esc(u.v) + ': downloading ' + u.pct + '%</button>';
    if (u.k === 'install') return '<button class="btn primary upd" data-a="test" data-id="install">⬆️ Install version ' + esc(u.v) + '</button>';
    if (u.k === 'ok') return '<button class="btn upd good" data-a="test" data-id="update">✅ ' + esc(u.t) + '</button>';
    if (u.k === 'err') return '<button class="btn upd bad" data-a="test" data-id="update">⚠️ Check failed: ' + esc(u.t) + ' · tap to retry</button>';
    return '<button class="btn upd" data-a="test" data-id="update">Check for updates now</button>';
  }
  function paintUpd() { var el = document.getElementById('updBox'); if (el) el.innerHTML = updBtn(); }
  setInterval(function () { if (S.updClick || S.updShow) { if (S.updShow && now() >= S.updShow) { S.updShow = 0; S.updStale = 0; } paintUpd(); } }, 1000);
  // ---------- own pickers (0.7.23): date, time, emoji, color; card libraries ----------
  // The date and time boxes of the browser look out of place, so every <input type=date|time> is swapped for a button
  // that opens our own picker. The input stays (hidden) and keeps the value, so the editors read it as before.
  function popCard(cls, html) {
    var el = document.createElement('div'); el.className = 'modal-bg top-layer pop-bg';
    el.innerHTML = '<div class="modal small pop ' + cls + '">' + html + '</div>';
    document.body.appendChild(el);
    var close = function () { el.remove(); };
    el._close = close;   // Esc (keyRun)
    el.addEventListener('mousedown', function (e) { if (e.target === el) close(); });
    return { el: el, box: el.firstChild, close: close };
  }
  function p2(n) { return ('0' + n).slice(-2); }
  function dtpText(inp) {
    var v = inp.value;
    if (inp.getAttribute('data-dtp') === 'date') { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(v); if (!m) return 'Pick a day'; var d = new Date(+m[1], +m[2] - 1, +m[3], 12); return DAYNAMES[d.getDay()] + ', ' + MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getDate() + ', ' + d.getFullYear(); }
    return /^\d{1,2}:\d\d/.test(v) ? v.slice(0, 5) : 'Not set';
  }
  function pickDate(cur, req, done) {
    var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(cur || ''), td = new Date(now()), y = m ? +m[1] : td.getFullYear(), mo = m ? +m[2] - 1 : td.getMonth();
    var tk = E.dateKey(now()), pop = popCard('pop-date', '<div class="dp-head"><button type="button" class="dp-n" data-n="-12" data-tip="Previous year">«</button><button type="button" class="dp-n" data-n="-1">‹</button><b class="dp-t"></b><button type="button" class="dp-n" data-n="1">›</button><button type="button" class="dp-n" data-n="12" data-tip="Next year">»</button></div>' +
      '<div class="dp-wd">' + DAYNAMES.map(function (d) { return '<i>' + d.slice(0, 2) + '</i>'; }).join('') + '</div><div class="dp-grid"></div>' +
      '<div class="pop-act">' + (req ? '' : '<button type="button" class="btn ghost" data-clear>Clear</button>') + '<button type="button" class="btn" data-today>Today</button><span class="sp"></span><button type="button" class="btn ghost" data-no>Cancel</button></div>');
    function paint() {
      pop.box.querySelector('.dp-t').textContent = MONTHS[mo] + ' ' + y;
      var first = new Date(y, mo, 1).getDay(), n = new Date(y, mo + 1, 0).getDate(), h = '';
      for (var i = 0; i < first; i++) h += '<i></i>';
      for (var d = 1; d <= n; d++) { var k = y + '-' + p2(mo + 1) + '-' + p2(d); h += '<button type="button" class="dp-d' + (k === cur ? ' on' : '') + (k === tk ? ' today' : '') + '" data-v="' + k + '">' + d + '</button>'; }
      pop.box.querySelector('.dp-grid').innerHTML = h;
    }
    paint();
    pop.box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-n')) { var t = y * 12 + mo + (+b.getAttribute('data-n')); y = Math.floor(t / 12); mo = t % 12; paint(); }
      else if (b.hasAttribute('data-v')) { pop.close(); done(b.getAttribute('data-v')); }
      else if (b.hasAttribute('data-today')) { pop.close(); done(tk); }
      else if (b.hasAttribute('data-clear')) { pop.close(); done(''); }
      else if (b.hasAttribute('data-no')) pop.close();
    });
  }
  function pickTime(cur, req, done) {
    var m = /^(\d{1,2}):(\d\d)/.exec(cur || ''), h = m ? +m[1] % 24 : 9, mi = m ? +m[2] : 0, hs = '', ms = [];
    for (var i = 0; i < 60; i += 5) ms.push(i); if (ms.indexOf(mi) < 0) { ms.push(mi); ms.sort(function (a, b) { return a - b; }); }
    for (var x = 0; x < 24; x++) hs += '<button type="button" class="tp-c" data-h="' + x + '">' + p2(x) + '</button>';
    var pop = popCard('pop-time', '<div class="tp-top"><input class="tp-in" inputmode="numeric" maxlength="5" autocomplete="off" aria-label="Time, like 09:30"></div>' +
      '<div class="tp-cols"><div class="tp-col" data-col="h">' + hs + '</div><div class="tp-col" data-col="m">' + ms.map(function (v) { return '<button type="button" class="tp-c" data-m="' + v + '">' + p2(v) + '</button>'; }).join('') + '</div></div>' +
      '<div class="pop-act">' + (req ? '' : '<button type="button" class="btn ghost" data-clear>Clear</button>') + '<span class="sp"></span><button type="button" class="btn ghost" data-no>Cancel</button><button type="button" class="btn primary" data-ok>OK</button></div>');
    var inp = pop.box.querySelector('.tp-in');
    function paint(scroll) {
      inp.value = p2(h) + ':' + p2(mi);
      pop.box.querySelectorAll('.tp-c').forEach(function (b) {
        var on = b.hasAttribute('data-h') ? +b.getAttribute('data-h') === h : +b.getAttribute('data-m') === mi; b.classList.toggle('on', on);
        if (on && scroll) { var col = b.parentNode; col.scrollTop = b.offsetTop - col.clientHeight / 2 + b.clientHeight / 2; }
      });
    }
    paint(true);
    inp.addEventListener('input', function () { var t = /^(\d{1,2}):?(\d{2})$/.exec(inp.value.trim()); if (t && +t[1] < 24 && +t[2] < 60) { h = +t[1]; mi = +t[2]; pop.box.querySelectorAll('.tp-c').forEach(function (b) { b.classList.toggle('on', b.hasAttribute('data-h') ? +b.getAttribute('data-h') === h : +b.getAttribute('data-m') === mi); }); } });
    pop.box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-h')) { h = +b.getAttribute('data-h'); paint(); }
      else if (b.hasAttribute('data-m')) { mi = +b.getAttribute('data-m'); paint(); }
      else if (b.hasAttribute('data-ok')) { pop.close(); done(p2(h) + ':' + p2(mi)); }
      else if (b.hasAttribute('data-clear')) { pop.close(); done(''); }
      else if (b.hasAttribute('data-no')) pop.close();
    });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); pop.box.querySelector('[data-ok]').click(); } });
  }
  var VALDESC = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  function upgradePickers(root) {
    (root.querySelectorAll ? root.querySelectorAll('input[type=date], input[type=time]') : []).forEach(function (inp) {
      var kind = inp.type; inp.setAttribute('data-dtp', kind); inp.type = 'hidden';
      var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'dtp ' + (inp.className || ''); btn.disabled = inp.disabled;
      var paint = function () { btn.textContent = dtpText(inp); btn.classList.toggle('empty', !inp.value); };
      Object.defineProperty(inp, 'value', { configurable: true, get: function () { return VALDESC.get.call(inp); }, set: function (v) { VALDESC.set.call(inp, v); paint(); } });
      inp.insertAdjacentElement('afterend', btn); paint();
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        var set = function (v) { inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); };
        (kind === 'date' ? pickDate : pickTime)(inp.value, inp.required, set);
      });
    });
  }
  // Drop-down lists: every <select> gets a button and our own list. The <select> stays (hidden) and keeps the value.
  var ddClose = null;
  function openDrop(sel, btn) {
    if (ddClose) ddClose();
    var m = document.createElement('div'), opts = [].slice.call(sel.options), at = Math.max(0, sel.selectedIndex), typed = '', typedAt = 0;
    m.className = 'dd-list'; m.setAttribute('role', 'listbox');
    m.innerHTML = opts.map(function (o, i) { return '<button type="button" tabindex="-1" role="option" class="dd-o' + (i === sel.selectedIndex ? ' on' : '') + '" aria-selected="' + (i === sel.selectedIndex) + '" data-i="' + i + '"><i>✓</i><span>' + esc(o.text) + '</span></button>'; }).join('');
    document.body.appendChild(m); btn.classList.add('open'); btn.setAttribute('aria-expanded', 'true');
    var r;
    function place() {
      r = btn.getBoundingClientRect(); m.style.maxHeight = '340px'; var below = window.innerHeight - r.bottom - 14, above = r.top - 14;
      m.style.minWidth = Math.min(r.width, window.innerWidth - 16) + 'px';
      var up = m.offsetHeight > below && above > below; m.style.maxHeight = Math.max(120, Math.min(340, up ? above : below)) + 'px';
      m.style.left = Math.max(8, Math.min(window.innerWidth - m.offsetWidth - 8, r.left)) + 'px';
      m.style.top = (up ? r.top - m.offsetHeight - 6 : r.bottom + 6) + 'px';
    }
    place();
    var mark = function (i, see) { at = i; [].forEach.call(m.children, function (b, k) { b.classList.toggle('at', k === i); }); if (see && m.children[i]) m.children[i].scrollIntoView({ block: 'nearest' }); };
    var pick = function (i) {
      close(); if (i === sel.selectedIndex) return;
      sel.selectedIndex = i; sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true }));
    };
    var key = function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var k = e.key, n = opts.length;
      if (k === 'Tab') return close();
      e.stopImmediatePropagation(); e.preventDefault();
      if (k === 'Escape') close();
      else if (k === 'Enter' || (k === ' ' && !typed)) pick(at);
      else if (k === 'ArrowDown') mark(Math.min(n - 1, at + 1), true);
      else if (k === 'ArrowUp') mark(Math.max(0, at - 1), true);
      else if (k === 'Home') mark(0, true);
      else if (k === 'End') mark(n - 1, true);
      else if (k.length === 1) {   // typing jumps to the option that starts with it
        var t = Date.now(); typed = (t - typedAt > 900 ? '' : typed) + k.toLowerCase(); typedAt = t;
        for (var i = 0; i < n; i++) if (opts[i].text.toLowerCase().replace(/^[^\p{L}\p{N}]+/u, '').indexOf(typed) === 0) { mark(i, true); break; }
      }
    };
    var out = function (e) { if (m.contains(e.target)) return; if (e.type === 'resize') return place();   // e.g. the phone's keyboard going away
      if (e.type === 'scroll') { if (Math.abs(btn.getBoundingClientRect().top - r.top) > 2) close(); return; }
      e.stopPropagation(); e.preventDefault(); close(); };   // a click outside only closes the list
    function close() {
      ddClose = null; m.remove(); btn.classList.remove('open'); btn.setAttribute('aria-expanded', 'false');
      window.removeEventListener('keydown', key, true); ['click', 'scroll', 'resize'].forEach(function (ev) { window.removeEventListener(ev, out, true); });
    }
    ddClose = close; mark(at, true);
    m.addEventListener('mousemove', function (e) { var b = e.target.closest('.dd-o'); if (b) mark(+b.getAttribute('data-i')); });
    m.addEventListener('mousedown', function (e) { e.preventDefault(); });   // the focus stays on the button
    m.addEventListener('click', function (e) { e.stopPropagation(); var b = e.target.closest('.dd-o'); if (b) pick(+b.getAttribute('data-i')); });
    window.addEventListener('keydown', key, true);
    ['click', 'scroll', 'resize'].forEach(function (ev) { window.addEventListener(ev, out, true); });   // the click that opened it is already past this point
  }
  var SELDESC = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  function upgradeSelects(root) {
    (root.matches && root.matches('select') ? [root] : [].slice.call(root.querySelectorAll ? root.querySelectorAll('select') : [])).forEach(function (sel) {
      if (sel.hasAttribute('data-dd')) return;
      sel.setAttribute('data-dd', '');
      var btn = document.createElement('button'), text = document.createElement('span'); btn.type = 'button'; btn.className = 'dd ' + (sel.className || ''); btn.disabled = sel.disabled;
      btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false'); btn.appendChild(text);
      var paint = function () { var o = sel.options[sel.selectedIndex]; text.textContent = o ? o.text : ''; };
      Object.defineProperty(sel, 'value', { configurable: true, get: function () { return SELDESC.get.call(sel); }, set: function (v) { SELDESC.set.call(sel, v); paint(); } });
      sel.addEventListener('change', paint);
      sel.insertAdjacentElement('afterend', btn); paint();
      btn.addEventListener('click', function (e) { e.preventDefault(); openDrop(sel, btn); });
      btn.addEventListener('keydown', function (e) { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openDrop(sel, btn); } });
    });
  }
  (function () {
    var up = function (n) { upgradePickers(n); upgradeSelects(n); };
    var mo = new MutationObserver(function (muts) { muts.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType === 1) up(n); }); if (ddClose && m.removedNodes.length && !document.querySelector('.dd.open')) ddClose(); }); });
    mo.observe(document.body, { childList: true, subtree: true }); up(document.body);
  })();

  // ---- emoji: most used first, then a full picker with a box for any emoji ----
  var EMOJI_CATS = [
    ['😀', '😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 😉 😍 🥰 😘 😋 😎 🤓 🤩 🥳 😏 😴 🤔 😬 😮 😢 😭 😡 🤯 😱 🤗 🫡 💪 👍 👏 🙏 👀 🧑‍💻'],
    ['🐶', '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🦉 🦋 🐝 🐢 🐍 🐙 🐬 🐳 🌱 🌿 🍀 🌸 🌹 🌻 🌲 🌴 🌵 🍄 🌈 ☀️ 🌙 ⭐ ⚡ 🔥 💧 ❄️ 🌊'],
    ['🍎', '🍎 🍌 🍇 🍓 🍉 🍊 🍋 🥑 🥕 🌽 🥦 🍞 🧀 🥚 🍳 🥗 🍕 🍔 🌮 🍜 🍣 🍪 🍫 🍰 ☕ 🍵 🥤 🍺 🍷'],
    ['⚽', '⚽ 🏀 🏈 🎾 🏐 🏓 🥊 🏋️ 🚴 🏃 🧘 🏊 🎯 🎮 🎲 🎸 🎹 🥁 🎤 🎧 🎨 🎬 📚 ✍️ 🏆 🥇 🧩 ♟️'],
    ['🚗', '🚗 🚕 🚌 🚲 🛵 ✈️ 🚀 🚂 ⛵ 🏠 🏢 🏫 🏥 ⛪ 🏖️ 🏔️ 🗺️ 🧭 🌍'],
    ['💡', '💻 📱 ⌚ 📷 💡 🔋 🔧 🔨 🧰 🧹 🧺 🧼 🪥 🚿 🛏️ 🛒 💰 💳 ✉️ 📞 📅 📌 📎 📝 📖 🗂️ 🔑 🔒 🧠 💊 💉 🩺 🎁 🧸'],
    ['❤️', '❤️ 🧡 💛 💚 💙 💜 🖤 ✅ ❌ ⭕ ⚠️ ❓ ❗ 💯 🔔 ⏰ ⏳ ♻️ ➕ ➖ ✨ 🎉 🚫 ✔️ 🔁 🔴 🟢 🔵']
  ];
  function usedCount(field) {
    var n = {}; ['tasks', 'todos', 'projects', 'modes'].forEach(function (m) { live(m).forEach(function (x) { var v = x[field]; if (v) { v = field === 'color' ? String(v).toLowerCase() : v; n[v] = (n[v] || 0) + 1; } }); });
    return n;
  }
  function byUse(list, n) { var idx = {}; list.forEach(function (x, i) { if (idx[x] == null) idx[x] = i; }); return Object.keys(idx).sort(function (a, b) { return (n[b] || 0) - (n[a] || 0) || idx[a] - idx[b]; }); }
  function emojiButtons(t) {
    var n = usedCount('emoji'), all = byUse(Object.keys(n).concat(EMOJIS), n).slice(0, 23);
    if (t.emoji && all.indexOf(t.emoji) < 0) all.unshift(t.emoji);
    return all.map(function (e) { return '<button type="button" class="ep' + (e === t.emoji ? ' on' : '') + '" data-emoji="' + e + '">' + e + '</button>'; }).join('') + '<button type="button" class="ep ep-more" data-emoji-more data-tip="More emojis">＋</button>';
  }
  function pickEmoji(cur, done, used) {   // used: the first page is the ones used most
    var CATS = used ? [['🕘', byUse(Object.keys(usedCount('emoji')).concat(EMOJIS), usedCount('emoji')).slice(0, 48).join(' ')]].concat(EMOJI_CATS) : EMOJI_CATS, cats = CATS.map(function (c) { return c[1].split(' '); }), at = 0;
    var pop = popCard('pop-emoji', '<div class="em-tabs">' + CATS.map(function (c, i) { return '<button type="button" class="em-t' + (i ? '' : ' on') + '" data-cat="' + i + '">' + c[0] + '</button>'; }).join('') + '</div><div class="em-grid"></div>' +
      '<label class="field">Any other emoji <small>(type or paste it)</small><div class="join"><input class="em-in" maxlength="8" placeholder="🙂" autocomplete="off"><button type="button" class="btn primary" data-use>Use</button></div></label>' +
      '<div class="pop-act"><span class="sp"></span><button type="button" class="btn ghost" data-no>Cancel</button></div>');
    function paint() { pop.box.querySelector('.em-grid').innerHTML = cats[at].map(function (e) { return '<button type="button" class="ep' + (e === cur ? ' on' : '') + '" data-pick="' + e + '">' + e + '</button>'; }).join(''); pop.box.querySelectorAll('.em-t').forEach(function (b) { b.classList.toggle('on', +b.getAttribute('data-cat') === at); }); }
    paint();
    var use = function () { var v = pop.box.querySelector('.em-in').value.trim(); if (!v) return; pop.close(); done(v); };
    pop.box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-cat')) { at = +b.getAttribute('data-cat'); paint(); }
      else if (b.hasAttribute('data-pick')) { pop.close(); done(b.getAttribute('data-pick')); }
      else if (b.hasAttribute('data-use')) use();
      else if (b.hasAttribute('data-no')) pop.close();
    });
    pop.box.querySelector('.em-in').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); use(); } });
  }

  // ---- colors: your own colors are saved (synced); the ones you use most come first ----
  function savedColors() { var c = (S.state.cfg || {}).colors; return c && !c.del && c.list ? c.list.slice() : []; }
  function colorButtons(t) {
    var n = usedCount('color'), all = byUse(COLORS.concat(savedColors().map(function (c) { return c.toLowerCase(); })).concat(Object.keys(n)), n);
    if (t.color && all.indexOf(String(t.color).toLowerCase()) < 0) all.unshift(t.color);
    return all.map(function (c) { return '<button type="button" class="cp' + (String(c).toLowerCase() === String(t.color || '').toLowerCase() ? ' on' : '') + '" data-color="' + c + '" style="background:' + c + '"></button>'; }).join('') + '<button type="button" class="cp cp-more" data-color-more data-tip="Your own color">＋</button>';
  }
  function hex2hsv(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return [220, .5, .9];
    var r = parseInt(m[1].slice(0, 2), 16) / 255, g = parseInt(m[1].slice(2, 4), 16) / 255, b = parseInt(m[1].slice(4), 16) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0;
    if (d) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [Math.round(h * 60), mx ? d / mx : 0, mx];
  }
  function hsv2hex(h, s, v) {
    var f = function (n) { var k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return '#' + [f(5), f(3), f(1)].map(function (x) { return p2(Math.round(x * 255).toString(16)); }).join('');
  }
  function pickColor(cur, done) {
    var hsv = hex2hsv(cur), exact = /^#[0-9a-f]{6}$/i.test(cur || '') ? cur.toLowerCase() : '', pop = popCard('pop-color', '<div class="ck-sv"><i class="ck-th"></i></div><input type="range" class="ck-h" min="0" max="360" aria-label="Hue">' +
      '<div class="ck-row"><span class="ck-pv"></span><input class="ck-hex" maxlength="7" autocomplete="off" spellcheck="false" aria-label="Color code"></div>' +
      '<div class="pop-act"><span class="sp"></span><button type="button" class="btn ghost" data-no>Cancel</button><button type="button" class="btn primary" data-use>Use</button></div>');
    var sv = pop.box.querySelector('.ck-sv'), th = pop.box.querySelector('.ck-th'), hue = pop.box.querySelector('.ck-h'), hx = pop.box.querySelector('.ck-hex'), pv = pop.box.querySelector('.ck-pv');
    function paint(skipHex) {
      var c = hsv2hex(hsv[0], hsv[1], hsv[2]);
      sv.style.background = 'linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,' + hsv2hex(hsv[0], 1, 1) + ')';
      th.style.left = hsv[1] * 100 + '%'; th.style.top = (1 - hsv[2]) * 100 + '%'; th.style.background = c; pv.style.background = c; hue.value = hsv[0]; if (!skipHex) hx.value = c;
    }
    paint();
    var drag = function (e) { exact = ''; var r = sv.getBoundingClientRect(); hsv[1] = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); hsv[2] = 1 - Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)); paint(); };
    sv.addEventListener('pointerdown', function (e) { sv.setPointerCapture(e.pointerId); drag(e); sv.onpointermove = drag; });
    sv.addEventListener('pointerup', function () { sv.onpointermove = null; });
    hue.addEventListener('input', function () { exact = ''; hsv[0] = +hue.value; paint(); });
    hx.addEventListener('input', function () { var v = hx.value.trim(); if (/^#?[0-9a-f]{6}$/i.test(v)) { exact = ('#' + v.replace('#', '')).toLowerCase(); hsv = hex2hsv(v); paint(true); } });
    pop.box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-no')) pop.close();
      else if (b.hasAttribute('data-use')) { var c = exact || hsv2hex(hsv[0], hsv[1], hsv[2]); pop.close(); done(c); }
    });
  }
  // What you changed in the color list is one synced record: list = your own colors, order = the order the event editor shows
  // (empty: the ones used most first), hide = colors you deleted from the list (Google's 11 or your own).
  // Notes have their own record (noteColors), so the two lists never touch each other (user, 2026-12-23).
  function colorCfg(p) { var c = (S.state.cfg || {})[(p || EV_PAL).id]; c = c && !c.del ? c : {}; return { list: (c.list || []).slice(), order: (c.order || []).slice(), hide: (c.hide || []).slice() }; }
  function colorCfgPatch(c, p) { return E.opPut('cfg', { id: (p || EV_PAL).id, list: c.list.slice(-200), order: c.order, hide: c.hide }, by(), now()); }
  // One of Google's 11 colors can be written two ways (its number, or its code once Google made it a label): the same color.
  function colorHex(k) { k = String(k || '').toLowerCase(); return GCOLORS[k] || k; }
  function colorKeys(hex) { return [hex].concat(Object.keys(GCOLORS).filter(function (k) { return GCOLORS[k] === hex; })); }
  function notColor(hex) { return function (k) { return colorHex(k) !== hex; }; }
  function saveColor(c, p) {
    c = String(c).toLowerCase(); var cf = colorCfg(p), hidden = cf.hide.filter(notColor(c)), known = cf.list.some(function (k) { return colorHex(k) === c; });
    if (known && hidden.length === cf.hide.length) return;
    cf.hide = hidden; if (!known) cf.list.push(c);
    apply(colorCfgPatch(cf, p));
  }
  function inOrder(hexes, order) {
    var at = {}; order.forEach(function (k, i) { k = colorHex(k); if (at[k] == null) at[k] = i; });
    return !order.length ? hexes : hexes.map(function (h, i) { return [at[h] == null ? 1e6 + i : at[h], h]; }).sort(function (a, b) { return a[0] - b[0]; }).map(function (x) { return x[1]; });
  }
  // The event colors on the list, each color once, in your order; with no order set, the ones used most come first.
  function evColorList() {
    var cf = colorCfg(), hid = {}, use = {}, code = {}, all = evAll();
    cf.hide.forEach(function (k) { hid[colorHex(k)] = 1; });
    Object.keys(all).forEach(function (id) { var c = all[id].color; if (!c) return; var h = colorHex(c); use[h] = (use[h] || 0) + 1; if (String(c).charAt(0) === '#') code[h] = 1; });
    var hexes = Object.keys(GCOLORS).map(colorHex).concat(cf.list.map(colorHex), Object.keys(use)).filter(function (h) { return !hid[h] && /^#[0-9a-f]{6}$/.test(h); });
    return inOrder(byUse(hexes, use), cf.order).map(function (h) { var ks = colorKeys(h); return ks[1] && !code[h] ? ks[1] : h; });
  }
  // The events with this color that can be edited (read-only calendars can't).
  function eventsOfColor(hex) { var all = evAll(); return Object.keys(all).filter(function (id) { var e = all[id]; return e.color && !e.ro && colorHex(e.color) === hex; }); }
  // One color becomes another on every event that has it: { patch, n }. A repeating event changes as a series when most of it
  // has the color (its other-colored occurrences stay), else only the occurrences that have it. avoid = the event open in the editor.
  function recolorPatch(hex, to, avoid) {
    var all = evAll(), ids = eventsOfColor(hex), patch = {}, series = {}, size = {}, done = {};
    var put = function (e, more) { var c = Object.assign(JSON.parse(JSON.stringify(e)), more); ['synced', 'gupd', 'pushed', 'clr', 'fts'].forEach(function (k) { delete c[k]; }); c.color = to; mergePatch(patch, E.opPut('events', c, by(), now())); };
    Object.keys(all).forEach(function (id) { var k = all[id].series; if (k) size[k] = (size[k] || 0) + 1; });
    ids.forEach(function (id) {
      var e = all[id];
      if (e.series) return (series[e.series] = series[e.series] || []).push(id);
      if (e.virt) { if (!done[e.virt]) put(S.state.events[e.virt]); done[e.virt] = 1; return; }   // not on Google yet: the series is one record
      put(e);
    });
    Object.keys(series).forEach(function (k) {
      var L = series[k];
      if (L.length * 2 < size[k]) return L.forEach(function (id) { put(all[id], { scope: 'one', keepRule: true }); });
      // The change travels on one occurrence: not the one being edited, nor one with a change still on its way to Google.
      var free = L.filter(function (id) { var r = S.state.events[id]; return id !== avoid && !(r && !(r.synced && r.synced >= (r.ts || 0))); });
      put(all[free[0] || L.filter(function (id) { return id !== avoid; })[0] || L[0]], { scope: 'all', keepRule: true, chg: ['color'], cwas: { to: to, from: colorKeys(hex) } });
    });
    return { patch: patch, n: ids.length };
  }
  // ---- the notes' colors: the app's 8, your own, and any a note has ----
  function noteColor(n) { return String(n.color || COLORS[6]).toLowerCase(); }
  // The first time, the list starts as the old row of circles (same colors, same order). Written with the oldest possible date,
  // so a list already changed on another device always wins over it. Not an undo step.
  function startNoteColors() {
    if ((S.state.cfg || {})[NOTE_PAL.id]) return;
    var n = usedCount('color'), row = byUse(COLORS.concat(savedColors().map(function (c) { return c.toLowerCase(); }), Object.keys(n)), n).filter(function (h) { return /^#[0-9a-f]{6}$/.test(h); }), was = S.undoing;
    S.undoing = true; try { apply(E.opPut('cfg', { id: NOTE_PAL.id, list: row.filter(function (c) { return COLORS.indexOf(c) < 0; }), order: row, hide: [] }, by(), 1)); } finally { S.undoing = was; }
  }
  function noteColorList() {
    var cf = colorCfg(NOTE_PAL), use = {}, hid = {};
    cf.hide.forEach(function (k) { hid[k] = 1; });
    live('notes').forEach(function (x) { var h = noteColor(x); use[h] = (use[h] || 0) + 1; });
    return inOrder(byUse(COLORS.concat(cf.list, Object.keys(use)), use), cf.order).filter(function (h) { return !hid[h] && /^#[0-9a-f]{6}$/.test(h); });
  }
  function notesOfColor(hex) { return live('notes').filter(function (x) { return noteColor(x) === hex; }); }
  function recolorNotes(hex, to) {
    var patch = {}, L = notesOfColor(hex);
    L.forEach(function (x) { mergePatch(patch, E.opPut('notes', Object.assign({}, x, { color: to, anchor: x.anchor || x.ts }), by(), now())); });   // anchor: the pop-up times stay the same
    return { patch: patch, n: L.length };
  }
  // What the color grid works on. max = how many show before "Expand" (rows of 8).
  var EV_PAL = { id: 'colors', max: 24, one: 'event', many: 'events', list: evColorList, uses: eventsOfColor, recolor: recolorPatch, show: String, keep: String },
    NOTE_PAL = { id: 'noteColors', max: 16, one: 'note', many: 'notes', list: noteColorList, uses: notesOfColor, recolor: recolorNotes, show: noteVivid, keep: notePale };
  // Changes (to = the new color) or deletes (to = '') a color of the list, on every event (or note) that has it. One step for Ctrl/⌘+Z.
  function changeColor(hex, to, o) {
    var p = o.pal || EV_PAL, cf = colorCfg(p), L = p.list(), white = '#ffffff', seen = {}, r = to || hex !== white ? p.recolor(hex, to || white, o.avoid) : { patch: {}, n: 0 };
    cf.order = L.map(function (k) { return colorHex(k) === hex ? to : k; }).filter(function (k) { var h = colorHex(k); return h && !seen[h] && (seen[h] = 1); });
    cf.list = cf.list.filter(notColor(hex)); cf.hide = cf.hide.filter(notColor(hex)).concat(colorKeys(hex));
    if (to) { cf.hide = cf.hide.filter(notColor(to)); if (!cf.list.some(function (k) { return colorHex(k) === to; })) cf.list.push(to); }
    apply(mergePatch(r.patch, colorCfgPatch(cf, p))); S.ev = null; S.evIx = null;
    if (o.recolored) o.recolored(hex, to || white);
    if (r.n) toast('🎨 ' + r.n + ' ' + (r.n === 1 ? p.one : p.many) + (to ? ' changed color' : ' turned white'));
  }
  // The color grid (event and note editors, and "Edit colors"): drag a box to move it, ✕ deletes the color. Clicking picks it
  // (o.pick) or changes it on every event or note (no o.pick). o.pal = whose colors. The first rows show; "Expand" shows the rest.
  // Small boxes in a row: as many as fit, or a few less when that would leave one or two alone on the last row (17 with room for 8 → 6, 6, 5).
  function gridCols(n, max) {
    if (n <= max) return Math.max(1, n);
    for (var c = max, best = max, b = 0; c >= Math.max(3, Math.ceil(max * .7)); c--) { var r = (n % c || c) / c; if (r >= .5) return c; if (r > b) { b = r; best = c; } }
    return best;
  }
  function colorGrid(host, o) {
    var open = !!o.small, d = null, dropped = 0, P = o.pal || EV_PAL;
    host.classList.add('cg');
    function draw() {
      var L = P.list(), cur = o.cur ? colorHex(o.cur()) : '', g0 = host.querySelector('.cg-g'), top = g0 ? g0.scrollTop : null;
      if (cur && !L.some(function (k) { return colorHex(k) === cur; })) L.unshift(cur);
      var more = L.length - P.max;
      host.innerHTML = '<div class="cg-g">' + L.map(function (k, i) {
        var h = colorHex(k);
        return '<div class="cg-b' + (h === cur ? ' on' : '') + '" role="button" tabindex="0" data-k="' + esc(k) + '"' + (i >= P.max && !open ? ' hidden' : '') + ' data-tip="' + esc(P.id === 'noteColors' ? P.show(h) : GCOLOR_NAMES[colorKeys(h)[1]] || h) + '"><i style="background:' + esc(P.show(h)) + '"></i><button type="button" class="cg-x" tabindex="-1" aria-label="Delete this color">✕</button></div>';
      }).join('') + '</div>' + (more > 0 && !o.small ? '<button type="button" class="cg-more">' + (open ? 'Collapse' : 'Expand · ' + more + ' more') + '</button>' : '') + (L.length ? '' : '<p class="muted">No colors on the list.</p>');
      if (o.small) fit(top);
      if (o.drawn) o.drawn();
    }
    // o.small (event editor, user, 2026-12-25): small boxes beside the title and calendar. Up to 3 rows, more scroll inside.
    function fit(top) {
      var g = host.querySelector('.cg-g'), w = host.clientWidth - 6; if (!g || w < 60) return;
      g.style.setProperty('--n', gridCols(g.children.length, Math.floor((w + 4) / 35)));
      var on = g.querySelector('.on'); if (top != null) g.scrollTop = top;
      if (on && (on.offsetTop + on.offsetHeight > g.scrollTop + g.clientHeight || on.offsetTop < g.scrollTop)) g.scrollTop = on.offsetTop - 6;
    }
    if (o.small) { host.classList.add('small'); if (window.ResizeObserver) { var seen = 0; new ResizeObserver(function () { if (host.clientWidth !== seen) { seen = host.clientWidth; fit(); } }).observe(host); } }
    var changed = function () { draw(); if (o.changed) o.changed(); };
    var recolor = function (h, to) { var clean = edBase && !edDirty(); changeColor(h, to, o); changed(); if (clean) edBase.sig = edSig(edBase.f); };   // saved already: nothing to discard in the editor behind
    var act = function (box) {
      var k = box.getAttribute('data-k'), h = colorHex(k);
      if (o.pick) { o.pick(k); return draw(); }
      pickColor(P.show(h), function (c) { c = c.toLowerCase(); if (c !== P.show(h)) recolor(h, P.keep(c)); });
    };
    host.addEventListener('click', function (e) {
      if (Date.now() - dropped < 350) return;
      if (e.target.closest('.cg-more')) { open = !open; return draw(); }
      var box = e.target.closest('.cg-b'); if (!box) return;
      if (!e.target.closest('.cg-x')) return act(box);
      var h = colorHex(box.getAttribute('data-k')), n = h === '#ffffff' ? 0 : P.uses(h).length, del = function () { recolor(h, ''); };
      if (n) confirmBox('Delete this color?', (n === 1 ? '1 ' + P.one + ' has it and turns' : n + ' ' + P.many + ' have it and turn') + ' white.', 'Delete', del, true); else del();
    });
    host.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('cg-b')) { e.preventDefault(); act(e.target); } });
    // Dragging: a mouse moves the box right away, a finger holds it first (so the page still scrolls).
    function begin() {
      var r = d.box.getBoundingClientRect(); d.on = true;
      d.ghost = d.box.cloneNode(true); d.ghost.classList.add('cg-ghost'); d.ghost.style.width = r.width + 'px'; d.ghost.style.height = r.height + 'px';
      d.dx = d.x - r.left; d.dy = d.y - r.top; document.body.appendChild(d.ghost); d.box.classList.add('cg-src'); at(d.x, d.y);
    }
    function at(x, y) { d.ghost.style.left = x - d.dx + 'px'; d.ghost.style.top = y - d.dy + 'px'; }
    var move = function (e) {
      if (!d || e.pointerId !== d.pid) return;
      if (!d.on) { if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 6) return; if (d.touch) return stop(); begin(); }
      at(e.clientX, e.clientY);
      var over = document.elementFromPoint(e.clientX, e.clientY); over = over && over.closest('.cg-b');
      if (!over || over === d.box || over.parentNode !== d.box.parentNode) return;
      var after = !!(d.box.compareDocumentPosition(over) & 4); over.parentNode.insertBefore(d.box, after ? over.nextSibling : over);
    };
    var hold = function (e) { if (d && d.on) e.preventDefault(); };
    function stop(e) {
      if (!d) return; var was = d; d = null; clearTimeout(was.timer);
      document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', stop); document.removeEventListener('pointercancel', stop); document.removeEventListener('touchmove', hold);
      if (!was.on) return;
      was.ghost.remove(); dropped = Date.now();
      if (e && e.type === 'pointerup') { var cf = colorCfg(P); cf.order = [].map.call(host.querySelectorAll('.cg-b'), function (b) { return b.getAttribute('data-k'); }); apply(colorCfgPatch(cf, P)); }
      changed();
    }
    host.addEventListener('pointerdown', function (e) {
      var box = e.target.closest('.cg-b'); if (!box || d || e.target.closest('.cg-x') || (e.pointerType === 'mouse' && e.button !== 0)) return;
      d = { box: box, x: e.clientX, y: e.clientY, pid: e.pointerId, touch: e.pointerType !== 'mouse', on: false };
      if (d.touch) d.timer = setTimeout(function () { if (d && !d.on) { begin(); try { navigator.vibrate && navigator.vibrate(15); } catch (x) {} } }, 380);
      document.addEventListener('pointermove', move); document.addEventListener('pointerup', stop); document.addEventListener('pointercancel', stop); document.addEventListener('touchmove', hold, { passive: false });
    });
    host.addEventListener('contextmenu', function (e) { if (d && d.touch) e.preventDefault(); });
    draw();
    return { draw: draw, open: function () { open = true; draw(); } };
  }
  // "Edit colors" (event and note editors): the same grid; a click changes the color. Every change is saved at once.
  function colorManager(o) {
    var P = o.pal || EV_PAL, pop = popCard('pop-colors', '<h3>Colors</h3><p class="muted">Click a color to change it on all its ' + P.many + '. Drag to reorder.</p><div class="cm-list' + (P.max === 16 ? ' cm-8' : '') + '"></div>' +
      '<div class="pop-act"><button type="button" class="btn ghost" data-cm="reset" data-tip="Show every color again, the ones used most first">Reset</button><button type="button" class="btn" data-cm="new">＋ New</button><span class="sp"></span><button type="button" class="btn primary" data-cm="done">Done</button></div>');
    var grid = colorGrid(pop.box.querySelector('.cm-list'), o);
    pop.box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-cm]'), w = b && b.getAttribute('data-cm'); if (!w) return;
      if (w === 'done') pop.close();
      else if (w === 'reset') { var cf = colorCfg(P); cf.hide = []; cf.order = []; apply(colorCfgPatch(cf, P)); grid.draw(); o.changed(); }
      else if (w === 'new') pickColor('', function (c) { saveColor(P.keep(c), P); grid.open(); o.changed(); });
    });
  }

  // ---- card libraries: a row of cards you scroll sideways (tap a card to pick it; "Show all" opens the whole row) ----
  function cardRow(label, cards, cur, group) {
    return '<div class="cl"><div class="cl-head"><span>' + label + '</span><button type="button" class="cl-exp" data-cl-exp>Show all</button></div><div class="cl-row">' + (cards.length ? cards.map(function (c) {
      return '<button type="button" class="cl-card' + (c.v === cur ? ' on' : '') + '" data-cl="' + esc(c.v) + '" style="--c:' + esc(c.color || 'var(--line)') + '"><span class="cl-e">' + esc(c.emoji || '') + '</span><span class="cl-n">' + esc(c.name) + '</span></button>';
    }).join('') : '<span class="muted">None yet</span>') + '</div></div>';
  }
  function cardClick(f, b) {
    var g = b.closest('.cl-group'), inp = g && g.querySelector('input[type=hidden]'); if (!inp) return;
    var v = b.getAttribute('data-cl'), was = b.classList.contains('on');
    inp.value = was && g.hasAttribute('data-toggle') ? '' : v;
    g.querySelectorAll('.cl-card').forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-cl') === inp.value); });
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function celebrateHook(patch) {
    if (PLATFORM !== 'android' || !B.celebrate) return;
    var hit = false, st = S.state;
    Object.keys(patch.comps || {}).forEach(function (k) { var n = patch.comps[k], o = (st.comps || {})[k]; if (n && !n.del && !n.undone && !(o && !o.undone && !o.del)) hit = true; });
    Object.keys(patch.sess || {}).forEach(function (k) { var n = patch.sess[k], o = (st.sess || {})[k]; if (n && n.done && !(o && o.done)) hit = true; });
    if (hit) { try { B.celebrate(); } catch (e) {} }
  }

  // ---- away and back (see AWAY) ----
  function quickIfFree() {
    if (S.mode !== 'main' || S.modalOpen || S.stepsBox || S.noteEdit || S.dragging || S.pv || S.tpl || S.view === 'quick' || !S.state || setupStep()) return;
    if (document.querySelector('.modal-bg')) return;
    S.view = 'quick'; S.project = ''; render(); window.scrollTo(0, 0);
  }
  function markSeen() { try { localStorage.setItem('scaffold-seen', JSON.stringify({ t: Date.now(), boot: launchInfo().boot || 0 })); } catch (e) {} }
  // Computers: the screen was off (asleep or locked) while the window stayed in front.
  function screenBack() {
    if (PLATFORM !== 'desktop' || document.hidden) return;
    var l = launchInfo(); if (!l.on || l.on === S.offSeen || l.on < l.off) return;
    S.offSeen = l.on; if (l.on - l.off >= AWAY_OFF && !l.notif) quickIfFree();
  }
  document.addEventListener('visibilitychange', function () {
    if (S.mode !== 'main') return;
    if (document.hidden) { var a = launchInfo(); S.hid = { t: Date.now(), off: (a.idle || 0) >= 55 }; return markSeen(); }   // nobody touched the computer for a while: its screen went to sleep
    var h = S.hid, l = launchInfo(); S.hid = null; if (!h) return;
    var off = PLATFORM === 'desktop' && (h.off || (l.off && Math.abs(l.off - h.t) < 5000));
    S.offSeen = l.on; if (!l.notif && Date.now() - h.t >= (off ? AWAY_OFF : AWAY)) quickIfFree();
  });
  window.addEventListener('pagehide', function () { if (S.mode === 'main') markSeen(); });

  window.setMode = function (mode, task) {
    if (mode === 'join') { S.mode = 'main'; S.modeTask = ''; render(); return joinWith(task); }
    S.mode = mode || 'main'; S.modeTask = task || ''; S.popAt = 0; S.popBeg = ''; if (!S.modalOpen) render();
  };
  render();
  if (S.joinAtStart) setTimeout(function () { joinWith(S.joinAtStart); S.joinAtStart = ''; }, 600);
})();
