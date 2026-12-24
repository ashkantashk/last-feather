package app.lastfeather;

import java.io.ByteArrayOutputStream;
import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** A player over a plain two-way stream, such as Bluetooth: one JSON text per line of UTF-8. */
final class StreamLine extends Line {
    private final InputStream in;
    private final OutputStream out;
    private final Closeable socket;

    StreamLine(String id, Hub hub, InputStream in, OutputStream out, Closeable socket) {
        super(id, hub);
        this.in = in;
        this.out = out;
        this.socket = socket;
    }

    @Override void write(String text) throws IOException {
        out.write((text + "\n").getBytes("UTF-8")); // JSON never holds a bare line break
        out.flush();
    }

    @Override void readAll() throws IOException {
        byte[] buf = new byte[4096];
        ByteArrayOutputStream line = new ByteArrayOutputStream();
        int n;
        while ((n = in.read(buf)) >= 0) {
            int from = 0;
            for (int i = 0; i < n; i++) {
                if (buf[i] != '\n') continue;
                line.write(buf, from, i - from);
                from = i + 1;
                if (line.size() > 0) heard(line.toString("UTF-8"));
                line.reset();
            }
            line.write(buf, from, n - from);
            if (line.size() > MAX) return;
        }
    }

    @Override void shut() {
        try { socket.close(); } catch (IOException e) { /* closed already */ }
    }
}
