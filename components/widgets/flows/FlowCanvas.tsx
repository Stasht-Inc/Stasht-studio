// Centre canvas of the Context flow builder: the TRIGGER card, then the conversation as a tree. A Radio buttons /
// Buttons step whose answers have their own routes splits into one column per answer (Chris, 6 Dec 2026: New Cars,
// Used Cars, Hybrid, each its own path ending with a sales rep). Each path ends with "+ Add step" and "End of flow".
import { ArrowDown, Building2, Check, CornerDownRight, GitBranch, MessageCircle, Plus, Sparkles } from 'lucide-react';
import {
  FLOW_LIMITS, flowLayout, handoffPropertyName, isChoiceType,
  type ContextFlow, type FlowBranch, type FlowNode, type FlowTeam, type StepAttach, type StepType,
} from './flowModel';
import { DarkGhostButton, ICON, STEP_ICONS, StepTypeMenu } from './builderUi';
import { TRIGGER_ID } from './StepSettingsPanel';

const SELECTED = 'border-[#9B93FF] ring-2 ring-[#6C60FF]/30';
const IDLE = 'border-[#3C3C48]';

interface Props {
  flow: ContextFlow;
  teams?: FlowTeam[] | null; // the owner's properties (null while loading / failed)
  selectedId: string;
  onSelect(id: string): void;
  onAdd(type: StepType, attach: StepAttach): void;
}

const Line = ({ h = 'h-9' }: { h?: string }) => <div className={`${h} w-px shrink-0 bg-[#494953]`} aria-hidden="true" />;
const Arrow = () => (
  <div className="flex h-12 flex-col items-center text-[#676775]" aria-hidden="true">
    <div className="w-px flex-1 bg-[#494953]" />
    <ArrowDown className="h-4 w-4 shrink-0" />
  </div>
);
const EndChip = () => (
  <span className="flex items-center gap-2 rounded-full border border-[#3C3C48] bg-[#1C1C22] px-4 py-2 text-xs text-slate-300">
    <Check className="h-3 w-3 shrink-0" />End of flow
  </span>
);

