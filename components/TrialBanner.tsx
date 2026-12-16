import { lazy, Suspense, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Alert, AlertTitle, AlertDescription } from './ui/alert';
import { dashboardAPI } from '../utils/authUtils';
import { useAuth } from '../contexts/AuthContext';
import { useProperty } from '../contexts/PropertyContext';
import { ADD_CARD_NOTICE, cardOnFileFrom, openInvoiceFrom, pickTrial, showAddCardNotice, trialBannerFrom, trialBannerText, trialEndDate } from '../utils/trialBanner';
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
