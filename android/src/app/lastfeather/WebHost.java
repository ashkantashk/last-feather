package app.lastfeather;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.security.MessageDigest;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

/**
 * Lets any phone or computer on the same Wi-Fi (or on this phone's hotspot) join
 * from its browser: it serves the page and speaks just enough WebSocket.
 */
final class WebHost {
    /** The page's files, by path without a leading slash; null if there is none. */
    interface Files { byte[] read(String path) throws IOException; }

    private static final int MAX_PLAYERS = 24;
    private final Hub hub;
    private final Files files;
    private ServerSocket server;
    private volatile boolean open;
    private int busy;

    WebHost(Hub hub, Files files) {
        this.hub = hub;
        this.files = files;
    }

    /** Start on the first free port from `port`; returns the port. */
    synchronized int start(int port) throws IOException {
        if (open) return server.getLocalPort();
        IOException last = null;
        for (int p = port; p < port + 12; p++) {
            try {
                ServerSocket s = new ServerSocket();
                s.setReuseAddress(true);
                s.bind(new InetSocketAddress(p));
                server = s;
                open = true;
                break;
            } catch (IOException e) { last = e; }
        }
        if (!open) throw last;
        final ServerSocket s = server;
        new Thread("web host") {
            @Override public void run() {
                while (open) {
                    try { serve(s.accept()); } catch (IOException e) { if (s.isClosed()) return; }
                }
            }
        }.start();
        return s.getLocalPort();
    }

    synchronized void stop() {
        open = false;
        if (server != null) try { server.close(); } catch (IOException e) { /* closed already */ }
    }

