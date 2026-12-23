// The event page (0.9.13): what a drag in the small day preview does, and what the page must keep.
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), src = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8'), css = fs.readFileSync(path.join(__dirname, '../ui/styles.css'), 'utf8');
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); };
const { evdDrag, evdView } = new Function(src.split('/*evdDrag*/')[1].split('/*/evdDrag*/')[0] + '; return { evdDrag, evdView };')();
const M = 60000, H = 60 * M, D = Date.UTC(2026, 11, 23), at = (h) => D + h * H;
for (let dt = -30 * H; dt <= 30 * H; dt += 7 * M) for (const [a, b] of [[14, 15], [23, 24.5], [0, 0.25], [9.1, 22]]) {
  const mv = evdDrag('move', at(a), at(b), dt, D), s = evdDrag('a', at(a), at(b), dt, D), e = evdDrag('b', at(a), at(b), dt, D);
  ok(mv.e - mv.s === at(b) - at(a), 'moving keeps the length'); ok((mv.s - at(a)) % (15 * M) === 0, 'in steps of 15 minutes');
  ok(s.e === at(b) && s.e - s.s >= 15 * M, 'pulling the start leaves the end'); ok(e.s === at(a) && e.e - e.s >= 15 * M, 'pulling the end leaves the start');
  const v0 = { from: at(a) - H, to: at(b) + H }, v = evdView(v0, mv.s, mv.e);
  ok(v.to - v.from === v0.to - v0.from, 'the scale stays while dragging'); ok(v.from <= mv.s && v.to >= mv.e, 'the event never leaves the visible hours');
}
ok(evdView({ from: at(13), to: at(16) }, at(14.25), at(15.25)).from === at(13), 'a small move leaves the hours where they are');
ok(/\[\['when', 'When'\], \['basics', 'Basics'\], \['links', 'Links'\], \['remind', 'Reminders'\]\]\.concat\(strict\(\) \? \[\['env', 'Environment'\]\] : \[\]\)/.test(src), 'the tabs');
ok(/if \(!ro && !tp\) \$modal\.querySelector\('\[data-etab="when"\]'\)\.hidden = true;/.test(src) && /box\.addEventListener\('click', function \(\) \{ if \(Date\.now\(\) - dropped > 400\) openWhen\(\)/.test(src), 'When opens from the preview, not after a drag; a template keeps its tab');
ok(/epane\('env', evMode\)/.test(src) && !/\['focus', 'Focus'\]/.test(src), 'Environment holds the restriction mode');
ok(/data-etab\]:not\(\[data-etab=track\]\):not\(\[hidden\]\)/.test(src), 'Next and Enter skip a hidden tab');
const page = src.slice(src.indexOf('  function wireEvDay('), src.indexOf('  // tp: the event belongs to a template (see tplItemEdit)'));
ok(!/\+ (me|x|it)\.name|\+ name\(it\.r\)/.test(page) && (page.match(/esc\(/g) || []).length >= 3, 'titles are never read as HTML'); ok(!/apply\(|opPut/.test(page), 'the preview itself saves nothing');
ok(/o\.ro \|\|/.test(page) && /a\.id === o\.id/.test(page), 'read-only events do not drag; the event itself is not shown twice');
ok(css.indexOf('.ev-ed') < css.indexOf('@media (prefers-reduced-motion: reduce) { *,'), 'the animation rule stays last');
console.log(n + ' event page checks passed');
