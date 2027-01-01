/* Scaffold web version: the part of Scaffold that, on computers, lives in the desktop app's main process (desktop/main.js)
   and, on the phone, in the Android app. It keeps this device's data, syncs it with the other devices (web/websync.js),
   reminds (in the page, and as notifications), shows Google Calendar (read-only, with a sign-in made on this device) and
   gives the page the same "bridge" the other apps give it. The page itself (app.js) is the same code everywhere.
   Locks and app / website blocking can't exist in a browser: they're simply not offered here. */
(function () {
  'use strict';
  var E = window.Engine, WS = window.WebSync;
  var VERSION = window.SCAFFOLD_WEB_VERSION || '0.0.0';
  var CLIENT_ID = window.SCAFFOLD_WEB_CLIENT_ID || '';   // Google sign-in for the web (a "Web application" client; the id is public)
  var SCOPE = 'https://www.googleapis.com/auth/calendar';
  var rev = 0, sjRev = -1, sjOut = '', state, local, gev = {}, db = null, ui = null, sync = null, reg = null;
  var launch = { mode: 'main', task: '' };
  function fromNotif() { launch.notif = true; setTimeout(function () { delete launch.notif; }, 10000); }   // Quick Access stays out of the way (ui/app.js, AWAY)

  // ---------- storage: IndexedDB (a lot of room), localStorage as a fallback ----------
  function openDb() {
    return new Promise(function (res) {
      try { var r = indexedDB.open('scaffold-web', 1); r.onupgradeneeded = function () { r.result.createObjectStore('kv'); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { res(null); }; } catch (e) { res(null); }
    });
  }
  function kvGet(k) {
    if (!db) return Promise.resolve(localStorage.getItem('scaffold-web-' + k));
    return new Promise(function (res) { try { var q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = function () { res(q.result == null ? null : q.result); }; q.onerror = function () { res(null); }; } catch (e) { res(null); } });
  }
  function kvSet(k, v) {
    if (!db) { try { localStorage.setItem('scaffold-web-' + k, v); } catch (e) {} return; }
    try { db.transaction('kv', 'readwrite').objectStore('kv').put(v, k); } catch (e) { console.error('save', e); }
  }
  var dirty = {}, saveT = null;
  function saveSoon(what) { if (what !== 'local') rev++; dirty[what] = 1; if (!saveT) saveT = setTimeout(flush, 800); }
  function flush() {
    saveT = null;
    if (dirty.state) kvSet('state', JSON.stringify(state));
    if (dirty.local) kvSet('local', JSON.stringify(local));
    if (dirty.gev) kvSet('gev', JSON.stringify(gev));
    dirty = {};
  }
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', function () { if (document.hidden) flush(); });

  function guessName() {
    var u = navigator.userAgent || '';
    return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Phone (web)' : /Mac/.test(u) ? 'Mac (web)' : /Windows/.test(u) ? 'PC (web)' : 'Web browser';
  }
  function rid(n) { var a = new Uint8Array(n), s = ''; crypto.getRandomValues(a); for (var i = 0; i < n; i++) s += ('0' + a[i].toString(16)).slice(-2); return s; }

  // ---------- the tell-the-page part ----------
  function notifyUI() { try { if (ui) ui(); else if (window.onNative) window.onNative(); } catch (e) { console.error(e); } }

  // ---------- state changes (desktop/main.js applyPatch, without the parts that don't exist in a browser) ----------
  function applyPatch(patch, publish) {
    var tests = Object.keys(patch.log || {}).filter(function (k) { return patch.log[k].type === 'test-remind' && !(state.log || {})[k] && patch.log[k].ts > Date.now() - 120000; });
    var changed = E.merge(state, patch);
    if (changed) E.dropPulledCopies(state, Date.now());
    if (tests.length) testRemind();
    if (changed) saveSoon('state');
    if (publish && sync) sync.publish(E.chunks(patch), false);
    if (changed || publish) { evaluate(); notifyUI(); }
  }

  // ---------- sync between devices ----------
  var Sync = function (o) { this.o = o; this.alive = true; this.q = Promise.resolve(); };
  Sync.prototype.start = function () {
    var me = this, code = this.o.code;
    WS.topicFor(code).then(function (topic) {
      if (!me.alive) return;
      me.ch = new WS.Channel({ base: E.fbUrl(state), topic: topic, since: local.fbSince || 0,
        onMessage: function (text) { me.q = me.q.then(function () { return me.msg(text); }).catch(function () {}); },
        onStatus: function (s) { local.sync = { status: s === 'connected' ? 'connected (Firebase)' : s }; notifyUI(); },
        onSince: function (t) { local.fbSince = t; saveSoon('local'); } });
      me.ch.start();
    });
  };
  Sync.prototype.stop = function () { this.alive = false; if (this.ch) this.ch.stop(); };
  Sync.prototype.msg = function (text) {
    var me = this;
    return WS.decrypt(this.o.code, text).then(function (env) {
      if (!me.alive || !env || env.d === local.deviceId) return;
      if (env.s) local.lastSnapSeen = Date.now();
      applyPatch(env.p || {}, false);
    }, function () {});
  };
  Sync.prototype.publish = function (patches, isSnap) {
    var me = this;
    Promise.all(patches.map(function (p) { return WS.encrypt(me.o.code, { d: local.deviceId, p: p, s: isSnap ? 1 : 0 }); })).then(function (msgs) { if (me.alive && me.ch) me.ch.publish(msgs); });
  };
  function startSync() {
    if (sync) { sync.stop(); sync = null; }
    local.sync = { status: local.syncCode ? 'connecting…' : 'off' };
    if (!local.syncCode) return;
    if (!WS.supported()) { local.sync = { status: 'this browser is too old to sync: update it (iPhone: iOS 16.4 or newer)' }; return; }
    sync = new Sync({ code: local.syncCode }); sync.start();
    setTimeout(function () { maybeSnapshot(true); }, 4000);
  }
  function maybeSnapshot(force) {
    if (!sync) return;
    var quiet = Date.now() - (local.lastSnapSeen || 0) > (5 * 3600e3 + Math.random() * 3600e3);
    if (force || quiet) { sync.publish(E.chunks(E.snapshot(state, Date.now())), true); local.lastSnapSeen = Date.now(); saveSoon('local'); }
  }

  // ---------- reminders: notifications, and pop-ups inside the page while it is open ----------
  function hm(t) { var d = new Date(t); return E.pad(d.getHours()) + ':' + E.pad(d.getMinutes()); }
  function rec(id) { return (state.tasks || {})[id] || (state.todos || {})[id] || {}; }
  function notify(title, body, tag) {
    try {
      if (!window.Notification || Notification.permission !== 'granted') return;
      var o = { body: body, tag: tag || undefined, icon: 'icon-192.png' };
      if (reg) reg.showNotification(title, o); else new Notification(title, o);
    } catch (e) {}
  }
  var pops = [], cur = null, popT = null;
  function popup(task, mode) {
    var key = (mode || 'remind') + ':' + task;
    if (cur && cur.key === key) return;
    if (pops.some(function (p) { return p.key === key; })) return;
    pops.push({ key: key, mode: mode || 'remind', task: task });
    nextPopup();
  }
  function nextPopup() {
    clearTimeout(popT);
    if (cur && window.__webModeNow && window.__webModeNow() === 'main') cur = null;   // closed some other way
    var over = function (p) { return p.mode === 'evremind' && E.startPopOver(Object.assign({}, state, { gev: gev }), p.task, Date.now()); };
    pops = pops.filter(function (p) { return !over(p); });
    if (cur && over(cur)) cur = null;
    if (cur || !pops.length) return;
    // not while the page is hidden, or while the user is in the middle of editing something: try again soon
    var p = pops[0], ok = !document.hidden && window.__webMode && window.__webMode(p.mode, p.task);
    if (!ok) { popT = setTimeout(nextPopup, 2000); return; }
    cur = pops.shift();
  }
  function closePopup() { cur = null; if (window.__webMode) window.__webMode('main', ''); popT = setTimeout(nextPopup, 400); }
  function testRemind() {
    notify('🧪 Test reminder', 'Notifications work on this device.', 'test');
    var r = E.compute(state, Date.now()), it = r.items.filter(function (i) { return !i.done; })[0];
    if (it) popup(it.id);
  }

  function evaluate() {
    var now = Date.now();
    var full = Object.assign({}, state, { gev: gev });   // with Google's events: a deadline "at the end of the event" follows them
    var r = E.compute(full, now);
    // a page that slept for hours must not replay every reminder it missed: only the last 10 minutes
    var from = Math.max(local.lastCheck || now - 60000, now - 10 * 60000);
    E.dueReminders(full, from, now).forEach(function (x) {
      var it = x.item;
      var when = !it.hasDue ? 'no deadline' : it.status === 'late' ? (it.dueToday ? 'late since ' + hm(it.due) : 'overdue since ' + it.deadlineDay) : it.future ? 'due ' + it.deadlineDay + ' ' + hm(it.due) : 'due ' + hm(it.due);
      notify((it.task.emoji || '⏰') + ' ' + it.task.title, (E.taskText(state, it.id, now) + '\n').replace(/^\n/, '') + 'Time for this · ' + when, 'r:' + it.id + ':' + Math.floor(x.at / 60000));
      if (x.popup) popup(it.id);
    });
    local.lastCheck = now;
    var fromEv = Math.max(local.lastCheckEv || now - 60000, now - 10 * 60000);
    E.eventReminders(full, fromEv, now).forEach(function (h) {
      var e = h.kind ? rec(h.ref) || {} : (state.events || {})[h.id] || gev[h.id] || {};
      notify((h.icon || '📅') + ' ' + h.title, (h.kind && E.stepsOf(e) ? E.taskText(state, h.ref, h.start) + '\n' : !h.kind && E.groupText(full, e, h.start) != null ? (E.groupText(full, e, h.start).slice(0, 200) + '\n').replace(/^\n/, '') : e.desc ? E.plainNote(String(e.desc).replace(/<[^>]+>/g, ' ')).trim().slice(0, 200) + '\n' : '') + E.remWhen(h), 'e:' + h.key + ':' + h.m);
      if (h.popup) popup(h.key, 'evremind');
    });
    local.lastCheckEv = now;
    saveSoon('local');
    if (r.notes && r.notes.length && !document.hidden) { /* notes take over the page by themselves (app.js) */ }
  }

  // ---------- Google Calendar: this device signs in itself (Google's browser sign-in, access for one hour) and reads ----------
  var pushErr = '';
  var gsdk = null, gtc = null, calBusy = false, lastCal = 0;
  function loadGsi() {
    if (gsdk) return gsdk;
    gsdk = new Promise(function (res, rej) {
      if (window.google && window.google.accounts) return res();
      var s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = function () { res(); }; s.onerror = function () { gsdk = null; rej(new Error('Google’s sign-in script didn’t load (no connection?)')); };
      document.head.appendChild(s);
    });
    return gsdk;
  }
  function gtokOk() { return !!(local.gtok && local.gtok.at && local.gtok.exp > Date.now() + 30000); }
  function gHttp(method, url, headers, body) {
    return fetch(url, { method: method, headers: headers || {}, body: body == null ? undefined : body }).then(function (r) { return r.text().then(function (t) { return { status: r.status, text: t }; }); });
  }
  var gRun = null;
  function runCal() {
    if (!local.gtok) return Promise.resolve();
    if (!gtokOk()) { local.cal = { status: 'Google access ended (it lasts an hour): tap Reconnect in Settings → Setup' }; notifyUI(); return Promise.resolve(); }
    if (calBusy) return Promise.resolve();
    calBusy = true; lastCal = Date.now();
    if (!gRun) {
      var gb = window.GBridge.create({ http: gHttp, token: function () { if (!gtokOk()) throw new Error('Google access ended'); return Promise.resolve(local.gtok.at); }, expire: function () { local.gtok.exp = 0; } });
      gRun = window.CalSync.make(function (url, body) { return gb.handle(body); });
    }
    return gRun.pull('google', '', gev).then(function (res) {
      gev = gRun.toGev(res, state.todos || {}, gev);
      local.cal = { status: 'read ' + hm(Date.now()) + ' · ' + gRun.evCount(gev) + ' Google events' };
      saveSoon('gev');
    }).catch(function (e) {
      local.cal = { status: 'error: ' + (e && e.message || 'unknown') };
      if (e && /401|ended|expired/i.test(e.message || '')) local.gtok.exp = 0;
    }).then(function () { calBusy = false; saveSoon('local'); notifyUI(); });
  }
  function googleBridge(what) {
    if (what === 'cancel') { local.gsign = {}; return notifyUI(); }
    if (what === 'signout') {
      var t = local.gtok && local.gtok.at;
      try { if (t && window.google && google.accounts) google.accounts.oauth2.revoke(t); } catch (e) {}
      local.gtok = null; local.gsign = {}; local.cal = { status: '' }; gev = {}; saveSoon('gev'); saveSoon('local'); return notifyUI();
    }
    if (what !== 'signin') return;
    if (!CLIENT_ID) { local.gsign = { err: 'Google on the web isn’t set up in this version yet' }; return notifyUI(); }
    local.gsign = { busy: true }; notifyUI();
    var done = function (err) { local.gsign = err ? { err: err } : {}; notifyUI(); };
    // The token client must be asked inside the tap itself (browsers block pop-ups otherwise): the script is loaded ahead.
    if (!(window.google && google.accounts && google.accounts.oauth2)) { loadGsi().then(function () { done('Google’s sign-in is ready: tap again'); }, function (e) { done(e.message); }); return; }
    try {
      if (!gtc) gtc = google.accounts.oauth2.initTokenClient({ client_id: CLIENT_ID, scope: SCOPE,
        callback: function (r) {
          if (!r || r.error) return done(r && r.error === 'access_denied' ? '' : 'Google said: ' + ((r && (r.error_description || r.error)) || 'no answer'));
          if (!String(r.scope || '').split(' ').some(function (s) { return s === SCOPE; })) return done('calendar access wasn’t allowed (tick the calendar box on Google’s page)');
          local.gtok = { at: r.access_token, exp: Date.now() + (+r.expires_in || 3600) * 1000 }; local.cal = { status: 'connecting…' }; saveSoon('local');
          done(''); calBusy = false; runCal();
        },
        error_callback: function (e) { done(e && e.type === 'popup_closed' ? '' : 'Google sign-in didn’t open (' + ((e && e.type) || 'blocked') + ')'); } });
      gtc.requestAccessToken({ prompt: local.gtok ? '' : 'consent' });
    } catch (e) { done(e.message); }
  }

  // ---------- notifications and the service worker ----------
  function setupWorker() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('sw.js').then(function () { return navigator.serviceWorker.ready; }).then(function (r) { reg = r; notifyUI(); }).catch(function (e) { console.error('sw', e); });
    navigator.serviceWorker.addEventListener('message', function (e) { if (e.data && e.data.type === 'open') { fromNotif(); evaluate(); notifyUI(); } });
  }
  // ---------- push: reminders while the page is closed ----------
  // This device makes (once, for all web devices) a signing key pair, asks the browser for a push address made with the
  // public key, and shares the address through the sync. A computer that is on sends the reminders (desktop/webpush.js).
  function b64u(buf) { var u = new Uint8Array(buf), s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64u(t) { t = t.replace(/-/g, '+').replace(/_/g, '/'); while (t.length % 4) t += '='; var r = atob(t), u = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) u[i] = r.charCodeAt(i); return u; }
  function vapidRec() { var v = state.cfg && state.cfg.vapid; return v && !v.del && v.jwk && v.pub ? v : null; }
  function ensureVapid() {
    var v = vapidRec(); if (v) return Promise.resolve(v);
    return crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']).then(function (kp) {
      return Promise.all([crypto.subtle.exportKey('jwk', kp.privateKey), crypto.subtle.exportKey('raw', kp.publicKey)]);
    }).then(function (a) {
      var rec = { id: 'vapid', jwk: { kty: 'EC', crv: 'P-256', x: a[0].x, y: a[0].y, d: a[0].d }, pub: b64u(a[1]) };
      applyPatch(E.opPut('cfg', rec, local.deviceId, Date.now()), true);
      return vapidRec() || rec;
    });
  }
  function enablePush(quiet) {
    if (!reg || !reg.pushManager) return Promise.reject(new Error(permState().ios && !permState().standalone ? 'First add Scaffold to your Home Screen (Share → Add to Home Screen)' : 'This browser can’t do push'));
    var ask = quiet ? Promise.resolve(Notification.permission) : askNotifications();
    return ask.then(function (p) {
      if (p !== 'granted') throw new Error('Notifications are not allowed');
      return ensureVapid();
    }).then(function (v) {
      return reg.pushManager.getSubscription().then(function (sub) {
        var same = sub && sub.options && sub.options.applicationServerKey && b64u(sub.options.applicationServerKey) === v.pub;
        if (sub && !same) return sub.unsubscribe().then(function () { return null; });
        return sub;
      }).then(function (sub) { return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(v.pub) }); })
        .then(function (sub) {
          var rec = { id: 'wpush:' + local.deviceId, sub: sub.toJSON(), pub: v.pub, name: local.deviceName, at: Date.now() };
          var cur = state.cfg && state.cfg[rec.id];
          if (!cur || cur.del || cur.pub !== rec.pub || !cur.sub || cur.sub.endpoint !== rec.sub.endpoint) applyPatch(E.opPut('cfg', rec, local.deviceId, Date.now()), true);
          local.push = v.pub; saveSoon('local'); notifyUI();
        });
    });
  }
  function disablePush() {
    var cur = state.cfg && state.cfg['wpush:' + local.deviceId];
    if (cur && !cur.del) applyPatch(E.opDel('cfg', cur, local.deviceId, Date.now()), true);
    local.push = ''; saveSoon('local');
    return (reg && reg.pushManager ? reg.pushManager.getSubscription() : Promise.resolve(null)).then(function (s) { return s && s.unsubscribe(); }).then(notifyUI, notifyUI);
  }
  // another web device made a different key after this one did: take the address again with the winning key
  function checkPush() { var v = vapidRec(); if (local.push && v && local.push !== v.pub && reg) enablePush(true).catch(function () {}); }
  function permState() {
    var standalone = !!(window.navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches));
    var ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
    return { supported: !!window.Notification, permission: window.Notification ? Notification.permission : 'unsupported', standalone: standalone, ios: ios, push: !!(reg && reg.pushManager), pushOn: !!local.push, pushErr: pushErr };
  }

  // ---------- the bridge the page uses ----------
  var Bridge = {
    platform: function () { return 'web'; },
    // the whole state with this device's Google copy is big: written out again only after it changed (rev)
    getState: function () { if (sjRev !== rev) { sjOut = JSON.stringify(Object.assign({}, state, { gev: gev })); sjRev = rev; } return sjOut; },
    rev: function () { return String(rev); },
    getLocal: function () {
      return JSON.stringify(Object.assign({}, local, { platform: 'web', version: VERSION, web: permState(), webClient: !!CLIENT_ID,
        gtok: local.gtok ? { ok: gtokOk() } : null, update: { status: '' } }));
    },
    getLaunch: function () { return JSON.stringify(launch); },
    apply: function (p) { try { applyPatch(JSON.parse(p), true); } catch (e) { console.error(e); } },
    setLocal: function (k, v) {
      if (['syncCode', 'deviceName', 'celebrate', 'deviceId'].indexOf(k) < 0) return;
      local[k] = JSON.parse(v); saveSoon('local');
      if (k === 'syncCode') { local.since = ''; local.fbSince = 0; startSync(); }
      notifyUI();
    },
    closeWindow: function () { closePopup(); },
    onNative: function (fn) { ui = fn; },
    google: googleBridge,
    openWhatsApp: function () { window.open('https://web.whatsapp.com/', '_blank'); },
    openDialer: function () { location.href = 'tel:'; },
    openApp: function () {}, openPermission: function () {}, appIcon: function () { return ''; }, listApps: function () { return '[]'; },
    guard: function () {}, setGev: function () {}, popupTimeout: function () {}, celebrate: function () { try { navigator.vibrate && navigator.vibrate(40); } catch (e) {} },
    test: function (k) { if (k === 'remind') { askNotifications().then(testRemind); } },
    // web only
    askNotifications: function () { return askNotifications(); },
    enablePush: function () { pushErr = ''; return enablePush().then(function () { return ''; }, function (e) { pushErr = e.message || 'failed'; notifyUI(); return pushErr; }); },
    disablePush: function () { return disablePush(); },
    checkGoogle: function () { return runCal(); },
    reloadApp: function () { location.reload(); }
  };
  function askNotifications() {
    if (!window.Notification) return Promise.resolve('unsupported');
    if (Notification.permission !== 'default') return Promise.resolve(Notification.permission);
    return Promise.resolve(Notification.requestPermission()).then(function (p) { notifyUI(); return p; });
  }
  window.ScaffoldBridge = Bridge;
  window.WebHost = { applyPatch: applyPatch, evaluate: evaluate, state: function () { return state; }, local: function () { return local; }, gev: function () { return gev; }, runCal: runCal, notify: notify, flush: flush, setReg: function (r) { reg = r; } };   // setReg: for tests

  // ---------- start ----------
  function loadScripts(list, done) {
    var i = 0;
    (function next() {
      if (i >= list.length) return done();
      var s = document.createElement('script'); s.src = list[i++]; s.onload = next; s.onerror = function () { document.getElementById('app').innerHTML = '<p style="padding:24px;color:#eef0f7">Couldn’t load ' + s.src + '. Check the connection and reload.</p>'; };
      document.body.appendChild(s);
    })();
  }
  openDb().then(function (d) { db = d; return Promise.all([kvGet('state'), kvGet('local'), kvGet('gev')]); }).then(function (a) {
    function parse(t, d) { try { return t ? JSON.parse(t) : d; } catch (e) { return d; } }
    state = parse(a[0], null) || E.emptyState();
    gev = parse(a[2], {});
    E.MAPS.forEach(function (m) { state[m] = state[m] || {}; });
    if (E.dropPulledCopies(state, Date.now())) saveSoon('state');
    local = Object.assign({ deviceId: 'web-' + rid(4), deviceName: guessName(), syncCode: '', since: '', fbSince: 0, lastCheck: Date.now(), lastCheckEv: Date.now(), lastSnapSeen: 0, celebrate: true }, parse(a[1], {}));
    // opened from a join link (the QR code's page sends the phone here when it has no app): …/app/#join=K7MQ2P
    var m = /join=([0-9A-Za-z-]+)/.exec(location.hash || '');
    if (m) { launch = { mode: 'join', task: m[1] }; try { history.replaceState(null, '', location.pathname); } catch (e) {} }
    if (location.hash === '#notif') { fromNotif(); try { history.replaceState(null, '', location.pathname); } catch (e) {} }
    local.gsign = {}; local.sync = null;
    saveSoon('local');
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
    startSync();
    setupWorker();
    setInterval(function () { evaluate(); }, 5000);
    setInterval(checkPush, 60000);
    setInterval(function () { maybeSnapshot(false); }, 15 * 60000);
    setTimeout(function () { runCal(); }, 3000);
    setInterval(function () { runCal(); }, 3 * 60000);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      evaluate(); if (sync && sync.ch) sync.ch.wake();
      if (Date.now() - lastCal > 25000) runCal();
      nextPopup(); notifyUI();
    });
    window.addEventListener('online', function () { if (sync && sync.ch) sync.ch.wake(); runCal(); });
    loadGsi().catch(function () {});
    loadScripts(['app.js'], function () { evaluate(); });
  });
})();
