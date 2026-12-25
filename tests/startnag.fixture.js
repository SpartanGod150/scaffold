// "All events start with a nag" (user, 2026-12-25): one state and the moments looked at, for the computers' engine and Android's.
const assert = require('assert');
module.exports = function (E) {
  const D = (d, h, m) => new Date(2026, 11, d, h, m || 0).getTime(), jc = (x) => JSON.parse(JSON.stringify(x)), H = E.HOUR || 36e5;
  const st = E.emptyState(), g = (id, start, f) => Object.assign({ id, v: 2, gid: 'G' + id, cal: 'c1', title: id, start, end: start + H, allDay: false, series: '', ostart: 0, rrule: '' }, f);
  st.gev = { _meta: { v: 2, at: D(24, 1) } };
  const ge = (id, start, f) => { st.gev[id] = g(id, start, f); };
  ge('old', D(24, 10)); ge('a', D(26, 10)); ge('day', D(26, 0), { allDay: true, end: D(27, 0) }); ge('hid', D(26, 10), { cal: 'c2' });
  [26, 27, 28, 29].forEach((d) => ge('s' + d, D(d, 12), { gid: 'SER_' + d, series: 'SER', rrule: 'RRULE:FREQ=DAILY' }));
  [30, 31].forEach((d) => ge('p' + d, D(d, 12), { gid: 'SERP_' + d, series: 'SER_R20261230T150000', rrule: 'RRULE:FREQ=DAILY' }));
  const ev = (id, start, f) => { st.events[id] = Object.assign({ id, title: id, start, end: start + H, allDay: false, ts: 5, by: 'A' }, f); };
  ev('own', D(26, 14), { rem: [{ m: 0, push: 'nudge' }] }); ev('lead', D(26, 15), { rem: [{ m: 15, push: 'nag' }] }); ev('none', D(26, 16), { rem: [] });
  ev('rep', D(26, 18), { rrule: 'RRULE:FREQ=DAILY;COUNT=4' });
  st.todos.t1 = { id: 't1', title: 'T1', repeat: 'none', date: '2026-12-26', due: '23:00', dueOn: true, push: 'nag', remind: 60, rfrom: '20:00', rto: '22:00', level: 2, kind: 'todo', ts: 1, by: 'A', from: '2026-12-01' };
  st.todos.t2 = { id: 't2', title: 'T2', repeat: 'none', date: '2026-12-26', push: 'off', ts: 1, by: 'A', from: '2026-12-01' };
  ev('lk', D(26, 20), { link: { k: 'todo', id: 't1', o: 'lk' } }); ev('dn', D(26, 21), { link: { k: 'todo', id: 't2', o: 'dn' } });
  st.marks['cal:c2'] = { id: 'cal:c2', hidden: true, ts: 1, by: 'A' };
  const s = jc(st), cases = [], see = (now, patch, want, why) => {
    if (patch) E.merge(s, jc(patch));
    const erem = E.eventReminders(s, now - 60000, now).map((x) => x.key.split('@')[0] + ':' + x.popup + ':' + x.m);
    assert.deepStrictEqual(erem, want, why);
    cases.push({ now, patch: patch || {}, erem: E.eventReminders(s, now - 60000, now).map((x) => x.key + ':' + x.popup + ':' + x.m), enext: E.nextEventReminder(s, now) });
  };
  const N = D(26, 1), id = (x) => s.gev[x] || s.events[x];
  see(D(24, 10), null, [], 'nothing on events before the day it came');
  see(D(26, 0), null, [], 'not all-day events');
  see(D(26, 10), null, ['a:true:0'], 'a Google event, not one of a hidden calendar');
  see(D(26, 10, 1), null, [], 'once');
  see(D(26, 14), null, ['own:false:0'], 'its own reminder at the start is enough');
  see(D(26, 14, 45), null, ['lead:true:15'], 'its own 15 minutes before'); see(D(26, 15), null, ['lead:true:0'], 'and the start');
  see(D(26, 16), null, ['none:true:0'], 'an event with no reminders');
  see(D(27, 18), null, ['rep~2026-12-27:true:0'].map((x) => x.replace('~2026-12-27', '')), 'each day of a repeating one');
  see(D(26, 20), null, [], 'its task pops up by itself at that moment');
  see(D(26, 21), null, ['dn:true:0'], 'its task has no pop-up of its own');
  see(D(26, 21), E.opComplete('t2', 'full', 'A', D(26, 20, 30), s), [], 'its task is done');
  see(D(26, 10), E.opStartNag(s, id('a'), true, 'all', 'A', N), [], 'removed from this event');
  see(D(26, 10), { events: { a: Object.assign({}, id('a'), { title: 'renamed', ts: N + 5, by: 'B' }) } }, [], 'and still after the event changes');
  see(D(27, 12), E.opStartNag(s, id('s27'), true, 'one', 'A', N), [], 'one of a series'); see(D(28, 12), null, ['s28:true:0'], 'the rest keeps it');
  see(D(28, 12), E.opStartNag(s, id('s28'), true, 'following', 'A', N + 1), [], 'this and following'); see(D(29, 12), null, []); see(D(26, 12), null, ['s26:true:0'], 'not the ones before');
  see(D(30, 12), null, [], 'the new part of a split series follows');
  see(D(27, 12), E.opStartNag(s, id('s26'), false, 'all', 'A', N + 2), ['s27:true:0'], 'all of them again'); see(D(30, 12), null, ['p30:true:0']);
  see(D(26, 12), E.opStartNag(s, id('s26'), true, 'all', 'A', N + 3), []); see(D(31, 12), null, []);
  see(D(29, 18), E.opStartNag(s, id('rep'), true, 'all', 'A', N), [], 'a repeating one made here');
  // Google has it now: its days come as Google's own, under a new series
  const up = { events: { rep: Object.assign({}, id('rep'), { gid: 'NEW', synced: N + 10, ts: N + 9 }) } };
  st.gev.r28 = s.gev.r28 = g('r28', D(28, 18), { gid: 'NEW_28', series: 'NEW', rrule: 'RRULE:FREQ=DAILY' });
  // (in the state from the start: before `rep` was given to Google it is one more event at that time)
  see(D(28, 18), up, [], 'still removed'); const mv = E.moveStartNags(s, 'A', N + 20); assert(mv && mv.marks['nst:g:NEW'], 'kept under the series');
  see(D(28, 18), mv, []); delete s.events.rep; assert.deepStrictEqual(E.eventReminders(s, D(28, 18) - 60000, D(28, 18)), [], 'also once its record is cleaned up');
  see(D(26, 16), E.opPut('cfg', { id: 'evstart', on: false }, 'A', N), [], 'switched off'); see(D(26, 14, 45), null, ['lead:true:15'], 'reminders of its own stay');
  see(D(26, 14), null, ['own:false:0']); see(D(26, 16), E.opPut('cfg', { id: 'evstart', on: true }, 'A', N + 1), ['none:true:0'], 'and on again');
  // closing the pop-up of 15 minutes before doesn't close the one at the start
  const k = 'lead@' + D(26, 15); assert.strictEqual(E.lastEventReminder(s, k, D(26, 14, 50)), D(26, 14, 45)); assert.strictEqual(E.lastEventReminder(s, k, D(26, 15, 1)), D(26, 15));
  assert(!Object.keys(s.events).some((x) => s.events[x].nst || (s.events[x].rem || []).some((r) => r.auto)), 'nothing is kept on the events');
  return { state: st, cases };
};
