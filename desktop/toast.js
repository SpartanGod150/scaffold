/* Mac: Scaffold's own small notifications (user, 2026-12-23). macOS only shows the system's for signed apps, and Scaffold isn't signed.
   One see-through panel at the top right of the screen in use. It never takes the focus, shows over full-screen apps and on every
   space, and leaves the Dock icon alone (a panel doesn't need the app to become a background one, unlike a normal window). */
const { BrowserWindow, ipcMain, screen } = require('electron'), path = require('path');
const W = 380;
let win = null, ready = false, queue = [], held = false, onOpen = () => {};
const alive = () => !!win && !win.isDestroyed();
function place(h) { const a = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea; return { x: a.x + a.width - W, y: a.y, width: W, height: Math.min(h, a.height) }; }
function make() {
  ready = false;
  win = new BrowserWindow(Object.assign(place(120), { type: 'panel', title: 'Scaffold notifications', frame: false, transparent: true, hasShadow: false, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, focusable: false, acceptFirstMouse: true, skipTaskbar: true, show: false,
    webPreferences: { preload: path.join(__dirname, 'toast-preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } }));
  win.isToast = true;
  win.setAlwaysOnTop(true, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  win.loadFile(path.join(__dirname, 'toast.html'));
  win.webContents.on('did-finish-load', () => { ready = true; win.webContents.send('toast-hold', held); queue.splice(0).forEach((t) => win.webContents.send('toast-add', t)); });
  win.on('closed', () => { win = null; ready = false; });
}
function toast(title, body) { const t = { title: String(title || ''), body: String(body || '') }; if (!alive()) make(); if (ready) win.webContents.send('toast-add', t); else queue.push(t); }
/** While the screen is locked or dark the cards wait, so they are still there on return. */
function hold(on) { held = on; if (alive() && ready) win.webContents.send('toast-hold', on); }
ipcMain.on('toast-size', (e, h) => {
  if (!alive() || e.sender !== win.webContents) return;
  if (!h) { win.destroy(); return; }   // nothing left: no invisible window stays over the corner
  win.setBounds(win.isVisible() ? Object.assign(win.getBounds(), { height: h }) : place(h)); if (!win.isVisible()) win.showInactive();
});
ipcMain.on('toast-open', (e) => { if (alive() && e.sender === win.webContents) onOpen(); });
module.exports = { toast, hold, onOpen: (f) => { onOpen = f; } };
