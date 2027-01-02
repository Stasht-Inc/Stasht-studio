// Chris's "Context flow builder" (Figma Make prototype, ContextFlowBuilder.tsx): a full-screen dark overlay with
// the step palette (left), the conversation canvas (centre) and Step settings / Test flow (right).
// The caller saves: onSave gets the trimmed flow and resolves (optionally with the saved flow, whose id and
// updated_at are kept), or throws an Error whose message is shown as the toast (e.g. the server's 422 message).
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, GitBranch, IdCard, Monitor, Play, Save, Sparkles } from 'lucide-react';
import { toast, type ExternalToast } from 'sonner';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../../ui/alert-dialog';
import {
  BUILDER_TOAST_WIDE, FLOW_LIMITS, FLOW_NAME_REQUIRED_MESSAGE, PROPERTY_SAVE_MESSAGE, builderToastPosition, stepTypesFor, firstInvalidStepIndex, firstPropertyErrorIndex, forceHandoffEnd, handoffPropertyName,
  ADD_CONTACT_DETAIL, ADD_CONTACT_LABEL, CONTACT_ID, addBranch, addContact, addStepTo, canAddContact, removeContact, arrangeMain, deleteStepById, mainSteps, moveInSegment, moveMainItem, normalizeBranches, normalizeFlow, removeOption, renameOption,
  flowStart, linkHandlesTakenBy, pagesTakenBy, startsFromOf, triggerPagesProblem, validateFlow, validateSegment, withPageFields, type ContextFlow, type FlowStep, type FlowTeam, type StartsFrom, type StepType,
} from './flowModel';
import { widgetsAPI } from '../../../services/widgetsAPI';
import { DarkGhostButton, DARK_FIELD, FieldLabel, ICON, STEP_ICONS } from './builderUi';
import FlowCanvas from './FlowCanvas';
import StepSettingsPanel, { TRIGGER_ID } from './StepSettingsPanel';
import FlowTestPanel from './FlowTestPanel';

// Studio's Toaster sits top-right, right over this header's Test flow / Save flow (5 Dec 2026). The builder's own toasts
// go to the bottom instead (bottom-right from 600px, bottom-centre below). Every other toast in the app is unchanged.
const placed = (): ExternalToast => ({
  position: builderToastPosition(typeof window !== 'undefined' && window.matchMedia(BUILDER_TOAST_WIDE).matches),
});

export interface ContextFlowBuilderProps {
  flow: ContextFlow;
  // The saved widget's public id, to load the properties a Team handoff can go to (flow-targets).
  publicId?: string | null;
  /** The widget's allowed domains, for links pasted into the Trigger's "Pages" (none = any website). */
  domains?: string[];
  /** The pages the widget's other flows already use ("Only one context flow can be assigned to each page"). */
  otherPages?: string[];
  /** The widget's other flows: the pages taken are those of the flows with this flow's starting point (otherPages is the fallback). */
  otherFlows?: ContextFlow[];
  /** Ask us is on for this widget: the trigger card offers From (Chris, 29 Dec 2026). */
  askUsOn?: boolean;
  /** keepOpen: "Save segment" saves the flow but stays in the builder (Chris's prototype). */
  onSave(flow: ContextFlow, keepOpen?: boolean): Promise<ContextFlow | void>;
  onClose(): void;
  /** Preview (Chris, 9 Dec 2026): show the saved flow on its page in the homepage preview, as a visitor sees it. */
  onPreview?(path: string, from?: StartsFrom, flowId?: number): void;
}

/** Shown when Preview is pressed before the latest changes are saved, or on a hidden flow. */
export const PREVIEW_SAVE_FIRST = 'Save the flow to preview it.';
export const PREVIEW_HIDDEN = 'Show this flow to preview it.';

type Tab = 'edit' | 'test';

const clone = (f: ContextFlow, domains: string[] = []): ContextFlow => withPageFields(normalizeBranches(forceHandoffEnd(JSON.parse(JSON.stringify(f)) as ContextFlow)), domains);

