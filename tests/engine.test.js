// Run: node tests/engine.test.js   (also writes tests/fixture-out.json, which the Android self-test compares against)
const E = require('../shared/engine.js');
// These tests use locks and modes: Strict features on (it starts off for non-dev users).
const emptyOff = E.emptyState; E.emptyState = () => { const s = emptyOff(); s.cfg.strict = { id: 'strict', on: true, ts: 1, by: 'T' }; return s; };
const assert = require('assert');
const fs = require('fs');
const path = require('path');

let pass = 0;
function t(name, fn) { try { fn(); pass++; } catch (e) { console.error('FAIL', name, '\n', e.message); process.exitCode = 1; } }

const day = new Date(2026, 10, 9); // Mon 9 Nov 2026
const at = (hhmm) => E.at(day.getTime(), hhmm);

t('a "this and following" split keeps the habit link, mode and reminders on the new part (drag without them)', () => {
  const s = E.emptyState();
  s.events.a = { id: 'a', title: 'German', gid: 'S1', start: at('07:00'), end: at('08:00'), rrule: 'RRULE:FREQ=DAILY', link: { k: 'habit', id: 'h1', o: 'a' }, mode: 'full', rem: [{ m: 10, push: 'nag' }], ts: 1, by: 'A' };
  s.events.b = { id: 'b', title: 'German', gid: 'S2', series: 'S1', scope: 'following', start: at('09:00'), end: at('10:00'), ts: 2, by: 'A' };   // a drag: no link / mode / rem
  s.events.c = { id: 'c', title: 'German', gid: 'S3', series: 'S2', scope: 'following', start: at('11:00'), end: at('12:00'), ts: 3, by: 'A' };   // split again
  const inst = (gid) => ({ id: 'x', gid: gid + '_20261110', series: gid, start: at('09:00') });
  const L = E.linkOf(E.linkIndex(s), inst('S3'));
  assert.ok(L && L.link.id === 'h1' && L.mode === 'full', 'link and mode reach the newest part');
  assert.deepStrictEqual(E.remOf(E.remIndex(s), inst('S2'), 'x'), [{ m: 10, push: 'nag' }], 'reminders too');
  s.events.c.link = { k: '', id: '' };   // unlinked on purpose: stays unlinked
  assert.strictEqual(E.linkOf(E.linkIndex(s), inst('S3')), null);
});

t('links survive: records with settings are never cleaned up, series records stay, and new devices get ongoing series', () => {
  const now = at('12:00'), old = now - 3 * 86400e3;
  const rec = (x) => Object.assign({ id: 'r', gid: 'G1', title: 'T', start: old, end: old + 3600e3, ts: old, synced: old + 1, by: 'A' }, x);
  assert.strictEqual(E.snapshot && true, true);
  // a plain synced copy is cleaned up after an hour; anything with a link, mode or reminders is not
  const st = E.emptyState();
  st.events.a = rec({ id: 'a' });
  st.events.b = rec({ id: 'b', link: { k: 'habit', id: 'h', o: 'b' } });
  st.events.c = rec({ id: 'c', mode: 'full' });
  st.events.d = rec({ id: 'd', rem: [{ m: 10, push: 'nag' }] });
  st.events.e = rec({ id: 'e', series: 'S0', scope: 'following' });   // a split: the new series' links depend on it
  st.events.f = rec({ id: 'f', series: 'S0', scope: 'one' });          // an edited single day: Google has it
  E.dropPulledCopies(st, now);
  assert.deepStrictEqual(Object.keys(st.events).sort(), ['b', 'c', 'd', 'e'], 'only the plain copies are cleaned up');
  // snapshots (what a new device receives): an ongoing series started long ago is kept, ended ones go
  const sn = E.emptyState();
  sn.events.run = rec({ id: 'run', link: { k: 'habit', id: 'h', o: 'run' }, start: now - 90 * 86400e3, end: now - 90 * 86400e3 + 3600e3, rrule: 'RRULE:FREQ=DAILY', ts: now });
  sn.events.cut = rec({ id: 'cut', start: now - 90 * 86400e3, end: now - 90 * 86400e3 + 3600e3, rrule: 'RRULE:FREQ=DAILY;UNTIL=20260801T000000Z', ts: now, synced: 0, link: { k: 'habit', id: 'h', o: 'cut' } });
  sn.events.once = rec({ id: 'once', start: now - 90 * 86400e3, end: now - 90 * 86400e3 + 3600e3, ts: now, synced: 0, link: { k: 'habit', id: 'h', o: 'once' } });
  const snap = E.snapshot(sn, now);
  assert.deepStrictEqual(Object.keys(snap.events), ['run'], 'the running series stays, the ended series and the old single event go');
});

t('a link stored on the Google event is the last resort; an explicit unlink still wins', () => {
  const s = E.emptyState();
  const copy = { id: 'g_1', gid: 'S9_20261201', series: 'S9', start: 1, end: 2, glink: { k: 'habit', id: 'h1', o: 'o1' }, gmode: 'full', grem: [{ m: 5, push: 'nudge' }] };
  const L = E.linkOf(E.linkIndex(s), copy);
  assert.ok(L && L.link.id === 'h1' && L.o === 'o1' && L.mode === 'full', 'no record at all: the Google copy keeps the link');
  assert.deepStrictEqual(E.remOf(E.remIndex(s), copy, 'g_1'), [{ m: 5, push: 'nudge' }]);
  s.events.u = { id: 'u', gid: 'S9_20261201', series: 'S9', link: { k: '', id: '', o: 'o1' }, start: 1, end: 2, ts: 5, by: 'A' };   // the user unlinked it on purpose
  assert.strictEqual(E.linkOf(E.linkIndex(s), copy), null, 'unlinked on purpose stays unlinked');
});

t('strict features switch: off = no lock and no mode, settings kept; default on only for the dev', () => {
  const s = emptyOff();
  Object.assign(s.tasks, E.opPut('tasks', { id: 'h1', title: 'Study', repeat: 'weekdays', due: '10:00', dueOn: true, lock: true, push: 'nag' }, 'A', at('06:00')).tasks);
  s.cfg.modeOn = { id: 'modeOn', mode: 'full', at: at('09:00'), until: 0, ts: at('09:00'), by: 'A' };
  const late = at('11:00');
  assert.strictEqual(E.strictOn(s), false);
  assert.strictEqual(E.compute(s, late).lock, null, 'no lock while off');
  assert.strictEqual(E.activeMode(s, late), null, 'no mode while off');
  assert.strictEqual(s.tasks.h1.lock, true, 'the lock setting is kept');
  s.cfg.dev = { id: 'dev', on: true, ts: 1, by: 'A' };
  assert.strictEqual(E.strictOn(s), true, 'dev devices start on');
  s.cfg.strict = { id: 'strict', on: false, ts: 2, by: 'A' };
  assert.strictEqual(E.strictOn(s), false, 'the switch wins over the default');
  s.cfg.strict = { id: 'strict', on: true, ts: 3, by: 'A' };
  assert.ok(E.compute(s, late).lock, 'lock comes back when turned on');
  assert.ok(E.activeMode(s, late), 'mode comes back when turned on');
});
const base = () => {
  const s = E.emptyState();
  Object.assign(s.tasks, E.opTask({ id: 'read', title: 'Read', emoji: '📖', dueOn: true, due: '21:00', rfrom: '20:00', rto: '21:00', push: 'nag', lock: true, kind: 'timer', minutes: 20, remind: 30 }, 'A', at('08:00')).tasks);
  Object.assign(s.tasks, E.opTask({ id: 'teeth', title: 'Brush teeth', emoji: '🪥', dueOn: true, due: '07:00', rfrom: '06:30', rto: '07:00', push: 'nag', lock: true, kind: 'check', remind: 15 }, 'A', at('06:00')).tasks);
  Object.assign(s.tasks, E.opTask({ id: 'study', title: 'Study', emoji: '📚', dueOn: true, due: '18:00', rfrom: '14:00', rto: '18:00', push: 'nag', days: [1, 3, 5], remind: 60 }, 'A', at('06:00')).tasks);
  Object.assign(s.tasks, E.opTask({ id: 'gym', title: 'Gym', emoji: '🏋️', dueOn: true, due: '11:00', rfrom: '10:00', rto: '11:00', push: 'nudge', days: [2, 4] }, 'A', at('06:00')).tasks);
  return s;
};

t('scheduling by weekday', () => {
  const r = E.compute(base(), at('12:00'));
  assert.deepStrictEqual(r.items.map(i => i.id), ['teeth', 'study', 'read']);
});

t('lock at deadline, until done or 23:30', () => {
  const s = base();
  assert.strictEqual(E.compute(s, at('06:59')).lock, null);
  assert.strictEqual(E.compute(s, at('07:00')).lock.id, 'teeth');
  E.merge(s, E.opComplete('teeth', 'full', 'B', at('07:05')));
  assert.strictEqual(E.compute(s, at('07:06')).lock, null);
  assert.strictEqual(E.compute(s, at('20:59')).lock, null);
  assert.strictEqual(E.compute(s, at('21:00')).lock.id, 'read');
  assert.strictEqual(E.compute(s, at('23:31')).lock, null, 'lock ends at 23:30');
});

t('old levels read as push + lock', () => {
  assert.strictEqual(E.pushOf({ level: 1 }, 'habit'), 'nudge');
  assert.strictEqual(E.pushOf({ level: 4 }, 'habit'), 'nag');
  assert.strictEqual(E.lockOf({ level: 3 }), true);
  assert.strictEqual(E.lockOf({ level: 2 }), false);
  assert.strictEqual(E.pushOf({ level: 1 }, 'todo'), 'off', 'old someday task');
  const s = E.emptyState();
  Object.assign(s.tasks, E.opTask({ id: 'old', title: 'Old', start: '07:00', due: '08:00', level: 4, remind: 15 }, 'A', at('06:00')).tasks);
  assert.strictEqual(E.compute(s, at('07:30')).lock, null, 'no more lock from start');
  assert.strictEqual(E.compute(s, at('08:00')).lock.id, 'old');
  assert.deepStrictEqual(E.reminderTimes(s.tasks.old, E.compute(s, at('06:00')).items[0]).slice(0, 3).map(E.hhmm), ['07:00', '07:10', '07:20']);
});

t('lock needs a deadline; push off means no reminders', () => {
  const s = E.emptyState();
  Object.assign(s.tasks, E.opTask({ id: 'h', title: 'H', push: 'off', lock: true }, 'A', at('06:00')).tasks);
  assert.strictEqual(E.compute(s, at('23:50')).lock, null);
  assert.deepStrictEqual(E.dueReminders(s, at('00:00'), at('23:59')), []);
  assert.strictEqual(E.compute(s, at('23:50')).items[0].status, 'open', 'no deadline: never late');
});

t('pause frees everything and is last-writer-wins', () => {
  const s = base();
  E.merge(s, E.opPause(true, 'B', at('07:01')));
  assert.strictEqual(E.compute(s, at('07:02')).lock, null);
  assert.deepStrictEqual(E.dueReminders(s, at('06:00'), at('21:30')), []);
  E.merge(s, E.opPause(false, 'C', at('07:00'))); // older: ignored
  assert.strictEqual(s.pause.on, true);
  E.merge(s, E.opPause(false, 'C', at('07:03')));
  assert.strictEqual(E.compute(s, at('07:04')).lock.id, 'teeth');
});

t('snooze lifts a lock for 10 min, max 2 per day', () => {
  const s = base();
  const p1 = E.opSnooze(s, 'teeth', 'A', at('07:00')); E.merge(s, p1);
  assert.strictEqual(E.compute(s, at('07:05')).lock, null);
  assert.strictEqual(E.compute(s, at('07:10')).lock.id, 'teeth');
  E.merge(s, E.opSnooze(s, 'teeth', 'A', at('07:10')));
  assert.strictEqual(E.opSnooze(s, 'teeth', 'A', at('07:20')), null);
});

t('reminder times: window, last hour, deadline, late', () => {
  const s = base();
  const it = E.compute(s, at('12:00')).items.find(i => i.id === 'read');
  const times = E.reminderTimes(it.task, it).map(E.hhmm);
  assert.deepStrictEqual(times.slice(0, 8), ['20:00', '20:10', '20:20', '20:30', '20:40', '20:50', '21:00', '21:20']);
  const st = E.compute(s, at('12:00')).items.find(i => i.id === 'study');
  assert.deepStrictEqual(E.reminderTimes(st.task, st).map(E.hhmm).slice(0, 6), ['14:00', '15:00', '16:00', '17:00', '17:10', '17:20']);
});

t('due reminders: one per task, popup for nag', () => {
  const s = base();
  E.merge(s, E.opComplete('teeth', 'full', 'A', at('07:10')));
  const r = E.dueReminders(s, at('13:59'), at('14:00'));
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0].id, 'study');
  assert.strictEqual(r[0].popup, true);
  assert.strictEqual(E.dueReminders(s, at('14:00'), at('14:30')).length, 0);
});

t('next event', () => {
  const s = base();
  E.merge(s, E.opComplete('teeth', 'full', 'A', at('07:10')));
  assert.strictEqual(E.compute(s, at('12:00')).next, at('14:00'));
  E.merge(s, E.opComplete('study', 'full', 'A', at('12:00')));
  assert.strictEqual(E.compute(s, at('12:01')).next, at('20:00'));
});

t('merge is order independent', () => {
  const a = base(), b = base();
  const p = [E.opComplete('read', 'tiny', 'A', at('20:10')), E.opUndo('read', 'B', at('20:11')), E.opPause(true, 'C', at('20:12')), E.opComplete('read', 'full', 'D', at('20:13'))];
  p.forEach(x => E.merge(a, x));
  p.slice().reverse().forEach(x => E.merge(b, x));
  assert.deepStrictEqual(a, b);
  assert.strictEqual(E.merge(a, p[3]), false, 'idempotent');
});

