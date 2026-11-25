import { useEffect, useRef, useState, type ReactElement } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { ChevronDown, Copy, Download, Loader2, Share2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useIsMobile } from '../ui/use-mobile';
import { liveQrAPI } from '../../services/liveQrAPI';
import { LIVE_QR_COPY_ERROR, LIVE_QR_GENERIC_ERROR, LIVE_QR_LABELS as L, liveQrAsCode, type LiveQr } from '../../utils/liveQr';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, BUTTON_SMALL } from '../newsletters/lib/ui';
import { BrandedQr, QrDownloadMenu } from './BrandedQr';
import { QrModerationSwitch } from './QrModerationSwitch';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { keyboardOnlyFocusReturn } from '../../utils/menuFocus';
import { SHARE_TARGETS, shareText, shareUrl } from '../../utils/socialShare';

// A campaign's live QR code (Chris, 25 Nov 2026), from the campaign page's QR Code button: the account QR popover's
// look (components/qr-codes/QrCodePopover: a popover on desktop, a bottom sheet on phones; the same branded code,
// Download menu and Moderation switch), for THIS campaign — Download, Copy link, Share (social), Moderation
// (moderation_editable). N3 (Deepak 25 Nov 2026): no Turn off; a code turned off earlier still shows "QR code is off" +
// Turn on (a new code). Asks the API only when it opens.

const SHEET_Z = 'z-[10002]';
const FLOAT_Z = 'z-[10003]';
const QR_SIZE = 200;

export interface LiveQrPopoverProps {
  memoryId: number;
  /** The campaign's title: names the downloads ("qr-<title>.png"). */
  title: string;
  open: boolean;
  onOpenChange(open: boolean): void;
  /** The campaign's moderation changed here (also called with the old value when a save fails and rolls back). */
  onModerationChange(on: boolean): void;
  /** The QR Code button (optional: on phones the sheet may be opened from a menu instead). */
  children?: ReactElement;
}

