// Two pop-ups at the same moment on a computer (two events that start together): node tests/popwait.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../desktop/main.js'), 'utf8'), code = src.slice(src.indexOf('let popNow = null'), src.indexOf('function showNoteWin('));
let n = 0; const same = (a, b, m) => { n++; assert.deepStrictEqual(a, b, m); };
class Win { constructor() { this.h = {}; Win.last = this; } isDestroyed() { return false; } show() {} focus() {} setAlwaysOnTop() {} setVisibleOnAllWorkspaces() {} once() {} on(k, f) { this.h[k] = f; } close() { this.h.closed(); } }
function make(state, items, extra) {
  const shown = [], env = { state, gev: {}, quitting: false, popupWin: null, BrowserWindow: Win, screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1000, height: 800 } }) }, path, __dirname, app: {}, webPrefs: () => ({}), loadUI: (w, m, id) => shown.push(m + ':' + id), setTimeout: (f) => f(), Engine: { compute: () => Object.assign({ items: items || [] }, extra), startPopOver: (s, id) => (s.over || []).includes(id) } };
  const f = new Function(...Object.keys(env), code + '\nreturn { showPopup };')(...Object.values(env)); return { shown, show: f.showPopup, close: () => Win.last.close() };
}
let a = make({ acks: {} }); a.show('A@1', 'evremind'); a.show('B@1', 'evremind'); a.close(); a.close();
same(a.shown, ['evremind:A@1', 'evremind:B@1', 'evremind:A@1'], 'the covered one comes back, once');
a = make({ acks: {} }); a.show('A@1', 'evremind'); a.show('A@1', 'evremind'); a.close(); same(a.shown.length, 2, 'the same one never waits for itself');
const st = { acks: {} }; a = make(st); a.show('A@1', 'evremind'); a.show('B@1', 'evremind'); st.acks['evpop:A@1'] = { at: Date.now() }; a.close(); same(a.shown.length, 2, 'answered on another device meanwhile');
a = make({ acks: {} }, [{ id: 't', done: false }]); a.show('t'); a.show('B@1', 'evremind'); a.close(); same(a.shown[2], 'remind:t', 'a task too');
a = make({ acks: {} }, [{ id: 't', done: true }]); a.show('t'); a.show('B@1', 'evremind'); a.close(); same(a.shown.length, 2, 'not a finished one');
a = make({ acks: {} }, [], { paused: true }); a.show('A@1', 'evremind'); a.show('B@1', 'evremind'); a.close(); same(a.shown.length, 2, 'nothing after Stop all');
const old = { acks: {} }; a = make(old); a.show('A@1', 'evremind'); a.show('B@2', 'evremind'); old.over = ['A@1']; a.close(); same(a.shown.length, 2, 'a passed "starting now" one does not come back');
console.log(n + ' waiting pop-up checks passed');
