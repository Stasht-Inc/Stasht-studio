// "Step settings" tab of the Context flow builder: the trigger's settings, or the selected step's
// (name, message / AI instructions, answer options with routing, "After this step").
import { ArrowDown, ArrowUp, GitBranch, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { Input } from '../../ui/input';
import { Textarea } from '../../ui/textarea';
import {
  FLOW_LIMITS, PROPERTY_REQUIRED_MESSAGE, STEP_TYPES, isChoiceType, newId, stepFieldErrors, type ContextFlow, type FlowStep, type FlowTeam, type Route, type StepType,
} from './flowModel';
import { DarkGhostButton, DarkSelect, StepTypeMenu, DARK_FIELD, FieldLabel, ICON, RouteSelect } from './builderUi';

export const TRIGGER_ID = 'trigger';

const HINTS: Partial<Record<FlowStep['type'], string>> = {
  ai: 'The AI receives your instructions and all answers collected in this flow.',
  handoff: 'Your team is notified and AI replies pause at this step.',
  text: 'This response becomes conversation context, so the AI can pick up where your script ends.',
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
  onTriggerChange(value: string): void;
  onPatchStep(patch: Partial<FlowStep>): void;
  onMove(delta: -1 | 1): void;
  onDelete(): void;
  /** "+ Branch" on an answer: start that answer's own path with a new step of this type. Undefined at the step limit. */
  onBranch?(optionId: string, type: StepType): void;
}

export default function StepSettingsPanel({
  flow, teams = null, teamsFailed = false, propertyError = false, checkFields = false, selectedId, onTriggerChange, onPatchStep, onMove, onDelete, onBranch,
}: Props) {
  if (selectedId === TRIGGER_ID) {
    return (
      <>
        <h3 className="text-base font-semibold text-white">When should this flow start?</h3>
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

  const later = flow.steps.slice(index + 1).map((s) => ({ id: s.id, title: s.title }));
  const choice = isChoiceType(step.type);
  const isHandoff = step.type === 'handoff';
  const hint = HINTS[step.type];
  const fieldErrors = checkFields ? stepFieldErrors(step) : { option: {} as Record<string, string> };
  const errorText = (fieldId: string, message?: string) =>
    message ? <span id={fieldId} role="alert" className="mt-2 block text-xs leading-5 text-rose-300">{message}</span> : null;
  const invalidRing = 'border-rose-400 focus-visible:ring-rose-400';
  const setOption = (id: string, patch: { label?: string; next?: Route }) =>
    onPatchStep({ options: step.options.map((o) => (o.id === id ? { ...o, ...patch } : o)) });

  return (
    <>
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#C4BEFF]">{STEP_TYPES.find((t) => t.type === step.type)?.label}</span>
        <div className="flex">
          <DarkGhostButton aria-label="Move step up" disabled={index === 0} onClick={() => onMove(-1)} className="w-11 p-0"><ArrowUp className={ICON} /></DarkGhostButton>
          <DarkGhostButton aria-label="Move step down" disabled={index === flow.steps.length - 1} onClick={() => onMove(1)} className="w-11 p-0"><ArrowDown className={ICON} /></DarkGhostButton>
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
            <div key={o.id} className="space-y-2 border-l-2 border-[#3C3C48] pl-3">
              <div className="flex gap-1">
                <Input
                  aria-label={`Option ${i + 1}`}
                  className={`${DARK_FIELD} ${fieldErrors.option[o.id] ? invalidRing : ''}`}
                  aria-invalid={fieldErrors.option[o.id] ? true : undefined}
                  aria-describedby={fieldErrors.option[o.id] ? `cfb-option-error-${o.id}` : undefined}
                  placeholder="Option name"
                  value={o.label}
                  maxLength={FLOW_LIMITS.option}
                  onChange={(e) => setOption(o.id, { label: e.target.value })}
                />
                <DarkGhostButton aria-label={`Remove option ${i + 1}`} className="w-11 p-0" onClick={() => onPatchStep({ options: step.options.filter((x) => x.id !== o.id) })}>
                  <X className={ICON} />
                </DarkGhostButton>
              </div>
              {errorText(`cfb-option-error-${o.id}`, fieldErrors.option[o.id])}
              {step.type !== 'checkbox' && (
                <RouteSelect value={o.next} onChange={(v) => setOption(o.id, { next: v })} label={`After option ${i + 1}`} later={later} />
              )}
              {/* Chris, 6 Dec 2026: an answer can start its own path (e.g. Used Cars → questions → the Used Cars team). */}
              {step.type !== 'checkbox' && onBranch && (o.next === 'next' || o.next === 'end') && (
                <StepTypeMenu onPick={(type) => onBranch(o.id, type)} className="min-h-10 w-full rounded-lg">
                  <GitBranch className={ICON} />Branch
                </StepTypeMenu>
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
        <RouteSelect value={isHandoff ? 'end' : step.next} onChange={(v) => onPatchStep({ next: v })} label="After this step" later={later} disabled={isHandoff} />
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
