import { lazy, Suspense, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Alert, AlertTitle, AlertDescription } from './ui/alert';
import { toast } from 'sonner';
import { apiRequest, dashboardAPI } from '../utils/authUtils';
import { useAuth } from '../contexts/AuthContext';
import { useProperty } from '../contexts/PropertyContext';
import {
  ADD_CARD_NOTICE, PAY_NOW_CANCEL, PAY_NOW_DONE, PAY_NOW_FAILED, cardOnFileFrom, checkoutUrlFrom, openInvoiceFrom, payReturnFrom, pickTrial,
  showAddCardNotice, showPayNow, trialBannerFrom, trialBannerText, trialEndDate,
} from '../utils/trialBanner';
import { cachedPaymentMethods } from '../utils/paymentMethodsCache';
import { cachedTrialStatus, clearTrialStatusCache } from '../utils/trialStatusCache';
import { ACCOUNT_STATE_CLEARED_EVENT } from '../utils/accountState';
import { stripeApi } from '../utils/stripeApi';
import { planCoveredBy } from '../utils/effectivePlan';

// Billing's Add Payment Method modal, loaded only when opened from the banner (it loads Stripe.js).
const AddPaymentMethodModal = lazy(() => import('./AddPaymentMethodModal'));

// The free-trial banner (Chris, 29 Oct / 4 Nov 2026), on every signed-in page since c26 (Chris, 26 Nov 2026: "needs to go
// everywhere not just on Stats"); App renders it once above the page. Moved here unchanged from components/Dashboard:
// Studio's amber notice; days left while the trial runs, "Trial ended" after; the Add Payment Method line only while a
// trial runs without a card valid at its end. Data asked once per login and view (utils/trialStatusCache).

// Back from Stripe's Checkout (Pay now, Chris 17 Dec 2026): read once when Studio loads, before any routing can drop the
// query, then taken off the address bar. "done" hides Pay now for this visit while Stripe's webhook starts the billing.
let payReturn = typeof window !== 'undefined' ? payReturnFrom(window.location.search) : null;
if (payReturn && typeof window !== 'undefined') {
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('pay_now');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  } catch { /* leave the address as it is */ }
}
const paidThisVisit = payReturn === 'done';

interface TrialStatus {
  data: any;
  covered: boolean;
}

