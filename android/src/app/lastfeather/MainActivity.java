package app.lastfeather;

import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * The Android app: the same page as everywhere else, in a WebView, plus what a
 * page cannot do by itself: Bluetooth, and hosting a table for nearby browsers.
 * The page calls LFNative; answers come back through LFNativeEvent.
 */
public final class MainActivity extends Activity implements Hub.Page, WebHost.Files, Hotspot.Told {
    private static final String HOME = "https://appassets.androidplatform.net/";
    private static final int ASK = 1, VISIBLE = 2, TURN_ON = 3, PICTURE = 4;

    private WebView web;
    private Hub hub;
    private WebHost host;
    private Radio radio;
    private Runnable then;    // what to do once the person has answered
    private String sorry;     // what to say if the answer is no
    private ValueCallback<Uri[]> picture; // the page is waiting for a picture of the player's
    private int port;
    private Hotspot hotspot;  // the Wi-Fi this phone makes for the others, while there is one
    private String wifiName = "", wifiPassword = "", told = "";
    private boolean bluetooth;
    private final Handler clock = new Handler();
    private final Runnable look = new Runnable() { // a hotspot switched on later changes the address
        @Override public void run() { tellUp(); clock.postDelayed(this, 2000); }
    };

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        hub = new Hub(this);
        host = new WebHost(hub, this);
        radio = new Radio(this, hub, this);
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        getWindow().setStatusBarColor(night ? 0xff1a1642 : 0xff8ad3d3);
        getWindow().setNavigationBarColor(0xff2a1c45);
        if (!night) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);

        setVolumeControlStream(AudioManager.STREAM_MUSIC); // the keys on the side are for the music and the sounds
        web = new WebView(this);
        web.setBackgroundColor(0xff2a1c45);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setTextZoom(100);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!HOME.startsWith("https://" + u.getHost() + "/")) return null;
                String path = u.getPath() == null || u.getPath().equals("/") ? "index.html" : u.getPath().substring(1);
                byte[] b = null;
                try { b = read(path); } catch (IOException e) { /* answered below */ }
                if (b == null) return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0]));
                String type = WebHost.type(path);
                return new WebResourceResponse(type.split(";")[0], type.contains("charset") ? "utf-8" : null, new ByteArrayInputStream(b));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { // the page stays; links open outside
                if (url.startsWith(HOME)) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (RuntimeException e) { /* nothing opens it */ }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() { // a WebView opens no gallery by itself
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> answer, FileChooserParams wish) {
                if (picture != null) picture.onReceiveValue(null);
                picture = answer;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
                try { startActivityForResult(i, PICTURE); } catch (RuntimeException e) { picture = null; return false; }
                return true;
            }
        });
        web.addJavascriptInterface(new Native(), "LFNative");
        setContentView(web);
        web.loadUrl(HOME);
    }

    /** What the page may call. Each call arrives on a thread of the WebView's. */
    private final class Native {
        @JavascriptInterface public void host() { runOnUiThread(new Runnable() { @Override public void run() { openTable(); } }); }
        @JavascriptInterface public void scan() { runOnUiThread(new Runnable() { @Override public void run() { look(); } }); }
        @JavascriptInterface public void connect(final String addr) { runOnUiThread(new Runnable() { @Override public void run() { awake(true); radio.connect(addr); } }); }
        @JavascriptInterface public void send(String peer, String text) { hub.send(peer, text); }
        @JavascriptInterface public void wifi() { runOnUiThread(new Runnable() { @Override public void run() { makeWifi(); } }); }
        @JavascriptInterface public void share(final String text) { runOnUiThread(new Runnable() { @Override public void run() { handOut(text); } }); }
        @JavascriptInterface public void stop() { runOnUiThread(new Runnable() { @Override public void run() { closeTable(); } }); }
    }

    /** Send a link with any app on this phone that can. */
    private void handOut(String text) {
        Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
        try { startActivity(Intent.createChooser(i, getString(R.string.app))); } catch (RuntimeException e) { fail("Nothing here can send a link."); }
    }

    // ---- hosting and joining ---------------------------------------------

    private void openTable() {
        awake(true);
        try { port = host.start(8787); } catch (IOException e) { port = 0; }
        bluetooth = false;
        told = "";
        clock.removeCallbacks(look);
        look.run();
        if (radio.radio == null) return;
        sorry = "Without that permission, Bluetooth stays off. Wi-Fi still works.";
        ask(Build.VERSION.SDK_INT >= 31 ? new String[] {"android.permission.BLUETOOTH_CONNECT", "android.permission.BLUETOOTH_ADVERTISE"} : new String[0], new Runnable() {
            @Override public void run() { // being visible for five minutes also switches Bluetooth on
                Intent i = new Intent(BluetoothAdapter.ACTION_REQUEST_DISCOVERABLE).putExtra(BluetoothAdapter.EXTRA_DISCOVERABLE_DURATION, 300);
                then = new Runnable() { @Override public void run() { listen(); } };
                try { startActivityForResult(i, VISIBLE); } catch (RuntimeException e) { listen(); }
            }
        });
    }
    private void listen() {
        try { if (radio.isOn()) { radio.open(); bluetooth = true; } } catch (IOException e) { /* Wi-Fi still works */ } catch (SecurityException e) { /* same */ }
        tellUp();
    }
    /** How others can reach this phone. Said again only when it has changed. */
    private void tellUp() {
        String ip = port > 0 ? WebHost.address(hotspot != null && hotspot.direct()) : null;
        String now = "{\"e\":\"up\",\"wifi\":" + Hub.quote(ip == null ? "" : "http://" + ip + ":" + port + "/") + ",\"name\":" + Hub.quote(bluetooth ? radio.name() : "")
            + ",\"ssid\":" + Hub.quote(wifiName) + ",\"pass\":" + Hub.quote(wifiPassword) + "}";
        if (now.equals(told)) return;
        told = now;
        event(now);
    }

    // ---- a Wi-Fi of this phone's own -------------------------------------

    private void makeWifi() {
        if (hotspot != null) return;
        sorry = "Android needs that permission before an app may make a Wi-Fi. The phone\u2019s own hotspot, in the settings, works as well.";
        ask(Build.VERSION.SDK_INT >= 33 ? new String[] {"android.permission.NEARBY_WIFI_DEVICES"}
            : Build.VERSION.SDK_INT >= 26 ? new String[] {"android.permission.ACCESS_FINE_LOCATION", "android.permission.ACCESS_COARSE_LOCATION"} : new String[0], new Runnable() {
            @Override public void run() {
                if (hotspot != null) return;
                hotspot = new Hotspot(MainActivity.this, MainActivity.this);
                hotspot.open();
            }
        });
    }
    @Override public void wifi(String name, String password) { wifiName = name; wifiPassword = password; tellUp(); }
    @Override public void noWifi(String why) {
        hotspot = null;
        wifiName = wifiPassword = "";
        tellUp();
        fail(why == null ? "The Wi-Fi of this phone has ended." : why);
    }

    private void look() {
        if (radio.radio == null) { fail("This phone has no Bluetooth."); return; }
        sorry = "Without that permission, Bluetooth stays off. Wi-Fi still works.";
        ask(Build.VERSION.SDK_INT >= 31 ? new String[] {"android.permission.BLUETOOTH_SCAN", "android.permission.BLUETOOTH_CONNECT"} : new String[] {"android.permission.ACCESS_FINE_LOCATION"}, new Runnable() {
            @Override public void run() {
                then = new Runnable() {
                    @Override public void run() {
                        try { if (radio.isOn()) radio.scan(); else fail("Bluetooth is off."); } catch (SecurityException e) { fail("Android did not allow Bluetooth."); }
                    }
                };
                if (radio.isOn()) go();
                else try { startActivityForResult(new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), TURN_ON); } catch (RuntimeException e) { go(); }
            }
        });
    }

    private void closeTable() {
        awake(false);
        clock.removeCallbacks(look);
        if (hotspot != null) hotspot.close();
        hotspot = null;
        wifiName = wifiPassword = "";
        radio.stop();
        host.stop();
        host = new WebHost(hub, this);
        hub.closeAll();
    }

    private void fail(String why) { event("{\"e\":\"err\",\"why\":" + Hub.quote(why) + "}"); }
    private void awake(boolean on) {
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    // ---- permissions and answers -----------------------------------------

    private void ask(String[] names, Runnable next) {
        List<String> missing = new ArrayList<String>();
        for (String n : names) if (checkSelfPermission(n) != PackageManager.PERMISSION_GRANTED) missing.add(n);
        if (missing.isEmpty()) { next.run(); return; }
        then = next;
        requestPermissions(missing.toArray(new String[0]), ASK);
    }
    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        boolean ok = results.length > 0;
        for (int r : results) ok &= r == PackageManager.PERMISSION_GRANTED;
        if (ok) go();
        else { then = null; fail(sorry); }
    }
    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (code == VISIBLE || code == TURN_ON) go();
        if (code != PICTURE || picture == null) return;
        Uri chosen = result == RESULT_OK && data != null ? data.getData() : null;
        picture.onReceiveValue(chosen == null ? null : new Uri[] {chosen});
        picture = null;
    }
    private void go() { Runnable r = then; then = null; if (r != null) r.run(); }

    // ---- the page --------------------------------------------------------

    @Override public void event(final String json) {
        runOnUiThread(new Runnable() { @Override public void run() { if (web != null) web.evaluateJavascript("LFNativeEvent(" + json + ")", null); } });
    }
    @Override public byte[] read(String path) throws IOException {
        InputStream in;
        try { in = getAssets().open("public/" + path); } catch (FileNotFoundException e) { return null; }
        try {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0;) b.write(buf, 0, n);
            return b.toByteArray();
        } finally { in.close(); }
    }
    @Override public void onBackPressed() {
        web.evaluateJavascript("window.LFBack ? LFBack() : false", new ValueCallback<String>() {
            @Override public void onReceiveValue(String did) { if (!"true".equals(did)) finish(); }
        });
    }
    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() {
        closeTable();
        WebView w = web;
        web = null;
        w.destroy();
        super.onDestroy();
    }
}
