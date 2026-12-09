package com.scaffold.app;

import android.app.NotificationManager;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;

/** What the shared UI can ask the phone to do. Same method names as the desktop and browser bridges. */
public class Bridge {
    private final MainActivity a;
    Bridge(MainActivity a) { this.a = a; }

    @JavascriptInterface public String platform() { return "android"; }
    @JavascriptInterface public String getState() { return Store.stateJson(a); }
    /** Changes when the state (or Google's copy) changes: lets the interface skip fetching 2 MB again. */
    @JavascriptInterface public String rev() { return Store.rev(a); }

    @JavascriptInterface public String getLaunch() {
        try { JSONObject o = new JSONObject(); o.put("mode", a.mode); o.put("task", a.task); return o.toString(); } catch (Exception e) { return "{}"; }
    }

    @JavascriptInterface public String getLocal() {
        try {
            JSONObject o = new JSONObject();
            o.put("platform", "android");
            o.put("deviceId", Store.deviceId(a));
            o.put("deviceName", Store.get(a, "deviceName", "Phone"));
            o.put("hw", Store.hw(a));
            o.put("syncCode", Store.get(a, "syncCode", ""));
            o.put("celebrate", !"off".equals(Store.get(a, "celebrate", "")));
            JSONObject sync = new JSONObject(); sync.put("status", Sync.status); o.put("sync", sync);
            long ends = Store.getLong(a, "timerEnds", 0);
            if (ends > System.currentTimeMillis()) {
                JSONObject t = new JSONObject();
                t.put("taskId", Store.get(a, "timerTask", "")); t.put("endsAt", ends); t.put("minutes", Store.getLong(a, "timerMinutes", 20));
                o.put("timer", t);
            } else o.put("timer", JSONObject.NULL);
            JSONObject p = new JSONObject();
            NotificationManager nm = a.getSystemService(NotificationManager.class);
            p.put("notifications", nm.areNotificationsEnabled());
            p.put("usage", Blocker.usageOn(a));
            p.put("overlay", Blocker.overlayOn(a));
            p.put("exactAlarm", Build.VERSION.SDK_INT < 31 || a.getSystemService(android.app.AlarmManager.class).canScheduleExactAlarms());
            p.put("fullScreen", Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent());
            p.put("battery", a.getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(a.getPackageName()));
            p.put("grayscale", Enforcer.canGrey(a));
            p.put("installs", Build.VERSION.SDK_INT < 26 || a.getPackageManager().canRequestPackageInstalls());
            o.put("perms", p);
            o.put("version", Updater.version(a));
            String gs = Store.get(a, "gsign", "");
            JSONObject g = new JSONObject();
            if ("busy".equals(gs)) g.put("busy", true); else if ("dead".equals(gs)) g.put("dead", true); else if (!gs.isEmpty()) g.put("err", gs);
            o.put("gsign", g);
            String cs = Store.get(a, "calStatus", "");
            if (!cs.isEmpty() && GAuth.rec(a) != null) o.put("cal", new JSONObject().put("status", cs));
            JSONObject up = new JSONObject(); up.put("status", Store.get(a, "updStatus", "")); up.put("checked", Math.max(Store.getLong(a, "updChecked", 0), Store.getLong(a, "updAt", 0))); up.put("running", Updater.running()); o.put("update", up);
            return o.toString();
        } catch (Exception e) { return "{}"; }
    }

    /** "Sign in with Google": signin / cancel / signout (see GAuth). */
    @JavascriptInterface public void google(String what) {
        if ("signin".equals(what)) GAuth.signIn(a.getApplicationContext());
        else if ("cancel".equals(what)) { GAuth.cancel(); GAuth.status(a, ""); }
        else if ("signout".equals(what)) GAuth.signOut(a);
    }
    /** Network for the WebView's shared/gbridge.js (when the phone sends Scaffold's edits to Google). Answers through
     *  window.__gdone(id, status, text). kind "token" = a Google access key (text), "http" = a request. */
    @JavascriptInterface public void gnet(final String id, final String kind, final String method, final String url, final String body) {
        new Thread(() -> {
            int st; String text;
            try {
                if ("token".equals(kind)) { if ("expire".equals(method)) GAuth.expire(); st = 200; text = GAuth.token(a); }
                else if (!url.startsWith("https://www.googleapis.com/calendar/v3/")) { st = 403; text = ""; }
                else { Object[] r = GAuth.http(method, url, "application/json", "Bearer " + GAuth.token(a), body == null || body.isEmpty() ? null : body); st = (int) r[0]; text = (String) r[1]; }
            } catch (Exception e) { st = 599; text = String.valueOf(e.getMessage()); }
            final String js = "window.__gdone && window.__gdone(" + JSONObject.quote(id) + "," + st + "," + JSONObject.quote(text) + ")";
            a.runOnUiThread(() -> { if (a.web != null) a.web.evaluateJavascript(js, null); });
        }).start();
    }
    /** This device's copy of Google Calendar, after the WebView synced it. */
    @JavascriptInterface public void setGev(String json) {
        try { if (json == null || !json.startsWith("{") || !json.endsWith("}")) throw new IllegalArgumentException(); Store.prefs(a).edit().putString("gev", json).apply(); Store.put(a, "calStatus", "synced " + new java.text.SimpleDateFormat("HH:mm", java.util.Locale.US).format(new java.util.Date())); MainActivity.notifyState(); } catch (Exception ignored) {}
    }

    @JavascriptInterface public void apply(String patch) {
        try { Store.apply(a, new JSONObject(patch), true); } catch (Exception ignored) {}
    }

