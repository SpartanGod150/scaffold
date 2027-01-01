/* Scaffold desktop (Mac + Windows): tray app that reminds, pops up, locks the screen and syncs with every other device. */
const { app, session, BrowserWindow, Tray, Menu, Notification, ipcMain, screen, globalShortcut, nativeImage, dialog, shell, powerMonitor, net } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');
const crypto = require('crypto');
const Engine = require('./ui/engine.js');
const { Sync } = require('./sync.js');
const Modes = require('./modes.js');
const Vault = require('./vault.js');
const Calendar = require('./calendar.js');
const Gauth = require('./gauth.js');
const WebPush = require('./webpush.js');
let GBridge; try { GBridge = require('../shared/gbridge.js'); } catch (e) { GBridge = require('./ui/gbridge.js'); }   // packaged app: copied into ui/
const Toast = require('./toast.js');
const Updater = require('./updater.js');
const Disk = require('./disk.js');
const KeepAlive = require('./keepalive.js');
const UPDATE_CFG = (() => { try { return require('./ui/update.json'); } catch (e) { return {}; } })();

// Nothing the user sees may say Electron (user, 2026-12-23): the plain Electron program refuses to run Scaffold. Tests use the
// packaged "Scaffold Test" (npm start), which is always a dev copy with its own data and can load a test script.
if (!app.isPackaged) { console.error('Run "npm start": it builds and opens Scaffold Test, never the plain Electron program.'); process.exit(1); }
if (app.getName() === 'Scaffold Test') {
  process.env.SCAFFOLD_DEV = '1';
  if (process.env.SCAFFOLD_TEST_SCRIPT) { global.__scaffoldDir = __dirname; require(process.env.SCAFFOLD_TEST_SCRIPT); }
}
if (process.env.SCAFFOLD_DEV) app.setPath('userData', process.env.SCAFFOLD_DATA || (app.getPath('userData') + '-dev'));   // SCAFFOLD_DATA: run several test devices
if (process.platform === 'win32') app.setAppUserModelId('Scaffold');   // Windows notifications and the taskbar group show this name, not "electron.app…"
const GOT_LOCK = !!process.env.SCAFFOLD_DATA || app.requestSingleInstanceLock();
if (!GOT_LOCK) app.quit();

const UI = path.join(__dirname, 'ui', 'index.html');
const DATA = app.getPath('userData');
// Windows: a hard stop (Task Manager, or a quit that ends the process) can leave Chromium's graphics and code caches half-written,
// and the next start opens a window that stays black while the tray works (user, 2026-12-10; also 2026-12-02). They are only
// caches, so they are thrown away at every start (only by the instance that got the lock) and rebuilt in a second.
if (GOT_LOCK && process.platform === 'win32' && !process.env.SCAFFOLD_DATA) {
  ['GPUCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'GraphiteDawnCache', 'ShaderCache', 'GrShaderCache', 'Code Cache'].forEach((n) => { try { fs.rmSync(path.join(DATA, n), { recursive: true, force: true }); } catch (e) {} });
}
const STATE_F = path.join(DATA, 'state.json');
const LOCAL_F = path.join(DATA, 'local.json'), LINK_F = path.join(DATA, 'link.json');
const STOP_F = path.join(DATA, 'STOP');           // creating this file triggers an emergency stop (escape hatch)
// Always on: after "Quit Scaffold" it stays off until opened by hand; automatic starts (login, keep-alive) see quit.flag and leave.
const KA = KeepAlive.flags(DATA);
const KEEPALIVE_ON = !process.env.SCAFFOLD_DEV || !!process.env.SCAFFOLD_KEEPALIVE_TEST;
const AUTO_START = process.argv.includes('--background') || (process.platform === 'darwin' && (() => { try { return app.getLoginItemSettings().wasOpenedAtLogin; } catch (e) { return false; } })());
// Mac: opened by hand, the window opens. Quiet: after a login, an update or a restart by the keep-alive.
let QUIET = true;
if (GOT_LOCK) {
  if (fs.existsSync(KA.quit)) { if (AUTO_START) app.exit(0); else try { fs.unlinkSync(KA.quit); } catch (e) {} }
  QUIET = AUTO_START || fs.existsSync(KA.updating) || require('os').uptime() < 180;
  try { fs.unlinkSync(KA.updating); } catch (e) {}
}
const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

let state, local, tray, mainWin, popupWin, noteWin, waWin, lockWin, closeWin, coverWin, blockedWin, guard = null, sync = null;

function readJSON(f, d) { return Disk.read(f) || d; }
function writeJSON(f, v, bakMs) { Disk.write(f, v, bakMs !== undefined, bakMs); }   // bakMs: how often its spare copy is refreshed
function saveState() { writeJSON(STATE_F, state, 10 * 60000); }
// This device's own copy of Google Calendar (never synced; every device pulls it).
const GEV_F = path.join(DATA, 'gcal.json');
let gev = {};
function saveLocal() { writeJSON(LOCAL_F, local, 10 * 60000); Disk.saveLink(LINK_F, local); }
function E_MAPS_FIX() { Engine.MAPS.forEach((m) => { state[m] = state[m] || {}; }); }
function rec(id) { return (state.tasks || {})[id] || (state.todos || {})[id] || {}; }

// A key for this computer that survives reinstalling Scaffold (the OS's own machine id, hashed), so a reinstall
// gets its old place in Devices back instead of showing up twice.
function hardwareKey() {
  try {
    const { execFileSync } = require('child_process');
    let raw = '';
    if (process.platform === 'darwin') raw = (/"IOPlatformUUID" = "([^"]+)"/.exec(execFileSync('ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'], { encoding: 'utf8', timeout: 5000 })) || [])[1] || '';
    else if (process.platform === 'win32') raw = (/MachineGuid\s+REG_SZ\s+(\S+)/.exec(execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { encoding: 'utf8', timeout: 5000, windowsHide: true })) || [])[1] || '';
    return raw ? crypto.createHash('sha256').update('scaffold:' + raw).digest('hex').slice(0, 16) : '';
  } catch (e) { return ''; }
}
function loadAll() {
  state = readJSON(STATE_F, Engine.emptyState());
  gev = readJSON(GEV_F, {});
  if (Engine.dropPulledCopies(state, Date.now())) saveState();
  const hw = hardwareKey();
  local = Object.assign({
    deviceId: (process.platform === 'darwin' ? 'mac-' : 'pc-') + (hw ? hw.slice(0, 8) : crypto.randomBytes(4).toString('hex')),
    deviceName: process.platform === 'darwin' ? 'MacBook' : 'PC',
    syncCode: '', since: '', autostart: true, frozen: {},
    lastCheck: Date.now(), lastSnapSeen: 0, firstRun: true,
    vaultPath: '', vaultSig: '', ticked: {}, calUrl: '', calSecret: crypto.randomBytes(18).toString('hex'), calMap: {}
  }, Disk.readLocal(LOCAL_F, LINK_F));
  local.hw = hw;
  if (Disk.restored.has(STATE_F)) { local.since = ''; local.fbSince = 0; }   // an older copy: ask the other devices for everything again
  E_MAPS_FIX();
  saveLocal();
}

