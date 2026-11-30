import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import type { AudienceItem, NewsletterBlock, NewsletterChannel } from '../../services/newslettersAPI';
import { storeelBroadcastAPI } from '../../services/storeelBroadcastAPI';
import AudiencePicker from '../newsletters/AudiencePicker';
import StepCard from '../newsletters/StepCard';
import { useAudienceCount } from '../newsletters/hooks/useAudienceCount';
import { countableAudience } from '../newsletters/lib/person';
import { defaultChannels } from '../newsletters/lib/audience';
import StoreelSendConfirmDialog from './StoreelSendConfirmDialog';
import { stepNumber, type CampaignSeed } from './lib/storeelFlow';
import { PUBLISHING_SECTION_ID, VISIBILITY_TITLE, choiceSendProblem, sendRoleFor } from './lib/publishing';
import { jumpToField, shown } from './lib/jumpToField';
import { usePublishChoice } from './PublishChoice';
import { DEFAULT_MESSAGE_ERROR, useNewsletterBrand } from '../newsletters/hooks/useNewsletterBrand';
import { STOREEL_SMS_HELP, storeelSmsParts, storeelSmsPreview } from './lib/storeelSms';
import { sendCheck, type SendFailure, type SendProblemField, type StoreelCount, type StoreelSendSummary } from './lib/storeelSend';

export const SEND_STEP_ID = 'st-step-send';
const CANT_SEND = "Only the campaign's owner or its business's admins can send it.";

type Extra = { limit: StoreelCount['limit']; allowance: StoreelCount['allowance']; unavailable?: boolean; forbidden?: boolean; error?: string };
type Patch = { audience?: AudienceItem[]; channels?: NewsletterChannel[]; sms_text?: string; blocks?: NewsletterBlock[] };

/** Before the campaign exists there is nothing to count against (POST /memories/{id}/storeel-audience-count). */
export const COUNTED_ONCE_CREATED = 'We count who gets it once the campaign is created.';

export interface StoreelSendStepProps {
  /** The saved campaign (null until Save as Draft / Save & Send made it: the card is filled in anyway). */
  campaign: CampaignSeed | null;
  /** The card's first line: sending is optional. */
  optionalLine: string;
  /**
   * Save & Send pressed and the campaign saved: each new number opens the send confirm once the
   * campaign is there (a just-created campaign arrives a render later).
   */
  sendRequest: number;
  /**
   * For the bottom actions: what still stops a send (null: nothing Studio can see) and whether the card is filled in
   * at all (someone to send to, or a message) — Save as Draft then says it was not sent.
   */
  onStatus?(status: { problem: string | null; filled: boolean }): void;
  /** Who the text says it came from (senderLabelFor). */
  sender: string;
  /** Lists and lead suggestions (every plan once the plan is known, since 16 Nov 2026). */
  paid: boolean;
  /** False on Starter: email only (AudiencePicker textsAllowed). Default true. */
  textsAllowed?: boolean;
  /** False when this account may not send the campaign (not its owner): the step says so instead. */
  canSend: boolean;
  /** The flow is showing (counts are asked for only then). */
  active: boolean;
  onSent(summary: StoreelSendSummary): void;
  onSeePlans(): void;
  /** The API said this account may not send it (403): the top bar's Send Now goes off. */
  onForbidden?(): void;
  /** "Publish on Send" (Deepak, 9 Nov 2026): the campaign page's visibility options, at the top of this card. */
  publishing?: ReactNode;
  /**
   * Save / Send pressed (or the red line under the card clicked) while a send reason stops it (Chris 29 Nov 2026,
   * point 2): each new number marks the card and takes the person to the field the reason is about.
   */
  problemRequest?: number;
}

/** Where a send reason sends the person: its field (lib/storeelSend), the Visibility choice, or the card itself. */
type BlockerField = SendProblemField | 'visibility' | 'card';

/** The Visibility section at the top of the Send card (Chris 29 Nov 2026: not "Publishing"), then a divider. */
function PublishingSection({ children }: { children: ReactNode }) {
  return (
    <section id={PUBLISHING_SECTION_ID} aria-labelledby={`${PUBLISHING_SECTION_ID}-title`} className="scroll-mt-6 space-y-2 border-b border-gray-100 pb-4">
      <h4 id={`${PUBLISHING_SECTION_ID}-title`} className="text-sm font-semibold text-gray-900">{VISIBILITY_TITLE}</h4>
      {children}
    </section>
  );
}

