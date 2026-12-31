// What picking a plan charges today (billing fix of 31 Dec 2026). The web API's POST /stripe/preview-plan-change says
// it before the customer pays: an upgrade (higher plan, or monthly -> yearly) is charged only the prorated difference
// now; a downgrade starts when the paid period ends and charges nothing now. The payment screen's Pay button shows that
// amount instead of the plan's full price; a first plan (no subscription) keeps the plan price, as before.

export type PlanChange = 'new' | 'upgrade' | 'downgrade' | 'resume';

export interface PlanChangePreview {
  success: boolean;
  change?: PlanChange;
  amount_due?: number;
  currency?: string;
  plan_price?: number;
  starts_at?: string | null;
  proration_date?: number | null;
  code?: string;
  error?: string;
}

function usable(preview: PlanChangePreview | null | undefined): preview is PlanChangePreview {
  return !!preview && preview.success === true && typeof preview.change === 'string';
}

/** The Pay button's amount ("12.34"), or null to keep the plan price (first plan, or no preview). */
export function dueTodayLabel(preview: PlanChangePreview | null | undefined): string | null {
  if (!usable(preview) || preview.change === 'new') return null;
  const due = Number(preview.amount_due);
  return Number.isFinite(due) && due >= 0 ? due.toFixed(2) : null;
}

/** When a downgrade starts ("Jan 31, 2027"), or null. */
export function startsOnLabel(preview: PlanChangePreview | null | undefined): string | null {
  if (!usable(preview) || preview.change !== 'downgrade' || !preview.starts_at) return null;
  const at = new Date(preview.starts_at);
  if (Number.isNaN(at.getTime())) return null;
  return at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** The proration time to send back with the purchase, so the charge is exactly the amount shown. */
export function prorationDateOf(preview: PlanChangePreview | null | undefined): number | undefined {
  if (!usable(preview) || preview.change !== 'upgrade') return undefined;
  const at = Number(preview.proration_date);
  return Number.isInteger(at) && at > 0 ? at : undefined;
}
