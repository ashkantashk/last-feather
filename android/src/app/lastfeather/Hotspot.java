package app.lastfeather;

import android.content.Context;
import android.net.wifi.WifiConfiguration;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

/**
 * A Wi-Fi of this phone's own for the people around the table, with no internet
 * behind it. It does not need the mobile network, so it also works where the
 * phone's ordinary hotspot refuses, such as in flight mode. Android 8 and newer;
 * Android chooses the name and the password. It ends when the table is closed.
 */
final class Hotspot extends WifiManager.LocalOnlyHotspotCallback {
    interface Told {
        void wifi(String name, String password);
        /** why is null when it simply ended. */
        void noWifi(String why);
    }

    private final Told told;
    private WifiManager.LocalOnlyHotspotReservation held;
    private boolean closed;

    Hotspot(Told told) { this.told = told; }

    void open(Context app) {
        try {
            WifiManager w = (WifiManager) app.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            w.startLocalOnlyHotspot(this, new Handler(Looper.getMainLooper()));
        } catch (SecurityException e) {
            closed = true;
            told.noWifi("Android wants Location switched on before an app may make a Wi-Fi. Switch it on, then try again.");
        } catch (RuntimeException e) {
            closed = true;
            told.noWifi("This phone cannot make a Wi-Fi right now. Try its hotspot in the settings instead.");
        }
    }

    @Override public void onStarted(WifiManager.LocalOnlyHotspotReservation r) {
        if (closed) { r.close(); return; }
        held = r;
        String name, password;
        if (Build.VERSION.SDK_INT >= 30) {
            name = r.getSoftApConfiguration().getSsid();
            password = r.getSoftApConfiguration().getPassphrase();
        } else {
            WifiConfiguration c = r.getWifiConfiguration();
            name = c.SSID;
            password = c.preSharedKey;
        }
        told.wifi(name == null ? "" : name, password == null ? "" : password);
    }

    @Override public void onStopped() {
        held = null;
        if (closed) return;
        closed = true;
        told.noWifi(null);
    }

    @Override public void onFailed(int reason) {
        if (closed) return;
        closed = true;
        told.noWifi(reason == ERROR_INCOMPATIBLE_MODE
            ? "This phone\u2019s hotspot is on already. The others can join that one."
            : "This phone could not make a Wi-Fi. Check that Wi-Fi is switched on, or try the hotspot in the settings.");
    }

    void close() {
        closed = true;
        if (held != null) held.close();
        held = null;
    }
}
