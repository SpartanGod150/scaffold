package com.scaffold.app;

import android.content.Context;

/** Sets the next alarm: the next reminder, lock change or midnight, whichever comes first. */
public final class Scheduler {
    static void reschedule(Context c) {
        long next = Store.now(c).next;
        long ev = Engine.nextEventReminder(Store.state(c), Store.gev(c), System.currentTimeMillis());
        if (ev > 0 && ev < next) next = ev;
        AlarmReceiver.schedule(c, Math.max(next, System.currentTimeMillis() + 1000));
    }
}