/** Brings the field a send reason is about into view, focused and flashed (lib/jumpToField). False: nothing to go to. */
function jumpToProblem(field: BlockerField | null): boolean {
  const byId = (id: string) => shown(document.getElementById(id));
  switch (field) {
    case 'visibility': {
      const section = byId(PUBLISHING_SECTION_ID);
      const checked = section?.querySelector<HTMLInputElement>('input[type="radio"]:checked') ?? null;
      const card = checked?.closest('label') ?? null;
      return jumpToField({ focus: checked ?? section, flash: [card ?? section] });
    }
    case 'audience': {
      // Single person: the box to type in (it is the one marked); lists: the Send to chooser.
      const box = byId('st-person-email') ?? byId('st-person-phone') ?? byId('st-send-to');
      return jumpToField({ focus: box, flash: [box] });
    }
    case 'person': {
      const boxes = [byId('st-person-email'), byId('st-person-phone')];
      const box = boxes.find((el) => el?.getAttribute('aria-invalid') === 'true') ?? boxes[0] ?? boxes[1] ?? byId('st-send-to');
      return jumpToField({ focus: box, flash: [box] });
    }
    case 'channels': {
      const set = byId('st-send-by');
      const first = set?.querySelector<HTMLInputElement>('input[type="checkbox"]:not(:disabled)') ?? null;
      const cards = Array.from(set?.querySelectorAll<HTMLElement>('label') ?? []);
      return jumpToField({ focus: first, flash: cards.length ? cards : [set], scroll: set });
    }
    case 'message': {
      const box = byId('st-sms-text');
      return jumpToField({ focus: box, flash: [box] });
    }
    default: {
      const card = byId(SEND_STEP_ID);
      return jumpToField({ focus: card, flash: [card] });
    }
  }
}

/**
 * Step 2 Send — optional (Chris, 4 Nov 2026, point 9; v2 the same day: one page like the newsletter composer, so this
 * card is always open and filled in before the campaign exists): the newsletter composer's audience (Single person — email box and/or
 * country-code phone — All leads, lead groups, lists, one or the other), Email and/or Text, a personal message with the
 * text-parts counter, and Estimated recipients from POST /memories/{id}/storeel-audience-count (once the campaign exists).
 * The page's bottom Save & Send saves, then asks to confirm (StoreelSendConfirmDialog). Each person gets
 * the message and their own tracked link.
 */
