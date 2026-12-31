import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Check, Zap, Crown, Loader2, Award, Lock } from 'lucide-react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements } from '@stripe/react-stripe-js';
import PaymentMethodModal from './PaymentMethodModal';
import StripePaymentForm from './StripePaymentForm';
import { stripeApi } from '../utils/stripeApi';
import { announcePlanChange } from '../utils/planEvents';
import { toast } from 'sonner';
import { planKey } from '../utils/effectivePlan';
import { accountTrialOf, defaultPickerPlan, hasActiveSubscription, isCurrentPlan, pickerButton, pickerCurrentPlan } from '../utils/planPicker';
import { dashboardAPI } from '../utils/authUtils';
import { PLAN_DESCRIPTIONS, PLAN_FEATURES, PLAN_PRICING, POPULAR_PLAN, priceLabel, yearlyMonthlyPrice } from '../utils/planPricing';
import { dueTodayChanged, dueTodayLabel, previewIsStale, prorationDateOf, startsOnLabel, type PlanChangePreview } from '../utils/planChangePreview';

// Initialize Stripe
const stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY);

export interface Plan {
  id: string;
  name: string;
  subtitle: string;
  price: number;
  yearlyPrice: number;
  storage: string;
  features: string[];
  isPopular?: boolean;
  icon: React.ReactNode;
}

interface UpgradePlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentPlan?: string;
  onUpgrade?: (planId: string, isYearly: boolean) => void;
  onSuccess?: () => void;
  canClose?: boolean;
  hideStarter?: boolean;
  /** Shown under the lock line when the picker can't be closed: the way out (sign out / back to the main account). */
  exitActions?: React.ReactNode;
  /** One line under the title saying why the picker opened (e.g. the Trial Ended picker). */
  notice?: string;
}

// Chris, 16 Nov 2026: "Studio is wrong. Website is right." Names stay Studio's (Teams / Business, as Billing, the
// sidebar and the API's plan names show them); prices, descriptions, Popular and every line come from utils/planPricing,
// which lists exactly the website's lines. storage stays for Billing's "Plan Includes" (the cards no longer show it).
export const plans: Plan[] = [
  {
    id: 'starter',
    name: 'Starter',
    subtitle: PLAN_DESCRIPTIONS.starter,
    price: 0,
    yearlyPrice: 0,
    storage: '1 GB storage',
    icon: <Award className="w-5 h-5 text-white" />,
    features: PLAN_FEATURES.starter,
  },
  {
    id: 'intermediate',
    name: 'Teams',
    subtitle: PLAN_DESCRIPTIONS.intermediate,
    price: PLAN_PRICING.intermediate.monthly,
    yearlyPrice: yearlyMonthlyPrice(PLAN_PRICING.intermediate.monthly), // ~17% savings
    storage: '500 GB storage',
    isPopular: POPULAR_PLAN === 'intermediate',
    icon: <Zap className="w-5 h-5 text-white" />,
    features: PLAN_FEATURES.intermediate,
  },
  {
    id: 'professional',
    name: 'Business',
    subtitle: PLAN_DESCRIPTIONS.professional,
    price: PLAN_PRICING.professional.monthly,
    yearlyPrice: yearlyMonthlyPrice(PLAN_PRICING.professional.monthly), // ~17% savings
    storage: '1 TB storage',
    isPopular: POPULAR_PLAN === 'professional',
    icon: <Crown className="w-5 h-5 text-white" />,
    features: PLAN_FEATURES.professional,
  }
];

// Either name family ("Teams" / "intermediate", "Business" / "professional"): utils/planPicker.
function getDefaultPlan(currentPlan?: string): string {
  return defaultPickerPlan(currentPlan);
}