export default function ContextFlowBuilder({ flow: initial, publicId = null, domains = [], otherPages = [], otherFlows, askUsOn = false, onSave, onClose, onPreview }: ContextFlowBuilderProps) {
  const [flow, setFlow] = useState<ContextFlow>(() => clone(initial, domains));
  // What the Trigger's Page URL is checked against (Chris's prototype: one flow per page). One flow per page for each
  // starting point (29 Dec 2026): the pages taken by the other flows that start the same way.
  const takenPages = otherFlows ? pagesTakenBy(otherFlows, flow) : otherPages;
  // A website button flow's short name: one flow per name (31 Dec 2026).
  const takenHandles = otherFlows ? linkHandlesTakenBy(otherFlows, flow) : [];
  const pageCtx = { domains, otherPages: takenPages, otherHandles: takenHandles };
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(clone(initial, domains)));
  // From's dropdown follows the SAVED starting point, so switching it mid-edit never hides it (showsFromChoice).
  const [savedStartsFrom, setSavedStartsFrom] = useState<StartsFrom>(() => startsFromOf(initial));
  const [selectedId, setSelectedId] = useState(() => initial.steps[0]?.id ?? '');
  const [tab, setTab] = useState<Tab>('edit');
  const [testRun, setTestRun] = useState(0);
  const [saving, setSaving] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  // The owner's properties for Team handoff: null while loading or when the list failed (then only the server checks).
  const [teams, setTeams] = useState<FlowTeam[] | null>(null);
  const [teamsFailed, setTeamsFailed] = useState(false);
  const [nameError, setNameError] = useState(false); // a save was refused for the flow name
  const [checkProperty, setCheckProperty] = useState(false); // a save was refused for a missing property
  const [checkFields, setCheckFields] = useState(false); // a save was refused for a step's empty field: show them under the fields
  const rootRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  // A flow that was never saved (no id) is always unsaved, so Back asks before dropping it.
  const dirty = !flow.id || JSON.stringify(flow) !== savedJson;
  const full = flow.steps.length >= FLOW_LIMITS.steps;
  const selectedIndex = flow.steps.findIndex((s) => s.id === selectedId);

  useEffect(() => { nameRef.current?.focus(); }, []);

  useEffect(() => {
    if (!publicId) { setTeamsFailed(true); return; }
    let live = true;
    void widgetsAPI.flowTargets(publicId).then((res) => {
      if (!live) return;
      if (res.ok && Array.isArray(res.data?.teams)) setTeams(res.data.teams); else setTeamsFailed(true);
    });
    return () => { live = false; };
  }, [publicId]);

  const requestClose = () => {
    if (saving) return; // the save in flight decides; Back / Esc wait for it
    if (dirty) setConfirmClose(true); else onClose();
  };

  // Esc = Back, unless a menu or the confirm dialog is open (they close themselves).
  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('[role="menu"], [role="alertdialog"]')) return;
      closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const select = (id: string) => { setSelectedId(id); setTab('edit'); };

  const showStep = (id: string) => {
    select(id);
    requestAnimationFrame(() => rootRef.current?.querySelector(`[data-step-id="${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  };

  // Chris's prototype (6 Dec 2026): a new step goes at the end of the selected step's branch segment, or of the main
  // path; "+ Add step" inside a segment adds to that segment.
  const addStep = (type: StepType, inSegmentOf?: FlowStep | null) => {
    if (full) return;
    const from = inSegmentOf === undefined ? flow.steps.find((s) => s.id === selectedId) ?? null : inSegmentOf;
    const { flow: next, step } = addStepTo(flow, type, from);
    setFlow(next);
    showStep(step.id);
  };

  // "Add branch" starts the answer's branch (a "{answer} branch" message); "Edit branch" selects its first step.
  const branch = (optionId: string) => {
    const { flow: next, selectId } = addBranch(flow, selectedId, optionId);
    setFlow(next);
    showStep(selectId);
  };

  // Option label edits go through renameOption (the branch label follows); everything else patches the step.
  const patchStep = (patch: Partial<FlowStep>) =>
    setFlow((f) => normalizeBranches({ ...f, steps: f.steps.map((s) => (s.id === selectedId ? { ...s, ...patch } : s)) }));

  const deleteStep = () => {
    const next = deleteStepById(flow, selectedId);
    setFlow(next);
    setSelectedId(next.steps[0]?.id ?? '');
  };

  // Chris, 29 Dec 2026: the Contact details card can be removed (ask_details 'never') and added back from Add step.
  const deleteContact = () => {
    setFlow((f) => removeContact(f));
    setSelectedId(flow.steps[0]?.id ?? '');
  };
  const restoreContact = () => {
    setFlow((f) => addContact(f));
    select(CONTACT_ID);
  };
  const contactAddable = canAddContact(flow);

  // Point at what's wrong: the name field, the trigger, or the first bad step (selected and scrolled to).
  const showProblem = (f: ContextFlow) => {
    const name = f.name.trim();
    if (!name || name.length > FLOW_LIMITS.name) { setNameError(true); nameRef.current?.focus(); return; }
    // The trigger: its instruction (message mode), or its pages (page mode; the error shows under Pages).
    const trigger = f.trigger_instruction.trim();
    if (triggerPagesProblem(f, pageCtx)) {
      // The Page URL (Chris: the prefilled website address may be in use): focus it, which also scrolls it into view on
      // a phone, where the settings sit under the canvas.
      showStep(TRIGGER_ID);
      const field = startsFromOf(f) === 'link' ? 'cfb-link-handle' : 'cfb-page-url';
      requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(field)?.focus()));
      return;
    }
    if ((!trigger && flowStart(f) !== 'pages') || trigger.length > FLOW_LIMITS.trigger) { showStep(TRIGGER_ID); return; }
    const bad = firstInvalidStepIndex(f);
    if (bad >= 0) showStep(f.steps[bad].id);
  };

  const save = async () => {
    const invalid = validateFlow(flow, pageCtx);
    if (invalid) {
      setCheckFields(true);
      toast.error(invalid, placed());
      showProblem(flow);
      return;
    }
    const badProperty = firstPropertyErrorIndex(flow, teams);
    if (badProperty >= 0) {
      setCheckProperty(true);
      toast.error(PROPERTY_SAVE_MESSAGE, placed());
      showStep(flow.steps[badProperty].id);
      return;
    }
    // With no properties the select is disabled, so a stale property can't be fixed there: send none (the widget's team).
    const ready = teams && !teams.length
      ? { ...flow, steps: flow.steps.map((s) => (s.type === 'handoff' ? { ...s, property_id: null } : s)) }
      : flow;
    const payload = normalizeFlow(forceHandoffEnd(ready), domains);
    setSaving(true);
    try {
      const saved = (await onSave(payload)) || undefined;
      // The Page URL stays as the owner typed it (the server stores its page address).
      const next = { ...payload, page_url: (flow.page_url ?? '').trim(), id: saved?.id ?? payload.id, updated_at: saved?.updated_at ?? payload.updated_at };
      setFlow(next);
      setSavedJson(JSON.stringify(next));
      setSavedStartsFrom(startsFromOf(next));
      toast.success('Flow saved', placed());
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : 'Unable to save this flow. Please try again.', placed());
    } finally {
      setSaving(false);
    }
  };

  // "Save segment": check this branch's steps, save the whole flow, stay in the builder and go back to the asking step.
  const selectedStep = flow.steps.find((s) => s.id === selectedId);
  const saveSegment = async () => {
    const seg = selectedStep;
    if (!seg?.segment_id || saving) return;
    const invalid = validateSegment(flow, seg.segment_id, teams);
    if (invalid) {
      setCheckFields(true);
      setCheckProperty(true);
      toast.error(invalid, placed());
      return;
    }
    const whole = validateFlow(flow, pageCtx);
    if (whole) {
      setCheckFields(true);
      toast.error(whole, placed());
      showProblem(flow);
      return;
    }
    const ready = teams && !teams.length
      ? { ...flow, steps: flow.steps.map((s) => (s.type === 'handoff' ? { ...s, property_id: null } : s)) }
      : flow;
    const payload = normalizeFlow(forceHandoffEnd(ready), domains);
    setSaving(true);
    try {
      const saved = (await onSave(payload, true)) || undefined;
      // The Page URL stays as the owner typed it (the server stores its page address).
      const next = { ...payload, page_url: (flow.page_url ?? '').trim(), id: saved?.id ?? payload.id, updated_at: saved?.updated_at ?? payload.updated_at };
      setFlow(next);
      setSavedJson(JSON.stringify(next));
      setSavedStartsFrom(startsFromOf(next));
      toast.success('Segment saved', placed());
      showStep(seg.branch_parent_id || mainSteps(next)[0]?.id || TRIGGER_ID);
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : 'Unable to save this flow. Please try again.', placed());
    } finally {
      setSaving(false);
    }
  };

  const openTest = () => { setTestRun((n) => n + 1); setTab('test'); };
  const openPreview = () => {
    if (!onPreview) return;
    if (dirty) { toast.error(PREVIEW_SAVE_FIRST, placed()); return; }
    if (flow.is_enabled === false) { toast.error(PREVIEW_HIDDEN, placed()); return; }
    onPreview(flow.trigger_pages?.[0] || '/', startsFromOf(flow), flow.id);
  };

  return (
    <div
      ref={rootRef}
      data-cfb-root
      role="dialog"
      aria-modal="true"
      aria-labelledby="cfb-title"
      className="fixed inset-0 z-50 flex h-dvh min-h-0 flex-col overflow-x-hidden bg-[#151519] text-white"
      style={{ colorScheme: 'dark' }}
    >
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-[#303039] bg-[#1C1C22] px-4 py-3 lg:px-6">
        <DarkGhostButton onClick={requestClose} aria-label="Back to widget settings" className="h-11 w-11 p-0"><ArrowLeft className="h-5 w-5 shrink-0" /></DarkGhostButton>
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6C60FF]/20 text-[#B9B2FF]"><GitBranch className="h-5 w-5 shrink-0" /></div>
        <div className="min-w-[12rem] flex-1">
          <h2 id="cfb-title" className="text-base font-semibold text-white">Context flow builder</h2>
          <p className="mt-1 text-sm text-slate-300">Script the conversation. Let AI handle the rest.</p>
        </div>
        <DarkGhostButton onClick={openTest} className="ml-auto border border-[#3C3C48]"><Play className={ICON} />Test flow</DarkGhostButton>
        {onPreview && <DarkGhostButton onClick={openPreview} className="border border-[#3C3C48]"><Monitor className={ICON} />Preview</DarkGhostButton>}
        <Button onClick={save} disabled={saving} className="min-h-11 rounded-lg bg-[#6C60FF] px-5 text-white hover:bg-[#5A4FE5]">
          <Save className={ICON} />Save flow
        </Button>
      </header>

      <div data-cfb-body className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <aside className="shrink-0 border-b border-[#303039] bg-[#1C1C22] p-5 lg:w-60 lg:overflow-y-auto lg:border-b-0 lg:border-r xl:w-64">
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-300">Your flow</p>
          <label className="mt-4 block">
            <FieldLabel>Flow name</FieldLabel>
            <Input
              ref={nameRef}
              aria-label="Flow name"
              value={flow.name}
              maxLength={FLOW_LIMITS.name}
              className={DARK_FIELD}
              aria-invalid={nameError || undefined}
              aria-describedby={nameError ? 'cfb-name-error' : undefined}
              onChange={(e) => { setNameError(false); setFlow((f) => ({ ...f, name: e.target.value })); }}
            />
            {nameError && <span id="cfb-name-error" role="alert" className="mt-2 block text-xs leading-5 text-rose-300">{FLOW_NAME_REQUIRED_MESSAGE}</span>}
          </label>
          <div className="my-6 h-px bg-[#303039]" />
          <h3 className="text-sm font-semibold text-white">Add a step</h3>
          <p className="mt-1 text-sm leading-5 text-slate-300">Build your conversation, one step at a time.</p>
          <div data-palette className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-1">
            {stepTypesFor(flow).map(({ type, label, detail }) => {
              const Icon = STEP_ICONS[type];
              return (
                <DarkGhostButton
                  key={type}
                  disabled={full}
                  className="h-auto min-h-16 justify-start gap-3 whitespace-normal border border-[#303039] bg-[#202027] px-3 py-3 text-left hover:border-[#8B80FF]"
                  onClick={() => addStep(type)}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#2D2B40] text-[#B9B2FF]"><Icon className="h-[18px] w-[18px] shrink-0" /></span>
                  <span className="min-w-0">
                    <span className="block text-sm text-white">{label}</span>
                    <span className="mt-1 hidden text-xs text-slate-300 sm:block">{detail}</span>
                  </span>
                </DarkGhostButton>
              );
            })}
            {contactAddable && (
              <DarkGhostButton
                data-palette-contact
                className="h-auto min-h-16 justify-start gap-3 whitespace-normal border border-[#303039] bg-[#202027] px-3 py-3 text-left hover:border-[#8B80FF]"
                onClick={restoreContact}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-900/50 text-emerald-300"><IdCard className="h-[18px] w-[18px] shrink-0" /></span>
                <span className="min-w-0">
                  <span className="block text-sm text-white">{ADD_CONTACT_LABEL}</span>
                  <span className="mt-1 hidden text-xs text-slate-300 sm:block">{ADD_CONTACT_DETAIL}</span>
                </span>
              </DarkGhostButton>
            )}
          </div>
          <div className="mt-6 rounded-xl border border-[#3A354F] bg-[#272333] p-3">
            <Sparkles className="mb-2 h-4 w-4 shrink-0 text-[#B9B2FF]" />
            <p className="text-sm leading-6 text-slate-300">AI keeps the context. Use steps to guide important questions, then hand the conversation back.</p>
          </div>
        </aside>

        <FlowCanvas
          flow={flow}
          teams={teams}
          selectedId={selectedId}
          onSelect={select}
          onAdd={addStep}
          onArrange={(order) => setFlow((f) => arrangeMain(f, order))}
          onMoveItem={(id, d) => setFlow((f) => moveMainItem(f, id, d))}
          onAddContact={contactAddable ? restoreContact : undefined}
        />

        <aside className="flex min-h-[440px] min-w-0 shrink-0 flex-col border-t border-[#303039] bg-[#1C1C22] lg:w-[320px] lg:border-l lg:border-t-0 xl:w-[360px]">
          <div className="flex shrink-0 border-b border-[#303039] px-4 pt-2" role="tablist" aria-label="Flow panel">
            {(['edit', 'test'] as Tab[]).map((t) => (
              <DarkGhostButton
                key={t}
                role="tab"
                aria-selected={tab === t}
                onClick={() => (t === 'test' ? openTest() : setTab('edit'))}
                className={`flex-1 rounded-none border-b-2 ${tab === t ? 'border-[#9B93FF] text-white' : 'border-transparent'}`}
              >
                {t === 'edit' ? 'Step settings' : 'Test flow'}
              </DarkGhostButton>
            ))}
          </div>
          {tab === 'test' ? (
            <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto"><FlowTestPanel key={testRun} flow={flow} teams={teams} publicId={publicId} /></div>
          ) : (
            <div role="tabpanel" className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
              <StepSettingsPanel
                flow={flow}
                teams={teams}
                teamsFailed={teamsFailed}
                checkFields={checkFields}
                propertyError={checkProperty && selectedIndex >= 0 && flow.steps[selectedIndex].type === 'handoff'
                  && !!teams?.length && handoffPropertyName(flow.steps[selectedIndex], teams) === null}
                selectedId={selectedIndex >= 0 || selectedId === TRIGGER_ID || selectedId === CONTACT_ID ? selectedId : ''}
                domains={domains}
                otherPages={takenPages}
                otherHandles={takenHandles}
                askUsOn={askUsOn}
                savedStartsFrom={savedStartsFrom}
                onTriggerChange={(v) => setFlow((f) => ({ ...f, trigger_instruction: v }))}
                onPatchFlow={(update) => setFlow(update)}
                onPatchStep={patchStep}
                onMove={(d) => setFlow((f) => (selectedId === CONTACT_ID || !f.steps.find((s) => s.id === selectedId)?.segment_id
                  ? moveMainItem(f, selectedId, d) : moveInSegment(f, selectedId, d)))}
                onDelete={deleteStep}
                onRemoveContact={deleteContact}
                onBranch={branch}
                onRenameOption={(optionId, label) => setFlow((f) => renameOption(f, selectedId, optionId, label))}
                onRemoveOption={(optionId) => setFlow((f) => removeOption(f, selectedId, optionId))}
                canAddBranch={!full}
              />
            </div>
          )}
          {tab === 'edit' && selectedStep?.segment_id && (
            <div className="shrink-0 border-t border-[#303039] bg-[#1C1C22] p-4">
              <Button onClick={() => void saveSegment()} disabled={saving} className="min-h-11 w-full rounded-lg bg-[#6C60FF] text-white hover:bg-[#5A4FE5]">
                <Save className={ICON} />Save segment
              </Button>
            </div>
          )}
        </aside>
      </div>

      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#303039] bg-[#1C1C22] px-5 py-2.5 text-xs text-slate-300">
        <span className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${dirty ? 'bg-[#A69DFF]' : 'bg-emerald-400'}`} />
          {dirty ? 'Unsaved changes · Save flow to keep them' : 'Saved'}
        </span>
        <span>Scripted steps + AI context</span>
      </footer>

      <AlertDialog open={confirmClose} onOpenChange={setConfirmClose}>
        <AlertDialogContent className="rounded-2xl border-0 bg-white shadow-xl sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl text-gray-900">Discard changes?</AlertDialogTitle>
            <AlertDialogDescription className="text-base text-gray-600">Your edits to this flow will be lost.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2">
            <AlertDialogCancel className="h-11 rounded-xl border border-gray-200 bg-white text-sm font-medium text-gray-700 shadow-none hover:bg-gray-50 hover:text-gray-900">Keep editing</AlertDialogCancel>
            <Button className="h-11 rounded-xl bg-red-600 text-sm font-medium text-white hover:bg-red-700" onClick={() => { setConfirmClose(false); onClose(); }}>Discard</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