// ---------- state changes ----------
function applyPatch(patch, publish) {
  const tests = Object.keys(patch.log || {}).filter((k) => patch.log[k].type === 'test-remind' && !(state.log || {})[k] && patch.log[k].ts > Date.now() - 120000);
  const rel = Object.keys(patch.log || {}).some((k) => patch.log[k].type === 'release' && !(state.log || {})[k] && patch.log[k].ts > Date.now() - 3600e3 && Updater.newer(patch.log[k].v || '0', app.getVersion()));   // asked before the merge: after it the release is already in the state
  const changed = Engine.merge(state, patch);
  if (changed) Engine.dropPulledCopies(state, Date.now());   // old Google copies from devices on older versions
  if (tests.length) { testRemind(); pushWeb('🧪 Test reminder', 'Notifications work on this device.', 'test:' + tests[0]); }
  if (rel) { setTimeout(runUpdate, 5000 + Math.random() * 20000); setTimeout(runUpdate, 120000); }   // a new version was just released; GitHub can still name the old one for a moment, so ask twice
  if (changed) saveState();
  if (publish && sync) sync.publish(Engine.chunks(patch), false);
  if (changed || publish) { evaluate(); notifyUI(); }
  if (changed) {
    tickVault(patch);
    const at = (gev._meta && gev._meta.at) || 0;
    const ops = Object.keys(patch.cfg || {}).filter((k) => k.indexOf('calop:') === 0).map((k) => patch.cfg[k]);
    if (Object.values(patch.events || {}).concat(ops).some((e) => e && e.pushed > at)) lastPull = 0;   // Google just changed: read it soon
    if (patch.events || patch.todos || ops.some((o) => o && !o.done && !o.err)) calSoon();
  }
}
function notifyUI() {
  BrowserWindow.getAllWindows().forEach((w) => { if (!w.isDestroyed() && w !== waWin && !w.isToast) w.webContents.send('native'); });
  updateTray();
}

// ---------- sync ----------
function startSync() {
  if (sync) { sync.stop(); sync = null; }
  local.sync = { status: local.syncCode ? 'connecting…' : 'off' };
  if (!local.syncCode) return;
  sync = new Sync({
    code: local.syncCode, deviceId: local.deviceId, since: local.since,
    onPatch: (p, isSnap) => { if (isSnap) local.lastSnapSeen = Date.now(); applyPatch(p, false); },
    onStatus: (s) => { local.sync = { status: s }; notifyUI(); },
    onSince: (id) => { local.since = id; saveLocalSoon(); },
    relay: () => { const r = relayCfg(); return r && r.url !== 'google' ? r : null; },   // the backup mailbox is the script's only
    firebase: () => Engine.fbUrl(state),
    fbSince: local.fbSince || 0,
    onFbSince: (t) => { local.fbSince = t; saveLocalSoon(); },
    onScriptOld: (old) => { if (!!local.scriptOld !== old && local.calUrl) { local.scriptOld = old; saveLocalSoon(); notifyUI(); } },
    onBackupStart: () => maybeSnapshot(true)
  });
  sync.start();
  setTimeout(() => { shareRelay(); maybeSnapshot(true); }, 4000);
}
// Another network (Wi-Fi changed, cable in or out, back from no network): the old connections are dead but look open for a
// minute or more, so open new ones right away.
let netSig = null;
function netWatch() {
  const nets = os.networkInterfaces(), sig = Object.keys(nets).sort().map((n) => (nets[n] || []).filter((a) => !a.internal && (a.family === 'IPv4' || a.family === 4)).map((a) => n + a.address).join()).filter(Boolean).join('|');
  if (netSig !== null && sig !== netSig && sig && sync) sync.reconnect();
  netSig = sig;
}
// Never disconnected in silence: a computer that used to sync and has no code any more (not by the Disconnect button), or that
// has reached no other device for 30 min with the network on, says so. Again every 3 h while it lasts.
let linkSaid = 0, linkOkAt = Date.now();
function linkWatch() {
  const now = Date.now(), up = /^connected/.test((local.sync && local.sync.status) || '');
  if (up || !net.isOnline()) { linkOkAt = now; if (up) linkSaid = 0; return; }
  const others = Object.values(state.devs || {}).some((d) => d && !d.del && d.id && String(d.id).split('#')[0] !== local.deviceId && d.ts > now - 14 * 864e5);
  const lost = !local.syncCode && !local.syncOff && others, stuck = !!local.syncCode && now - linkOkAt > 30 * 60000;
  if ((!lost && !stuck) || now - linkSaid < 3 * 3600e3) return;
  linkSaid = now;
  notify('⚠️ This computer is not connected to your other devices', lost ? 'To connect it again: on another device, Settings → Setup → Add a device. Then type its code here, in Settings → Setup.' : 'Changes made here and on your other devices don\u2019t reach each other. Scaffold keeps trying.');
}
// Google backup mailbox (the calendar script): this computer's own link, else the one another device shared.
function relayCfg() {
  if (Engine.google(state)) return { url: 'google', secret: '' };   // "Sign in with Google" wins over the old script
  if (local.calUrl) return { url: local.calUrl, secret: local.calSecret };
  const r = state.cfg && state.cfg.relay;
  return r && !r.del && r.url ? { url: r.url, secret: r.secret } : null;
}
function shareRelay() {
  const r = state.cfg && state.cfg.relay;
  if (local.calUrl && (!r || r.url !== local.calUrl || r.secret !== local.calSecret))
    applyPatch(Engine.opPut('cfg', { id: 'relay', url: local.calUrl, secret: local.calSecret }, local.deviceId, Date.now()), true);
}
let saveT;
function saveLocalSoon() { clearTimeout(saveT); saveT = setTimeout(saveLocal, 2000); }
function maybeSnapshot(force) {
  if (!sync) return;
  const quiet = Date.now() - (local.lastSnapSeen || 0) > (5 * 3600e3 + Math.random() * 3600e3);
  if (force || quiet) { sync.publish(Engine.chunks(Engine.snapshot(state, Date.now())), true); local.lastSnapSeen = Date.now(); saveLocal(); }
}