    @JavascriptInterface public void startTimer(String id, int minutes) {
        Store.put(a, "timerTask", id);
        Store.putLong(a, "timerMinutes", minutes);
        Store.putLong(a, "timerEnds", System.currentTimeMillis() + minutes * 60000L);
        Notif.cancelTask(a, id);
        Store.onChanged(a);
    }

    @JavascriptInterface public void stopTimer() { Store.putLong(a, "timerEnds", 0); Store.onChanged(a); }

    @JavascriptInterface public void setLocal(String k, String json) {
        try {
            Object v = new JSONArray("[" + json + "]").get(0);
            if ("syncCode".equals(k)) { Store.put(a, "syncCode", String.valueOf(v)); Store.put(a, "since", ""); Sync.start(a); }
            else if ("deviceName".equals(k)) Store.put(a, "deviceName", String.valueOf(v));
            else if ("celebrate".equals(k)) Store.put(a, "celebrate", Boolean.FALSE.equals(v) ? "off" : "on");
            else if ("deviceId".equals(k) && String.valueOf(v).matches("(phone|tab)-[0-9a-z]+")) { Store.put(a, "deviceId", String.valueOf(v)); Store.heartbeat(a); }
            MainActivity.notifyState();
        } catch (Exception ignored) {}
    }

    @JavascriptInterface public void celebrate() { Notif.celebrate(a); }

    @JavascriptInterface public void openDialer() {
        try { a.startActivity(new Intent(Intent.ACTION_DIAL)); } catch (Exception e) { a.runOnUiThread(() -> Toast.makeText(a, "No phone app found", Toast.LENGTH_SHORT).show()); }
    }

    @JavascriptInterface public void openApp(String pkg) {
        Intent i = a.getPackageManager().getLaunchIntentForPackage(pkg);
        if (i != null) a.startActivity(i); else a.runOnUiThread(() -> Toast.makeText(a, "App not found", Toast.LENGTH_SHORT).show());
    }

    @JavascriptInterface public void openWhatsApp() {
        PackageManager pm = a.getPackageManager();
        for (String pkg : new String[]{"com.whatsapp", "com.whatsapp.w4b"}) {
            Intent i = pm.getLaunchIntentForPackage(pkg);
            if (i != null) { a.startActivity(i); return; }
        }
        a.runOnUiThread(() -> Toast.makeText(a, "WhatsApp is not installed", Toast.LENGTH_SHORT).show());
    }

    @JavascriptInterface public void closeWindow() {
        a.runOnUiThread(() -> { if ("remind".equals(a.mode) || "evremind".equals(a.mode) || "block".equals(a.mode) || "note".equals(a.mode)) a.finish(); else a.moveTaskToBack(true); });
    }

    /** A pop-up or note was left alone for a minute: it closes (the screen can turn off) and its notification stays.
     *  Waiting notes aren't brought back over other apps until their next round. */
    @JavascriptInterface public void popupTimeout() {
        a.runOnUiThread(() -> {
            StringBuilder sb = new StringBuilder(",");
            for (Engine.Note n : Store.now(a).notes) sb.append(n.id).append('@').append(n.since).append(',');
            Store.put(a, "noteHidden", sb.toString());
            Blocker.recheck(a);
            if ("main".equals(a.mode)) a.moveTaskToBack(true); else a.finish();
        });
    }

    @JavascriptInterface public void openPermission(String name) {
        Uri pkg = Uri.parse("package:" + a.getPackageName());
        Intent i;
        switch (name) {
            case "usage": i = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS); break;
            case "overlay": i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, pkg); break;
            case "notifications": i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, a.getPackageName()); break;
            case "exactAlarm": i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg); break;
            case "fullScreen": i = Build.VERSION.SDK_INT >= 34 ? new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg) : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg); break;
            case "battery": i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg); break;
            case "installs": i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, pkg); break;
            default: i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg);
        }
        try { a.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
        catch (Exception e) { a.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
    }

    /** An app's icon as a PNG data URL (for the lock screen's app picker). "" if it can't be read. */
    @JavascriptInterface public String appIcon(String pkg) {
        try {
            android.graphics.drawable.Drawable d = a.getPackageManager().getApplicationIcon(pkg);
            int n = 96;
            android.graphics.Bitmap b = android.graphics.Bitmap.createBitmap(n, n, android.graphics.Bitmap.Config.ARGB_8888);
            android.graphics.Canvas cv = new android.graphics.Canvas(b);
            d.setBounds(0, 0, n, n); d.draw(cv);
            java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
            b.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, o);
            return "data:image/png;base64," + android.util.Base64.encodeToString(o.toByteArray(), android.util.Base64.NO_WRAP);
        } catch (Exception e) { return ""; }
    }

    @JavascriptInterface public String listApps() {
        PackageManager pm = a.getPackageManager();
        List<ResolveInfo> ris = pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0);
        List<String[]> apps = new ArrayList<>();
        HashSet<String> seen = new HashSet<>();
        for (ResolveInfo ri : ris) {
            String p = ri.activityInfo.packageName;
            if (p.equals(a.getPackageName()) || Enforcer.ALWAYS.contains(p) || !seen.add(p)) continue;
            apps.add(new String[]{p, String.valueOf(ri.loadLabel(pm))});
        }
        Collections.sort(apps, (x, y) -> x[1].compareToIgnoreCase(y[1]));
        JSONArray out = new JSONArray();
        try { for (String[] x : apps) { JSONObject o = new JSONObject(); o.put("pkg", x[0]); o.put("label", x[1]); out.put(o); } } catch (Exception ignored) {}
        return out.toString();
    }

    @JavascriptInterface public void test(String k) {
        if ("remind".equals(k)) Notif.testReminder(a);
        if ("update".equals(k)) Updater.maybeCheck(a, true);
        if ("install".equals(k)) UpdateReceiver.openConfirm(a);
    }
}
