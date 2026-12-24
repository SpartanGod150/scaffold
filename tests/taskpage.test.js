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
ok(src.includes('if (!rows().length) add(null, true); }') && src.includes('if (!quiet) put(d, false);'), 'Complex on: no cursor in the list, so no keyboard'); ok(!/\.tk-cx[^{]*\{[^}]*(opacity|grayscale)/.test(fs.readFileSync(path.join(__dirname, '../ui/styles.css'), 'utf8')), 'Complex off is not greyed out');
// Small tasks (0.9.17): formatting without the types of line, indents, the arrows. How they look is kept beside the plain list.
const tools = part('  var K_MOD = ', '  function rteField('), bars = new Function('IS_MAC', 'esc', tools + '; return [rteBar(), rteBar(true)].map(function (h) { return (h.match(/data-fmt="(\\w+)"/g) || []).map(function (x) { return x.slice(10, -1); }).join(); });')(true, String);
ok(bars[0] === 'bold,italic,underline,strikeThrough,ul,ol,cl,h1,outdent,indent', 'the notepad keeps every button'); ok(/^bold,italic,underline,strikeThrough,.*outdent,indent$/.test(bars[1]) && !/\b(ul|ol|cl|h1)\b/.test(bars[1]), 'small tasks: no button that changes the type of line');
const look = new Function('MAX_INDENT', part('  function stepLook(', '\n') + '; return stepLook;')(4), R = { look: { a: { p: 'big bag', m: '**big** bag', n: 2 }, b: { p: 'old', m: '*old*' }, c: { n: 99 } } };
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ': ' + JSON.stringify(a)); same(look(R, { i: 'a', t: 'big bag' }), { n: 2, m: '**big** bag' }, 'formatted'); same(look(R, { i: 'a', t: 'changed elsewhere' }), { n: 2, m: '' }, 'text changed in an older version: plain, still indented'); same(look(R, { i: 'c', t: 'x' }), { n: 4, m: '' }, 'indent limit'); same(look({}, { i: 'a', t: '**x**' }), { n: 0, m: '' }, 'an existing one stays as it is');
ok(/'steps', 'look',/.test(part('  function asType(', '  function hasHistory(')), 'the look goes along to the other type'); ok(src.includes("['↑ ↓', 'In small tasks: the line above or below']"), 'the arrows are in the list of shortcuts');
// Groups of small tasks (Split+, Merge−, columns / rows)
ok(/data-grp="split">Split\+.*data-grp="merge">Merge−.*data-grp="view"/.test(src) && src.includes('var MAX_GRP = 3'), 'the three buttons, up to 3 groups'); ok(part('  function asType(', '  function hasHistory(').includes("'grps'"), 'the type changes: the groups stay');
ok(src.includes("delete t.look; delete t.grps; delete t.cx;") && !/class="[^"]*' \+ view/.test(src) && !/'cx-list'[^;]*' ' \+ view/.test(src), 'Complex off: no groups left behind; no clash with .row');
console.log(n + ' task page checks passed');