// ---------- the loop ----------
function evaluate() {
  const now = Date.now();
  if (fs.existsSync(STOP_F)) { try { fs.unlinkSync(STOP_F); } catch (e) {} if (!state.pause.on) applyPatch(Engine.opPause(true, local.deviceId, now), true); }
  // dev only: tests feed patches through this file
  const INJ = path.join(DATA, 'inject.json');
  if (process.env.SCAFFOLD_DEV && fs.existsSync(INJ)) { try { const p = JSON.parse(fs.readFileSync(INJ, 'utf8')); fs.unlinkSync(INJ); applyPatch(p, true); return; } catch (e) { console.error('inject', e); } }
  const full = Object.assign({}, state, { gev });   // with Google's events: a deadline "at the end of the event" follows them
  const r = Engine.compute(full, now);
  // reminders
  const rem = Engine.dueReminders(full, local.lastCheck || now - 60000, now);
  // a complex task started while this computer slept or was offline: its first pop-up still shows, once
  const seen = local.starts || Object.fromEntries(r.items.filter((i) => i.began && i.began <= (local.lastCheck || now)).map((i) => [i.id, i.began]));
  Engine.newStarts(r, full, seen).forEach((x) => { if (!rem.some((y) => y.id === x.id)) rem.push(x); });
  local.starts = Object.fromEntries(r.items.filter((i) => i.began).map((i) => [i.id, r.paused ? seen[i.id] || 0 : i.began]));
  local.lastCheck = now; saveLocalSoon();
  rem.forEach((x) => {
    const it = x.item;
    const when = !it.hasDue ? 'no deadline' : it.status === 'late' ? (it.dueToday ? 'late since ' + hm(it.due) : 'overdue since ' + it.deadlineDay) : it.future ? 'due ' + it.deadlineDay + ' ' + hm(it.due) : 'due ' + hm(it.due);
    const body = (Engine.taskText(state, it.id, now) + '\n').replace(/^\n/, '') + `Time for this · ${when}`;
    notify(`${it.task.emoji || '⏰'} ${it.task.title}`, body);
    pushWeb(`${it.task.emoji || '⏰'} ${it.task.title}`, body, `r:${it.id}:${Math.floor(x.at / 60000)}`);
    if (x.popup && !r.lock) showPopup(it.id);
  });
  // event reminders and In Advance reminders (Nudge = notification, Nag = pop-up too)
  Engine.eventReminders(full, local.lastCheckEv || now - 60000, now).forEach((h) => {
    const e = h.kind ? rec(h.ref) || {} : (state.events || {})[h.id] || gev[h.id] || {};
    const ebody = (h.kind && Engine.stepsOf(e) ? Engine.taskText(state, h.ref, h.start) + '\n' : !h.kind && Engine.groupText(full, e, h.start) != null ? (Engine.groupText(full, e, h.start).slice(0, 200) + '\n').replace(/^\n/, '') : e.desc ? Engine.plainNote(String(e.desc).replace(/<[^>]+>/g, ' ')).trim().slice(0, 200) + '\n' : '') + Engine.remWhen(h);
    notify(`${h.icon || '📅'} ${h.title}`, ebody);
    pushWeb(`${h.icon || '📅'} ${h.title}`, ebody, `e:${h.key}:${h.m}`);
    if (h.popup && !r.lock) showPopup(h.key, 'evremind');
  });
  local.lastCheckEv = now;
  // deadline lock: Scaffold's window with the task and "I did it"; the lock's mode (Full Lock by default) handles the rest
  if (r.lock) showLockWin(); else hideLockWin();
  if (guard) guard.tick();
  keepAlive(!r.paused && (!!r.lock || !!Engine.activeMode(Object.assign({}, state, { gev }), now)));
  // reminder notes
  if (r.notes.length) showNoteWin(r.notes); else closeNoteWin();
  updateTray(r);
}
// Always-on (watchdog + OS job) only while a deadline lock or a restriction mode runs.
let kaOn = false, kaChild = null;
function keepAlive(on) {
  if (!KEEPALIVE_ON || on === kaOn) return;
  kaOn = on;
  if (on) {
    try { fs.writeFileSync(KA.guard, new Date().toISOString()); } catch (e) {}
    safe('keepalive', () => { kaChild = KeepAlive.startWatchdog(DATA); });
    if (app.isPackaged) safe('keepalive-os', () => KeepAlive.installOsJob(DATA));
  } else {
    try { fs.unlinkSync(KA.guard); } catch (e) {}
    if (kaChild) { try { process.kill(kaChild.pid); } catch (e) {} kaChild = null; }
    if (app.isPackaged) safe('keepalive-os', () => KeepAlive.removeOsJob());
  }
}
// Reminders for the web version (an iPhone with Scaffold on its Home Screen…) while its page is closed: sent as Web Push.
// Computers that are on take turns: the first one sends at once and marks it in the shared acks; the next waits 15 s per place
// and only sends if nobody marked it (so there is one buzz, and still one if the first computer is off).
function pushWeb(title, body, tag) {
  const t = WebPush.targets(state);
  if (!t) return;
  const now = Date.now(), seen = {}, plat = {};
  Object.keys(state.devs || {}).forEach((k) => { const r = state.devs[k]; if (!r || r.del) return; const b = k.split('#')[0]; seen[b] = Math.max(seen[b] || 0, r.ts || 0); if (r.platform) plat[b] = r.platform; });
  const live = Object.keys(seen).filter((id) => now - seen[id] < 3 * 864e5 && (plat[id] === 'mac' || plat[id] === 'win')).sort();
  const rank = Math.max(0, live.indexOf(local.deviceId));
  const go = () => {
    if ((state.acks || {})['wp:' + tag]) return;
    applyPatch(Engine.opAck('wp:' + tag, local.deviceId, Date.now()), true);
    t.subs.forEach((s) => WebPush.send(s.sub, t.vapid, { title, body, tag }).then((r) => {
      if (r.gone) applyPatch(Engine.opDel('cfg', s, local.deviceId, Date.now()), true);   // the browser dropped it: forget the address
      else if (r.status >= 300) console.error('web push', r.status, r.text);
    }).catch((e) => console.error('web push', e.message)));
  };
  if (rank === 0) go(); else setTimeout(go, rank * 15000);
}
function hm(t) { const d = new Date(t); return Engine.pad(d.getHours()) + ':' + Engine.pad(d.getMinutes()); }

// For Quick Access (ui/app.js, AWAY): when Scaffold started, when the screen went off and came back, and a click on a notification.
const bootAt = Date.now(); let offAt = 0, onAt = 0, notifAt = 0;
function notify(title, body) {
  if (process.platform === 'darwin') { Toast.toast(title, body); return; }   // macOS shows the system's only for signed apps
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, silent: false });
  n.on('click', () => { notifAt = Date.now(); showMain(); });
  n.show();
}

