import { useState } from 'react';
import { ChevronDown, FileText, ListChecks } from 'lucide-react';
import type { FlowRun, FlowRunStatus } from '../../services/leadsAPI';
import { flowAnswerLabel, handedToValue } from '../widgets/flows/flowModel';
import { flowRunTitle, FLOW_ANSWERS_LABEL } from './flowRunsTimeline';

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

/**
 * "Answers · <flow name>": one flow run, inside the conversation at the point it ran (Chris, 2 Jan 2027 — it used to be
 * a "Flow answers" box pinned above the thread). Collapsed by default; open, it lists each question and its answer.
 * The caller leaves out runs with no answers (flowRunTimelineItems).
 */
export default function FlowAnswersItem({ run, dateLabel, searching = false }: { run: FlowRun; dateLabel?: string; searching?: boolean }) {
  // null = follow the default: collapsed, but open while the thread is searched (the match may be inside).
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? searching;
  const setOpen = (next: boolean | ((v: boolean) => boolean)) => setChosen(typeof next === 'function' ? next(open) : next);
  const answers = run.answers ?? [];
  const title = flowRunTitle(run);
  return (
    <div data-flow-run={run.id} className="py-2.5">
      <div className="rounded-xl border border-gray-200 bg-white">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={`${title}, ${FLOW_STATUS_LABELS[run.status] ?? run.status}`}
          className="w-full flex items-center gap-2 px-2 py-1.5 text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-400"
        >
          <span className="h-8 w-8 rounded-full bg-white flex items-center justify-center shrink-0">
            <ListChecks className="w-4 h-4 text-gray-400" aria-hidden="true" />
          </span>
          <span className="flex-1 min-w-0 truncate text-sm text-gray-600">
            {FLOW_ANSWERS_LABEL}
            {title !== FLOW_ANSWERS_LABEL && <> · <span className="font-medium text-gray-700">{run.flow_name.trim()}</span></>}
          </span>
          <span data-flow-status className="shrink-0 inline-flex items-center h-5 px-1.5 rounded border border-gray-200 bg-gray-100 text-[12px] font-medium text-gray-600 whitespace-nowrap">
            {FLOW_STATUS_LABELS[run.status] ?? run.status}
          </span>
          {dateLabel && <span className="max-sm:hidden text-sm text-gray-600 shrink-0">{dateLabel}</span>}
          <ChevronDown className={`w-4 h-4 shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        {open && (
          <dl className="px-3.5 pb-3 space-y-2 border-t border-gray-100 pt-2.5">
            {answers.map((a, i) => {
              // A Team handoff's entry: "Handed to" → the property (the API records "Handed to {name}"); a Visitor
              // question's: its title → "{n} questions asked".
              const handoff = a.kind === 'handoff';
              // A quote form (2 Jan 2027): its prompt, then each field label → value, then its files (as the thread's).
              if (a.kind === 'form' && a.fields?.length) {
                return (
                  <div key={i} data-flow-answer data-flow-form>
                    <dt className="text-sm text-gray-600 [overflow-wrap:anywhere]">{flowAnswerLabel(a)}</dt>
                    <dd className="mt-1 space-y-1.5">
                      {a.fields.map((f, j) => (
                        <div key={f.id ?? j} data-flow-form-field>
                          <span className="block text-sm text-gray-600 [overflow-wrap:anywhere]">{f.label}</span>
                          <span className="block text-base text-gray-900 [overflow-wrap:anywhere] whitespace-pre-line">{f.value}</span>
                        </div>
                      ))}
                      {(a.files ?? []).length > 0 && (
                        <div data-flow-form-files className="flex flex-wrap gap-2 pt-1">
                          {(a.files ?? []).map((file, j) => (file.content_type?.startsWith('image/') ? (
                            <a key={file.id ?? j} href={file.url} target="_blank" rel="noopener noreferrer" title={file.filename}
                              className="block h-24 w-24 rounded-lg overflow-hidden border border-gray-200 hover:opacity-90 transition-opacity">
                              <img src={file.url} alt={file.filename} className="h-full w-full object-cover" />
                            </a>
                          ) : (
                            <a key={file.id ?? j} href={file.url} target="_blank" rel="noopener noreferrer" title={file.filename}
                              className="flex items-center gap-2 max-w-[220px] min-w-0 rounded-lg border border-gray-200 bg-white px-2.5 py-2 hover:bg-gray-50 transition-colors">
                              <span className="h-8 w-8 rounded-md bg-red-50 flex items-center justify-center shrink-0"><FileText className="w-4 h-4 text-red-500" /></span>
                              <span className="min-w-0 block text-xs font-medium text-gray-700 truncate">{file.filename}</span>
                            </a>
                          )))}
                        </div>
                      )}
                    </dd>
                  </div>
                );
              }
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
    </div>
  );
}
