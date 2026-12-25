// The calendar's swipe on phones, and Quick Access opening at the eye on computers: node tests/swipe.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const app = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8'), css = fs.readFileSync(path.join(__dirname, '../ui/styles.css'), 'utf8');
let n = 0; const same = (a, b, m) => { n++; assert.deepStrictEqual(a, b, m); }, ok = (v, m) => { n++; assert(v, m); };
const line = (s) => { const l = app.split('\n').filter((x) => x.startsWith(s)); assert.strictEqual(l.length, 1, s); return l[0]; };
const { swipeAxis, swipeDir } = new Function(line('  function swipeAxis(') + line('  function swipeDir(') + 'return { swipeAxis, swipeDir };')();
same(swipeAxis(4, 3), '', 'too small to tell'); same(swipeAxis(20, 5), 'x'); same(swipeAxis(-20, 5), 'x');
same(swipeAxis(5, 20), 'y', 'scrolling'); same(swipeAxis(14, 12), 'y', 'diagonal counts as scrolling');
same(swipeDir(-120, 600, 390), 1, 'left = next'); same(swipeDir(120, 600, 390), -1, 'right = previous');
same(swipeDir(-50, 90, 390), 1, 'a short flick'); same(swipeDir(-50, 700, 390), 0, 'short and slow goes back'); same(swipeDir(20, 10, 390), 0);
const sw = app.slice(app.indexOf('  function wireSwipe('), app.indexOf('  // Drag an event in the month grid'));
ok(sw.includes('!isMobile()'), 'phone and tablet only'); ok(sw.includes('SWIPE_EDGE') && sw.includes('sideways(e.target)') && sw.includes('S.dragging'), 'edges, sideways scrolling and held events');
ok((sw.match(/calm\(\)/g) || []).length === 2, 'no movement with animations off');
ok(line('  function isMobile(').includes("PLATFORM === 'android' ||"), 'every Android device');
const q = app.slice(app.indexOf('  function wireQuick('), app.indexOf('  // ---------- Today ----------'));
ok(q.includes('if (desk && d.hit) { eatClick(); end(true); }'), 'computers: opens at the eye'); ok(q.includes('desk = !isMobile()'), 'the phone and the tablet keep the drop');
ok(q.includes('lostpointercapture') && q.includes('!e.buttons') && q.includes('!b.isConnected'), 'a release that is never seen ends the drag');
ok(/\.qa\.ph \.qa-in \{ --u: calc\(min\(84vw, 340px, 100vh - 230px\) \* \.8\)/.test(css), 'the phone: 20% smaller as one');
// Phone tweaks follow the device, not the width, so the tablet has them (user, 2026-12-25). .cal-grid's small day marks (700 px) and tiny phones (380 px) are about room.
const widths = [...css.matchAll(/@media \(max-width: (\d+)px\)/g)].map((m) => +m[1]).filter((w) => w > 380 && w < 700);
same(widths, [], 'a phone rule under a width: put it under :where(.w520) or :where(.w560)');
ok(/:where\(\.w560\) \.ch-a \.cal-bar/.test(css) && /:where\(\.w520\) \.erem/.test(css), 'marked rules');
ok(app.includes("toggle('w' + w, isMobile() || matchMedia('(max-width: '"), 'every mobile device, and narrow windows on computers');
console.log(n + ' swipe and quick access checks passed');
