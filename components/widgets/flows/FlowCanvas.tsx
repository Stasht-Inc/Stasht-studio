// Centre canvas of the Context flow builder (Chris's prototype, 6 Dec 2026): the TRIGGER card, the main-path steps
// (01, 02, …) with connectors and, under a step whose answers have branches, a "Branch segments" panel: one section per
// answer with its steps (B1, B2, …), "+ Add step" and "End of branch". The main path ends with "+ Add step" and
// "End of flow" (hidden once every answer of its last step has a branch).
// Chris, 11 Dec 2026: on a page flow the contact form is a "Contact details" card on the main path that can be moved but
// not deleted, and main-path cards (and that card) drag up / down by their grip (mouse and touch: pointer events; arrow
// keys on the focused grip).
import { useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowDown, Building2, Check, GitBranch, GripVertical, IdCard, MessageCircle, MessageCircleQuestion, Plus, ShoppingBag, Sparkles, Tag } from 'lucide-react';
import {
  CONTACT_ID, CONTACT_TITLE, FLOW_LIMITS, LEAD_TAG_CHOICES, SAMPLE_PRODUCT, DEFAULT_TEAM_LABEL, productChipText, arrangeMain, leadTagOf, stepTypesFor, contactSummary, handoffPropertyName, isChoiceType, isPinnedStep, mainEndsInBranches,
  mainOrder, segmentsUnder, triggerPageLabel, triggerSummary,
  type ContextFlow, type FlowStep, type FlowTeam, type StepType,
} from './flowModel';
import { DarkGhostButton, ICON, StepTypeMenu, stepIcon } from './builderUi';
import { canvasFieldLabels, isFormStep } from './flowFields';
import { TRIGGER_ID } from './StepSettingsPanel';

const SELECTED = 'border-[#9B93FF] ring-2 ring-[#6C60FF]/30';
const IDLE = 'border-[#3C3C48]';

interface Props {
  flow: ContextFlow;
  teams?: FlowTeam[] | null; // the owner's properties (null while loading / failed)
  selectedId: string;
  onSelect(id: string): void;
  /** Add a step of this type: to that segment (a step of it is passed), or to the main path (null). */
  onAdd(type: StepType, inSegmentOf: FlowStep | null): void;
  /** The main path reordered by a drop: step ids plus CONTACT_ID (flowModel arrangeMain). */
  onArrange?(order: string[]): void;
  /** Arrow keys on a focused grip: move that main-path item (a step id or CONTACT_ID) one place. */
  onMoveItem?(id: string, delta: -1 | 1): void;
  /** The main path's "+ Add step" offers "Contact form" (a page flow whose card was removed; flowModel canAddContact). */
  onAddContact?(): void;
}

interface Drag { id: string; pointerId: number; startY: number; startScroll: number; dy: number; order: string[] | null }

// The nearest scrolling ancestor (the canvas on wide screens, the builder body on a phone).
function scroller(el: HTMLElement | null): HTMLElement | null {
  for (let n = el?.parentElement ?? null; n; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n;
  }
  return null;
}

