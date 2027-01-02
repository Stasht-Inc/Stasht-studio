// A lead's Front Desk flow runs as "Answers" rows inside the conversation (Chris, 2 Jan 2027: "what exactly does Flow
// answers mean? why is this at the top of the chat?"). Each run sits among the messages at the point it started;
// a run with no answers is left out. Pure helpers (no React), so `node --test` loads them.
import type { FlowRun } from '../../services/leadsAPI';

export const FLOW_ANSWERS_LABEL = 'Answers';

export interface FlowRunTimelineItem { _type: 'flowRun'; _date: number; data: FlowRun }

export function flowRunHasAnswers(run: FlowRun): boolean {
  return Array.isArray(run.answers) && run.answers.length > 0;
}

/** "Answers · RWS - Website (Main)"; just "Answers" when the flow has no name. */
export function flowRunTitle(run: Pick<FlowRun, 'flow_name'>): string {
  const name = (run.flow_name ?? '').trim();
  return name ? `${FLOW_ANSWERS_LABEL} · ${name}` : FLOW_ANSWERS_LABEL;
}

// The thread carries every message and at most 20 runs (newest), so no run can predate the loaded messages. A run
// with no (or a bad) started_at goes to the start of the conversation: flows run when a chat opens.
function runTime(run: FlowRun): number {
  const t = run.started_at ? Date.parse(run.started_at) : NaN;
  return Number.isFinite(t) ? t : 0;
}

function matches(run: FlowRun, q: string): boolean {
  // A quote form's field labels and values too (2 Jan 2027).
  const hay = [run.flow_name, ...run.answers.flatMap((a) => [a.title, a.prompt, a.answer, ...(a.fields ?? []).flatMap((f) => [f.label, f.value])])];
  return hay.some((s) => typeof s === 'string' && s.toLowerCase().includes(q));
}

/** Timeline items for the runs worth showing; `q` = the thread's search text (blank = all). */
export function flowRunTimelineItems(runs: FlowRun[] | null | undefined, q: string): FlowRunTimelineItem[] {
  const needle = (q ?? '').toLowerCase().trim();
  return (runs ?? [])
    .filter(flowRunHasAnswers)
    .filter((r) => !needle || matches(r, needle))
    .map((r) => ({ _type: 'flowRun' as const, _date: runTime(r), data: r }));
}
