// The notepad (note editor, 0.9.4): nothing of the old editor may be lost, and its lines stay visible with every color.
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const app = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8'), css = fs.readFileSync(path.join(__dirname, '../ui/styles.css'), 'utf8');
const fn = (h) => { const i = app.indexOf(h); return app.slice(i, app.indexOf('\n  }\n', i)); };
const own = fn('  function openNoteEditor(n) {'), src = fn('  function notePad(') + own;   // the pad is shared with the task page (0.9.14)
let n = 0; const ok = (x, why) => { n++; assert(x, why); };
ok(src.includes("winPair(t, 'from', 'to',") && src.includes("winRead(document.getElementById('editor'), t, 'from', 'to',"), 'the hours, with All day');
['title', 'n', 'unit', 'hold', 'active'].forEach((f) => { ok(src.includes('name="' + f + '"'), 'the field ' + f); ok(src.includes("fd.get('" + f + "')"), 'saves ' + f); });
['data-day', 'data-ncolor-grid', 'data-ncolor-more', 'data-ncolor-edit', 'rteBar()', 'contenteditable="true"', "'Delete this note?'", "'Write the note first'"].forEach((x) => ok(src.includes(x), x));
ok(src.indexOf('rteBar()') < src.indexOf('class="pad"') && src.indexOf('class="pad"') < src.indexOf('class="ne-set"'), 'buttons, pad, settings');
ok(/notePad\(/.test(own) && own.indexOf('notePad(') < own.indexOf('class="ne-set"'), 'the note editor uses the pad, settings after it');
['bold', 'italic', 'underline', 'strikeThrough', 'ul', 'ol', 'cl', 'h1'].forEach((k) => ok(new RegExp("\\['" + k + "'").test(app), 'the button ' + k));
// The lines (--ink) against the paper, for the app's colors and very dark or light ones
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16)), mix = (a, b, p) => hex(a).map((v, i) => v * p + hex(b)[i] * (1 - p));
const L = (c) => { const v = c.map((x) => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
const ratio = (a, b) => (Math.max(L(a), L(b)) + .05) / (Math.min(L(a), L(b)) + .05), paper = hex(/--paper: (#\w{6})/.exec(css)[1]);
const m = [...css.matchAll(/--ink: color-mix\(in srgb, var\(--c\) (\d+)%, (#\w{6})\)/g)].map((x) => [x[1] / 100, x[2]]), lum = new Function(/function lum\(c\) \{.*\}/.exec(app)[0] + '; return lum;')();
ok(m.length === 3, 'task and event pages: a mix for normal and one for dark colors; notes: full color, and a mix for dark ones');
const COLORS = eval(/COLORS = (\[[^\]]*\])/.exec(app)[1]);
COLORS.concat('#000000', '#ffffff', '#0000ff', '#300000', '#003000', '#6b6b6b', '#5a2d00', '#400080').forEach((c) => { const k = m[lum(c) < .12 ? 1 : 0]; ok(ratio(mix(c, k[1], k[0]), paper) >= 2.2, 'lines visible with ' + c); });
ok(ratio(hex('#eef0f7'), paper) > 7, 'the text is readable on the paper');
const papers = [...css.matchAll(/--paper: (#\w{6})/g)].map((x) => hex(x[1])), dark = papers[papers.length - 1];   // the notes' own, darker (2026-12-24)
ok(papers.length === 2 && L(dark) < L(paper) / 2, 'the notes have the darker paper');
COLORS.concat('#000000', '#ffffff', '#0000ff', '#300000', '#003000', '#6b6b6b', '#5a2d00', '#400080').forEach((c) => ok(ratio(lum(c) < .12 ? mix(c, m[2][1], m[2][0]) : hex(c), dark) >= 2.2, 'note lines visible with ' + c));
['#eef0f7', '#9aa1b8'].forEach((c) => ok(ratio(hex(c), dark) > 7, 'readable: ' + c));
console.log(n + ' notepad checks passed');
