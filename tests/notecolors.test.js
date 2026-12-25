// The notes' color grid (0.9.6): its own palette, separate from the events' one. Runs the app's real code on the real engine.
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), E = require('../shared/engine.js');
const app = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8');
const cut = (a, b) => { const i = app.indexOf(a); assert(i >= 0, a); return app.slice(i, app.indexOf(b, i)); };
const line = (a) => cut(a, '\n');
let clock = 1798000000000, n = 0;
const same = (a, b, why) => { n++; assert.deepStrictEqual(a, b, why); };
function device(state, who) {
  const S = { state };
  const src = [line('  function p2(n)'), cut('  function satTo(', '  // Its title on top'), line('  var COLORS = ['), line('  var GCOLORS = {'), cut('  function usedCount(field)', '  function emojiButtons('), line('  function savedColors()'), cut('  function colorCfg(p)', '  // The color grid (event and note')].join('\n');
  const f = new Function('S', 'E', 'live', 'apply', 'by', 'now', 'evAll', 'mergePatch', 'toast', src + '\nreturn { COLORS, EV_PAL, NOTE_PAL, noteVivid, notePale, saveColor, changeColor, colorCfg, colorCfgPatch, startNoteColors, noteColorList, evColorList };');
  const live = (m) => Object.values(S.state[m] || {}).filter((x) => x && !x.del), mp = (a, b) => { Object.keys(b).forEach((m) => { a[m] = Object.assign(a[m] || {}, b[m]); }); return a; };
  const d = f(S, E, live, (p) => { d.sent.push(p); E.merge(S.state, p); }, () => who, () => ++clock, () => S.state.events, mp, () => {});
  d.S = S; d.sent = []; return d;
}
const put = (st, m, r) => E.merge(st, E.opPut(m, r, 'x', r.ts || 1000));
function fill() {
  const st = E.emptyState();
  put(st, 'cfg', { id: 'colors', list: ['#5f7d8b'], order: ['#f4511e', '#7986cb'], hide: ['#ffffff'] });
  put(st, 'notes', { id: 'a', text: 'A', every: 60, color: '#5f7d8b', ts: 5000 }); E.merge(st, { notes: { b: { id: 'b', text: 'B', every: 60, color: '#ffd75e', ts: 7000, by: 'x' }, c: { id: 'c', text: 'C', every: 60, ts: 8000, by: 'x' } } });
  put(st, 'todos', { id: 't', title: 'T', color: '#5ed3a8' }); put(st, 'events', { id: 'e', title: 'E', start: 1, end: 2, color: '#5f7d8b' }); put(st, 'events', { id: 'g', title: 'G', start: 1, end: 2, color: '#ffd75e' });
  return st;
}
const copy = (x) => JSON.parse(JSON.stringify(x));