export default function FlowCanvas({ flow, teams = null, selectedId, onSelect, onAdd, onArrange, onMoveItem, onAddContact }: Props) {
  const full = flow.steps.length >= FLOW_LIMITS.steps;
  const order = mainOrder(flow);
  const stepsById = new Map(flow.steps.map((s) => [s.id, s]));
  const listRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const update = (d: Drag | null) => { dragRef.current = d; setDrag(d); };

  // Where the dragged item would land with the pointer at clientY: before the first other item whose middle is below
  // it. The result goes through arrangeMain, so the indicator shows the clamped place (never below an AI / handoff
  // step for the node, never below a pinned last step).
  const landing = (id: string, clientY: number): string[] | null => {
    const others = order.filter((x) => x !== id);
    const els = [...(listRef.current?.querySelectorAll<HTMLElement>('[data-main-item]') ?? [])].filter((el) => el.dataset.mainItem !== id);
    let at = others.length;
    for (let i = 0; i < els.length; i += 1) {
      const r = els[i].getBoundingClientRect();
      if (clientY < r.top + r.height / 2) { at = i; break; }
    }
    const wanted = [...others.slice(0, at), id, ...others.slice(at)];
    const result = mainOrder(arrangeMain(flow, wanted));
    return result.join() === order.join() ? null : result;
  };

  const startDrag = (id: string) => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !onArrange) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    update({ id, pointerId: e.pointerId, startY: e.clientY, startScroll: scroller(listRef.current)?.scrollTop ?? 0, dy: 0, order: null });
  };
  const moveDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const box = scroller(listRef.current);
    // Near the top / bottom of what's visible, scroll so a long flow can be reordered end to end.
    if (box) {
      const r = box.getBoundingClientRect();
      const top = Math.max(r.top, 0);
      const bottom = Math.min(r.bottom, window.innerHeight);
      if (e.clientY < top + 56) box.scrollTop -= 14; else if (e.clientY > bottom - 56) box.scrollTop += 14;
    }
    const scrolled = (box?.scrollTop ?? 0) - d.startScroll;
    update({ ...d, dy: e.clientY - d.startY + scrolled, order: landing(d.id, e.clientY) });
  };
  const endDrag = (commit: boolean) => (e: ReactPointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    update(null);
    if (commit && d.order) onArrange?.(d.order);
  };
  const keyMove = (id: string) => (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    onMoveItem?.(id, e.key === 'ArrowUp' ? -1 : 1);
    // The card moved in the DOM: keep the focus on its grip.
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-drag-handle="${id}"]`)?.focus());
  };

  // The grip in a main-path card's header (a sibling of the card's button, never inside it).
  const grip = (id: string, label: string) => (
    <span
      role="button"
      tabIndex={0}
      data-drag-handle={id}
      aria-label={`Drag to reorder ${label}`}
      aria-keyshortcuts="ArrowUp ArrowDown"
      title="Drag to reorder"
      onPointerDown={startDrag(id)}
      onPointerMove={moveDrag}
      onPointerUp={endDrag(true)}
      onPointerCancel={endDrag(false)}
      onKeyDown={keyMove(id)}
      className={`absolute left-1.5 top-1.5 z-10 flex h-11 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-[#30303A] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9B93FF] ${drag?.id === id ? 'cursor-grabbing' : 'cursor-grab'}`}
      style={{ touchAction: 'none' }}
    >
      <GripVertical className={ICON} />
    </span>
  );

  const card = (step: FlowStep, n: number, inBranch = false, draggable = false) => {
    const Icon = stepIcon(step.type);
    const selected = selectedId === step.id;
    const formLabels = step.type === 'text' && isFormStep(step) ? canvasFieldLabels(step.fields) : null;
    return (
      <DarkGhostButton
        data-step-card
        data-step-id={step.id}
        aria-pressed={selected}
        onClick={() => onSelect(step.id)}
        className={`relative h-auto w-full flex-col items-stretch gap-0 whitespace-normal rounded-2xl border bg-[#1C1C22] p-0 text-left shadow-lg ${selected ? SELECTED : IDLE}`}
      >
        <span className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-[#8B80FF] bg-[#1C1C22]" />
        <span className={`flex items-center gap-3 border-b border-[#303039] py-3 pr-5 ${draggable ? 'pl-11' : 'pl-5'}`}>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#6C60FF]/20 text-[#B9B2FF]"><Icon className={ICON} /></span>
          <span className="min-w-0 flex-1 break-words text-sm font-medium text-white">{step.title}</span>
          <span data-step-number className="text-xs text-slate-300">{inBranch ? `B${n + 1}` : String(n + 1).padStart(2, '0')}</span>
        </span>
        <span className="block px-5 py-4">
          <span className="block whitespace-pre-wrap break-words text-sm leading-6 text-slate-300">{productChipText(step.prompt)}</span>
          {step.type === 'product' && (
            // The Product card (2 Jan 2027): a stand-in for the product the visitor taps Ask us on.
            <span data-product-card className={`${step.prompt.trim() ? 'mt-3 ' : ''}flex items-center gap-3 rounded-lg border border-[#42424E] bg-[#26262F] px-3 py-2`}>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#2D2B40] text-[#B9B2FF]"><ShoppingBag className={ICON} /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-white">{SAMPLE_PRODUCT.title}</span>
                <span className="block truncate text-xs text-slate-300">{SAMPLE_PRODUCT.spec}</span>
              </span>
              <span className="text-xs text-[#C4BEFF]">+ variants</span>
            </span>
          )}
          {isChoiceType(step.type) && (
            <span className="mt-4 flex flex-wrap gap-2">
              {step.options.map((o) => (
                <span key={o.id} className="flex min-w-0 max-w-full items-center gap-2 rounded-lg border border-[#42424E] bg-[#26262F] px-3 py-2 text-sm text-white">
                  <Icon className={ICON} />
                  <span className={`min-w-0 break-words ${o.label.trim() ? '' : 'text-rose-300'}`}>{o.label.trim() || 'Untitled option'}</span>
                  {step.type !== 'checkbox' && o.next !== 'next' && <GitBranch data-route-mark className="h-3 w-3 shrink-0 text-[#B9B2FF]" />}
                </span>
              ))}
            </span>
          )}
          {step.type === 'text' && (formLabels ? (
            // A quote form (2 Jan 2027): its first field labels, then "+N more".
            <span data-form-labels className="mt-3 block space-y-1 rounded-lg border border-[#42424E] px-3 py-2 text-sm text-slate-300">
              {formLabels.shown.map((l, i) => <span key={i} className="block truncate">{l}</span>)}
              {formLabels.more > 0 && <span className="block text-xs text-[#C4BEFF]">+{formLabels.more} more</span>}
            </span>
          ) : (
            <span className="mt-3 block rounded-lg border border-[#42424E] px-3 py-2 text-sm text-slate-300">Visitor types a response…</span>
          ))}
          {step.type === 'ai' && (
            <span className="mt-3 inline-flex items-center gap-1.5 text-xs text-[#C4BEFF]">
              <Sparkles className="h-3 w-3 shrink-0" />Uses all previous answers
            </span>
          )}
          {step.type === 'visitor_question' && (
            <span data-question-mark className="mt-3 inline-flex items-center gap-1.5 text-xs text-[#C4BEFF]">
              <MessageCircleQuestion className="h-3 w-3 shrink-0" />Visitor question
            </span>
          )}
          {leadTagOf(step) && (step.type === 'handoff' || step.type === 'text') && (
            <span data-lead-tag className="mt-3 mr-3 inline-flex items-center gap-1.5 text-xs text-[#C4BEFF]">
              <Tag className="h-3 w-3 shrink-0" />Tag: {LEAD_TAG_CHOICES.find((c) => c.value === leadTagOf(step))?.label}
            </span>
          )}
          {/* Hidden with no properties (the select says "No properties") and, for a chosen one, until the list loads. */}
          {step.type === 'handoff' && !(teams && !teams.length) && (teams || step.property_id == null) && (
            <span data-handoff-property className="mt-3 inline-flex items-center gap-1.5 text-xs text-[#C4BEFF]">
              <Building2 className="h-3 w-3 shrink-0" />{handoffPropertyName(step, teams) || (step.property_id == null ? DEFAULT_TEAM_LABEL : 'Choose a property')}
            </span>
          )}
        </span>
        <span className="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-[#8B80FF] bg-[#1C1C22]" />
      </DarkGhostButton>
    );
  };

  // The "Branch segments" panel under a step (also under a branch step whose own answers have branches).
  const segments = (step: FlowStep, nested = false) => {
    const groups = segmentsUnder(flow, step.id);
    if (!groups.length) return null;
    return (
      <div data-branch-segments className={`mt-5 rounded-2xl border border-[#4A4560] bg-[#1A1921]/95 p-4 ${nested ? 'w-full' : 'w-[calc(100%+7rem)] max-w-[760px]'}`}>
        <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#C4BEFF]">
          <GitBranch className={ICON} />Branch segments
        </div>
        <div className={`grid gap-4 ${groups.length > 1 && !nested ? 'md:grid-cols-2' : ''}`}>
          {groups.map((g) => (
            <section key={g[0].segment_id} data-segment={g[0].segment_label} className="min-w-0 rounded-xl border border-[#3A354F] bg-[#202027] p-3">
              <div className="mb-3 flex items-center gap-2 border-b border-[#35343E] pb-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#6C60FF]/20 text-[#C4BEFF]"><GitBranch className="h-3.5 w-3.5" /></span>
                <span className="min-w-0 truncate text-sm font-medium text-white">{g[0].segment_label}</span>
                <span className="ml-auto shrink-0 text-xs text-slate-300">{g.length} {g.length === 1 ? 'step' : 'steps'}</span>
              </div>
              <div className="space-y-5">
                {g.map((s, i) => (
                  <div key={s.id} className="space-y-5">
                    {card(s, i, true)}
                    {segments(s, true)}
                    {i < g.length - 1 && <div className="mx-auto h-5 w-px bg-[#494953]" aria-hidden="true" />}
                  </div>
                ))}
              </div>
              <div className="mx-auto h-5 w-px bg-[#494953]" aria-hidden="true" />
              <div className="relative flex justify-center">
                <StepTypeMenu types={stepTypesFor(flow)} disabled={full} onPick={(type) => onAdd(type, g[0])} className="bg-[#25242C] px-4"><Plus className={ICON} />Add step</StepTypeMenu>
              </div>
              <div className="mx-auto h-5 w-px bg-[#494953]" aria-hidden="true" />
              <span className="mx-auto flex w-fit items-center gap-2 rounded-full border border-[#3C3C48] bg-[#1C1C22] px-3 py-2 text-xs text-slate-300">
                <Check className="h-3 w-3 shrink-0" />End of branch
              </span>
            </section>
          ))}
        </div>
      </div>
    );
  };

  // The Contact details node (page flows): moved or removed (its settings' Remove); no step number.
  const contactCard = () => {
    const selected = selectedId === CONTACT_ID;
    return (
      <DarkGhostButton
        data-contact-card
        aria-pressed={selected}
        onClick={() => onSelect(CONTACT_ID)}
        className={`relative h-auto w-full flex-col items-stretch gap-0 whitespace-normal rounded-2xl border bg-[#1C1C22] p-0 text-left shadow-lg ${selected ? SELECTED : IDLE}`}
      >
        <span className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-[#8B80FF] bg-[#1C1C22]" />
        <span className={`flex items-center gap-3 border-b border-[#303039] py-3 pr-5 ${onArrange ? 'pl-11' : 'pl-5'}`}>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-900/50 text-emerald-300"><IdCard className={ICON} /></span>
          <span className="min-w-0 flex-1 break-words text-sm font-medium text-white">{CONTACT_TITLE}</span>
        </span>
        <span data-contact-summary className="block px-5 py-4 text-sm leading-6 text-slate-300">{contactSummary(flow)}</span>
        <span className="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-[#8B80FF] bg-[#1C1C22]" />
      </DarkGhostButton>
    );
  };

  return (
    <main
      data-cfb-canvas
      className="relative min-h-[500px] min-w-0 flex-none lg:flex-1 lg:overflow-y-auto"
      style={{ backgroundImage: 'radial-gradient(#303038 1px, transparent 1px)', backgroundSize: '24px 24px' }}
    >
      <div className="flex items-center justify-between gap-3 p-5">
        <span className="rounded-full border border-[#34343E] bg-[#1C1C22] px-3 py-1.5 text-xs text-slate-300">CONVERSATION FLOW</span>
        <span data-cfb-step-count className="text-xs text-slate-300">{flow.steps.length} steps</span>
      </div>
      <div className="mx-auto flex w-full max-w-[540px] flex-col items-center px-5 pb-16 pt-5">
        <DarkGhostButton
          data-trigger-card
          aria-pressed={selectedId === TRIGGER_ID}
          onClick={() => onSelect(TRIGGER_ID)}
          className={`h-auto min-h-20 w-full max-w-[360px] justify-start gap-4 whitespace-normal rounded-2xl border bg-[#1C1C22] p-5 text-left shadow-lg ${selectedId === TRIGGER_ID ? SELECTED : IDLE}`}
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-900/50 text-emerald-300">
            <MessageCircle className="h-5 w-5 shrink-0" />
          </span>
          <span className="min-w-0">
            <span className="mb-1 block text-xs text-slate-300">TRIGGER</span>
            <span data-trigger-text className="block break-words text-sm font-semibold text-white">{triggerSummary(flow)}</span>
            {/* Chris's prototype: the page it runs on, else "Add a page URL" (the card opens the trigger settings). */}
            <span data-trigger-page className="mt-1 block break-all text-xs text-[#C4BEFF]">{triggerPageLabel(flow) || 'Add a page URL'}</span>
          </span>
        </DarkGhostButton>

        <div ref={listRef} data-main-list className="flex w-full flex-col items-center">
          {order.map((id) => {
            const step = stepsById.get(id);
            const n = step ? order.filter((x) => x !== CONTACT_ID).indexOf(id) : -1;
            const draggable = !!onArrange && (id === CONTACT_ID || !isPinnedStep(flow, id));
            const dragging = drag?.id === id;
            // The drop line: above the item the dragged one would land before (or under the last item).
            const landed = drag?.order ?? null;
            const at = landed ? landed.indexOf(drag!.id) : -1;
            const before = landed ? landed[at + 1] : undefined;
            const lastOther = order.filter((x) => x !== drag?.id).slice(-1)[0];
            const lineAbove = !!landed && !dragging && before === id;
            const lineBelow = !!landed && !dragging && before === undefined && lastOther === id;
            return (
              <div
                key={id}
                data-main-item={id}
                className={`relative flex w-full flex-col items-center ${dragging ? 'z-20 opacity-90' : ''}`}
                style={dragging ? { transform: `translateY(${drag!.dy}px)` } : undefined}
              >
                {lineAbove && <div data-drop-line className="absolute left-0 right-0 top-0 h-1 rounded-full bg-[#9B93FF]" />}
                <div className="flex h-14 flex-col items-center text-[#676775]" aria-hidden="true">
                  <div className="w-px flex-1 bg-[#494953]" />
                  <ArrowDown className="h-4 w-4 shrink-0" />
                </div>
                <div className={`relative w-full ${dragging ? 'shadow-2xl' : ''}`}>
                  {step ? card(step, n, false, draggable) : contactCard()}
                  {draggable && grip(id, step ? step.title : CONTACT_TITLE)}
                </div>
                {step && segments(step)}
                {lineBelow && <div data-drop-line className="absolute -bottom-3 left-0 right-0 h-1 rounded-full bg-[#9B93FF]" />}
              </div>
            );
          })}
        </div>

        {!mainEndsInBranches(flow) && (
          <>
            <div className="h-9 w-px bg-[#494953]" aria-hidden="true" />
            <StepTypeMenu types={stepTypesFor(flow)} disabled={full} onPick={(type) => onAdd(type, null)} onAddContact={onAddContact}><Plus className={ICON} />Add step</StepTypeMenu>
            <div className="h-9 w-px bg-[#494953]" aria-hidden="true" />
            <span className="flex items-center gap-2 rounded-full border border-[#3C3C48] bg-[#1C1C22] px-4 py-2 text-xs text-slate-300">
              <Check className="h-3 w-3 shrink-0" />End of flow
            </span>
          </>
        )}
      </div>
    </main>
  );
}
