// Esc, Enter and 1-5: what each key does in every situation (ui/app.js, keyAct).
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8').split('/*keyAct*/')[1].split('/*/keyAct*/')[0];
const act = new Function(src + '; return keyAct;')();
let n = 0;
const is = (k, c, want, why) => { n++; assert.strictEqual(act(k, Object.assign({ view: 'today', tabs: 5 }, c)), want, why + ' (' + k + ')'); };

// Esc: the top thing only, one layer per press
is('Escape', {}, 'quick', 'a tab with nothing open');
is('Escape', { view: 'quick' }, '', 'already on Quick Access');
is('Escape', { menu: true, layer: true, editor: true }, 'menu', 'a menu first');
is('Escape', { layer: true, editor: true, pv: true }, 'layer', 'then the pop-up on top');
is('Escape', { editor: true, pv: true }, 'editor', 'then the editor');
is('Escape', { editor: true, dirty: true }, 'discard', 'unsaved changes: ask first');
is('Escape', { pv: true, sel: true }, 'pv', 'picking the time of an event');
is('Escape', { tplEdit: true }, 'tplCancel', 'the template editor asks when something changed');
is('Escape', { typing: true }, 'blur', 'leaves the text box first');
is('Escape', { sel: true }, 'sel', 'drops the picked events');
is('Escape', { qaDrag: true, drag: true, view: 'quick' }, 'qaDrag', 'the button slides back');
is('Escape', { drag: true }, '', 'another drag');
// Enter
is('Enter', { layer: true, primary: true }, 'confirm', 'are you sure?');
is('Enter', { layer: true, primary: true, held: true }, 'swallow', 'a delete waits for a click');
is('Enter', { layer: true, primary: true, native: true }, '', 'the focused button does its own');
is('Enter', { layer: true, editor: true }, 'swallow', 'never the button underneath');
is('Enter', { pv: true, pick: true }, 'pvNext', 'the time is picked');
is('Enter', { pv: true }, 'pvNext', 'nothing picked: Skip');
is('Enter', { pv: true, pick: true, editor: true }, '', 'the editor has its own steps');
is('Enter', {}, '', 'a tab with nothing open');
// Numbers
is('1', {}, 'tab', 'first tab'); is('5', { view: 'quick' }, 'tab', 'from Quick Access'); is('6', {}, '', 'no sixth tab');
['menu', 'layer', 'editor', 'pv', 'drag', 'typing', 'tplEdit', 'blocked'].forEach((x) => is('3', { [x]: true }, '', x));
// Arrows, S, H and ?
is('ArrowLeft', { view: 'calendar' }, 'calPrev', 'calendar'); is('ArrowRight', { view: 'calendar', sel: true }, 'calNext', 'calendar with picked events');
is('ArrowLeft', {}, '', 'another tab'); is('ArrowLeft', { view: 'calendar', tpl: true }, '', 'templates'); is('ArrowRight', { view: 'calendar', inField: true }, '', 'a slider or a choice uses them');
is('s', {}, 'settings', 'settings'); is('h', {}, 'keys', 'the list'); is('?', { view: 'quick' }, 'keys', 'the list'); is('n', {}, '', 'not a shortcut');
['s', 'h', '?', 'ArrowLeft'].forEach((k) => ['menu', 'layer', 'editor', 'pv', 'drag', 'typing', 'tplEdit', 'blocked'].forEach((x) => is(k, { view: 'calendar', [x]: true }, '', x)));
// Lock, reminder, pop-up note: nothing gets past them
['Escape', 'Enter', '1', '3', '5'].forEach((k) => { is(k, { blocked: true }, '', 'blocked'); is(k, { blocked: true, pv: true, pick: true, sel: true }, '', 'blocked, whatever is behind'); });
is('Enter', { blocked: true, layer: true, primary: true }, 'swallow', 'no confirming over a lock or reminder');
is('Escape', { blocked: true, layer: true }, 'layer', 'only closes the box on top of it');
// The line in Settings opens the same list as H and ?, and only where there is a keyboard
const app = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8'), row = app.split('\n').find((l) => l.includes("title: 'Shortcuts'"));
n++; assert(row && row.includes("act: 'openKeys'") && row.includes("PLATFORM === 'desktop'") && !row.includes('android'), 'Shortcuts in Settings');
n++; assert(app.includes('openKeys: function () { openKeys(); }') && app.includes("else if (act === 'keys') openKeys();"), 'the same list');
console.log(n + ' keyboard checks passed');
