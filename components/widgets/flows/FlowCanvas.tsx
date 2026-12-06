// Centre canvas of the Context flow builder: the TRIGGER card, one card per step with connectors,
// "+ Add step" (a menu of the step types) and "End of flow".
import { ArrowDown, Building2, Check, GitBranch, MessageCircle, Plus, Sparkles } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../ui/dropdown-menu';
import { FLOW_LIMITS, STEP_TYPES, handoffPropertyName, isChoiceType, type ContextFlow, type FlowTeam, type StepType } from './flowModel';
import { DarkGhostButton, ICON, STEP_ICONS } from './builderUi';
import { TRIGGER_ID } from './StepSettingsPanel';

const SELECTED = 'border-[#9B93FF] ring-2 ring-[#6C60FF]/30';
const IDLE = 'border-[#3C3C48]';

interface Props {
  flow: ContextFlow;
  teams?: FlowTeam[] | null; // the owner's properties (null while loading / failed)
  selectedId: string;
  onSelect(id: string): void;
  onAdd(type: StepType): void;
}

export default function FlowCanvas({ flow, teams = null, selectedId, onSelect, onAdd }: Props) {
  const full = flow.steps.length >= FLOW_LIMITS.steps;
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
            <span className="break-words text-sm font-semibold text-white">{flow.trigger_instruction}</span>
          </span>
        </DarkGhostButton>

        {flow.steps.map((step, i) => {
          const Icon = STEP_ICONS[step.type];
          const selected = selectedId === step.id;
          return (
            <div key={step.id} className="flex w-full flex-col items-center">
              <div className="flex h-14 flex-col items-center text-[#676775]" aria-hidden="true">
                <div className="w-px flex-1 bg-[#494953]" />
                <ArrowDown className="h-4 w-4 shrink-0" />
              </div>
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
                  <span className="text-xs text-slate-300">{String(i + 1).padStart(2, '0')}</span>
                </span>
                <span className="block px-5 py-4">
                  <span className="block whitespace-pre-wrap break-words text-sm leading-6 text-slate-300">{step.prompt}</span>
                  {isChoiceType(step.type) && (
                    <span className="mt-4 flex flex-wrap gap-2">
                      {step.options.map((o) => (
                        <span key={o.id} className="flex min-w-0 max-w-full items-center gap-2 rounded-lg border border-[#42424E] bg-[#26262F] px-3 py-2 text-sm text-white">
                          <Icon className={ICON} />
                          <span className="min-w-0 break-words">{o.label || 'Untitled option'}</span>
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
            </div>
          );
        })}

        <div className="h-9 w-px bg-[#494953]" aria-hidden="true" />
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild disabled={full}>
            <DarkGhostButton className="gap-2 rounded-full border border-dashed border-[#777080] bg-[#202027] px-5" disabled={full}>
              <Plus className={ICON} />Add step
            </DarkGhostButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center" className="w-60 border border-[#3C3C48] bg-[#1C1C22] p-1 text-white">
            {STEP_TYPES.map(({ type, label, detail }) => {
              const Icon = STEP_ICONS[type];
              return (
                <DropdownMenuItem
                  key={type}
                  onSelect={() => onAdd(type)}
                  className="cursor-pointer gap-3 rounded-md px-2 py-2 text-white focus:bg-[#30303A] focus:text-white data-[highlighted]:bg-[#30303A]"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2D2B40] text-[#B9B2FF]"><Icon className={ICON} /></span>
                  <span className="min-w-0">
                    <span className="block text-sm text-white">{label}</span>
                    <span className="block text-xs text-slate-300">{detail}</span>
                  </span>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="h-9 w-px bg-[#494953]" aria-hidden="true" />
        <span className="flex items-center gap-2 rounded-full border border-[#3C3C48] bg-[#1C1C22] px-4 py-2 text-xs text-slate-300">
          <Check className="h-3 w-3 shrink-0" />End of flow
        </span>
      </div>
    </main>
  );
}
