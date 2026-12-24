package app.lastfeather;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * All connected players. The page runs the table; the Hub only carries
 * messages between the page and the lines, and tells the page who came and went.
 * No Android classes here, so it is tested on a desktop.
 */
final class Hub {
    /** Where events for the page go, each as a JSON object. */
    interface Page { void event(String json); }

    private final Page page;
    private final Map<String, Line> lines = new ConcurrentHashMap<String, Line>();
    private final AtomicInteger next = new AtomicInteger();

    Hub(Page page) { this.page = page; }

    String newId(String kind) { return kind + next.incrementAndGet(); }

    void opened(Line l) {
        lines.put(l.id, l);
        if (l.isClosed()) { lines.remove(l.id); return; }
        page.event("{\"e\":\"open\",\"p\":" + quote(l.id) + "}");
    }
    void heard(Line l, String text) { page.event("{\"e\":\"msg\",\"p\":" + quote(l.id) + ",\"d\":" + quote(text) + "}"); }
    void closed(Line l) { if (lines.remove(l.id) != null) page.event("{\"e\":\"close\",\"p\":" + quote(l.id) + "}"); }

    void send(String id, String text) {
        Line l = lines.get(id);
        if (l != null) l.send(text);
    }
    void closeAll() { for (Line l : lines.values()) l.close(); }

    /** A Java string as a JSON (and JavaScript) string literal. */
    static String quote(String s) {
        StringBuilder b = new StringBuilder(s.length() + 16).append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '"' || c == '\\') b.append('\\').append(c);
            else if (c < 32 || c == 0x2028 || c == 0x2029 || c == '<') b.append(String.format("\\u%04x", (int) c));
            else b.append(c);
        }
        return b.append('"').toString();
    }
}