t('chunks stay small and merge back', () => {
  const s = base();
  for (let i = 0; i < 300; i++) s.comps['read@2026-10-' + String(1 + (i % 28)).padStart(2, '0') + 'x' + i] = { kind: 'full', ts: i, by: 'A' };
  const cs = E.chunks(s);
  cs.forEach(c => assert.ok(JSON.stringify(c).length < 2900, 'chunk too big: ' + JSON.stringify(c).length));
  const back = E.emptyState(); cs.forEach(c => E.merge(back, c));
  assert.deepStrictEqual(back.comps, s.comps);
  assert.deepStrictEqual(back.tasks, s.tasks);
});

t('stats', () => {
  const s = base();
  E.merge(s, E.opComplete('teeth', 'full', 'A', at('07:10')));
  const st = E.stats(s, at('22:00'));
  const teeth = st.tasks.find(x => x.id === 'teeth');
  assert.strictEqual(teeth.cells[teeth.cells.length - 1].s, 'full');
  const read = st.tasks.find(x => x.id === 'read');
  assert.strictEqual(read.cells[read.cells.length - 1].s, 'miss');
  assert.ok(st.week > 0 && st.week < 1);
});

t('habit squares: one per cycle, streak counts cycles', () => {
  const s = E.emptyState();
  Object.assign(s.tasks, E.opTask({ id: 'w', title: 'Book', repeat: 'week', dueDay: 5, from: '2026-10-18', dueOn: true, due: '20:00' }, 'A', E.at(E.fromKey('2026-10-18'), '06:00')).tasks);
  const now = E.at(E.fromKey('2026-11-12'), '12:00');
  E.merge(s, E.opSetDone('w', 'W2026-11-01', true, 'A', now, s));
  E.merge(s, E.opSetDone('w', 'W2026-10-25', true, 'A', now, s));
  const st = E.stats(s, now, 28).tasks[0];
  assert.deepStrictEqual(st.cells.map(c => c.s), ['miss', 'full', 'full', 'pending'], '4 weeks = 4 squares (28 days would have been 28)');
  assert.strictEqual(st.streak, 2, 'two full weeks in a row; the open week does not break it');
  assert.strictEqual(E.stats(s, now, 2).tasks[0].cells.length, 2, 'the number of squares is a number of cycles');
});

t('late tasks keep nagging every 20 min', () => {
  const r = E.dueReminders(base(), at('07:19'), at('07:20'));
  assert.deepStrictEqual(r.map(x => x.id + ':' + x.popup), ['teeth:true']);
});


t('inactive habits are skipped', () => {
  const s = base(); s.tasks.read.active = false;
  assert.ok(!E.compute(s, at('12:00')).items.some(i => i.id === 'read'));
});

const addTodo = (s, o) => Object.assign(s.todos, E.opPut('todos', o, 'A', at('06:00')).todos);

t('task with a deadline: on its day, then late until done; reminders every day before it', () => {
  const s = base();
  addTodo(s, { id: 'buy', title: 'Buy X', date: '2026-11-10', due: '12:00', push: 'off', lock: true });
  assert.ok(!E.compute(s, at('12:00')).items.some(i => i.id === 'buy'), 'no reminders: not before its day');
  const tue = E.fromKey('2026-11-10'), wed = E.fromKey('2026-11-11');
  const it = E.compute(s, E.at(tue, '11:00')).items.find(i => i.id === 'buy');
  assert.strictEqual(it.status, 'open'); assert.strictEqual(it.dueToday, true);
  assert.strictEqual(E.compute(s, E.at(tue, '12:00')).items.find(i => i.id === 'buy').locked, true);
  const late = E.compute(s, E.at(wed, '08:00')).items.find(i => i.id === 'buy');
  assert.strictEqual(late.status, 'late'); assert.strictEqual(late.locked, false, 'locks only on the deadline day');
  E.merge(s, E.opComplete('buy', 'full', 'A', E.at(wed, '08:30'), s));
  assert.ok(E.compute(s, E.at(wed, '09:00')).items.find(i => i.id === 'buy').done, 'shows as done the day it was done');
  assert.ok(!E.compute(s, E.at(E.fromKey('2026-11-12'), '08:00')).items.some(i => i.id === 'buy'), 'gone once done');
  addTodo(s, { id: 'pay', title: 'Pay', date: '2026-11-11', due: '', push: 'nudge', rfrom: '09:00', rto: '17:00', remind: 120 });
  const mon = E.compute(s, at('12:00')).items.find(i => i.id === 'pay');
  assert.strictEqual(mon.future, true);
  assert.deepStrictEqual(E.reminderTimes(mon.task, mon).map(E.hhmm), ['09:00', '11:00', '13:00', '15:00']);
  assert.strictEqual(mon.due, E.at(wed, '23:59'), 'blank time = end of the day');
});

t('task with no deadline shows only with reminders on', () => {
  const s = base(); addTodo(s, { id: 'fix', title: 'Fix Y' });
  assert.ok(!E.compute(s, at('12:00')).items.some(i => i.id === 'fix'));
  addTodo(s, { id: 'fix2', title: 'Fix Z', push: 'nag', rfrom: '10:00', rto: '12:00', remind: 60, lock: true });
  const it = E.compute(s, at('12:00')).items.find(i => i.id === 'fix2');
  assert.strictEqual(it.hasDue, false); assert.strictEqual(it.locked, false);
  assert.deepStrictEqual(E.reminderTimes(it.task, it).map(E.hhmm), ['10:00', '11:00']);
});

t('old weekly task still works until it becomes a habit', () => {
  const s = base();
  addTodo(s, { id: 'chap', title: 'Read a chapter', repeat: 'week', dueDay: 5, start: '18:00', due: '21:00', level: 3 });
  const mon = E.compute(s, at('12:00')).items.find(i => i.id === 'chap');
  assert.strictEqual(mon.key, 'chap@W2026-11-08'); assert.strictEqual(mon.locked, false);
  const sat = E.fromKey('2026-11-14');
  assert.strictEqual(E.compute(s, E.at(sat, '21:05')).items.find(i => i.id === 'chap').locked, true, 'locks at the Saturday deadline');
  E.merge(s, E.opComplete('chap', 'full', 'A', at('13:00'), s));
  assert.ok(E.compute(s, E.at(sat, '21:05')).items.find(i => i.id === 'chap').done, 'Monday completion covers the week');
});

t('weekly habit: weeks run Sunday → Saturday, one completion per week, shown once in the tracker', () => {
  const s = E.emptyState();
  Object.assign(s.tasks, E.opTask({ id: 'wk', title: 'Clean', repeat: 'week', dueDay: 5, dueOn: true, due: '20:00', push: 'nag', rfrom: '10:00', rto: '20:00', remind: 120 }, 'A', at('06:00')).tasks);
  const mon = E.compute(s, at('12:00')).items[0];
  assert.strictEqual(mon.key, 'wk@W2026-11-08'); assert.strictEqual(mon.future, true); assert.strictEqual(mon.deadlineDay, '2026-11-14');
  E.merge(s, E.opComplete('wk', 'full', 'A', E.at(E.fromKey('2026-11-11'), '13:00'), s));
  assert.ok(E.compute(s, E.at(E.fromKey('2026-11-14'), '12:00')).items[0].done);
  const st = E.stats(s, E.at(E.fromKey('2026-11-14'), '22:00'), 7).tasks[0];
  assert.deepStrictEqual(st.cells.map(c => c.s), ['full'], 'one square for the whole week, not seven day squares');
  assert.strictEqual(st.streak, 1, 'the streak counts weeks');
  assert.ok(!E.compute(s, E.at(E.fromKey('2026-11-15'), '12:00')).items[0].done, 'Sunday starts a new week');
  assert.deepStrictEqual(E.periodOf({ repeat: 'week', dueDay: 6 }, E.fromKey('2026-11-18')), { key: 'W2026-11-15', first: '2026-11-15', deadline: '2026-11-15' }, 'a Sunday deadline is the first day');
  assert.strictEqual(E.periodOf({ repeat: 'week' }, E.fromKey('2026-11-18')).deadline, '2026-11-21', 'no day set: Saturday');
});

t('monthly and every-N-days periods', () => {
  const m = E.periodOf({ repeat: 'month', dueDay: 31 }, E.fromKey('2026-11-09'));
  assert.deepStrictEqual(m, { key: '2026-11', first: '2026-11-01', deadline: '2026-11-30' });
  const d = E.periodOf({ repeat: 'days', every: 3, date: '2026-11-01' }, E.fromKey('2026-11-09'));
  assert.deepStrictEqual(d, { key: 'D2026-11-07', first: '2026-11-07', deadline: '2026-11-09' });
  assert.deepStrictEqual(E.habitPeriod({ repeat: 'every', every: 3, date: '2026-11-01' }, E.fromKey('2026-11-09')), d);
});

t('custom weekday repeat', () => {
  assert.deepStrictEqual(E.periodOf({ repeat: 'custom', days: [1, 3] }, E.fromKey('2026-11-09')), { key: 'C2026-11-09', first: '2026-11-09', deadline: '2026-11-09' });
  assert.strictEqual(E.periodOf({ repeat: 'custom', days: [1, 3] }, E.fromKey('2026-11-10')), null);
});

t('designated periods: linked blocks, Google copies, project sessions', () => {
  const s = base();
  addTodo(s, { id: 'hit', title: 'Fix hitbox', project: 'game' });
  Object.assign(s.events, E.opPut('events', { id: 'ev1', title: 'Math', start: at('15:00'), end: at('16:00'), rrule: 'RRULE:FREQ=DAILY;COUNT=3', link: { k: 'todo', id: 'buy' } }, 'A', at('06:00')).events);
  Object.assign(s.events, E.opPut('events', { id: 'ev2', title: 'Game dev', start: at('18:00'), end: at('19:00'), link: { k: 'project', id: 'game' } }, 'A', at('06:00')).events);
  let b = E.blocksFor(s, 'todo', 'buy', at('00:00'), at('00:00') + 10 * E.DAY);
  assert.deepStrictEqual(b.map(x => x.key), ['ev1@2026-11-09', 'ev1@2026-11-10', 'ev1@2026-11-11']);
  assert.strictEqual(E.blocksFor(s, 'todo', 'hit', 0, Infinity).length, 0);
  s.sess['ev2@2026-11-09'] = { tasks: ['hit'], ts: 1, by: 'A' };
  assert.deepStrictEqual(E.blocksFor(s, 'todo', 'hit', 0, Infinity).map(x => x.via), ['project']);
  // once on Google: the Scaffold record hides, Google's copies carry no link but find it by gid / series
  s.events.ev2 = Object.assign({}, s.events.ev2, { gid: 'G2', synced: at('06:01'), ts: at('06:00') });
  s.gev = { ev2: { id: 'ev2', v: 2, gid: 'G2', title: 'Game dev', start: at('18:00'), end: at('19:00'), gupd: at('06:02') } };
  assert.strictEqual(E.blocksFor(s, 'project', 'game', 0, Infinity)[0].e.gupd, at('06:02'));
  assert.strictEqual(E.isPulledCopy(s.events.ev2, at('12:00')), false, 'linked records are kept');
});

t('restriction modes: newest wins, the replaced one comes back, a deadline lock wins, pause ends all', () => {
  const s = E.emptyState();
  Object.assign(s.modes, E.opPut('modes', { id: 'draw', name: 'Drawing', list: 'black', dev: { pc: { apps: ['steam.exe'], sites: ['youtube.com'] } } }, 'A', at('06:00')).modes);
  Object.assign(s.modes, E.opPut('modes', { id: 'study', name: 'Study', list: 'white', dev: { pc: { apps: ['code.exe'], sites: ['wikipedia.org'] } } }, 'A', at('06:00')).modes);
  Object.assign(s.events, E.opPut('events', { id: 'eA', title: 'Draw', start: at('09:00'), end: at('11:00'), mode: 'draw' }, 'A', at('06:00')).events);
  Object.assign(s.events, E.opPut('events', { id: 'eB', title: 'Study', start: at('10:00'), end: at('10:30'), mode: 'study' }, 'A', at('06:00')).events);
  assert.strictEqual(E.activeMode(s, at('08:59')), null);
  assert.strictEqual(E.activeMode(s, at('09:30')).mode.id, 'draw');
  assert.strictEqual(E.activeMode(s, at('10:10')).mode.id, 'study');
  assert.strictEqual(E.activeMode(s, at('10:31')).mode.id, 'draw', 'comes back');
  s.cfg.modeOn = { id: 'modeOn', mode: 'study', at: at('10:40'), until: 0, ts: at('10:40'), by: 'A' };
  assert.strictEqual(E.activeMode(s, at('10:45')).src, 'manual', 'a newer hand-picked mode replaces it');
  s.cfg.modeOn = { id: 'modeOn', mode: 'study', at: at('08:00'), until: at('12:00'), ts: at('08:00'), by: 'A' };
  assert.strictEqual(E.activeMode(s, at('09:30')).mode.id, 'draw', 'a later event replaces the hand-picked one');
  assert.strictEqual(E.activeMode(s, at('11:30')).src, 'manual', 'and it comes back after');
  Object.assign(s.tasks, E.opTask({ id: 'h', title: 'H', dueOn: true, due: '09:45', lock: true, push: 'off' }, 'A', at('06:00')).tasks);
  const lk = E.activeMode(s, at('09:50'));
  assert.strictEqual(lk.src, 'lock'); assert.strictEqual(lk.mode.id, 'full');
  E.merge(s, E.opPause(true, 'A', at('09:55')));
  assert.strictEqual(E.activeMode(s, at('09:56')), null);
});

