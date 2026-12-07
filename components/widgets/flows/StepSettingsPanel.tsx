// "Step settings" tab of the Context flow builder: the trigger's settings, or the selected step's
// (name, message / AI instructions, answer options with routing, "After this step").
import { useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { ArrowDown, ArrowUp, GitBranch, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { Input } from '../../ui/input';
import { Textarea } from '../../ui/textarea';
import {
  ASK_DETAILS_HELP, ASK_DETAILS_OPTIONS, FLOW_LIMITS, PROPERTY_REQUIRED_MESSAGE, START_OPTIONS, STEP_TYPES, addTriggerPage, askDetailsOf, branchFor, flowStart,
  isChoiceType, laterInSegment, newId, stepFieldErrors, triggerPagesProblem, withStart,
  type AskDetails, type ContextFlow, type FlowStart, type FlowStep, type FlowTeam, type Route,
} from './flowModel';
import { DarkGhostButton, DarkSelect, DARK_FIELD, FieldLabel, ICON, RouteSelect } from './builderUi';

export const TRIGGER_ID = 'trigger';

const CONTEXT_HINT = 'This response becomes conversation context, so the AI can pick up where your script ends.';
const HINTS: Record<FlowStep['type'], string> = {
  ai: 'The AI receives your instructions and all answers collected in this flow.',
  handoff: 'Your team is notified and AI replies pause at this step.',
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
  /** The widget's allowed domains: a pasted link in "Pages" must be on one of them (none = any website). */
  domains?: string[];
  onTriggerChange(value: string): void;
  /** Trigger settings: Start, Pages, Contact details. */
  onPatchFlow(update: (flow: ContextFlow) => ContextFlow): void;
  onPatchStep(patch: Partial<FlowStep>): void;
  onMove(delta: -1 | 1): void;
  onDelete(): void;
  /** "Add branch" / "Edit branch" on an answer (Chris's prototype). */
  onBranch(optionId: string): void;
  onRenameOption(optionId: string, label: string): void;
  onRemoveOption(optionId: string): void;
  /** False at the step limit: no new branch can start. */
  canAddBranch?: boolean;
}

export default function StepSettingsPanel({
  flow, teams = null, teamsFailed = false, propertyError = false, checkFields = false, selectedId, domains = [], onTriggerChange, onPatchFlow, onPatchStep, onMove, onDelete, onBranch, onRenameOption, onRemoveOption, canAddBranch = true,
}: Props) {
  if (selectedId === TRIGGER_ID) {
    return <TriggerSettings flow={flow} domains={domains} checkFields={checkFields} onTriggerChange={onTriggerChange} onPatchFlow={onPatchFlow} />;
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
  const choice = isChoiceType(step.type);
  const isHandoff = step.type === 'handoff';
  const hint = HINTS[step.type];
  const fieldErrors = checkFields ? stepFieldErrors(step) : { option: {} as Record<string, string> };
  const errorText = (fieldId: string, message?: string) =>
    message ? <span id={fieldId} role="alert" className="mt-2 block text-xs leading-5 text-rose-300">{message}</span> : null;
  const invalidRing = 'border-rose-400 focus-visible:ring-rose-400';
  const setOptionNext = (id: string, next: Route) =>
    onPatchStep({ options: step.options.map((o) => (o.id === id ? { ...o, next } : o)) });

  return (
    <>
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#C4BEFF]">{STEP_TYPES.find((t) => t.type === step.type)?.label}</span>
        <div className="flex">
          <DarkGhostButton aria-label="Move step up" disabled={segmentPos <= 0} onClick={() => onMove(-1)} className="w-11 p-0"><ArrowUp className={ICON} /></DarkGhostButton>
          <DarkGhostButton aria-label="Move step down" disabled={segmentPos === segmentSteps.length - 1} onClick={() => onMove(1)} className="w-11 p-0"><ArrowDown className={ICON} /></DarkGhostButton>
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
        <FieldLabel>{step.type === 'ai' ? 'AI instructions' : 'Message / question'}</FieldLabel>
        <Textarea
          className={`${DARK_FIELD} min-h-32 ${fieldErrors.prompt ? invalidRing : ''}`}
          aria-invalid={fieldErrors.prompt ? true : undefined}
          aria-describedby={fieldErrors.prompt ? 'cfb-step-prompt-error' : undefined}
          value={step.prompt}
          maxLength={step.type === 'ai' ? FLOW_LIMITS.aiInstructions : FLOW_LIMITS.message}
          onChange={(e) => onPatchStep({ prompt: e.target.value })}
        />
        {errorText('cfb-step-prompt-error', fieldErrors.prompt)}
      </label>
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
              <option value="" disabled>Select a property</option>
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

// The Trigger card's settings (page triggers, Chris 7 Dec 2026): Start, then the message instruction, or the pages the
// flow pops up on and when contact details are asked. Pages use the widget editor's page rules and add/remove list.
function TriggerSettings({ flow, domains, checkFields, onTriggerChange, onPatchFlow }: {
  flow: ContextFlow; domains: string[]; checkFields: boolean;
  onTriggerChange(value: string): void; onPatchFlow(update: (flow: ContextFlow) => ContextFlow): void;
}) {
  const [pageInput, setPageInput] = useState('');
  const [pageError, setPageError] = useState('');
  const start = flowStart(flow);
  const pages = flow.trigger_pages ?? [];
  const listError = checkFields ? triggerPagesProblem(flow) : null;
  const shownError = pageError || listError;
  const errorId = 'cfb-pages-error';

  const commitPage = () => {
    if (!pageInput.trim()) return;
    const result = addTriggerPage(pageInput, pages, domains);
    if (result.error !== undefined) { setPageError(result.error); return; }
    setPageError('');
    setPageInput('');
    const next = result.pages;
    onPatchFlow((f) => ({ ...f, trigger_pages: next }));
  };
  const onPageKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { // Enter only: commas can be part of a page address
      e.preventDefault();
      commitPage();
    } else if (e.key === 'Backspace' && !pageInput && pages.length) {
      onPatchFlow((f) => ({ ...f, trigger_pages: (f.trigger_pages ?? []).slice(0, -1) }));
    }
  };

  return (
    <>
      <h3 className="text-base font-semibold text-white">When should this flow start?</h3>
      <label className="block">
        <FieldLabel>Start</FieldLabel>
        <DarkSelect aria-label="Start" value={start} onChange={(e) => onPatchFlow((f) => withStart(f, e.target.value as FlowStart))}>
          {START_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </DarkSelect>
      </label>
      {start === 'message' ? (
        <>
          <p className="text-sm leading-6 text-slate-300">Describe the intent or event that should start this scripted conversation.</p>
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
      ) : (
        <>
          <div data-trigger-pages>
            <label htmlFor="cfb-page-input"><FieldLabel>Pages</FieldLabel></label>
            {pages.length > 0 && (
              <ul className="mb-2 flex flex-wrap gap-2" aria-label="Pages">
                {pages.map((p) => (
                  <li key={p} className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-[#2D2B40] py-1 pl-3 pr-1 text-sm text-[#DDD9FF]">
                    <span className="min-w-0 break-all">{p}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${p}`}
                      onClick={() => onPatchFlow((f) => ({ ...f, trigger_pages: (f.trigger_pages ?? []).filter((x) => x !== p) }))}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-300 hover:bg-[#3A3650] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9B93FF]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <Input
                id="cfb-page-input"
                inputMode="url"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="/financing"
                value={pageInput}
                className={`${DARK_FIELD} ${shownError ? 'border-rose-400 focus-visible:ring-rose-400' : ''}`}
                aria-invalid={shownError ? true : undefined}
                aria-describedby={`cfb-pages-help${shownError ? ` ${errorId}` : ''}`}
                onChange={(e) => { setPageInput(e.target.value); if (pageError) setPageError(''); }}
                onKeyDown={onPageKey}
                onBlur={commitPage}
              />
              <DarkGhostButton type="button" onClick={commitPage} className={`shrink-0 border ${pageInput.trim() ? 'border-transparent bg-[#6C60FF] text-white hover:bg-[#5A4FE5]' : 'border-[#3C3C48]'}`}>
                <Plus className={ICON} />Add
              </DarkGhostButton>
            </div>
            {shownError && <span id={errorId} role="alert" className="mt-2 block text-xs leading-5 text-rose-300">{shownError}</span>}
            <span id="cfb-pages-help" className="mt-2 block text-xs leading-5 text-slate-300">/financing is that page; /inventory/* is the whole section. Press Enter to add each one.</span>
          </div>
          <label className="block">
            <FieldLabel>Contact details</FieldLabel>
            <DarkSelect
              aria-label="Contact details"
              aria-describedby="cfb-ask-help"
              value={askDetailsOf(flow)}
              onChange={(e) => { const v = e.target.value as AskDetails; onPatchFlow((f) => ({ ...f, ask_details: v })); }}
            >
              {ASK_DETAILS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </DarkSelect>
            <span id="cfb-ask-help" className="mt-2 block text-xs leading-5 text-slate-300">{ASK_DETAILS_HELP}</span>
          </label>
        </>
      )}
    </>
  );
}