export default function LiveQrPopover({ memoryId, title, open, onOpenChange, onModerationChange, children }: LiveQrPopoverProps) {
  const isMobile = useIsMobile();
  const panel = (sheet: boolean) => (
    <LiveQrPanel memoryId={memoryId} title={title} floatLayer={sheet ? FLOAT_Z : 'z-[60]'} onModerationChange={onModerationChange} />
  );

  if (isMobile) {
    return (
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        {children ? <Dialog.Trigger asChild>{children}</Dialog.Trigger> : null}
        <Dialog.Portal>
          <Dialog.Overlay className={`fixed inset-0 ${SHEET_Z} bg-black/40 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0`} />
          <Dialog.Content
            aria-describedby={undefined}
            data-live-qr="sheet"
            className={`fixed inset-x-0 bottom-0 ${SHEET_Z} flex max-h-[90dvh] flex-col rounded-t-2xl bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl focus:outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom data-[state=closed]:duration-200 data-[state=open]:duration-300`}
          >
            <div className="mx-auto mt-2 h-1 w-10 flex-shrink-0 rounded-full bg-gray-300" aria-hidden="true" />
            <div className="flex flex-shrink-0 items-center justify-between px-4 pb-1 pt-2">
              <Dialog.Title className="text-lg font-semibold text-gray-900">{L.button}</Dialog.Title>
              <Dialog.Close aria-label="Close" className="-mr-1.5 inline-flex h-9 w-9 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6C60FF]/40">
                <X className="h-5 w-5" />
              </Dialog.Close>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">{panel(true)}</div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {children ? <PopoverPrimitive.Trigger asChild>{children}</PopoverPrimitive.Trigger> : null}
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          aria-label={L.button}
          data-live-qr="popover"
          className="z-50 max-h-[var(--radix-popover-content-available-height)] w-[360px] overflow-y-auto rounded-xl border border-gray-200 bg-white p-4 shadow-xl outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
        >
          {panel(false)}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/** What the popover / sheet shows: mounted on open, so each open asks the API afresh. */
function LiveQrPanel({ memoryId, title, floatLayer, onModerationChange }: {
  memoryId: number;
  title: string;
  floatLayer: string;
  onModerationChange(on: boolean): void;
}) {
  const [state, setState] = useState<LiveQr | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<'on' | null>(null);
  const [moderationSaving, setModerationSaving] = useState(false);
  /** The last action's failure: at the bottom of the card. */
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);

  useEffect(() => {
    const id = ++request.current;
    setState(null);
    setLoadError(null);
    void liveQrAPI.get(memoryId).then((res) => {
      if (id !== request.current) return;
      if (res.ok && res.data) setState(res.data);
      else setLoadError(res.error ?? LIVE_QR_GENERIC_ERROR);
    });
  }, [memoryId, attempt]);

  const turnOn = async () => {
    if (busy) return;
    setError(null);
    setBusy('on');
    const res = await liveQrAPI.turnOn(memoryId);
    setBusy(null);
    if (res.ok && res.data) setState(res.data);
    else setError(res.error ?? LIVE_QR_GENERIC_ERROR);
  };

  /** Optimistic, rolled back (with a toast) when the save fails — like the account QR popover's switch. */
  const setModeration = async (on: boolean) => {
    if (!state || moderationSaving) return;
    const before = state.moderationEnabled;
    setError(null);
    setModerationSaving(true);
    setState((s) => (s ? { ...s, moderationEnabled: on } : s));
    onModerationChange(on);
    const res = await liveQrAPI.setModeration(memoryId, on);
    setModerationSaving(false);
    if (!res.ok) {
      setState((s) => (s ? { ...s, moderationEnabled: before } : s));
      onModerationChange(before);
      const message = res.error ?? LIVE_QR_GENERIC_ERROR;
      setError(message);
      toast.error(message);
    }
  };

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(L.copied);
    } catch {
      toast.error(LIVE_QR_COPY_ERROR);
    }
  };

  if (loadError) {
    return (
      <div role="alert" className="py-8 text-center" data-live-qr-error>
        <p className="text-sm text-gray-700">{loadError}</p>
        <button type="button" onClick={() => setAttempt((a) => a + 1)} className={`${BUTTON_SMALL} mt-3`}>{L.retry}</button>
      </div>
    );
  }
  if (!state) {
    return <p role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-gray-600"><Loader2 className="h-5 w-5 animate-spin text-[#6C60FF]" aria-hidden="true" />{L.loading}</p>;
  }

  const code = liveQrAsCode(state, memoryId, title);
  const footer = error ? <p role="alert" className="mt-3 text-center text-xs text-red-600" data-live-qr-action-error>{error}</p> : null;

  if (!code) {
    return (
      <div className="flex flex-col items-center py-6 text-center" data-live-qr-state="off">
        <p className="text-sm text-gray-700">{L.off}</p>
        <button type="button" onClick={() => void turnOn()} disabled={busy !== null} className={`${BUTTON_PRIMARY} mt-4`}>
          {busy === 'on' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}{L.turnOn}
        </button>
        {footer}
      </div>
    );
  }

  return (
    <div className="flex flex-col" data-live-qr-state="on">
      <div className="mx-auto overflow-hidden rounded-xl border border-gray-200 bg-white" data-live-qr-code={code.publicCode}>
        <BrandedQr code={code} size={QR_SIZE} label="Campaign QR code" />
      </div>

      {state.moderationEditable ? (
        <QrModerationSwitch idPrefix="live-qr" checked={state.moderationEnabled} disabled={moderationSaving || busy !== null}
          onChange={(on) => void setModeration(on)} />
      ) : null}

      <QrDownloadMenu code={code} contentClassName={floatLayer} disabled={busy !== null}>
        <button type="button" className={`${BUTTON_PRIMARY} mt-4 w-full`}>
          <Download className="h-4 w-4" aria-hidden="true" />{L.download}<ChevronDown className="h-4 w-4 opacity-80" aria-hidden="true" />
        </button>
      </QrDownloadMenu>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => void copy(code.shortUrl)} className={BUTTON_SECONDARY}>
          <Copy className="h-4 w-4" aria-hidden="true" />{L.copy}
        </button>
        <ShareMenu url={code.shortUrl} title={title} contentClassName={floatLayer}>
          <button type="button" className={BUTTON_SECONDARY} data-live-qr-share>
            <Share2 className="h-4 w-4" aria-hidden="true" />Share
          </button>
        </ShareMenu>
      </div>
      {footer}
    </div>
  );
}

/** Share the live link (N3): the published link's networks + WhatsApp and Email; the phone's own share sheet when it has one. */
function ShareMenu({ url, title, contentClassName, children }: { url: string; title: string; contentClassName: string; children: ReactElement }) {
  const item = 'cursor-pointer hover:bg-[#6C60FF]/5';
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const open = (target: (typeof SHARE_TARGETS)[number]['target']) => {
    const href = shareUrl(target, url, title);
    if (target === 'email') window.location.href = href;
    else window.open(href, '_blank', 'noopener,noreferrer,width=800,height=600');
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={`w-56 rounded-md border border-gray-200 bg-white shadow-lg ${contentClassName}`} onCloseAutoFocus={keyboardOnlyFocusReturn} data-live-qr-share-menu>
        {SHARE_TARGETS.map((t) => (
          <DropdownMenuItem key={t.target} className={item} onSelect={() => open(t.target)}>{t.label}</DropdownMenuItem>
        ))}
        {canNativeShare ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem className={item} onSelect={() => { void navigator.share({ title, text: shareText(title), url }).catch(() => {}); }}>More…</DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