t('restriction modes: apps and websites', () => {
  const s = E.emptyState();
  const draw = { mode: { list: 'black', dev: { pc: { apps: ['steam.exe'], sites: ['youtube.com'] } } } };
  const full = { mode: E.FULL_LOCK };
  const preset = { apps: ['opera.exe', 'whatsapp.exe'], sites: ['web.whatsapp.com'] };
  assert.strictEqual(E.appBlocked(s, draw, 'pc', 'steam.exe', preset), true);
  assert.strictEqual(E.appBlocked(s, draw, 'pc', 'code.exe', preset), false);
  assert.strictEqual(E.appBlocked(s, full, 'pc', 'code.exe', preset), true);
  assert.strictEqual(E.appBlocked(s, full, 'pc', 'opera.exe', preset), false, 'unblockable');
  assert.strictEqual(E.siteBlocked(s, draw, 'pc', 'https://www.youtube.com/watch?v=1', preset), true);
  assert.strictEqual(E.siteBlocked(s, draw, 'pc', 'm.youtube.com/x', preset), true, 'subdomains, no scheme');
  assert.strictEqual(E.siteBlocked(s, full, 'pc', 'https://www.google.com/search?q=x', preset), false, 'search works');
  assert.strictEqual(E.siteBlocked(s, full, 'pc', 'opera://startpage', preset), false, 'new tab works');
  assert.strictEqual(E.siteBlocked(s, full, 'pc', '', preset), false);
  assert.strictEqual(E.siteBlocked(s, full, 'pc', 'https://web.whatsapp.com/', preset), false);
  assert.strictEqual(E.siteBlocked(s, full, 'pc', 'https://maps.google.com/', preset), true);
  s.cfg.unblock = { id: 'unblock', dev: { pc: { apps: ['code.exe'], sites: [] } }, ts: 1, by: 'A' };
  assert.strictEqual(E.appBlocked(s, full, 'pc', 'code.exe', preset), false, 'the set list replaces the preset');
  assert.strictEqual(E.appBlocked(s, full, 'pc', 'opera.exe', preset), true);
});

t('event modes follow Google copies', () => {
  const s = E.emptyState();
  Object.assign(s.modes, E.opPut('modes', { id: 'draw', name: 'Drawing', list: 'black' }, 'A', at('06:00')).modes);
  s.events.ev = { id: 'ev', title: 'Draw', start: at('09:00'), end: at('10:00'), rrule: 'RRULE:FREQ=DAILY;COUNT=3', mode: 'draw', gid: 'M1', synced: at('06:01'), ts: at('06:00'), by: 'A' };
  s.gev = { g1: { id: 'g1', v: 2, gid: 'M1_x', series: 'M1', title: 'Draw', start: at('09:00') + E.DAY, end: at('10:00') + E.DAY, gupd: at('06:02') } };
  assert.strictEqual(E.activeMode(s, at('09:30') + E.DAY).mode.id, 'draw');
  assert.strictEqual(E.activeMode(s, at('09:30')), null, 'the synced record itself no longer counts');
  assert.strictEqual(E.isPulledCopy(s.events.ev, at('12:00')), false);
});

t('project progress', () => {
  const s = base();
  addTodo(s, { id: 'a', title: 'A', project: 'p1', date: '2026-11-09' });
  addTodo(s, { id: 'b', title: 'B', project: 'p1' });
  E.merge(s, E.opComplete('a', 'full', 'A', at('10:00'), s));
  assert.deepStrictEqual(E.projectProgress(s, 'p1', at('11:00')), { total: 2, done: 1 });
});

t('changing the type: events follow, the tick carries, templates move, history comes back with an undo', () => {
  const s = base();
  addTodo(s, { id: 'a', title: 'A', project: 'p1', date: '2026-11-09', due: '15:00' });
  const ev = E.opPut('events', { id: 'e1', title: 'A', start: at('14:00'), end: at('15:00'), link: { k: 'todo', id: 'a', o: 'e1' } }, 'A', at('08:00'));
  E.merge(s, JSON.parse(JSON.stringify(ev)));
  s.cfg['tpl:1'] = { id: 'tpl:1', name: 'T', items: [{ i: 'x', link: { k: 'todo', id: 'a' } }, { i: 'y', link: { k: 'todo', id: 'other' } }], ts: 1 };
  E.merge(s, E.opComplete('a', 'full', 'A', at('10:00'), s));
  const before = JSON.parse(JSON.stringify(s));
  E.merge(s, E.opTurn(s, 'todo', 'a', { id: 'a', title: 'A', project: 'p1', dueOn: true, due: '15:00' }, 'A', at('11:00')));
  const h = s.todos.a.to.id;
  assert.ok(s.todos.a.del && s.todos.a.to.k === 'habit' && h !== 'a' && s.tasks[h].project === 'p1');
  assert.deepStrictEqual(s.events.e1, before.events.e1, 'the event itself is not touched');
  assert.strictEqual(E.linkedBlocks(s, at('00:00'), at('23:00'))[0].link.id, h);
  assert.strictEqual(E.blocksFor(s, 'habit', h, at('00:00'), at('23:00')).length, 1);
  assert.strictEqual(E.blocksFor(s, 'todo', 'a', at('00:00'), at('23:00')).length, 0);
  assert.strictEqual(E.doneAt(s, h, at('12:00')), true, 'done today stays done today');
  assert.strictEqual(E.doneAt(s, h, at('12:00') + E.DAY), false, 'tomorrow is open');
  assert.deepStrictEqual(s.cfg['tpl:1'].items.map((x) => x.link.id), [h, 'other']);
  assert.strictEqual(E.compute(s, at('12:00')).items.filter((x) => x.task.title === 'A').length, 1, 'shows once');
  // and back to a single: the link goes through both changes
  E.merge(s, E.opTurn(s, 'habit', h, { title: 'A', date: '2026-11-10' }, 'A', at('12:00')));
  const b = s.tasks[h].to.id;
  assert.strictEqual(E.blocksFor(s, 'todo', b, at('00:00'), at('23:00')).length, 1);
  assert.ok(Object.keys(s.comps).some((k) => k.indexOf(h + '@') === 0), 'the habit\'s ticks are kept under its old id');
  // a single finished long ago does not tick the new habit's first day
  addTodo(s, { id: 'z', title: 'Z' }); s.comps[E.itemKey(s, 'z', at('09:00'))] = { kind: 'full', ts: at('09:00') - 9 * E.DAY, by: 'A' };
  E.merge(s, E.opTurn(s, 'todo', 'z', { title: 'Z', repeat: 'weekdays' }, 'A', at('12:00')));
  assert.strictEqual(E.doneAt(s, s.todos.z.to.id, at('12:00')), false);
});

t('do it again: open without its deadline; earlier events stay done and separate, new ones are its own', () => {
  const s = base(), put = (m, r, h) => E.merge(s, JSON.parse(JSON.stringify(E.opPut(m, r, 'A', at(h)))));
  addTodo(s, { id: 'f', title: 'Pack', fav: true, project: 'p1', date: '2026-11-09', due: '20:00', rem: [{ m: 15, push: 'nudge' }] });
  const block = (id, t0, d) => ({ id, title: 'Pack', start: at(t0) + (d || 0) * E.DAY, end: at(t0) + (d || 0) * E.DAY + 3600e3, link: { k: 'todo', id: 'f', o: id } });
  put('events', block('e1', '09:00'), '08:00'); put('events', block('e2', '09:00', 3), '08:00');
  put('events', { id: 'pe', title: 'P', start: at('10:00'), end: at('11:00'), link: { k: 'project', id: 'p1', o: 'pe' } }, '08:00');
  put('sess', { id: 'pe@2026-11-09', tasks: ['f'] }, '08:30');
  assert.strictEqual(E.blocksFor(s, 'todo', 'f', 0, 1e15).length, 3);
  E.merge(s, E.opComplete('f', 'full', 'A', at('12:00'), s));
  E.merge(s, E.opAgain(s, 'f', 'A', at('13:00')));
  assert.strictEqual(E.doneAt(s, 'f', at('13:00')), false);
  assert.deepStrictEqual([s.todos.f.date, s.todos.f.due, s.todos.f.fav, s.todos.f.rem.length], ['', '', true, 1]);
  assert.strictEqual(E.blocksFor(s, 'todo', 'f', 0, 1e15).length, 0);
  assert.deepStrictEqual(E.linkedBlocks(s, 0, 1e15).filter((b) => b.link.k === 'todo').map((b) => b.done), [true, true], 'also the one still to come');
  put('events', block('e3', '15:00', 1), '13:30');
  assert.deepStrictEqual(E.blocksFor(s, 'todo', 'f', 0, 1e15).map((b) => [b.e.id, b.done]), [['e3', false]]);
  E.merge(s, E.opComplete('f', 'full', 'A', at('16:00'), s)); E.merge(s, E.opAgain(s, 'f', 'A', at('17:00')));
  assert.deepStrictEqual(s.todos.f.past.slice().sort(), ['e1', 'e2', 'e3', 'pe@2026-11-09']);
  E.merge(s, E.opTurn(s, 'todo', 'f', { title: 'Pack', repeat: 'weekdays' }, 'A', at('18:00')));
  assert.ok(E.linkedBlocks(s, 0, 1e15).filter((b) => b.link.k !== 'project').every((b) => b.done), 'still done after it became a habit');
});

t('complex tasks: done once every small task is ticked, open again when one is unticked, a new list each period', () => {
  const s = base(), L = [{ i: 'a', t: 'Bed' }, { i: 'b', t: 'Teeth', d: 'two minutes' }], step = (id, i, on, h) => E.merge(s, JSON.parse(JSON.stringify(E.opStep(s, id, i, on, 'A', at(h)))));
  const on = (id, t, d) => E.stepList(s, id, t, d).map((x) => x.on);
  Object.assign(s.tasks, E.opTask({ id: 'r', title: 'Morning', steps: L }, 'A', at('07:00')).tasks);
  step('r', 'b', true, '08:00');
  assert.deepStrictEqual([on('r', at('08:01')), E.doneAt(s, 'r', at('08:01'))], [[false, true], false], 'any order');
  assert.strictEqual(E.taskText(s, 'r', at('08:01')), '☐ Bed\n☑ Teeth: two minutes');
  step('r', 'a', true, '08:05');
  assert.strictEqual(E.doneAt(s, 'r', at('08:06')), true);
  assert.deepStrictEqual([on('r', at('08:06') + E.DAY), E.doneAt(s, 'r', at('08:06') + E.DAY)], [[false, false], false], 'the next day starts unticked');
  step('r', 'a', false, '09:00');
  assert.deepStrictEqual([on('r', at('09:01')), E.doneAt(s, 'r', at('09:01'))], [[false, true], false]);
  // the list is edited
  const edit = (steps, h) => { const old = s.tasks.r; E.merge(s, E.opPut('tasks', Object.assign({}, old, { steps }), 'A', at(h))); const p = E.opStepsEdited(s, 'r', old, 'A', at(h)); if (p) E.merge(s, p); return E.doneAt(s, 'r', at(h) + 1); };
  assert.strictEqual(edit([L[1]], '10:00'), true, 'the last open one taken out');
  assert.strictEqual(edit([L[1], { i: 'c', t: 'Dress' }], '10:10'), false, 'one added to a finished task');
  assert.deepStrictEqual(on('r', at('10:11')), [true, false]);
  // by hand in the history, and a task that was finished before it had a list
  E.merge(s, E.opSetDone('r', '2026-11-09', true, 'A', at('11:00'), s)); assert.deepStrictEqual(on('r', at('11:01')), [true, true]);
  E.merge(s, E.opSetDone('r', '2026-11-09', false, 'A', at('11:10'), s)); assert.deepStrictEqual([on('r', at('11:11')), E.doneAt(s, 'r', at('11:11'))], [[false, false], false]);
  addTodo(s, { id: 'o', title: 'Old' }); E.merge(s, E.opComplete('o', 'full', 'A', at('08:00'), s)); s.todos.o.steps = L;
  assert.deepStrictEqual([on('o', at('09:00')), E.opStepsEdited(s, 'o', { id: 'o' }, 'A', at('09:00'))], [[true, true], null]);
  step('o', 'a', false, '09:10'); assert.deepStrictEqual([on('o', at('09:11')), E.doneAt(s, 'o', at('09:11'))], [[false, true], false]);
  // a favorite done again, and a changed type
  addTodo(s, { id: 'f', title: 'Bag', fav: true, steps: L }); step('f', 'a', true, '12:00'); step('f', 'b', true, '12:01');
  E.merge(s, E.opAgain(s, 'f', 'A', at('12:10')));
  assert.deepStrictEqual([on('f', at('12:11')), E.doneAt(s, 'f', at('12:11')), on('f', at('12:11'), true)], [[false, false], false, [true, true]]);
  step('f', 'b', true, '12:20'); E.merge(s, E.opTurn(s, 'todo', 'f', Object.assign({}, s.todos.f, { repeat: 'weekdays' }), 'A', at('12:30')));
  assert.deepStrictEqual(on(s.todos.f.to.id, at('12:31')), [false, true], 'what was ticked stays ticked');
  // snapshots keep a single's ticks, and drop the old days of a habit
  s.steps['r@2026-09-01#a'] = { on: true, ts: 1, by: 'A' }; s.steps['o@once#a'].ts = 1;
  const k = Object.keys(E.snapshot(s, at('13:00')).steps); assert.ok(k.indexOf('r@2026-09-01#a') < 0 && k.indexOf('o@once#a') >= 0 && k.indexOf('r@2026-11-09#b') >= 0);
});

