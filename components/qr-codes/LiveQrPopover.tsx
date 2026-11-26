import { useEffect, useRef, useState, type ReactElement } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { ChevronDown, Copy, Download, Facebook, Linkedin, Loader2, Mail, MoreHorizontal, X } from 'lucide-react';
import { toast } from 'sonner';
import { useIsMobile } from '../ui/use-mobile';
import { liveQrAPI } from '../../services/liveQrAPI';
import { LIVE_QR_COPY_ERROR, LIVE_QR_GENERIC_ERROR, LIVE_QR_LABELS as L, liveQrAsCode, type LiveQr } from '../../utils/liveQr';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, BUTTON_SMALL } from '../newsletters/lib/ui';
import { BrandedQr, QrDownloadMenu } from './BrandedQr';
import { QrModerationSwitch } from './QrModerationSwitch';
import { SHARE_TARGETS, shareText, shareUrl, type ShareTarget } from '../../utils/socialShare';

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

      <button type="button" onClick={() => void copy(code.shortUrl)} className={`${BUTTON_SECONDARY} mt-2 w-full`}>
        <Copy className="h-4 w-4" aria-hidden="true" />{L.copy}
      </button>

      <ShareRow url={code.shortUrl} title={title} />
      {footer}
    </div>
  );
}

/** Brand marks for the networks without an image in /public (X, WhatsApp) and the gray Email circle. */
const X_MARK = (
  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="#FFFFFF" aria-hidden="true">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);
const WHATSAPP_MARK = (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="#FFFFFF" aria-hidden="true">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
  </svg>
);
const SHARE_ICONS: Record<ShareTarget, ReactElement> = {
  facebook: <Facebook className="h-5 w-5" fill="#FFFFFF" strokeWidth={0} aria-hidden="true" />,
  x: X_MARK,
  linkedin: <Linkedin className="h-[18px] w-[18px]" fill="#FFFFFF" strokeWidth={0} aria-hidden="true" />,
  whatsapp: WHATSAPP_MARK,
  email: <Mail className="h-5 w-5 text-white" aria-hidden="true" />,
};
/** Filled brand circles, white marks (c26: "nicer UI"). */
const SHARE_BG: Record<ShareTarget | 'more', string> = {
  facebook: 'bg-[#1877F2]',
  x: 'bg-black',
  linkedin: 'bg-[#0A66C2]',
  whatsapp: 'bg-[#25D366]',
  email: 'bg-[#6C60FF]',
  more: 'bg-gray-100',
};
const SHARE_CIRCLE = 'flex h-11 w-11 items-center justify-center rounded-full shadow-sm transition-transform group-hover:scale-105 group-hover:shadow-md group-focus-visible:ring-2 group-focus-visible:ring-[#6C60FF] group-focus-visible:ring-offset-2';
const SHARE_ITEM = 'group flex flex-col items-center gap-1 rounded-lg focus:outline-none';

/** Share the live link (c26, Chris 26 Nov 2026: "nicer UI"): a row of round brand buttons — the published link's networks
 *  + WhatsApp and Email; More (the phone's own share sheet) when the browser has one. */
function ShareRow({ url, title }: { url: string; title: string }) {
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const open = (target: ShareTarget) => {
    const href = shareUrl(target, url, title);
    if (target === 'email') window.location.href = href;
    else window.open(href, '_blank', 'noopener,noreferrer,width=800,height=600');
  };
  return (
    <div className="mt-4 border-t border-gray-100 pt-3" data-live-qr-share>
      <p className="mb-2 text-xs font-medium text-gray-500">Share</p>
      <div className="grid grid-cols-6 justify-items-center gap-y-3">
        {SHARE_TARGETS.map((t) => (
          <button key={t.target} type="button" className={SHARE_ITEM} aria-label={`Share on ${t.label}`} onClick={() => open(t.target)} data-share-target={t.target}>
            <span className={`${SHARE_CIRCLE} ${SHARE_BG[t.target]}`}>{SHARE_ICONS[t.target]}</span>
            <span className="whitespace-nowrap text-xs leading-none tracking-tight text-gray-600" aria-hidden="true">{t.label}</span>
          </button>
        ))}
        {canNativeShare ? (
          <button type="button" className={SHARE_ITEM} aria-label="More share options" data-share-target="more"
            onClick={() => { void navigator.share({ title, text: shareText(title), url }).catch(() => {}); }}>
            <span className={`${SHARE_CIRCLE} ${SHARE_BG.more}`}><MoreHorizontal className="h-5 w-5 text-gray-700" aria-hidden="true" /></span>
            <span className="whitespace-nowrap text-xs leading-none tracking-tight text-gray-600" aria-hidden="true">More</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
