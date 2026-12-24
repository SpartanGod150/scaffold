// Saving something new leaves the person on that thing's screen (user, 2026-12-24); the event page's sheet of paper; ■ Stop.
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), src = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8'), css = fs.readFileSync(path.join(__dirname, '../ui/styles.css'), 'utf8');
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); }, part = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
const run = (view, pv, on) => { const S = { view, pv: pv ? { out: { view: pv, calView: 'month' } } : null }, ls = {}; let closed = 0, drawn = 0;
  const close = () => { closed++; if (S.pv) { const o = S.pv.out; S.pv = null; if (o) { S.view = o.view; S.calView = o.calView; } } };
  const made = new Function('S', 'localStorage', 'lsSet', 'closeModal', 'madeEl', 'render', part('  function made(', '\n  function madeEl(') + '; return made;')(S, { setItem: (k, v) => { ls[k] = v; } }, (k, v) => { ls[k] = v; }, close, (id) => on.includes(id), () => drawn++);
  return { S, ls, made, get closed() { return closed; } }; };
let r = run('quick', '', []); r.made('tasks', 'x', 'habit'); ok(r.S.view === 'tasks' && r.ls['scaffold-tasks'] === 'habit' && r.ls['scaffold-view'] === 'tasks' && r.closed === 1, 'Quick Access → the list of its type');
r = run('quick', '', []); r.made('notes', 'x'); ok(r.S.view === 'notes', 'a note'); r = run('calendar', 'quick', []); r.made('calendar', 'e', '2027-03-10'); ok(r.S.view === 'calendar' && r.S.calDay === '2027-03-10' && r.S.calView === 'month', 'an event: its day, in the view the person uses');
r = run('today', '', ['x']); r.made('tasks', 'x', 'single'); ok(r.S.view === 'today', 'from another tab: stays, when it shows there'); r = run('today', '', []); r.made('notes', 'x'); ok(r.S.view === 'notes', 'not there: its own screen');
r = run('calendar', 'tasks', ['t']); r.made('calendar', 'e', '2027-03-10', 't'); ok(r.S.view === 'tasks', 'a time for a task, from Tasks: stays with the task');
ok((src.match(/if \(isNew\) made\('/g) || []).length === 5, 'event, single, habit, note, mode'); ok(/\.just-made \{[^}]*outline/.test(css) && /prefers-reduced-motion: reduce/.test(css), 'the mark');
ok(/\.ev-pad \.rte \{[^}]*overflow: visible/.test(css) && /\.ev-pad \.cx-steps \{[^}]*max-height: none/.test(css), 'the sheet grows, no second scrollbar'); ok(/stopHeld\(id\)\) return toast\(STOP_WHY\)/.test(src), '■ Stop does nothing while its mode is on');
console.log(n + ' checks passed: new things, paper, Stop');
