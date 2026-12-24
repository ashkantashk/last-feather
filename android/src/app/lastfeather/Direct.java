package app.lastfeather;

import android.content.Context;
import android.net.wifi.p2p.WifiP2pGroup;
import android.net.wifi.p2p.WifiP2pManager;
import android.os.Handler;
import android.os.Looper;

/** The second way of Hotspot: a Wi-Fi Direct group around this phone. Others see an ordinary Wi-Fi called DIRECT-something. */
final class Direct implements Hotspot.Way, WifiP2pManager.GroupInfoListener {
    private final Hotspot boss;
    private final Handler clock = new Handler(Looper.getMainLooper());
    private final Runnable make = new Runnable() { @Override public void run() { make(); } };
    private final Runnable look = new Runnable() { @Override public void run() { p2p.requestGroupInfo(line, Direct.this); } };
    private WifiP2pManager p2p;
    private WifiP2pManager.Channel line;
    private boolean up, closed;
    private int missed;

    Direct(Hotspot boss) { this.boss = boss; }

    @Override public void open(Context app) {
        p2p = (WifiP2pManager) app.getSystemService(Context.WIFI_P2P_SERVICE);
        line = p2p == null ? null : p2p.initialize(app, Looper.getMainLooper(), null);
        if (line == null) { boss.failed(this, null, false); return; }
        p2p.removeGroup(line, new WifiP2pManager.ActionListener() { // one left over from last time would be in the way
            @Override public void onSuccess() { clock.postDelayed(make, 1000); }
            @Override public void onFailure(int none) { make(); }
        });
    }
    private void make() {
        if (closed) return;
        p2p.createGroup(line, new WifiP2pManager.ActionListener() {
            @Override public void onSuccess() { if (!closed) look.run(); else p2p.removeGroup(line, null); }
            @Override public void onFailure(int reason) { boss.failed(Direct.this, null, false); }
        });
    }
    /** Asked again and again: until it is there, and then whether it still is. */
    @Override public void onGroupInfoAvailable(WifiP2pGroup g) {
        if (closed) return;
        if (g != null && g.isGroupOwner() && g.getPassphrase() != null) {
            missed = 0;
            if (!up) { up = true; boss.started(this, g.getNetworkName(), g.getPassphrase()); }
        } else if (up && ++missed > 1) { boss.failed(this, null, false); return; }
        if (!closed) clock.postDelayed(look, up ? 4000 : 500);
    }
    @Override public void close() {
        if (closed) return;
        closed = true;
        clock.removeCallbacks(make);
        clock.removeCallbacks(look);
        if (line != null) p2p.removeGroup(line, null);
    }
}
