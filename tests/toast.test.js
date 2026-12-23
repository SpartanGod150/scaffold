// Mac notification cards (0.9.12): the Mac never uses the system's, every file is packaged, titles are never read as HTML.
const fs = require('fs'), path = require('path'), assert = require('assert'), d = path.join(__dirname, '../desktop'), read = (f) => fs.readFileSync(path.join(d, f), 'utf8');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const main = read('main.js'), files = require('../desktop/package.json').build.files, body = main.slice(main.indexOf('function notify('), main.indexOf('n.show()'));
ok(body.indexOf("'darwin') { Toast.toast(title, body); return; }") > 0 && body.indexOf('Toast.toast') < body.indexOf('new Notification'), 'Mac: only the card, never both');
ok((main.match(/new Notification\(/g) || []).length === 1, 'one place sends system notifications');
['toast.js', 'toast-preload.js', 'toast-page.js', 'toast.html'].forEach((f) => { ok(fs.existsSync(path.join(d, f)), f + ' exists'); ok(files.includes(f), f + ' is packaged'); });
ok(!/innerHTML|insertAdjacentHTML/.test(read('toast-page.js')), 'text only');
ok(/focusable: false/.test(read('toast.js')) && /type: 'panel'/.test(read('toast.js')) && /skipTransformProcessType: true/.test(read('toast.js')), 'no focus, over full screen, Dock icon stays');
ok(/prefers-reduced-motion: reduce/.test(read('toast.html')), 'follows the animation setting');
console.log(n + ' notification card checks passed');