    /** This device's address for others nearby: its own Wi-Fi first, then the one it is on; never the mobile network.
     *  direct: whether that Wi-Fi is a Wi-Fi Direct group. */
    static String address(boolean direct) {
        String best = null;
        int rank = 0;
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback()) continue;
                String name = n.getName();
                int r = name.startsWith("p2p") ? (direct ? 6 : 0) : name.matches("(ap|swlan|softap|wlan[1-9]|wifi_br|br_).*") ? 5
                    : name.startsWith("wlan") ? 4 : name.startsWith("eth") || name.startsWith("en") ? 3
                    : name.startsWith("rndis") || name.startsWith("bt-pan") || name.startsWith("usb") ? 2 : 0;
                if (r <= rank) continue;
                for (InetAddress a : Collections.list(n.getInetAddresses())) {
                    if (a instanceof Inet4Address && !a.isLinkLocalAddress()) { best = a.getHostAddress(); rank = r; }
                }
            }
        } catch (IOException e) { /* no network */ }
        return best;
    }

    private void serve(final Socket s) {
        synchronized (this) {
            if (busy >= MAX_PLAYERS * 2) { try { s.close(); } catch (IOException e) { /* fine */ } return; }
            busy++;
        }
        new Thread("web") {
            @Override public void run() {
                boolean kept = false;
                try {
                    s.setSoTimeout(10000);
                    s.setTcpNoDelay(true);
                    kept = answer(s);
                } catch (IOException e) { /* a browser that changed its mind */ }
                synchronized (WebHost.this) { busy--; }
                if (!kept) try { s.close(); } catch (IOException e) { /* fine */ }
            }
        }.start();
    }

    /** One request. True if the connection lives on as a WebSocket. */
    private boolean answer(Socket s) throws IOException {
        InputStream in = new BufferedInputStream(s.getInputStream());
        OutputStream out = s.getOutputStream();
        String[] first = line(in).split(" ");
        Map<String, String> head = new HashMap<String, String>();
        for (int i = 0; i < 100; i++) {
            String l = line(in);
            if (l.isEmpty()) break;
            int c = l.indexOf(':');
            if (c > 0) head.put(l.substring(0, c).trim().toLowerCase(), l.substring(c + 1).trim());
        }
        if (first.length < 2 || !first[0].equals("GET")) { reply(out, "405 Method Not Allowed", "text/plain", new byte[0]); return false; }
        String path = first[1].split("[?#]", 2)[0];
        if (path.equals("/ws")) {
            String key = head.get("sec-websocket-key");
            if (key == null) { reply(out, "400 Bad Request", "text/plain", new byte[0]); return false; }
            out.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept(key) + "\r\n\r\n").getBytes("US-ASCII"));
            out.flush();
            s.setSoTimeout(45000); // the page says something at least every 20 seconds, see ping
            new WebLine(hub.newId("w"), hub, s, in, out).start();
            return true;
        }
        if (path.equals("/")) path = "/index.html";
        byte[] body = null;
        if (path.equals("/js/env.js")) body = "window.LF_ENV = {server: true, single: true};\n".getBytes("UTF-8");
        else if (path.matches("/[A-Za-z0-9_./-]+") && !path.contains("..")) body = files.read(path.substring(1));
        if (body == null) reply(out, "404 Not Found", "text/plain", "Not found".getBytes("UTF-8"));
        else reply(out, "200 OK", type(path), body);
        return false;
    }

    private static String line(InputStream in) throws IOException {
        StringBuilder b = new StringBuilder();
        for (int c; (c = in.read()) != '\n';) {
            if (c < 0) throw new EOFException();
            if (c != '\r') b.append((char) c);
            if (b.length() > 4096) throw new IOException("line too long");
        }
        return b.toString();
    }

    private static void reply(OutputStream out, String status, String type, byte[] body) throws IOException {
        out.write(("HTTP/1.1 " + status + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.length + "\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n").getBytes("US-ASCII"));
        out.write(body);
        out.flush();
    }

    static String type(String path) {
        return path.endsWith(".html") ? "text/html; charset=utf-8" : path.endsWith(".js") ? "text/javascript; charset=utf-8"
            : path.endsWith(".css") ? "text/css; charset=utf-8" : path.endsWith(".woff2") ? "font/woff2" : path.endsWith(".png") ? "image/png" : path.endsWith(".mp3") ? "audio/mpeg" : "application/octet-stream";
    }

    static String accept(String key) throws IOException {
        try {
            byte[] h = MessageDigest.getInstance("SHA-1").digest((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes("US-ASCII"));
            String abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < h.length; i += 3) {
                int left = h.length - i;
                int v = (h[i] & 255) << 16 | (left > 1 ? (h[i + 1] & 255) << 8 : 0) | (left > 2 ? h[i + 2] & 255 : 0);
                b.append(abc.charAt(v >> 18)).append(abc.charAt(v >> 12 & 63)).append(left > 1 ? abc.charAt(v >> 6 & 63) : '=').append(left > 2 ? abc.charAt(v & 63) : '=');
            }
            return b.toString();
        } catch (java.security.NoSuchAlgorithmException e) { throw new IOException(e); }
    }

    /** A browser on the other end. */
    private static final class WebLine extends Line {
        private final Socket socket;
        private final InputStream in;
        private final OutputStream out;

        WebLine(String id, Hub hub, Socket socket, InputStream in, OutputStream out) {
            super(id, hub);
            this.socket = socket;
            this.in = in;
            this.out = out;
            new Thread("ping " + id) {
                @Override public void run() {
                    try { while (!isClosed()) { Thread.sleep(15000); frame(9, new byte[0]); } } catch (IOException e) { /* closed */ } catch (InterruptedException e) { /* closed */ }
                }
            }.start();
        }

        private synchronized void frame(int op, byte[] d) throws IOException {
            int n = d.length;
            byte[] head = n < 126 ? new byte[] {(byte) (128 | op), (byte) n} : n < 65536 ? new byte[] {(byte) (128 | op), 126, (byte) (n >> 8), (byte) n} : null;
            if (head == null) throw new IOException("message too long");
            out.write(head);
            out.write(d);
            out.flush();
        }
        @Override void write(String text) throws IOException { frame(1, text.getBytes("UTF-8")); }

        private int next() throws IOException {
            int b = in.read();
            if (b < 0) throw new EOFException();
            return b;
        }
        @Override void readAll() throws IOException {
            ByteArrayOutputStream whole = new ByteArrayOutputStream();
            for (;;) {
                int a = next(), b = next(), op = a & 15, n = b & 127;
                if ((b & 128) == 0 || (a & 112) != 0) return; // browsers always mask
                if (n == 126) n = next() << 8 | next();
                else if (n == 127) return;
                if (n > 8192) return;
                byte[] mask = {(byte) next(), (byte) next(), (byte) next(), (byte) next()};
                byte[] d = new byte[n];
                for (int i = 0; i < n; i++) d[i] = (byte) (next() ^ mask[i & 3]);
                if (op == 8) return;
                if (op == 9) { frame(10, d); continue; }
                if (op == 10) continue;
                if (op > 2) return;
                whole.write(d, 0, n);
                if (whole.size() > 8192) return;
                if ((a & 128) == 0) continue;
                heard(whole.toString("UTF-8"));
                whole.reset();
            }
        }
        @Override void shut() { try { socket.close(); } catch (IOException e) { /* closed already */ } }
    }
}
