package app.lastfeather;

import java.io.BufferedReader;
import java.io.File;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.file.Files;

/**
 * The phone side of the app on a desktop: the same Hub, WebHost and StreamLine,
 * with a TCP socket standing in for the Bluetooth one. Commands come in on
 * standard input, events for the page go out on standard output.
 */
public final class Desk {
    public static void main(String[] a) throws Exception {
        final PrintStream out = new PrintStream(System.out, true, "UTF-8");
        final Hub hub = new Hub(new Hub.Page() { @Override public void event(String json) { synchronized (out) { out.println(json); } } });
        final File root = new File(a[0]);
        final WebHost host = new WebHost(hub, new WebHost.Files() {
            @Override public byte[] read(String path) throws IOException { File f = new File(root, path); return f.isFile() ? Files.readAllBytes(f.toPath()) : null; }
        });
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, "UTF-8"));
        for (String l; (l = in.readLine()) != null;) {
            String[] w = l.split(" ", 3);
            if (w[0].equals("host")) {
                int port = host.start(Integer.parseInt(w[1]));
                final ServerSocket s = new ServerSocket(0);
                new Thread() { @Override public void run() { try { for (;;) { Socket b = s.accept(); new StreamLine(hub.newId("b"), hub, b.getInputStream(), b.getOutputStream(), b).start(); } } catch (IOException e) { /* stopped */ } } }.start();
                synchronized (out) { out.println("{\"e\":\"up\",\"wifi\":\"http://localhost:" + port + "/\",\"name\":\"Test phone\",\"bt\":" + s.getLocalPort() + "}"); }
            } else if (w[0].equals("connect")) {
                try { Socket b = new Socket("localhost", Integer.parseInt(w[1])); new StreamLine("host", hub, b.getInputStream(), b.getOutputStream(), b).start(); }
                catch (IOException e) { out.println("{\"e\":\"close\",\"p\":\"host\"}"); }
            } else if (w[0].equals("send")) hub.send(w[1], w[2]);
            else if (w[0].equals("cut")) hub.closeAll();
        }
        System.exit(0);
    }
}