export default function FlowCanvas({ flow, teams = null, selectedId, onSelect, onAdd }: Props) {
  const full = flow.steps.length >= FLOW_LIMITS.steps;
  const layout = flowLayout(flow.steps);

  const card = (index: number) => {
    const step = flow.steps[index];
    const Icon = STEP_ICONS[step.type];
    const selected = selectedId === step.id;
    return (
      <DarkGhostButton
        data-step-card
        data-step-id={step.id}
        aria-pressed={selected}
        onClick={() => onSelect(step.id)}
        className={`relative h-auto w-full flex-col items-stretch gap-0 whitespace-normal rounded-2xl border bg-[#1C1C22] p-0 text-left shadow-lg ${selected ? SELECTED : IDLE}`}
      >
        <span className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-[#8B80FF] bg-[#1C1C22]" />
        <span className="flex items-center gap-3 border-b border-[#303039] px-5 py-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#6C60FF]/20 text-[#B9B2FF]"><Icon className={ICON} /></span>
          <span className="min-w-0 flex-1 break-words text-sm font-medium text-white">{step.title}</span>
          <span className="text-xs text-slate-300">{String(index + 1).padStart(2, '0')}</span>
        </span>
        <span className="block px-5 py-4">
          <span className="block whitespace-pre-wrap break-words text-sm leading-6 text-slate-300">{step.prompt}</span>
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
          {step.type === 'text' && (
            <span className="mt-3 block rounded-lg border border-[#42424E] px-3 py-2 text-sm text-slate-300">Visitor types a response…</span>
          )}
          {step.type === 'ai' && (
            <span className="mt-3 inline-flex items-center gap-1.5 text-xs text-[#C4BEFF]">
              <Sparkles className="h-3 w-3 shrink-0" />Uses all previous answers
            </span>
          )}
          {/* Hidden with no properties (the select says "No properties") and, for a chosen one, until the list loads. */}
          {step.type === 'handoff' && !(teams && !teams.length) && (teams || step.property_id == null) && (
            <span data-handoff-property className="mt-3 inline-flex items-center gap-1.5 text-xs text-[#C4BEFF]">
              <Building2 className="h-3 w-3 shrink-0" />{handoffPropertyName(step, teams) || 'Choose a property'}
            </span>
          )}
        </span>
        <span className="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-[#8B80FF] bg-[#1C1C22]" />
      </DarkGhostButton>
    );
  };

  // "Continues at …": a path that runs into a step already drawn in another column.
  const goto = (index: number) => (
    <DarkGhostButton
      data-goto
      onClick={() => onSelect(flow.steps[index].id)}
      className="h-auto gap-2 whitespace-normal rounded-full border border-[#3C3C48] bg-[#1C1C22] px-4 py-2 text-xs text-slate-300"
    >
      <CornerDownRight className="h-3 w-3 shrink-0" />Continues at {flow.steps[index].title}
    </DarkGhostButton>
  );

  const nodes = (list: FlowNode[]) => list.map((n) => {
    if (n.kind === 'step') {
      return <div key={`s${n.index}`} className="flex w-full max-w-[540px] flex-col items-center"><Arrow />{card(n.index)}</div>;
    }
    if (n.kind === 'goto') return <div key={`g${n.index}`} className="flex flex-col items-center"><Line />{goto(n.index)}</div>;
    return <div key={`b${n.from}`} className="flex w-full flex-col items-center">{branchRow(n.branches)}</div>;
  });

  const tail = (attach: StepAttach, label = 'Add step') => (
    <>
      <Line />
      {attach && (
        <>
          <StepTypeMenu disabled={full} onPick={(type) => onAdd(type, attach)}><Plus className={ICON} />{label}</StepTypeMenu>
          <Line />
        </>
      )}
      <EndChip />
    </>
  );

  // One column per answer, side by side under the step that asks.
  const branchRow = (branches: FlowBranch[]) => (
    <div data-branches className="flex w-full flex-col items-center">
      <Line h="h-6" />
      <div className="flex w-max min-w-full justify-center">
        {branches.map((b, k) => (
          <div key={b.optionId} data-branch={b.label} className="relative flex w-[324px] shrink-0 flex-col items-center px-3">
            {/* The bar joining the columns runs from the first column's centre to the last one's. */}
            {branches.length > 1 && (
              <span
                aria-hidden="true"
                className={`absolute top-0 h-px bg-[#494953] ${k === 0 ? 'left-1/2 right-0' : k === branches.length - 1 ? 'left-0 right-1/2' : 'left-0 right-0'}`}
              />
            )}
            <Line h="h-5" />
            <span className="flex max-w-full items-center gap-2 rounded-full border border-[#6C60FF]/60 bg-[#2D2B40] px-3 py-1.5 text-xs font-medium text-[#D9D5FF]">
              <GitBranch className="h-3 w-3 shrink-0" />
              <span className="min-w-0 truncate">{b.label.trim() || 'Untitled option'}</span>
            </span>
            {nodes(b.nodes)}
            {b.ending === 'end' && tail(b.attach)}
            {b.ending === 'join' && (
              <>
                <Line />
                <span className="flex items-center gap-2 rounded-full border border-[#3C3C48] bg-[#1C1C22] px-4 py-2 text-xs text-slate-300">
                  <ArrowDown className="h-3 w-3 shrink-0" />Continues below
                </span>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <main
      data-cfb-canvas
      className="relative min-h-[500px] min-w-0 flex-none overflow-x-auto lg:flex-1 lg:overflow-y-auto"
      style={{ backgroundImage: 'radial-gradient(#303038 1px, transparent 1px)', backgroundSize: '24px 24px' }}
    >
      <div className="sticky left-0 flex items-center justify-between gap-3 p-5">
        <span className="rounded-full border border-[#34343E] bg-[#1C1C22] px-3 py-1.5 text-xs text-slate-300">CONVERSATION FLOW</span>
        <span data-cfb-step-count className="text-xs text-slate-300">{flow.steps.length} steps</span>
      </div>
      <div className="mx-auto flex w-max min-w-full flex-col items-center px-5 pb-16 pt-5">
        <div className="flex w-full max-w-[540px] flex-col items-center">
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
              <span className="break-words text-sm font-semibold text-white">{flow.trigger_instruction}</span>
            </span>
          </DarkGhostButton>
        </div>

        <div className="flex w-full flex-col items-center">
          {nodes(layout.nodes)}
        </div>

        {/* The main path's end. When it ends in branches, each branch has its own "+ Add step". */}
        {!layout.endsInBranches && tail(layout.attach)}
        {!flow.steps.length && (
          <>
            <Line />
            <StepTypeMenu disabled={full} onPick={(type) => onAdd(type, null)}><Plus className={ICON} />Add step</StepTypeMenu>
          </>
        )}

        {layout.unreached.length > 0 && (
          <div data-unreached className="mt-12 flex w-full max-w-[540px] flex-col items-center gap-4 border-t border-dashed border-[#494953] pt-6">
            <p className="text-center text-xs leading-5 text-slate-300">Not connected. No answer or step leads here yet. Point an answer at it, or delete it.</p>
            {layout.unreached.map((i) => <div key={i} className="w-full">{card(i)}</div>)}
          </div>
        )}
      </div>
    </main>
  );
}
