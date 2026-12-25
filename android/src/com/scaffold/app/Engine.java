package com.scaffold.app;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.Calendar;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/** Mirror of shared/engine.js. Keep both in sync; MainActivity's self-test checks them against tests/fixture-out.json. */
public final class Engine {
    static final long MIN = 60000L, DAY = 1440 * MIN;
    static final String NAG_STOP = "23:30";
    static final int MAX_SNOOZES = 2;
    static final int SNOOZE_MIN = 10;
    static final String[] MAPS = {"tasks", "todos", "projects", "events", "notes", "acks", "vault", "comps", "snoozes", "log", "cfg", "marks", "sess", "modes", "devs", "offs", "steps"};

    static final class Item {
        String id, type, key, sKey, status, doneKind, deadlineDay;
        JSONObject task;
        long start, due, stop, rEnd, snoozedUntil, began;
        boolean done, locked, hasDue, dueToday, future;
        String push;
        int snoozesLeft;
    }

    static final class Note {
        String id;
        JSONObject note;
        long since;
    }

    static final class Result {
        String day;
        boolean paused;
        List<Item> items = new ArrayList<>();
        List<Note> notes = new ArrayList<>();
        Item lock;
        int done, total;
        long next;
    }

    static final class Reminder {
        Item item;
        long at;
        boolean popup;
    }

    private static Calendar cal(long t) { Calendar c = Calendar.getInstance(); c.setTimeInMillis(t); return c; }

    static String dateKey(long t) {
        Calendar c = cal(t);
        return String.format(Locale.US, "%04d-%02d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }

    static String hhmm(long t) { Calendar c = cal(t); return String.format(Locale.US, "%02d:%02d", c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE)); }

    static long at(long t, String hhmm) {
        Calendar c = cal(t);
        String[] p = (hhmm == null || hhmm.isEmpty() ? "00:00" : hhmm).split(":");
        int h = 0, m = 0;
        try { h = Integer.parseInt(p[0]); m = p.length > 1 ? Integer.parseInt(p[1]) : 0; } catch (Exception ignored) {}
        c.set(Calendar.HOUR_OF_DAY, h); c.set(Calendar.MINUTE, m); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0);
        return c.getTimeInMillis();
    }

