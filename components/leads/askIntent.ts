// Ask us… (Chris, 12 Dec 2026): how an Ask us… lead came in, from the API's `ask_intent` — a quote request or a question
// handed to a rep. One word each (Chris: badges 1–2 words); nothing for a lead without one.
export type AskIntent = 'quote' | 'handover';

export const ASK_INTENT_LABELS: Record<AskIntent, { label: string; title: string }> = {
  quote: { label: 'Quote', title: 'Asked for a quote' },
  handover: { label: 'Rep', title: 'Asked a question for a rep' },
};

/** The badge for a lead's ask_intent, or null (unset, or a value this Studio doesn't know). */
export function askIntentBadge(intent: string | null | undefined): { label: string; title: string } | null {
  return intent === 'quote' || intent === 'handover' ? ASK_INTENT_LABELS[intent] : null;
}
