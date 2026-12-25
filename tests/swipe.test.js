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
ok(sw.includes('!isPhone()'), 'phones only'); ok(sw.includes('SWIPE_EDGE') && sw.includes('sideways(e.target)') && sw.includes('S.dragging'), 'edges, sideways scrolling and held events');
ok((sw.match(/calm\(\)/g) || []).length === 2, 'no movement with animations off');
const ph = line('  function isPhone('); ok(ph.includes("PLATFORM !== 'desktop'") && ph.includes('< 600'), 'not computers or tablets');
const q = app.slice(app.indexOf('  function wireQuick('), app.indexOf('  // ---------- Today ----------'));
ok(q.includes('if (desk && d.hit) { eatClick(); end(true); }'), 'computers: opens at the eye'); ok(q.includes("desk = PLATFORM !== 'android' && !matchMedia('(pointer: coarse)').matches"), 'the phone and the tablet keep the drop');
ok(q.includes('lostpointercapture') && q.includes('!e.buttons') && q.includes('!b.isConnected'), 'a release that is never seen ends the drag');
ok(/\.qa\.ph \.qa-in \{ --u: calc\(min\(84vw, 340px, 100vh - 230px\) \* \.8\)/.test(css), 'the phone: 20% smaller as one');
console.log(n + ' swipe and quick access checks passed');
