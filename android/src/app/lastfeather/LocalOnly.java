package app.lastfeather;

import android.content.Context;
import android.net.wifi.WifiConfiguration;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

/** The first way of Hotspot: Android 8 and newer make one for an app, and choose its name and password. */
final class LocalOnly extends WifiManager.LocalOnlyHotspotCallback implements Hotspot.Way {
    private final Hotspot boss;
    private WifiManager.LocalOnlyHotspotReservation held;
    private boolean closed;

    LocalOnly(Hotspot boss) { this.boss = boss; }

    @Override public void open(Context app) {
        WifiManager w = (WifiManager) app.getSystemService(Context.WIFI_SERVICE);
        try { w.startLocalOnlyHotspot(this, new Handler(Looper.getMainLooper())); } catch (SecurityException e) {
            boss.failed(this, "Android wants Location switched on before an app may make a Wi-Fi. Switch it on, then try again.", true);
        }
    }
    @Override public void onStarted(WifiManager.LocalOnlyHotspotReservation r) {
        if (closed) { r.close(); return; }
        held = r;
        if (Build.VERSION.SDK_INT >= 30) { boss.started(this, r.getSoftApConfiguration().getSsid(), r.getSoftApConfiguration().getPassphrase()); return; }
        WifiConfiguration c = r.getWifiConfiguration();
        boss.started(this, c.SSID, c.preSharedKey);
    }
    @Override public void onStopped() { boss.failed(this, null, false); }
    @Override public void onFailed(int reason) {
        if (reason == ERROR_INCOMPATIBLE_MODE) boss.failed(this, "This phone\u2019s hotspot is on already. The others can join that one.", false);
        else boss.failed(this, null, true);
    }
    @Override public void close() {
        closed = true;
        if (held != null) held.close();
        held = null;
    }
}
