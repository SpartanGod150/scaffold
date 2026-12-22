/* Google Calendar, spoken directly (Calendar API v3 + "Sign in with Google"), with the same requests and replies as the
   old Apps Script bridge (ui/gcal-script.js): pull, upsert, delete, cal-create/rename/color/delete/sub/unsub.
   So calendar sync (shared/calsync.js) works the same whichever way Google is linked.
   Runs on computers (Node) and in the phone's WebView. create(o):
     o.http(method, url, headers, body) -> Promise<{ status, text }>
     o.token() -> Promise<access token>   (each platform gets it from the shared sign-in) */
(function (root) {
  'use strict';
  var API = 'https://www.googleapis.com/calendar/v3';
  var V = 3;   // same features as bridge v3
  var SKEW_MARGIN = 20 * 60000;   // how far the computer's clock may be from Google's before an edit made in Google could be missed

  function iso(ms) { return new Date(ms).toISOString(); }
  function hash(s) {   // stands in for the script's md5: only "did the calendar list change?"
    var a = 5381, b = 52711;
    for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31 + c) | 0; }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36);
  }
  function gidOf(g) { return String(g || '').replace(/@google\.com$/, ''); }
  function calOf(req) { return req.cal || 'primary'; }
  function enc(s) { return encodeURIComponent(s); }
  function qs(q) {
    var p = [];
    Object.keys(q || {}).forEach(function (k) { if (q[k] !== undefined && q[k] !== null && q[k] !== '') p.push(enc(k) + '=' + enc(q[k])); });
    return p.length ? '?' + p.join('&') : '';
  }
  function utcDay(d) { return d.toISOString().slice(0, 10); }
  function ruleLine(rec) { return (rec || []).filter(function (l) { return /^RRULE:/.test(l); })[0] || ''; }
  function others(rec) { return (rec || []).filter(function (l) { return !/^RRULE:/.test(l); }); }
  // The series stops right before the occurrence that started at ostart.
  function untilBefore(rule, ostart, allDay) {
    var until;
    if (allDay) { var d = new Date(String(ostart) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); until = utcDay(d).replace(/-/g, ''); }
    else until = new Date(+ostart - 1000).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    return rule.replace(/;(COUNT|UNTIL)=[^;]*/g, '') + ';UNTIL=' + until;
  }

  function create(o) {
    // A short hiccup from Google (too many requests, a 5xx) is tried again a few times; a creation that got a 5xx is not (it may
    // have been made already: the next round finds it again through its Scaffold id).
    var BACKOFF = o.backoff || [600, 1800, 4500];
    function sleepMs(n) { return new Promise(function (res) { setTimeout(res, n); }); }
    async function api(method, path, query, body, retried, tries) {
      var t = await o.token();
      var r = await o.http(method, API + path + qs(query), { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body === undefined ? null : JSON.stringify(body));
      if (r.status === 401 && !retried && o.expire) { o.expire(); return api(method, path, query, body, true, tries); }
      var k = tries || 0;
      if (k < BACKOFF.length && (r.status === 429 || (r.status >= 500 && !(method === 'POST' && !/\/(move|instances)$/.test(path))) || (r.status === 403 && /rateLimit|quotaExceeded/i.test(r.text || '')))) {
        await sleepMs(BACKOFF[k]); return api(method, path, query, body, retried, k + 1);
      }
      if (r.status === 204 || (r.status === 200 && !r.text)) return null;
      var j = null; try { j = JSON.parse(r.text); } catch (e) {}
      if (r.status >= 300) {
        var names = { 400: 'Bad Request', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 410: 'Gone (deleted)', 429: 'Too Many Requests' };
        var msg = (j && j.error && j.error.message) || '';
        throw new Error('Google ' + r.status + ' ' + (names[r.status] || '') + (msg && msg !== names[r.status] ? ': ' + msg : ''));
      }
      return j;
    }
    async function pages(path, query) {
      var items = [], tok = null;
      do {
        var r = await api('GET', path, Object.assign({}, query, { pageToken: tok }));
        (r.items || []).forEach(function (x) { items.push(x); });
        tok = r.nextPageToken;
      } while (tok);
      return items;
    }

    // ---- custom event colors (user, 2026-12-07): Google's "labels". A calendar owns a list of labels
    // (labelProperties.eventLabels: id + backgroundColor + name); an event points at one with eventLabelId, and every write
    // or read of that field needs ?eventLabelVersion=1. A color of '#rrggbb' becomes a label on the event's calendar.
    // If Google refuses (the feature isn't there, or the calendar isn't ours) nothing breaks: reads go on without labels for
    // a while, and a write falls back to the nearest of the 11 standard colors.
    var labelsBad = 0, labelCache = {}, lastLabelErr = '';
    function isHex(c) { return /^#[0-9a-f]{6}$/i.test(String(c || '')); }
    function labelsOn() { return !labelsBad || Date.now() - labelsBad > 30 * 60000; }
    function uuid() {
      try { if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (ch) { var r = Math.random() * 16 | 0; return (ch === 'x' ? r : (r & 3 | 8)).toString(16); });
    }
    function rgb(h) { var m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return [0, 0, 0]; var n = parseInt(m[1], 16); return [n >> 16, n >> 8 & 255, n & 255]; }
    async function nearestStandard(hex) {
      var ec = ((await api('GET', '/colors')) || {}).event || {}, a = rgb(hex), best = '', bd = 1e12;
      Object.keys(ec).forEach(function (k) { var b = rgb(ec[k].background), d = (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2]); if (d < bd) { bd = d; best = k; } });
      return best;
    }
    async function calLabels(cal) { var c = await api('GET', '/calendars/' + enc(cal)); return (c && c.labelProperties && c.labelProperties.eventLabels) || []; }
    // The id of the label with this color on that calendar (made if it isn't there yet; needs ownership of the calendar).
    async function labelFor(cal, hex) {
      var key = cal + '|' + hex.toLowerCase(); if (labelCache[key]) return labelCache[key];
      var list = await calLabels(cal), f = list.filter(function (l) { return String(l.backgroundColor || '').toLowerCase() === hex.toLowerCase(); })[0];
      if (!f) {
        if (list.length >= 200) throw new Error('Google 400 Bad Request: 200 labels already');
        f = { id: uuid(), backgroundColor: hex.toLowerCase(), name: hex.toUpperCase() };
        await api('PATCH', '/calendars/' + enc(cal), null, { labelProperties: { eventLabels: list.concat([f]) } });
      }
      return (labelCache[key] = f.id);
    }
    // A write that may carry eventLabelId: with the version parameter; if Google answers 400, again with the standard color.
    async function put(method, path, b, hex) {
      if (b.eventLabelId === undefined) return api(method, path, null, b);
      if (b.eventLabelId === '') {   // the version parameter makes Google ignore colorId, so the label goes in a request of its own
        var c2 = Object.assign({}, b); delete c2.eventLabelId;
        try { await api('PATCH', path, { eventLabelVersion: 1 }, { eventLabelId: '' }); }
        catch (e) { if (!/ 400 /.test(String(e))) throw e; lastLabelErr = String(e); labelsBad = Date.now(); }
        return api(method, path, null, c2);
      }
      try { return await api(method, path, { eventLabelVersion: 1 }, b); }
      catch (e) {
        if (!/ 400 /.test(String(e))) throw e;
        lastLabelErr = warn = 'Google refused the label (' + String(e).slice(0, 160) + ')'; labelsBad = Date.now();
        var c = Object.assign({}, b); delete c.eventLabelId;
        if (hex) c.colorId = await nearestStandard(hex);
        return api(method, path, null, c);
      }
    }
    // events.get that also tells the label (when Google knows labels)
    async function getEv(path) {
      if (labelsOn()) { try { return await api('GET', path, { eventLabelVersion: 1 }); } catch (e) { if (!/ 400 /.test(String(e))) throw e; labelsBad = Date.now(); } }
      return api('GET', path);
    }

    async function cals() {
      var items = await pages('/users/me/calendarList', { maxResults: 250 });
      return items.map(function (c) {
        return { id: c.id, name: c.summaryOverride || c.summary, color: c.backgroundColor, primary: !!c.primary, ro: !(c.accessRole === 'owner' || c.accessRole === 'writer'), owner: c.accessRole === 'owner' };
      });
    }

    function conv(ev, c) {
      var allDay = !!ev.start.date, pr = (ev.extendedProperties && ev.extendedProperties.private) || {}, os = ev.originalStartTime;
      return { gid: ev.id, cal: c.id, title: ev.summary || '(no title)', desc: ev.description || '', allDay: allDay,
        sd: allDay ? ev.start.date : '', ed: allDay ? ev.end.date : '',
        start: Date.parse(allDay ? ev.start.date + 'T00:00:00' : ev.start.dateTime), end: Date.parse(allDay ? ev.end.date + 'T00:00:00' : ev.end.dateTime),
        rec: !!ev.recurringEventId, series: ev.recurringEventId || '', ostart: os ? (os.date || Date.parse(os.dateTime)) : '',
        color: ev.colorId || '', lab: ev.eventLabelId || '', upd: Date.parse(ev.updated), sid: pr.scaffoldId || '', lk: pr.scaffoldLink || '', md: pr.scaffoldMode || '', rm: pr.scaffoldRem || '' };
    }

    // All calendars, from..to. With since + sig: answers { same: true } when nothing changed (cheap check).
    async function pull(req) {
      var cs = await cals(), sig = hash(JSON.stringify(cs));
      if (req.since && req.sig === sig) {
        // every calendar at once (one at a time was slow with several calendars). The margin is wide so that a computer clock
        // a few minutes off from Google's doesn't hide an edit made in Google Calendar (user, 2026-12-08: stress test).
        var hits = await Promise.all(cs.map(function (c) {
          return api('GET', '/calendars/' + enc(c.id) + '/events', { updatedMin: iso(req.since - SKEW_MARGIN), showDeleted: true, maxResults: 1, fields: 'items(id)' }).catch(function () { return null; });
        }));
        if (!hits.some(function (r) { return r && r.items && r.items.length; })) return { v: V, same: true, now: Date.now() };
      }
      // The colors and every calendar's two listings are read at once (one after another took several times longer).
      var FIELDS = 'nextPageToken,items(id,status,summary,description,start,end,colorId,recurringEventId,originalStartTime,updated,extendedProperties';
      // A calendar that can't be read (its owner took the sharing away, Google refuses it) is left out and named in "failed";
      // the others still come through. Only when none can be read is the round an error.
      var failed = [], firstErr = null;
      var readAll = function (withLabels) {
        failed = [];
        return Promise.all([api('GET', '/colors')].concat(cs.map(function (c) {
          var path = '/calendars/' + enc(c.id) + '/events';
          return Promise.all([
            pages(path, { timeMin: iso(req.from), timeMax: iso(req.to), singleEvents: true, maxResults: 2500, eventLabelVersion: withLabels ? 1 : '',
              fields: FIELDS + (withLabels ? ',eventLabelId' : '') + ')' }),
            pages(path, { timeMin: iso(req.from), timeMax: iso(req.to), singleEvents: false, maxResults: 2500, fields: 'nextPageToken,items(id,recurrence)' })])
            .catch(function (e) { if (/ 400 /.test(String(e)) && withLabels) throw e; failed.push(c.id); firstErr = firstErr || e; return [[], []]; });
        })));
      };
      var got, useLabels = labelsOn();
      if (useLabels) { try { got = await readAll(true); } catch (e) { if (!/ 400 /.test(String(e))) throw e; lastLabelErr = String(e); labelsBad = Date.now(); useLabels = false; } }
      if (!got) got = await readAll(false);
      if (cs.length && failed.length === cs.length) throw firstErr;
      var pal = {}, ec = (got[0] || {}).event || {};
      Object.keys(ec).forEach(function (k) { pal[k] = ec[k].background; });
      var events = [], rules = {};
      var colored = {};
      cs.forEach(function (c, k) {
        got[k + 1][0].forEach(function (ev) { if (ev.status !== 'cancelled') { var cv = conv(ev, c); if (cv.lab) colored[c.id] = 1; events.push(cv); } });
        got[k + 1][1].forEach(function (ev) { if (ev.recurrence) rules[ev.id] = ev.recurrence.join('\n'); });
      });
      // An event with a label shows the label's color ('#rrggbb'); the calendars that have such events are read once for their labels.
      var calIds = Object.keys(colored), maps = {};
      await Promise.all(calIds.map(async function (id) { try { var m = {}; (await calLabels(id)).forEach(function (l) { m[l.id] = String(l.backgroundColor || '').toLowerCase(); }); maps[id] = m; } catch (e) { maps[id] = {}; } }));
      events.forEach(function (ev) { if (ev.lab && maps[ev.cal] && maps[ev.cal][ev.lab]) ev.color = maps[ev.cal][ev.lab]; delete ev.lab; });
      return { v: V, events: events, cals: cs, colors: pal, rules: rules, sig: sig, now: Date.now(), failed: failed, from: req.from, to: req.to };
    }

    function body(req) {
      var b = { summary: req.title, colorId: isHex(req.color) ? null : req.color || null };
      if (req.desc != null) b.description = req.desc;
      if (req.allDay) { b.start = { date: req.sd, dateTime: null, timeZone: null }; b.end = { date: req.ed, dateTime: null, timeZone: null }; }
      else { b.start = { dateTime: iso(req.start), date: null, timeZone: req.tz || null }; b.end = { dateTime: iso(req.end), date: null, timeZone: req.tz || null }; }
      return b;
    }
    // Days taken out of a repeating event before Google had it
    function exLines(req) { return (req.ex || []).map(function (t) { return req.allDay ? 'EXDATE;VALUE=DATE:' + String(t).replace(/-/g, '') : 'EXDATE:' + new Date(+t).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''); }); }
    function evPath(cal, id) { return '/calendars/' + enc(cal) + '/events' + (id ? '/' + enc(id) : ''); }
    async function findBySid(cal, sid) {
      var r = await api('GET', evPath(cal), { privateExtendedProperty: 'scaffoldId=' + sid, maxResults: 5, singleEvents: false });
      return r.items && r.items.length ? r.items[0] : null;
    }
    var warn = '';
    function done(r) { var o = { gid: r.id, upd: Date.parse(r.updated) }; if (warn) o.warn = warn; return o; }

    // req: cal, oldCal, gid, sid, title, desc, color, allDay, sd, ed, start, end, tz, rrule ('' = none), keepRule, scope ('one'|'following'|'all'), series, ostart
    async function upsert(req) {
      warn = '';
      var cal = calOf(req), b = body(req), gid = gidOf(req.gid);
      // req.chg = the fields this edit really changed (user, 2026-12-06): only those go to the other events of a series. Without
      // it (older records) every field goes, as before.
      var only = Array.isArray(req.chg) && (req.series ? req.scope && req.scope !== 'one' : gid) ? req.chg : null, ch = function (f) { return !only || only.indexOf(f) >= 0; };
      // The link / restriction mode / reminders are also stored on the Google event (private extended properties): its own
      // copy then keeps them whatever happens to Scaffold's records. Only what the record says is written; null removes.
      var withSettings = function (body, forInsert) {
        var p = {};
        if (ch('link') && req.link && typeof req.link === 'object') p.scaffoldLink = req.link.k ? JSON.stringify({ k: req.link.k, id: req.link.id, o: req.link.o || '' }) : null;
        if (ch('mode') && req.mode != null) p.scaffoldMode = req.mode ? String(req.mode) : null;
        if (ch('rem') && Array.isArray(req.rem)) p.scaffoldRem = req.rem.length ? JSON.stringify(req.rem) : null;
        Object.keys(p).forEach(function (k) { if (forInsert && p[k] === null) delete p[k]; });
        if (Object.keys(p).length) { body.extendedProperties = body.extendedProperties || {}; body.extendedProperties.private = Object.assign(body.extendedProperties.private || {}, p); }
        return body;
      };
      // The color: a '#rrggbb' goes on as a label of the calendar; a standard color (or none) clears an old label.
      var hex = '';
      if (ch('color')) {
        if (isHex(req.color)) {
          hex = req.color;
          try { if (!labelsOn()) throw new Error('labels off'); b.eventLabelId = await labelFor(cal, hex); }
          catch (e) { lastLabelErr = warn = 'custom color not kept on Google (' + String(e).slice(0, 160) + '): the nearest standard color was used'; b.colorId = await nearestStandard(hex); }
        } else if (req.clr && labelsOn()) b.eventLabelId = '';   // the editor switched a custom color to a standard one
      }
      if (req.series && req.scope && req.scope !== 'one') {
        var series = gidOf(req.series), oldCal = ch('cal') ? (req.oldCal || cal) : cal, m = await getEv(evPath(oldCal, series));
        var osMs = req.allDay ? Date.parse(req.ostart + 'T00:00:00') : +req.ostart;
        var mStart = m.start.date ? Date.parse(m.start.date + 'T00:00:00') : Date.parse(m.start.dateTime);
        var first = Math.abs(osMs - mStart) < 60000;
        if (req.scope === 'all' || first) {
          if (!ch('time')) { delete b.start; delete b.end; }   // its time wasn't edited: the series keeps its own
          else if (!req.allDay) {   // same shift for the whole series
            var s = mStart + (req.start - osMs);
            b.start.dateTime = iso(s); b.end.dateTime = iso(s + (req.end - req.start));
          } else if (m.start.date) {
            var shift = Math.round((Date.parse(req.sd + 'T00:00:00') - osMs) / 86400000), d0 = new Date(m.start.date + 'T12:00:00Z');
            d0.setUTCDate(d0.getUTCDate() + shift);
            var len = Math.round((Date.parse(req.ed + 'T00:00:00') - Date.parse(req.sd + 'T00:00:00')) / 86400000), d1 = new Date(d0.getTime());
            d1.setUTCDate(d1.getUTCDate() + len);
            b.start.date = utcDay(d0); b.end.date = utcDay(d1);
          }
          b.recurrence = req.keepRule || !req.rrule || !ch('rrule') ? m.recurrence : others(m.recurrence).concat([req.rrule]);
          if (!ch('title')) delete b.summary;
          if (!ch('color')) delete b.colorId;
          if (!ch('desc')) delete b.description;
          if (oldCal !== cal) await api('POST', evPath(oldCal, series) + '/move', { destination: cal });
          return done(await put('PATCH', evPath(cal, series), withSettings(b), hex));
        }
        // "This and following": end the old series before this occurrence, start a new one here.
        var rule = req.keepRule || !req.rrule ? ruleLine(m.recurrence) : req.rrule;
        var cm = /;COUNT=(\d+)/.exec(ruleLine(m.recurrence));
        if (cm && (req.keepRule || !req.rrule)) {
          var before = ((await api('GET', evPath(oldCal, series) + '/instances', { timeMax: iso(osMs), maxResults: 2500 })).items || []).length;
          rule = rule.replace(/;COUNT=\d+/, ';COUNT=' + Math.max(1, +cm[1] - before));
        }
        // The new series starts from the series' own values for everything this edit didn't change.
        if (!ch('title')) b.summary = m.summary;
        if (!ch('color')) { b.colorId = m.colorId || null; if (m.eventLabelId) b.eventLabelId = m.eventLabelId; }
        if (!ch('desc')) { if (m.description != null) b.description = m.description; else delete b.description; }
        if (!ch('time')) {
          if (m.start.date) {   // all-day series: the same length of days, starting on that occurrence's day
            var len = Math.round((Date.parse(m.end.date + 'T00:00:00') - Date.parse(m.start.date + 'T00:00:00')) / 86400000), d1 = new Date(String(req.ostart) + 'T12:00:00Z');
            d1.setUTCDate(d1.getUTCDate() + len);
            b.start = { date: String(req.ostart), dateTime: null, timeZone: null }; b.end = { date: utcDay(d1), dateTime: null, timeZone: null };
          } else {   // timed: that occurrence's own slot, the series' length
            var dur = Date.parse(m.end.dateTime) - mStart, tzn = m.start.timeZone || req.tz || null;
            b.start = { dateTime: iso(osMs), date: null, timeZone: tzn }; b.end = { dateTime: iso(osMs + dur), date: null, timeZone: tzn };
          }
        }
        await api('PATCH', evPath(oldCal, series), null, { recurrence: others(m.recurrence).concat([untilBefore(ruleLine(m.recurrence), req.ostart, !!m.start.date)]) });
        b.recurrence = [rule];
        // Google doesn't copy the old series' stored settings to the new one: carry them over (this edit's own changes go on top)
        var mp = (m.extendedProperties && m.extendedProperties.private) || {}, keep = {};
        ['scaffoldLink', 'scaffoldMode', 'scaffoldRem'].forEach(function (k) { if (mp[k]) keep[k] = mp[k]; });
        if (req.sid) keep.scaffoldId = req.sid;
        if (Object.keys(keep).length) b.extendedProperties = { private: keep };
        return done(await put('POST', evPath(cal), withSettings(b, true), hex));
      }
      if (!gid && req.sid) { var f = await findBySid(cal, req.sid); if (f) gid = f.id; }
      if (!gid) {
        b.extendedProperties = { private: { scaffoldId: req.sid || '' } };
        if (req.rrule) b.recurrence = [req.rrule].concat(exLines(req));
        return done(await put('POST', evPath(cal), withSettings(b, true), hex));
      }
      if (req.oldCal && req.oldCal !== cal && !req.series) await api('POST', evPath(req.oldCal, gid) + '/move', { destination: cal });
      if (req.rrule && !req.series) b.recurrence = [req.rrule].concat(exLines(req));
      // An edit of a single event sends only what it changed: anything changed in Google Calendar in the meantime stays
      // (user, 2026-12-08: stress test). Records without the list send every field, as before.
      var one = Array.isArray(req.chg) && !req.series ? req.chg : null;
      if (one) {
        if (one.indexOf('title') < 0) delete b.summary;
        if (one.indexOf('desc') < 0) delete b.description;
        if (one.indexOf('time') < 0) { delete b.start; delete b.end; }
        if (one.indexOf('color') < 0) { delete b.colorId; delete b.eventLabelId; hex = ''; }
        if (one.indexOf('rrule') < 0) delete b.recurrence;
      }
      if (!req.revive) return done(await put('PATCH', evPath(cal, gid), withSettings(b), hex));
      // An undone deletion: the event comes back; if Google no longer has it at all, it is made again.
      b.status = 'confirmed';
      try { return done(await put('PATCH', evPath(cal, gid), withSettings(b), hex)); }
      catch (x) {
        if (req.series || !/404|410|Not Found/i.test(String(x))) throw x;
        b.extendedProperties = { private: { scaffoldId: req.sid || '' } };
        return done(await put('POST', evPath(cal), withSettings(b, true), hex));
      }
    }

    // req: cal, gid, scope, series, ostart, allDay
    async function del(req) {
      var cal = calOf(req);
      try {
        if (req.series && req.scope === 'all') await api('DELETE', evPath(cal, gidOf(req.series)));
        else if (req.series && req.scope === 'following') {
          var m = await api('GET', evPath(cal, gidOf(req.series))), mStart = m.start.date ? m.start.date : Date.parse(m.start.dateTime);
          if (String(mStart) === String(req.ostart) || Math.abs(+mStart - +req.ostart) < 60000) await api('DELETE', evPath(cal, gidOf(req.series)));
          else await api('PATCH', evPath(cal, gidOf(req.series)), null, { recurrence: others(m.recurrence).concat([untilBefore(ruleLine(m.recurrence), req.ostart, !!m.start.date)]) });
        } else {
          try { await api('DELETE', evPath(cal, gidOf(req.gid))); }
          catch (x) {
            // One day of a repeating event that is no longer in its series (user, 2026-12-04: the series was split by a
            // "this and following" edit before the deletion reached Google): Google answers 400, and the day is already gone.
            if (!req.series || !/ 400 /.test(String(x))) throw x;
            var g = null; try { g = await api('GET', evPath(cal, gidOf(req.gid))); } catch (y) {}
            if (g && g.status !== 'cancelled') throw x;
          }
        }
      } catch (x) { if (!/410|404|deleted|Not Found/i.test(String(x))) throw x; }
      return { ok: true };
    }

    // Editing calendars, like in Google Calendar: rename, color, new, delete (own), subscribe / unsubscribe (others).
    async function calColor(id, hex) {
      var cc = ((await api('GET', '/colors')) || {}).calendar || {}, cid = null;
      Object.keys(cc).forEach(function (k) { if (cc[k].background.toLowerCase() === String(hex).toLowerCase()) cid = k; });
      if (cid) await api('PATCH', '/users/me/calendarList/' + enc(id), null, { colorId: cid });
      else await api('PATCH', '/users/me/calendarList/' + enc(id), { colorRgbFormat: true }, { backgroundColor: hex, foregroundColor: '#000000' });
    }
    async function calOp(req) {
      if (req.op === 'cal-create') { var c = await api('POST', '/calendars', null, req.tz ? { summary: req.name, timeZone: req.tz } : { summary: req.name }); if (req.color) await calColor(c.id, req.color); return { id: c.id }; }
      if (req.op === 'cal-rename') { await api('PATCH', '/calendars/' + enc(req.cal), null, { summary: req.name }); return { ok: true }; }
      if (req.op === 'cal-color') { await calColor(req.cal, req.color); return { ok: true }; }
      if (req.op === 'cal-delete') { await api('DELETE', '/calendars/' + enc(req.cal)); return { ok: true }; }
      if (req.op === 'cal-sub') { var s = await api('POST', '/users/me/calendarList', null, { id: req.id }); return { id: s.id }; }
      if (req.op === 'cal-unsub') { await api('DELETE', '/users/me/calendarList/' + enc(req.cal)); return { ok: true }; }
      throw new Error('unknown op');
    }

    // One request, same shape as the script's (the secret is ignored: the sign-in is the key).
    var chain = Promise.resolve();
    function handle(req) {
      var run = function () {
        if (req.op === 'pull') return pull(req);
        if (req.op === 'upsert') return upsert(req);
        if (req.op === 'delete') return del(req);
        if (String(req.op).indexOf('cal-') === 0) return calOp(req);
        if (String(req.op).indexOf('relay-') === 0) return Promise.reject(new Error('no backup mailbox with Google sign-in'));
        return Promise.reject(new Error('unknown op'));
      };
      var p = chain.then(run, run);   // one at a time, like the script's lock
      chain = p.catch(function () {});
      return p;
    }
    // The signed-in account's address (its main calendar's id).
    async function email() { var c = await api('GET', '/users/me/calendarList/primary'); return (c && c.id) || ''; }
    return { handle: handle, email: email };
  }

  var GBridge = { create: create, hash: hash, untilBefore: untilBefore, SCOPE: 'https://www.googleapis.com/auth/calendar' };
  if (typeof module !== 'undefined' && module.exports) module.exports = GBridge; else root.GBridge = GBridge;
})(typeof window !== 'undefined' ? window : this);
