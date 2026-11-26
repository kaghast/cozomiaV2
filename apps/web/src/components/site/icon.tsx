/**
 * Line icons from the design files (`_html` SVG sprite). Static, trusted markup authored here —
 * never user content. The red dot follows `--dot` (white on red cards).
 */
const PATHS: Record<string, string> = {
  "video": "<rect x=\"4\" y=\"8\" width=\"20\" height=\"16\" rx=\"3\"/><path d=\"M12.5 12.5v7l6-3.5z\"/><circle class=\"cz-dot\" cx=\"27.5\" cy=\"8\" r=\"2\"/>",
  "live": "<circle class=\"cz-dot\" cx=\"16\" cy=\"16\" r=\"3\"/><path d=\"M10.3 10.3a8 8 0 0 0 0 11.4M21.7 10.3a8 8 0 0 1 0 11.4M6.1 6.1a14 14 0 0 0 0 19.8M25.9 6.1a14 14 0 0 1 0 19.8\"/>",
  "gift": "<rect x=\"5\" y=\"12\" width=\"22\" height=\"15\" rx=\"2\"/><path d=\"M5 17h22M16 12v15M16 12c-2-4-7-5-7-2s4 2 7 2zM16 12c2-4 7-5 7-2s-4 2-7 2z\"/><circle class=\"cz-dot\" cx=\"26\" cy=\"6\" r=\"2\"/>",
  "target": "<circle cx=\"16\" cy=\"16\" r=\"11\"/><circle cx=\"16\" cy=\"16\" r=\"6\"/><circle class=\"cz-dot\" cx=\"16\" cy=\"16\" r=\"2\"/>",
  "app": "<rect x=\"9\" y=\"4\" width=\"14\" height=\"24\" rx=\"3\"/><path d=\"M14 24.5h4\"/><circle class=\"cz-dot\" cx=\"16\" cy=\"12\" r=\"2.4\"/>",
  "mind": "<circle cx=\"8\" cy=\"9\" r=\"3\"/><circle cx=\"24\" cy=\"9\" r=\"3\"/><circle cx=\"8\" cy=\"23\" r=\"3\"/><circle cx=\"24\" cy=\"23\" r=\"3\"/><path d=\"M11 9h10M8 12v8M24 12v8M10.5 21l11-10\"/><circle class=\"cz-dot\" cx=\"16\" cy=\"16\" r=\"2\"/>",
  "code": "<path d=\"M11 9l-7 7 7 7M21 9l7 7-7 7M18 6l-4 20\"/><circle class=\"cz-dot\" cx=\"25\" cy=\"5\" r=\"2\"/>",
  "ai": "<path d=\"M16 4c.8 5.6 3.4 8.2 9 9-5.6.8-8.2 3.4-9 9-.8-5.6-3.4-8.2-9-9 5.6-.8 8.2-3.4 9-9z\"/><circle class=\"cz-dot\" cx=\"25\" cy=\"25\" r=\"2\"/>",
  "git": "<circle cx=\"9\" cy=\"7\" r=\"2.5\"/><circle cx=\"9\" cy=\"25\" r=\"2.5\"/><circle class=\"cz-dot\" cx=\"23\" cy=\"11\" r=\"2.5\"/><path d=\"M9 9.5v13M23 13.5c0 6-14 4-14 9\"/>",
  "db": "<ellipse cx=\"16\" cy=\"8\" rx=\"9\" ry=\"3.5\"/><path d=\"M7 8v16c0 2 4 3.5 9 3.5s9-1.5 9-3.5V8M7 16c0 2 4 3.5 9 3.5s9-1.5 9-3.5\"/><circle class=\"cz-dot\" cx=\"16\" cy=\"8\" r=\"1.6\"/>",
  "launch": "<path d=\"M16 27V10M9 17l7-7 7 7M7 28h18\"/><circle class=\"cz-dot\" cx=\"16\" cy=\"5\" r=\"2\"/>",
  "roadmap": "<path d=\"M6 24c4 0 4-8 10-8s6-8 10-8\"/><circle cx=\"6\" cy=\"24\" r=\"2.5\"/><circle class=\"cz-dot\" cx=\"26\" cy=\"8\" r=\"2.5\"/>",
  "layers": "<path d=\"M16 5l11 6-11 6-11-6z\"/><path d=\"M5 16l11 6 11-6M5 21l11 6 11-6\"/><circle class=\"cz-dot\" cx=\"16\" cy=\"11\" r=\"1.8\"/>",
  "card": "<rect x=\"4\" y=\"8\" width=\"24\" height=\"17\" rx=\"3\"/><path d=\"M4 13h24M8 20h6\"/><circle class=\"cz-dot\" cx=\"23\" cy=\"20\" r=\"2\"/>",
  "calendar": "<rect x=\"5\" y=\"7\" width=\"22\" height=\"20\" rx=\"3\"/><path d=\"M5 13h22M11 4v5M21 4v5\"/><circle class=\"cz-dot\" cx=\"20\" cy=\"20\" r=\"2\"/>",
  "chat": "<path d=\"M6 8h20a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H14l-6 5v-5H6a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z\"/><circle class=\"cz-dot\" cx=\"16\" cy=\"15.5\" r=\"1.6\"/>",
  "clock": "<circle cx=\"16\" cy=\"16\" r=\"11\"/><path d=\"M16 9v7l5 3\"/><circle class=\"cz-dot\" cx=\"16\" cy=\"16\" r=\"1.6\"/>",
  "pen": "<path d=\"M16 4l8 10-8 14-8-14z\"/><path d=\"M16 14v6\"/><circle class=\"cz-dot\" cx=\"16\" cy=\"14\" r=\"1.8\"/>",
  "lock": "<rect x=\"7\" y=\"14\" width=\"18\" height=\"13\" rx=\"3\"/><path d=\"M11 14v-3a5 5 0 0 1 10 0v3\"/><circle class=\"cz-dot\" cx=\"16\" cy=\"20.5\" r=\"1.8\"/>",
  "check-circle": "<circle cx=\"16\" cy=\"16\" r=\"11\"/><path d=\"M11 16.5l3.5 3.5 6.5-7\"/>",
  "tick": "<path d=\"M7 16.5l6 6 12-13\"/>",
  "arrow": "<path d=\"M6 16h20M19 9l7 7-7 7\"/>",
  "plus": "<path d=\"M16 6v20M6 16h20\"/>",
  "flask": "<path d=\"M12 4h8M13 4v8L6.4 23.6A2.6 2.6 0 0 0 8.7 27.5h14.6a2.6 2.6 0 0 0 2.3-3.9L19 12V4\"/><path d=\"M9.5 19h13\"/><circle class=\"cz-dot\" cx=\"16\" cy=\"23.5\" r=\"1.8\"/>",
  "academy": "<path d=\"M3 11l13-6 13 6-13 6z\"/><path d=\"M8.5 13.5v6.5c0 2 3.4 4 7.5 4s7.5-2 7.5-4v-6.5\"/><path d=\"M29 11v7\"/><circle class=\"cz-dot\" cx=\"29\" cy=\"21\" r=\"1.8\"/>",
  "business": "<rect x=\"6\" y=\"5\" width=\"13\" height=\"23\" rx=\"1.5\"/><path d=\"M19 12h6a1 1 0 0 1 1 1v15M3 28h26M10 10h1.5M13.5 10H15M10 15h1.5M13.5 15H15M10 20h1.5M13.5 20H15\"/><circle class=\"cz-dot\" cx=\"22.5\" cy=\"18\" r=\"1.6\"/>",
  "mail": "<rect x=\"4\" y=\"7\" width=\"24\" height=\"18\" rx=\"3\"/><path d=\"M5 9l11 8 11-8\"/><circle class=\"cz-dot\" cx=\"26\" cy=\"6\" r=\"2\"/>",
  "pin": "<path d=\"M16 28s9-8.2 9-15a9 9 0 0 0-18 0c0 6.8 9 15 9 15z\"/><circle class=\"cz-dot\" cx=\"16\" cy=\"13\" r=\"3\"/>"
};

export const ICON_NAMES = Object.keys(PATHS);

export function Icon({ name, size, className }: { name: string; size?: 'xs' | 'sm' | 'lg'; className?: string }) {
  const inner = PATHS[name];
  if (!inner) return null;
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      focusable="false"
      className={['cz-ic', size ? `cz-ic--${size}` : '', className ?? ''].filter(Boolean).join(' ')}
      dangerouslySetInnerHTML={{ __html: inner }}
    />
  );
}
