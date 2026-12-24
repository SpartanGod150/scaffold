package com.scaffold.app;

import android.content.Context;

/** Sets the next alarm: the next reminder, lock change or midnight, whichever comes first. */
public final class Scheduler {
    static void reschedule(Context c) {
        long next = Store.now(c).next, now = System.currentTimeMillis(), ev, st;
        synchronized (Store.class) { ev = Engine.nextEventReminder(Store.state(c), Store.gev(c), now); st = Engine.nextStart(Store.state(c), Store.gev(c), now); }
        if (ev > 0 && ev < next) next = ev;
        if (st > 0 && st < next) next = st;   // an event starts a complex task: this device rings by itself, no news needed
        AlarmReceiver.schedule(c, Math.max(next, System.currentTimeMillis() + 1000));
    }
}
