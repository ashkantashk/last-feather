package app.lastfeather;

import java.io.IOException;
import java.util.concurrent.LinkedBlockingQueue;

/**
 * One connected player: a Bluetooth socket or a browser's WebSocket.
 * Messages are short JSON texts. Each line has its own writer thread, so a slow
 * phone never holds up the others.
 */
abstract class Line {
    static final int MAX = 64 * 1024;
    final String id;
    final Hub hub;
    private final LinkedBlockingQueue<String> out = new LinkedBlockingQueue<String>(200);
    private volatile boolean closed;

    Line(String id, Hub hub) {
        this.id = id;
        this.hub = hub;
    }

    /** Write one message to the other side. Called from the writer thread only. */
    abstract void write(String text) throws IOException;
    /** Read messages until the line closes, calling heard() for each. */
    abstract void readAll() throws IOException;
    /** Close whatever is underneath. */
    abstract void shut();

    final void start() {
        new Thread("read " + id) {
            @Override public void run() {
                try { readAll(); } catch (IOException e) { /* the other side went away */ }
                close();
            }
        }.start();
        new Thread("write " + id) {
            @Override public void run() {
                try {
                    while (!closed) {
                        String s = out.take();
                        if (closed) break;
                        write(s);
                    }
                } catch (IOException e) { /* same */ } catch (InterruptedException e) { /* closing */ }
                close();
            }
        }.start();
        hub.opened(this);
    }

    final void send(String text) {
        if (!closed && !out.offer(text)) close(); // 200 messages behind: gone
    }

    final void heard(String text) { hub.heard(this, text); }

    final void close() {
        synchronized (this) {
            if (closed) return;
            closed = true;
        }
        out.clear();
        out.offer("");
        shut();
        hub.closed(this);
    }
    final boolean isClosed() { return closed; }
}