// It starts as the old row: same colors, same order; the events' record is untouched
let d = device(fill(), 'mac'), ev0 = copy(d.S.state.cfg.colors), evL = d.evColorList();
d.startNoteColors(); let L = d.noteColorList();
same(L[0], '#5ed3a8', 'most used first, like the old row'); same(L.slice(1, 8), d.COLORS.filter((c) => c !== '#5ed3a8'), 'then the app\'s colors in their order'); same(L[8], '#5f7d8b', 'your own color is there'); same(L.length, 9);
same(d.S.state.cfg.colors, ev0, 'events: record'); same(d.sent.length, 1); d.startNoteColors(); same(d.sent.length, 1, 'only once');
// Adding a color on one side never shows on the other
d.saveColor('#112233', d.NOTE_PAL); same(d.evColorList(), evL, 'a note color is not an event color'); same(d.noteColorList().includes('#112233'), true);
d.saveColor('#445566'); same(d.noteColorList().includes('#445566'), false, 'an event color is not a note color'); same(d.evColorList().includes('#445566'), true);
// Order
const cf = d.colorCfg(d.NOTE_PAL); cf.order = d.noteColorList().reverse(); d.S.state.cfg.noteColors.order = cf.order; same(d.noteColorList()[0], cf.order[0], 'dragged order'); same(d.evColorList().slice(0, 2), evL.slice(0, 2), 'events keep theirs');
// Changing a color everywhere: only notes, and their pop-up times stay
let evs = copy(d.S.state.events), evCfg = copy(d.S.state.cfg.colors), next = (id) => E.notePops(d.S.state.notes[id], 1798000000000), t0 = next('b');
d.changeColor('#ffd75e', '#aa0000', { pal: d.NOTE_PAL });
same(d.S.state.notes.b.color, '#aa0000'); same(d.S.state.notes.b.anchor, 7000, 'same pop-up times'); same(d.S.state.notes.c.color, '#aa0000', 'a note with no color had the yellow one'); same(d.S.state.notes.a.color, '#5f7d8b', 'other notes stay'); same(next('b'), t0);
same(d.S.state.events, evs, 'events untouched'); same(d.S.state.cfg.colors, evCfg, 'events\' list untouched'); same([d.noteColorList().includes('#ffd75e'), d.noteColorList().includes('#aa0000')], [false, true]);
// Deleting: its notes turn white
d.changeColor('#5f7d8b', '', { pal: d.NOTE_PAL }); same(d.S.state.notes.a.color, '#ffffff'); same(d.S.state.notes.a.text, 'A'); same(d.noteColorList().includes('#5f7d8b'), false); same(d.S.state.events, evs, 'events untouched');
// And the other way round
const ns = copy(d.S.state.notes), nc = copy(d.S.state.cfg.noteColors); d.changeColor('#5f7d8b', '', {}); same(d.S.state.events.e.color, '#ffffff'); same(d.S.state.notes, ns, 'notes untouched'); same(d.S.state.cfg.noteColors, nc, 'notes\' list untouched');
// Sync: a device that starts its list later never replaces one that was changed
const other = device(fill(), 'phone'); other.startNoteColors(); const mine = copy(d.S.state.cfg.noteColors); E.merge(d.S.state, copy(other.S.state)); same(d.S.state.cfg.noteColors, mine); E.merge(other.S.state, copy(d.S.state)); same(other.noteColorList(), d.noteColorList(), 'both show the same');
// An older version keeps the record while it edits notes, and a color it gives a note shows up
const old = copy(d.S.state); E.merge(old, E.opPut('notes', Object.assign({}, old.notes.b, { color: '#123123' }), 'old', ++clock)); E.merge(d.S.state, old); same(d.S.state.cfg.noteColors, mine); same(d.noteColorList().includes('#123123'), true);
same([d.EV_PAL.max, d.NOTE_PAL.max], [24, 16], '3 rows of 8 in events, 2 in notes');
// Shown stronger than kept (2026-12-24), and what is picked is what shows
const sat = (h) => { const v = [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16)), m = Math.max(...v); return m ? (m - Math.min(...v)) / m : 0; };
const near = (a, b, k) => [1, 3, 5].every((i) => Math.abs(parseInt(a.substr(i, 2), 16) - parseInt(b.substr(i, 2), 16)) <= k);
const V = d.COLORS.map(d.noteVivid); d.COLORS.forEach((c, i) => { n++; assert(sat(V[i]) > sat(c) + .15, c + ' is stronger: ' + V[i]); });
same(new Set(V).size, 8); V.forEach((a, i) => V.forEach((b, k) => { if (i < k) { n++; assert(!near(a, b, 40), a + ' and ' + b + ' look alike'); } }));
['#ffffff', '#000000', '#808080'].forEach((c) => same(d.noteVivid(c), c, 'greys stay'));
for (let i = 0; i < 4000; i++) { const c = '#' + ((i * 7919 * 31) % 16777216).toString(16).padStart(6, '0'); assert(near(d.noteVivid(d.notePale(c)), c, 2), 'picked ' + c + ' shows ' + d.noteVivid(d.notePale(c))); }
n++;
console.log(n + ' note color checks passed');