export default function StoreelSendStep(
  { campaign, optionalLine, sendRequest, onStatus, sender, paid, textsAllowed = true, canSend, active, onSent, onSeePlans, onForbidden, publishing = null, problemRequest = 0 }: StoreelSendStepProps,
) {
  // Single person first (as newsletters). Send by: Text message (SMS) ticked, Email not (Chris, 11 Nov 2026); tick Email to send both.
  const [audience, setAudience] = useState<AudienceItem[]>([]);
  const [channels, setChannels] = useState<NewsletterChannel[]>(() => defaultChannels('storeel'));
  const [message, setMessage] = useState('');
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [serverStepError, setServerStepError] = useState<string | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const onForbiddenRef = useRef(onForbidden);
  onForbiddenRef.current = onForbidden;
  useEffect(() => { if (forbidden) onForbiddenRef.current?.(); }, [forbidden]);
  const audienceRef = useRef(audience);
  audienceRef.current = audience;

  // "Save as default" under the Message box (Chris 21 Nov 2026, P6): the account's default message, the same one the
  // newsletter composer's "Set as my default message" keeps (GET/PUT /newsletter-brand default_message). It pre-fills
  // an empty Message box until the person types in it; ticked while the box shows it, ticking saves the box's text.
  const brand = useNewsletterBrand(active && canSend);
  const savedDefault = brand.loaded ? brand.brand?.default_message ?? null : undefined;
  const messageTouched = useRef(false);
  useEffect(() => {
    if (!savedDefault || messageTouched.current) return;
    setMessage((current) => (current.trim() ? current : savedDefault));
  }, [savedDefault]);

  // The Publishing card's choice (Chris 9 Nov 2026), on the campaign page's stepper only: Save & Send applies it.
  const publishChoice = usePublishChoice()?.role ?? null;
  const campaignId = campaign?.id ?? 0;
  const counted = useAudienceCount<Extra>(countableAudience(audience), channels, active && campaignId > 0 && canSend && !forbidden, async (aud, ch) => {
    const r = await storeelBroadcastAPI.audienceCount(campaignId, aud, ch);
    if (r.forbidden) setForbidden(true);
    return {
      ok: r.ok, data: r.data?.counts, error: r.error,
      extra: { limit: r.data?.limit ?? null, allowance: r.data?.allowance ?? null, unavailable: r.unavailable, forbidden: r.forbidden },
    };
  }, campaignId);
  // No campaign yet: nothing to count against (the estimate says so; the confirm counts after Save & Send).
  const count = campaignId > 0 ? counted : { counts: null, loading: false, error: audience.length && channels.length ? COUNTED_ONCE_CREATED : null };
  const limit = count.extra?.limit ?? null;
  const allowance = count.extra?.allowance ?? null;
  const parts = storeelSmsParts({ sender, message, slug: campaign?.slug ?? null, isCar: Boolean(campaign?.isCar), viewOnly: sendRoleFor(campaign?.published ?? 0, publishChoice) === 2 });

  const change = (patch: Patch | ((latest: { audience: AudienceItem[]; blocks: NewsletterBlock[] }) => Patch | null)) => {
    const p = typeof patch === 'function' ? patch({ audience: audienceRef.current, blocks: [] }) : patch;
    if (!p) return;
    if (p.audience) setAudience(p.audience);
    if (p.channels) setChannels(p.channels);
    if (p.sms_text !== undefined) { messageTouched.current = true; setMessage(p.sms_text); }
    // An answer from the API is about what was sent then: it goes once that part is changed.
    setServerErrors((errors) => Object.fromEntries(Object.entries(errors).filter(([key]) => {
      const root = key.split('.')[0];
      if (p.sms_text !== undefined && root === 'message') return false;
      if ((p.audience || p.channels) && (root === 'audience' || root === 'channels')) return false;
      return true;
    })));
    setServerStepError(null);
  };

  // What still stops a send: the bottom Save & Send button shows it (and stays off); the card marks it once tried.
  // Its field: where pressing Send takes the person (Chris 29 Nov 2026, point 2).
  const check = sendCheck({ audience, channels, message, counts: count.counts, smsProblem: parts.problem, limit });
  const choiceProblem = choiceSendProblem(publishChoice);
  const blocker = !canSend || forbidden ? CANT_SEND : choiceProblem ?? check?.problem ?? null;
  const blockerField: BlockerField | null = !canSend || forbidden ? 'card' : choiceProblem ? 'visibility' : check?.field ?? null;
  const blockerFieldRef = useRef(blockerField);
  blockerFieldRef.current = blockerField;
  const filled = countableAudience(audience).length > 0 || message.trim().length > 0;
  const onStatusRef = useRef(onStatus);
  onStatusRef.current = onStatus;
  useEffect(() => { onStatusRef.current?.({ problem: blocker, filled }); }, [blocker, filled]);
  const problem = attempted && blocker !== CANT_SEND ? blocker : null;
  const unavailable = 'extra' in count && count.extra?.unavailable ? count.error : null;

  const showStep = () => {
    const el = document.getElementById(SEND_STEP_ID);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el?.focus({ preventScroll: true });
  };
  // Once the marks are drawn (the next frames): the field the reason is about, else the card.
  const jumpFrames = useRef<number[]>([]);
  const showProblem = () => {
    jumpFrames.current.forEach((f) => window.cancelAnimationFrame(f));
    const outer = window.requestAnimationFrame(() => {
      jumpFrames.current = [window.requestAnimationFrame(() => { if (!jumpToProblem(blockerFieldRef.current)) showStep(); })];
    });
    jumpFrames.current = [outer];
  };
  useEffect(() => () => jumpFrames.current.forEach((f) => window.cancelAnimationFrame(f)), []);

  // Save / Send pressed while a reason stops it, or the red line clicked (Chris 29 Nov 2026, point 2).
  const handledProblem = useRef(problemRequest);
  useEffect(() => {
    if (problemRequest === handledProblem.current) return;
    handledProblem.current = problemRequest;
    setAttempted(true);
    showProblem();
  }, [problemRequest]); // eslint-disable-line react-hooks/exhaustive-deps

  // Save & Send: the campaign is saved; ask to confirm (once per press, once the campaign is here).
  const handledRequest = useRef(sendRequest);
  useEffect(() => {
    if (sendRequest === handledRequest.current || !campaign) return;
    handledRequest.current = sendRequest;
    setAttempted(true);
    if (blocker) {
      showProblem();
      toast.error('Finish the step marked in red, then try again.');
      return;
    }
    setConfirmOpen(true);
  }, [sendRequest, campaign]); // eslint-disable-line react-hooks/exhaustive-deps

  const failed = (f: SendFailure) => {
    setConfirmOpen(false);
    if (f.forbidden) setForbidden(true);
    const fields = { ...f.fieldErrors };
    setServerErrors(fields);
    // The step's own banner for what no field shows (not available yet, nobody can be reached, …).
    // `audience` (nobody reachable, the 1,000-per-send storeel_limit) shows under Send to: not again as a banner.
    const inline = Object.keys(fields).some((k) => /^(message|channels|audience|audience\.\d+\.(email|phone))$/.test(k));
    setServerStepError(inline ? null : f.message);
    showStep();
    toast.error(f.message);
  };

  const title = 'Send';
  if (!canSend || forbidden) {
    return (
      <StepCard number={stepNumber('send')} title={title} id={SEND_STEP_ID}>
        {publishing ? <div className="mb-4"><PublishingSection>{publishing}</PublishingSection></div> : null}
        <p role="status" className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700">{CANT_SEND}</p>
      </StepCard>
    );
  }

  // The API's 422 field errors under their fields: `message` is the Message box (sms_text in the newsletter picker).
  const fieldErrors = { ...serverErrors, ...(serverErrors.message ? { sms_text: serverErrors.message } : {}) };
  return (
    <>
      <AudiencePicker
        step={{ number: stepNumber('send'), title, id: SEND_STEP_ID }}
        idPrefix="st"
        paid={paid}
        textsAllowed={textsAllowed}
        audience={audience}
        channels={channels}
        smsText={message}
        fromName={sender}
        // Not available yet is said once, on the step (not again under Estimated recipients).
        count={unavailable ? { ...count, error: null } : count}
        readOnly={false}
        enabled={active}
        fieldErrors={fieldErrors}
        stepError={problem ?? serverStepError ?? unavailable ?? undefined}
        onChange={change}
        defaultMessage={savedDefault}
        defaultMessageLabel="Save as default"
        onDefaultMessageChange={async (text) => {
          const res = await brand.saveDefaultMessage(text);
          if (!res.ok) toast.error(res.error ?? DEFAULT_MESSAGE_ERROR);
          return res.ok;
        }}
        intro={publishing ? (
          <>
            <PublishingSection>{publishing}</PublishingSection>
            <p className="text-sm text-gray-500">{optionalLine}</p>
          </>
        ) : <p className="text-sm text-gray-500">{optionalLine}</p>}
        message={{
          required: true,
          hint: 'Your note to each person. We add their own link to your campaign after it.',
          placeholder: 'Come see our spring open house this weekend.',
          smsHelp: STOREEL_SMS_HELP, // Chris 21 Nov 2026 (P10): no YES / NO question any more
          parts,
          preview: storeelSmsPreview(sender, message, Boolean(campaign?.isCar)),
        }}
      />
      {campaign ? <StoreelSendConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        memoryId={campaign.id}
        published={campaign.published}
        publishRole={publishChoice}
        audience={audience}
        channels={channels}
        message={message}
        counts={count.counts}
        countsLoading={count.loading}
        smsParts={parts.parts}
        limit={limit}
        allowance={allowance}
        onSent={(s) => { setConfirmOpen(false); onSent(s); }}
        onFailed={failed}
        onSeePlans={() => { setConfirmOpen(false); onSeePlans(); }}
      /> : null}
    </>
  );
}
