package app.lastfeather;

import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;

/**
 * A Wi-Fi of this phone's own for the people around the table, with no internet
 * behind it. Other phones, iPhones too, join it like any other Wi-Fi. It does not
 * need the mobile network, so it is also there for flight mode.
 *
 * There are two ways to make one, and phones differ in what they allow:
 *
 *  - LocalOnly, from Android 8: a hotspot that Android makes for an app. Android 9
 *    ignores the request in flight mode, without a word; the versions before and
 *    after it do not mind (as their source says, up to Android 16).
 *  - Direct: a Wi-Fi Direct group. It is older, and needs the phone's Wi-Fi on.
 *
 * If the first brings nothing within a few seconds, the second gets its turn.
 */
final class Hotspot {
    interface Told {
        void wifi(String name, String password);
        /** why is null when it simply ended. */
        void noWifi(String why);
    }
    interface Way {
        void open(Context app);
        void close();
    }

    private static final long PATIENCE = 9000;

    private final Context app;
    private final Told told;
    private final Handler clock = new Handler(Looper.getMainLooper());
    private final Runnable late = new Runnable() { @Override public void run() { failed(way, null, true); } };
    private Way way;
    private boolean up, closed;
    private String why; // what was wrong the first time

    Hotspot(Context c, Told told) { app = c.getApplicationContext(); this.told = told; }

    void open() {
        if (Build.VERSION.SDK_INT < 26 || Build.VERSION.SDK_INT == 28 && flightMode()) begin(new Direct(this));
        else begin(new LocalOnly(this));
    }

    private boolean flightMode() { return Settings.Global.getInt(app.getContentResolver(), Settings.Global.AIRPLANE_MODE_ON, 0) != 0; }

    private void begin(Way w) {
        way = w;
        clock.postDelayed(late, PATIENCE);
        try { w.open(app); } catch (RuntimeException e) { failed(w, null, true); }
    }

    /** From a way: it works. */
    void started(Way w, String name, String password) {
        if (closed || w != way) { w.close(); return; } // too late
        clock.removeCallbacks(late);
        up = true;
        told.wifi(name == null ? "" : name, password == null ? "" : password);
    }

    /** From a way: it does not work, or no longer. other: whether the second way may do better. */
    void failed(Way w, String reason, boolean other) {
        if (closed || w != way) return;
        clock.removeCallbacks(late);
        w.close();
        if (why == null) why = reason;
        if (!up && other && !(w instanceof Direct)) { begin(new Direct(this)); return; }
        closed = true;
        told.noWifi(up ? null : why != null ? why : "This phone could not make a Wi-Fi. Check that Wi-Fi is switched on, or try the hotspot in the settings.");
    }

    /** Is it the kind that has the network interface of Wi-Fi Direct? */
    boolean direct() { return up && way instanceof Direct; }

    void close() {
        if (closed) return;
        closed = true;
        clock.removeCallbacks(late);
        if (way != null) way.close();
    }
}