// ---------- windows ----------
// Windows: every window carries the Scaffold logo itself (taskbar, title bar), whatever icon Windows has cached for Scaffold.exe.
let winIcon = null;
app.on('browser-window-created', (e, w) => {
  if (process.platform !== 'win32') return;
  try { winIcon = winIcon || nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png')).resize({ width: 256, height: 256, quality: 'best' }); w.setIcon(winIcon); } catch (x) {}
});
function webPrefs() { return { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }; }
function loadUI(win, mode, task) { win.loadFile(UI, { query: { mode: mode || 'main', task: task || '' } }); }

// Mac: Scaffold is an app like any other (user, 2026-12-23): in the Dock whenever it runs, with its own menu at the top.
// While a reminder, note or lock shows, macOS takes the icon away (that is what lets them appear over full-screen apps),
// so it is put back when they close. Showing the icon never opens a window or takes the focus.
let dockT = null;
const aliveWin = (w) => !!w && !w.isDestroyed();
function overWins() { return [popupWin, noteWin, lockWin, closeWin].filter(aliveWin); }
function syncDock() {
  if (process.platform !== 'darwin' || !app.dock || quitting) return;
  const over = overWins();
  if (over.length) { if (app.isHidden()) app.show(); }   // Hide must not put a reminder or a lock away
  else if (!app.dock.isVisible()) app.dock.show();
}
function dockSoon() { clearTimeout(dockT); dockT = setTimeout(syncDock, 300); }   // after the windows settled
app.on('browser-window-created', (e, w) => { dockSoon(); w.on('closed', dockSoon); });

Toast.onOpen(() => { notifAt = Date.now(); showMain(); });
function showMain() {
  if (mainWin && !mainWin.isDestroyed()) { if (mainWin.isMinimized()) mainWin.restore(); mainWin.show(); mainWin.focus(); return; }
  mainWin = new BrowserWindow({ width: 980, height: 760, minWidth: 380, minHeight: 520, backgroundColor: '#0f1117', title: 'Scaffold', autoHideMenuBar: true, webPreferences: webPrefs() });
  loadUI(mainWin, 'main');
  mainWin.once('ready-to-show', () => { mainWin.maximize(); mainWin.show(); mainWin.focus(); try { app.focus({ steal: true }); } catch (e) {} });
  mainWin.on('closed', () => { mainWin = null; });
  mainWin.on('focus', () => { if (Date.now() - lastRound > 10000) { lastPull = 0; runCal(); } });
  watchLoad(mainWin, 'main');
}
// A window that stays blank (user, 2026-12-02: reopened after quitting, the window opened and never loaded) fixes itself:
// it reloads when its page fails to load, doesn't finish loading within 10 s, finishes without drawing anything, or hangs.
function watchLoad(win, mode) {
  let tries = 0, done = false;
  const alive = () => win && !win.isDestroyed();
  const again = (why) => {
    if (!alive() || tries >= 3) return;
    tries++; done = false; console.error('window ' + mode + ': ' + why + ', reloading (' + tries + ')');
    loadUI(win, mode); arm();
  };
  let t = null;
  const arm = () => { clearTimeout(t); t = setTimeout(() => { if (!done) again('not loaded after 10 s'); }, 10000); };
  win.webContents.on('did-finish-load', () => {
    done = true; clearTimeout(t);
    setTimeout(() => {   // loaded but empty: the page's script stopped before drawing
      if (!alive()) return;
      win.webContents.executeJavaScript("!!document.querySelector('#app *')").then((ok) => { if (!ok) again('page drew nothing'); else tries = 0; }, () => {});
    }, 4000);
  });
  win.webContents.on('did-fail-load', (e, code, desc, url, isMain) => { if (isMain && code !== -3) setTimeout(() => again('load failed: ' + desc), 1000); });   // -3 = replaced by another load
  let hung = false;
  win.on('unresponsive', () => { hung = true; setTimeout(() => { if (hung) { hung = false; again('page not responding'); } }, 5000); });
  win.on('responsive', () => { hung = false; });
  arm();
}

let popNow = null, popWait = [];
function showPopup(taskId, mode) {
  mode = mode || 'remind';
  // One window: a new pop-up covers the one on screen, which comes back when the new one closes (two events can start together).
  popWait = popWait.filter((p) => p.id !== taskId || p.mode !== mode);
  if (popupWin && !popupWin.isDestroyed() && popNow && (popNow.id !== taskId || popNow.mode !== mode)) popWait.push(popNow);
  popNow = { id: taskId, mode, at: Date.now() };
  if (popupWin && !popupWin.isDestroyed()) { loadUI(popupWin, mode, taskId); popupWin.show(); popupWin.focus(); return; }
  const d = screen.getPrimaryDisplay().workArea;
  popupWin = new BrowserWindow({ width: 440, height: 460, x: Math.round(d.x + (d.width - 440) / 2), y: Math.round(d.y + (d.height - 460) / 2), frame: false, resizable: false, alwaysOnTop: true, skipTaskbar: true, backgroundColor: '#0f1117', show: false, webPreferences: webPrefs() });
  popupWin.setAlwaysOnTop(true, 'floating');
  popupWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  loadUI(popupWin, mode, taskId);
  popupWin.once('ready-to-show', () => { popupWin.show(); popupWin.focus(); });
  popupWin.on('closed', () => { popupWin = null; popNow = null; if (!quitting) setTimeout(nextPopup, 150); });
}
// The one that was covered, unless it was answered meanwhile (here or on another device).
function nextPopup() {
  if (popupWin || !popWait.length) return;
  const p = popWait.pop(), full = Object.assign({}, state, { gev }), r = Engine.compute(full, Date.now());
  if (r.paused || r.lock) { popWait = []; return; }
  const ack = (state.acks || {})[(p.mode === 'evremind' ? 'evpop:' : 'pop:') + p.id], it = p.mode === 'remind' && r.items.find((i) => i.id === p.id);
  if ((ack && ack.at >= p.at - 60000) || (p.mode === 'remind' && (!it || it.done)) || (p.mode === 'evremind' && Engine.startPopOver(full, p.id, Date.now()))) return nextPopup();
  showPopup(p.id, p.mode);
}

function showNoteWin(notes) {
  const key = notes.map((n) => n.id + n.since).join();
  if (noteWin && !noteWin.isDestroyed()) {
    noteWin.moveTop();
    if (noteWin.noteKey !== key) { noteWin.noteKey = key; noteWin.webContents.send('native'); }
    return;
  }
  notify('📌 ' + Engine.noteTitle(notes[0].note).slice(0, 60), 'Note · tap “Got it” when you have read it');
  const d = screen.getPrimaryDisplay().workArea;
  const W = Math.min(600, d.width), H = Math.min(640, d.height);
  noteWin = new BrowserWindow({ width: W, height: H, x: Math.round(d.x + (d.width - W) / 2), y: Math.round(d.y + (d.height - H) / 2), frame: false, resizable: false, minimizable: false, alwaysOnTop: true, skipTaskbar: false, backgroundColor: '#0f1117', show: false, webPreferences: webPrefs() });
  noteWin.noteKey = key;
  noteWin.setAlwaysOnTop(true, 'screen-saver');
  noteWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  noteWin.on('close', (e) => { if (!noteWin.allowClose && !quitting && !app.allowQuit && Engine.pendingNotes(state, Date.now()).length) e.preventDefault(); });
  loadUI(noteWin, 'note');
  noteWin.once('ready-to-show', () => { noteWin.show(); noteWin.focus(); });
  noteWin.on('closed', () => { noteWin = null; });
}
function closeNoteWin() { if (noteWin && !noteWin.isDestroyed()) { noteWin.allowClose = true; noteWin.destroy(); } noteWin = null; }

// ---------- Obsidian vault ----------
let vaultFiles = null, vaultWalking = false, vaultReading = false;
async function scanVault() {
  if (!Engine.devMode(state)) return;   // Obsidian is a dev-only feature (0.7)
  const vp = Vault.findVault(local.vaultPath || '');
  local.vault = { path: vp };
  if (!vp) { local.vault.status = local.vaultPath ? 'not an Obsidian vault (no .obsidian folder)' : 'vault not found: set the folder below'; notifyUI(); return; }
  try {
    const now = Date.now();
    if (!vaultFiles || vaultFiles.root !== vp || now - vaultFiles.at > 30 * 60000) {
      if (vaultWalking) return;
      vaultWalking = true;
      if (!vaultFiles) { local.vault.status = 'looking for projects… (about a minute on Google Drive)'; notifyUI(); }
      try { vaultFiles = { root: vp, at: now, list: await Vault.listProjectFilesAsync(vp) }; } finally { vaultWalking = false; }
    }
    if (vaultReading) return;
    vaultReading = true;
    let res;
    try { res = await Vault.scan(vp, local.deviceId, now, vaultFiles.list); } finally { vaultReading = false; }
    const { records, sig } = res;
    const projects = Object.keys(records).filter((k) => records[k].name).length;
    local.vault.status = `${projects} active project${projects === 1 ? '' : 's'} · checked ${new Date().toTimeString().slice(0, 5)}`;
    if (sig !== local.vaultSig) {
      const patch = { vault: Object.assign({}, records, Vault.removed(state.vault, records, local.deviceId, now)) };
      local.vaultSig = sig; saveLocal();
      applyPatch(patch, true);
    }
  } catch (e) { local.vault.status = 'error: ' + e.message; }
  notifyUI();
}
// A finished task that came from the vault ticks its Development item there.
function tickVault(patch) {
  const vp = Vault.findVault(local.vaultPath || '');
  if (!vp || !patch.comps) return;
  Object.keys(patch.comps).forEach((k) => {
    const c = state.comps[k], id = k.split('@')[0], t = (state.todos || {})[id];
    if (!c || c.undone || !t || !t.vault || !t.vault.path || local.ticked[k]) return;
    local.ticked[k] = 1; saveLocal();
    try { if (Vault.tick(vp, t.vault.path, t.vault.item)) { notify('🗂️ Ticked in Obsidian', t.vault.item); setTimeout(scanVault, 3000); } } catch (e) { console.error('tick', e); }
  });
}

// ---------- Google Calendar ----------
let calBusy = false, calT = null, calAgain = false;
// An edit goes to Google ~3 s later (quick edits in a row go together); if a round is running, another follows it.
function calSoon() { if (!relayCfg()) return; clearTimeout(calT); calT = setTimeout(runCal, 3000); }
let lastPull = 0, lastRound = 0;
// Scaffold's window is in front: Google is read every 30 s (and right away when it comes to the front), so a change made
// on Google shows soon. In the background, every 3 minutes.
const watching = () => !!(mainWin && !mainWin.isDestroyed() && mainWin.isFocused());
async function runCal() {
  if (calBusy) { calAgain = true; return; }
  const cfg = relayCfg(), g = Engine.google(state);
  if (!cfg) { if (gev && gev._meta) { gev = {}; writeJSON(GEV_F, gev); notifyUI(); } return; }   // disconnected: Google's events go too
  // One device sends Scaffold's edits to Google: with the sign-in, the one Engine.gPusher picks; with the script, its computer.
  const pusher = g ? Engine.gPusher(state, Date.now()) === local.deviceId : !!local.calUrl;
  calBusy = true; lastRound = Date.now();
  try {
    if (pusher) {
      const r = await Calendar.syncOnce({ url: g ? 'google' : local.calUrl, secret: local.calSecret, state, gev, local, Engine, by: local.deviceId, apply: (p) => applyPatch(p, true),
        onPull: (g) => { if (!(gev && gev._meta)) { gev = g; notifyUI(); } } });   // e.g. right after signing in: events show before edits go up
      gev = r.gev; local.cal = { status: r.status }; local.scriptV = r.v;
    } else if (Date.now() - lastPull > (watching() ? 20000 : 2.5 * 60000)) {   // others only read Google (a cheap "anything new?" check, every 3 minutes; every 30 s while Scaffold is in front)
      lastPull = Date.now();
      const res = await Calendar.pull(cfg.url, cfg.secret, gev);
      gev = Calendar.toGev(res, state.todos || {}, gev); local.cal = { status: 'read ' + new Date().toTimeString().slice(0, 5) + ' · ' + Calendar.evCount(gev) + ' Google events' };
    }
    writeJSON(GEV_F, gev);
    if (g) fillGoogleEmail();
  } catch (e) {
    local.cal = { status: 'error: ' + (e.message || e.code || 'unknown') };
    lastPull = 0; clearTimeout(calT); calT = setTimeout(runCal, 30000 + Math.random() * 30000);   // e.g. no connection or the script was busy: try again soon
  }
  calBusy = false; saveLocal(); notifyUI();
  if (calAgain) { calAgain = false; calSoon(); }
}

// ---------- deadline lock and restriction modes ----------
function centerBox(w, h, top) { const d = screen.getPrimaryDisplay().workArea; return { width: w, height: h, x: Math.round(d.x + (d.width - w) / 2), y: Math.round(d.y + (top != null ? top : (d.height - h) / 2)) }; }
function showLockWin() {
  if (lockWin && !lockWin.isDestroyed()) { if (!lockWin.isVisible()) lockWin.show(); lockWin.moveTop(); return; }
  if (popupWin && !popupWin.isDestroyed()) popupWin.close();
  lockWin = new BrowserWindow(Object.assign(centerBox(520, 600), { frame: false, resizable: false, minimizable: false, closable: false, alwaysOnTop: true, skipTaskbar: false, backgroundColor: '#0f1117', show: false, webPreferences: webPrefs() }));
  lockWin.setAlwaysOnTop(true, 'floating');
  lockWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  lockWin.on('close', (e) => { if (!lockWin.allowClose) e.preventDefault(); });
  loadUI(lockWin, 'block');
  lockWin.once('ready-to-show', () => { lockWin.show(); lockWin.focus(); });
  lockWin.on('closed', () => { lockWin = null; });
}
function hideLockWin() { if (lockWin && !lockWin.isDestroyed()) { lockWin.allowClose = true; lockWin.destroy(); } lockWin = null; }
function hideOverlay() { hideLockWin(); }
const guardUI = {
  // "X is blocked": a small pop-up at the top for a few seconds. What triggers the mode is the big line (user, 2026-12-24).
  blocked(name, mode, forced, why) {
    if (blockedWin && !blockedWin.isDestroyed()) blockedWin.destroy();
    const w0 = why && why[0], c = w0 && /^#[0-9a-f]{6}$/i.test(w0.color) ? w0.color : '#ff7a90', cut = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
    const html = '<body style="margin:0;background:#1c2030;color:#eef0f7;font:14px -apple-system,Segoe UI,sans-serif;display:flex;align-items:center;gap:14px;padding:0 18px;height:100vh;box-sizing:border-box;border-left:5px solid ' + c + '">' +
      '<span style="font-size:32px">' + esc(w0 ? w0.emoji : '🛡️') + '</span><div style="min-width:0;flex:1">' +
      '<div style="color:#ffb3c0;' + cut + '"><b>' + esc(name) + '</b> ' + (forced ? 'was closed: time is up' : 'is blocked') + ' · ' + esc(mode) + ' Mode</div>' +
      (w0 ? '<div style="font-size:18px;font-weight:700;margin:3px 0;line-height:1.25;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere">' + esc(w0.src === 'manual' ? w0.title : w0.what + ': ' + w0.title) + '</div>' +
        '<div style="color:#b9c0d6;' + cut + '">' + esc((w0.src === 'lock' ? 'Passed its deadline. ' : '') + w0.ends + (w0.dev ? ' · from ' + w0.dev : '') + (why.length > 1 ? ' · ' + (why.length - 1) + ' more after it' : '')) + '</div>' : '') + '</div></body>';
    blockedWin = new BrowserWindow(Object.assign(centerBox(480, w0 ? 116 : 70, 24), { frame: false, resizable: false, focusable: false, alwaysOnTop: true, skipTaskbar: true, backgroundColor: '#1c2030', show: false }));
    blockedWin.setAlwaysOnTop(true, 'screen-saver');
    blockedWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    blockedWin.once('ready-to-show', () => blockedWin && !blockedWin.isDestroyed() && blockedWin.showInactive());
    const w = blockedWin; setTimeout(() => { if (!w.isDestroyed()) w.destroy(); }, 6000);
  },
  // The "Close this Program" pop-up: one row per program.
  ask(list, mode, why) {
    const h = Math.min(700, 150 + (why ? 128 + (why.length > 1 ? 34 + (why.length - 1) * 46 : 0) : 0) + list.length * 96 + (list.length > 1 ? 64 : 0));
    if (closeWin && !closeWin.isDestroyed()) { closeWin.setSize(460, h); closeWin.webContents.send('native'); if (!closeWin.isVisible()) closeWin.show(); return; }
    closeWin = new BrowserWindow(Object.assign(centerBox(460, h), { frame: false, resizable: false, minimizable: false, closable: false, alwaysOnTop: true, skipTaskbar: false, backgroundColor: '#0f1117', show: false, webPreferences: webPrefs() }));
    closeWin.setAlwaysOnTop(true, 'floating');
    closeWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    closeWin.on('close', (e) => { if (!closeWin.allowClose) e.preventDefault(); });
    loadUI(closeWin, 'closeprog');
    closeWin.once('ready-to-show', () => { closeWin.show(); closeWin.focus(); });
    closeWin.on('closed', () => { closeWin = null; });
  },
  hideAsk() { if (closeWin && !closeWin.isDestroyed()) { closeWin.allowClose = true; closeWin.destroy(); } closeWin = null; },
  // A blocked website: a cover over the page (the tabs and the address bar stay free, so other tabs and search still work).
  cover(rect, mode, host, why) {
    if (!rect) { if (coverWin && !coverWin.isDestroyed()) coverWin.destroy(); coverWin = null; return; }
    const TOP = 86, b = { x: Math.round(rect.x), y: Math.round(rect.y + TOP), width: Math.max(200, Math.round(rect.width)), height: Math.max(120, Math.round(rect.height - TOP)) };
    const key = mode + '|' + host + '|' + (why || []).map((x) => x.short).join('|');
    if (coverWin && !coverWin.isDestroyed()) { coverWin.setBounds(b); if (coverWin.key !== key) { coverWin.key = key; coverWin.loadURL(coverHtml(mode, host, why)); } coverWin.moveTop(); return; }
    coverWin = new BrowserWindow(Object.assign(b, { frame: false, resizable: false, movable: false, focusable: false, alwaysOnTop: true, skipTaskbar: true, hasShadow: false, transparent: true, show: false }));
    coverWin.key = key;
    coverWin.setAlwaysOnTop(true, 'floating');
    coverWin.loadURL(coverHtml(mode, host, why));
    coverWin.once('ready-to-show', () => coverWin && !coverWin.isDestroyed() && coverWin.showInactive());
  }
};
function esc(t) { return String(t || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function coverWhy(why) {
  if (!why || !why[0]) return '';
  const x = why[0], c = /^#[0-9a-f]{6}$/i.test(x.color) ? x.color : '#7c9cff', more = why.slice(1).map((y) => '<div style="font-size:14px;color:#b9c0d6;overflow-wrap:anywhere">' + esc(y.emoji + ' ' + y.short) + '</div>').join('');
  return '<div style="margin:12px auto;padding:14px 18px;border-radius:14px;background:#1c2030;border-left:5px solid ' + c + ';text-align:left"><div style="font-size:20px;font-weight:700;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden">' + esc(x.emoji + ' ' + (x.src === 'manual' ? x.title : x.what + ': ' + x.title)) + '</div>' +
    '<div style="margin-top:4px">' + esc(x.say) + '.</div><div style="color:#b9c0d6">' + esc(x.ends) + '.</div>' + (more ? '<div style="margin-top:10px;font-size:13px;color:#9aa1b8">Also on, after this one:</div>' + more : '') + '</div>';
}
function coverHtml(mode, host, why) {
  return 'data:text/html;charset=utf-8,' + encodeURIComponent('<body style="margin:0;height:100vh;background:rgba(15,17,23,.94);color:#eef0f7;font:16px -apple-system,Segoe UI,sans-serif;display:grid;place-items:center;text-align:center">' +
    '<div style="max-width:min(560px,92vw)"><div style="font-size:44px">🧊</div><h2 style="margin:8px 0;overflow-wrap:anywhere">' + esc(host) + ' is frozen</h2>' + coverWhy(why) + '<div style="color:#9aa1b8">' + esc(mode) + ' Mode is on. The page stays here for later.<br>Switch tab, open a new one or search.</div></div></body>');
}
// This computer's installed programs, so any device can edit its lists (split in parts small enough for sync).
async function publishCatalog() {
  try {
    const apps = await Modes.catalog(), now = Date.now(), patch = { devs: {} }, base = local.deviceId, per = 40;
    const sig = JSON.stringify(apps) + local.deviceName + app.getVersion();   // a new version publishes again, so other devices can see which version this one runs
    if (sig === local.catSig && now - (local.catAt || 0) < 7 * 86400e3) return;
    const parts = Math.max(1, Math.ceil(apps.length / per));
    for (let i = 0; i < parts; i++) {
      const r = { id: i ? base + '#' + i : base, part: i, apps: apps.slice(i * per, (i + 1) * per), ts: now, by: local.deviceId };
      if (!i) Object.assign(r, { name: local.deviceName, platform: process.platform === 'darwin' ? 'mac' : 'win', ver: app.getVersion(), parts, hw: local.hw || undefined });
      patch.devs[r.id] = r;
    }
    Object.keys(state.devs || {}).forEach((k) => { const n = +(k.split('#')[1] || 0); if (k.split('#')[0] === base && n >= parts && !state.devs[k].del) patch.devs[k] = { id: k, del: true, ts: now, by: local.deviceId }; });
    local.catSig = sig; local.catAt = now; saveLocal();
    applyPatch(patch, true);
  } catch (e) { console.error('catalog', e); }
}

// "Still here": every 6 h, so other devices can show this one as inactive once it's gone (uninstalled, or off for days).
function heartbeat() {
  if (!local.syncCode || !local.deviceId) return;
  const id = local.deviceId + '#seen', r = { id, ts: Date.now(), by: local.deviceId };
  if (local.hw) r.hw = local.hw;
  applyPatch({ devs: { [id]: r } }, true);
}

function openWhatsApp() {
  if (waWin && !waWin.isDestroyed()) { waWin.show(); waWin.focus(); waWin.moveTop(); return; }
  waWin = new BrowserWindow({ width: 900, height: 720, title: 'WhatsApp', backgroundColor: '#111b21', webPreferences: { partition: 'persist:whatsapp', contextIsolation: true } });
  if (lockWin) waWin.setAlwaysOnTop(true, 'screen-saver');
  waWin.webContents.setUserAgent(CHROME_UA);
  waWin.loadURL('https://web.whatsapp.com/');
  waWin.on('closed', () => { waWin = null; });
}

// ---------- tray ----------
function updateTray(r) {
  if (!tray) return;
  r = r || Engine.compute(state, Date.now());
  const next = r.items.filter((i) => !i.done)[0];
  const title = r.paused ? 'OFF' : r.lock ? '🔒' : `${r.done}/${r.total}`;
  if (process.platform === 'darwin') tray.setTitle(' ' + title);
  tray.setToolTip(`Scaffold · ${r.paused ? 'stopped' : r.done + '/' + r.total + ' done today'}${next ? ' · next: ' + next.task.title : ''}`);
  let why = null; try { why = r.paused ? null : Engine.whyMode(Object.assign({}, state, { gev }), Date.now(), null, local.deviceId); } catch (e) {}
  const menu = Menu.buildFromTemplate([
    ...(why ? [{ label: `${why[0].mode.emoji || '🛡️'} ${why[0].mode.name} Mode is on`, enabled: false }, ...why.slice(0, 4).map((x) => ({ label: `${x.emoji} ${x.short}`.slice(0, 90), enabled: false })), { type: 'separator' }] : []),
    { label: r.paused ? 'Scaffold is OFF on all devices' : `${r.done} of ${r.total} done today`, enabled: false },
    ...(r.notes.length ? [{ label: `📌 ${r.notes.length} note${r.notes.length > 1 ? 's' : ''} waiting`, click: () => showNoteWin(r.notes) }] : []),
    ...(next && !r.paused ? [{ label: `Next: ${next.task.emoji || ''} ${next.task.title} (${hm(next.due)})`, enabled: false }] : []),
    { type: 'separator' },
    { label: 'Open Scaffold', click: showMain },
    { label: 'Open WhatsApp', click: openWhatsApp },
    { type: 'separator' },
    r.paused
      ? { label: '▶ Resume on all devices', click: () => applyPatch(Engine.opPause(false, local.deviceId, Date.now()), true) }
      : { label: '⛔ Emergency stop (all devices)', click: emergencyStop },
    { type: 'separator' },
    { label: 'Quit Scaffold on this computer', click: quitApp }
  ]);
  tray.setContextMenu(menu);
}

function emergencyStop() { applyPatch(Engine.opPause(true, local.deviceId, Date.now()), true); notify('⛔ Scaffold stopped', 'Every device is back to normal until you resume.'); }

// Quitting must be instant (user, 2026-12-09: on the PC it asked, then lagged, and only Task Manager ended it). The old way
// (a blocking question + app.quit()) froze the whole app while the box was open, and app.quit() could be refused by a window
// that wouldn't close (a note still waiting) or undone by the crashed-window reload. Now: the question doesn't block anything,
// and after it everything is put back (frozen programs let go, windows and the website watcher closed) and the app exits.
let quitting = false;
function quitNow() {
  if (quitting) return; quitting = true; app.allowQuit = true;
  const frozen = Object.keys(local.frozen || {}).length;
  try { hideOverlay(); guardUI.hideAsk(); guardUI.cover(null); } catch (e) {}
  try { if (guard) guard.release(); } catch (e) {}   // programs frozen by a mode go free again
  try { Modes.stopWinWatch(); } catch (e) {}
  try { saveState(); saveLocal(); } catch (e) {}
  try { session.defaultSession.flushStorageData(); } catch (e) {}   // let Chromium write what it holds before the process ends
  setTimeout(() => app.exit(0), frozen ? 1500 : 0);   // freed programs need a moment to be told; otherwise leave at once
}
if (process.env.SCAFFOLD_DEV) global.__scaffoldDev = { quitNow: () => quitNow(), quitApp: () => quitApp() };   // for tests
function quitApp() {
  if (quitting) return;   // no question: Quit closes Scaffold right away
  try { fs.writeFileSync(KA.quit, new Date().toISOString()); } catch (e) {}   // stays off until opened by hand
  if (!process.env.SCAFFOLD_DEV) try { app.setLoginItemSettings({ openAtLogin: false }); } catch (e) {}
  quitNow();
}

function trayIcon() {
  const f = process.platform === 'darwin' ? 'trayTemplate.png' : 'tray.png';
  const img = nativeImage.createFromPath(path.join(__dirname, 'assets', f));
  if (process.platform === 'darwin') img.setTemplateImage(true);
  return img;
}

// ---------- IPC for the UI ----------
ipcMain.on('get-state', (e) => { e.returnValue = JSON.stringify(Object.assign({}, state, { gev })); });
ipcMain.on('get-local', (e) => { e.returnValue = JSON.stringify(Object.assign({}, local, { platform: 'desktop', version: app.getVersion(), update: Object.assign({}, local.update, { running: !!updating && Date.now() - updating < UPD_LIMIT }) })); });
ipcMain.on('get-launch', (e) => {
  const u = new URL(e.sender.getURL()); e.returnValue = JSON.stringify({ mode: u.searchParams.get('mode') || 'main', task: u.searchParams.get('task') || '', boot: bootAt, off: offAt, on: onAt, idle: powerMonitor.getSystemIdleTime(), notif: Date.now() - notifAt < 10000 });
});
ipcMain.on('apply', (e, p) => { try { applyPatch(JSON.parse(p), true); } catch (err) { console.error(err); } });
ipcMain.on('set-local', (e, k, v) => {
  if (!['syncCode', 'deviceName', 'blocklist', 'autostart', 'vaultPath', 'calUrl', 'deviceId'].includes(k)) return;
  local[k] = JSON.parse(v); saveLocal();
  if (k === 'vaultPath') { local.vaultSig = ''; vaultFiles = null; scanVault(); }
  if (k === 'calUrl') { local.cal = { status: local.calUrl ? 'connecting…' : '' }; local.calMap = {}; runCal(); shareRelay(); }
  if (k === 'syncCode') { local.since = ''; local.fbSince = 0; local.syncOff = !local.syncCode; saveLocal(); startSync(); }   // syncOff: disconnected on purpose
  if (k === 'deviceId') { local.catSig = ''; startSync(); setTimeout(publishCatalog, 5000); setTimeout(heartbeat, 6000); }
  if (k === 'autostart') setAutostart(local.autostart);
  notifyUI();
});
// "Sign in with Google": signin / cancel / signout. The result is shared with every device (cfg.google).
Calendar.setGoogle(GBridge.create({
  http: Gauth.http,
  token: async () => {
    const g = Engine.google(state); if (!g) throw new Error('not signed in to Google');
    try { const t = await Gauth.accessToken(g.rt); if (local.gsign && local.gsign.dead) { local.gsign = {}; notifyUI(); } return t; }
    catch (e) { if (e.dead) { local.gsign = { dead: true }; notifyUI(); throw new Error('Google sign-in expired: sign in again in Settings'); } throw e; }
  },
  expire: () => { const g = Engine.google(state); if (g) Gauth.expire(g.rt); }
}));
let googleH = null, emailTry = 0;
// The signed-in address, shown in Settings. Filled in by the device that signed in (again later if Google was slow).
async function fillGoogleEmail() {
  const g = Engine.google(state);
  if (!g || g.email || g.by !== local.deviceId || Date.now() - emailTry < 60000) return;
  emailTry = Date.now();
  try { const email = await googleEmail(); const cur = Engine.google(state); if (email && cur && cur.rt === g.rt) applyPatch(Engine.opPut('cfg', Object.assign({}, cur, { email }), local.deviceId, Date.now()), true); }
  catch (err) { console.error('google email', err.message); }
}
function googleEmail() { if (!googleH) googleH = GBridge.create({ http: Gauth.http, token: () => Gauth.accessToken(Engine.google(state).rt) }); return googleH.email(); }
ipcMain.on('google', async (e, what) => {
  if (what === 'cancel') return Gauth.cancel();
  if (what === 'signout') {
    const g = Engine.google(state);
    if (g) { applyPatch(Engine.opDel('cfg', g, local.deviceId, Date.now()), true); Gauth.revoke(g.rt); }
    local.gsign = {}; local.cal = { status: '' }; runCal(); notifyUI(); return;
  }
  if (what !== 'signin' || (local.gsign && local.gsign.busy)) return;
  local.gsign = { busy: true }; notifyUI();
  try {
    const r = await Gauth.signIn((u) => shell.openExternal(u));
    Gauth.seed(r.rt, r.at, r.exp);
    const rec = { id: 'google', rt: r.rt, email: '', at: Date.now() };
    applyPatch(Engine.opPut('cfg', rec, local.deviceId, Date.now()), true);
    fillGoogleEmail();
    local.gsign = {}; local.cal = { status: 'connecting…' }; lastPull = 0;
    if (mainWin && !mainWin.isDestroyed()) { mainWin.show(); mainWin.focus(); }
    runCal();
  } catch (err) { local.gsign = { err: err.message === 'cancelled' ? '' : err.message }; }
  notifyUI();
});
ipcMain.on('open-whatsapp', openWhatsApp);
ipcMain.on('close-window', (e) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w || w === lockWin || w === closeWin) return;
  if (w === noteWin) { if (!Engine.pendingNotes(state, Date.now()).length) closeNoteWin(); return; }
  w.close();
});
function testRemind() {
  notify('🧪 Test reminder', 'Notifications work on this computer.');
  const r = Engine.compute(state, Date.now()), it = r.items.filter((i) => !i.done)[0];
  if (it) showPopup(it.id);
}
ipcMain.on('guard', (e, what, id) => { if (guard) guard.action(what, id); });
ipcMain.on('test', (e, k) => { if (k === 'remind') testRemind(); if (k === 'update') runUpdate(); });


// ---------- auto-update ----------
let pendingUpdate = null, updating = false;
function updateSafe() {
  const r = Engine.compute(state, Date.now());
  return !r.lock && !lockWin && !(closeWin && !closeWin.isDestroyed()) && !Object.keys(local.frozen || {}).length && !(noteWin && !noteWin.isDestroyed());
}
function applyPendingUpdate() {
  if (!pendingUpdate || !updateSafe()) return;
  const u = pendingUpdate; pendingUpdate = null;
  notify('⬆️ Updating Scaffold', 'Version ' + u.version + ' installs now. Back in a few seconds.');
  try { fs.writeFileSync(KA.updating, u.version); } catch (e) {}   // keep-alive: don't reopen while files are swapped
  Updater.install(u.file);
  setTimeout(quitNow, 1500);
}
let updRun = 0;
const UPD_LIMIT = 20 * 60000;   // hard cap on a whole check with download (stalls are already cut after 30 s)
async function runUpdate() {
  if (updating && Date.now() - updating < UPD_LIMIT) { notifyUI(); return; }   // already running: the button shows its progress
  if (!UPDATE_CFG.repo || (process.env.SCAFFOLD_DEV && !process.env.SCAFFOLD_UPDATE_TEST)) return;
  if (pendingUpdate) { local.update = { status: 'version ' + pendingUpdate.version + ' downloaded, installs when nothing is locked', checked: Date.now() }; notifyUI(); return applyPendingUpdate(); }
  const id = ++updRun; updating = Date.now();
  const set = (status) => { if (id === updRun) { local.update = { status, checked: Date.now() }; notifyUI(); } };
  set('checking…');
  let shown = -1;
  const timeout = new Promise((r) => setTimeout(() => r({ status: 'error: no answer from GitHub (network too slow or blocked)', timedOut: true }), UPD_LIMIT));
  const res = await Promise.race([timeout, Updater.check(UPDATE_CFG.repo, app.getVersion(), (v, f) => {
    const pct = Math.floor(f * 100);
    if (pct >= shown + 5 || pct === 100) { shown = pct; set('downloading version ' + v + ': ' + pct + '%'); }
  }, (v) => set('downloading version ' + v + ': 0%'), Engine.devMode(state))]);
  if (id !== updRun) return;
  updating = 0;
  set(res.status === 'ready' ? 'version ' + res.version + ' downloaded, installs when nothing is locked' : res.status);
  if (res.timedOut) updRun++;   // a late answer from the stuck check must not overwrite this
  saveLocal();
  if (res.status === 'ready') { pendingUpdate = res; applyPendingUpdate(); }
}
ipcMain.on('check-update', () => runUpdate());

function setAutostart(on) {
  if (process.env.SCAFFOLD_DEV) return;
  try { app.setLoginItemSettings({ openAtLogin: !!on, openAsHidden: true, args: ['--background'] }); } catch (e) {}
}

// ---------- app lifecycle ----------
app.on('second-instance', (e, argv) => { if (!(argv || []).includes('--background')) showMain(); });
app.on('render-process-gone', (e, wc) => { if (quitting) return; setTimeout(() => { try { if (!quitting && !wc.isDestroyed()) wc.reload(); } catch (x) {} }, 1000); });   // a crashed window reloads itself
process.on('uncaughtException', (e) => { console.error('uncaught', e); });   // never die on a stray error
app.on('window-all-closed', (e) => { /* stay in the tray */ });
// Mac: a click on the Dock icon (or opening Scaffold again) opens its window. Not while starting: that must stay quiet.
let dockReady = false, sysOff = false;
app.on('activate', () => { if (dockReady && !quitting && process.platform === 'darwin' && !(mainWin && !mainWin.isDestroyed() && mainWin.isVisible())) showMain(); });
// The usual ways to quit (Cmd+Q, the app's menu, the Dock's menu) do what "Quit Scaffold on this computer" does, except while a
// lock, a mode or a note is on: then they only close the window, so a quick Cmd+Q is no way around them.
// Logging out or shutting down is not a quit.
function holding() {
  const now = Date.now(), full = Object.assign({}, state, { gev }), r = Engine.compute(full, now);
  if (r.paused) return '';
  let y = ''; try { y = ' (' + Engine.whyMode(full, now, r)[0].short + ')'; } catch (e) {}
  return r.lock ? 'a lock is on' + y : Engine.activeMode(full, now) ? 'a mode is on' + y : r.notes.length ? 'a note is waiting' : overWins().length ? 'a reminder is open' : '';
}
function macQuit() {
  let why = ''; try { why = holding(); } catch (e) {}
  if (!why) { quitApp(); return; }
  [mainWin, waWin].filter(aliveWin).forEach((w) => w.close());
  notify('Scaffold is still running', 'It can\u2019t be quit this way while ' + why + '.');
}
const ownWin = () => { const w = BrowserWindow.getFocusedWindow(); return w && (w === mainWin || w === waWin) ? w : null; };   // reminders and locks have their own buttons
function openSettings() {
  const go = () => mainWin.webContents.executeJavaScript("(function(){var g=document.querySelector('.gear[data-id=settings]');if(!g)return;var r=g.getBoundingClientRect(),e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);if(e&&g.contains(e))g.click();})()").catch(() => {});   // not under an open pop-up
  const fresh = !aliveWin(mainWin); showMain();
  if (fresh) mainWin.webContents.once('did-finish-load', () => setTimeout(() => { if (aliveWin(mainWin)) go(); }, 300)); else go();
}
function macMenu() {
  return Menu.buildFromTemplate([
    { label: 'Scaffold', submenu: [
      { role: 'about', label: 'About Scaffold' }, { type: 'separator' },
      { label: 'Settings…', accelerator: 'Cmd+,', click: openSettings }, { type: 'separator' },
      { label: 'Open Scaffold', click: showMain }, { label: 'Emergency stop', click: emergencyStop }, { type: 'separator' },
      { label: 'Hide Scaffold', accelerator: 'Cmd+H', click: () => { if (!overWins().length) app.hide(); else if (aliveWin(mainWin)) mainWin.minimize(); } },
      { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' },
      { label: 'Quit Scaffold', accelerator: 'Cmd+Q', click: macQuit }] },
    { role: 'editMenu' },
    { label: 'Window', role: 'window', submenu: [
      { label: 'Minimize', accelerator: 'Cmd+M', click: () => { const w = ownWin(); if (w) w.minimize(); } },
      { label: 'Zoom', click: () => { const w = ownWin(); if (w) { if (w.isMaximized()) w.unmaximize(); else w.maximize(); } } },
      { label: 'Full Screen', accelerator: 'Ctrl+Cmd+F', click: () => { const w = ownWin(); if (w) w.setFullScreen(!w.isFullScreen()); } },
      { label: 'Close', accelerator: 'Cmd+W', click: () => { const w = ownWin(); if (w) w.close(); } }, { type: 'separator' },
      { role: 'front' }] }
  ]);
}
app.on('before-quit', (e) => { if (process.platform === 'darwin' && !quitting && !sysOff && GOT_LOCK) { e.preventDefault(); macQuit(); } });
app.on('before-quit', () => { app.allowQuit = true; hideLockWin(); guardUI.hideAsk(); if (guard) guard.release(); });

app.whenReady().then(() => {
  // Each part starts on its own: one that fails must never stop locks or updates (0.4.0 lost both that way).
  const safe = (name, fn) => { try { fn(); } catch (e) { console.error('startup: ' + name + ' failed', e); } };
  // Updates first, so even a broken version can always replace itself.
  setTimeout(runUpdate, 60000);
  setInterval(runUpdate, 15 * 60000);
  setInterval(applyPendingUpdate, 60000);
  safe('dock', () => { if (process.platform === 'darwin' && app.dock) { syncDock(); setInterval(syncDock, 2000); } });
  setTimeout(() => { dockReady = true; }, 2000);
  safe('menu', () => Menu.setApplicationMenu(process.platform === 'darwin' ? macMenu() : Menu.buildFromTemplate([
    { label: 'Scaffold', submenu: [{ label: 'Open Scaffold', click: showMain }, { label: 'Emergency stop', click: emergencyStop }] },
    { role: 'editMenu' }
  ])));
  loadAll();
  safe('tray', () => { tray = new Tray(trayIcon()); tray.on('click', () => { if (process.platform !== 'darwin') showMain(); }); });
  safe('shortcut', () => globalShortcut.register('CommandOrControl+Alt+Shift+K', emergencyStop));
  safe('autostart', () => setAutostart(local.autostart));
  powerMonitor.on('shutdown', () => { sysOff = true; setTimeout(() => { sysOff = false; }, 60000); });   // back to normal if the shutdown was cancelled
  if (KEEPALIVE_ON) {
    try { fs.unlinkSync(KA.guard); } catch (e) {}
    if (app.isPackaged) safe('keepalive-os', () => KeepAlive.removeOsJob());   // comes back only while a lock or mode runs (see keepAlive)
    powerMonitor.on('shutdown', () => { try { fs.writeFileSync(KA.updating, 'shutdown'); } catch (e) {} });   // logging out / shutting down: don't reopen
  }
  safe('window', () => { if (local.firstRun) { local.firstRun = false; saveLocal(); showMain(); } else if (process.argv.includes('--show') || (process.platform === 'darwin' && !QUIET)) showMain(); });
  safe('sync', startSync);
  safe('modes', () => {
    guard = Modes.Guard({ Engine, getState: () => Object.assign({}, state, { gev }), local, saveLocal, get deviceId() { return local.deviceId; }, ui: guardUI });
    const toDip = (r) => process.platform === 'win32' ? screen.screenToDipRect(null, r) : r;
    setInterval(() => safe('guard', () => guard.tick()), 2000);
    setInterval(() => safe('sites', () => guard.sites(toDip)), 1000);
    setTimeout(publishCatalog, 20000); setInterval(publishCatalog, 6 * 3600e3);
    setTimeout(heartbeat, 30000); setInterval(heartbeat, 6 * 3600e3);
  });
  setInterval(() => safe('evaluate', evaluate), 5000);
  setInterval(() => safe('net', netWatch), 5000);
  setTimeout(() => safe('link', linkWatch), 25000); setInterval(() => safe('link', linkWatch), 60000);
  safe('evaluate', () => { evaluate(); updateTray(); });
  setInterval(() => safe('snapshot', () => maybeSnapshot(false)), 15 * 60000);
  setTimeout(scanVault, 3000);
  setInterval(scanVault, 5 * 60000);
  setTimeout(runCal, 8000);
  setInterval(runCal, 3 * 60000);
  setInterval(() => { if (watching() && Date.now() - lastRound > 25000) runCal(); }, 30000);
  ['lock-screen', 'suspend'].forEach((n) => powerMonitor.on(n, () => { if (offAt <= onAt) offAt = Date.now(); Toast.hold(true); }));
  ['unlock-screen', 'resume'].forEach((n) => powerMonitor.on(n, () => { if (offAt > onAt) onAt = Date.now(); Toast.hold(false); if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('native'); }));
  powerMonitor.on('resume', () => { safe('evaluate', evaluate); if (sync) { sync.stop(); safe('sync', startSync); } });
});
