// A page-flow chat sent with no message typed is saved with the server's placeholder "Started from /page" (or
// "Started from your website") as the visitor's message, so the chat has something to answer. It is not the visitor's
// words: the widget, the builder preview and Studio's Leads thread show it as a small note (Deepak 16 Dec 2026).
// Same rule as public/widget-core.js flowStartedNote.

/** '/' or the path for a placeholder, '' for "your website", else null (a real message). */
export function flowStartedPage(body: unknown): string | null {
  if (typeof body !== 'string') return null;
  const text = body.trim();
  if (text === 'Started from your website') return '';
  const m = /^Started from (\/\S{0,200})$/.exec(text);
  return m ? m[1] : null;
}

/** "Chat started on the home page" / "Chat started on /financing" / "Chat started on your website", else null. */
export function flowStartedNote(body: unknown): string | null {
  const page = flowStartedPage(body);
  if (page === null) return null;
  if (page === '') return 'Chat started on your website';
  return page === '/' ? 'Chat started on the home page' : `Chat started on ${page}`;
}
