// What triggers a mode or a lock (user, 2026-12-24): every pop-up names it. It only explains, it never decides.
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), E = require('../shared/engine.js');
let n = 0; const eq = (a, b, m) => { n++; assert.deepStrictEqual(a, b, m); }, ok = (c, m) => { n++; assert.ok(c, m); };
const D = '2026-11-16', at = (h) => new Date(D + 'T' + h + ':00').getTime(), T = at('06:00');
const st = () => { const s = E.emptyState(); s.cfg.strict = { id: 'strict', on: true, ts: 1, by: 'A' }; s.modes.study = { id: 'study', name: 'Study', emoji: '📚', color: '#5ed3a8', list: 'white', dev: {}, ts: 1, by: 'A' }; s.devs.B = { id: 'B', name: 'Phone', platform: 'android', ts: 1, by: 'B' }; return s; };
const put = (s, m, o) => { E.merge(s, E.opPut(m, o, o.by || 'A', T)); return s; };
const why = (s, h) => { const w = E.whyMode(s, at(h), null, 'A'), a = E.activeMode(s, at(h)); if (!a) { eq(w, null, 'nothing on: nothing said'); return []; } eq([w[0].src, w[0].id, w[0].mode.id, w[0].until], [a.src, a.item || a.event || '', a.mode.id, a.until], 'the first one is the one in force'); return w; };
const habit = (o) => Object.assign({ id: 'h', title: 'Brush teeth', emoji: '🪥', color: '#7c9cff', days: [], active: true, repeat: 'weekdays', dueOn: true, push: 'off', due: '22:30', lock: true }, o);

let s = put(st(), 'tasks', habit()), w = why(s, '22:35');
eq([w.length, w[0].what, w[0].title, w[0].emoji, w[0].line, w[0].ends, w[0].mode.name], [1, 'Habit', 'Brush teeth', '🪥', 'Your habit “Brush teeth” passed its deadline (22:30)', 'Ends when it is done', 'Full Lock']);
eq(w[0].say, 'Passed its deadline (22:30)'); eq(why(s, '22:00'), []);
eq(why(put(st(), 'todos', { id: 't', title: 'Pay', date: D, due: '10:00', lock: true, push: 'off' }), '10:01')[0].what, 'Task');
w = why(put(st(), 'tasks', habit({ steps: [{ i: 'a', t: 'A' }] })), '22:35'); eq([w[0].what, w[0].ends], ['Complex habit', 'Ends when every small task is checked']);
s = put(st(), 'events', { id: 'e', title: 'Math <b>class</b>', start: at('15:00'), end: at('16:00'), mode: 'study', color: '#ff0000' }); w = why(s, '15:10');
eq([w[0].what, w[0].line, w[0].ends, w[0].color], ['Event', 'Your event “Math <b>class</b>” is on until 16:00', 'Ends at 16:00', '#ff0000']); eq(why(s, '16:01'), []);
eq(why(put(st(), 'events', { id: 'e', title: ' ', start: at('23:00'), end: at('23:00') + 36e5, mode: 'full' }), '23:10')[0].short, 'Event “Event with no name”, until midnight');
eq(why(put(st(), 'events', { id: 'e', title: 'Late', start: at('23:00'), end: at('23:00') + 3 * 36e5, mode: 'full' }), '23:10')[0].ends, 'Ends tomorrow at 02:00');
s = put(st(), 'cfg', { id: 'modeOn', mode: 'study', at: at('09:00'), until: 0, by: 'B' }); w = why(s, '09:30');
eq([w[0].title, w[0].line, w[0].ends, w[0].dev], ['Turned on by hand', 'You started it by hand at 09:00 from Phone', 'Ends when you turn it off', 'Phone']);
eq(why(put(st(), 'cfg', { id: 'modeOn', mode: 'study', at: at('09:00'), until: at('10:00') }), '09:30')[0].line, 'You started it by hand at 09:00', 'this device: not named');
eq(why(put(st(), 'cfg', { id: 'modeOn', mode: 'study', at: at('09:00'), until: 0, by: 'gone' }), '09:30')[0].dev, '', 'an unknown device: left out');
s = put(st(), 'todos', { id: 'c', title: 'Pack', push: 'off', date: '', steps: [{ i: 'a', t: 'A' }], cx: 1 }); E.merge(s, E.opStart('c', 'study', 'B', at('08:00'))); w = why(s, '08:10');
eq([w[0].src, w[0].line, w[0].short], ['task', 'You started your complex task “Pack” at 08:00 from Phone', 'Complex task “Pack”, until every small task is checked']);
// Several at once: all listed, the one in force first, and nothing about the lock changes.
s = put(put(put(st(), 'tasks', habit()), 'tasks', habit({ id: 'h2', title: 'Read', due: '22:32' })), 'events', { id: 'e', title: 'Film', start: at('22:00'), end: at('23:30'), mode: 'study' });
E.merge(s, E.opPut('cfg', { id: 'modeOn', mode: 'study', at: at('21:00'), until: 0 }, 'A', T)); w = why(s, '22:40'); eq(w.map((x) => x.title), ['Brush teeth', 'Read', 'Film', 'Turned on by hand']);
const before = JSON.stringify(s); E.whyMode(s, at('22:40'), null, 'A'); eq(JSON.stringify(s), before, 'it changes nothing');
// Broken data never stops a lock or leaves it empty.
s = put(st(), 'tasks', habit()); s.tasks.h.title = null; ok(/no name/.test(why(s, '22:35')[0].title), 'no name'); s.steps = null; s.devs = null; eq(why(s, '22:35').length, 1);
delete s.tasks.h; eq(why(s, '22:35'), [], 'deleted: the lock ends as before');
// Every place that shows a mode uses it.
const rd = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ui = rd('ui/app.js'), main = rd('desktop/main.js'), guard = rd('desktop/modes.js'), bl = rd('android/src/com/scaffold/app/Blocker.java'), nt = rd('android/src/com/scaffold/app/Notif.java');
ok((ui.match(/whyBlock\(/g) || []).length >= 4, 'lock screen, Close this Program, Modes page'); ok((guard.match(/why\(\)\)/g) || []).length === 5, 'the guard passes it to every pop-up');
ok(/blocked\(name, mode, forced, why\)/.test(main) && /coverWhy\(why\)/.test(main) && /Engine\.whyMode/.test(main)); ok(/Engine\.why\(/.test(bl) && (nt.match(/Engine\.why\(/g) || []).length === 2, 'the phone’s card and notification');
console.log(n + ' trigger checks passed');
