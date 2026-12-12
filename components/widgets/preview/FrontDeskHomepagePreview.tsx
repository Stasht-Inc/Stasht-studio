import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowLeft, ExternalLink, Globe, LockKeyhole, Maximize2, Minimize2, Monitor, RotateCcw } from 'lucide-react';
import { Button } from '../../ui/button';
import type { WidgetBubblePosition } from '../../../services/widgetsAPI';
import type { WidgetPreviewValues } from '../WidgetPreview';
import { homepageUrl } from '../widgetHelpers';

/** The preview frame's window name: public/widget-loader.js installs nothing in a window with it. */
export const PREVIEW_FRAME_NAME = 'stasht-front-desk-preview';

// Chris's "Front Desk on your homepage" screen (prototype FrontDeskHomepagePreview.tsx), opened from an Allowed
// domains row's "Preview" link. It replaces the widget editor inside the Front Desk modal (D16): the visitor's view
// of https://{domain}/ in a desktop browser frame, with the current unsaved widget look over it.

export interface HomepageChatSlot {
  look: WidgetPreviewValues;
  publicId: string | null;
  position: WidgetBubblePosition;
  fullscreen: boolean;
  // The page shown (Chris, 9 Dec 2026): '/' or a flow's page, so its page flow can pop up. `visit` changes on every
  // page change and reload: a new visit, so the chat starts over.
  path: string;
  visit: number;
  // The page's own box (Chris's "Front-end launcher", 11 Dec 2026): the Tab and the Side bookmark are drawn here, on the
  // page's edges, not in the 28 px corner slot. null until it has mounted.
  edgeLayer?: HTMLElement | null;
}

/** The address a page pattern loads in the frame: a whole section (/inventory/*) opens at its start (/inventory/). */
export function framePath(path: string): string {
  return path.endsWith('*') ? path.slice(0, -1) : path;
}

const icon = 'h-4 w-4 shrink-0';

