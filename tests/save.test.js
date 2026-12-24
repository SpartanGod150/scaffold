// Save never fails without a word, and a new event started from a task saves (0.9.15's bug: "Cannot read properties of null (reading 'link')").
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), src = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8');
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); }, part = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
const ev = part('  function openEventEditor(', '\n  function closeModal('), wire = part('  function wire(t, onSave', '\n  function saveErr('), save = part("        var ng = null, grec = G && recAt(lv)", '        if (nf === ');
// The part that takes the linked task's details, run for real: new or not, linked before or not.
const run = (isNew, was, now, grouped) => {
  const rec = { id: 't', desc: '', steps: [{ i: 'a', t: 'A' }], mode: 'study', rem: [{ m: 5, push: 'nag', at: 'start' }], grp: 1 }, L0 = isNew || !was ? null : { link: { k: 'todo', id: 't' }, o: 'o' }, c = { id: 'e', start: 1, link: now ? { k: 'todo', id: 't', o: 'e' } : undefined };
  const f = new Function('G', 'recAt', 'lv', 'link0', 'L0', 'S', 'E', 'joined', 'clone', 'readDesc', 'drte', 'fd', 'readRem', 'f', 'linkedOs', 'groupHtml', 'descMd', 'desc0', 'startRem', 'rem0', 'mode0', 'mv', 'c', 'descChanged', save + '; return { c: c, mv: mv, rv: rv, kept: kept };');
  return f(now ? rec : null, () => (now ? rec : null), now, was, L0, { state: {} }, { groupOf: () => (grouped ? rec : null), stepsOf: (x) => x.steps }, (x) => Object.assign({}, x, { grp: 1 }), (x) => JSON.parse(JSON.stringify(x)), () => {}, null, { get: () => 'study' }, () => rec.rem, null, () => [], () => 'LIST', (x) => x || '', '', (l) => l.map((x) => ({ m: x.m, push: x.push })), [], '', '', c, false);
};
let r = run(true, 'todo:t', 'todo:t'); ok(r.c.desc === 'LIST' && r.mv === 'study' && r.rv.length === 1 && !r.kept, 'a new event started from a task: saves, and takes its small tasks, mode and reminders');
r = run(true, '', 'todo:t'); ok(r.c.desc === 'LIST' && r.mv === 'study', 'linked by hand: the same'); r = run(true, 'todo:t', ''); ok(r.c.desc === undefined, 'started from a task, then unlinked');
r = run(false, 'todo:t', 'todo:t', true); ok(r.kept && r.c.desc === undefined && r.rv.length === 0, 'an event linked before: its own copy is left alone'); r = run(false, 'todo:t', 'todo:t', false); ok(r.kept, 'the task of an older cycle: no error either');
ok(!/L0\.link/.test(save.replace(/kept && E\.groupOf\(S\.state, L0\.link\)/, '')), 'L0 is only read when there is one');
ok(wire.includes('f.noValidate = true') && /try \{ onSave\(new FormData\(f\), f\); \} catch \(x\) \{[^}]*saveErr\(f, /.test(wire), 'errors while saving are shown'); ok(/badField\(f\); if \(bad\) \{ goField\(f, bad\); return toast\(/.test(wire), 'a field that is not right: said, and its tab opens');
['Add at least one small task', 'Pick the deadline day', 'Pick the start time'].forEach((m) => { const re = new RegExp("openPane\\(f0, '(desc|when)'\\); return toast\\('" + m, 'g'), all = src.split("return toast('" + m).length - 1; ok((src.match(re) || []).length === all && all, m + ': its tab opens too'); });
ok((src.match(/\n    (var \w+ = )?wire\(t, function \(fd/g) || []).length >= 5 && ev.includes('wire(t, function (fd)'), 'every editor saves through wire');
console.log(n + ' save checks passed');
