package com.scaffold.app;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.security.MessageDigest;

/** Reading Google Calendar in the background with "Sign in with Google": the "pull" request of shared/gbridge.js, in Java,
 *  so Sync.pullCalendar gets the same reply as from the old script. (Edits to Google go through the WebView's
 *  shared/gbridge.js when the phone is the device that sends them.) */
final class GApi {
    private static final String API = "https://www.googleapis.com/calendar/v3";
    private static final int V = 3;

    private static JSONObject get(Context c, String path, String query) throws Exception {
        boolean refreshed = false; int waits = 0; long[] backoff = { 600, 1800, 4500 };
        while (true) {
            Object[] r = GAuth.http("GET", API + path + (query.isEmpty() ? "" : "?" + query), null, "Bearer " + GAuth.token(c), null);
            int rc = (int) r[0];
            if (rc == 401 && !refreshed) { refreshed = true; GAuth.expire(); continue; }
            // A short hiccup from Google (too many requests, a 5xx) is tried again a few times.
            if ((rc == 429 || rc >= 500) && waits < backoff.length) { Thread.sleep(backoff[waits++]); continue; }
            if (rc != 200) throw new Exception("Google " + rc);
            return new JSONObject((String) r[1]);
        }
    }
    private static String enc(String s) throws Exception { return URLEncoder.encode(s, "UTF-8").replace("+", "%20"); }
    private static String iso(long ms) { java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.US); f.setTimeZone(java.util.TimeZone.getTimeZone("UTC")); return f.format(new java.util.Date(ms)); }
    private static long parseIso(String s) {
        try { return java.time.OffsetDateTime.parse(s).toInstant().toEpochMilli(); } catch (Exception e) { try { return java.time.Instant.parse(s).toEpochMilli(); } catch (Exception e2) { return 0; } }
    }
    private static long localMidnight(String day) { return Engine.at(Engine.fromKey(day), "00:00"); }

    private static JSONArray pages(Context c, String path, String query) throws Exception {
        JSONArray out = new JSONArray(); String tok = null;
        do {
            JSONObject r = get(c, path, query + (tok == null ? "" : "&pageToken=" + enc(tok)));
            JSONArray it = r.optJSONArray("items");
            for (int i = 0; it != null && i < it.length(); i++) out.put(it.get(i));
            tok = r.optString("nextPageToken", null); if (tok != null && tok.isEmpty()) tok = null;
        } while (tok != null);
        return out;
    }

    static JSONObject pull(Context c, JSONObject req) throws Exception {
        JSONArray raw = pages(c, "/users/me/calendarList", "maxResults=250"), cs = new JSONArray();
        for (int i = 0; i < raw.length(); i++) {
            JSONObject x = raw.getJSONObject(i); String role = x.optString("accessRole");
            cs.put(new JSONObject().put("id", x.optString("id")).put("name", x.optString("summaryOverride", x.optString("summary"))).put("color", x.optString("backgroundColor"))
                    .put("primary", x.optBoolean("primary")).put("ro", !("owner".equals(role) || "writer".equals(role))).put("owner", "owner".equals(role)));
        }
        String sig = sig(cs.toString());
        long now = System.currentTimeMillis();
        if (req.optLong("since", 0) > 0 && sig.equals(req.optString("sig"))) {
            // The margin is wide so that a computer clock a few minutes off from Google's doesn't hide an edit made in Google Calendar.
            final String upd = enc(iso(req.optLong("since") - 20 * 60000L));
            List<Callable<JSONObject>> checks = new ArrayList<>();
            for (int i = 0; i < cs.length(); i++) { final String id = cs.getJSONObject(i).optString("id"); checks.add(() -> { try { return get(c, "/calendars/" + enc(id) + "/events", "updatedMin=" + upd + "&showDeleted=true&maxResults=1&fields=items(id)"); } catch (Exception e) { return new JSONObject(); } }); }
            boolean changed = false;
            for (JSONObject r : all(checks)) { JSONArray it = r.optJSONArray("items"); if (it != null && it.length() > 0) changed = true; }
            if (!changed) return new JSONObject().put("v", V).put("same", true).put("now", now);
        }
        JSONObject pal = new JSONObject(), ec = get(c, "/colors", "").optJSONObject("event");
        if (ec != null) { java.util.Iterator<String> k = ec.keys(); while (k.hasNext()) { String id = k.next(); pal.put(id, ec.getJSONObject(id).optString("background")); } }
        JSONArray events = new JSONArray(); JSONObject rules = new JSONObject();
        String range = "timeMin=" + enc(iso(req.optLong("from"))) + "&timeMax=" + enc(iso(req.optLong("to"))) + "&maxResults=2500";
        // Every calendar's two listings are read at the same time (one after another took several times longer).
        // Custom event colors (Google's "labels"): read with the label too; if Google answers 400, again without, for a while.
        boolean useLab = labelsBad == 0 || System.currentTimeMillis() - labelsBad > 30 * 60000L;
        // A calendar that can't be read (its owner took the sharing away, Google refuses it) is left out and named in "failed"; the
        // others still come through. Only when none can be read is the round an error.
        final java.util.Set<String> failed = java.util.Collections.synchronizedSet(new java.util.LinkedHashSet<String>());
        List<JSONArray> got;
        try { got = all(reads(c, cs, range, useLab, failed)); }
        catch (Exception e) {
            if (!useLab || !String.valueOf(e.getMessage()).contains("400")) throw e;
            labelsBad = System.currentTimeMillis(); failed.clear(); got = all(reads(c, cs, range, false, failed));
        }
        if (cs.length() > 0 && failed.size() >= cs.length()) throw new Exception("Google can't be read for any calendar");
        for (int i = 0; i < cs.length(); i++) {
            JSONObject cal = cs.getJSONObject(i);
            JSONArray evs = got.get(i * 2);
            JSONObject labels = null;   // this calendar's labels, read once if one of its events has one
            for (int j = 0; j < evs.length(); j++) {
                JSONObject ev = evs.getJSONObject(j); if ("cancelled".equals(ev.optString("status"))) continue;
                JSONObject cv = conv(ev, cal.optString("id"));
                String lab = ev.optString("eventLabelId", "");
                if (!lab.isEmpty()) {
                    if (labels == null) {
                        labels = new JSONObject();
                        try {
                            JSONObject cr = get(c, "/calendars/" + enc(cal.optString("id")), ""), lp = cr.optJSONObject("labelProperties");
                            JSONArray ls = lp == null ? null : lp.optJSONArray("eventLabels");
                            for (int k = 0; ls != null && k < ls.length(); k++) labels.put(ls.getJSONObject(k).optString("id"), ls.getJSONObject(k).optString("backgroundColor").toLowerCase());
                        } catch (Exception ignored) {}
                    }
                    String hex = labels.optString(lab, ""); if (!hex.isEmpty()) cv.put("color", hex);
                }
                events.put(cv);
            }
            JSONArray ser = got.get(i * 2 + 1);
            for (int j = 0; j < ser.length(); j++) {
                JSONObject ev = ser.getJSONObject(j); JSONArray rec = ev.optJSONArray("recurrence");
                if (rec == null) continue;
                StringBuilder sb = new StringBuilder(); for (int k = 0; k < rec.length(); k++) { if (k > 0) sb.append('\n'); sb.append(rec.optString(k)); }
                rules.put(ev.optString("id"), sb.toString());
            }
        }
        return new JSONObject().put("v", V).put("events", events).put("cals", cs).put("colors", pal).put("rules", rules).put("sig", sig).put("now", now)
                .put("failed", new JSONArray(failed)).put("from", req.optLong("from")).put("to", req.optLong("to"));
    }

    private static volatile long labelsBad = 0;
    private static List<Callable<JSONArray>> reads(Context c, JSONArray cs, String range, boolean lab, java.util.Set<String> failed) throws Exception {
        List<Callable<JSONArray>> reads = new ArrayList<>();
        for (int i = 0; i < cs.length(); i++) {
            final String calId = cs.getJSONObject(i).optString("id");
            final String path = "/calendars/" + enc(calId) + "/events";
            final String f1 = "nextPageToken,items(id,status,summary,description,start,end,colorId,recurringEventId,originalStartTime,updated,extendedProperties" + (lab ? ",eventLabelId" : "") + ")";
            reads.add(() -> quiet(failed, calId, lab, () -> pages(c, path, range + "&singleEvents=true" + (lab ? "&eventLabelVersion=1" : "") + "&fields=" + enc(f1))));
            reads.add(() -> quiet(failed, calId, lab, () -> pages(c, path, range + "&singleEvents=false&fields=" + enc("nextPageToken,items(id,recurrence)"))));
        }
        return reads;
    }
    /** One calendar's listing; if Google refuses it (other than the label feature answering 400) the calendar is noted as failed and gives nothing. */
    private static JSONArray quiet(java.util.Set<String> failed, String calId, boolean lab, Callable<JSONArray> job) throws Exception {
        try { return job.call(); }
        catch (Exception e) {
            if (lab && String.valueOf(e.getMessage()).contains("400")) throw e;
            failed.add(calId); return new JSONArray();
        }
    }

    /** Runs the reads at once (up to 6 at a time) and returns their answers in order; the first failure is thrown. */
    private static <T> List<T> all(List<Callable<T>> jobs) throws Exception {
        ExecutorService ex = Executors.newFixedThreadPool(Math.max(1, Math.min(6, jobs.size())));
        try {
            List<T> out = new ArrayList<>();
            for (Future<T> f : ex.invokeAll(jobs)) {
                try { out.add(f.get()); } catch (ExecutionException e) { throw e.getCause() instanceof Exception ? (Exception) e.getCause() : e; }
            }
            return out;
        } finally { ex.shutdownNow(); }
    }

    private static JSONObject conv(JSONObject ev, String cal) throws Exception {
        JSONObject st = ev.optJSONObject("start"), en = ev.optJSONObject("end"), os = ev.optJSONObject("originalStartTime");
        boolean allDay = st != null && st.has("date");
        JSONObject ext = ev.optJSONObject("extendedProperties"), pr = ext == null ? null : ext.optJSONObject("private");
        Object ostart = "";
        if (os != null) ostart = os.has("date") ? os.optString("date") : (Object) parseIso(os.optString("dateTime"));
        return new JSONObject().put("gid", ev.optString("id")).put("cal", cal).put("title", ev.optString("summary", "(no title)")).put("desc", ev.optString("description", ""))
                .put("allDay", allDay).put("sd", allDay ? st.optString("date") : "").put("ed", allDay ? en.optString("date") : "")
                .put("start", allDay ? localMidnight(st.optString("date")) : parseIso(st.optString("dateTime")))
                .put("end", allDay ? localMidnight(en.optString("date")) : parseIso(en.optString("dateTime")))
                .put("rec", ev.has("recurringEventId")).put("series", ev.optString("recurringEventId", "")).put("ostart", ostart)
                .put("color", ev.optString("colorId", "")).put("upd", parseIso(ev.optString("updated"))).put("sid", pr == null ? "" : pr.optString("scaffoldId", ""))
                .put("lk", pr == null ? "" : pr.optString("scaffoldLink", "")).put("md", pr == null ? "" : pr.optString("scaffoldMode", "")).put("rm", pr == null ? "" : pr.optString("scaffoldRem", ""));
    }

    // "Did the calendar list change?" Only compared with this device's own last answer, so any stable hash will do.
    private static String sig(String s) {
        try { byte[] d = MessageDigest.getInstance("MD5").digest(s.getBytes("UTF-8")); StringBuilder sb = new StringBuilder(); for (byte b : d) sb.append(String.format("%02x", b)); return sb.toString(); }
        catch (Exception e) { return String.valueOf(s.hashCode()); }
    }
}