t('complex tasks: devices that ticked different small tasks at the same time agree, in any order', () => {
  const mk = () => { const s = base(); addTodo(s, { id: 'x', title: 'X', steps: [{ i: 'a', t: 'A' }, { i: 'b', t: 'B' }] }); return s; }, copy = (x) => JSON.parse(JSON.stringify(x));
  const A = mk(), B = mk(), p1 = copy(E.opStep(A, 'x', 'a', true, 'A', at('09:00'))), p2 = copy(E.opStep(B, 'x', 'b', true, 'B', at('09:01')));
  E.merge(A, p1); E.merge(B, p2); assert.ok(!E.doneAt(A, 'x', at('09:02')) && !E.doneAt(B, 'x', at('09:02')));
  E.merge(A, p2); E.merge(B, p1);
  assert.deepStrictEqual(A.comps, B.comps); assert.ok(E.doneAt(A, 'x', at('09:02')));
  // A unticks one while B, not knowing, ticks the last one later
  const C = mk(), D = mk(), a0 = copy(E.opStep(C, 'x', 'a', true, 'A', at('10:00'))); E.merge(C, a0); E.merge(D, a0);
  const off = copy(E.opStep(C, 'x', 'a', false, 'A', at('10:01'))), last = copy(E.opStep(D, 'x', 'b', true, 'B', at('10:02')));
  E.merge(C, off); E.merge(D, last); E.merge(C, last); E.merge(D, off);
  assert.deepStrictEqual(C.comps, D.comps); assert.ok(!E.doneAt(C, 'x', at('10:03')));
  E.merge(C, last); assert.ok(!E.doneAt(C, 'x', at('10:03')), 'the same news twice changes nothing');
  E.merge(C, E.opStep(C, 'x', 'a', true, 'A', at('10:05'))); assert.ok(E.doneAt(C, 'x', at('10:06')));
});

t('groups of small tasks: kept beside the plain list; a line added or moved by an older version finds its group', () => {
  const s = base(), S = (l) => l.map((i) => ({ i, t: i.toUpperCase() })), show = (r) => E.stepGroups(r, r.steps).map((g) => g.t + ':' + g.l.map((x) => x.i).join(''));
  const r = { id: 'x', title: 'X', steps: S(['a', 'b', 'c', 'd']), grps: { v: 'col', t: ['', 'Bag'], g: { a: 0, b: 0, c: 1, d: 1 } } }; addTodo(s, r);
  assert.deepStrictEqual(show(r), [':ab', 'Bag:cd']); assert.strictEqual(E.taskText(s, 'x', at('09:00')), '☐ A\n☐ B\nBag\n☐ C\n☐ D');
  r.steps = S(['a', 'n', 'c', 'm', 'b']); assert.deepStrictEqual(show(r), [':anb', 'Bag:cm'], 'new lines go with the one before; the others stay');
  r.grps.t = []; assert.strictEqual(E.groupLines(r, r.steps, (x) => x.i), 'a\nn\nb\n\nc\nm'); r.steps = S(['c']); assert.deepStrictEqual(show(r), [':c']); delete r.grps; assert.deepStrictEqual(show(r), [':c']);
  for (const w of [{ grps: 5 }, { grps: { g: { c: 9 }, t: 'x' } }, { grps: {} }]) assert.strictEqual(E.stepGroups(Object.assign({}, r, w), r.steps).reduce((n, g) => n + g.l.length, 0), 1, 'nothing is lost with odd data');
});

t('a task and its events share reminders, mode and text; events before "Do it again" and ones not joined yet keep their own', () => {
  const s = base(), put = (m, r) => E.merge(s, JSON.parse(JSON.stringify(E.opPut(m, r, 'A', at('06:00')))));
  put('modes', { id: 'm1', name: 'M1', list: 'black' }); put('modes', { id: 'm2', name: 'M2', list: 'black' }); put('cfg', { id: 'strict', on: true });
  addTodo(s, { id: 'x', title: 'X', desc: '**Bring** it', grp: 1, solo: ['e2'], mode: 'm1', push: 'off', date: '2026-11-09', due: '20:00', rem: [{ m: 15, push: 'nag', at: 'start' }, { m: 30, push: 'nudge' }] });
  const ev = (id, h) => put('events', { id, title: id, start: at(h), end: at(h) + 3600e3, mode: 'm2', rem: [{ m: 5, push: 'nudge' }], link: { k: 'todo', id: 'x', o: id } });
  ev('e1', '10:00'); ev('e2', '12:00'); ev('e3', '14:00');
  const hits = () => { const o = []; for (let q = at('09:00'); q < at('20:00'); q += E.MIN) E.eventReminders(s, q, q + E.MIN).forEach((h) => o.push(h.id + ' ' + E.hhmm(h.at))); return o; };
  assert.deepStrictEqual(hits(), ['e1 09:45', 'e2 11:55', 'e3 13:45', 'todo:x 19:30'], 'each once');
  assert.deepStrictEqual(['10:10', '12:10', '14:10'].map((h) => E.modeEvents(s, at(h))[0].mode), ['m1', 'm2', 'm1']);
  assert.deepStrictEqual([E.groupText(s, s.events.e1, at('10:00')), E.groupText(s, s.events.e2, at('12:00'))], ['Bring it', null]);
  E.merge(s, E.opComplete('x', 'full', 'A', at('11:00'), s));
  assert.deepStrictEqual(hits(), ['e2 11:55'], 'a finished task no longer reminds');
  E.merge(s, E.opAgain(s, 'x', 'A', at('11:30'))); ev('e4', '18:00');
  assert.deepStrictEqual(hits(), ['e1 09:55', 'e2 11:55', 'e3 13:55', 'e4 17:45']);
});

t('a started complex task: reminds at the start and every X until done; its mode ends when done, when another mode starts, or with Stop All', () => {
  const mk = () => { const s = base(); Object.keys(s.tasks).forEach((k) => { s.tasks[k].active = false; }); const put = (m, r) => E.merge(s, JSON.parse(JSON.stringify(E.opPut(m, r, 'A', at('06:00')))));
    ['m1', 'm2'].forEach((id) => put('modes', { id, name: id, list: 'black' })); put('cfg', { id: 'strict', on: true });
    put('tasks', { id: 'h', title: 'H', push: 'nag', remind: 20, rfrom: '12:00', rto: '13:00', steps: [{ i: 'a', t: 'A' }, { i: 'b', t: 'B' }], cx: at('06:00'), from: '2026-01-01' }); return { s, put }; };
  const act = (s, t) => { const a = E.activeMode(s, t); return a ? a.src + ' ' + a.mode.id : ''; }, D = E.DAY;
  const times = (s, a, b) => { const o = []; for (let q = a; q < b; q += E.MIN) E.dueReminders(s, q, q + E.MIN).filter((h) => h.id === 'h').forEach((h) => o.push(E.hhmm(h.at))); return o; };
  let { s, put } = mk(); E.merge(s, E.opStart('h', 'm1', 'A', at('09:05')));
  assert.deepStrictEqual(times(s, at('09:00'), at('10:00')), ['09:05', '09:25', '09:45']);
  assert.strictEqual(act(s, at('09:10')), 'task m1');
  E.merge(s, E.opStep(s, 'h', 'a', true, 'A', at('09:30'), at('09:30'))); assert.strictEqual(act(s, at('09:31')), 'task m1');
  assert.strictEqual(act(s, at('08:00') + D), 'task m1', 'the next day: until that list is finished');
  assert.deepStrictEqual(times(s, at('00:00') + D - 1, at('00:30') + D), ['00:05', '00:25']);
  ['a', 'b'].forEach((i, n) => E.merge(s, E.opStep(s, 'h', i, true, 'A', at('08:10') + D + n, at('08:10') + D)));
  assert.strictEqual(act(s, at('08:11') + D), ''); assert.strictEqual(act(s, at('08:11') + 2 * D), '', 'finished for good');
  ({ s, put } = mk()); E.merge(s, E.opStart('h', 'm1', 'A', at('09:05')));
  put('events', { id: 'e', title: 'e', start: at('10:00'), end: at('11:00'), mode: 'm2' });
  assert.deepStrictEqual(['09:59', '10:30', '11:30'].map((h) => act(s, at(h))), ['task m1', 'event m2', '']);
  delete s.events.e; put('events', { id: 'e', title: 'e', start: at('10:00'), end: at('11:00'), mode: 'm1' }); assert.strictEqual(act(s, at('11:30')), 'task m1', 'the same mode');
  E.merge(s, E.opPause(true, 'A', at('12:00'))); E.merge(s, E.opPause(false, 'A', at('12:05'))); assert.strictEqual(act(s, at('12:10')), '');
  ({ s, put } = mk()); put('tasks', { id: 'l', title: 'L', dueOn: true, due: '10:00', lock: true, push: 'off', from: '2026-01-01' }); E.merge(s, E.opStart('h', 'm1', 'A', at('09:05')));
  assert.strictEqual(act(s, at('10:05')), 'lock full'); const over = E.opStartsOver(s, 'A', at('10:05')); assert.ok(over);
  E.merge(s, E.opComplete('l', 'full', 'A', at('10:10'), s)); assert.strictEqual(act(s, at('10:11')), '');
  E.merge(s, over); assert.strictEqual(act(s, at('08:00') + D), '');
  ({ s, put } = mk()); put('events', { id: 'e', title: 'e', start: at('10:00'), end: at('10:30'), mode: 'm2', link: { k: 'habit', id: 'h', o: 'e' } });
  assert.deepStrictEqual([act(s, at('10:10')), act(s, at('10:40'))], ['event m2', ''], 'an event’s mode ends with it');
  assert.deepStrictEqual(times(s, at('09:50'), at('10:55')), ['10:00', '10:20', '10:40']);
  // ■ Stop: no more reminders, the same event doesn't start it again, a later one does; ticks stay; synced in any order
  E.merge(s, E.opStep(s, 'h', 'a', true, 'A', at('10:15'), at('10:15'))); const stop = JSON.parse(JSON.stringify(E.opStop('h', 'A', at('10:25')))), other = JSON.parse(JSON.stringify(s)); E.merge(s, stop); E.merge(other, stop); E.merge(other, stop); assert.deepStrictEqual(other.steps, s.steps);
  assert.strictEqual(E.startOf(s, 'h', at('10:26')), null); assert.deepStrictEqual(times(s, at('10:26'), at('10:55')), []); assert.deepStrictEqual([E.stepList(s, 'h', at('10:26')).map((x) => x.on), E.doneAt(s, 'h', at('10:26'))], [[true, false], false]);
  put('events', { id: 'e2', title: 'e2', start: at('11:00'), end: at('11:30'), link: { k: 'habit', id: 'h', o: 'e2' } }); assert.strictEqual(E.startOf(s, 'h', at('11:05')).at, at('11:00'), 'the next event starts it');
  E.merge(s, E.opStop('h', 'A', at('11:06'))); E.merge(s, E.opStart('h', '', 'A', at('11:10'))); assert.strictEqual(E.startOf(s, 'h', at('11:12')).at, at('11:10')); E.merge(s, E.opStop('h', 'A', at('11:20'))); assert.strictEqual(E.startOf(s, 'h', at('11:21')), null);
});

t('a small task is one line; an old description stays in it', () => {
  const s = base(); addTodo(s, { id: 'x', title: 'X', steps: [{ i: 'a', t: 'Bag', d: 'big\n one' }, { i: 'b', t: 'Keys' }] });
  assert.strictEqual(E.taskText(s, 'x', at('09:00')), '☐ Bag: big one\n☐ Keys');
  assert.deepStrictEqual(E.stepList(s, 'x', at('09:00')).map((x) => Object.keys(x).join()), ['i,t,on', 'i,t,on']);
});

t('a note’s title: its own, or its first line', () => {
  assert.deepStrictEqual([{ title: ' Bag ', text: 'x' }, { text: '**Keys** first\nthen' }, { title: '', text: '\nLater' }, {}].map(E.noteTitle), ['Bag', 'Keys first', 'Later', '']);
});

t('a project’s event can pick the project’s habits, for that session only', () => {
  const s = base(), put = (m, r) => E.merge(s, JSON.parse(JSON.stringify(E.opPut(m, r, 'A', at('06:00')))));
  put('projects', { id: 'p', name: 'P' }); ['h', 'g'].forEach((id) => put('tasks', { id, title: id, project: 'p', dueOn: true, dueMode: 'event', from: '2026-01-01' })); put('tasks', { id: 'x', title: 'x', project: 'q' });
  put('events', { id: 'e', title: 'e', start: at('10:00'), end: at('11:00'), link: { k: 'project', id: 'p', o: 'e' } });
  put('sess', { id: 'e@' + E.dateKey(at('10:00')), tasks: ['h', 'x'] });
  const n = (id) => E.blocksFor(s, 'habit', id, at('00:00'), at('23:59')).map((b) => b.via).join();
  assert.deepStrictEqual([n('h'), n('g'), n('x')], ['project', '', '']);
  assert.strictEqual(E.eventEnd(s, 'habit', 'h', E.dateKey(at('10:00'))), at('11:00'));
});

t('habits in a project leave its progress to the singles', () => {
  const s = base();
  addTodo(s, { id: 'a', title: 'A', project: 'p1' });
  Object.assign(s.tasks, E.opTask({ id: 'h', title: 'H', project: 'p1' }, 'A', at('08:00')).tasks);
  E.merge(s, E.opComplete('h', 'full', 'A', at('10:00'), s));
  assert.deepStrictEqual(E.projectProgress(s, 'p1', at('11:00')), { total: 1, done: 0 });
});