    static long fromKey(String key) {
        String[] p = key.split("-");
        Calendar c = Calendar.getInstance();
        c.clear();
        c.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2]), 12, 0, 0);
        return c.getTimeInMillis();
    }

    static long addDays(long t, int n) {
        Calendar c = cal(t);
        c.set(Calendar.HOUR_OF_DAY, 12); c.set(Calendar.MINUTE, 0); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0);
        c.add(Calendar.DAY_OF_MONTH, n);
        return c.getTimeInMillis();
    }

    static int daysBetween(long a, long b) { return (int) Math.round((fromKey(dateKey(b)) - fromKey(dateKey(a))) / (double) DAY); }

    static long midnightAfter(long t) {
        Calendar c = cal(t);
        c.set(Calendar.HOUR_OF_DAY, 0); c.set(Calendar.MINUTE, 0); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0);
        c.add(Calendar.DAY_OF_MONTH, 1);
        return c.getTimeInMillis();
    }

    static String compKey(String id, String day) { return id + "@" + day; }

    static JSONObject emptyState() {
        try {
            JSONObject s = new JSONObject();
            s.put("v", 2);
            for (String m : MAPS) s.put(m, new JSONObject());
            JSONObject p = new JSONObject(); p.put("on", false); p.put("ts", 0); p.put("by", "");
            s.put("pause", p);
            return s;
        } catch (Exception e) { throw new RuntimeException(e); }
    }

    static boolean newer(JSONObject a, JSONObject b) {
        if (a == null) return false;
        if (b == null) return true;
        long ta = a.optLong("ts", 0), tb = b.optLong("ts", 0);
        if (ta != tb) return ta > tb;
        return a.optString("by", "").compareTo(b.optString("by", "")) > 0;
    }

    static boolean merge(JSONObject into, JSONObject inc) {
        boolean changed = false;
        if (inc == null) return false;
        try {
            for (String m : MAPS) {
                JSONObject src = inc.optJSONObject(m);
                if (src == null) continue;
                JSONObject dst = into.optJSONObject(m);
                if (dst == null) { dst = new JSONObject(); into.put(m, dst); }
                Iterator<String> it = src.keys();
                while (it.hasNext()) {
                    String k = it.next();
                    JSONObject v = src.optJSONObject(k);
                    if (newer(v, dst.optJSONObject(k))) { dst.put(k, v); changed = true; }
                }
            }
            if (inc.has("steps") || inc.has("comps")) settleSteps(into, inc);
            JSONObject p = inc.optJSONObject("pause");
            if (p != null && newer(p, into.optJSONObject("pause"))) { into.put("pause", p); changed = true; }
        } catch (Exception e) { throw new RuntimeException(e); }
        return changed;
    }

    private static JSONObject map(JSONObject state, String m) { JSONObject o = state.optJSONObject(m); return o == null ? new JSONObject() : o; }

    // ---------- habits ----------
    // repeat: "weekdays" (default: picked weekdays, none = every day; each day is a period), "week", "month", "every" (every N days).
    /** The dev's own devices (cfg.dev in the dev's sync data): every update and the dev-only tools. */
    static boolean devMode(JSONObject state) {
        JSONObject cfg = state == null ? null : state.optJSONObject("cfg"), d = cfg == null ? null : cfg.optJSONObject("dev");
        return d != null && !d.optBoolean("del") && d.optBoolean("on");
    }
    /** Strict features switch (same as shared/engine.js strictOn): off = no deadline locks, no restriction modes. */
    static boolean strictOn(JSONObject state) {
        JSONObject cfg = state == null ? null : state.optJSONObject("cfg"), r = cfg == null ? null : cfg.optJSONObject("strict");
        return r != null && !r.optBoolean("del") ? r.optBoolean("on") : devMode(state);
    }

    static boolean weekdayOk(JSONObject task, long t) {
        JSONArray days = task.optJSONArray("days");
        if (days == null || days.length() == 0) return true;
        int wd = cal(t).get(Calendar.DAY_OF_WEEK) - 1;
        for (int i = 0; i < days.length(); i++) if (days.optInt(i, -1) == wd) return true;
        return false;
    }
    /** The box of a weekly / monthly habit ends on its deadline day; the next one starts at 00:00 the day after. No deadline: Sun → Sat, or the calendar month. Mirror of engine.js. */
    static String[] habitBox(JSONObject task, String rep, long t) {
        int dd = hasDue(task, "habit") && !task.isNull("dueDay") && !task.optString("dueDay", "").isEmpty() ? task.optInt("dueDay", -1) : -1;
        if (rep.equals("week")) {
            int wd = cal(t).get(Calendar.DAY_OF_WEEK) - 1;
            long end = addDays(t, (((dd < 0 ? 5 : dd) + 1) % 7 - wd + 7) % 7); String first = dateKey(addDays(end, -6));
            return new String[]{"W" + first, first, dateKey(end)};
        }
        Calendar c = cal(t); c.set(Calendar.DAY_OF_MONTH, 1); long m1 = c.getTimeInMillis();
        if (dateKey(t).compareTo(monthEnd(m1, dd)) > 0) { c.add(Calendar.MONTH, 1); m1 = c.getTimeInMillis(); }
        String end = monthEnd(m1, dd); c.setTimeInMillis(m1); c.add(Calendar.MONTH, -1);
        return new String[]{"M" + end.substring(0, 7), dateKey(addDays(fromKey(monthEnd(c.getTimeInMillis(), dd)), 1)), end};
    }
    /** The deadline day (kept inside the month; none = its last day) of the month that starts at m1. */
    private static String monthEnd(long m1, int dd) {
        int last = cal(m1).getActualMaximum(Calendar.DAY_OF_MONTH);
        return dateKey(m1).substring(0, 8) + String.format(Locale.US, "%02d", Math.min(dd > 0 ? dd : last, last));
    }
    private static JSONObject oldTickAt(JSONObject comps, String key, String a, String b, String[] p, JSONObject best) {
        JSONObject c = comps.optJSONObject(key); if (c == null || c.optBoolean("undone", false)) return best;
        String d = c.optString("on", ""); if (d.isEmpty()) d = dateKey(c.optLong("ts", 0));
        if (d.compareTo(a) < 0) d = a; else if (d.compareTo(b) > 0) d = b;
        if (d.compareTo(p[1]) < 0 || d.compareTo(p[2]) > 0) return best;
        return best == null || c.optLong("ts", 0) > best.optLong("ts", 0) ? c : best;
    }
    /** The tick of the current box: its own record, or an older one (weeks Sun → Sat, calendar months, another deadline day) done inside it. Mirror of engine.js boxTick; its rule for past boxes isn't needed here. */
    static JSONObject boxTick(JSONObject state, JSONObject task, String id, String[] p) {
        JSONObject comps = map(state, "comps"), c = comps.optJSONObject(compKey(id, p[0])); String rep = task.optString("repeat", "");
        if (c != null) return c;
        if (rep.equals("week")) for (int k = -6; k <= 6; k++) { if (k == 0) continue; long x = addDays(fromKey(p[1]), k); String a = dateKey(x); c = oldTickAt(comps, compKey(id, "W" + a), a, dateKey(addDays(x, 6)), p, c); }
        else if (rep.equals("month")) {
            String m1 = p[1].substring(0, 7), m2 = p[2].substring(0, 7);
            c = oldTickAt(comps, compKey(id, m1), m1 + "-01", m1 + "-31", p, c);
            if (!m2.equals(m1)) c = oldTickAt(comps, compKey(id, m2), m2 + "-01", m2 + "-31", p, c);
        }
        return c;
    }
    private static JSONObject offOf(JSONObject state, JSONObject task, String id, String[] p, String day) {
        JSONObject offs = map(state, "offs"), o = offs.optJSONObject(compKey(id, p != null ? p[0] : day));
        if (o != null || p == null) return o;
        String rep = task.optString("repeat", ""); long end = fromKey(p[2]);   // held before the boxes ended on their deadline
        if (rep.equals("week")) return offs.optJSONObject(compKey(id, "W" + dateKey(addDays(end, 1 - cal(end).get(Calendar.DAY_OF_WEEK)))));
        return rep.equals("month") ? offs.optJSONObject(compKey(id, p[2].substring(0, 7))) : null;
    }
    /** {key, first, deadline} or null. */
    static String[] schedPeriod(JSONObject task, long t) {
        if (task == null || task.optBoolean("del", false) || !task.optBoolean("active", true)) return null;
        String today = dateKey(t), rep = task.optString("repeat", "weekdays");
        if (today.compareTo(task.optString("from", "0000-00-00")) < 0) return null;
        if (rep.equals("week") || rep.equals("month")) return habitBox(task, rep, t);
        try {
            if (rep.equals("every")) {
                JSONObject p = new JSONObject(); p.put("repeat", "days"); p.put("every", task.optInt("every", 2));
                String d = task.optString("date", ""); p.put("date", d.isEmpty() ? task.optString("from", "") : d);
                return periodOf(p, t);
            }
        } catch (Exception e) { throw new RuntimeException(e); }
        if (!weekdayOk(task, t)) return null;
        return new String[]{today, today, today};
    }
    /** Set by Store: this device's copy of Google Calendar (never synced), for "at the end of the event" deadlines. */
    static volatile JSONObject gevHint;
    static final class HDay { String[] p; boolean def, on; String v = ""; }
    /** One day of a habit: its period, whether it counts by default (scheduled; with a deadline at the end of the event, also an event linked that day), a by-hand switch (state.offs) and whether it counts now. Mirror of engine.js. */
    static HDay habitDay(JSONObject state, JSONObject task, long t) {
        HDay d = new HDay();
        if (task == null) return d;
        String[] p = schedPeriod(task, t); String day = dateKey(t), rep = task.optString("repeat", "weekdays"), id = task.optString("id", "");
        d.def = p != null;
        if (p != null && state != null && !id.isEmpty() && "event".equals(task.optString("dueMode", "")) && rep.equals("weekdays") && task.optBoolean("dueOn", true) && eventEnd(state, gevHint, "habit", id, day) == 0) d.def = false;
        boolean live = !task.optBoolean("del", false) && task.optBoolean("active", true);
        JSONObject o = state != null && !id.isEmpty() && live ? offOf(state, task, id, p, day) : null;
        d.v = o == null ? "" : o.optString("v", "");
        if (p == null && d.v.equals("on") && rep.equals("weekdays") && live && day.compareTo(task.optString("from", "0000-00-00")) >= 0) p = new String[]{day, day, day};
        d.p = p; d.on = p == null ? false : d.v.equals("on") ? true : d.v.equals("off") ? false : d.def;
        return d;
    }
    static String[] habitPeriod(JSONObject state, JSONObject task, long t) { HDay d = habitDay(state, task, t); return d.on ? d.p : null; }
    static boolean scheduledOn(JSONObject task, long t) { return schedPeriod(task, t) != null; }

    // ---------- "At the end of the event": the deadline is when the event linked to the habit / task ends (mirror of engine.js eventEnd) ----------
    /** Favorites: events (their link's o) and project sessions from before "Do it again" are no longer the task's. Mirror of engine.js isPast. */
    private static boolean isPast(JSONObject todo, String key) {
        JSONArray a = todo == null || key.isEmpty() ? null : todo.optJSONArray("past");
        for (int i = 0; a != null && i < a.length(); i++) if (key.equals(a.optString(i))) return true;
        return false;
    }
    /** A single turned into a habit (or back) is a new record; the deleted one says which (to). Mirror of engine.js liveLink. */
    private static JSONObject liveLink(JSONObject state, JSONObject link) {
        for (int n = 0; link != null && state != null && n < 20; n++) {
            String k = link.optString("k"), m = k.equals("todo") ? "todos" : k.equals("habit") ? "tasks" : "";
            JSONObject recs = m.isEmpty() ? null : state.optJSONObject(m), r = recs == null ? null : recs.optJSONObject(link.optString("id"));
            JSONObject to = r != null && r.optBoolean("del", false) ? r.optJSONObject("to") : null;
            if (to == null || to.optString("id").isEmpty() || isPast(r, link.optString("o", ""))) break;
            try { JSONObject x = new JSONObject(); x.put("k", to.optString("k")); x.put("id", to.optString("id")); x.put("o", link.optString("o", "")); link = x; }
            catch (Exception ex) { throw new RuntimeException(ex); }
        }
        return link;
    }
    /** The task a linked event shares its details with, or null. Mirror of engine.js groupOf. */
    private static JSONObject groupOf(JSONObject state, JSONObject link) {
        JSONObject l = link == null || state == null ? null : liveLink(state, link); if (l == null) return null;
        String k = l.optString("k"), o = l.optString("o");
        JSONObject r = "todo".equals(k) ? map(state, "todos").optJSONObject(l.optString("id")) : "habit".equals(k) ? map(state, "tasks").optJSONObject(l.optString("id")) : null;
        return r != null && r.optBoolean("grp", r.optInt("grp", 0) == 1) && !isPast(r, o) && !(o.length() > 0 && inArr(r.optJSONArray("solo"), o)) ? r : null;
    }
    /** The shared text of an event of a group (null: it isn't in one). */
    static String groupText(JSONObject state, JSONObject e, String id, long t) {
        JSONObject lk = linkOfRec(modeIndex(state), e, id), g = groupOf(state, lk); if (g == null) return null;
        String tid = lk.optString("id"); JSONObject h = map(state, "tasks").optJSONObject(tid); boolean habit = "habit".equals(lk.optString("k"));
        String[] p = habit ? schedPeriod(h, t) : null; JSONObject c = habit && p != null ? boxTick(state, h, tid, p) : map(state, "comps").optJSONObject(itemKey(state, tid, t));
        return taskText(state, g, itemKey(state, tid, t), c != null && !c.optBoolean("undone", false));
    }
    private static boolean doneAt(JSONObject state, String kind, String tid, long t) {
        JSONObject h = map(state, "tasks").optJSONObject(tid); String[] p = "habit".equals(kind) ? habitPeriod(state, h, t) : null;
        JSONObject c = p != null ? boxTick(state, h, tid, p) : map(state, "comps").optJSONObject(itemKey(state, tid, t));
        return c != null && !c.optBoolean("undone", false);
    }
    private static JSONObject linkOfRec(Map<String, JSONObject> ix, JSONObject e, String id) { return liveLink(ix.get("s:"), rawLinkOfRec(ix, e, id)); }
    private static JSONObject rawLinkOfRec(Map<String, JSONObject> ix, JSONObject e, String id) {
        JSONObject L = ix.get("i:" + (e.optString("virt").isEmpty() ? id : e.optString("virt")));
        if (L == null && !e.optString("gid").isEmpty()) L = ix.get("g:" + e.optString("gid"));
        if (L == null && !e.optString("series").isEmpty()) L = ix.get("g:" + e.optString("series"));
        JSONObject lk = L == null ? null : L.optJSONObject("link");
        if (lk != null && !lk.optString("k", "").isEmpty()) return lk;
        if (lk != null) return null;   // unlinked on purpose
        JSONObject g = e.optJSONObject("glink");
        return g != null && !g.optString("k", "").isEmpty() ? g : null;
    }
    // ---------- starting a complex task (mirror of engine.js) ----------
    static final class Started { long at; boolean hand; String id, mode = "", title = ""; }
    private static boolean startEnded(JSONObject state, String id, long t0, long now) {
        JSONObject p = state.optJSONObject("pause"), comps = map(state, "comps");
        if (p != null && p.optLong("ts", 0) > t0) return true;
        if (doneAt(state, map(state, "todos").has(id) ? "todo" : "habit", id, now)) return true;
        Iterator<String> k = comps.keys();
        while (k.hasNext()) { String c = k.next(); if (!c.startsWith(id + "@")) continue; JSONObject o = comps.optJSONObject(c); long ts = o == null ? 0 : o.optLong("ts", 0); if (ts > t0 && itemKey(state, id, ts).equals(c)) return true; }
        return false;
    }
    static Started startOf(JSONObject state, String id, long now) {
        boolean todo = map(state, "todos").optJSONObject(id) != null; JSONObject t = anyRec(state, id);
        if (t == null || t.optBoolean("del", false) || !t.optBoolean("active", true) || stepsOf(t) == null) return null;
        JSONObject g = map(state, "steps").optJSONObject(id + "@start#go");
        if (g != null && g.optBoolean("on", false) && !g.optBoolean("none", false) && g.optLong("at", 0) <= now && !startEnded(state, id, g.optLong("at", 0), now)) {
            Started s = new Started(); s.at = g.optLong("at", 0); s.hand = true; s.id = id; s.mode = g.optString("mode", ""); s.title = t.optString("title"); return s;
        }
        long cx = t.optLong("cx", 0); if (cx == 0) return null;
        if (g != null && !g.optBoolean("on", false) && !g.optBoolean("none", false)) cx = Math.max(cx, g.optLong("off", 0));   // stopped by hand
        long b = lastStart(state, gevHint, todo ? "todo" : "habit", id, cx, now);
        if (b == 0 || startEnded(state, id, b, now)) return null;
        Started s = new Started(); s.at = b; s.id = id; s.title = t.optString("title"); return s;
    }
    /** The last start in (lo, hi] of an event linked to this habit / task (0 = none; all-day ones don't count). */
    private static long lastStart(JSONObject state, JSONObject gev, String kind, String id, long lo, long hi) { return evStart(state, gev, kind, id, lo, hi, false); }
    private static long evStart(JSONObject state, JSONObject gev, String kind, String id, long lo, long hi, boolean first) {
        long best = 0; Map<String, JSONObject> ix = modeIndex(state);
        JSONObject sess = map(state, "sess"), todo = "todo".equals(kind) ? map(state, "todos").optJSONObject(id) : null, local = map(state, "events");
        String pid = projOf(state, kind, id); java.util.Set<String> mine = new java.util.HashSet<>();
        for (int src = 0; src < 2; src++) {
            JSONObject evs = src == 0 ? local : gev; if (evs == null) continue;
            Iterator<String> k = evs.keys();
            while (k.hasNext()) {
                String eid = k.next(); JSONObject e = evs.optJSONObject(eid); if (e == null) continue; String gid = e.optString("gid");
                if (src == 0) {
                    if (e.has("synced") && e.optLong("synced", 0) >= e.optLong("ts", 0)) continue;
                    mine.add("i:" + eid); if (!gid.isEmpty()) mine.add("g:" + gid);
                    if (e.optBoolean("del", false)) continue;
                } else if (eid.startsWith("_") || mine.contains("i:" + eid) || (!gid.isEmpty() && mine.contains("g:" + gid))) continue;
                if (e.optBoolean("allDay", false)) continue;
                long st = e.optLong("start", 0);
                List<Long> ts = !e.optString("rrule").isEmpty() && e.optString("series").isEmpty() ? expandRule(e, 400) : Collections.singletonList(st);
                for (long t : ts) if (t > lo && t <= hi && (best == 0 || (first ? t < best : t > best)) && blockEnd(ix, sess, kind, id, pid, dateKey(t), e, eid, todo) > 0) best = t;
            }
        }
        return best;
    }
    /** Started complex tasks this device hasn't shown yet (see engine.js newStarts). */
    static List<Reminder> newStarts(Result r, JSONObject state, JSONObject seen) {
        List<Reminder> out = new ArrayList<>(); if (r.paused) return out;
        for (Item it : r.items) {
            JSONObject a = map(state, "acks").optJSONObject("pop:" + it.id);
            if (it.began == 0 || it.done || it.snoozedUntil > 0 || "off".equals(it.push) || seen.optLong(it.id, 0) == it.began || (a != null && a.optLong("at", 0) >= it.began)) continue;
            Reminder x = new Reminder(); x.item = it; x.at = it.began; x.popup = "nag".equals(it.push); out.add(x);
        }
        return out;
    }
    /** The next start already known (0 = none; see engine.js nextStart). */
    static long nextStart(JSONObject state, JSONObject gev, long now) {
        JSONObject pause = state.optJSONObject("pause"); if (pause != null && pause.optBoolean("on", false)) return 0;
        long best = 0;
        for (String col : new String[]{"tasks", "todos"}) {
            JSONObject m = map(state, col); String kind = col.equals("todos") ? "todo" : "habit"; Iterator<String> it = m.keys();
            while (it.hasNext()) {
                String id = it.next(); JSONObject t = m.optJSONObject(id), g = map(state, "steps").optJSONObject(id + "@start#go");
                if (t == null || t.optBoolean("del", false) || !t.optBoolean("active", true) || stepsOf(t) == null || (kind.equals("todo") && doneAt(state, kind, id, now))) continue;
                long s = g != null && g.optBoolean("on", false) && !g.optBoolean("none", false) ? g.optLong("at", 0) : 0;
                if (s > now && (best == 0 || s < best)) best = s;
                if (t.optLong("cx", 0) == 0) continue;
                s = evStart(state, gev, kind, id, Math.max(now, t.optLong("cx", 0)), Long.MAX_VALUE, true);
                if (s > 0 && (best == 0 || s < best)) best = s;
            }
        }
        return best;
    }
    private static List<Started> startModes(JSONObject state, JSONObject gev, long now, Result r) {
        List<Started> out = new ArrayList<>(); JSONObject st = map(state, "steps"), mo = map(state, "cfg").optJSONObject("modeOn"); List<String> all = new ArrayList<>();
        Iterator<String> it = st.keys();
        while (it.hasNext()) { String k = it.next(); JSONObject g = st.optJSONObject(k); if (k.endsWith("@start#go") && g != null && g.optBoolean("on", false) && !g.optBoolean("none", false) && !g.optString("mode").isEmpty()) all.add(k); }
        Collections.sort(all);
        for (String k : all) {
            Started g = startOf(state, k.substring(0, k.length() - 9), now); if (g == null || !g.hand || g.mode.isEmpty()) continue;
            if (mo != null && !mo.optBoolean("del", false) && !mo.optString("mode").isEmpty() && !g.mode.equals(mo.optString("mode")) && mo.optLong("at", 0) > g.at) continue;
            boolean over = false;
            for (String o : all) { JSONObject x = st.optJSONObject(o); if (!o.equals(k) && !g.mode.equals(x.optString("mode")) && x.optLong("at", 0) > g.at && x.optLong("at", 0) <= now) over = true; }
            if (!over) for (ModeEvent e : modeEvents(state, gev, now, g.at)) if (!g.mode.equals(e.mode) && modeById(state, e.mode) != null) over = true;
            if (!over) for (Item i : r.items) {
                String lm = i.task.optString("lockMode", "full"); if (lm.isEmpty()) lm = "full"; JSONObject c = map(state, "comps").optJSONObject(i.key);
                if (i.dueToday && lockOf(i.task) && !g.mode.equals(lm) && i.due > g.at && i.due <= now && !(i.done && c != null && c.optLong("ts", 0) <= i.due)) over = true;
            }
            if (!over) out.add(g);
        }
        return out;
    }
    private static String projOf(JSONObject state, String kind, String id) { JSONObject x = map(state, "todo".equals(kind) ? "todos" : "tasks").optJSONObject(id); return x == null ? "" : x.optString("project", ""); }
    /** When the last block linked to this habit / task that starts on `day` ends (0 = none). */
    static long eventEnd(JSONObject state, JSONObject gev, String kind, String id, String day) {
        long best = 0;
        Map<String, JSONObject> ix = modeIndex(state);
        JSONObject sess = map(state, "sess"), todo = "todo".equals(kind) ? map(state, "todos").optJSONObject(id) : null;
        String pid = projOf(state, kind, id);
        java.util.Set<String> mine = new java.util.HashSet<>();
        JSONObject local = map(state, "events");
        Iterator<String> k = local.keys();
        while (k.hasNext()) {
            String eid = k.next(); JSONObject e = local.optJSONObject(eid);
            if (e == null || (e.has("synced") && e.optLong("synced", 0) >= e.optLong("ts", 0))) continue;
            mine.add("i:" + eid); if (!e.optString("gid").isEmpty()) mine.add("g:" + e.optString("gid"));
            if (e.optBoolean("del", false)) continue;
            best = Math.max(best, blockEnd(ix, sess, kind, id, pid, day, e, eid, todo));
        }
        if (gev != null) {
            k = gev.keys();
            while (k.hasNext()) {
                String eid = k.next(); JSONObject g = gev.optJSONObject(eid);
                if (eid.startsWith("_") || g == null || mine.contains("i:" + eid) || (!g.optString("gid").isEmpty() && mine.contains("g:" + g.optString("gid")))) continue;
                best = Math.max(best, blockEnd(ix, sess, kind, id, pid, day, g, eid, todo));
            }
        }
        return best;
    }
    private static long blockEnd(Map<String, JSONObject> ix, JSONObject sess, String kind, String id, String pid, String day, JSONObject e, String eid, JSONObject todo) {
        JSONObject lk = linkOfRec(ix, e, eid); if (lk == null) return 0;
        String o = lk.optString("o", "");
        if (isPast(todo, o) || isPast(todo, o + "@" + dateKey(e.optLong("ostart", e.optLong("start", 0))))) return 0;
        boolean mineLink = kind.equals(lk.optString("k")) && id.equals(lk.optString("id"));
        if (!mineLink) {
            if (!(lk.optString("k").equals("project") && lk.optString("id").equals(pid))) return 0;
            JSONObject s = sess.optJSONObject(lk.optString("o", "") + "@" + dateKey(e.optLong("ostart", e.optLong("start", 0))));
            JSONArray ts = s == null ? null : s.optJSONArray("tasks"); boolean has = false;
            for (int i = 0; ts != null && i < ts.length(); i++) if (id.equals(ts.optString(i))) has = true;
            if (!has) return 0;
        }
        long st = e.optLong("start", 0), len = (e.has("end") ? e.optLong("end", st) : st) - st, best = 0;
        List<Long> starts = !e.optString("rrule").isEmpty() && e.optString("series").isEmpty() ? expandRule(e, 400) : java.util.Collections.singletonList(st);
        for (long t : starts) if (dateKey(t).equals(day)) best = Math.max(best, t + len);
        return best;
    }

    // ---------- how hard Scaffold pushes (see engine.js) ----------
    static String pushOf(JSONObject task, String kind) {
        String p = task.optString("push", "");
        if (!p.isEmpty()) return p;
        if ("todo".equals(kind) && task.optString("date", "").isEmpty() && isNone(task.optString("repeat", "none"))) return "off";
        return task.optInt("level", 1) == 1 ? "nudge" : "nag";
    }
    static boolean lockOf(JSONObject task) { return task.has("lock") && !task.isNull("lock") ? task.optBoolean("lock", false) : task.optInt("level", 1) >= 3; }
    static boolean hasDue(JSONObject task, String kind) {
        if ("todo".equals(kind)) return !task.optString("date", "").isEmpty() || !isNone(task.optString("repeat", "none"));
        return task.has("dueOn") && !task.isNull("dueOn") ? task.optBoolean("dueOn", false) : !task.optString("due", "").isEmpty();
    }
    private static boolean isNone(String rep) { return rep.isEmpty() || rep.equals("none"); }
    private static String orStr(JSONObject o, String a, String b, String def) {
        String x = o.optString(a, ""); if (!x.isEmpty()) return x;
        x = b == null ? "" : o.optString(b, ""); return x.isEmpty() ? def : x;
    }

    static final class Timing { long start, due, rEnd, stop; boolean hasDue, dueToday, lock, future; String push; }
    static Timing timing(JSONObject state, JSONObject task, String kind, String deadline, long now) {
        Timing w = new Timing();
        w.push = pushOf(task, kind);
        String from = orStr(task, "rfrom", "start", "09:00"), to = orStr(task, "rto", "due", "21:00"), day = dateKey(now);
        long end = midnightAfter(now) - MIN;
        boolean ev = "event".equals(task.optString("dueMode", ""));
        long evDue = ev && deadline != null && !task.optString("id", "").isEmpty() && hasDue(task, kind) ? eventEnd(state, gevHint, kind, task.optString("id"), deadline) : 0;   // no linked event that day: a task falls back to the end of the day
        long due = deadline != null && hasDue(task, kind) ? (evDue != 0 ? evDue : at(fromKey(deadline), ev || task.optString("due", "").isEmpty() ? "23:59" : task.optString("due"))) : 0;
        w.hasDue = due != 0; w.dueToday = w.hasDue && deadline.equals(day);
        w.start = "off".equals(w.push) ? at(now, "00:00") : at(now, from);
        w.rEnd = to.compareTo(from) <= 0 ? end : Math.min(end, at(now, to));
        w.stop = w.dueToday ? Math.min(Math.max(at(now, NAG_STOP), due + 30 * MIN), end) : w.rEnd;
        w.due = w.hasDue ? due : end;
        w.lock = lockOf(task) && w.dueToday;
        w.future = w.hasDue && deadline.compareTo(day) > 0;
        return w;
    }

    /** "All day" (see engine.js wholeDay). */
    static boolean wholeDay(String from, String to) { return from.equals("00:00") && (to.compareTo(from) <= 0 || to.compareTo("23:59") >= 0); }
    static List<Long> reminderTimes(JSONObject task, Item w) {
        List<Long> out = new ArrayList<>();
        if ("off".equals(w.push)) return out;
        boolean full = wholeDay(orStr(task, "rfrom", "start", "09:00"), orStr(task, "rto", "due", "21:00"));
        long night = midnightAfter(w.start), lateEnd = full ? night : w.stop, rEnd = full ? night : w.rEnd;
        if (w.began > 0) {   // a started complex task (see engine.js)
            long ev = Math.max(1, task.optInt("remind", 30)) * MIN, d0 = at(w.start, "00:00"), d1 = midnightAfter(w.start), x = w.began;
            if (x < d0) x += ((d0 - x + ev - 1) / ev) * ev;
            for (; x < d1 && out.size() < 1500; x += ev) out.add(x);
            if (w.dueToday) for (x = w.due; x < lateEnd; x += 20 * MIN) out.add(x);
            Collections.sort(out); return out;
        }
        long every = Math.max(1, task.optInt("remind", 30));
        long lastHour = w.dueToday ? w.due - 60 * MIN : Long.MAX_VALUE, end = w.dueToday ? Math.min(rEnd, w.due) : rEnd, t = w.start;
        // Every N days (N > 1): reminders only on every Nth day, counted from the day the item was last saved.
        long nd = every >= 1440 ? Math.round(every / 1440.0) : 1;
        if (nd > 1 && ((daysBetween(task.optLong("ts", 0), w.start) % nd) + nd) % nd != 0) end = t;
        while (t < end && out.size() < 1500) {
            out.add(t);
            long nt = t + (t >= lastHour ? Math.min(10, every) : every) * MIN;
            if (t < lastHour && nt > lastHour) nt = lastHour;
            t = nt;
        }
        if (w.dueToday) for (t = w.due; t < lateEnd && out.size() < 1500; t += 20 * MIN) out.add(t);
        return out;
    }

    // ---------- tasks (todos) ----------
    /** {key, first, deadline} or null. Also serves habit periods and old repeating tasks. */
    static String[] periodOf(JSONObject todo, long t) {
        String rep = todo.optString("repeat", "none"), today = dateKey(t);
        if (rep.isEmpty()) rep = "none";
        if (rep.equals("week")) {
            int wd = cal(t).get(Calendar.DAY_OF_WEEK) - 1;
            long sun = addDays(t, -wd);   // weeks run Sunday → Saturday; dueDay stays 0=Mon..6=Sun, none = Saturday
            int dd = todo.isNull("dueDay") ? 5 : todo.optInt("dueDay", 5);
            return new String[]{"W" + dateKey(sun), dateKey(sun), dateKey(addDays(sun, (dd + 1) % 7))};
        }
        if (rep.equals("month")) {
            Calendar c = cal(t);
            int last = c.getActualMaximum(Calendar.DAY_OF_MONTH);
            int dd = todo.optInt("dueDay", 0);
            int day = Math.min(dd > 0 ? dd : last, last);
            return new String[]{today.substring(0, 7), today.substring(0, 8) + "01", today.substring(0, 8) + String.format(Locale.US, "%02d", day)};
        }
        if (rep.equals("custom")) {
            JSONArray days = todo.optJSONArray("days");
            int wd = cal(t).get(Calendar.DAY_OF_WEEK) - 1;
            if (days != null && days.length() > 0) {
                boolean on = false;
                for (int i = 0; i < days.length(); i++) if (days.optInt(i, -1) == wd) on = true;
                if (!on) return null;
            }
            return new String[]{"C" + today, today, today};
        }
        if (rep.equals("days")) {
            int n = Math.max(1, todo.optInt("every", 2));
            String anchor = todo.optString("date", "");
            if (anchor.isEmpty()) anchor = todo.optString("from", today);
            if (today.compareTo(anchor) < 0) return null;
            int idx = (int) Math.floor(daysBetween(fromKey(anchor), t) / (double) n);
            long first = addDays(fromKey(anchor), idx * n);
            return new String[]{"D" + dateKey(first), dateKey(first), dateKey(addDays(first, n - 1))};
        }
        String date = todo.optString("date", "");
        if (date.isEmpty()) return null;
        return new String[]{"once", date, date};
    }

    static boolean todoActive(JSONObject t) { return t != null && !t.optBoolean("del", false) && t.optBoolean("active", true); }

    // ---------- today ----------
    static Result compute(JSONObject state, long now) {
        Result r = new Result();
        r.day = dateKey(now);
        JSONObject pause = state.optJSONObject("pause");
        r.paused = pause != null && pause.optBoolean("on", false);
        JSONObject tasks = map(state, "tasks"), todos = map(state, "todos"), comps = map(state, "comps");
        Iterator<String> keys = tasks.keys();
        while (keys.hasNext()) {
            String id = keys.next();
            JSONObject task = tasks.optJSONObject(id);
            String[] p = habitPeriod(state, task, now);
            if (p != null) push(r, state, now, id, task, "habit", compKey(id, p[0]), p[2], boxTick(state, task, id, p));
        }
        keys = todos.keys();
        while (keys.hasNext()) {
            String id = keys.next();
            JSONObject todo = todos.optJSONObject(id);
            if (!todoActive(todo)) continue;
            if (!isNone(todo.optString("repeat", "none"))) {   // old repeating task
                if (r.day.compareTo(todo.optString("from", "0000-00-00")) < 0) continue;
                String[] p = periodOf(todo, now);
                if (p != null) push(r, state, now, id, todo, "todo", compKey(id, p[0]), p[2], comps.optJSONObject(compKey(id, p[0])));
                continue;
            }
            String key = compKey(id, "once"), date = todo.optString("date", "");
            String deadline = date.isEmpty() ? null : date;
            JSONObject c = comps.optJSONObject(key);
            if (c != null && !c.optBoolean("undone", false)) {
                if (dateKey(c.optLong("ts", 0)).equals(r.day)) push(r, state, now, id, todo, "todo", key, deadline, c);
                continue;
            }
            boolean off = "off".equals(pushOf(todo, "todo"));
            if (deadline == null ? off : (deadline.compareTo(r.day) > 0 && off)) continue;
            push(r, state, now, id, todo, "todo", key, deadline, c);
        }
        Collections.sort(r.items, (a, b) -> {
            if (a.due != b.due) return a.due < b.due ? -1 : 1;
            if (a.start != b.start) return a.start < b.start ? -1 : 1;
            return a.id.compareTo(b.id);
        });
        boolean strict = strictOn(state);
        for (Item it : r.items) { if (strict && it.locked && r.lock == null) r.lock = it; if (it.done) r.done++; }
        r.total = r.items.size();
        r.notes = pendingNotes(state, now);
        r.next = nextEvent(state, r.items, now, r.paused);
        return r;
    }

    private static void push(Result r, JSONObject state, long now, String id, JSONObject task, String type, String key, String deadline, JSONObject c) {
        JSONObject snoozes = map(state, "snoozes");
        Timing w = timing(state, task, type, deadline, now);
        Item it = new Item();
        it.id = id; it.type = type; it.task = task; it.key = key; it.sKey = compKey(id, r.day);
        it.start = w.start; it.due = w.due; it.stop = w.stop; it.rEnd = w.rEnd; it.hasDue = w.hasDue; it.dueToday = w.dueToday; it.future = w.future; it.push = w.push;
        it.deadlineDay = w.hasDue ? deadline : null;
        it.done = c != null && !c.optBoolean("undone", false);
        it.doneKind = it.done ? c.optString("kind", "full") : null;
        JSONObject s = snoozes.optJSONObject(it.sKey);
        it.snoozedUntil = (s != null && s.optLong("until", 0) > now) ? s.optLong("until", 0) : 0;
        it.snoozesLeft = MAX_SNOOZES - (s != null ? s.optInt("n", 0) : 0);
        it.status = it.done ? "done" : (w.hasDue && now >= w.due) ? "late" : now < w.start ? "upcoming" : "open";
        it.locked = !r.paused && !it.done && w.lock && now >= w.due && now < w.stop && it.snoozedUntil == 0;
        if (!it.done) { Started g = startOf(state, id, now); if (g != null) it.began = g.at; }
        r.items.add(it);
    }

    static long nextEvent(JSONObject state, List<Item> items, long now, boolean paused) {
        long best = midnightAfter(now) + 1000;
        if (paused) return best;
        for (Item it : items) {
            if (it.done) continue;
            List<Long> c = reminderTimes(it.task, it);
            c.add(it.start);
            if (it.dueToday) { c.add(it.due); c.add(it.stop); }
            if (it.snoozedUntil > 0) c.add(it.snoozedUntil);
            for (long t : c) if (t > now && t < best) best = t;
        }
        JSONObject notes = map(state, "notes");
        Iterator<String> keys = notes.keys();
        while (keys.hasNext()) {
            long[] p = notePops(notes.optJSONObject(keys.next()), now);
            if (p[1] > now && p[1] < best) best = p[1];
        }
        return best;
    }

    static List<Reminder> dueReminders(JSONObject state, long from, long to) {
        List<Reminder> out = new ArrayList<>();
        Result r = compute(state, to);
        if (r.paused) return out;
        from = Math.max(from, to - 30 * MIN);
        JSONObject snoozes = map(state, "snoozes");
        for (Item it : r.items) {
            if (it.done || it.snoozedUntil > 0) continue;
            long hit = 0;
            for (long t : reminderTimes(it.task, it)) if (t > from && t <= to) hit = t;
            JSONObject s = snoozes.optJSONObject(it.sKey);
            if (s != null) { long u = s.optLong("until", 0); if (u > from && u <= to) hit = Math.max(hit, u); }
            if (hit > 0) {
                Reminder rm = new Reminder();
                rm.item = it; rm.at = hit; rm.popup = "nag".equals(it.push) || (it.dueToday && hit >= it.due);
                out.add(rm);
            }
        }
        return out;
    }

    // ---------- reminder notes ----------
    // days: weekdays (0=Sun..6=Sat) the note is active; none = every day. A window that crosses midnight belongs to the day it starts.
    static boolean dayOk(JSONObject note, long t) {
        JSONArray ds = note.optJSONArray("days");
        if (ds == null || ds.length() == 0) return true;
        int wd = cal(t).get(Calendar.DAY_OF_WEEK) - 1;
        for (int i = 0; i < ds.length(); i++) if (ds.optInt(i, -1) == wd) return true;
        return false;
    }
    static String nFrom(JSONObject note) { String f = note.optString("from", "00:00"); return f.isEmpty() ? "00:00" : f; }
    static String nTo(JSONObject note) { String t = note.optString("to", "24:00"); return t.isEmpty() ? "24:00" : t; }

    static boolean inHours(JSONObject note, long t) {
        String from = nFrom(note), to = nTo(note), x = hhmm(t);
        if (from.equals(to)) return dayOk(note, t);
        if (from.compareTo(to) < 0) return x.compareTo(from) >= 0 && x.compareTo(to) < 0 && dayOk(note, t);
        return (x.compareTo(from) >= 0 && dayOk(note, t)) || (x.compareTo(to) < 0 && dayOk(note, addDays(t, -1)));
    }
    static long nextOpen(JSONObject note, long t) {
        String from = nFrom(note), to = nTo(note), s = from.equals(to) ? "00:00" : from;
        for (int d = 0; d <= 8; d++) { long w = at(addDays(t, d), s); if (w > t && inHours(note, w)) return w; }
        return 0;
    }
    static long prevClose(JSONObject note, long t) {
        String from = nFrom(note), to = nTo(note);
        long best = 0;
        for (int d = 0; d <= 9; d++) {
            long D = addDays(t, -d);
            if (!dayOk(note, D)) continue;
            long e = from.equals(to) ? at(addDays(D, 1), "00:00") : from.compareTo(to) < 0 ? at(D, to) : at(addDays(D, 1), to);
            if (e <= t && e > best) best = e;
        }
        return best;
    }

    /** {last, next} */
    static long[] notePops(JSONObject note, long now) {
        if (note == null || note.optBoolean("del", false) || !note.optBoolean("active", true)) return new long[]{0, 0};
        long every = Math.max(1, note.optLong("every", 60)) * MIN;
        long anchor = note.has("anchor") ? note.optLong("anchor", 0) : note.optLong("ts", 0);
        if (now < anchor) return new long[]{0, anchor};
        long k = (now - anchor) / every, last = anchor + k * every, next = last + every;
        for (int j = 0; j < 500 && last >= anchor && !inHours(note, last); j++) {
            long e = prevClose(note, last);
            if (e == 0) { last = 0; break; }
            last -= Math.max(1, (last - e + 1 + every - 1) / every) * every;
        }
        if (last < anchor || !inHours(note, last)) last = 0;
        for (int i = 0; i < 500 && !inHours(note, next); i++) {
            long w = nextOpen(note, next);
            if (w == 0) { next = 0; break; }
            next += Math.max(1, (w - next + every - 1) / every) * every;
        }
        if (next != 0 && !inHours(note, next)) next = 0;
        return new long[]{last, next};
    }

    // ---------- complex tasks: a list of small tasks (mirror of engine.js; ticking them happens in the app's own page) ----------
    static JSONArray stepsOf(JSONObject task) { JSONArray s = task == null ? null : task.optJSONArray("steps"); return s != null && s.length() > 0 ? s : null; }
    private static JSONObject anyRec(JSONObject state, String id) { JSONObject r = map(state, "todos").optJSONObject(id); return r != null ? r : map(state, "tasks").optJSONObject(id); }
    private static JSONObject stepRec(JSONObject state, String key, String i) { JSONObject r = map(state, "steps").optJSONObject(key + "#" + i); return r != null && !r.optBoolean("none", false) ? r : null; }
    private static void settleSteps(JSONObject state, JSONObject inc) throws org.json.JSONException {
        java.util.Set<String> keys = new java.util.TreeSet<>();
        for (Iterator<String> it = map(inc, "steps").keys(); it.hasNext(); ) { String k = it.next(); int h = k.lastIndexOf('#'); if (h > 0) keys.add(k.substring(0, h)); }
        for (Iterator<String> it = map(inc, "comps").keys(); it.hasNext(); ) keys.add(it.next());
        for (String key : keys) {
            int a = key.lastIndexOf('@'); if (a < 0) continue;
            JSONArray s = stepsOf(anyRec(state, key.substring(0, a))); if (s == null) continue;
            if (state.optJSONObject("comps") == null) state.put("comps", new JSONObject());
            JSONObject comps = state.getJSONObject("comps"), c = comps.optJSONObject(key), last = null;
            boolean done = c != null && !c.optBoolean("undone", false), all = true, off = false;
            for (int n = 0; n < s.length(); n++) {
                JSONObject r = stepRec(state, key, s.getJSONObject(n).optString("i"));
                if (r == null) { all = false; continue; }
                if (!r.optBoolean("on", false)) { all = false; off = true; }
                if (newer(r, last)) last = r;
            }
            if (all && !done && newer(last, c)) comps.put(key, new JSONObject().put("kind", "full").put("ts", last.optLong("ts", 0)).put("by", last.optString("by", "")));
            else if (off && done) comps.put(key, new JSONObject().put("undone", true).put("ts", c.optLong("ts", 0) + 1).put("by", c.optString("by", "")));
        }
    }
    /** What a notification says about a task: its list of small tasks, or its description. key = the period's tick key. */
    static String taskText(JSONObject state, JSONObject task, String key, boolean done) {
        JSONArray s = stepsOf(task);
        if (s == null) return plainNote(task == null ? "" : task.optString("desc", "")).trim();
        // Groups (engine.js stepGroups / groupLines): a title, or an empty line, between them.
        JSONObject gr = task.optJSONObject("grps"), gg = gr == null ? null : gr.optJSONObject("g"); JSONArray gt = gr == null ? null : gr.optJSONArray("t");
        List<List<JSONObject>> by = new ArrayList<>(); for (int n = 0; n < 3; n++) by.add(new ArrayList<JSONObject>());
        for (int n = 0, cur = 0; n < s.length(); n++) { JSONObject x = s.optJSONObject(n); String i = x.optString("i"); if (gg != null && gg.has(i)) cur = Math.max(0, Math.min(2, gg.optInt(i, 0))); by.get(cur).add(x); }
        StringBuilder b = new StringBuilder(); boolean any = false, group = false;
        for (int q = 0; q < 3; q++) {
          String title = gt == null ? "" : gt.optString(q, ""); if (title.isEmpty() && by.get(q).isEmpty()) continue;
          if (!title.isEmpty()) { if (any) b.append('\n'); b.append(title); any = true; } else if (group) b.append('\n');
          group = true;
          for (JSONObject x : by.get(q)) {
            JSONObject r = stepRec(state, key, x.optString("i"));
            if (any) b.append('\n');
            any = true;
            b.append(r != null ? (r.optBoolean("on", false) ? "☑ " : "☐ ") : done ? "☑ " : "☐ ").append(x.optString("t"));
            String d = x.optString("d", ""); if (!d.isEmpty()) b.append(": ").append(d.replaceAll("\\s*\\n\\s*", " "));   // from when small tasks had a description
          }
        }
        return b.toString();
    }

    /** Note text without its Markdown marks (for notifications). */
    static String plainNote(String text) {
        StringBuilder out = new StringBuilder();
        for (String l : (text == null ? "" : text).split("\n", -1)) {
            if (out.length() > 0) out.append('\n');
            int ind = 0; while (ind < l.length() && l.charAt(ind) == '\t') { out.append("  "); ind++; }
            l = l.substring(ind);
            if (l.matches("^- \\[[xX]\\] .*")) l = "☑ " + l.substring(6);
            else if (l.startsWith("- [ ] ")) l = "☐ " + l.substring(6);
            else if (l.startsWith("- ")) l = "• " + l.substring(2);
            else if (l.startsWith("## ")) l = l.substring(3);
            else if (l.startsWith("# ")) l = l.substring(2);
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < l.length(); i++) {
                char ch = l.charAt(i);
                if (ch == '\\' && i + 1 < l.length()) { b.append(l.charAt(++i)); continue; }
                if (ch == '*') continue;
                if ((ch == '~' || ch == '+') && i + 1 < l.length() && l.charAt(i + 1) == ch) { i++; continue; }
                b.append(ch);
            }
            out.append(b);
        }
        return out.toString();
    }

    static List<Note> pendingNotes(JSONObject state, long now) {
        List<Note> out = new ArrayList<>();
        JSONObject pause = state.optJSONObject("pause");
        if (pause != null && pause.optBoolean("on", false)) return out;
        JSONObject notes = map(state, "notes"), acks = map(state, "acks");
        Iterator<String> keys = notes.keys();
        while (keys.hasNext()) {
            String id = keys.next();
            JSONObject n = notes.optJSONObject(id);
            long[] p = notePops(n, now);
            JSONObject ack = acks.optJSONObject(id);
            if (p[0] > 0 && (ack == null || ack.optLong("at", 0) < p[0])) {
                Note x = new Note(); x.id = id; x.note = n; x.since = p[0]; out.add(x);
            }
        }
        Collections.sort(out, (a, b) -> a.since != b.since ? (a.since < b.since ? -1 : 1) : a.id.compareTo(b.id));
        return out;
    }

    // ---------- restriction modes (see engine.js) ----------
    static final class Active { JSONObject mode; String modeId, src, item, event, title; long start, until; }
    static JSONObject fullLock() {
        try { return new JSONObject().put("id", "full").put("name", "Full Lock").put("emoji", "🔒").put("list", "white").put("dev", new JSONObject()); }
        catch (Exception e) { throw new RuntimeException(e); }
    }
    static JSONObject modeById(JSONObject state, String id) {
        if ("full".equals(id)) return fullLock();
        if (id == null || id.isEmpty()) return null;
        JSONObject m = map(state, "modes").optJSONObject(id);
        return m != null && !m.optBoolean("del", false) ? m : null;
    }
    /** Newest Scaffold record (with a link or a mode) per i:id / g:gid / g:series. */
    /** Did the change that wrote this event record really change this field? (No "chg" list = every field, as before.) */
    private static boolean chgHas(JSONObject e, String f) {
        JSONArray c = e.optJSONArray("chg"); if (c == null) return true;
        for (int i = 0; i < c.length(); i++) if (f.equals(c.optString(i))) return true;
        return false;
    }
    /** Series-wide entry: only the link / mode this change really set; the rest stays what the series already had. */
    private static void wideEntry(Map<String, JSONObject> ix, String key, JSONObject base, JSONObject e, String id, boolean ownL, boolean ownM) {
        if (!ownL && !ownM) return;
        try {
            JSONObject n = new JSONObject();
            if (base != null) { if (base.has("link")) n.put("link", base.get("link")); if (base.has("mode")) n.put("mode", base.get("mode")); }
            if (ownL && e.has("link")) n.put("link", e.get("link")); else if (ownL) n.remove("link");
            if (ownM && e.has("mode")) n.put("mode", e.get("mode")); else if (ownM) n.remove("mode");
            n.put("ts", e.optLong("ts", 0));
            ix.put(key, n);
        } catch (Exception ignored) {}
    }
    private static Map<String, JSONObject> modeIndex(JSONObject state) {
        Map<String, JSONObject> ix = new HashMap<>();
        ix.put("s:", state);   // for liveLink
        final JSONObject ev = map(state, "events");
        java.util.List<String> ids = new java.util.ArrayList<>(); Iterator<String> k = ev.keys(); while (k.hasNext()) ids.add(k.next());
        // oldest change first, so a later change that only touched the link doesn't undo an earlier one of the mode
        java.util.Collections.sort(ids, (x, y) -> Long.compare(ev.optJSONObject(x) == null ? 0 : ev.optJSONObject(x).optLong("ts", 0), ev.optJSONObject(y) == null ? 0 : ev.optJSONObject(y).optLong("ts", 0)));
        for (String id : ids) {
            JSONObject e = ev.optJSONObject(id);
            if (e == null || e.optBoolean("del", false) || (!e.has("link") && !e.has("mode"))) continue;
            boolean ownL = chgHas(e, "link"), ownM = chgHas(e, "mode");
            ix.put("i:" + id, e);
            String gid = e.optString("gid"), series = e.optString("series"), sc = e.optString("scope");
            if (!gid.isEmpty()) {
                ix.put("g:" + gid, e);   // for a split ("this and following") this is the new series: it has what its record has
            }
            if (!series.isEmpty() && !sc.isEmpty() && !sc.equals("one")) wideEntry(ix, "g:" + series, ix.get("g:" + series), e, id, ownL, ownM);
        }
        carrySplits(state, ix, e -> e.optJSONArray("chg") != null ? (chgHas(e, "link") || chgHas(e, "mode")) : (e.has("link") || e.has("mode")));
        return ix;
    }
    private static void ixPut(Map<String, JSONObject> ix, String k, JSONObject e) { JSONObject o = ix.get(k); if (o == null || o.optLong("ts", 0) < e.optLong("ts", 0)) ix.put(k, e); }
    private static String modeOfRec(Map<String, JSONObject> ix, JSONObject e, String id) {
        JSONObject g = groupOf(ix.get("s:"), linkOfRec(ix, e, id)); if (g != null) return g.optString("mode", "");
        if (e.has("mode") && !e.isNull("mode")) return e.optString("mode", "");
        JSONObject L = ix.get("i:" + (e.optString("virt").isEmpty() ? id : e.optString("virt")));
        if (L == null && !e.optString("gid").isEmpty()) L = ix.get("g:" + e.optString("gid"));
        if (L == null && !e.optString("series").isEmpty()) L = ix.get("g:" + e.optString("series"));
        if (L != null && L.has("mode") && !L.isNull("mode")) return L.optString("mode", "");
        return e.optString("gmode", "");   // stored on the Google event itself
    }
    private static final String[] RDAYS = {"SU", "MO", "TU", "WE", "TH", "FR", "SA"};
    /** Start times of the first occurrences of a simple repeating event (daily / weekly on days / monthly / yearly; COUNT or UNTIL). */
    /** When an event record's last occurrence ends (Long.MAX_VALUE: a repeating event with no end). Mirror of engine.js lastEnd. */
    static long lastEnd(JSONObject e) {
        long base = e == null ? 0 : e.optLong("end", e.optLong("start", 0));
        if (e == null || e.optString("rrule").isEmpty()) return base;
        java.util.regex.Matcher mm = java.util.regex.Pattern.compile("(?:^|\\n)RRULE:([^\\n]*)").matcher(e.optString("rrule"));
        if (!mm.find()) return base;
        String rule = mm.group(1);
        java.util.regex.Matcher u = java.util.regex.Pattern.compile("UNTIL=(\\d{8})(?:T(\\d{6})Z?)?").matcher(rule);
        if (u.find()) {
            try {
                String d = u.group(1), t = u.group(2);
                Calendar c = Calendar.getInstance(java.util.TimeZone.getTimeZone("UTC")); c.clear();
                c.set(Integer.parseInt(d.substring(0, 4)), Integer.parseInt(d.substring(4, 6)) - 1, Integer.parseInt(d.substring(6, 8)),
                        t == null ? 23 : Integer.parseInt(t.substring(0, 2)), t == null ? 59 : Integer.parseInt(t.substring(2, 4)), t == null ? 59 : Integer.parseInt(t.substring(4, 6)));
                return c.getTimeInMillis();
            } catch (Exception ignored) { return Long.MAX_VALUE; }
        }
        java.util.regex.Matcher cn = java.util.regex.Pattern.compile("COUNT=(\\d+)").matcher(rule);
        if (cn.find()) {
            List<Long> l = ruleStarts(e, Integer.parseInt(cn.group(1)));
            long len = e.optLong("end", e.optLong("start", 0)) - e.optLong("start", 0);
            return l.isEmpty() ? base : l.get(l.size() - 1) + len;
        }
        return Long.MAX_VALUE;
    }
    /** Start times of a repeating event without the ones taken out one by one (e.ex). Mirror of engine.js expandRule. */
    static List<Long> expandRule(JSONObject e, int max) {
        List<Long> out = ruleStarts(e, max);
        org.json.JSONArray ex = e.optJSONArray("ex");
        if (ex != null) for (int i = 0; i < ex.length(); i++) out.remove(Long.valueOf(ex.optLong(i)));
        return out;
    }
    static List<Long> ruleStarts(JSONObject e, int max) {
        List<Long> out = new ArrayList<>();
        long start = e.optLong("start", 0);
        java.util.regex.Matcher mm = java.util.regex.Pattern.compile("(?:^|\\n)RRULE:([^\\n]*)").matcher(e.optString("rrule"));
        if (!mm.find()) { out.add(start); return out; }
        Map<String, String> o = new HashMap<>();
        for (String p : mm.group(1).split(";")) { String[] kv = p.split("=", 2); o.put(kv[0], kv.length > 1 ? kv[1] : ""); }
        String freq = o.getOrDefault("FREQ", "").toLowerCase(Locale.US);
        List<Integer> days = new ArrayList<>();
        if (o.containsKey("BYDAY") && !o.get("BYDAY").isEmpty()) for (String d : o.get("BYDAY").split(",")) days.add(Arrays.asList(RDAYS).indexOf(d));
        int count = o.containsKey("COUNT") ? Integer.parseInt(o.get("COUNT")) : 0;
        String until = ""; long untilMs = 0;
        if (o.containsKey("UNTIL")) {
            String u = o.get("UNTIL");
            if (u.length() > 8) { Calendar c = Calendar.getInstance(java.util.TimeZone.getTimeZone("UTC")); c.clear(); c.set(Integer.parseInt(u.substring(0, 4)), Integer.parseInt(u.substring(4, 6)) - 1, Integer.parseInt(u.substring(6, 8)), Integer.parseInt(u.substring(9, 11)), Integer.parseInt(u.substring(11, 13)), Integer.parseInt(u.substring(13, 15))); untilMs = c.getTimeInMillis(); }
            else until = u.substring(0, 4) + "-" + u.substring(4, 6) + "-" + u.substring(6, 8);
        }
        boolean simple = Arrays.asList("daily", "weekly", "monthly", "yearly").contains(freq) && (!o.containsKey("INTERVAL") || "1".equals(o.get("INTERVAL"))) && (freq.equals("weekly") || !o.containsKey("BYDAY")) && !days.contains(-1);
        for (String key : o.keySet()) if (!Arrays.asList("FREQ", "BYDAY", "COUNT", "UNTIL", "INTERVAL", "WKST").contains(key)) simple = false;
        if (!simple) { out.add(start); return out; }
        String hm = hhmm(start); Calendar d0 = cal(start);
        boolean allDay = e.optBoolean("allDay", false);
        for (int i = 0; i < 800 && out.size() < max; i++) {
            long day = addDays(start, i); Calendar dd = cal(day); boolean ok;
            if (freq.equals("daily")) ok = true;
            else if (freq.equals("weekly")) ok = days.isEmpty() ? dd.get(Calendar.DAY_OF_WEEK) == d0.get(Calendar.DAY_OF_WEEK) : days.contains(dd.get(Calendar.DAY_OF_WEEK) - 1);
            else if (freq.equals("monthly")) ok = dd.get(Calendar.DAY_OF_MONTH) == d0.get(Calendar.DAY_OF_MONTH);
            else ok = dd.get(Calendar.DAY_OF_MONTH) == d0.get(Calendar.DAY_OF_MONTH) && dd.get(Calendar.MONTH) == d0.get(Calendar.MONTH);
            if (!ok) continue;
            long t = allDay ? at(day, "00:00") : at(day, hm);
            if (untilMs > 0 ? t > untilMs : !until.isEmpty() && dateKey(day).compareTo(until) > 0) break;
            out.add(t);
            if (count > 0 && out.size() >= count) break;
        }
        return out;
    }
    static final class ModeEvent { String id, mode, title; long start, end; }
    static List<ModeEvent> modeEvents(JSONObject state, JSONObject gev, long now) { return modeEvents(state, gev, now, -1); }
    private static boolean modeHit(long a, long b, long now, long since) { return a <= now && (since < 0 ? now < b : a > since); }
    /** since >= 0: those that started after it instead, over or not. */
    static List<ModeEvent> modeEvents(JSONObject state, JSONObject gev, long now, long since) {
        List<ModeEvent> out = new ArrayList<>();
        Map<String, JSONObject> ix = modeIndex(state);
        java.util.Set<String> mine = new java.util.HashSet<>();
        JSONObject local = map(state, "events");
        Iterator<String> k = local.keys();
        while (k.hasNext()) {
            String id = k.next(); JSONObject e = local.optJSONObject(id);
            if (e == null || (e.has("synced") && e.optLong("synced", 0) >= e.optLong("ts", 0))) continue;
            mine.add("i:" + id); if (!e.optString("gid").isEmpty()) mine.add("g:" + e.optString("gid"));
            if (e.optBoolean("del", false)) continue;
            long st = e.optLong("start", 0), len = (e.has("end") ? e.optLong("end", st) : st) - st;
            String m = modeOfRec(ix, e, id);
            if (m.isEmpty()) continue;
            List<Long> ts = !e.optString("rrule").isEmpty() && e.optString("series").isEmpty() ? expandRule(e, 400) : java.util.Collections.singletonList(st);
            for (long t : ts) if (modeHit(t, t + len, now, since)) { ModeEvent me = new ModeEvent(); me.id = id; me.start = t; me.end = t + len; me.mode = m; me.title = e.optString("title"); out.add(me); }
        }
        if (gev != null) {
            k = gev.keys();
            while (k.hasNext()) {
                String id = k.next(); JSONObject g = gev.optJSONObject(id);
                if (id.startsWith("_") || g == null || mine.contains("i:" + id) || (!g.optString("gid").isEmpty() && mine.contains("g:" + g.optString("gid")))) continue;
                long st = g.optLong("start", 0), en = g.has("end") ? g.optLong("end", st) : st;
                if (modeHit(st, en, now, since)) { String m = modeOfRec(ix, g, id); if (!m.isEmpty()) { ModeEvent me = new ModeEvent(); me.id = id; me.start = st; me.end = en; me.mode = m; me.title = g.optString("title"); out.add(me); } }
            }
        }
        return out;
    }
    // ---------- event reminders (mirror of engine.js) ----------
    static final class EvRem { String id, key, title, kind = "", ref = "", icon = "📅", auto = ""; long start, end, at; int m; boolean popup, allDay; }
    private static Map<String, JSONObject> remIndex(JSONObject state) {
        Map<String, JSONObject> ix = new HashMap<>();
        JSONObject ev = map(state, "events");
        Iterator<String> k = ev.keys();
        while (k.hasNext()) {
            String id = k.next(); JSONObject e = ev.optJSONObject(id);
            if (e == null || e.optBoolean("del", false) || e.optJSONArray("rem") == null) continue;
            boolean own = chgHas(e, "rem");
            ixPut(ix, "i:" + id, e);
            String sc = e.optString("scope");
            if (!e.optString("gid").isEmpty()) ixPut(ix, "g:" + e.optString("gid"), e);
            if (own && !e.optString("series").isEmpty() && !sc.isEmpty() && !sc.equals("one")) ixPut(ix, "g:" + e.optString("series"), e);
        }
        carrySplits(state, ix, e -> e.optJSONArray("chg") != null ? chgHas(e, "rem") : e.optJSONArray("rem") != null);
        return ix;
    }
    /** Mirror of engine.js carrySplits: a "this and following" split's new series inherits the old part's settings. */
    private static void carrySplits(JSONObject state, Map<String, JSONObject> ix, java.util.function.Predicate<JSONObject> own) {
        JSONObject ev = map(state, "events");
        boolean moved = true;
        for (int pass = 0; moved && pass < 10; pass++) {
            moved = false;
            Iterator<String> k = ev.keys();
            while (k.hasNext()) {
                JSONObject e = ev.optJSONObject(k.next());
                if (e == null || e.optBoolean("del", false) || !"following".equals(e.optString("scope"))) continue;
                String series = e.optString("series"), gid = e.optString("gid");
                if (series.isEmpty() || gid.isEmpty() || gid.equals(series) || own.test(e)) continue;
                JSONObject from = ix.get("g:" + series);
                if (from != null && !ix.containsKey("g:" + gid)) { ix.put("g:" + gid, from); moved = true; }
            }
        }
    }
    private static JSONArray remOf(Map<String, JSONObject> ix, JSONObject e, String id) {
        if (e.optJSONArray("rem") != null) return e.optJSONArray("rem");
        JSONObject L = ix.get("i:" + (e.optString("virt").isEmpty() ? id : e.optString("virt")));
        if (L == null && !e.optString("gid").isEmpty()) L = ix.get("g:" + e.optString("gid"));
        if (L == null && !e.optString("series").isEmpty()) L = ix.get("g:" + e.optString("series"));
        if (L != null) return L.optJSONArray("rem");
        return e.optJSONArray("grem");   // stored on the Google event itself
    }
    /** Mirror of engine.js startNag: "All events start with a nag" (cfg.evstart), with what was removed from single events in marks. */
    static final String NAG_FROM = "2026-12-25";
    static boolean startNagOn(JSONObject state) { JSONObject c = map(state, "cfg").optJSONObject("evstart"); return c == null || c.optBoolean("del", false) || c.optBoolean("on", true); }
    private static JSONObject mark(JSONObject state, String id) { JSONObject r = map(state, "marks").optJSONObject(id); return r == null || r.optBoolean("del", false) ? null : r; }
    private static JSONArray nstOk(JSONObject state, String series) { JSONObject r = mark(state, "nst:g:" + series); return r == null ? null : r.optJSONArray("rules"); }
    private static JSONArray nstRules(JSONObject state, String series) {
        JSONArray r = nstOk(state, series); JSONObject ev = map(state, "events"); String s = series;
        for (int n = 0; r == null && n < 10; n++) {
            String up = s.replaceAll("_R\\d{8}(T\\d{6}Z?)?$", ""), from = "";
            if (up.equals(s)) {
                Iterator<String> k = ev.keys();
                while (k.hasNext()) {
                    String id = k.next(); JSONObject e = ev.optJSONObject(id);
                    if (e == null || e.optBoolean("del", false) || !s.equals(e.optString("gid"))) continue;
                    if (!e.optString("rrule").isEmpty() && e.optString("series").isEmpty()) {
                        JSONObject o = mark(state, "nst:i:" + id); if (o == null) continue;
                        try { return new JSONArray().put(new JSONObject().put("from", 0).put("off", o.optBoolean("off", false)).put("at", o.optLong("at", 0))); } catch (Exception x) { return null; }
                    }
                    if ("following".equals(e.optString("scope")) && !e.optString("series").isEmpty() && !e.optString("series").equals(s)) { from = e.optString("series"); break; }
                }
            }
            s = !up.equals(s) ? up : from; if (s.isEmpty()) return null;
            r = nstOk(state, s);
        }
        return r;
    }
    private static boolean startNagOff(JSONObject state, JSONObject e, String id, long st) {
        JSONObject o = mark(state, "nst:i:" + (e.optString("virt").isEmpty() ? id : e.optString("virt"))), best = null;
        JSONArray rs = e.optString("series").isEmpty() ? null : nstRules(state, e.optString("series"));
        for (int i = 0; rs != null && i < rs.length(); i++) { JSONObject r = rs.optJSONObject(i); if (r != null && r.optLong("from", 0) <= st && (best == null || r.optLong("from", 0) >= best.optLong("from", 0))) best = r; }
        return best != null && best.optLong("at", 0) > (o == null ? -1 : o.optLong("at", 0)) ? best.optBoolean("off", false) : o != null && o.optBoolean("off", false);
    }
    private static boolean linkDone(JSONObject state, JSONObject lk, long t) {
        if ("todo".equals(lk.optString("k")) && isPast(map(state, "todos").optJSONObject(lk.optString("id")), lk.optString("o"))) return true;
        return doneAt(state, lk.optString("k"), lk.optString("id"), t);
    }
    static boolean startNag(JSONObject state, JSONObject e, String id, long st, JSONArray rs, boolean group) {
        if (e.optBoolean("allDay", false) || !startNagOn(state) || dateKey(st).compareTo(NAG_FROM) < 0) return false;
        for (int i = 0; rs != null && i < rs.length(); i++) { JSONObject r = rs.optJSONObject(i); if (r != null && (!group || "start".equals(r.optString("at"))) && r.optInt("m", 0) <= 0) return false; }
        JSONObject c = e.optString("cal").isEmpty() ? null : mark(state, "cal:" + e.optString("cal")); if (c != null && c.optBoolean("hidden", false)) return false;
        return !startNagOff(state, e, id, st);
    }
    private static void remAdd(List<EvRem> out, JSONObject state, Map<String, JSONObject> lx, Map<String, JSONObject> ix, String id, JSONObject e, List<Long> starts, long lo, long hi) {
        JSONObject lk = linkOfRec(lx, e, id), g = groupOf(state, lk);
        JSONArray rs = g != null ? g.optJSONArray("rem") : remOf(ix, e, id);   // linked: the task's reminders that count from the event's start
        long st0 = e.optLong("start", 0), len = (e.has("end") ? e.optLong("end", st0) : st0) - st0;
        for (long st : starts) if (st > lo && st <= hi && startNag(state, e, id, st, rs, g != null)) {   // the automatic one
            String lk0 = lk == null ? "" : lk.optString("k"); boolean task = lk0.equals("todo") || lk0.equals("habit");
            if (task && linkDone(state, lk, st)) continue;
            EvRem h = new EvRem(); h.id = id; h.start = st; h.end = st + len; h.at = st; h.popup = true; h.title = e.optString("title"); h.auto = task ? lk0 + ":" + lk.optString("id") : "event"; out.add(h);
        }
        if (rs == null) return;
        for (long st : starts) for (int i = 0; i < rs.length(); i++) {
            JSONObject r = rs.optJSONObject(i); if (r == null || (g != null && !"start".equals(r.optString("at")))) continue;
            int m = Math.max(0, r.optInt("m", 0)); long t = st - m * MIN;
            if (t > lo && t <= hi && !(g != null && doneAt(state, lk.optString("k"), lk.optString("id"), st))) { EvRem h = new EvRem(); h.id = id; h.start = st; h.end = st + len; h.at = t; h.m = m; h.popup = "nag".equals(r.optString("push")); h.title = e.optString("title"); h.allDay = e.optBoolean("allDay", false); out.add(h); }
        }
    }
    static List<EvRem> remHits(JSONObject state, JSONObject gev, long lo, long hi) {
        List<EvRem> out = new ArrayList<>();
        Map<String, JSONObject> ix = remIndex(state), lx = modeIndex(state);
        java.util.Set<String> mine = new java.util.HashSet<>();
        long gat = gev != null && gev.optJSONObject("_meta") != null ? gev.optJSONObject("_meta").optLong("at", 0) : 0;
        JSONObject local = map(state, "events");
        Iterator<String> k = local.keys();
        while (k.hasNext()) {
            String id = k.next(); JSONObject e = local.optJSONObject(id);
            if (e == null) continue;
            if (e.has("synced") && e.optLong("synced", 0) >= e.optLong("ts", 0) && (!e.has("pushed") || gat >= e.optLong("pushed", 0))) continue;
            mine.add("i:" + id); if (!e.optString("gid").isEmpty()) mine.add("g:" + e.optString("gid"));
            if (e.optBoolean("del", false)) continue;
            remAdd(out, state, lx, ix, id, e, !e.optString("rrule").isEmpty() && e.optString("series").isEmpty() ? expandRule(e, 400) : Collections.singletonList(e.optLong("start", 0)), lo, hi);
        }
        if (gev != null) {
            k = gev.keys();
            while (k.hasNext()) {
                String id = k.next(); JSONObject g = gev.optJSONObject(id);
                if (id.startsWith("_") || g == null || mine.contains("i:" + id) || (!g.optString("gid").isEmpty() && mine.contains("g:" + g.optString("gid")))) continue;
                remAdd(out, state, lx, ix, id, g, Collections.singletonList(g.optLong("start", 0)), lo, hi);
            }
        }
        return out;
    }
    // ---------- "In Advance" reminders of habits and tasks (mirror of engine.js dueOnDay / dueHits) ----------
    static JSONObject recOf(JSONObject state, String kind, String id) { return map(state, "habit".equals(kind) ? "tasks" : "todos").optJSONObject(id); }
    private static void dueHitsOf(List<EvRem> out, JSONObject state, String kind, long lo, long hi) {
        JSONObject recs = map(state, "habit".equals(kind) ? "tasks" : "todos"), comps = map(state, "comps");
        Iterator<String> k = recs.keys();
        while (k.hasNext()) {
            String id = k.next(); JSONObject t = recs.optJSONObject(id);
            if (t == null || t.optBoolean("del", false)) continue;
            JSONArray rs = t.optJSONArray("rem");
            if (rs == null || rs.length() == 0 || !hasDue(t, kind)) continue;
            boolean once = isNone(t.optString("repeat", "none"));
            for (int i = 0; i < rs.length(); i++) {
                JSONObject r = rs.optJSONObject(i); if (r == null || "start".equals(r.optString("at"))) continue;
                int m = Math.max(0, r.optInt("m", 0)); String last = dateKey(hi + m * MIN);
                for (long d = addDays(lo + m * MIN, "event".equals(t.optString("dueMode", "")) ? -1 : 0); dateKey(d).compareTo(last) <= 0; d = addDays(d, 1)) {
                    String D = dateKey(d); String[] p = null;
                    if ("habit".equals(kind)) p = habitPeriod(state, t, d);
                    else if (todoActive(t) && (once ? D.equals(t.optString("date", "")) : D.compareTo(t.optString("from", "0000-00-00")) >= 0)) p = periodOf(t, d);
                    if (p == null || !D.equals(p[2])) continue;
                    long due = timing(state, t, kind, p[2], d).due, at0 = due - m * MIN;
                    JSONObject c = "habit".equals(kind) ? boxTick(state, t, id, p) : comps.optJSONObject(compKey(id, p[0]));
                    if (at0 <= lo || at0 > hi || (c != null && !c.optBoolean("undone", false))) continue;
                    EvRem h = new EvRem(); h.id = kind + ":" + id; h.kind = kind; h.ref = id; h.start = due; h.end = due; h.at = at0; h.m = m;
                    h.icon = t.optString("emoji", "").isEmpty() ? "⏰" : t.optString("emoji"); h.popup = "nag".equals(r.optString("push")); h.title = t.optString("title"); out.add(h);
                }
            }
        }
    }
    static List<EvRem> dueHits(JSONObject state, long lo, long hi) {
        List<EvRem> out = new ArrayList<>();
        dueHitsOf(out, state, "habit", lo, hi); dueHitsOf(out, state, "todo", lo, hi);
        return out;
    }
    static List<EvRem> eventReminders(JSONObject state, JSONObject gev, long from, long to) {
        List<EvRem> out = new ArrayList<>();
        JSONObject pause = state.optJSONObject("pause");
        if (pause != null && pause.optBoolean("on", false)) return out;
        Map<String, EvRem> by = new HashMap<>();
        from = Math.max(from, to - 30 * MIN);
        List<EvRem> hits = remHits(state, gev, from, to), dh = dueHits(state, from, to);
        Map<String, Integer> rec = new HashMap<>();
        boolean autos = false; for (EvRem h : hits) if (h.auto.indexOf(':') > 0) autos = true;
        if (!dh.isEmpty() || autos) for (Reminder x : dueReminders(state, from, to)) rec.put(x.item.type + ":" + x.item.id, x.popup ? 2 : 1);
        for (EvRem h : dh) { Integer v = rec.get(h.id); if ((v == null ? 0 : v) < (h.popup ? 2 : 1)) hits.add(h); }   // the item's Recurrent reminder goes off right now too: one is enough
        if (autos) hits.removeIf(h -> { if (h.auto.indexOf(':') < 0) return false; Integer v = rec.get(h.auto); if (v != null && v == 2) return true; for (EvRem d : dh) if (d.id.equals(h.auto) && d.popup) return true; return false; });   // its task pops up by itself right now
        for (EvRem h : hits) {
            String key = h.id + "@" + h.start; EvRem o = by.get(key);
            if (o == null) { h.key = key; by.put(key, h); out.add(h); continue; }
            if (h.popup) o.popup = true;
            if (h.at > o.at) { o.at = h.at; o.m = h.m; }
        }
        Collections.sort(out, (a, b) -> a.at != b.at ? Long.compare(a.at, b.at) : a.key.compareTo(b.key));
        return out;
    }
    static long nextEventReminder(JSONObject state, JSONObject gev, long now) {
        JSONObject pause = state.optJSONObject("pause");
        if (pause != null && pause.optBoolean("on", false)) return 0;
        long best = 0;
        for (EvRem h : remHits(state, gev, now, now + DAY)) if (best == 0 || h.at < best) best = h.at;
        for (EvRem h : dueHits(state, now, now + DAY)) if (best == 0 || h.at < best) best = h.at;
        return best;
    }
    static String remLead(int m) {
        if (m == 0) return "";
        if (m % 1440 == 0) return (m / 1440) + (m == 1440 ? " day" : " days");
        if (m % 60 == 0) return (m / 60) + (m == 60 ? " hour" : " hours");
        return m + " min";
    }
    static String remWhen(EvRem h) {
        if (!h.kind.isEmpty()) return (h.m != 0 ? "Due in " + remLead(h.m) : "Due now") + " · " + hhmm(h.start);
        String span = h.allDay ? "All day" : hhmm(h.start) + "–" + hhmm(h.end);
        return (h.m != 0 ? "Starts in " + remLead(h.m) : h.allDay ? "Today" : "Starting now") + " · " + span;
    }

    static Active activeMode(JSONObject state, JSONObject gev, long now, Result r) {
        JSONObject pause = state.optJSONObject("pause");
        if (pause != null && pause.optBoolean("on", false)) return null;
        if (!strictOn(state)) return null;
        if (r == null) r = compute(state, now);
        if (r.lock != null) {
            Active a = new Active(); String lm = r.lock.task.optString("lockMode", "full");
            a.mode = modeById(state, lm.isEmpty() ? "full" : lm); if (a.mode == null) a.mode = fullLock();
            a.modeId = a.mode.optString("id", "full"); if (a.modeId.isEmpty()) a.modeId = lm;
            a.src = "lock"; a.start = r.lock.due; a.until = 0; a.item = r.lock.id; a.title = r.lock.task.optString("title");
            return a;
        }
        Active best = null;
        JSONObject mo = map(state, "cfg").optJSONObject("modeOn");
        if (mo != null && !mo.optBoolean("del", false) && !mo.optString("mode").isEmpty() && (mo.optLong("until", 0) == 0 || mo.optLong("until", 0) > now) && mo.optLong("at", 0) <= now) {
            JSONObject m = modeById(state, mo.optString("mode"));
            if (m != null) { best = new Active(); best.mode = m; best.modeId = mo.optString("mode"); best.src = "manual"; best.start = mo.optLong("at", 0); best.until = mo.optLong("until", 0); best.event = ""; best.title = ""; }
        }
        for (Started s : startModes(state, gev, now, r)) {
            JSONObject m = modeById(state, s.mode); if (m == null || (best != null && s.at <= best.start)) continue;
            best = new Active(); best.mode = m; best.modeId = s.mode; best.src = "task"; best.start = s.at; best.until = 0; best.item = s.id; best.event = ""; best.title = s.title;
        }
        for (ModeEvent e : modeEvents(state, gev, now)) {
            JSONObject m = modeById(state, e.mode); if (m == null) continue;
            boolean win = best == null || e.start > best.start || (e.start == best.start && (!"event".equals(best.src) || e.id.compareTo(best.event == null ? "" : best.event) > 0));
            if (win) { best = new Active(); best.mode = m; best.modeId = e.mode; best.src = "event"; best.start = e.start; best.until = e.end; best.event = e.id; best.title = e.title; }
        }
        return best;
    }
    /** 16:00 · midnight · Dec 25, 16:00 (engine.js: whenSay). */
    static String whenSay(long t, long now) {
        if (t == midnightAfter(now)) return "midnight";
        return (dateKey(t).equals(dateKey(now)) ? "" : dateKey(t).equals(dateKey(midnightAfter(now))) ? "tomorrow, " : new java.text.SimpleDateFormat("MMM d, ", Locale.US).format(new java.util.Date(t))) + hhmm(t);
    }
    static String whenAt(long t, long now) { String s = whenSay(t, now); int i = s.indexOf(", "); return i < 0 ? "at " + s : (s.startsWith("t") ? "" : "on ") + s.substring(0, i) + " at " + s.substring(i + 2); }
    /** What triggers the mode or lock in force (engine.js: whyMode, the first one): { icon, what and name, what ends it, all in one line }. It only explains. */
    static String[] why(JSONObject state, Active a, long now) {
        try {
            boolean ofTask = "lock".equals(a.src) || "task".equals(a.src), habit = ofTask && map(state, "tasks").optJSONObject(a.item) != null;
            String title = a.title == null ? "" : a.title.trim();
            if (ofTask) {
                JSONObject t = map(state, habit ? "tasks" : "todos").optJSONObject(a.item); boolean many = stepsOf(t) != null;
                String what = many ? habit ? "Complex habit" : "Complex task" : habit ? "Habit" : "Task", end = many ? "every small task is checked" : "it is done", em = t == null ? "" : t.optString("emoji");
                if (title.isEmpty()) title = what + " with no name";
                return new String[] { em.isEmpty() ? habit ? "🔁" : "✅" : em, what + ": " + title, "Ends when " + end,
                        what + " “" + title + "”" + ("lock".equals(a.src) ? " passed its deadline (" + whenSay(a.start, now) + ")" : ", until " + end) };
            }
            if ("event".equals(a.src)) {
                if (title.isEmpty()) title = "Event with no name";
                return new String[] { "📅", "Event: " + title, "Ends " + whenAt(a.until, now), "Event “" + title + "”, until " + whenSay(a.until, now) };
            }
            String u = a.until > 0 ? whenSay(a.until, now) : "you turn it off";
            return new String[] { "✋", "Turned on by hand", a.until > 0 ? "Ends " + whenAt(a.until, now) : "Ends when you turn it off", "Turned on by hand, until " + u };
        } catch (Exception e) { return new String[] { "🛡️", "Scaffold can’t tell what turned it on", "Stop all ends it", "Scaffold can’t tell what turned it on" }; }
    }
    private static boolean inArr(JSONArray a, String v) { if (a == null) return false; for (int i = 0; i < a.length(); i++) if (v.equals(a.optString(i))) return true; return false; }
    /** preset: this device's default unblockable apps, used until the user sets the list. */
    static boolean appBlocked(JSONObject state, Active act, String dev, String app, JSONArray preset) {
        if (act == null || app == null || app.isEmpty()) return false;
        JSONObject u = map(state, "cfg").optJSONObject("unblock"), ud = u != null && !u.optBoolean("del", false) && u.optJSONObject("dev") != null ? u.optJSONObject("dev").optJSONObject(dev) : null;
        if (inArr(ud != null ? ud.optJSONArray("apps") : preset, app)) return false;
        JSONObject md = act.mode.optJSONObject("dev"), d = md != null ? md.optJSONObject(dev) : null;
        boolean listed = d != null && inArr(d.optJSONArray("apps"), app);
        return "white".equals(act.mode.optString("list")) ? !listed : listed;
    }

    // ---------- operations ----------
    private static JSONObject one(String map, String key, JSONObject val) {
        try { JSONObject p = new JSONObject(); JSONObject m = new JSONObject(); m.put(key, val); p.put(map, m); return p; }
        catch (Exception e) { throw new RuntimeException(e); }
    }

    static String itemKey(JSONObject state, String id, long now) {
        JSONObject todo = map(state, "todos").optJSONObject(id), habit = map(state, "tasks").optJSONObject(id);
        if (todo != null) { String[] p = isNone(todo.optString("repeat", "none")) ? null : periodOf(todo, now); return compKey(id, p != null ? p[0] : "once"); }
        String[] hp = schedPeriod(habit, now);
        return compKey(id, hp != null ? hp[0] : dateKey(now));
    }

    static JSONObject opComplete(JSONObject state, String id, String kind, String by, long now) {
        try { JSONObject c = new JSONObject(); c.put("kind", kind == null ? "full" : kind); c.put("ts", now); c.put("by", by); return one("comps", itemKey(state, id, now), c); }
        catch (Exception e) { throw new RuntimeException(e); }
    }

    static JSONObject opSnooze(JSONObject state, String id, String by, long now) {
        try {
            String key = compKey(id, dateKey(now));
            JSONObject s = map(state, "snoozes").optJSONObject(key);
            int n = s != null ? s.optInt("n", 0) : 0;
            if (n >= MAX_SNOOZES) return null;
            JSONObject v = new JSONObject(); v.put("n", n + 1); v.put("until", now + SNOOZE_MIN * MIN); v.put("ts", now); v.put("by", by);
            return one("snoozes", key, v);
        } catch (Exception e) { throw new RuntimeException(e); }
    }

    static JSONObject opPause(boolean on, String by, long now) {
        try {
            JSONObject ev = new JSONObject(); ev.put("type", on ? "stop" : "resume"); ev.put("ts", now); ev.put("by", by);
            JSONObject p = one("log", Long.toString(now, 36) + UUID.randomUUID().toString().substring(0, 6), ev);
            JSONObject pause = new JSONObject(); pause.put("on", on); pause.put("ts", now); pause.put("by", by);
            p.put("pause", pause);
            return p;
        } catch (Exception e) { throw new RuntimeException(e); }
    }

    static JSONObject opAck(String noteId, String by, long now) {
        try { JSONObject a = new JSONObject(); a.put("at", now); a.put("ts", now); a.put("by", by); return one("acks", noteId, a); }
        catch (Exception e) { throw new RuntimeException(e); }
    }

    // ---- sync helpers ----
    static List<JSONObject> chunks(JSONObject patch) {
        final int maxRaw = 2600;
        List<JSONObject> out = new ArrayList<>();
        try {
            JSONObject cur = new JSONObject();
            int size = 2;
            JSONObject pause = patch.optJSONObject("pause");
            if (pause != null) { cur.put("pause", pause); size += pause.toString().length() + 10; }
            for (String m : MAPS) {
                JSONObject src = patch.optJSONObject(m);
                if (src == null) continue;
                Iterator<String> it = src.keys();
                while (it.hasNext()) {
                    String k = it.next();
                    JSONObject v = src.optJSONObject(k);
                    if (v == null) continue;
                    int len = v.toString().length() + k.length() + 8;
                    if (size + len > maxRaw && size > 2) { out.add(cur); cur = new JSONObject(); size = 2; }
                    JSONObject dst = cur.optJSONObject(m);
                    if (dst == null) { dst = new JSONObject(); cur.put(m, dst); }
                    dst.put(k, v);
                    size += len + m.length();
                }
            }
            if (cur.length() > 0) out.add(cur);
        } catch (Exception e) { throw new RuntimeException(e); }
        return out;
    }

    static JSONObject snapshot(JSONObject state, long now) {
        try {
            JSONObject s = new JSONObject(state.toString());
            String cut = dateKey(now - 40L * DAY);
            JSONObject comps = s.optJSONObject("comps");
            if (comps != null) {
                List<String> drop = new ArrayList<>();
                Iterator<String> it = comps.keys();
                while (it.hasNext()) { String k = it.next(); String[] p = k.split("@"); if (p.length > 1 && p[1].matches("\\d{4}-\\d\\d-\\d\\d") && p[1].compareTo(cut) < 0) drop.add(k); }
                for (String k : drop) comps.remove(k);
            }
            JSONObject st = s.optJSONObject("steps");
            if (st != null) {
                List<String> drop = new ArrayList<>();
                Iterator<String> it = st.keys();
                while (it.hasNext()) {
                    String k = it.next(); String[] p = k.split("@"); String d = p.length > 1 ? p[1].split("#")[0] : "";
                    if (d.matches("\\d{4}-\\d\\d-\\d\\d") ? d.compareTo(cut) < 0 : !d.equals("once") && st.getJSONObject(k).optLong("ts", 0) < now - 400L * DAY) drop.add(k);
                }
                for (String k : drop) st.remove(k);
            }
            JSONObject sn = s.optJSONObject("snoozes");
            if (sn != null) {
                List<String> drop = new ArrayList<>();
                Iterator<String> it = sn.keys();
                while (it.hasNext()) { String k = it.next(); String[] p = k.split("@"); if (p.length > 1 && p[1].compareTo(cut) < 0) drop.add(k); }
                for (String k : drop) sn.remove(k);
            }
            JSONObject ev = s.optJSONObject("events");
            if (ev != null) {
                List<String> drop = new ArrayList<>();
                Iterator<String> it = ev.keys();
                while (it.hasNext()) { String k = it.next(); JSONObject e = ev.optJSONObject(k); if (lastEnd(e) < now - 40L * DAY || isPulledCopy(e, now)) drop.add(k); }
                for (String k : drop) ev.remove(k);
            }
            return s;
        } catch (Exception e) { throw new RuntimeException(e); }
    }

    /** An old copy of a Google event (or a deletion Google already has): every device pulls Google itself now. */
    static boolean isPulledCopy(JSONObject e, long now) {
        if (e == null || e.optString("gid").isEmpty() || !e.has("synced") || e.has("link") || e.has("mode") || e.has("rem")) return false;
        String sc = e.optString("scope");   // a "this and following" / "all events" record says how a series was split: its links depend on it
        if (!e.optString("series").isEmpty() && !sc.isEmpty() && !sc.equals("one")) return false;
        long ts = e.optLong("ts", 0);
        return e.optLong("synced", 0) >= ts && ts < now - 3600_000L;
    }
    static int dropPulledCopies(JSONObject state, long now) {
        JSONObject ev = state.optJSONObject("events");
        if (ev == null) return 0;
        List<String> drop = new ArrayList<>();
        Iterator<String> it = ev.keys();
        while (it.hasNext()) { String k = it.next(); if (isPulledCopy(ev.optJSONObject(k), now)) drop.add(k); }
        for (String k : drop) ev.remove(k);
        return drop.size();
    }

    /** Runs the shared fixture (tests/fixture-out.json) and returns mismatches; empty string = all good. */
    static String selfTest(String fixtureJson) {
        StringBuilder bad = new StringBuilder();
        try {
            JSONObject fx = new JSONObject(fixtureJson);
            JSONObject state = fx.getJSONObject("state");
            JSONArray cases = fx.getJSONArray("cases");
            for (int i = 0; i < cases.length(); i++) {
                JSONObject c = cases.getJSONObject(i);
                long now = c.getLong("now");
                Result r = compute(state, now);
                String lock = r.lock == null ? "null" : r.lock.id;
                String expLock = c.isNull("lock") ? "null" : c.getString("lock");
                String rem = join(remStrings(state, now)), exp = join(c.getJSONArray("rem"));
                List<String> ns = new ArrayList<>(), ks = new ArrayList<>();
                for (Note n : r.notes) ns.add(n.id + ":" + n.since);
                for (Item it : r.items) ks.add(it.key + ":" + it.status);
                List<String> pops = new ArrayList<>();
                JSONObject nm = map(state, "notes");
                List<String> nids = new ArrayList<>();
                Iterator<String> it2 = nm.keys();
                while (it2.hasNext()) nids.add(it2.next());
                Collections.sort(nids);
                for (String id : nids) { long[] p = notePops(nm.optJSONObject(id), now); pops.add(id + ":" + p[0] + ":" + p[1]); }
                String popS = join(pops), expPops = c.has("pops") ? join(c.getJSONArray("pops")) : popS;
                if (!popS.equals(expPops)) bad.append("case ").append(i).append(": pops ").append(popS).append('/').append(expPops).append('\n');
                JSONObject gevF = state.optJSONObject("gev"), ms = fx.optJSONObject("modeState");
                String md = modeStr(activeMode(state, gevF, now, r)), md2 = ms == null ? "" : modeStr(activeMode(ms, ms.optJSONObject("gev"), now, null));
                if (c.has("mode") && !md.equals(c.getString("mode"))) bad.append("case ").append(i).append(": mode ").append(md).append('/').append(c.getString("mode")).append('\n');
                if (c.has("mode2") && !md2.equals(c.getString("mode2"))) bad.append("case ").append(i).append(": mode2 ").append(md2).append('/').append(c.getString("mode2")).append('\n');
                if (c.has("why")) {
                    Active a1 = activeMode(state, gevF, now, r), a2 = ms == null ? null : activeMode(ms, ms.optJSONObject("gev"), now, null);
                    String y1 = a1 == null ? "" : why(state, a1, now)[3], y2 = a2 == null ? "" : why(ms, a2, now)[3];
                    if (!y1.equals(c.getString("why")) || !y2.equals(c.getString("why2"))) bad.append("case ").append(i).append(": why ").append(y1).append('/').append(c.getString("why")).append(" | ").append(y2).append('/').append(c.getString("why2")).append('\n');
                }
                if (c.has("erem")) { List<String> er = new ArrayList<>(); for (EvRem h : eventReminders(state, gevF, now - 60000, now)) er.add(h.key + ":" + h.popup + ":" + h.m); String ers = join(er), expE = join(c.getJSONArray("erem")); if (!ers.equals(expE)) bad.append("case ").append(i).append(": erem ").append(ers).append('/').append(expE).append('\n'); }
                if (c.has("enext") && nextEventReminder(state, gevF, now) != c.getLong("enext")) bad.append("case ").append(i).append(": enext ").append(nextEventReminder(state, gevF, now)).append('/').append(c.getLong("enext")).append('\n');
                if (c.has("snext") && nextStart(state, gevF, now) != c.getLong("snext")) bad.append("case ").append(i).append(": snext ").append(nextStart(state, gevF, now)).append('/').append(c.getLong("snext")).append('\n');
                if (c.has("snew")) { StringBuilder sn = new StringBuilder(); for (Reminder x : newStarts(r, state, new JSONObject())) sn.append(x.item.id).append(':').append(x.at).append(':').append(x.popup).append(','); if (!sn.toString().equals(c.getString("snew"))) bad.append("case ").append(i).append(": snew ").append(sn).append('/').append(c.getString("snew")).append('\n'); }
                String notes = join(ns), expNotes = join(c.getJSONArray("notes")), itemKeys = join(ks), expKeys = join(c.getJSONArray("keys"));
                if (!lock.equals(expLock) || r.next != c.getLong("next") || r.done != c.getInt("done") || r.total != c.getInt("total")
                        || !rem.equals(exp) || !notes.equals(expNotes) || !itemKeys.equals(expKeys))
                    bad.append("case ").append(i).append(": lock ").append(lock).append('/').append(expLock)
                            .append(" next ").append(r.next).append('/').append(c.getLong("next"))
                            .append(" rem ").append(rem).append('/').append(exp)
                            .append(" notes ").append(notes).append('/').append(expNotes)
                            .append(" items ").append(itemKeys).append('/').append(expKeys).append('\n');
            }
            JSONObject nf = fx.optJSONObject("nag");   // "All events start with a nag"
            if (nf != null) {
                JSONObject st = nf.getJSONObject("state"); JSONArray cs = nf.getJSONArray("cases");
                for (int i = 0; i < cs.length(); i++) {
                    JSONObject c = cs.getJSONObject(i); long now = c.getLong("now"); merge(st, c.getJSONObject("patch")); JSONObject gv = st.optJSONObject("gev");
                    List<String> er = new ArrayList<>(); for (EvRem h : eventReminders(st, gv, now - 60000, now)) er.add(h.key + ":" + h.popup + ":" + h.m);
                    String got = join(er), want = join(c.getJSONArray("erem")); if (!got.equals(want)) bad.append("nag ").append(i).append(' ').append(got).append(" / ").append(want).append('\n');
                    if (nextEventReminder(st, gv, now) != c.getLong("enext")) bad.append("nag ").append(i).append(" next ").append(nextEventReminder(st, gv, now)).append(" / ").append(c.getLong("enext")).append('\n');
                }
            }
            JSONObject sf = fx.optJSONObject("steps");
            if (sf != null) {
                JSONObject st = sf.getJSONObject("state"); JSONArray ps = sf.getJSONArray("patches"), ex = sf.getJSONArray("exp");
                for (int i = 0; i < ps.length(); i++) merge(st, ps.getJSONObject(i));
                for (int i = 0; i < ex.length(); i++) {
                    String id = ex.getString(i).split("\\|")[0], k = id + "@once"; JSONObject c = map(st, "comps").optJSONObject(k); boolean d = c != null && !c.optBoolean("undone", false);
                    String got = id + "|" + d + "|" + (c == null ? "" : c.optLong("ts") + c.optString("by")) + "|" + taskText(st, anyRec(st, id), k, d);
                    if (!got.equals(ex.getString(i))) bad.append("steps ").append(got).append(" / ").append(ex.getString(i)).append('\n');
                }
            }
        } catch (Exception e) { bad.append("error ").append(e); }
        return bad.toString();
    }

    private static String modeStr(Active a) { return a == null ? "none" : a.modeId + ":" + a.src + ":" + a.start + ":" + a.until; }

    private static List<String> remStrings(JSONObject state, long now) {
        List<String> out = new ArrayList<>();
        for (Reminder x : dueReminders(state, now - 60000, now)) out.add(x.item.id + ":" + x.popup);
        return out;
    }

    private static String join(List<String> l) { StringBuilder sb = new StringBuilder(); for (String s : l) sb.append(s).append(','); return sb.toString(); }

    private static String join(JSONArray a) { StringBuilder sb = new StringBuilder(); for (int i = 0; i < a.length(); i++) sb.append(a.optString(i)).append(','); return sb.toString(); }
}