export default function FrontDeskHomepagePreview({
  domain,
  look,
  publicId,
  onBack,
  renderChat,
  pages = [],
  initialPath = '/',
}: {
  domain: string;
  look: WidgetPreviewValues;
  publicId: string | null; // null = the widget isn't saved yet
  onBack: () => void;
  // The test chat (Task 16) — rendered over the frame at the widget's bottom corner. Nothing is shown without it.
  renderChat?: (slot: HomepageChatSlot) => ReactNode;
  // Pages with a context flow (besides the home page), offered in the address bar so a flow can be shown in a demo.
  pages?: string[];
  initialPath?: string;
}) {
  const [reloadKey, setReloadKey] = useState(0);
  const [path, setPath] = useState(initialPath);
  const [fullscreen, setFullscreen] = useState(false);
  const [edgeLayer, setEdgeLayer] = useState<HTMLDivElement | null>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const regionRef = useRef<HTMLElement>(null);
  const enterRef = useRef<HTMLButtonElement>(null);
  const exitRef = useRef<HTMLButtonElement>(null);
  const nativeFullscreenRef = useRef(false); // the browser's full screen was on for our region
  const wasFullscreenRef = useRef(false);
  const host = domain.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  const url = homepageUrl(host) + framePath(path).replace(/^\//, '');
  const choices = ['/', ...pages.filter((p) => p !== '/')];
  const openLabel = path === '/' ? 'Open homepage' : 'Open page';
  const left = look.position === 'bottom-left';

  useEffect(() => { backRef.current?.focus(); }, []);

  // Focus follows full screen: onto "Exit full screen" when it opens, back to "Full screen" when it closes.
  useEffect(() => {
    if (fullscreen) exitRef.current?.focus();
    else if (wasFullscreenRef.current) enterRef.current?.focus();
    wasFullscreenRef.current = fullscreen;
  }, [fullscreen]);

  const exitFullscreen = () => {
    setFullscreen(false);
    if (document.fullscreenElement && document.fullscreenElement === regionRef.current) document.exitFullscreen().catch(() => {});
  };

  // Esc leaves full screen; outside full screen it goes Back (the prototype's dialog does the same). Captured on
  // window and stopped, so the Front Desk modal's own Esc (close) never sees it while this screen is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (fullscreen) exitFullscreen();
      else onBack();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // exitFullscreen only reads refs and a state setter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullscreen, onBack]);

  // Leaving the browser's full screen another way (its own Esc, a gesture) leaves ours too.
  useEffect(() => {
    const region = regionRef.current;
    const onChange = () => {
      if (document.fullscreenElement === region) nativeFullscreenRef.current = true;
      else if (nativeFullscreenRef.current) {
        nativeFullscreenRef.current = false;
        setFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      if (region && document.fullscreenElement === region) document.exitFullscreen().catch(() => {});
    };
  }, []);

  const enterFullscreen = () => {
    setFullscreen(true);
    if (!document.fullscreenElement && regionRef.current?.requestFullscreen) regionRef.current.requestFullscreen().catch(() => {});
  };

  return (
    <div data-fdp-root className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-gray-100 text-gray-900">
      <header className={fullscreen ? 'hidden' : 'flex shrink-0 flex-wrap items-center gap-3 border-b border-gray-200 bg-white px-5 py-4'}>
        <Button ref={backRef} type="button" variant="ghost" aria-label="Back to Front Desk settings" className="h-11 w-11 p-0" onClick={onBack}>
          <ArrowLeft className="h-5 w-5 shrink-0" />
        </Button>
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F0EEFF] text-[#5A4FE5]">
          <Monitor className="h-5 w-5 shrink-0" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold">Front Desk on your homepage</h2>
          <p className="mt-1 text-sm text-gray-600">Try the desktop visitor experience with your current widget settings.</p>
        </div>
        <span className="rounded-full border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-800">Preview · not installed</span>
        <Button variant="link" asChild className="min-h-11 text-gray-900">
          <a href={url} target="_blank" rel="noopener noreferrer">
            {openLabel}
            <ExternalLink className={icon} />
          </a>
        </Button>
      </header>
      <div className={fullscreen ? 'hidden' : 'shrink-0 border-b border-amber-200 bg-amber-50 px-6 py-2 text-sm leading-6 text-amber-950'}>
        Some websites block embedded previews. If the page doesn't appear, use {openLabel}. This preview does not change your website.
      </div>
      <main
        ref={regionRef}
        aria-label="Desktop homepage preview"
        className={fullscreen ? 'relative h-full min-h-0 w-full flex-1 overflow-hidden bg-white text-gray-900' : 'min-h-0 flex-1 overflow-hidden p-3 lg:p-4'}
      >
        <div
          className={fullscreen
            ? 'flex h-full min-h-0 w-full flex-col overflow-hidden bg-white'
            : 'mx-auto flex h-full min-h-0 w-full max-w-[1600px] flex-col overflow-hidden rounded-2xl border border-gray-300 bg-white shadow-lg'}
        >
          <div className={fullscreen ? 'hidden' : 'flex h-14 shrink-0 items-center gap-3 border-b border-gray-200 bg-gray-50 px-4'}>
            <div className="flex gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
              <span className="h-2.5 w-2.5 rounded-full bg-green-500" />
            </div>
            <Button type="button" variant="ghost" aria-label="Reload homepage preview" className="h-11 w-11 p-0" onClick={() => setReloadKey((k) => k + 1)}>
              <RotateCcw className={icon} />
            </Button>
            <div className="mx-auto flex min-w-0 flex-1 items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 focus-within:ring-2 focus-within:ring-[#6C60FF]">
              <LockKeyhole className={icon} />
              {choices.length > 1 ? (
                <select
                  aria-label="Page"
                  value={path}
                  onChange={(e) => { setPath(e.target.value); setReloadKey((k) => k + 1); }}
                  className="min-w-0 flex-1 cursor-pointer truncate bg-transparent text-center text-sm text-gray-600 focus-visible:outline-none"
                >
                  {choices.map((p) => <option key={p} value={p}>{homepageUrl(host) + p.replace(/^\//, '')}</option>)}
                </select>
              ) : <span className="truncate">{url}</span>}
            </div>
            <span className="flex items-center gap-2 text-xs text-gray-600">
              <Monitor className={icon} />
              Desktop
            </span>
            <Button
              ref={enterRef}
              type="button"
              variant="outline"
              aria-label="Enter full screen"
              aria-pressed={fullscreen}
              className="min-h-11 gap-2 bg-white text-gray-900"
              onClick={enterFullscreen}
            >
              <Maximize2 className={icon} aria-hidden="true" />
              <span className="hidden sm:inline">Full screen</span>
            </Button>
          </div>
          <div className="relative min-h-0 flex-1 overflow-hidden bg-white">
            {fullscreen && (
              <Button
                ref={exitRef}
                type="button"
                variant="outline"
                aria-label="Exit full screen"
                title="Exit full screen (Esc)"
                className="absolute right-4 top-4 z-20 min-h-11 gap-2 rounded-xl border-gray-300 bg-white text-gray-900 shadow-lg hover:bg-gray-100"
                onClick={exitFullscreen}
              >
                <Minimize2 className={icon} aria-hidden="true" />
                Exit full screen
                <span className="rounded border border-gray-300 px-1.5 py-0.5 text-xs text-gray-600">Esc</span>
              </Button>
            )}
            <div className="absolute inset-0 overflow-auto">
              <iframe
                key={reloadKey}
                src={url}
                title={`${host} homepage`}
                // The site's own Front Desk stays out of this frame (widget-loader.js skips this window name, which the
                // frame keeps across the site's own links): only the preview's widget shows (Chris, 12 Dec 2026).
                name={PREVIEW_FRAME_NAME}
                sandbox="allow-scripts allow-same-origin allow-forms"
                referrerPolicy="no-referrer"
                className="h-full w-full min-w-[1024px] border-0 bg-white"
              />
            </div>
            {/* The Tab and the Side bookmark sit on the page's edges (FrontDeskPreviewChat draws them in here). */}
            {renderChat && <div ref={setEdgeLayer} className="pointer-events-none absolute inset-0 z-10" data-edge-layer="" />}
            {renderChat && (
              // The widget's corner, 28 px from the page's edges as on a customer's site (Chris's Front Desk design).
              <div
                className={`absolute bottom-7 z-10 flex max-h-[calc(100%-3.5rem)] w-[360px] max-w-[calc(100%-3.5rem)] flex-col ${
                  left ? 'left-7 items-start' : 'right-7 items-end'
                }`}
              >
                {renderChat({ look, publicId, position: look.position, fullscreen, path, visit: reloadKey, edgeLayer })}
              </div>
            )}
          </div>
        </div>
      </main>
      <footer className={fullscreen ? 'hidden' : 'flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-gray-200 bg-white px-6 py-3 text-sm text-gray-600'}>
        <span className="flex items-center gap-2">
          <Globe className={icon} />
          {host}
        </span>
        <span>Click the chat bubble to test Front Desk. No real messages are sent.</span>
      </footer>
    </div>
  );
}
