package com.scaffold.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import org.json.JSONObject;

import java.util.List;

/** Handles alarms (reminders, lock start), notification buttons and boot. */
public class AlarmReceiver extends BroadcastReceiver {
    static final String TICK = "com.scaffold.app.TICK", DONE = "com.scaffold.app.DONE", SNOOZE = "com.scaffold.app.SNOOZE",
            STOP = "com.scaffold.app.STOP", RESUME = "com.scaffold.app.RESUME", ACK = "com.scaffold.app.ACK";

    @Override public void onReceive(Context ctx, Intent intent) {
        Context c = ctx.getApplicationContext();
        String a = intent.getAction() == null ? TICK : intent.getAction();
        String task = intent.getStringExtra("task");
        String me = Store.deviceId(c);
        long now = System.currentTimeMillis();
        switch (a) {
            case DONE: {
                JSONObject p;
                synchronized (Store.class) { p = Engine.opComplete(Store.state(c), task, "full", me, now); }
                Store.apply(c, p, true);
                Notif.celebrate(c);
                Notif.cancelTask(c, task);
                break;
            }
            case ACK:
                Store.apply(c, Engine.opAck(task, me, now), true);
                break;
            case SNOOZE: {
                JSONObject p;
                synchronized (Store.class) { p = Engine.opSnooze(Store.state(c), task, me, now); }
                if (p != null) Store.apply(c, p, true);
                Notif.cancelTask(c, task);
                break;
            }
            case STOP:
                Store.apply(c, Engine.opPause(true, me, now), true);
                break;
            case RESUME:
                Store.apply(c, Engine.opPause(false, me, now), true);
                break;
            default:
                tick(c, now);
        }
        CoreService.start(c);
    }

    private static final Object FIRE = new Object();   // the alarm and the news from other devices come on different threads: never twice
    private static final java.util.concurrent.ExecutorService bg = java.util.concurrent.Executors.newSingleThreadExecutor();
    private static final java.util.concurrent.atomic.AtomicBoolean queued = new java.util.concurrent.atomic.AtomicBoolean();

    /** Something changed (here, on another device or on Google): what is due shows now, instead of waiting for the next alarm
     *  (user, 2026-12-24: a task started on the computer didn't pop up on the phone). */
    static void changed(Context ctx) {
        final Context c = ctx.getApplicationContext();
        if (!queued.compareAndSet(false, true)) return;
        android.os.PowerManager.WakeLock w = null;
        try { w = c.getSystemService(android.os.PowerManager.class).newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "scaffold:changed"); w.acquire(15000); } catch (Exception ignored) {}
        final android.os.PowerManager.WakeLock wl = w;
        bg.execute(() -> {
            queued.set(false);
            try { fire(c, false); Scheduler.reschedule(c); } catch (Exception ignored) {}
            finally { try { if (wl != null && wl.isHeld()) wl.release(); } catch (Exception ignored) {} }
        });
    }

    /** Shows what is due since the last look. alarm: it is the alarm's turn; else only what is new, unless that alarm is late. */
    private static void fire(Context c, boolean alarm) {
        synchronized (FIRE) {
            long now = System.currentTimeMillis(), last = Store.getLong(c, "lastCheck", now - 60000), lastEv = Store.getLong(c, "lastCheckEv", now - 60000);
            boolean first = !Store.prefs(c).contains("starts");
            if (!alarm && Store.getLong(c, "nextAt", 0) > now) { last = Math.max(last, now - 30000); lastEv = Math.max(lastEv, now - 30000); }
            JSONObject seen; try { seen = new JSONObject(Store.get(c, "starts", "{}")); } catch (Exception e) { seen = new JSONObject(); }
            JSONObject next = new JSONObject();
            List<Engine.Reminder> rem;
            List<Engine.EvRem> erem;
            Engine.Result r;
            synchronized (Store.class) {
                JSONObject st = Store.state(c);
                r = Engine.compute(st, now); rem = Engine.dueReminders(st, last, now); erem = Engine.eventReminders(st, Store.gev(c), lastEv, now);
                if (first) for (Engine.Item it : r.items) if (it.began > 0 && it.began <= last) try { seen.put(it.id, it.began); } catch (Exception ignored) {}   // the update itself must not show old ones
                java.util.Set<String> have = new java.util.HashSet<>(); for (Engine.Reminder x : rem) have.add(x.item.id);
                for (Engine.Reminder x : Engine.newStarts(r, st, seen)) if (!have.contains(x.item.id)) rem.add(x);
            }
            java.util.Set<String> on = new java.util.HashSet<>();
            for (Engine.Item it : r.items) if (it.began > 0) { on.add(it.id); try { next.put(it.id, r.paused ? seen.optLong(it.id, 0) : it.began); } catch (Exception ignored) {} }
            java.util.Iterator<String> k = seen.keys();
            while (k.hasNext()) { String id = k.next(); if (!on.contains(id)) Notif.cancelTask(c, id); }   // stopped or finished somewhere
            Store.prefs(c).edit().putString("starts", next.toString()).putLong("lastCheck", now).putLong("lastCheckEv", now).apply();
            for (Engine.Reminder x : rem) {
                Notif.reminder(c, x.item, x.popup);
                if (x.popup && r.lock == null) Blocker.showPopup(c, x.item.id);
            }
            for (Engine.EvRem h : erem) {
                Notif.eventReminder(c, h);
                if (h.popup && r.lock == null) Blocker.showPopup(c, h.key, "evremind");
            }
        }
    }

    static void tick(Context c, long now) {
        fire(c, true);
        Engine.Result r = Store.now(c);
        // reminder notes: keep them on screen until dismissed
        if (Notif.notes(c, r.notes)) Blocker.showNote(c);
        Sync.retry(c);
        Sync.snapshot(c, false);
        Updater.maybeCheck(c, false);
        Store.onChanged(c);
    }

    // ---- scheduling ----
    static void schedule(Context c, long at) {
        Store.putLong(c, "nextAt", at);
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent pi = PendingIntent.getBroadcast(c, 10, new Intent(c, AlarmReceiver.class).setAction(TICK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        // safety net: wake up at least every 15 minutes
        PendingIntent hb = PendingIntent.getBroadcast(c, 11, new Intent(c, AlarmReceiver.class).setAction(TICK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        am.setInexactRepeating(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + 15 * 60000, 15 * 60000, hb);
    }
}