t('notes pop every N minutes inside active hours until dismissed', () => {
  const s = base();
  Object.assign(s.notes, E.opPut('notes', { id: 'n1', text: 'Call mom', every: 30, hold: 5, from: '08:00', to: '23:00' }, 'A', at('10:00')).notes);
  assert.strictEqual(E.pendingNotes(s, at('10:20')).length, 1, 'pops right away at creation');
  E.merge(s, E.opAck('n1', 'B', at('10:21')));
  assert.strictEqual(E.pendingNotes(s, at('10:29')).length, 0);
  assert.strictEqual(E.pendingNotes(s, at('10:30')).length, 1, 'pops again 30 min later');
  assert.strictEqual(E.notePops(s.notes.n1, at('22:45')).next, at('08:00') + E.DAY, 'skips the night');
  assert.strictEqual(E.pendingNotes(s, at('23:10')).length, 1, 'last in-hours pop (22:30) still pending if not dismissed');
  E.merge(s, E.opAck('n1', 'B', at('23:11')));
  assert.strictEqual(E.pendingNotes(s, at('23:40')).length, 0, 'no pops at night');
  E.merge(s, E.opPause(true, 'C', at('10:31')));
  assert.strictEqual(E.pendingNotes(s, at('10:40')).length, 0, 'emergency stop silences notes');
});

t('notes only pop on their active days; a night window belongs to the day it starts', () => {
  const s = base();   // 2026-11-09 is a Monday
  Object.assign(s.notes, E.opPut('notes', { id: 'n2', text: 'x', every: 60, from: '22:00', to: '02:00', days: [1] }, 'A', at('10:00')).notes);
  assert.strictEqual(E.pendingNotes(s, at('12:00')).length, 0, 'not inside the window yet');
  assert.strictEqual(E.notePops(s.notes.n2, at('12:00')).next, at('22:00'), 'Monday night');
  assert.strictEqual(E.notePops(s.notes.n2, at('23:30')).next, at('00:00') + E.DAY, 'runs into Tuesday 00:00');
  assert.strictEqual(E.notePops(s.notes.n2, at('01:30') + E.DAY).next, at('22:00') + 7 * E.DAY, 'then waits for next Monday');
  assert.strictEqual(E.plainNote('# T\n- [ ] a **b** ++c++'), 'T\n☐ a b c');
  assert.strictEqual(E.plainNote('- a\n\t- [x] b\n\t\t1. c'), '• a\n  ☑ b\n    1. c');
});

t('calendar agenda', () => {
  const s = base();
  Object.assign(s.events, E.opPut('events', { id: 'e1', title: 'Dentist', start: at('15:00'), end: at('16:00') }, 'A', at('06:00')).events);
  addTodo(s, { id: 'buy', title: 'Buy X', date: '2026-11-09', start: '10:00', due: '12:00' });
  const a = E.dayAgenda(s, at('12:00'));
  assert.deepStrictEqual(a.map(x => x.kind + ':' + x.id), ['todo:buy', 'event:e1'], 'habits and tasks show through their events; task deadlines show');
});

t('calendar agenda: a ready-made event list gives the same day', () => {
  const s = base();
  Object.assign(s.events, E.opPut('events', { id: 'e1', title: 'Dentist', start: at('15:00'), end: at('16:00') }, 'A', at('06:00')).events);
  Object.assign(s.events, E.opPut('events', { id: 'e2', title: 'Other day', start: at('15:00') + E.DAY, end: at('16:00') + E.DAY }, 'A', at('06:00')).events);
  const ids = (l) => l.map(x => x.kind + ':' + x.id);
  const all = E.eventsFor(s);
  assert.deepStrictEqual(ids(E.dayAgenda(s, at('12:00'), all)), ids(E.dayAgenda(s, at('12:00'))), 'same answer with the events given');
  assert.deepStrictEqual(ids(E.dayAgenda(s, at('12:00'), { e1: all.e1 })), ['event:e1'], 'only the given events are looked through');
});

t('vault catalog parts join back', () => {
  const s = base();
  s.vault = { 'v1': { name: 'Game', path: 'a/Game.md', items: ['x', 'y'], part: 0, ts: 1, by: 'A' }, 'v1#1': { items: ['z'], part: 1, ts: 1, by: 'A' } };
  assert.deepStrictEqual(E.vaultProjects(s)[0].items, ['x', 'y', 'z']);
});

t('event reminders: every occurrence, Google copies through the record, one per occurrence, a Nag makes it a pop-up', () => {
  const s = base();
  Object.assign(s.events, E.opPut('events', { id: 'd', title: 'Daily', start: at('09:00'), end: at('09:30'), rrule: 'RRULE:FREQ=DAILY;COUNT=3', rem: [{ m: 0, push: 'nudge' }, { m: 15, push: 'nag' }] }, 'A', at('06:00')).events);
  const hits = (from, to) => E.eventReminders(s, at(from), at(to)).map(x => x.key + ':' + x.popup + ':' + x.m);
  assert.deepStrictEqual(hits('08:44', '08:45'), ['d@' + at('09:00') + ':true:15'], '15 min before: Nag pop-up');
  assert.deepStrictEqual(hits('08:59', '09:00'), ['d@' + at('09:00') + ':false:0'], 'at the start: Nudge');
  assert.deepStrictEqual(hits('08:40', '09:00'), ['d@' + at('09:00') + ':true:0'], 'both in one check: one reminder, a pop-up');
  assert.deepStrictEqual(E.eventReminders(s, at('08:44') + E.DAY, at('08:45') + E.DAY).length, 1, 'the next day too');
  assert.strictEqual(E.nextEventReminder(s, at('08:00')), at('08:45'));
  assert.deepStrictEqual(hits('07:00', '09:00'), ['d@' + at('09:00') + ':true:0'], 'older than 30 min: skipped');
  // On Google now: its copies carry no rem, they find it through the record (gid / series).
  s.events.d.synced = at('06:01'); s.events.d.gid = 'GS';
  s.gev = { x1: { id: 'x1', gid: 'GS_1', series: 'GS', title: 'Daily', start: at('09:00'), end: at('09:30') }, _meta: { at: at('06:02') } };
  assert.strictEqual(hits('08:44', '08:45').length, 1, 'Google copy reminds');
  Object.assign(s.events, E.opPut('events', { id: 'd2', gid: 'GS', series: 'GS', scope: 'all', title: 'Daily', start: at('09:00'), end: at('09:30'), rem: [] }, 'A', at('07:00')).events);
  s.events.d2.synced = at('07:01'); s.gev._meta.at = at('07:02');
  assert.strictEqual(hits('08:44', '08:45').length, 0, 'reminders removed for the whole series');
  E.merge(s, E.opPause(true, 'A', at('07:30')));
  assert.strictEqual(E.nextEventReminder(s, at('08:00')), 0, 'nothing while stopped');
  assert.strictEqual(E.remWhen({ m: 90, start: at('10:00'), end: at('11:00') }), 'Starts in 90 min · 10:00–11:00');
  assert.strictEqual(E.remWhen({ m: 60, start: at('10:00'), end: at('11:00') }), 'Starts in 1 hour · 10:00–11:00');
});

t('task reminders every N days: only on every Nth day from the day it was saved', () => {
  const s = base();
  Object.assign(s.tasks, E.opTask({ id: 'n2', title: 'Water', push: 'nudge', rfrom: '10:00', rto: '12:00', remind: 2880 }, 'A', at('06:00')).tasks);
  const rems = (d) => E.dueReminders(s, at('09:59') + d * E.DAY, at('10:00') + d * E.DAY).filter(x => x.id === 'n2').length;
  assert.deepStrictEqual([0, 1, 2, 3, 4].map(rems), [1, 0, 1, 0, 1]);
});

t('habit history: every instance since it started, and fixing one by hand', () => {
  const s = E.emptyState();
  Object.assign(s.tasks, E.opTask({ id: 'h', title: 'Read', from: '2026-11-05', days: [1, 3, 5], dueOn: true, due: '21:00', push: 'nudge' }, 'A', at('06:00')).tasks);
  E.merge(s, E.opComplete('h', 'full', 'A', E.at(E.fromKey('2026-11-06'), '10:00'), s));
  const h = (now) => E.habitHistory(s, 'h', now).map(x => x.key + ':' + x.s);
  assert.deepStrictEqual(h(at('12:00')), ['2026-11-09:pending', '2026-11-06:full'], 'Mon/Wed/Fri since Thu 5th, newest first');
  assert.deepStrictEqual(h(at('22:00')), ['2026-11-09:miss', '2026-11-06:full']);
  E.merge(s, E.opSetDone('h', '2026-11-09', true, 'A', at('22:05'), s));
  E.merge(s, E.opSetDone('h', '2026-11-06', false, 'A', at('22:06'), s));
  assert.deepStrictEqual(h(at('22:10')), ['2026-11-09:full', '2026-11-06:miss'], 'flipped both ways');
  s.tasks.h.active = false;
  assert.strictEqual(h(at('22:10')).length, 2, 'a paused habit keeps its history');
  // A weekly instance marked done later shows on its deadline day, not on the day it was fixed.
  Object.assign(s.tasks, E.opTask({ id: 'w', title: 'Clean', repeat: 'week', dueDay: 5, from: '2026-11-01', dueOn: true, due: '20:00' }, 'A', at('06:00')).tasks);
  E.merge(s, E.opSetDone('w', 'W2026-11-01', true, 'A', at('12:00'), s));
  const w = E.habitHistory(s, 'w', at('12:00'));
  assert.deepStrictEqual(w.map(x => x.key + ':' + x.s + ':' + x.day), ['W2026-11-08:pending:2026-11-09', 'W2026-11-01:full:2026-11-07']);
  const st = E.stats(s, at('12:00'), 10).tasks.find(x => x.id === 'w');
  assert.strictEqual(st.cells.find(c => c.day === '2026-11-07').s, 'full');
});

t('In Advance reminders: counted back from the deadline of habits and tasks', () => {
  const s = E.emptyState(), N = (d, h) => E.at(E.fromKey('2026-11-' + d), h);
  const hits = (now) => E.eventReminders(s, now - 60000, now).map(h => h.key.split('@')[0] + ':' + h.m + ':' + h.popup);
  Object.assign(s.tasks, E.opTask({ id: 'h', title: 'Read', emoji: '📖', from: '2026-11-01', days: [1, 3, 5], dueOn: true, due: '21:00', push: 'off', rem: [{ m: 60, push: 'nudge' }, { m: 1440, push: 'nag' }, { m: 0, push: 'nag' }] }, 'A', N('01', '06:00')).tasks);
  assert.deepStrictEqual(hits(N('09', '20:00')), ['habit:h:60:false'], 'Monday, 1 hour before');
  assert.deepStrictEqual(hits(N('08', '21:00')), ['habit:h:1440:true'], 'the day before, when the habit is not scheduled');
  assert.deepStrictEqual(hits(N('09', '21:00')), ['habit:h:0:true']);
  assert.deepStrictEqual(hits(N('10', '20:00')), [], 'Tuesday: no deadline');
  assert.strictEqual(E.nextEventReminder(s, N('09', '12:00')), N('09', '20:00'));
  assert.strictEqual(E.remWhen(E.eventReminders(s, N('09', '19:59'), N('09', '20:00'))[0]), 'Due in 1 hour · 21:00');
  E.merge(s, E.opComplete('h', 'full', 'A', N('09', '12:00'), s));
  assert.deepStrictEqual(hits(N('09', '20:00')), [], 'done: quiet');
  // a task days ahead with Recurrent off; then no deadline = nothing
  addTodo(s, { id: 'p', title: 'Pay', date: '2026-11-20', due: '12:00', push: 'off', rem: [{ m: 3 * 1440, push: 'nudge' }] });
  assert.deepStrictEqual(hits(N('17', '12:00')), ['todo:p:4320:false']);
  s.todos.p.date = ''; assert.deepStrictEqual(hits(N('17', '12:00')), []);
  // monthly and weekly habits; and a Recurrent reminder at the very same minute is enough
  Object.assign(s.tasks, E.opTask({ id: 'm', title: 'Bills', from: '2026-10-01', repeat: 'month', dueDay: 1, dueOn: true, due: '09:00', push: 'off', rem: [{ m: 1440, push: 'nudge' }] }, 'A', N('01', '06:00')).tasks);
  assert.deepStrictEqual(hits(N('30', '09:00')), ['habit:m:1440:false'], 'Dec 1st counted back into November');
  Object.assign(s.tasks, E.opTask({ id: 'w', title: 'Clean', from: '2026-10-01', repeat: 'week', dueDay: 4, dueOn: true, due: '18:00', push: 'nag', rfrom: '17:00', rto: '18:00', remind: 30, rem: [{ m: 60, push: 'nudge' }, { m: 7 * 1440, push: 'nudge' }] }, 'A', N('01', '06:00')).tasks);
  assert.deepStrictEqual(hits(N('13', '17:00')), [], 'Friday 17:00: the Recurrent pop-up goes off then');
  assert.deepStrictEqual(hits(N('13', '18:00')), [], 'a week before the next one, right at this deadline: the Recurrent pop-up is enough');
  s.pause = { on: true, ts: 1, by: 'A' };
  assert.deepStrictEqual(hits(N('30', '09:00')), [], 'nothing while stopped');
});

