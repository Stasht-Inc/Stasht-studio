import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { NlResult } from './lib/apiResult';
import { previewSizeHint } from './lib/sendChecks';
import ComposerDialog from './ComposerDialog';
import DeviceToggle, { type PreviewDevice } from './DeviceToggle';

/**
 * The server's exact email HTML (POST /newsletters/{id}/preview, tracking links off). The ONLY place server HTML
 * is shown, and only inside a sandboxed iframe (no scripts, no same-origin access). Chris (16 Dec 2026): its links
 * work, each opening in a new tab (a <base target> and allow-popups; the new tab is a normal page, not sandboxed).
 */
export function withLinksInNewTab(html: string): string {
  const base = '<base target="_blank">';
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (head) => head + base) : base + html;
}
export default function PreviewDialog({ open, onOpenChange, load }: {
  open: boolean;
  onOpenChange(open: boolean): void;
  load(): Promise<NlResult<{ html: string; size_kb?: number }>>;
}) {
  const [html, setHtml] = useState<string | null>(null);
  const [sizeHint, setSizeHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [device, setDevice] = useState<PreviewDevice>('desktop');
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setHtml(null);
    setError(null);
    setSizeHint(null);
    loadRef.current().then((res) => {
      if (cancelled) return;
      if (res.ok && typeof res.data?.html === 'string') {
        setHtml(res.data.html);
        setSizeHint(previewSizeHint(res.data.size_kb));
      }
      else setError(res.error ?? 'The preview could not be made. Try again.');
    });
    return () => { cancelled = true; };
  }, [open]);

  return (
    <ComposerDialog open={open} onOpenChange={onOpenChange} wide title="Exact email preview"
      description="The email exactly as people will get it. Links open in a new tab.">
      {/* On a phone the dialog is already phone width. */}
      <div className="mb-3 hidden justify-end sm:flex"><DeviceToggle value={device} onChange={setDevice} /></div>
      {sizeHint && html !== null ? (
        <p role="status" className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">{sizeHint}</p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : html === null ? (
        <div className="flex h-[40vh] items-center justify-center gap-2 text-sm text-gray-600"><Loader2 className="h-5 w-5 animate-spin text-[#6C60FF]" aria-hidden="true" />Making the preview…</div>
      ) : (
        <iframe title="Exact email preview" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={withLinksInNewTab(html)}
          className={`mx-auto block h-[65vh] rounded-lg border border-gray-200 bg-white ${device === 'phone' ? 'w-[375px] max-w-full' : 'w-full'}`} />
      )}
    </ComposerDialog>
  );
}