export default function TrialBanner({ className = '' }: { className?: string }) {
  const { isAuthenticated, isLoading: authLoading, user } = useAuth();
  const { viewType, currentProperty } = useProperty();
  const [status, setStatus] = useState<TrialStatus | null>(null);
  // Card on file (GET /stripe/payment-methods), asked only when the running-trial banner shows; null = unknown.
  const [cardOnFile, setCardOnFile] = useState<boolean | null>(null);
  const [showAddCard, setShowAddCard] = useState(false);
  const [reload, setReload] = useState(0);
  const [paying, setPaying] = useState(false);

  // The toast for a return from Stripe (once), and a fresh look a little later: the webhook ends the trial, so the banner goes.
  useEffect(() => {
    if (!isAuthenticated || authLoading || !payReturn) return undefined;
    const back = payReturn;
    payReturn = null;
    window.setTimeout(() => (back === 'done' ? toast.success(PAY_NOW_DONE, { duration: 8000 }) : toast.info(PAY_NOW_CANCEL, { duration: 6000 })), 500);
    if (back !== 'done') return undefined;
    const t = window.setTimeout(() => { clearTrialStatusCache(); setReload((n) => n + 1); }, 6000);
    return () => window.clearTimeout(t);
  }, [isAuthenticated, authLoading]);

  const payNow = async () => {
    if (paying) return;
    setPaying(true);
    try {
      const res: any = await apiRequest('/billing/custom-plan/pay-now', { method: 'POST' });
      const url = checkoutUrlFrom(res);
      if (url) {
        window.location.assign(url);
        return; // leaving for Stripe
      }
      toast.error(res?.message || PAY_NOW_FAILED);
    } catch {
      toast.error(PAY_NOW_FAILED);
    }
    setPaying(false);
  };

  // Sign-out / sign-in: forget the previous account's answer.
  useEffect(() => {
    const onCleared = () => { clearTrialStatusCache(); setStatus(null); setCardOnFile(null); setReload((n) => n + 1); };
    window.addEventListener(ACCOUNT_STATE_CLEARED_EVENT, onCleared);
    return () => window.removeEventListener(ACCOUNT_STATE_CLEARED_EVENT, onCleared);
  }, []);

  const view = viewType === 'property' && currentProperty ? `property:${currentProperty.id}` : 'personal';
  useEffect(() => {
    if (!isAuthenticated || authLoading) { setStatus(null); return; }
    let cancelled = false;
    const token = localStorage.getItem('stasht_token');
    const load = async () => {
      try {
        const next = await cachedTrialStatus<TrialStatus>(token ? `${token}|${view}` : null, async () => {
          const [res, storage] = await Promise.all([
            dashboardAPI.getProperties(),
            dashboardAPI.getStorageOverview().catch(() => null),
          ]);
          if (res && (res as any).success === false) throw new Error('properties failed');
          const d = (res as any)?.data?.data || (res as any)?.data || {};
          const overview = (storage as any)?.data?.data?.storage_overview || (storage as any)?.data?.storage_overview;
          // Covered by its main account (a salesperson on the main account's plan): no banner (utils/effectivePlan).
          return { data: d, covered: !!planCoveredBy(overview) };
        });
        if (cancelled) return;
        setStatus(next);
        const banner = next && !next.covered ? trialBannerFrom(next.data) : null;
        if (banner && !banner.ended) {
          // Asked once per login (utils/paymentMethodsCache); a card counts only if still valid when the trial ends.
          const methods = await cachedPaymentMethods(token, () => stripeApi.getPaymentMethods());
          if (!cancelled) setCardOnFile(cardOnFileFrom(methods, trialEndDate(pickTrial(next.data))));
        }
      } catch (err) {
        console.error('TrialBanner: could not load trial status', err);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [isAuthenticated, authLoading, user?.id, view, reload]);

  const trialBanner = !isAuthenticated || !status || status.covered ? null : trialBannerFrom(status.data);
  // The custom-plan invoice to pay (Chris 16 Dec 2026): on the trial note, or its own note once the trial is over.
  const invoice = !isAuthenticated || !status || status.covered ? null : openInvoiceFrom(status.data);
  const addCardNotice = showAddCardNotice(trialBanner, cardOnFile);
  // Pay now (Chris 17 Dec 2026): the owner / a full Admin pays the custom plan now on Stripe's page; billing starts then.
  const offerPayNow = !paidThisVisit && !!status && !status.covered && showPayNow(status.data, trialBanner);
  if (!trialBanner && !invoice) return null;

  return (
    <div className={`w-full ${className}`} data-trial-banner>
      <Alert role="status" className="border-amber-200 bg-amber-50 text-amber-800 !justify-start !text-left w-full">
        <AlertTriangle className="h-4 w-4 text-amber-600" />
        <AlertTitle className="text-amber-900 font-semibold !text-left">
          {!trialBanner ? 'Invoice due' : trialBanner.ended ? 'Trial ended' : 'Free trial'}
        </AlertTitle>
        <AlertDescription className="text-amber-700 !text-left">
          {trialBanner && trialBannerText(trialBanner)}
          {offerPayNow && (
            <button
              type="button"
              onClick={payNow}
              disabled={paying}
              data-trial-pay-now=""
              className="font-medium text-amber-800 hover:text-amber-900 underline ml-1 cursor-pointer bg-transparent border-none p-0 disabled:opacity-60 disabled:cursor-wait"
            >
              Pay now
            </button>
          )}
          {invoice && (
            <span data-trial-invoice="">
              {trialBanner ? ' ' : ''}{invoice.text}{' '}
              <a href={invoice.url} target="_blank" rel="noopener noreferrer" className="font-medium text-amber-800 hover:text-amber-900 underline">
                Pay invoice
              </a>
            </span>
          )}
          {addCardNotice && (
            <span>
              {ADD_CARD_NOTICE}
              <button
                type="button"
                onClick={() => setShowAddCard(true)}
                className="font-medium text-amber-800 hover:text-amber-900 underline ml-1 cursor-pointer bg-transparent border-none p-0"
              >
                Add Payment Method
              </button>
            </span>
          )}
        </AlertDescription>
      </Alert>
      {showAddCard && (
        <Suspense fallback={null}>
          <AddPaymentMethodModal
            isOpen={showAddCard}
            onClose={() => setShowAddCard(false)}
            onSuccess={() => setCardOnFile(true)}
          />
        </Suspense>
      )}
    </div>
  );
}
