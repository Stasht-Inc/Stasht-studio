import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { FlowRun, FlowRunStatus } from '../../services/leadsAPI';
import { flowAnswerLabel, handedToValue } from '../widgets/flows/flowModel';

// Badge text per run status (1-2 words). "running" is our own pick: the server contract has no label for it.
export const FLOW_STATUS_LABELS: Record<FlowRunStatus, string> = {
  running: 'Running',
  completed: 'Done',
  handed_off: 'Handed off',
  exited: 'Left',
  stopped: 'Stopped',
};

// Small gray tag on a scripted bubble, same look as the other gray tags in the lead views.
export function FlowTag() {
  return (
    <span data-flow-tag className="shrink-0 inline-flex items-center h-5 px-1.5 rounded border border-gray-200 bg-gray-100 text-[12px] font-medium text-gray-500 whitespace-nowrap">
      Flow
    </span>
  );
}

function RunCard({ run, defaultOpen }: { run: FlowRun; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const answers = run.answers ?? [];
  return (
    <div data-flow-run className="rounded-xl border border-gray-200 bg-white">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full flex items-center gap-2 px-3.5 py-2.5 text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-400"
      >
        <span className="flex-1 min-w-0 truncate text-sm font-semibold text-gray-900">{run.flow_name}</span>
        <span data-flow-status className="shrink-0 inline-flex items-center h-5 px-1.5 rounded border border-gray-200 bg-gray-100 text-[12px] font-medium text-gray-600 whitespace-nowrap">
          {FLOW_STATUS_LABELS[run.status] ?? run.status}
        </span>
        <ChevronDown className={`w-4 h-4 shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <dl className="px-3.5 pb-3 space-y-2 border-t border-gray-100 pt-2.5">
          {answers.length === 0 && <p className="text-sm text-gray-600">No answers yet</p>}
          {answers.map((a, i) => {
            // A Team handoff's entry: "Handed to" → the property (the API records "Handed to {name}"); a Visitor
            // question's: its title → "{n} questions asked".
            const handoff = a.kind === 'handoff';
            return (
              <div key={i} data-flow-answer>
                <dt className="text-sm text-gray-600 [overflow-wrap:anywhere]">{flowAnswerLabel(a)}</dt>
                <dd className="text-base text-gray-900 [overflow-wrap:anywhere] whitespace-pre-line">{handoff ? handedToValue(a.answer ?? '') : a.answer}</dd>
              </div>
            );
          })}
        </dl>
      )}
    </div>
  );
}

/** "Flow answers": one collapsible card per run, newest first (the server sends them that way); the newest starts open. */
export default function FlowAnswersCard({ runs }: { runs: FlowRun[] }) {
  if (!runs.length) return null;
  return (
    <section aria-label="Flow answers" data-flow-answers className="pt-3 pb-1 space-y-2">
      <h3 className="text-sm font-semibold text-gray-900">Flow answers</h3>
      {runs.map((run, i) => <RunCard key={run.id} run={run} defaultOpen={i === 0} />)}
    </section>
  );
}
