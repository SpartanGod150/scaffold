// The big choice buttons show what is picked, each on its own (0.9.16's bug: picking a reminder made Single and Complex look off).
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), src = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8');
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); };
const body = /\n  (function paintLvls\(f\) \{.*\})\n/.exec(src); ok(body, 'one place paints them');
const paint = new Function(body[1] + ' return paintLvls;')();
const lvl = (name, checked, on) => { const x = { name, on, input: { name, checked }, querySelector: () => x.input, classList: { toggle: (c, v) => { x.on = v; } } }; return x; };
const all = [lvl('single', true, false), lvl('habit', false, true), lvl('cx', true, false), lvl('push nag', false, true), lvl('push nudge', true, false)];
paint({ querySelectorAll: () => all }); all.forEach((x) => ok(x.on === x.input.checked, x.name + ' looks as it is'));
ok(!/querySelectorAll\('\.lvl'\)\.forEach\(function \(x\) \{ x\.classList\.toggle\('on', x\.contains\(/.test(src), 'nothing turns off the buttons of another setting');
const wire = src.slice(src.indexOf('  function wire(t, onSave'), src.indexOf('\n  function saveErr(')); ok(/if \(onChange\) onChange\(f, e\);\n\s+paintLvls\(f\);/.test(wire), 'painted after every change, in every editor');
console.log(n + ' choice button checks passed');
