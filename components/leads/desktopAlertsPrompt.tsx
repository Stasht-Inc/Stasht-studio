import { toast } from 'sonner';
import { BellRing } from 'lucide-react';
import { enableWebPush, enableWebPushMessage, getWebPushState } from '../../utils/webPush';
import { isSnoozed, snooze } from '../../utils/desktopAlertsSnooze.js';

// Desktop alerts start off (Chris, 2026-09-24). When someone has an unread lead notification in the bell, we ask whether
// they want them on — once per visit, and again on later visits until they turn them on (no-form conversations,
// 30 Dec 2026). "Not now" hides the offer for 7 days, per user per browser, shared with the Leads page bar
// (DesktopAlertsBar). The old one-time "asked" key is no longer read, so an earlier "Not now" doesn't hide it for good.

const LEAD_TYPES = ['lead_message', 'lead_unassigned', 'lead_assigned', 'lead_reply', 'lead_person_request'];
let askedThisSession = false;

// The signed-in user's id for the per-browser snooze (same lookup the OneSignal login uses).
export function desktopAlertsUserId(): string | null {
  try {
    const u = JSON.parse(localStorage.getItem('stasht_user') || 'null');
    const id = u?.external_user_id ?? u?.id;
    return id != null ? String(id) : null;
  } catch {
    return null;
  }
}

// localStorage, or null where reading it throws (blocked storage): the snooze helpers treat null as "not snoozed".
export function desktopAlertsStorage(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

export function desktopAlertsSnoozed(userId: string | null): boolean {
  return isSnoozed(desktopAlertsStorage(), userId, Date.now());
}

export function snoozeDesktopAlerts(userId: string | null): void {
  snooze(desktopAlertsStorage(), userId, Date.now());
}

export function showEnableResult(result: Awaited<ReturnType<typeof enableWebPush>>): void {
  const msg = enableWebPushMessage(result);
  if (msg.ok) toast.success(msg.text);
  else toast.error(msg.text);
}

export async function maybeAskForDesktopAlerts(notifications: any[]): Promise<void> {
  if (askedThisSession) return;
  const hasUnreadLeadAlert = notifications.some((n) =>
    LEAD_TYPES.includes(String(n?.type)) && !(n?.is_read === true || n?.is_read === 1));
  if (!hasUnreadLeadAlert) return;

  const userId = desktopAlertsUserId();
  if (!userId) return;
  if (desktopAlertsSnoozed(userId)) return;

  // Only ask when it could actually be turned on here and isn't already.
  if ((await getWebPushState()) !== 'off') return;
  if (askedThisSession) return; // another poll got here while we awaited
  askedThisSession = true;

  toast.custom((id) => (
    <div className="w-[360px] max-w-[calc(100vw-2rem)] bg-white rounded-2xl shadow-xl border border-gray-100 p-4">
      <div className="flex items-start gap-3">
        <span className="shrink-0 inline-flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-gray-700">
          <BellRing className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-900">Turn on desktop alerts?</p>
          <p className="mt-1 text-sm text-gray-600">
            You have a new lead notification. Get new leads, assignments and replies on your desktop, even when Studio is in the background.
          </p>
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => {
            toast.dismiss(id);
            snoozeDesktopAlerts(userId);
            toast('You can turn desktop alerts on anytime in Settings → Notification Preferences.');
          }}
          className="flex-1 h-10 rounded-xl bg-white border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          Not now
        </button>
        <button
          type="button"
          onClick={async () => {
            toast.dismiss(id);
            showEnableResult(await enableWebPush());
          }}
          className="flex-1 h-10 rounded-xl bg-[#6C60FF] hover:bg-[#5A4FE5] text-white text-sm font-medium"
        >
          Turn on
        </button>
      </div>
    </div>
  ), { duration: Infinity });
}
