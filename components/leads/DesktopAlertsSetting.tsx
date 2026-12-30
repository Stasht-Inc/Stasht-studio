import { useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { desktopAlertsUnavailableText, disableWebPush, enableWebPush, getWebPushState, type WebPushState } from '../../utils/webPush';
import { showEnableResult } from './desktopAlertsPrompt';

// "Desktop alerts" row in Settings → Notification Preferences (Chris, 2026-09-24:
// moved off the Leads page, off by default). It's a per-browser OneSignal
// subscription rather than an account preference, so it applies straight away
// instead of waiting for the section's Save button.
export default function DesktopAlertsSetting({ variant }: { variant: 'pill' | 'switch' }) {
  const [state, setState] = useState<WebPushState | 'loading'>('loading');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getWebPushState().then((s) => { if (!cancelled) setState(s); });
    return () => { cancelled = true; };
  }, []);

  const toggle = async () => {
    setBusy(true);
    try {
      if (state === 'on') {
        setState(await disableWebPush());
        toast.success('Desktop alerts turned off for this browser');
      } else {
        const result = await enableWebPush();
        showEnableResult(result);
        // The honest state after the attempt (a failed enable stays Off; an unavailable one shows why).
        setState(result === 'on' ? 'on' : result === 'blocked' ? 'blocked' : result === 'unsupported' ? 'unavailable' : await getWebPushState());
      }
    } finally {
      setBusy(false);
    }
  };

  const on = state === 'on';
  const note =
    state === 'unavailable' ? desktopAlertsUnavailableText()
    : state === 'blocked' ? 'Blocked in this browser — allow notifications in site settings'
    : null;

  let control: ReactNode;
  if (state === 'loading' || busy) {
    control = <Loader2 className="w-5 h-5 animate-spin text-gray-400" aria-label="Loading" />;
  } else if (note) {
    control = <span className="text-sm text-gray-500">Off</span>;
  } else if (variant === 'switch') {
    control = (
      <span className="inline-flex items-center gap-2">
      <span className="text-sm text-gray-500" data-desktop-alerts-status="">{on ? 'On' : 'Off'}</span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Desktop alerts"
        onClick={toggle}
        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${on ? 'bg-[#202224]' : 'bg-gray-200'}`}
      >
        <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${on ? 'translate-x-6' : 'translate-x-1'}`} />
      </button>
      </span>
    );
  } else {
    control = (
      <button
        type="button"
        onClick={toggle}
        aria-pressed={on}
        className={`px-4 py-1 rounded-full text-sm font-medium transition-colors text-white ${on ? 'bg-green-500' : 'bg-red-500'}`}
      >
        {on ? 'On' : 'Off'}
      </button>
    );
  }

  return (
    <div className="flex justify-between items-center gap-4">
      <div className="min-w-0">
        <span className="text-gray-700">{variant === 'pill' ? 'Desktop Alerts:' : 'Desktop Alerts'}</span>
        <p className="text-xs text-gray-500 mt-1">{note ?? 'New leads, assignments and replies, in this browser'}</p>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}