t('weekly and monthly boxes end on their deadline day; ticking marks the latest box; old ticks move in', () => {
  const s = E.emptyState(), D = (k, h) => E.at(E.fromKey(k), h);
  const add = (h) => Object.assign(s.tasks, E.opTask(Object.assign({ dueOn: true, due: '21:00', push: 'nudge' }, h), 'A', D(h.from, '06:00')).tasks);
  const boxes = (id, k, h) => E.habitHistory(s, id, D(k, h)).map(x => x.first.slice(5) + '>' + x.deadline.slice(5) + ':' + x.s);
  // the user's example: deadline Sunday the 27th = box 21-27
  add({ id: 'w', title: 'Prepare', repeat: 'week', dueDay: 6, from: '2026-12-14' });
  assert.deepStrictEqual(boxes('w', '2026-12-22', '12:00'), ['12-21>12-27:pending', '12-14>12-20:miss']);
  assert.strictEqual(boxes('w', '2026-12-27', '20:59')[0], '12-21>12-27:pending');
  assert.strictEqual(boxes('w', '2026-12-27', '21:00')[0], '12-21>12-27:miss', 'red as soon as the deadline is up');
  E.merge(s, E.opComplete('w', 'full', 'A', D('2026-12-27', '23:30'), s));
  assert.strictEqual(boxes('w', '2026-12-27', '23:31')[0], '12-21>12-27:full', 'late, but before the next box: this one');
  E.merge(s, E.opComplete('w', 'full', 'A', D('2026-12-28', '00:01'), s));
  assert.deepStrictEqual(boxes('w', '2026-12-28', '00:02').slice(0, 2), ['12-28>01-03:full', '12-21>12-27:full']);
  // monthly, deadline the 15th; the 31st in short months; no deadline = calendar
  add({ id: 'm', title: 'Bills', repeat: 'month', dueDay: 15, from: '2026-11-20' });
  assert.deepStrictEqual(boxes('m', '2026-12-16', '09:00'), ['12-16>01-15:pending', '11-16>12-15:miss']);
  add({ id: 'e', title: 'End', repeat: 'month', dueDay: 31, from: '2027-01-10' });
  assert.deepStrictEqual(boxes('e', '2027-03-01', '09:00'), ['03-01>03-31:pending', '02-01>02-28:miss', '01-01>01-31:miss']);
  add({ id: 'n', title: 'Any', repeat: 'week', dueDay: 1, dueOn: false, due: '', from: '2026-12-20' });
  assert.deepStrictEqual(boxes('n', '2026-12-25', '09:00'), ['12-20>12-26:pending'], 'no deadline: the whole Sun-Sat week');
  // old ticks: week keys on Sundays, month keys YYYY-MM
  add({ id: 'o', title: 'Old', repeat: 'week', dueDay: 4, from: '2026-11-28' });   // Friday: Sat > Fri
  const old = (id, key, day) => { s.comps[id + '@' + key] = { kind: 'full', ts: D(day, '12:00'), by: 'A' }; };
  old('o', 'W2026-11-29', '2026-12-03'); old('o', 'W2026-12-06', '2026-12-12'); old('o', 'W2026-12-13', '2026-12-14');   // the 12th (Sat) and 14th are now in one box
  assert.deepStrictEqual(boxes('o', '2026-12-20', '09:00'), ['12-19>12-25:pending', '12-12>12-18:full', '12-05>12-11:full', '11-28>12-04:full'], 'no old tick is lost');
  old('o', 'W2026-12-20', '2026-12-21');
  assert.ok(E.compute(s, D('2026-12-22', '09:00')).items.find(i => i.id === 'o').done);
  E.merge(s, E.opUndo('o', 'A', D('2026-12-22', '09:01'), s));
  assert.ok(!E.doneAt(s, 'o', D('2026-12-22', '09:02')), 'undoing an old tick works');
  old('m', '2026-12', '2026-12-10');
  assert.deepStrictEqual(boxes('m', '2026-12-16', '09:00'), ['12-16>01-15:pending', '11-16>12-15:full']);
  s.offs['w@W2026-12-20'] = { v: 'off', ts: 1, by: 'A' };
  assert.strictEqual(boxes('w', '2026-12-22', '12:00')[1], '12-14>12-20:off', 'a week held before stays held');
});

// Fixture for the Java mirror: same state, a list of instants, expected lock / next / reminders.
const fx = base();
E.merge(fx, E.opSnooze(fx, 'teeth', 'A', at('07:00')));
addTodo(fx, { id: 'chap', title: 'Chapter', repeat: 'week', dueDay: 0, start: '18:00', due: '21:00', level: 3 });
addTodo(fx, { id: 'buy', title: 'Buy', date: '2026-11-08', due: '12:00', push: 'nudge', rfrom: '09:00', rto: '18:00', remind: 90 });
addTodo(fx, { id: 'pay', title: 'Pay', date: '2026-11-09', due: '', push: 'off', lock: true });
addTodo(fx, { id: 'fut', title: 'Later', date: '2026-11-12', due: '10:00', push: 'nag', rfrom: '13:00', rto: '17:30', remind: 45, lock: true });
addTodo(fx, { id: 'some', title: 'Someday', push: 'nudge', rfrom: '10:00', rto: '11:00', remind: 30 });
addTodo(fx, { id: 'old', title: 'Old someday', level: 2 });
addTodo(fx, { id: 'cus', title: 'Gym', repeat: 'custom', days: [1, 4], due: '23:59', start: '18:00', level: 4 });
Object.assign(fx.tasks, E.opTask({ id: 'wk', title: 'Clean', repeat: 'week', dueDay: 0, dueOn: true, due: '17:00', push: 'nag', rfrom: '16:00', rto: '22:00', remind: 20 }, 'A', at('06:00')).tasks);
Object.assign(fx.tasks, E.opTask({ id: 'free', title: 'Free', push: 'nudge', rfrom: '21:00', rto: '20:00', remind: 60, lock: true }, 'A', at('06:00')).tasks);
Object.assign(fx.tasks, E.opTask({ id: 'mo', title: 'Bills', repeat: 'month', dueDay: 9, dueOn: false, push: 'nag', rfrom: '10:00', rto: '10:30', remind: 15 }, 'A', at('06:00')).tasks);
Object.assign(fx.modes, E.opPut('modes', { id: 'draw', name: 'Drawing', list: 'black', dev: { ph: { apps: ['com.game'] } } }, 'A', at('06:00')).modes);
Object.assign(fx.events, E.opPut('events', { id: 'em1', title: 'Draw', start: at('09:00'), end: at('11:00'), rrule: 'RRULE:FREQ=DAILY;COUNT=2', mode: 'draw', rem: [{ m: 60, push: 'nudge' }] }, 'A', at('06:00')).events);
Object.assign(fx.events, E.opPut('events', { id: 'em2', title: 'Short', start: at('10:00'), end: at('10:45'), mode: 'full', rem: [{ m: 0, push: 'nudge' }, { m: 15, push: 'nag' }, { m: 30, push: 'nudge' }] }, 'A', at('06:00')).events);
fx.events.em3 = { id: 'em3', title: 'G', start: at('13:00'), end: at('14:30'), mode: 'draw', gid: 'G3', synced: at('06:01'), ts: at('06:00'), by: 'A', rem: [{ m: 30, push: 'nudge' }] };
fx.events.r4 = { id: 'r4', title: 'From Google', start: at('15:00'), end: at('16:00'), gid: 'G4', synced: at('06:01'), ts: at('06:00'), by: 'A', rem: [{ m: 60, push: 'nag' }, { m: 1440, push: 'nudge' }] };
fx.gev = { em3: { id: 'em3', v: 2, gid: 'G3', title: 'G', start: at('13:30'), end: at('14:30'), gupd: at('06:02') }, g4: { id: 'g4', v: 2, gid: 'G4', title: 'From Google', start: at('15:00') + E.DAY, end: at('16:00') + E.DAY, gupd: at('06:02') }, _meta: { v: 2 } };
fx.cfg.modeOn = { id: 'modeOn', mode: 'draw', at: at('16:00'), until: at('17:20'), ts: at('16:00'), by: 'A' };
Object.assign(fx.notes, E.opPut('notes', { id: 'n1', text: 'x', every: 45, from: '08:00', to: '22:00' }, 'A', at('07:10')).notes);
Object.assign(fx.notes, E.opPut('notes', { id: 'n2', text: '- [ ] y', every: 90, from: '20:00', to: '01:00', days: [1, 3] }, 'A', at('07:10')).notes);
Object.assign(fx.notes, E.opPut('notes', { id: 'n3', text: 'z', every: 30, from: '09:00', to: '09:00', days: [2] }, 'A', at('07:10')).notes);
Object.assign(fx.tasks, E.opTask({ id: 'advh', title: 'Adv', emoji: '📖', dueOn: true, due: '10:30', push: 'off', rem: [{ m: 0, push: 'nag' }, { m: 30, push: 'nudge' }, { m: 1440, push: 'nudge' }] }, 'A', at('06:00')).tasks);
Object.assign(fx.tasks, E.opTask({ id: 'advw', title: 'AdvW', repeat: 'week', dueDay: 1, dueOn: true, due: '12:00', push: 'nudge', rfrom: '12:00', rto: '13:00', remind: 30, rem: [{ m: 1440, push: 'nudge' }, { m: 1380, push: 'nag' }] }, 'A', at('06:00')).tasks);
Object.assign(fx.tasks, E.opTask({ id: 'adve', title: 'AdvE', dueOn: true, dueMode: 'event', push: 'off', rem: [{ m: 90, push: 'nag' }] }, 'A', at('06:00')).tasks);
Object.assign(fx.events, E.opPut('events', { id: 'eve', title: 'Late', start: at('23:00'), end: at('23:00') + 90 * E.MIN, link: { k: 'habit', id: 'adve', o: 'eve' } }, 'A', at('06:00')).events);
addTodo(fx, { id: 'advt', title: 'AdvT', date: '2026-11-13', due: '14:00', push: 'off', rem: [{ m: 4 * 1440, push: 'nag' }, { m: 4 * 1440 + 60, push: 'nudge' }] });
// A favorite done again: its earlier event no longer gives it a deadline, a new one does.
addTodo(fx, { id: 'fav', title: 'Pack', fav: true, date: '2026-11-09', dueMode: 'event' });
Object.assign(fx.events, E.opPut('events', { id: 'evF', title: 'F', start: at('20:00'), end: at('21:40'), link: { k: 'todo', id: 'fav', o: 'evF' } }, 'A', at('06:00')).events);
E.merge(fx, E.opComplete('fav', 'full', 'A', at('06:10'), fx)); E.merge(fx, E.opAgain(fx, 'fav', 'A', at('06:20')));
E.merge(fx, E.opPut('todos', Object.assign({}, fx.todos.fav, { date: '2026-11-09', dueMode: 'event', push: 'nudge', rfrom: '09:00', rto: '18:00', remind: 45 }), 'A', at('06:30')));
Object.assign(fx.events, E.opPut('events', { id: 'evF2', title: 'F', start: at('15:00'), end: at('15:50'), link: { k: 'todo', id: 'fav', o: 'evF2' } }, 'A', at('06:30')).events);
// Type changed: an event still linked to the old single gives the new habit its deadline (and the other way round).
addTodo(fx, { id: 'turnS', title: 'Turned', date: '2026-11-09', dueMode: 'event' });
Object.assign(fx.events, E.opPut('events', { id: 'evT', title: 'T', start: at('12:00'), end: at('13:10'), link: { k: 'todo', id: 'turnS', o: 'evT' } }, 'A', at('06:00')).events);
E.merge(fx, E.opTurn(fx, 'todo', 'turnS', { id: 'turnH', title: 'Turned', dueOn: true, dueMode: 'event', push: 'nag', rfrom: '09:00', rto: '18:00', remind: 60, rem: [{ m: 40, push: 'nudge' }] }, 'A', at('06:30')));
Object.assign(fx.tasks, E.opTask({ id: 'turnA', title: 'Back', dueOn: true, dueMode: 'event' }, 'A', at('06:00')).tasks);
Object.assign(fx.events, E.opPut('events', { id: 'evB', title: 'B', start: at('16:00'), end: at('17:05'), link: { k: 'habit', id: 'turnA', o: 'evB' } }, 'A', at('06:00')).events);
E.merge(fx, E.opTurn(fx, 'habit', 'turnA', { id: 'turnB', title: 'Back', date: '2026-11-09', dueMode: 'event', push: 'nudge', rfrom: '09:00', rto: '18:00', remind: 45 }, 'A', at('06:30')));
// Shared details: reminders that count from the event's start, and the task's mode.
Object.assign(fx.tasks, E.opTask({ id: 'grpH', title: 'Shared', grp: 1, solo: ['gB'], mode: 'draw', push: 'off', rem: [{ m: 10, push: 'nag', at: 'start' }, { m: 5, push: 'nudge' }] }, 'A', at('06:00')).tasks);
[['gA', '09:10'], ['gB', '10:45']].forEach(([id, h]) => Object.assign(fx.events, E.opPut('events', { id, title: id, start: at(h), end: at(h) + 6e5, mode: 'full', rem: [{ m: 15, push: 'nudge' }], link: { k: 'habit', id: 'grpH', o: id } }, 'A', at('06:00')).events));
// Started complex tasks: by hand with a mode, and by an event.
['goH', 'goE'].forEach((id) => Object.assign(fx.tasks, E.opTask({ id, title: id, push: 'nag', remind: 25, steps: [{ i: 'a', t: 'A' }], cx: at('06:00') }, 'A', at('06:00')).tasks));
fx.steps = Object.assign(fx.steps || {}, E.opStart('goH', 'draw', 'A', at('07:00')).steps);
Object.assign(fx.events, E.opPut('events', { id: 'gE', title: 'gE', start: at('13:05'), end: at('13:20'), link: { k: 'habit', id: 'goE', o: 'gE' } }, 'A', at('06:00')).events);
Object.assign(fx.tasks.goE, { steps: ['a', 'b', 'c', 'd'].map((i) => ({ i, t: i })), grps: { v: 'row', t: ['First', '', 'Last'], g: { a: 0, b: 1, d: 2 } } });
// Stopped by hand after its event started it; and one that a later event starts again.
['goS', 'goT'].forEach((id) => Object.assign(fx.tasks, E.opTask({ id, title: id, push: 'nag', remind: 25, steps: [{ i: 'a', t: 'A' }], cx: at('06:00') }, 'A', at('06:00')).tasks));
[['gS', 'goS', '09:05'], ['gT', 'goT', '09:05'], ['gT2', 'goT', '14:05']].forEach(([id, to, h]) => Object.assign(fx.events, E.opPut('events', { id, title: id, start: at(h), end: at(h) + 9e5, link: { k: 'habit', id: to, o: id } }, 'A', at('06:00')).events));
['goS', 'goT'].forEach((id) => Object.assign(fx.steps, E.opStop(id, 'A', at('09:20')).steps));
// A project's session that picked a habit: its deadline follows that event.
Object.assign(fx.tasks, E.opTask({ id: 'pjH', title: 'pjH', project: 'pjX', dueOn: true, dueMode: 'event' }, 'A', at('06:00')).tasks);
Object.assign(fx.events, E.opPut('events', { id: 'pjE', title: 'pjE', start: at('15:10'), end: at('15:50'), link: { k: 'project', id: 'pjX', o: 'pjE' } }, 'A', at('06:00')).events);
fx.sess = Object.assign(fx.sess || {}, E.opPut('sess', { id: 'pjE@' + E.dateKey(at('10:00')), tasks: ['pjH'] }, 'A', at('06:00')).sess);
fx.tasks.gym.active = false;
E.merge(fx, E.opAck('n1', 'B', at('13:00')));
// weekly / monthly boxes: old ticks and old holds, on a Monday (Nov 9)
[['b1', { repeat: 'week', dueDay: 6 }], ['b2', { repeat: 'week', dueDay: 3 }], ['b3', { repeat: 'month', dueDay: 5 }], ['b4', { repeat: 'month', dueDay: 20 }], ['b5', { repeat: 'week', dueDay: 0 }], ['b6', { repeat: 'week', dueDay: 2, dueOn: false }], ['b7', { repeat: 'month', dueDay: 31 }]].forEach(([id, h]) => Object.assign(fx.tasks, E.opTask(Object.assign({ id, title: id, dueOn: true, due: '18:30', push: 'nudge', rfrom: '18:00', rto: '19:00', remind: 30, from: '2026-10-01' }, h), 'A', at('06:00')).tasks));
fx.comps['b2@W2026-11-01'] = { kind: 'full', ts: at('12:00') - 3 * E.DAY, by: 'A' };   // Fri 6th: inside Fri 6 > Thu 12
fx.comps['b3@2026-11'] = { kind: 'full', ts: at('12:00') - 2 * E.DAY, by: 'A' };       // the 7th: inside Nov 6 > Dec 5
fx.comps['b4@2026-10'] = { kind: 'full', ts: at('12:00') - 15 * E.DAY, by: 'A' };      // Oct 25th: inside Oct 21 > Nov 20
fx.comps['b1@W2026-11-08'] = { kind: 'full', ts: at('12:00') - E.DAY, by: 'A' };       // Sun 8th: the box before
fx.offs['b5@W2026-11-08'] = { v: 'off', ts: at('06:00'), by: 'A' };                    // held: Mon 9 is its deadline
const instants = ['06:59', '07:00', '07:05', '07:10', '08:00', '09:00', '09:30', '09:45', '10:00', '10:30', '10:50', '12:00', '13:00', '13:10', '13:40', '13:59', '14:00', '15:00', '16:00', '17:00', '17:05', '17:30', '20:59', '21:00', '21:10', '23:00', '23:31', '23:59'];
// Modes without the habit lock in the way: same events, no tasks.
const fxm = JSON.parse(JSON.stringify(fx)); fxm.tasks = {}; fxm.todos = {};
const mstr = (m) => m ? m.mode.id + ':' + m.src + ':' + m.start + ':' + m.until : 'none';
const out = instants.map(h => {
  const now = at(h), r = E.compute(fx, now);
  return { now, lock: r.lock ? r.lock.id : null, next: r.next, done: r.done, total: r.total, rem: E.dueReminders(fx, now - 60000, now).map(x => x.id + ':' + x.popup), notes: r.notes.map(n => n.id + ':' + n.since), keys: r.items.map(i => i.key + ':' + i.status), erem: E.eventReminders(fx, now - 60000, now).map(x => x.key + ':' + x.popup + ':' + x.m), enext: E.nextEventReminder(fx, now), snext: E.nextStart(fx, now), snew: E.newStarts(r, fx, {}).map(x => x.id + ':' + x.at + ':' + x.popup + ',').join(''), mode: mstr(E.activeMode(fx, now, r)), mode2: mstr(E.activeMode(fxm, now)), why: (E.whyMode(fx, now, r) || [{ short: '' }])[0].short, why2: (E.whyMode(fxm, now) || [{ short: '' }])[0].short, pops: Object.keys(fx.notes).sort().map(id => { const p = E.notePops(fx.notes[id], now); return id + ':' + p.last + ':' + p.next; }) };
});
// (in the fixture above: gA is linked to a habit it shares with, gB to one it doesn't share with yet)
// Small tasks: the same news, merged by the Android engine, must end the same way.
const fs0 = E.emptyState(), LS = [{ i: 'a', t: 'A' }, { i: 'b', t: 'B', d: 'x' }], jc = (x) => JSON.parse(JSON.stringify(x));
['s1', 's2', 's3', 's4'].forEach((id) => addTodo(fs0, { id, title: id, steps: LS })); addTodo(fs0, { id: 's5', title: 'plain', desc: '- [x] **q**' });
const stp = [];
{ const b0 = jc(fs0), one = (id, i, on, by, h) => stp.push(jc(E.opStep(b0, id, i, on, by, at(h))));
  one('s1', 'a', true, 'A', '09:00'); one('s1', 'b', true, 'B', '09:01');   // each knew only its own: done
  one('s2', 'a', true, 'A', '09:00');
  stp.push({ comps: { 's3@once': { kind: 'full', ts: at('09:05'), by: 'B' } } }); one('s3', 'a', false, 'A', '09:04');   // unticked meanwhile: open
  stp.push(jc(E.opComplete('s4', 'full', 'A', at('09:00'), b0))); stp.push(jc(E.opUndo('s4', 'A', at('09:10'), b0))); }