export function UpgradePlanModal({ isOpen, onClose, currentPlan, onUpgrade, onSuccess, canClose = true, hideStarter = false, exitActions, notice }: UpgradePlanModalProps) {
  const [isYearly, setIsYearly] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<string>(() => getDefaultPlan(currentPlan));
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isStripeFormOpen, setIsStripeFormOpen] = useState(false);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<string>('');
  const [clientSecret, setClientSecret] = useState<string>('');
  const [isLoadingSetupIntent, setIsLoadingSetupIntent] = useState(false);
  const [error, setError] = useState<string>('');
  const [showDowngradeConfirm, setShowDowngradeConfirm] = useState(false);
  const [isProcessingDowngrade, setIsProcessingDowngrade] = useState(false);
  // What the selected plan charges today (utils/planChangePreview): asked when the card form opens.
  const [planPreview, setPlanPreview] = useState<PlanChangePreview | null>(null);
  const [planPreviewAt, setPlanPreviewAt] = useState<number | null>(null);
  // Bumped when a purchase was stopped because the amount changed: the card form's Pay button comes back.
  const [paymentRetry, setPaymentRetry] = useState(0);
  const triggerMustSelectWarning = () => {
    toast.info('Please select a plan to access the Stasht portal.');
  };

  // Whether the account's paid plan is really its own (utils/planPicker pickerCurrentPlan): on an Admin Portal trial
  // without a Stripe subscription it can still buy it. Asked each time the picker opens on a paid plan.
  const [ownership, setOwnership] = useState<{ known: boolean; accountTrial: unknown; activeSubscription: boolean }>({ known: false, accountTrial: null, activeSubscription: false });
  useEffect(() => {
    const paid = planKey(currentPlan);
    setOwnership({ known: false, accountTrial: null, activeSubscription: false });
    if (!isOpen || (paid !== 'intermediate' && paid !== 'professional')) return undefined;
    let cancelled = false;
    Promise.all([dashboardAPI.getProperties().catch(() => null), stripeApi.getCurrentSubscription().catch(() => null)])
      .then(([properties, subscription]) => {
        const active = hasActiveSubscription(subscription);
        if (cancelled || !properties?.success || active === null) return; // unknown: the plan stays current
        setOwnership({ known: true, accountTrial: accountTrialOf(properties), activeSubscription: active });
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, currentPlan]);
  const ownPlan = pickerCurrentPlan(currentPlan, ownership);

  // Reset selected plan based on currentPlan whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setSelectedPlan(getDefaultPlan(currentPlan));
    }
  }, [isOpen, currentPlan]);

  if (!isOpen && !isPaymentModalOpen && !isStripeFormOpen) return null;

  const selectedPlanData = plans.find(p => p.id === selectedPlan);
  const selectedButton = pickerButton(ownPlan, selectedPlan, selectedPlanData?.name ?? '');
  const currentPrice = isYearly
    ? selectedPlanData?.yearlyPrice.toFixed(2)
    : selectedPlanData?.price.toFixed(2);

  // Called when user confirms downgrade from paid plan → Starter
  const handleConfirmDowngrade = async () => {
    setShowDowngradeConfirm(false);
    setIsProcessingDowngrade(true);
    const toastId = toast.loading('Cancelling your subscription...');
    try {
      const response = await stripeApi.cancelSubscription();
      if (response.success) {
        toast.success(response.message || 'Plan downgraded to Starter successfully!', { id: toastId });
        announcePlanChange();
        if (onSuccess) onSuccess();
        handleClose();
      } else {
        toast.error(response.error || 'Failed to cancel subscription', { id: toastId });
      }
    } catch (err: any) {
      toast.error('Failed to cancel subscription. Please try again.', { id: toastId });
    } finally {
      setIsProcessingDowngrade(false);
    }
  };

  // Called when user has no paid plan and selects Starter
  const handleDowngradeToStarterNoPlan = async () => {
    setIsProcessingDowngrade(true);
    const toastId = toast.loading('Updating your plan...');
    try {
      const response = await stripeApi.downgradeToStarter();
      if (response.success) {
        const isNewUser = localStorage.getItem('is_new_user') === 'true';
        const message = isNewUser
          ? 'Your Starter plan is activated. Access the Stasht portal!'
          : (response.message || 'You are now on the Starter plan!');
        toast.success(message, { id: toastId });
        announcePlanChange();
        if (onSuccess) onSuccess();
        handleClose();
      } else {
        toast.error(response.error || 'Failed to update plan', { id: toastId });
      }
    } catch (err: any) {
      toast.error('Failed to update plan. Please try again.', { id: toastId });
    } finally {
      setIsProcessingDowngrade(false);
    }
  };

  const handleUpgradeClick = async () => {
    if (selectedButton.disabled) return; // the account's own plan (utils/planPicker)
    // Starter (FREE) plan selected
    if (selectedPlan === 'starter') {
      try {
        const subResponse = await stripeApi.getCurrentSubscription();
        const hasPaidPlan =
          subResponse.success &&
          subResponse.active_subscriptions &&
          subResponse.active_subscriptions.length > 0;

        if (hasPaidPlan) {
          // Has paid plan → show downgrade confirmation
          setShowDowngradeConfirm(true);
        } else {
          // No paid plan → hit downgrade-to-starter API
          await handleDowngradeToStarterNoPlan();
        }
      } catch {
        // On error checking subscription, fall back to downgrade-to-starter
        await handleDowngradeToStarterNoPlan();
      }
      return;
    }

    try {
      // Check current subscription to prevent duplicate purchases
      const currentSubscriptionResponse = await stripeApi.getCurrentSubscription();

      if (currentSubscriptionResponse.success && currentSubscriptionResponse.active_subscriptions && currentSubscriptionResponse.active_subscriptions.length > 0) {
        const currentSubscription = currentSubscriptionResponse.active_subscriptions[0];
        // Either name family (the Stripe code or the plans row name): utils/effectivePlan planKey.
        const currentPlan = planKey(currentSubscription.plan_name) ?? currentSubscription.plan_name;
        const currentBillingPeriod = currentSubscription.billing_period;
        const selectedBillingPeriod = isYearly ? 'yearly' : 'monthly';

        // Block if user is trying to purchase the SAME PLAN (regardless of billing period)
        if (currentPlan === selectedPlan) {
          const planDisplayName = selectedPlan.charAt(0).toUpperCase() + selectedPlan.slice(1);
          const currentBillingDisplay = currentBillingPeriod === 'yearly' ? 'Yearly' : 'Monthly';

          toast.error(
            `You already have the ${planDisplayName} (${currentBillingDisplay}) plan. You can change plans on ${new Date(currentSubscription.current_period_end).toLocaleDateString()}.`,
            { duration: 5000 }
          );
          return; // Stop the purchase flow
        }

        // Check if user is trying to downgrade (optional warning)
        const planHierarchy: { [key: string]: number } = {
          'starter': 1,
          'intermediate': 2,
          'professional': 3
        };

        if (planHierarchy[selectedPlan] < planHierarchy[currentPlan]) {
          // Downgrade - show warning but allow
          toast.warning(
            `You're downgrading from ${currentPlan} to ${selectedPlan}. Changes will take effect on ${new Date(currentSubscription.current_period_end).toLocaleDateString()}.`,
            { duration: 5000 }
          );
        }
      }

      // If no duplicate detected, proceed to payment modal
      setIsPaymentModalOpen(true);
      setError('');
    } catch (error: any) {
      console.error('Error checking subscription:', error);
      // If error checking subscription, still allow purchase
      setIsPaymentModalOpen(true);
      setError('');
    }
  };

  const handlePaymentBack = () => {
    // Go back to plan selection
    setIsPaymentModalOpen(false);
    setError('');
  };

  // Ask what the selected plan charges today. A failed ask keeps the amount already shown when keepOnFailure.
  const fetchPlanPreview = async (keepOnFailure = false): Promise<PlanChangePreview | null> => {
    const preview = await stripeApi.previewPlanChange({
      plan_name: selectedPlan as 'intermediate' | 'professional',
      billing_period: isYearly ? 'yearly' : 'monthly',
    }).catch(() => null);
    const usable = preview && preview.success ? preview : null;
    if (usable || !keepOnFailure) {
      setPlanPreview(usable);
      setPlanPreviewAt(usable ? Date.now() : null);
    }
    return usable;
  };

  const handlePaymentContinue = async (paymentMethod: string) => {
    setSelectedPaymentMethod(paymentMethod);
    setError('');

    // If card is selected, create setup intent and show Stripe form
    if (paymentMethod === 'card') {
      // Set loading FIRST before closing modal
      setIsLoadingSetupIntent(true);

      // Close payment modal after a small delay to ensure loading shows
      setTimeout(() => {
        setIsPaymentModalOpen(false);
      }, 50);

      try {
        // Create Setup Intent from backend, and ask what the plan change charges today (shown on the Pay button)
        setPlanPreview(null);
        setPlanPreviewAt(null);
        const [response] = await Promise.all([stripeApi.createSetupIntent(), fetchPlanPreview()]);

        if (response.success && response.clientSecret) {
          setClientSecret(response.clientSecret);
          setIsStripeFormOpen(true);
        } else {
          setError(response.error || 'Failed to initialize payment. Please try again.');
          setIsPaymentModalOpen(true);
        }
      } catch (err: any) {
        console.error('Setup intent error:', err);
        setError('Failed to initialize payment. Please try again.');
        setIsPaymentModalOpen(true);
      } finally {
        setIsLoadingSetupIntent(false);
      }
    } else {
      // For PayPal and Apple Pay, process immediately
      console.log('Processing payment with:', paymentMethod);
      console.log('Plan:', selectedPlan, 'Yearly:', isYearly);

      // Call the upgrade callback if provided
      if (onUpgrade) {
        onUpgrade(selectedPlan, isYearly);
      }

      // Close modals
      setIsPaymentModalOpen(false);
      onClose();

      // TODO: Redirect to PayPal/Apple Pay flow
      alert('PayPal and Apple Pay integration coming soon!');
    }
  };

  const handleStripeFormBack = () => {
    // Go back to payment method selection
    setIsStripeFormOpen(false);
    setIsPaymentModalOpen(true);
    setClientSecret('');
    setPlanPreview(null);
    setPlanPreviewAt(null);
  };

  const handlePaymentSuccess = async (paymentMethodId: string) => {
    const toastId = toast.loading('Creating subscription...');

    try {
      const selectedPlanData = plans.find(p => p.id === selectedPlan);
      if (!selectedPlanData) {
        throw new Error('Selected plan not found');
      }

      // An upgrade is charged at its preview's time, which the API takes for an hour: an older preview is asked again
      // first, and a different amount goes back on the Pay button before anything is charged.
      let preview = planPreview;
      if (preview?.change === 'upgrade' && previewIsStale(planPreviewAt)) {
        const fresh = await fetchPlanPreview(true);
        if (!fresh || dueTodayChanged(preview, fresh)) {
          toast.error(fresh ? 'The amount shown is out of date. Please check the new amount and pay again.' : 'Could not check the amount. Please try again.', { id: toastId, duration: 5000 });
          setPaymentRetry((n) => n + 1);
          return;
        }
        preview = fresh;
      }

      // Create subscription via backend
      // Backend will determine the price_id based on plan_name and billing_period
      const response = await stripeApi.createSubscription({
        payment_method_id: paymentMethodId,
        plan_name: selectedPlan as 'intermediate' | 'professional',
        billing_period: isYearly ? 'yearly' : 'monthly',
        proration_date: prorationDateOf(preview),
      });

      // The API refused an out-of-date amount (nothing charged): show the new one and let the customer pay again.
      if (!response.success && response.code === 'preview_expired') {
        await fetchPlanPreview(true);
        toast.error(response.error || 'The amount shown is out of date. Please check the new amount and pay again.', { id: toastId, duration: 5000 });
        setPaymentRetry((n) => n + 1);
        return;
      }

      if (response.success) {
        // Show success message from API response
        const successMessage = response.message || `Successfully subscribed to ${selectedPlanData.name} plan!`;
        toast.success(successMessage, { id: toastId, duration: 5000 });
        announcePlanChange();

        // Call the upgrade callback if provided
        if (onUpgrade) {
          onUpgrade(selectedPlan, isYearly);
        }

        // Refresh billing page data
        if (onSuccess) {
          onSuccess();
        }

        // Close all modals
        setIsStripeFormOpen(false);
        setIsPaymentModalOpen(false);
        onClose();
      } else {
        // Show error message from API response
        const errorMessage = response.error || 'Failed to create subscription';
        toast.error(errorMessage, { id: toastId, duration: 5000 });
        setError(errorMessage);

        // Refresh billing page data even on error
        if (onSuccess) {
          onSuccess();
        }
      }
    } catch (err: any) {
      console.error('Subscription creation error:', err);
      const errorMessage = err.message || 'Failed to create subscription. Please try again.';
      toast.error(errorMessage, { id: toastId, duration: 5000 });
      setError(errorMessage);

      // Refresh billing page data even on error
      if (onSuccess) {
        onSuccess();
      }
      // Keep the form open to show the error
    }
  };

  const handleClose = () => {
    setIsPaymentModalOpen(false);
    setIsStripeFormOpen(false);
    setClientSecret('');
    setPlanPreview(null);
    setPlanPreviewAt(null);
    setError('');
    setShowDowngradeConfirm(false);
    if (canClose) onClose();
  };

  // Portalled to <body> like Studio's Radix dialogs and the Products editor (ProductEditor.tsx): rendered inside a page
  // (Billing) it sat under the phone bottom bar (nav.phone-bottom-bar-pin, z-50, later in the DOM), so Upgrade / Cancel
  // couldn't be tapped at 390 (Chris 16 Nov E2E). From <body> it comes after the bar and outside any page stacking context.
  return createPortal(
    <>
      {/* Downgrade Confirmation Dialog */}
      {showDowngradeConfirm && (
        <div className="fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6">
            <h3 className="text-lg font-bold text-gray-900 mb-2">Downgrade to Starter?</h3>
            <p className="text-gray-600 text-sm mb-6">
              Your current plan will remain active until the end of your billing period. After that, your account will move to the Starter (Free) plan.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowDowngradeConfirm(false)}
                className="flex-1 py-2.5 px-4 rounded-xl border border-gray-200 text-gray-700 font-medium hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDowngrade}
                disabled={isProcessingDowngrade}
                className="flex-1 py-2.5 px-4 rounded-xl bg-red-500 hover:bg-red-600 text-white font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {isProcessingDowngrade ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Yes, Downgrade
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Loading overlay for setup intent / downgrade processing */}
      {(isLoadingSetupIntent || isProcessingDowngrade) && !showDowngradeConfirm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center">
          <div className="bg-white rounded-2xl p-6 flex flex-col items-center gap-4">
            <Loader2 className="w-8 h-8 animate-spin text-[#6C60FF]" />
            <p className="text-gray-700 font-medium">{isProcessingDowngrade ? 'Processing...' : 'Initializing payment...'}</p>
          </div>
        </div>
      )}

      {/* Plan Selection Modal - Only show when other modals are NOT open */}
      {isOpen && !isPaymentModalOpen && !isStripeFormOpen && (
        <div
          className="fixed inset-0 bg-gray-900/85 z-50 flex flex-col items-center justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] gap-3"
          onClick={canClose ? handleClose : triggerMustSelectWarning}
        >
          {/* Lock indicator above modal — only when non-closeable */}
          {!canClose && (
            <div
              className="flex items-center gap-2 text-white/80 mb-1"
              onClick={(e) => e.stopPropagation()}
            >
              <Lock className="w-4 h-4" />
              <span className="text-sm font-medium tracking-wide">Select a plan to unlock the Stasht portal</span>
            </div>
          )}
          {!canClose && exitActions && (
            <div onClick={(e) => e.stopPropagation()}>{exitActions}</div>
          )}

          {/* Modal */}
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="upgrade-plan-title"
            className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full relative max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
          {/* Header */}
          <div className="p-6 pb-0">
            {/* Phones: title on its own line, the Monthly / Yearly toggle under it (it squeezed the title one word per line). */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 id="upgrade-plan-title" className="text-2xl font-bold text-gray-900">Upgrade Your Plan</h2>
                <p className="text-gray-600 mt-1">Choose the perfect plan for your needs</p>
                {notice && <p className="text-sm font-medium text-amber-700 mt-2">{notice}</p>}
              </div>

              <div className="flex items-center gap-3 self-start">
                {/* Billing Toggle */}
                <div className="flex items-center bg-gray-100 rounded-full p-1">
                  <button
                    onClick={() => setIsYearly(false)}
                    className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
                      !isYearly
                        ? 'bg-white text-gray-900 shadow-sm'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    onClick={() => setIsYearly(true)}
                    className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all flex items-center gap-2 ${
                      isYearly
                        ? 'bg-white text-gray-900 shadow-sm'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    Yearly
                    <span className="bg-green-500 text-white text-xs px-2 py-0.5 rounded-full font-semibold">
                      Save 17%
                    </span>
                  </button>
                </div>

                {/* Close Button */}
                {canClose && (
                  <button
                    onClick={handleClose}
                    className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
                    aria-label="Close"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Content */}
          <div className="p-6">
            <div className="flex flex-col gap-6">
              {/* Plans */}
              <div className="flex flex-col sm:flex-row gap-4">
                {plans.filter(p => !(hideStarter && p.id === 'starter')).map((plan) => (
                  <div
                    key={plan.id}
                    data-plan-card={plan.id}
                    onClick={() => setSelectedPlan(plan.id)}
                    className={`flex-1 border-2 rounded-2xl p-5 cursor-pointer transition-all duration-200 relative ${
                      selectedPlan === plan.id
                        ? plan.id === 'starter'
                          ? 'border-[#4A9CF5] bg-[#4A9CF5]/5 shadow-lg'
                          : plan.id === 'intermediate'
                          ? 'border-[#f6339A] bg-[#f6339A]/5 shadow-lg'
                          : 'border-[#6C60FF] bg-[#6C60FF]/5 shadow-lg'
                        : 'border-gray-200 hover:border-gray-300 hover:shadow-md'
                    }`}
                  >
                    {/* Selected / Current plan badge (the account's own plan can't be bought again: utils/planPicker) */}
                    {(selectedPlan === plan.id || isCurrentPlan(ownPlan, plan.id)) && (
                      <div className={`absolute -top-3 left-4 text-xs px-3 py-1 rounded-full font-medium ${
                        isCurrentPlan(ownPlan, plan.id)
                          ? 'bg-gray-900 text-white'
                          : `text-white ${plan.id === 'starter' ? 'bg-[#4A9CF5]' : plan.id === 'intermediate' ? 'bg-[#f6339A]' : 'bg-[#6C60FF]'}`
                      }`}>
                        {isCurrentPlan(ownPlan, plan.id) ? 'Current plan' : 'Selected'}
                      </div>
                    )}

                    {/* Popular Badge */}
                    {plan.isPopular && (
                      <div className={`absolute -top-3 ${selectedPlan === plan.id || isCurrentPlan(ownPlan, plan.id) ? 'right-4' : 'left-4'} bg-[#6C60FF] text-white text-xs px-3 py-1 rounded-full font-medium`}>
                        Popular
                      </div>
                    )}

                    {/* Plan Header — mobile: icon+name LEFT, price RIGHT / desktop: stacked */}
                    <div className="flex items-center justify-between mb-3 sm:block">
                      <div className="flex items-center gap-3 sm:mb-4">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                          plan.id === 'starter'
                            ? 'bg-gradient-to-br from-[#4A9CF5] to-[#2878D6]'
                            : plan.id === 'intermediate'
                            ? 'bg-gradient-to-br from-[#f6339A] to-[#d42982]'
                            : 'bg-gradient-to-br from-purple-500 to-purple-700'
                        }`}>
                          {plan.icon}
                        </div>
                        <div>
                          <h3 className="font-semibold text-gray-900">{plan.name}</h3>
                        </div>
                      </div>

                      {/* Price — inline on mobile (right side), hidden on desktop */}
                      <div className="text-right sm:hidden">
                        {plan.id === 'starter' ? (
                          <span className="text-xl font-bold text-gray-900">FREE</span>
                        ) : (
                          <div className="flex items-baseline gap-0.5 justify-end">
                            <span className="text-xl font-bold text-gray-900">
                              ${priceLabel(plan.price, isYearly)}
                            </span>
                            <span className="text-gray-500 text-xs">/mo</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Price — desktop only (stacked below header) */}
                    <div className="hidden sm:block mb-4">
                      <div className="flex items-baseline gap-1">
                        {plan.id === 'starter' ? (
                          <span className="text-3xl font-bold text-gray-900">FREE</span>
                        ) : (
                          <>
                            <span className="text-3xl font-bold text-gray-900">
                              ${priceLabel(plan.price, isYearly)}
                            </span>
                            <span className="text-gray-500">/mo</span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* The website's description line (Chris, 16 Nov 2026), full width under the price */}
                    <p className="text-xs sm:text-sm text-gray-600 mb-3 leading-snug" data-plan-description>{plan.subtitle}</p>

                    {/* Features — 2-col grid on mobile, 1-col on desktop */}
                    <ul className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-1 sm:gap-y-0 sm:space-y-2.5">
                      {plan.features.map((feature, index) => (
                        <li key={index} className="flex items-start gap-2">
                          <div className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                            <Check className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-green-600" />
                          </div>
                          <span className="text-xs sm:text-sm text-gray-700 whitespace-pre-line leading-tight">{feature}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

            </div>

            {/* Footer */}
            <div className="mt-6 pt-4 border-t border-gray-200">
              <p className="text-center text-sm text-gray-500 flex items-center justify-center gap-2">
                No setup fees • Cancel anytime
              </p>

              {/* Enterprise Accounts Notice */}
              <p className="text-center text-sm text-gray-600 mt-3">
                <span className="font-medium">Enterprise Accounts Available</span> – Pricing ranging from $49.99 and up including set up fees.{' '}
                <a href="https://stasht.com/#contact" target="_blank" rel="noopener noreferrer" className="text-[#6C60FF] hover:underline">Contact us</a> for more information.
              </p>
            </div>
          </div>

          {/* Chris, 16 Nov: the actions stay in view at the bottom of the modal on desktop and phones (sticky footer, as
              InviteToMemoryModal); the Order Summary is on the checkout page, not here. Errors sit above the buttons. */}
          <div data-upgrade-actions className="sticky bottom-0 z-10 border-t border-gray-200 bg-white px-6 py-4 rounded-b-2xl">
            {error && (
              <div className="mb-3 p-3 bg-red-50 border border-red-200 rounded-lg">
                <p className="text-sm text-red-600">{error}</p>
              </div>
            )}
            <div className="flex flex-col gap-3 sm:flex-row-reverse sm:justify-start">
              {/* Upgrade Button */}
              <button
                onClick={handleUpgradeClick}
                disabled={selectedButton.disabled}
                className={`w-full sm:w-auto text-white py-3 px-4 rounded-xl font-medium transition-colors flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:!bg-gray-300 ${
                  selectedPlan === 'starter'
                    ? 'bg-[#4A9CF5] hover:bg-[#2878D6]'
                    : selectedPlan === 'intermediate'
                    ? 'bg-[#f6339A] hover:bg-[#d42982]'
                    : 'bg-[#6C60FF] hover:bg-[#5A4FFF]'
                }`}
              >
                {selectedButton.label}
                {!selectedButton.disabled && <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                </svg>}
              </button>

              {/* Cancel Button */}
              {canClose && (
                <button
                  onClick={handleClose}
                  className="w-full sm:w-auto bg-white border border-gray-200 text-gray-700 py-3 px-4 rounded-xl font-medium hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        </div>
        </div>
      )}

      {/* Payment Method Modal */}
      <PaymentMethodModal
        isOpen={isPaymentModalOpen}
        onClose={handleClose}
        onBack={handlePaymentBack}
        planName={selectedPlanData?.name || ''}
        planPrice={currentPrice || '0'}
        isYearly={isYearly}
        onContinue={handlePaymentContinue}
      />

      {/* Stripe Payment Form - Only shown when card payment is selected */}
      {clientSecret && (
        <Elements stripe={stripePromise}>
          <StripePaymentForm
            isOpen={isStripeFormOpen}
            onClose={handleClose}
            onBack={handleStripeFormBack}
            planName={selectedPlanData?.name || ''}
            planPrice={currentPrice || '0'}
            isYearly={isYearly}
            clientSecret={clientSecret}
            onPaymentSuccess={handlePaymentSuccess}
            dueToday={dueTodayLabel(planPreview)}
            startsOn={startsOnLabel(planPreview)}
            retrySignal={paymentRetry}
          />
        </Elements>
      )}
    </>,
    document.body,
  );
}

export default UpgradePlanModal;
