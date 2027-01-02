// "Step settings" tab of the Context flow builder: the trigger's settings, or the selected step's
// (name, message / AI instructions, answer options with routing, "After this step").
import { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Copy, GitBranch, IdCard, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '../../ui/input';
import { Textarea } from '../../ui/textarea';
import {
  AI_INSTRUCTIONS_LABEL, DEFAULT_TEAM_LABEL, PRODUCT_PLACEHOLDER_HELP, LEAD_TAG_CHOICES, LEAD_TAG_HELP, LEAD_TAG_LABEL, PRODUCT_HINT, PRODUCT_MESSAGE_LABEL, canTagLead, leadTagOf, ASK_DETAILS_CHOICES, ASK_PAGE_URL_HELP, CONTINUE_LABEL_LABEL, DEFAULT_CONTINUE_LABEL, QUESTION_TYPE, isLastOnPath, BUILDER_TOAST_WIDE, CONTACT_HELP, CONTACT_ID, CONTACT_TITLE, FLOW_LIMITS, LINK_ATTRIBUTE_LABEL, LINK_HANDLE_HELP, LINK_HANDLE_LABEL, LINK_HANDLE_MAX, LINK_HOOK_HELP, LINK_HOOK_LABEL,
  PAGE_URL_HELP, PROPERTY_REQUIRED_MESSAGE, REMOVE_CONTACT_LABEL, STEP_TYPES, FROM_LABEL, askDetailsOf, branchFor, builderToastPosition,
  canMoveMainItem, contactSummary, fromChoicesFor, hasContactNode, isChoiceType, laterInSegment, linkHandleInput, linkHandleOf, linkHandleValue, linkSnippets, newId, startsFromOf, stepFieldErrors, triggerPagesProblem, withAskDetails, withStartsFrom,
  type AskDetails, type LeadTag, type StartsFrom, type ContextFlow, type FlowStep, type FlowTeam, type Route,
} from './flowModel';
import { copyText } from '../widgetHelpers';
import { DarkGhostButton, DarkSelect, DARK_FIELD, FieldLabel, ICON, RouteSelect } from './builderUi';
import FormFieldsEditor from './FormFieldsEditor';
import { FORM_HINT, isFormStep } from './flowFields';

export const TRIGGER_ID = 'trigger';

const CONTEXT_HINT = 'This response becomes conversation context, so the AI can pick up where your script ends.';
const HINTS: Record<FlowStep['type'], string> = {
  ai: 'The AI receives your instructions and all answers collected in this flow.',
  visitor_question: 'The AI answers each question with your instructions. Your team is alerted and can join.',
  handoff: 'Your team is notified and AI replies pause at this step.',
  product: PRODUCT_HINT,
  text: CONTEXT_HINT,
  message: CONTEXT_HINT,
  radio: CONTEXT_HINT,
  checkbox: CONTEXT_HINT,
  buttons: CONTEXT_HINT,
};

// Shown at the bottom of a Team handoff's settings when flow-targets failed (saving still works; the server checks).
export const TEAMS_LOAD_ERROR = "Couldn't load properties.";

interface Props {
  flow: ContextFlow;
  teams?: FlowTeam[] | null; // the owner's properties; null = loading or failed
  teamsFailed?: boolean;
  propertyError?: boolean; // a save was refused because this handoff has no property from the list
  checkFields?: boolean; // a save was refused: show what's missing under each field of this step
  selectedId: string;
  /** The widget's allowed domains: the trigger's Page URL must be on one of them (none = any website). */
  domains?: string[];
  /** Pages the widget's other flows already use (one flow per page). */
  otherPages?: string[];
  /** Short names the widget's other website button flows use (one flow per name). */
  otherHandles?: string[];
  /** Ask us is on for this widget: the trigger card offers From (Chris, 29 Dec 2026). */
  askUsOn?: boolean;
  /** The flow's starting point as last saved ('launcher' for a new flow): decides whether From shows (showsFromChoice). */
  savedStartsFrom?: StartsFrom;
  onTriggerChange(value: string): void;
  /** Trigger settings: Page URL. */
  onPatchFlow(update: (flow: ContextFlow) => ContextFlow): void;
  onPatchStep(patch: Partial<FlowStep>): void;
  onMove(delta: -1 | 1): void;
  onDelete(): void;
  /** Remove the Contact details card (ask_details 'never'; Chris, 29 Dec 2026). */
  onRemoveContact?(): void;
  /** "Add branch" / "Edit branch" on an answer (Chris's prototype). */
  onBranch(optionId: string): void;
  onRenameOption(optionId: string, label: string): void;
  onRemoveOption(optionId: string): void;
  /** False at the step limit: no new branch can start. */
  canAddBranch?: boolean;
}

export default function StepSettingsPanel({
  flow, teams = null, teamsFailed = false, propertyError = false, checkFields = false, selectedId, domains = [], otherPages = [], otherHandles = [], askUsOn = false, savedStartsFrom = 'launcher', onTriggerChange, onPatchFlow, onPatchStep, onMove, onDelete, onRemoveContact, onBranch, onRenameOption, onRemoveOption, canAddBranch = true,
}: Props) {
  if (selectedId === TRIGGER_ID) {
    return <TriggerSettings flow={flow} domains={domains} otherPages={otherPages} otherHandles={otherHandles} askUsOn={askUsOn} savedStartsFrom={savedStartsFrom} checkFields={checkFields} onTriggerChange={onTriggerChange} onPatchFlow={onPatchFlow} />;
  }
  if (selectedId === CONTACT_ID && hasContactNode(flow)) {
    // The Contact details node (Chris, 11 Dec 2026): it can be moved, and removed (Chris, 29 Dec 2026: ask_details
    // 'never'; the Add step menu's "Contact form" brings it back).
    return (
      <>
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#C4BEFF]">Contact form</span>
          <div className="flex">
            <DarkGhostButton aria-label="Move contact details up" disabled={!canMoveMainItem(flow, CONTACT_ID, -1)} onClick={() => onMove(-1)} className="w-11 p-0"><ArrowUp className={ICON} /></DarkGhostButton>
            <DarkGhostButton aria-label="Move contact details down" disabled={!canMoveMainItem(flow, CONTACT_ID, 1)} onClick={() => onMove(1)} className="w-11 p-0"><ArrowDown className={ICON} /></DarkGhostButton>
            {onRemoveContact && <DarkGhostButton aria-label={REMOVE_CONTACT_LABEL} data-contact-remove onClick={onRemoveContact} className="w-11 p-0 text-rose-300"><Trash2 className={ICON} /></DarkGhostButton>}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-900/50 text-emerald-300"><IdCard className={ICON} /></span>
          <span className="min-w-0">
            <span className="block text-base font-semibold text-white">{CONTACT_TITLE}</span>
            <span className="block text-sm text-slate-300">{contactSummary(flow)}</span>
          </span>
        </div>
        {/* Chris, 28 Dec 2026: a third choice, Only for pricing (the form only when the visitor asks for pricing or the AI
            hands over). Ask first / Ask after answers follow the card's place, as dragging it does. */}
        <label className="block">
          <FieldLabel>When to ask</FieldLabel>
          <DarkSelect
            aria-label="When to ask"
            data-contact-ask
            value={askDetailsOf(flow)}
            onChange={(e) => { const v = e.target.value as AskDetails; onPatchFlow((f) => withAskDetails(f, v)); }}
          >
            {ASK_DETAILS_CHOICES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </DarkSelect>
        </label>
        <p data-contact-help className="rounded-xl border border-[#3A354F] bg-[#272333] p-4 text-sm leading-6 text-slate-300">{CONTACT_HELP}</p>
      </>
    );
  }

  const index = flow.steps.findIndex((s) => s.id === selectedId);
  const step = flow.steps[index];
  if (!step) {
    return (
      <div className="py-10 text-center">
        <GitBranch className="mx-auto mb-4 h-8 w-8 shrink-0 text-[#B9B2FF]" />
        <h3 className="text-base text-white">Build your conversation</h3>
        <p className="mt-2 text-sm leading-6 text-slate-300">Add a step from the library, or select the trigger on the canvas.</p>
      </div>
    );
  }

  // Routing stays inside the step's own segment (Chris's prototype): only its later steps are offered.
  const later = (current?: Route) => laterInSegment(flow, step.id, current);
  const segmentSteps = flow.steps.filter((s) => s.segment_id === step.segment_id);
  const segmentPos = segmentSteps.findIndex((s) => s.id === step.id);
  // Main-path steps move like their canvas cards (flowModel moveMainItem: the Contact details node keeps its place).
  const canUp = step.segment_id ? segmentPos > 0 : canMoveMainItem(flow, step.id, -1);
  const canDown = step.segment_id ? segmentPos < segmentSteps.length - 1 : canMoveMainItem(flow, step.id, 1);
  const choice = isChoiceType(step.type);
  const isHandoff = step.type === 'handoff';
  const isQuestion = step.type === QUESTION_TYPE;
  const hint = step.type === 'text' && isFormStep(step) ? FORM_HINT : (HINTS[step.type] ?? '');
  const fieldErrors = checkFields ? stepFieldErrors(step) : { option: {} as Record<string, string> };
  const errorText = (fieldId: string, message?: string) =>
    message ? <span id={fieldId} role="alert" className="mt-2 block text-xs leading-5 text-rose-300">{message}</span> : null;
  const invalidRing = 'border-rose-400 focus-visible:ring-rose-400';
  const setOptionNext = (id: string, next: Route) =>
    onPatchStep({ options: step.options.map((o) => (o.id === id ? { ...o, next } : o)) });

  return (
    <>
      <div className="flex items-center justify-between">
        {/* A step type this Studio doesn't know yet (a newer API): its raw name, never a crash. */}
        <span className="text-xs font-semibold uppercase tracking-wider text-[#C4BEFF]">{STEP_TYPES.find((t) => t.type === step.type)?.label ?? step.type}</span>
        <div className="flex">
          <DarkGhostButton aria-label="Move step up" disabled={!canUp} onClick={() => onMove(-1)} className="w-11 p-0"><ArrowUp className={ICON} /></DarkGhostButton>
          <DarkGhostButton aria-label="Move step down" disabled={!canDown} onClick={() => onMove(1)} className="w-11 p-0"><ArrowDown className={ICON} /></DarkGhostButton>
          <DarkGhostButton aria-label="Delete step" onClick={onDelete} className="w-11 p-0 text-rose-300"><Trash2 className={ICON} /></DarkGhostButton>
        </div>
      </div>
      <label className="block">
        <FieldLabel>Step name</FieldLabel>
        <Input
          aria-label="Step name"
          className={`${DARK_FIELD} ${fieldErrors.title ? invalidRing : ''}`}
          aria-invalid={fieldErrors.title ? true : undefined}
          aria-describedby={fieldErrors.title ? 'cfb-step-title-error' : undefined}
          value={step.title}
          maxLength={FLOW_LIMITS.stepTitle}
          onChange={(e) => onPatchStep({ title: e.target.value })}
        />
        {errorText('cfb-step-title-error', fieldErrors.title)}
      </label>
      <label className="block">
        <FieldLabel>{step.type === 'ai' ? 'AI instructions' : step.type === 'product' ? PRODUCT_MESSAGE_LABEL : 'Message / question'}</FieldLabel>
        <Textarea
          className={`${DARK_FIELD} min-h-32 ${fieldErrors.prompt ? invalidRing : ''}`}
          aria-invalid={fieldErrors.prompt ? true : undefined}
          aria-describedby={fieldErrors.prompt ? 'cfb-step-prompt-error' : undefined}
          value={step.prompt}
          placeholder={step.type === 'product' ? 'Optional' : undefined}
          maxLength={step.type === 'ai' ? FLOW_LIMITS.aiInstructions : FLOW_LIMITS.message}
          onChange={(e) => onPatchStep({ prompt: e.target.value })}
        />
        {errorText('cfb-step-prompt-error', fieldErrors.prompt)}
        {startsFromOf(flow) === 'ask' && step.type !== 'ai' && <span className="mt-2 block text-xs leading-5 text-slate-300">{PRODUCT_PLACEHOLDER_HELP}</span>}
      </label>
      {isQuestion && (
        <label className="block">
          <FieldLabel>{AI_INSTRUCTIONS_LABEL}</FieldLabel>
          <Textarea
            aria-label={AI_INSTRUCTIONS_LABEL}
            className={`${DARK_FIELD} min-h-32`}
            value={step.ai_instructions ?? ''}
            maxLength={FLOW_LIMITS.aiInstructions}
            onChange={(e) => onPatchStep({ ai_instructions: e.target.value })}
          />
          <span className="mt-2 block text-xs leading-5 text-slate-300">Private. Leave empty for the AI's normal knowledge.</span>
        </label>
      )}
      {/* No Continue when nothing follows on its path (the chat stays open), so no label to set. */}
      {isQuestion && !isLastOnPath(flow, step.id) && (
        <label className="block">
          <FieldLabel>{CONTINUE_LABEL_LABEL}</FieldLabel>
          <Input
            aria-label={CONTINUE_LABEL_LABEL}
            className={DARK_FIELD}
            value={step.continue_label ?? ''}
            placeholder={DEFAULT_CONTINUE_LABEL}
            maxLength={FLOW_LIMITS.continueLabel}
            onChange={(e) => onPatchStep({ continue_label: e.target.value })}
          />
        </label>
      )}
      {isHandoff && (
        <label className="block">
          <FieldLabel>Property</FieldLabel>
          {teams && !teams.length ? (
            <DarkSelect aria-label="Property" disabled value="">
              <option value="">No properties</option>
            </DarkSelect>
          ) : (
            <DarkSelect
              aria-label="Property"
              required
              aria-invalid={propertyError || undefined}
              value={step.property_id != null && teams?.some((t) => t.property_id === Number(step.property_id)) ? String(step.property_id) : ''}
              onChange={(e) => onPatchStep({ property_id: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">{DEFAULT_TEAM_LABEL}</option>
              {(teams ?? []).map((t) => <option key={t.property_id} value={String(t.property_id)}>{t.name}</option>)}
            </DarkSelect>
          )}
          {propertyError && <span role="alert" className="mt-2 block text-xs leading-5 text-rose-300">{PROPERTY_REQUIRED_MESSAGE}</span>}
          <span className="mt-2 block text-xs leading-5 text-slate-300">The conversation and visitor details will be handed to the team for this property.</span>
        </label>
      )}
      {choice && (
        <div className="space-y-3">
          <FieldLabel>Answer options</FieldLabel>
          <p className="text-xs leading-5 text-slate-300">
            {step.type === 'checkbox' ? 'Visitors can select multiple. Routing applies to the whole step.' : 'Each answer can continue to a different step.'}
          </p>
          {step.options.map((o, i) => (
            <div key={o.id} className="space-y-2 rounded-xl border border-[#3C3C48] p-3">
              <div className="flex gap-1">
                <Input
                  aria-label={`Option ${i + 1}`}
                  className={`${DARK_FIELD} ${fieldErrors.option[o.id] ? invalidRing : ''}`}
                  aria-invalid={fieldErrors.option[o.id] ? true : undefined}
                  aria-describedby={fieldErrors.option[o.id] ? `cfb-option-error-${o.id}` : undefined}
                  placeholder="Option name"
                  value={o.label}
                  maxLength={FLOW_LIMITS.option}
                  onChange={(e) => onRenameOption(o.id, e.target.value)}
                />
                <DarkGhostButton aria-label={`Remove option ${i + 1}`} className="w-11 p-0" onClick={() => onRemoveOption(o.id)}>
                  <X className={ICON} />
                </DarkGhostButton>
              </div>
              {errorText(`cfb-option-error-${o.id}`, fieldErrors.option[o.id])}
              {step.type !== 'checkbox' && (
                <RouteSelect value={o.next} onChange={(v) => setOptionNext(o.id, v)} label={`After option ${i + 1}`} later={later(o.next)} />
              )}
              {/* Chris's prototype, 6 Dec 2026: "Add branch" starts this answer's own branch; "Edit branch" opens it. */}
              {step.type !== 'checkbox' && (
                <DarkGhostButton
                  className="w-full justify-start border border-dashed border-[#67616F] text-[#C4BEFF]"
                  disabled={!branchFor(flow, step.id, o.id) && !canAddBranch}
                  onClick={() => onBranch(o.id)}
                >
                  <GitBranch className={ICON} />{branchFor(flow, step.id, o.id) ? 'Edit branch' : 'Add branch'}
                </DarkGhostButton>
              )}
            </div>
          ))}
          {errorText('cfb-options-error', fieldErrors.options)}
          <DarkGhostButton
            className="w-full border border-dashed border-[#67616F]"
            disabled={step.options.length >= FLOW_LIMITS.options}
            onClick={() => onPatchStep({ options: [...step.options, { id: newId(), label: `Option ${step.options.length + 1}`, next: 'next' }] })}
          >
            <Plus className={ICON} />Add option
          </DarkGhostButton>
        </div>
      )}
      {step.type === 'text' && (
        <FormFieldsEditor
          fields={step.fields ?? []}
          errors={checkFields ? { field: fieldErrors.field ?? {}, fieldOption: fieldErrors.fieldOption ?? {}, fields: fieldErrors.fields } : null}
          onChange={(fields) => onPatchStep({ fields })}
        />
      )}
      {/* Ask us as an editable flow (2 Jan 2027): a Team handoff or Text input can tag the lead, as Ask us's Quote / Rep. */}
      {canTagLead(step) && (
        <label className="block">
          <FieldLabel>{LEAD_TAG_LABEL}</FieldLabel>
          <DarkSelect
            aria-label={LEAD_TAG_LABEL}
            data-lead-tag-select
            value={leadTagOf(step)}
            onChange={(e) => onPatchStep({ lead_tag: (e.target.value as LeadTag) || null })}
          >
            {LEAD_TAG_CHOICES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </DarkSelect>
          <span className="mt-2 block text-xs leading-5 text-slate-300">{LEAD_TAG_HELP}</span>
        </label>
      )}
      <label className="block">
        <FieldLabel>After this step</FieldLabel>
        {/* The server always ends the flow at a team handoff, so it shows (and saves) End flow, locked. */}
        <RouteSelect value={isHandoff ? 'end' : step.next} onChange={(v) => onPatchStep({ next: v })} label="After this step" later={later(step.next)} disabled={isHandoff} />
      </label>
      {hint && (
        <div className="rounded-xl border border-[#3A354F] bg-[#272333] p-4 text-sm leading-6 text-slate-300">
          <Sparkles className="mb-2 h-4 w-4 shrink-0 text-[#C4BEFF]" />
          {hint}
        </div>
      )}
      {isHandoff && teamsFailed && <p className="text-xs leading-5 text-rose-300">{TEAMS_LOAD_ERROR}</p>}
    </>
  );
}

// The Trigger card's settings, as Chris's prototype (7 Dec 2026): "When should this flow start?", one Page URL ("Only one
// context flow can be assigned to each page.") and the trigger instruction. A filled Page URL makes it a page flow: it pops
// up on that page; when the visitor's details are asked is the Contact details card's place on the canvas (11 Dec). The
// Page URL starts as the website's address and is required (Chris, 7 Dec).
function TriggerSettings({ flow, domains, otherPages, otherHandles, askUsOn, savedStartsFrom, checkFields, onTriggerChange, onPatchFlow }: {
  flow: ContextFlow; domains: string[]; otherPages: string[]; otherHandles: string[]; askUsOn: boolean; savedStartsFrom: StartsFrom; checkFields: boolean;
  onTriggerChange(value: string): void; onPatchFlow(update: (flow: ContextFlow) => ContextFlow): void;
}) {
  const pageError = triggerPagesProblem(flow, { domains, otherPages, otherHandles });
  // Shown once the owner tried to save (Chris: the prefilled website address may already be used; Save says so).
  const shownError = checkFields ? pageError : null;
  // "Website button or link" (Chris, 31 Dec 2026): no page; a short name and the two ways to hook a button instead.
  const link = startsFromOf(flow) === 'link';

  return (
    <>
      <h3 className="text-base font-semibold text-white">When should this flow start?</h3>
      <p className="text-sm leading-6 text-slate-300">
        {link ? 'Choose the short name your website buttons use, then describe the intent or event that starts it.' : 'Choose the page where this flow runs, then describe the intent or event that starts it.'}
      </p>
      {/* Chris, 29 Dec 2026: where the flow starts. Ask us button only while Ask us is on (or the flow already starts from
          it); Website button or link (31 Dec 2026) always, so From always shows. */}
      <label className="block">
        <FieldLabel>{FROM_LABEL}</FieldLabel>
        <DarkSelect
          aria-label={FROM_LABEL}
          data-flow-from
          value={startsFromOf(flow)}
          onChange={(e) => { const v = e.target.value as StartsFrom; onPatchFlow((f) => withStartsFrom(f, v)); }}
        >
          {fromChoicesFor(savedStartsFrom, askUsOn).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </DarkSelect>
      </label>
      {link ? <LinkSettings flow={flow} shownError={shownError} onPatchFlow={onPatchFlow} /> : (
      <div>
        <label htmlFor="cfb-page-url"><FieldLabel>Page URL</FieldLabel></label>
        <Input
          id="cfb-page-url"
          inputMode="url"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="https://example.com/contact"
          value={flow.page_url ?? ''}
          maxLength={2000}
          className={`${DARK_FIELD} ${shownError ? 'border-rose-400 focus-visible:ring-rose-400' : ''}`}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={`cfb-page-help${shownError ? ' cfb-page-error' : ''}`}
          onChange={(e) => { const v = e.target.value; onPatchFlow((f) => ({ ...f, page_url: v })); }}
        />
        {shownError && <span id="cfb-page-error" role="alert" className="mt-2 block text-xs leading-5 text-rose-300">{shownError}</span>}
        <span id="cfb-page-help" className="mt-2 block text-xs leading-5 text-slate-300">{startsFromOf(flow) === 'ask' ? ASK_PAGE_URL_HELP : PAGE_URL_HELP}</span>
      </div>
      )}
      <label className="block">
        <FieldLabel>Trigger instruction</FieldLabel>
        <Textarea
          aria-label="Trigger instruction"
          className={`${DARK_FIELD} min-h-32`}
          value={flow.trigger_instruction}
          maxLength={FLOW_LIMITS.trigger}
          onChange={(e) => onTriggerChange(e.target.value)}
        />
      </label>
    </>
  );
}

// A website button flow's short name and the two ways to hook a button to it, each ready to copy (the install code's
// pattern: the code in a box, Copy → Copied with a toast; ContactWidgetManager InstallSnippetBox).
function LinkSettings({ flow, shownError, onPatchFlow }: {
  flow: ContextFlow; shownError: string | null; onPatchFlow(update: (flow: ContextFlow) => ContextFlow): void;
}) {
  const handle = linkHandleValue(flow.link_handle);
  const snippets = handle ? linkSnippets(handle) : null;
  return (
    <>
      <div>
        <label htmlFor="cfb-link-handle"><FieldLabel>{LINK_HANDLE_LABEL}</FieldLabel></label>
        <Input
          id="cfb-link-handle"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="quote"
          value={linkHandleOf(flow)}
          maxLength={LINK_HANDLE_MAX}
          className={`${DARK_FIELD} ${shownError ? 'border-rose-400 focus-visible:ring-rose-400' : ''}`}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={`cfb-link-help${shownError ? ' cfb-link-error' : ''}`}
          onChange={(e) => { const v = linkHandleInput(e.target.value); onPatchFlow((f) => ({ ...f, link_handle: v })); }}
        />
        {shownError && <span id="cfb-link-error" role="alert" className="mt-2 block text-xs leading-5 text-rose-300">{shownError}</span>}
        <span id="cfb-link-help" className="mt-2 block text-xs leading-5 text-slate-300">{LINK_HANDLE_HELP}</span>
      </div>
      {snippets && (
        <div data-flow-link-hooks className="space-y-3">
          <LinkCopyRow label={LINK_HOOK_LABEL} text={snippets.link} />
          <LinkCopyRow label={LINK_ATTRIBUTE_LABEL} text={snippets.attribute} />
          <span className="block text-xs leading-5 text-slate-300">{LINK_HOOK_HELP}</span>
        </div>
      )}
    </>
  );
}

function LinkCopyRow({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const position = builderToastPosition(typeof window !== 'undefined' && window.matchMedia(BUILDER_TOAST_WIDE).matches);
    if (await copyText(text)) {
      setCopied(true);
      toast.success(`${label} copied`, { position });
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      toast.error('Could not copy. Select the text and copy it manually.', { position });
    }
  };
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <div className="flex items-start gap-2">
        <pre
          className="min-w-0 flex-1 select-all whitespace-pre-wrap break-all rounded-lg border border-[#3C3C48] bg-[#17171D] px-3 py-2.5 font-mono text-[12px] text-white"
          aria-label={label}
        >
          {text}
        </pre>
        <DarkGhostButton onClick={copy} aria-label={`Copy ${label.toLowerCase()}`} className="shrink-0 border border-[#3C3C48]">
          {copied ? <Check className={ICON} /> : <Copy className={ICON} />}
          {copied ? 'Copied' : 'Copy'}
        </DarkGhostButton>
      </div>
    </div>
  );
}
