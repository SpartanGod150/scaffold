package com.scaffold.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public final class Notif {
    static final String CH_STATUS = "status", CH_REMIND = "remind", CH_URGENT = "popups";   // was "urgent" (alarm sound); Android can't change a channel's sound, so it has a new id
    static final int ID_STATUS = 1;

    static void channels(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel s = new NotificationChannel(CH_STATUS, "Status (always on)", NotificationManager.IMPORTANCE_LOW);
        s.setShowBadge(false);
        NotificationChannel r = new NotificationChannel(CH_REMIND, "Reminders", NotificationManager.IMPORTANCE_HIGH);
        r.enableVibration(true);
        r.setVibrationPattern(new long[]{0, 300, 200, 300});
        NotificationChannel u = new NotificationChannel(CH_URGENT, "Pop-ups and notes", NotificationManager.IMPORTANCE_HIGH);
        u.enableVibration(true);
        u.setVibrationPattern(new long[]{0, 600, 250, 600, 250, 600});
        u.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        nm.deleteNotificationChannel("urgent");   // the old one, with the alarm sound
        nm.createNotificationChannel(s);
        nm.createNotificationChannel(r);
        nm.createNotificationChannel(u);
    }

    // A short buzz when something is marked done (user, 2026-12-07). Off when the device's "celebrate" setting is off.
    static void celebrate(Context c) {
        try {
            if ("off".equals(Store.get(c, "celebrate", ""))) return;
            Vibrator v = (Vibrator) c.getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            long[] pat = {0, 45, 70, 45, 70, 140};
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(pat, -1)); else v.vibrate(pat, -1);
        } catch (Exception ignored) {}
    }

    static String hm(long t) { return new SimpleDateFormat("HH:mm", Locale.US).format(new Date(t)); }

    static PendingIntent action(Context c, String action, String taskId, int req) {
        Intent i = new Intent(c, AlarmReceiver.class).setAction(action).putExtra("task", taskId);
        return PendingIntent.getBroadcast(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent open(Context c, String mode, String taskId, int req) {
        Intent i = new Intent(c, MainActivity.class).putExtra("notif", true).putExtra("mode", mode).putExtra("task", taskId)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static Notification status(Context c) {
        Engine.Result r = Store.now(c);
        String title, text;
        if (r.paused) { title = "Scaffold is OFF on all devices"; text = "Tap Resume to turn it back on."; }
        else if (r.lock != null) { title = "🔒 Locked: " + r.lock.task.optString("title"); Engine.Active a = Store.mode(c); text = (a == null ? "" : Engine.why(Store.state(c), a, System.currentTimeMillis())[3] + ". ") + "Do it to unlock your devices."; }
        else {
            Engine.Item next = null;
            for (Engine.Item it : r.items) if (!it.done) { next = it; break; }
            title = r.done + " of " + r.total + " done today";
            text = next == null ? (r.total > 0 ? "All done 🎉" : "Nothing scheduled today") : "Next: " + next.task.optString("emoji") + " " + next.task.optString("title") + " by " + hm(next.due);
            Engine.Active a = Store.mode(c);   // a mode is on: what triggers it comes first
            if (a != null) { String[] w = Engine.why(Store.state(c), a, System.currentTimeMillis()); text = title + " · " + text; title = "🛡️ " + a.mode.optString("name") + " Mode: " + w[3]; }
        }
        Notification.Builder b = new Notification.Builder(c, CH_STATUS)
                .setSmallIcon(R.drawable.ic_stat).setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
                .setOngoing(true).setShowWhen(false).setContentIntent(open(c, "main", "", 1));
        if (r.paused) b.addAction(new Notification.Action.Builder(null, "▶ Resume", action(c, AlarmReceiver.RESUME, "", 2)).build());
        else b.addAction(new Notification.Action.Builder(null, "⛔ Stop all devices", action(c, AlarmReceiver.STOP, "", 3)).build());
        return b.build();
    }

    static void reminder(Context c, Engine.Item it, boolean popup) {
        String when = !it.hasDue ? "Reminder" : "late".equals(it.status) ? "Late · deadline was " + (it.dueToday ? "" : it.deadlineDay + " ") + hm(it.due)
                : it.future ? "Due " + it.deadlineDay + " " + hm(it.due) : "Due " + hm(it.due);
        if (Engine.strictOn(Store.state(c)) && Engine.lockOf(it.task) && it.dueToday && !"late".equals(it.status)) when += " · devices lock at " + hm(it.due);
        int id = 1000 + Math.abs(it.id.hashCode() % 100000);
        Notification.Builder b = new Notification.Builder(c, popup ? CH_URGENT : CH_REMIND)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle(it.task.optString("emoji") + " " + it.task.optString("title"))
                .setContentText(when)
                .setCategory(Notification.CATEGORY_REMINDER)
                .setAutoCancel(true)
                .setContentIntent(open(c, "remind", it.id, id));
        String desc = Engine.taskText(Store.state(c), it.task, it.key, it.done).trim();
        if (!desc.isEmpty()) b.setContentText(desc).setStyle(new Notification.BigTextStyle().bigText(desc + "\n" + when));
        if (Engine.stepsOf(it.task) != null) b.addAction(new Notification.Action.Builder(null, "☑ Open list", open(c, "remind", it.id, id + 2)).build());   // only the list can finish it
        else b.addAction(new Notification.Action.Builder(null, "✓ Done", action(c, AlarmReceiver.DONE, it.id, id + 2)).build());
        if (it.snoozesLeft > 0) b.addAction(new Notification.Action.Builder(null, "⏸ " + Engine.SNOOZE_MIN + " min", action(c, AlarmReceiver.SNOOZE, it.id, id + 3)).build());
        if (popup) b.setFullScreenIntent(open(c, "remind", it.id, id + 4), true);
        c.getSystemService(NotificationManager.class).notify(id, b.build());
    }

    /** An event reminder, or an In Advance reminder of a habit / task: a notification (Nudge), or a full-screen one that opens the pop-up (Nag). */
    static void eventReminder(Context c, Engine.EvRem h) {
        int id = 400000 + Math.abs(h.key.hashCode() % 100000);
        String when = Engine.remWhen(h), desc = "";
        boolean item = !h.kind.isEmpty();   // an In Advance reminder of a habit / task
        JSONObject e = item ? Engine.recOf(Store.state(c), h.kind, h.ref) : Store.state(c).optJSONObject("events") != null ? Store.state(c).optJSONObject("events").optJSONObject(h.id) : null;
        if (e == null && !item) e = Store.gev(c).optJSONObject(h.id);
        if (item && Engine.stepsOf(e) != null) desc = Engine.taskText(Store.state(c), e, Engine.itemKey(Store.state(c), h.ref, h.start), false);
        else if (e != null) desc = Engine.plainNote(e.optString("desc", "").replaceAll("<[^>]+>", " ")).trim();
        String shared = item || e == null ? null : Engine.groupText(Store.state(c), e, h.id, h.start); if (shared != null) desc = shared;   // linked to a task: its description or list
        Notification.Builder b = new Notification.Builder(c, h.popup ? CH_URGENT : CH_REMIND)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle(h.icon + " " + h.title)
                .setContentText(when)
                .setCategory(item ? Notification.CATEGORY_REMINDER : Notification.CATEGORY_EVENT)
                .setAutoCancel(true)
                .setContentIntent(h.popup || item ? open(c, "evremind", h.key, id) : open(c, "main", "", id));
        if (!desc.isEmpty()) b.setStyle(new Notification.BigTextStyle().bigText(when + "\n" + desc));
        if (h.popup) b.setFullScreenIntent(open(c, "evremind", h.key, id + 1), true);
        c.getSystemService(NotificationManager.class).notify(id, b.build());
    }

    static void testReminder(Context c) {
        Engine.Result r = Store.now(c);
        Engine.Item it = null;
        for (Engine.Item x : r.items) if (!x.done) { it = x; break; }
        if (it == null) { simple(c, "🧪 Test reminder", "Notifications work. Add a task to test pop-ups."); return; }
        reminder(c, it, true);
        if (r.lock == null) Blocker.showPopup(c, it.id);
    }

    /** One ongoing, full-screen notification per waiting note; cleared once dismissed anywhere. */
    /** Returns true when a note just popped (so the caller can bring it on screen). */
    static boolean notes(Context c, java.util.List<Engine.Note> notes) {
        boolean anyFresh = false;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        java.util.Set<Integer> live = new java.util.HashSet<>();
        for (Engine.Note n : notes) {
            int id = 300000 + Math.abs(n.id.hashCode() % 100000);
            live.add(id);
            String shown = Store.get(c, "noteShown_" + n.id, "");
            boolean fresh = !shown.equals(String.valueOf(n.since));
            Notification.Builder b = new Notification.Builder(c, CH_URGENT)
                    .setSmallIcon(R.drawable.ic_stat).setContentTitle("📌 " + firstLine(n.note.optString("title").trim().isEmpty() ? n.note.optString("text") : n.note.optString("title").trim()))
                    .setContentText("Note · tap to read and dismiss").setOngoing(true).setOnlyAlertOnce(!fresh)
                    .setCategory(Notification.CATEGORY_REMINDER).setContentIntent(open(c, "note", n.id, id))
                    .setFullScreenIntent(open(c, "note", n.id, id + 1), true);
            nm.notify(id, b.build());
            if (fresh) { Store.put(c, "noteShown_" + n.id, String.valueOf(n.since)); anyFresh = true; }
        }
        String prev = Store.get(c, "noteIds", "");
        for (String s : prev.split(",")) { if (s.isEmpty()) continue; int id = Integer.parseInt(s); if (!live.contains(id)) nm.cancel(id); }
        StringBuilder sb = new StringBuilder();
        for (int id : live) sb.append(id).append(',');
        Store.put(c, "noteIds", sb.toString());
        return anyFresh;
    }

    static String firstLine(String s) { String l = Engine.plainNote(s).split("\n")[0]; return l.length() > 60 ? l.substring(0, 60) + "…" : l; }

    static void simple(Context c, String title, String text) {
        c.getSystemService(NotificationManager.class).notify((int) (System.currentTimeMillis() % 100000) + 200000,
                new Notification.Builder(c, CH_REMIND).setSmallIcon(R.drawable.ic_stat).setContentTitle(title).setContentText(text).setAutoCancel(true).setContentIntent(open(c, "main", "", 4)).build());
    }

    static void cancelTask(Context c, String taskId) {
        c.getSystemService(NotificationManager.class).cancel(1000 + Math.abs(taskId.hashCode() % 100000));
    }
}
