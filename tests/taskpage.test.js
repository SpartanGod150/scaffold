// The task page (0.9.14): what must stay on it, and what each tab holds.
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), src = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8');
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); }, part = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
const side = part('  function taskSide(', '  function envPane('), tabs = part('  function taskTabs(', '\n'), habit = part('  function openHabitEditor(', '  function delWas('), todo = part('  function openTodoEditor(', '  function addTasksToProject(');
['name="title"', 'data-tk-icon', 'data-fav', 'name="ttype"', 'name="cx"', 'notePad(', 'data-cx-add'].forEach((x) => ok(side.includes(x), 'the left side has ' + x));
ok(/\[\['desc', 'Description'\], \['basics', 'Basics'\], \['when', 'When'\], \['remind', 'Reminders'\], \['env', 'Environment'\]\]/.test(tabs), 'the tabs, Description first'); ok(!/'type', 'Type'/.test(src), 'no Type tab');
[['habit', habit], ['todo', todo]].forEach(([k, e]) => {
  ['projField(t)', 'colorField(t)', 'lockField(t)', 'pushField(t', 'dlModeField(t)', 'wireType(f0', 'envPane(t)', "taskSide('" + k + "'"].forEach((x) => ok(e.includes(x), k + ' keeps ' + x));
  ok(e.indexOf("taskIcon('" + k + "', t)") > 0 && e.indexOf("taskIcon('" + k + "', t)") < e.indexOf("saveTask('" + k + "'"), k + ': the default icon, before saving'); ok(/TYPE_DEF\.\w+\(\), \{ emoji: '' \}/.test(e), k + ': a new one starts without an icon');
});
ok(todo.includes("taskSide('todo', t, !old)") && habit.includes("taskSide('habit', t)"), 'the star only for Singles'); ok(todo.includes('name="monthly"') && todo.includes('name="blk"') && habit.includes('name="active"') && habit.includes('hab-track'), 'monthly, designated time, active, tracking');
ok(!/'fav'/.test(part('  function asType(', '  function hasHistory(')), 'a Single turned into a Habit is no longer a Favorite');
ok(src.includes("n.textContent = p ? 'Continue ›' : 'Skip ›'") && !src.includes('pvPen'), 'Skip until a time is picked; no pencil');
ok(src.includes('if (!list.length) add(null, true); }') && src.includes("if (!quiet) d.querySelector('input').focus();"), 'Complex on: no cursor in the list, so no keyboard'); ok(!/\.tk-cx[^{]*\{[^}]*(opacity|grayscale)/.test(fs.readFileSync(path.join(__dirname, '../ui/styles.css'), 'utf8')), 'Complex off is not greyed out');
console.log(n + ' task page checks passed');
