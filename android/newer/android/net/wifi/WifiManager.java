package android.net.wifi;

/**
 * Not part of the app. Ubuntu's Android package is from before Android 8, so it
 * does not know how to make a local Wi-Fi. These few lines tell the compiler
 * what newer phones have; on the phone, Android's own class is used.
 */
public class WifiManager {
    public static class LocalOnlyHotspotCallback {
        public static final int ERROR_NO_CHANNEL = 1, ERROR_GENERIC = 2, ERROR_INCOMPATIBLE_MODE = 3, ERROR_TETHERING_DISALLOWED = 4;
        public void onStarted(LocalOnlyHotspotReservation reservation) { }
        public void onStopped() { }
        public void onFailed(int reason) { }
    }
    public class LocalOnlyHotspotReservation implements AutoCloseable {
        public WifiConfiguration getWifiConfiguration() { return null; }   // Android 8 to 10
        public SoftApConfiguration getSoftApConfiguration() { return null; } // Android 11 and newer
        @Override public void close() { }
    }
    public void startLocalOnlyHotspot(LocalOnlyHotspotCallback callback, android.os.Handler handler) { }
}
