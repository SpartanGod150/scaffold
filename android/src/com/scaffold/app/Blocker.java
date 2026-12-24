package com.scaffold.app;

import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.Process;
import android.provider.Settings;

/** The app blocker, without Accessibility (bank apps refuse to run while a sideloaded app holds that permission).
 *  "Usage access" tells which app is in front; "Display over other apps" lets Scaffold bring its lock screen,
 *  notes and pop-ups to the front from the background. Runs inside CoreService. Allowed apps are never touched. */
final class Blocker {
    static volatile String lastPkg = "";
    private static Context app;
    private static final Handler loop = new Handler(Looper.getMainLooper());
    private static boolean running;
    private static long lastQuery, lastLaunch, actAt;
    private static Engine.Active act;
    private static boolean note, once;
    private static String told = "";

    private static final Runnable tick = new Runnable() { @Override public void run() { long d = step(); loop.postDelayed(this, d); } };

    static void start(Context c) {
        app = c.getApplicationContext();
        if (running) return;
        running = true;
        Enforcer.forgetDynamic();
        loop.post(tick);
    }

    static boolean usageOn(Context c) {
        try {
            AppOpsManager ao = c.getSystemService(AppOpsManager.class);
            int m = Build.VERSION.SDK_INT >= 29
                    ? ao.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.getPackageName())
                    : ao.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.getPackageName());
            if (m == AppOpsManager.MODE_DEFAULT) return c.checkSelfPermission("android.permission.PACKAGE_USAGE_STATS") == android.content.pm.PackageManager.PERMISSION_GRANTED;
            return m == AppOpsManager.MODE_ALLOWED;
        } catch (Exception e) { return false; }
    }

    static boolean overlayOn(Context c) { return Settings.canDrawOverlays(c); }

    /** One check. Returns the delay until the next one: fast while a lock, mode or note is on, slow otherwise. */
    private static long step() {
        Context c = app;
        if (c == null) return 2000;
        long now = System.currentTimeMillis();
        try {
            if (now - actAt > 2000) { refresh(c); actAt = now; }
            if (act == null && !note) { lastQuery = 0; return 2000; }
            if (!c.getSystemService(PowerManager.class).isInteractive()) return 1000;
            String pkg = foreground(c, now);
            if (pkg != null) lastPkg = pkg;
            watch(c);
        } catch (Exception ignored) {}
        return 500;
    }

    private static void refresh(Context c) {
        note = false;   // a note whose pop-up timed out (popupTimeout) isn't brought back until its next round
        String hidden = Store.get(c, "noteHidden", "");
        for (Engine.Note n : Store.now(c).notes) if (!hidden.contains("," + n.id + "@" + n.since + ",")) note = true;
        act = Store.mode(c);
        String k = act == null ? "" : act.modeId + act.src + act.start + act.until + act.title;   // the status notification says what is on
        if (!k.equals(told)) { told = k; CoreService.refresh(c); }
    }

    /** The app in front, from the system's own app-switch log (null = no switch since the last look). */
    private static String foreground(Context c, long now) {
        if (!usageOn(c)) return null;
        UsageStatsManager um = c.getSystemService(UsageStatsManager.class);
        long from = lastQuery == 0 ? now - 3600000 : lastQuery - 2000;
        lastQuery = now;
        UsageEvents ev = um.queryEvents(from, now + 1000);
        if (ev == null) return null;
        UsageEvents.Event e = new UsageEvents.Event();
        String fg = null; long fgAt = 0;
        while (ev.hasNextEvent()) {
            ev.getNextEvent(e);
            if (e.getEventType() == UsageEvents.Event.MOVE_TO_FOREGROUND && e.getTimeStamp() >= fgAt) { fg = e.getPackageName(); fgAt = e.getTimeStamp(); }
        }
        return fg;
    }

    private static void watch(Context c) {
        if (MainActivity.resumed) { once = false; return; }
        String pkg = lastPkg;
        boolean stale = pkg.isEmpty() || pkg.equals(c.getPackageName());   // we think Scaffold is in front, but it isn't
        if (stale && !note && (act == null || !"lock".equals(act.src))) return;
        // Without usage access the app in front is unknown: cover the screen once when the lock starts, then leave
        // calls, WhatsApp and the rest reachable (instead of covering them again every second).
        if (stale && !usageOn(c)) { if (!once) return; once = false; }
        check(c, stale ? "" : pkg);
    }

    private static void check(Context c, String pkg) {
        if (!note && act == null) return;
        if (pkg.equals(c.getPackageName()) || (act != null ? Enforcer.allowed(c, pkg, act) : Enforcer.ALWAYS.contains(pkg))) return;
        long now = System.currentTimeMillis();
        if (now - lastLaunch < 800) return;
        lastLaunch = now;
        if (!note && !"lock".equals(act.src)) {   // a mode: the app just closes (back to the home screen) until the mode ends
            if (pkg.isEmpty() || Enforcer.isHome(c, pkg)) return;
            launch(c, new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME));
            String label = pkg;
            try { label = c.getPackageManager().getApplicationLabel(c.getPackageManager().getApplicationInfo(pkg, 0)).toString(); } catch (Exception ignored) {}
card(c, label, act);
            return;
        }
        launch(c, new Intent(c, MainActivity.class).putExtra("mode", note ? "note" : "block"));
    }

    private static android.view.View shown;
    /** "Instagram is blocked", with what triggers the mode as the big line (user, 2026-12-24): a card on top for a few seconds. A tap closes it. */
    private static void card(Context c, String label, Engine.Active a) {
        String mode = a.mode.optString("name", "a") + " Mode"; String[] w = Engine.why(Store.state(c), a, System.currentTimeMillis());
        try {
            android.view.WindowManager wm = c.getSystemService(android.view.WindowManager.class);
            if (shown != null) { try { wm.removeView(shown); } catch (Exception ignored) {} shown = null; }
            float d = c.getResources().getDisplayMetrics().density; int p = Math.round(14 * d);
            int col = 0xFFFF7A90; try { col = android.graphics.Color.parseColor(a.mode.optString("color", "#ff7a90")); } catch (Exception ignored) {}
            android.widget.LinearLayout box = new android.widget.LinearLayout(c); box.setGravity(android.view.Gravity.CENTER_VERTICAL); box.setPadding(p, p, p, p);
            android.graphics.drawable.GradientDrawable bg = new android.graphics.drawable.GradientDrawable(); bg.setColor(0xFF1C2030); bg.setCornerRadius(16 * d); bg.setStroke(Math.round(2 * d), col); box.setBackground(bg);
            box.addView(line(c, w[0], 30, 0xFFFFFFFF, false, 1));
            android.widget.LinearLayout t = new android.widget.LinearLayout(c); t.setOrientation(android.widget.LinearLayout.VERTICAL); t.setPadding(p, 0, 0, 0);
            t.addView(line(c, label + " is blocked · " + mode, 14, 0xFFFFB3C0, false, 2)); t.addView(line(c, w[1], 19, 0xFFEEF0F7, true, 3)); t.addView(line(c, w[2], 14, 0xFFB9C0D6, false, 1));
            box.addView(t);
            android.view.WindowManager.LayoutParams lp = new android.view.WindowManager.LayoutParams(Math.min(c.getResources().getDisplayMetrics().widthPixels - 2 * p, Math.round(460 * d)), android.view.WindowManager.LayoutParams.WRAP_CONTENT,
                    android.view.WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, android.view.WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | android.view.WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL, android.graphics.PixelFormat.TRANSLUCENT);
            lp.gravity = android.view.Gravity.TOP | android.view.Gravity.CENTER_HORIZONTAL; lp.y = Math.round(40 * d);
            Runnable gone = () -> { if (shown == box) { shown = null; try { wm.removeView(box); } catch (Exception ignored) {} } };
            box.setOnClickListener(v -> gone.run());
            wm.addView(box, lp); shown = box; loop.postDelayed(gone, 6000);
        } catch (Exception e) { android.widget.Toast.makeText(c, label + " is blocked · " + mode + "\n" + w[3], android.widget.Toast.LENGTH_LONG).show(); }
    }
    private static android.widget.TextView line(Context c, String s, int sp, int color, boolean bold, int max) {
        android.widget.TextView v = new android.widget.TextView(c); v.setText(s); v.setTextSize(sp); v.setTextColor(color); v.setMaxLines(max); v.setEllipsize(android.text.TextUtils.TruncateAt.END);
        if (bold) v.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        return v;
    }

    /** Starting a screen from the background is allowed once "Display over other apps" is on. */
    private static boolean launch(Context c, Intent i) {
        if (c == null || !overlayOn(c)) return false;
        try { c.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP)); return true; }
        catch (Exception e) { return false; }
    }

    /** A lock or mode just started (or the state changed): look again right away. */
    static void recheck(Context c) {
        if (app == null) app = c.getApplicationContext();
        loop.post(() -> { actAt = 0; lastLaunch = 0; once = true; step(); });
    }

    /** A reminder note is waiting: bring it to the front. Callers pass their context: after a restart an alarm can
     *  arrive before CoreService (and so the blocker) is running. */
    static void showNote(Context c) { Context a = c.getApplicationContext(); launch(a, new Intent(a, MainActivity.class).putExtra("mode", "note")); }

    static boolean showPopup(Context c, String taskId) { return showPopup(c, taskId, "remind"); }
    static boolean showPopup(Context c, String taskId, String mode) {
        Context a = c.getApplicationContext();
        return launch(a, new Intent(a, MainActivity.class).putExtra("mode", mode).putExtra("task", taskId));
    }

    /** Any screen from the background (the update's Install dialog). */
    static boolean open(Context c, Intent i) { return launch(c.getApplicationContext(), i); }
}
