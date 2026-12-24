// Hover hints (0.9.7): every one is Scaffold's own (data-tip). A title attribute would bring the system's box back.
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), ui = path.join(__dirname, '../ui');
let n = 0; const ok = (x, why) => { n++; assert(x, why); };
const app = fs.readFileSync(path.join(ui, 'app.js'), 'utf8');
fs.readdirSync(ui).filter((f) => /\.(js|html)$/.test(f) && f !== 'gcal-script.js').forEach((f) => {
  fs.readFileSync(path.join(ui, f), 'utf8').split('\n').forEach((l, i) => {
    const at = f + ':' + (i + 1) + ' uses the system\'s hint; write data-tip instead';
    ok(!/<[a-z][^>]*(?<![\w-])title=/i.test(l) && !/(?<![\w-])title="/.test(l.replace(/\[title="/g, '')), at);
    ok(!/setAttribute\(\s*['"]title['"]/.test(l) && !/<title>(?!Scaffold)/.test(l), at);
  });
});
// Where it goes: always inside the window and never over what it points at
const tipPlace = new Function(app.slice(app.indexOf('  function tipPlace('), app.indexOf('\n  }\n', app.indexOf('  function tipPlace(')) + 4) + '\nreturn tipPlace;')();
[[1280, 800], [800, 480], [380, 600]].forEach(([W, H]) => [[60, 28], [280, 90]].forEach(([w, h]) => [false, true].forEach((side) => {
  for (let x = 0; x <= W - 40; x += 37) for (let y = 0; y <= H - 40; y += 41) {
    const b = { left: x, top: y, right: x + 40, bottom: y + 40, width: 40, height: 40 }, p = tipPlace(b, w, h, W, H, side);
    ok(p.x >= 0 && p.y >= 0 && p.x + w <= W && p.y + h <= H, 'inside the window');
    ok(p.x + w <= b.left || p.x >= b.right || p.y + h <= b.top || p.y >= b.bottom, 'covers nothing at ' + [x, y, w, h, W, H, side]);
  }
})));
// The formatting buttons: name and keys apart
const keys = (mac) => new Function('IS_MAC', app.slice(app.indexOf("  var K_MOD ="), app.indexOf('  // Groups of small tasks (user')) + '\nreturn RTE_TOOLS;')(mac).filter((t) => t[0] !== '|');
[true, false].forEach((mac) => keys(mac).forEach((t) => { ok(t[2] && !/[()⌘]|Ctrl/.test(t[2]), 'a plain name'); ok(t[3].split('|').every((k) => k && !/\+/.test(k)), 'one cap per key'); }));
ok(keys(false)[0][3] === 'Ctrl|B' && keys(true)[0][3] === '⌘|B', 'Bold');
{   // the device's "no animations" setting stops every one of them
  const css = fs.readFileSync(path.join(ui, 'styles.css'), 'utf8');
  ok(/@media \(prefers-reduced-motion: reduce\) \{ \*, \*::before, \*::after \{ animation: none !important; transition: none !important;/.test(css), 'animations off: one rule for everything');
  ok(!/behavior: 'smooth'/.test(app), 'animations off: no smooth scrolling without calm()');
}
ok(/class="qa-b"[^\n]*data-tip="' \+ b\[4\] \+ '" /.test(app), 'Quick Access hints: only what the button does');
const src = app.slice(app.indexOf('  // ---------- hover hints'), app.indexOf('  // What an editor holds'));
ok(!/preventDefault|stopPropagation|stopImmediate/.test(src), 'closing a hint never uses up a key or a click'); ok(!/innerHTML/.test(src), 'names are never read as HTML');
console.log(n + ' hover hint checks passed');
