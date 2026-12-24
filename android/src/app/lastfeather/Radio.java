package app.lastfeather;

import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothServerSocket;
import android.bluetooth.BluetoothSocket;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import java.io.IOException;
import java.util.UUID;

/**
 * Bluetooth between phones that have the app. Classic Bluetooth (RFCOMM), as it
 * carries a game easily and one host can hold up to seven players. The sockets
 * are "insecure" in Android's sense: no pairing, no codes to compare.
 * MainActivity asks for the permissions before calling anything here.
 */
final class Radio {
    private static final UUID ID = UUID.fromString("5f6e1c2a-7d0b-4b53-9a41-1c0e6a7f3b88");

    private final Activity app;
    private final Hub hub;
    private final Hub.Page page;
    final BluetoothAdapter radio;
    private BluetoothServerSocket server;
    private BroadcastReceiver finder;

    Radio(Activity app, Hub hub, Hub.Page page) {
        this.app = app;
        this.hub = hub;
        this.page = page;
        BluetoothManager m = (BluetoothManager) app.getSystemService(Context.BLUETOOTH_SERVICE);
        radio = m == null ? null : m.getAdapter();
    }

    boolean isOn() { return radio != null && radio.isEnabled(); }
    String name() {
        try { String n = radio.getName(); return n == null ? "" : n; } catch (SecurityException e) { return ""; }
    }

    /** Take players until stop(). */
    synchronized void open() throws IOException {
        if (server != null) return;
        final BluetoothServerSocket s = radio.listenUsingInsecureRfcommWithServiceRecord("Last Feather", ID);
        server = s;
        new Thread("bluetooth host") {
            @Override public void run() {
                for (;;) {
                    try {
                        BluetoothSocket b = s.accept();
                        new StreamLine(hub.newId("b"), hub, b.getInputStream(), b.getOutputStream(), b).start();
                    } catch (IOException e) { return; }
                }
            }
        }.start();
    }

    /** Tell the page about paired phones at once, and about others as they are found. */
    synchronized void scan() {
        for (BluetoothDevice d : radio.getBondedDevices()) if (plays(d)) found(d, d.getName(), true);
        if (finder == null) {
            finder = new BroadcastReceiver() {
                private int seen;
                @Override public void onReceive(Context c, Intent i) {
                    if (BluetoothDevice.ACTION_FOUND.equals(i.getAction())) {
                        BluetoothDevice d = i.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
                        String name = i.getStringExtra(BluetoothDevice.EXTRA_NAME);
                        if (d != null && name != null && plays(d)) { seen++; found(d, name, false); }
                    } else if (seen == 0) {
                        page.event("{\"e\":\"err\",\"why\":" + Hub.quote(android.os.Build.VERSION.SDK_INT < 31
                            ? "No new phones found. On this Android version, Location must be switched on to find them."
                            : "No new phones found. Is a table open on the other phone, close by?") + "}");
                    }
                }
            };
            IntentFilter f = new IntentFilter(BluetoothDevice.ACTION_FOUND);
            f.addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED);
            app.registerReceiver(finder, f);
        }
        if (radio.isDiscovering()) radio.cancelDiscovery();
        radio.startDiscovery();
    }
    private static boolean plays(BluetoothDevice d) { // phones, tablets, computers; not headphones
        BluetoothClass k = d.getBluetoothClass();
        int m = k == null ? BluetoothClass.Device.Major.UNCATEGORIZED : k.getMajorDeviceClass();
        return m == BluetoothClass.Device.Major.PHONE || m == BluetoothClass.Device.Major.COMPUTER || m == BluetoothClass.Device.Major.UNCATEGORIZED;
    }
    private void found(BluetoothDevice d, String name, boolean paired) {
        page.event("{\"e\":\"device\",\"name\":" + Hub.quote(name == null ? "" : name) + ",\"addr\":" + Hub.quote(d.getAddress()) + ",\"paired\":" + paired + "}");
    }

    /** Join the table on another phone. The page calls it "host". */
    void connect(final String addr) {
        new Thread("bluetooth join") {
            @Override public void run() {
                BluetoothSocket b = null;
                try {
                    if (radio.isDiscovering()) radio.cancelDiscovery(); // it slows a connection down
                    b = radio.getRemoteDevice(addr).createInsecureRfcommSocketToServiceRecord(ID);
                    b.connect();
                    new StreamLine("host", hub, b.getInputStream(), b.getOutputStream(), b).start();
                } catch (Exception e) {
                    if (b != null) try { b.close(); } catch (IOException x) { /* fine */ }
                    page.event("{\"e\":\"close\",\"p\":\"host\"}");
                }
            }
        }.start();
    }

    synchronized void stop() {
        if (server != null) try { server.close(); } catch (IOException e) { /* closed already */ }
        server = null;
        if (finder != null) app.unregisterReceiver(finder);
        finder = null;
        try { if (radio != null && radio.isDiscovering()) radio.cancelDiscovery(); } catch (SecurityException e) { /* never allowed */ }
    }
}
