// Chris, 26 Nov 2026 (point 7): on a phone the open campaign page should be dark all the way to the top, like the app —
// not a pale grey band behind the status bar. The browser paints that band from the theme-color meta (Android Chrome,
// iOS Safari up to 18, a home-screen app) or from the page's own background (iOS 26 Safari, and the rubber-band
// overscroll above the cover). darkenStatusBar sets both to black and hands back a function that puts them back as they
// were (MemoryDetailsPage: while it is open on a phone). Pure DOM, so `node --test` can drive it with a stand-in document.

export interface DarkStatusBarDoc {
  documentElement: { style: { backgroundColor: string } };
  head: { appendChild(node: any): unknown };
  querySelectorAll(selector: string): ArrayLike<any>;
  createElement(tag: string): any;
}

export const DARK_STATUS_BAR = '#000000';

export function darkenStatusBar(doc: DarkStatusBarDoc, color: string = DARK_STATUS_BAR): () => void {
  const metas: any[] = Array.from(doc.querySelectorAll('meta[name="theme-color"]'));
  const saved = metas.map((m) => m.getAttribute('content') as string | null);
  let created: any = null;
  if (metas.length === 0) {
    created = doc.createElement('meta');
    created.setAttribute('name', 'theme-color');
    doc.head.appendChild(created);
    metas.push(created);
    saved.push(null);
  }
  metas.forEach((m) => m.setAttribute('content', color));
  const html = doc.documentElement.style;
  const prevBg = html.backgroundColor;
  html.backgroundColor = color;

  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    metas.forEach((m, i) => {
      if (m === created) { m.remove?.(); return; }
      if (saved[i] == null) m.removeAttribute('content'); else m.setAttribute('content', saved[i]);
    });
    html.backgroundColor = prevBg;
  };
}