const fs1 = jc(fs0); stp.forEach((p) => E.merge(fs1, jc(p)));
const stepsOut = { state: fs0, patches: stp, exp: ['s1', 's2', 's3', 's4', 's5'].map((id) => { const c = fs1.comps[id + '@once'], d = !!(c && !c.undone); return id + '|' + d + '|' + (c ? c.ts + c.by : '') + '|' + E.taskText(fs1, id, at('10:00')); }) };
assert.deepStrictEqual(stepsOut.exp.map((x) => x.split('|')[1]), ['true', 'false', 'false', 'false', 'false']);
const nagOut = require('./startnag.fixture.js')(E);   // "All events start with a nag": the same cases on Android
fs.writeFileSync(path.join(__dirname, 'fixture-out.json'), JSON.stringify({ state: fx, modeState: fxm, cases: out, steps: stepsOut, nag: nagOut }, null, 1));

t('a change pushed to Google: its own copies show only once this device read Google after the push', () => {
  const day = (d, h) => new Date(2026, 10, d, h).getTime(), st = E.emptyState(), T = day(16, 10);
  // Stale copy of Google (read at T): a daily series S, Nov 22-24 at 08:00.
  st.gev = { _meta: { v: 2, at: T } };
  [22, 23, 24].forEach((d) => { st.gev['g' + d] = { id: 'g' + d, v: 2, gid: 'S_' + d, title: 'Org', start: day(d, 8), end: day(d, 8) + 1800000, series: 'S', ostart: day(d, 8), rrule: 'RRULE:FREQ=DAILY', gupd: T - 5000 }; });
  // "Delete this and following" from Nov 23, already on Google (pushed after the copy was read).
  st.events.g23 = Object.assign({}, st.gev.g23, { del: true, scope: 'following', ts: T + 1000, synced: T + 1000, pushed: T + 2000, by: 'A' });
  // A new daily series made in Scaffold, also pushed after that read.
  st.events.n = { id: 'n', title: 'New', start: day(22, 9), end: day(22, 10), rrule: 'RRULE:FREQ=DAILY;COUNT=3', gid: 'NEW', ts: T + 1000, synced: T + 1000, pushed: T + 2000, by: 'A' };
  let ev = E.eventsFor(st);
  assert.deepStrictEqual(['g22', 'g23', 'g24'].filter((k) => ev[k]), ['g22'], 'stale copies of deleted occurrences stay hidden');
  assert.strictEqual(Object.values(ev).filter((e) => e.title === 'New').length, 3, "the new series shows from Scaffold's own record");
  st.gev._meta.at = T + 9000; delete st.gev.g23; delete st.gev.g24;   // read again: Google's own copies take over
  ev = E.eventsFor(st);
  assert.ok(ev.g22 && !ev.g23 && !ev.g24 && !Object.values(ev).some((e) => e.title === 'New'), 'fresh copy: Google decides');
});

t('deadline "at the end of the event": follows the linked event, a day with no event does not count, "Off days" by hand', () => {
  const D = (d, hhmm) => E.at(new Date(2026, 10, d).getTime(), hhmm);
  const st = E.emptyState();
  st.tasks.h = { id: 'h', title: 'Brush teeth', repeat: 'weekdays', days: [], dueOn: true, due: '', dueMode: 'event', push: 'nudge', remind: 30, from: '2026-11-01', ts: 1 };
  // an event linked to the habit on Nov 9 (21:30-22:00); none on Nov 10
  st.events.e1 = { id: 'e1', title: 'Bed', start: D(9, '21:30'), end: D(9, '22:00'), link: { k: 'habit', id: 'h', o: 'e1' }, ts: 5 };
  let r = E.compute(st, D(9, '12:00')), it = r.items.find((x) => x.id === 'h');
  assert.ok(it && it.hasDue && it.due === D(9, '22:00'), 'the deadline is the end of the event');
  st.events.e1.start = D(9, '22:30'); st.events.e1.end = D(9, '23:00'); E.merge(st, {});   // moved 1 hour later
  it = E.compute(st, D(9, '12:00')).items.find((x) => x.id === 'h');
  assert.strictEqual(it.due, D(9, '23:00'), 'moving the event moves the deadline');
  assert.strictEqual(E.compute(st, D(10, '12:00')).items.find((x) => x.id === 'h'), undefined, 'no linked event that day: the habit does not count');
  st.events.e2 = { id: 'e2', title: 'Bed 2', start: D(9, '23:10'), end: D(9, '23:40'), link: { k: 'habit', id: 'h', o: 'e2' }, ts: 6 }; E.merge(st, {});
  assert.strictEqual(E.compute(st, D(9, '12:00')).items.find((x) => x.id === 'h').due, D(9, '23:40'), 'two events that day: the last one counts');
  const h = E.habitHistory(st, 'h', D(11, '12:00'));
  assert.deepStrictEqual(h.map((x) => x.day + ':' + x.s).slice(0, 3), ['2026-11-11:off', '2026-11-10:off', '2026-11-09:miss'], 'event-less days show as off days');
  // hold a day: off by hand, and again to bring it back (a day with no event is off by default, so holding turns it ON)
  E.merge(st, E.opToggleOff(st, 'h', '2026-11-09', 'T', D(11, '12:00')));
  assert.strictEqual(E.habitHistory(st, 'h', D(11, '12:00')).find((x) => x.key === '2026-11-09').s, 'off');
  assert.strictEqual(E.compute(st, D(9, '12:00')).items.find((x) => x.id === 'h'), undefined, 'a day switched off by hand disappears from Today');
  E.merge(st, E.opToggleOff(st, 'h', '2026-11-09', 'T', D(11, '12:01')));
  assert.ok(E.habitHistory(st, 'h', D(11, '12:00')).find((x) => x.key === '2026-11-09').s !== 'off', 'held again: back on');
  assert.ok(!st.offs['h@2026-11-09'] || st.offs['h@2026-11-09'].v === '', 'the default is stored as nothing');
  E.merge(st, E.opToggleOff(st, 'h', '2026-11-10', 'T', D(11, '12:02')));
  assert.strictEqual(E.habitHistory(st, 'h', D(11, '12:00')).find((x) => x.key === '2026-11-10').s, 'miss', 'an off day switched on counts (not done)');
});

t('off days by hand: a normal habit, a day not scheduled can be switched on; off days leave the percentage alone', () => {
  const D = (d, hhmm) => E.at(new Date(2026, 10, d).getTime(), hhmm);
  const st = E.emptyState();
  st.tasks.g = { id: 'g', title: 'Gym', repeat: 'weekdays', days: [1], dueOn: false, push: 'nudge', from: '2026-11-01', ts: 1 };   // Mondays only
  st.comps['g@2026-11-02'] = { kind: 'full', ts: D(2, '10:00') };
  let hist = E.habitHistory(st, 'g', D(10, '12:00'));
  assert.deepStrictEqual(hist.map((x) => x.s), ['miss', 'full'], 'Nov 9 missed, Nov 2 done');
  E.merge(st, E.opToggleOff(st, 'g', '2026-11-09', 'T', D(10, '12:00')));   // skip Nov 9
  hist = E.habitHistory(st, 'g', D(10, '12:00'));
  assert.deepStrictEqual(hist.map((x) => x.s), ['off', 'full']);
  assert.strictEqual(E.stats(st, D(10, '12:00'), 28).tasks.find((q) => q.id === 'g').week, 1, 'the skipped day does not drag the percentage down (it was 0.5)');
  E.merge(st, E.opToggleOff(st, 'g', '2026-11-04', 'T', D(10, '12:01')));   // a Wednesday: not scheduled, switch it on
  assert.strictEqual(E.compute(st, D(4, '12:00')).items.some((x) => x.id === 'g'), true, 'a day switched on shows in Today');
});

