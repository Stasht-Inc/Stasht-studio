import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { Alert, AlertDescription } from '../ui/alert';
import { DESKTOP_ALERTS_BLOCKED_TEXT, enableWebPush, getWebPushState } from '../../utils/webPush';
import { desktopAlertsSnoozed, desktopAlertsUserId, showEnableResult, snoozeDesktopAlerts } from './desktopAlertsPrompt';

// Top of the Leads page (no-form conversations, 30 Dec 2026): desktop alerts are offered here until someone turns them
// on. Off → "Turn on" / "Not now"; blocked by the browser → how to allow them, with "Dismiss"; on, or not available on
// this address / in this browser → nothing. "Not now" / "Dismiss" hide it for 7 days per user per browser (the same
// snooze as the bell toast). Studio's amber notice look (TrialBanner).
export default function DesktopAlertsBar() {
  const [state, setState] = useState<'loading' | 'off' | 'blocked' | 'hidden'>('loading');
  const [busy, setBusy] = useState(false);
  const userId = desktopAlertsUserId();

  useEffect(() => {
    let cancelled = false;
    if (!userId || desktopAlertsSnoozed(userId)) { setState('hidden'); return undefined; }
    getWebPushState().then((s) => {
      if (cancelled) return;
      setState(s === 'off' ? 'off' : s === 'blocked' ? 'blocked' : 'hidden');
    });
    return () => { cancelled = true; };
  }, [userId]);

  if (state === 'loading' || state === 'hidden') return null;

  const notNow = () => {
    snoozeDesktopAlerts(userId);
    setState('hidden'); // also covers blocked storage, where the snooze can't be kept
  };

  const turnOn = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await enableWebPush();
      showEnableResult(result);
      if (result === 'on' || result === 'unsupported') setState('hidden');
      else if (result === 'blocked') setState('blocked');
      // 'failed': the offer stays so they can try again
    } finally {
      setBusy(false);
    }
  };

  const blocked = state === 'blocked';
  const button = 'font-medium text-amber-800 hover:text-amber-900 underline cursor-pointer bg-transparent border-none p-0 disabled:opacity-60 disabled:cursor-wait';

  return (
    <div className="w-full mb-3" data-desktop-alerts-bar={blocked ? 'blocked' : 'off'}>
      <Alert role="status" className="border-amber-200 bg-amber-50 text-amber-800 !justify-start !text-left w-full">
        <BellRing className="h-4 w-4 text-amber-600" />
        <AlertDescription className="text-amber-700 !text-left">
          <span>
            {blocked ? DESKTOP_ALERTS_BLOCKED_TEXT : 'Get new chats and leads on your desktop.'}
            {!blocked && (
              <button type="button" onClick={turnOn} disabled={busy} className={`${button} ml-2`}>
                Turn on
              </button>
            )}
            <button type="button" onClick={notNow} disabled={busy} className={`${button} ml-3`}>
              {blocked ? 'Dismiss' : 'Not now'}
            </button>
          </span>
        </AlertDescription>
      </Alert>
    </div>
  );
}