t('a color changed everywhere: a series changes, its occurrences with another color keep theirs', () => {
  const T = 1797900000000, g = (id, n, color) => ({ id, gid: 'S_' + n, series: 'S', title: 'Gym', start: T + n * E.DAY, end: T + n * E.DAY + 3600000, ostart: T + n * E.DAY, color, gupd: 5 });
  const st = E.emptyState();
  st.gev = { a: g('a', 1, '#d50000'), b: g('b', 2, '11'), c: g('c', 3, '#039be5'), d: g('d', 4, '#D50000'), _meta: { at: T } };
  const e = Object.assign({}, st.gev.a, { color: '#123456', scope: 'all', chg: ['color'], cwas: { to: '#123456', from: ['#d50000', '11'] } }); delete e.gupd;
  E.merge(st, E.opPut('events', e, 'T', T));
  let ev = E.eventsFor(st);
  assert.deepStrictEqual(['a', 'b', 'c', 'd'].map((k) => ev[k].color), ['#123456', '#123456', '#039be5', '#123456']);
  // the same record edited later to another color for all events: the old filter no longer counts
  E.merge(st, E.opPut('events', Object.assign({}, st.events.a, { color: '#ffffff' }), 'T', T + 1));
  ev = E.eventsFor(st);
  assert.deepStrictEqual(['a', 'b', 'c', 'd'].map((k) => ev[k].color), ['#ffffff', '#ffffff', '#ffffff', '#ffffff']);
});

t('templates: which template day lands on which date', () => {
  const ix = (t, from, keys) => keys.map((k) => E.tplIndex(t, from, k));
  assert.deepStrictEqual(ix({ n: 2, unit: 'days' }, '2026-12-14', ['2026-12-14', '2026-12-15', '2026-12-16']), [0, 1, 0], 'a longer range starts over');
  assert.deepStrictEqual(ix({ n: 1, unit: 'weeks', lock: true }, '2026-12-16', ['2026-12-16', '2026-12-19', '2026-12-20', '2026-12-22']), [3, 6, 0, 2], 'locked: Wed, Sat, Sun, Tue');
  assert.deepStrictEqual(ix({ n: 2, unit: 'weeks', lock: true }, '2026-12-16', ['2026-12-16', '2026-12-20', '2026-12-27']), [3, 7, 0], 'two locked weeks');
  assert.deepStrictEqual(ix({ n: 1, unit: 'weeks' }, '2026-12-16', ['2026-12-16', '2026-12-22', '2026-12-23']), [0, 6, 0], 'independent of weekdays');
  assert.deepStrictEqual(ix({ n: 1, unit: 'months' }, '2027-02-01', ['2027-02-28', '2027-03-01', '2027-03-31']), [27, 0, 30], 'a short month cuts the end');
  assert.deepStrictEqual(ix({ n: 1, unit: 'months' }, '2027-01-31', ['2027-02-27', '2027-02-28', '2027-03-31']), [27, 0, 0], 'from the 31st');
});

t('templates: what applying takes away', () => {
  const D = (d, hm) => E.at(new Date(2026, 11, d).getTime(), hm), ev = (s, e, x) => Object.assign({ start: s, end: e }, x);
  const evs = { night: ev(D(13, '23:00'), D(14, '07:00')), gym: ev(D(14, '08:00'), D(14, '09:00')), dent: ev(D(14, '15:00'), D(14, '16:00'), { no: 1 }), late: ev(D(14, '23:00'), D(15, '07:00')),
    trip: ev(D(14, '00:00'), D(17, '00:00'), { allDay: true }), one: ev(D(14, '00:00'), D(15, '00:00'), { allDay: true }), next: ev(D(15, '08:00'), D(15, '09:00')) };
  const can = (e) => !e.no;
  let r = E.tplSweep(evs, { days: ['2026-12-14'] }, can);
  assert.deepStrictEqual(r, { del: ['gym', 'late', 'one'], cut: [], stay: ['dent'] });
  r = E.tplSweep(evs, { days: ['2026-12-14', '2026-12-15', '2026-12-16'] }, can);
  assert.deepStrictEqual(r.del.sort(), ['gym', 'late', 'next', 'one', 'trip']);
  r = E.tplSweep(evs, { from: D(14, '08:30'), to: D(14, '15:30') }, can);
  assert.deepStrictEqual(r, { del: [], cut: [{ id: 'gym', parts: [[D(14, '08:00'), D(14, '08:30')]] }], stay: ['dent'] });
  r = E.tplSweep({ work: ev(D(14, '09:00'), D(14, '18:00')) }, { from: D(14, '12:00'), to: D(14, '13:00') }, can);
  assert.deepStrictEqual(r.cut[0].parts, [[D(14, '09:00'), D(14, '12:00')], [D(14, '13:00'), D(14, '18:00')]], 'a chain in the middle leaves both ends');
});

t('templates: an edit reaches the days to come, not what started, was moved or was deleted by hand', () => {
  const D = (d, hm) => E.at(new Date(2026, 11, d).getTime(), hm), it = (i, a, b, title) => ({ i, d: 0, a, b, title });
  const old = { kind: 'day', n: 1, unit: 'days', items: [it('w', 420, 480, 'Wake'), it('g', 600, 660, 'Gym'), it('l', 720, 780, 'Lunch'), it('r', 1200, 1260, 'Read'), it('s', 1320, 1860, 'Sleep')] };
  const run = { tpl: 'x', from: '2026-12-22', key: '2026-12-22', ev: {} }, evs = {};
  E.tplEvents(old, run.from, run.key).forEach((w) => { evs['e' + w.item.i] = { title: w.item.title, start: w.start, end: w.end }; run.ev[w.item.i] = { e: 'e' + w.item.i, s: E.tplSig(evs['e' + w.item.i]) }; });
  assert.strictEqual(evs.es.end, D(23, '07:00'), 'past midnight');
  evs.el.start += 1800e3; evs.el.end += 1800e3; delete evs.er;   // lunch moved, reading deleted by hand
  const nu = Object.assign({}, old, { items: [it('w', 360, 400, 'Up'), it('g', 660, 720, 'Gym'), it('l', 700, 760, 'Lunch'), it('r', 1140, 1200, 'Read'), it('n', 1000, 1030, 'Nap'), it('m', 300, 330, 'Early')] });
  let c = 0; const r = E.tplUpdate(old, nu, run, evs, D(22, '09:00'), () => 'n' + ++c);
  assert.deepStrictEqual(r.put.map((p) => [p.e, p.w.item.title, E.hhmm(p.w.start), !!p.was]), [['eg', 'Gym', '11:00', true], ['n1', 'Nap', '16:40', false]]);
  assert.deepStrictEqual(r.del, ['es'], 'taken out of the template');
  assert.deepStrictEqual(Object.keys(r.ev).sort(), ['g', 'l', 'n', 'r', 'w']);
  const ch = { kind: 'chain', items: [{ i: 'a', len: 60 }, { i: 'b', len: 20 }] };
  assert.deepStrictEqual(E.chainEvents(ch, D(22, '11:00')).map((x) => E.hhmm(x.start) + '-' + E.hhmm(x.end)), ['11:00-12:00', '12:00-12:20']);
});

t('one day taken out of a repeating event that is not on Google yet', () => {
  const st = E.emptyState(), s = E.at(new Date(2026, 11, 14).getTime(), '08:00');
  st.events.g = { id: 'g', title: 'Gym', start: s, end: s + 3600e3, rrule: 'RRULE:FREQ=DAILY;COUNT=4', ts: 1, ex: [s, E.at(E.addDays(s, 2), '08:00')] };
  assert.deepStrictEqual(Object.values(E.eventsFor(st)).map((e) => E.dateKey(e.start)), ['2026-12-15', '2026-12-17']);
});

t('a start from another device: its first pop-up shows once, however late, and known starts are scheduled ahead', () => {
  const at = (h) => E.at(new Date(2026, 11, 24).getTime(), h), st = E.emptyState(), T = { id: 'g', title: 'Go out', push: 'nag', remind: 15, date: '', steps: [{ i: 'a', t: 'A' }], cx: at('00:22'), ts: at('00:22') };
  st.todos.g = T; const news = (now, seen) => E.newStarts(E.compute(st, now), st, seen || {});
  assert.strictEqual(news(at('06:50')).length, 0, 'not started');
  E.merge(st, E.opStart('g', '', 'mac', at('06:51')));
  let n = news(at('06:52')); assert.deepStrictEqual(n.map((x) => [x.id, x.at, x.popup]), [['g', at('06:51'), true]]);
  assert.strictEqual(news(at('06:52'), { g: at('06:51') }).length, 0, 'once'); assert.strictEqual(news(at('09:30')).length, 1, 'hours late, still on: shown');
  assert.strictEqual(E.nextStart(st, at('06:50')), at('06:51'), 'a clock a little ahead: rings then');
  const s2 = JSON.parse(JSON.stringify(st)); E.merge(s2, E.opAck('pop:g', 'mac', at('06:53'))); assert.strictEqual(E.newStarts(E.compute(s2, at('06:54')), s2, {}).length, 0, 'answered on another device');
  const s3 = JSON.parse(JSON.stringify(st)); E.merge(s3, E.opStop('g', 'mac', at('06:53'))); assert.strictEqual(E.newStarts(E.compute(s3, at('06:54')), s3, {}).length, 0, 'stopped');
  const s4 = JSON.parse(JSON.stringify(st)); s4.todos.g.push = 'nudge'; assert.strictEqual(E.newStarts(E.compute(s4, at('06:54')), s4, {})[0].popup, false, 'Nudge: a notification');
  s4.todos.g.push = 'off'; assert.strictEqual(E.newStarts(E.compute(s4, at('06:54')), s4, {}).length, 0);
  const s5 = E.emptyState(); s5.todos.g = T; s5.events.e = { id: 'e', title: 'Go out', start: at('10:00'), end: at('11:00'), link: { k: 'todo', id: 'g', o: 'e' }, ts: 1 };
  assert.strictEqual(E.nextStart(s5, at('08:00')), at('10:00'), 'its event, known ahead'); assert.strictEqual(E.nextStart(s5, at('10:00')), 0); assert.strictEqual(E.newStarts(E.compute(s5, at('10:00')), s5, {})[0].at, at('10:00'));
});

t('All day (00:00 to 00:00): reminders at any hour, none twice and no hole at midnight, clock changes included', () => {
  const D = (y, mo, d, h) => new Date(y, mo - 1, d, h || 0).getTime();
  const run = (extra, a, b, o) => { const st = E.emptyState(); st[o && o.habit ? 'tasks' : 'todos'].g = Object.assign({ id: 'g', title: 'G', push: 'nag', remind: 30, date: '', rfrom: '00:00', rto: '00:00', from: '2018-01-01', days: [0, 1, 2, 3, 4, 5, 6], ts: 1 }, extra); const hits = []; for (let x = a; x < b; x += 60000) E.dueReminders(st, x - 60000, x).forEach((h) => hits.push(h.at)); return hits; };
  const gaps = (h) => [...new Set(h.slice(1).map((x, i) => (x - h[i]) / 60000))];
  let h = run({}, D(2026, 12, 23), D(2026, 12, 26)); assert.strictEqual(h.length, 144); assert.deepStrictEqual(gaps(h), [30]); assert.strictEqual(new Set(h).size, h.length);
  h = run({ remind: 1 }, D(2026, 12, 23, 23), D(2026, 12, 24, 1)); assert.strictEqual(h.length, 120, 'every minute: 23:59 too');
  h = run({}, D(2026, 12, 23), D(2026, 12, 25), { habit: true }); assert.deepStrictEqual(gaps(h), [30], 'a habit');
  h = run({ remind: 45 }, D(2026, 12, 23, 20), D(2026, 12, 24, 4)); assert.ok(gaps(h).every((g) => g <= 45), 'starts again at midnight: a gap is only ever shorter');
  h = run({ date: '2026-12-24', due: '22:00' }, D(2026, 12, 24, 21), D(2026, 12, 25)); assert.strictEqual(E.hhmm(h[h.length - 1]), '23:40', 'late reminders go on past 23:30');
  h = run({ date: '2026-12-24', due: '22:00', rfrom: '09:00', rto: '21:00' }, D(2026, 12, 24, 21), D(2026, 12, 25)); assert.strictEqual(E.hhmm(h[h.length - 1]), '23:20', 'without All day nothing changed');
  [[2018, 11, 3], [2018, 2, 17], [2026, 3, 7], [2026, 10, 31]].forEach((d) => { const a = D(d[0], d[1], d[2]), b = E.at(E.addDays(a, 2), "00:00"); const x = run({}, a, b + 7200e3); assert.deepStrictEqual(gaps(x), [30], d.join('-')); assert.strictEqual(new Set(x).size, x.length); });
  assert.ok(E.wholeDay('00:00', '00:00') && E.wholeDay("00:00", "24:00") && E.wholeDay('00:00', '23:59') && !E.wholeDay('00:00', '23:55') && !E.wholeDay('09:00', '09:00'));
  const n = { id: 'n', every: 30, from: '00:00', to: '00:00', days: [4], active: true, anchor: D(2026, 12, 20) }; const pop = []; for (let x = D(2026, 12, 23, 22); x < D(2026, 12, 25, 2); x += 60000) { const p = E.notePops(n, x); if (p.next && !pop.includes(p.next)) pop.push(p.next); } assert.deepStrictEqual([pop[0], pop.filter((x) => E.dateKey(x) === '2026-12-24').length, E.dateKey(pop[pop.length - 1])], [D(2026, 12, 24), 48, '2026-12-31'], 'a note: all day, only on its days');
});

console.log(pass + ' tests passed' + (process.exitCode ? ', some FAILED' : ''));
