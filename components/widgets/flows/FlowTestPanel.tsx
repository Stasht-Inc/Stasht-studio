// "Test flow" tab of the Context flow builder: a client-only script simulation (port of the prototype's test
// panel). Same routing as the runtime: an option's route wins over the step's, 'end' finishes, a later step id
// jumps, an unknown or backward one ends.
import { useState } from 'react';
import { ArrowRight, Check, ChevronRight, RotateCcw } from 'lucide-react';
import { Button } from '../../ui/button';
import { Textarea } from '../../ui/textarea';
import { answerRoute, CONTACT_TITLE, contactBefore, contactSummary, handedToNote, handoffPropertyName, isChoiceType, routeTarget, startsFromOf, type ContextFlow, type FlowTeam, type Route } from './flowModel';
import { DarkGhostButton, DARK_FIELD, ICON } from './builderUi';

interface Exchange { prompt: string; answer: string; note?: string | null }

const NOTE = 'text-xs text-slate-300'; // gray 12px, like "Flow started"

export default function FlowTestPanel({ flow, teams = null }: { flow: ContextFlow; teams?: FlowTeam[] | null }) {
  const [index, setIndex] = useState(0);
  const [history, setHistory] = useState<Exchange[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [typed, setTyped] = useState('');
  const [contactDone, setContactDone] = useState(false);
  const step = flow.steps[index];
  // The Contact details node (Chris 11 Dec 2026) is asked here where the website asks it (staging test FD-17).
  const contactNow = !contactDone && contactBefore(flow, step ? step.id : null);
  const sendContact = () => {
    setHistory((h) => [...h, { prompt: CONTACT_TITLE, answer: contactSummary(flow) }]);
    setContactDone(true);
  };
  // A Team handoff to a known property: "Handed to {name}" under its bubble.
  const noteFor = (s: typeof step) => {
    const name = s ? handoffPropertyName(s, teams) : null;
    return name ? handedToNote(name) : null;
  };

  const restart = () => { setIndex(0); setHistory([]); setPicked([]); setTyped(''); setContactDone(false); };

  const answer = (text: string, route: Route = step.next) => {
    setHistory((h) => [...h, { prompt: step.prompt, answer: text, note: noteFor(step) }]);
    // Like the server's FlowRunner::target(): an unknown or backward step id ends the flow.
    setIndex(routeTarget(flow.steps, index, route) ?? flow.steps.length);
    setPicked([]);
    setTyped('');
  };

  const continueStep = () => {
    const chosen = step.options.filter((o) => picked.includes(o.id));
    const text = step.type === 'text' ? typed
      : chosen.length ? chosen.map((o) => o.label).join(', ')
      : step.type === 'ai' ? 'Continue after AI response' : 'Continue';
    answer(text, answerRoute(step, chosen.map((o) => o.id)));
  };

  const choice = step ? isChoiceType(step.type) : false;
  const canContinue = !step ? false : choice ? picked.length > 0 : step.type === 'text' ? typed.trim().length > 0 : true;

  return (
    <div className="flex h-full min-h-[400px] flex-col">
      <div className="flex items-center justify-between border-b border-[#303039] p-5">
        <div>
          <h3 className="text-sm font-semibold text-white">Test conversation</h3>
          <p className="mt-1 text-xs text-slate-300">Script simulation · no live AI</p>
        </div>
        <DarkGhostButton aria-label="Restart test" onClick={restart}><RotateCcw className={ICON} /></DarkGhostButton>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto p-5" aria-live="polite">
        <div data-flow-started className="flex items-center gap-2 text-xs text-slate-300">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />{startsFromOf(flow) === 'ask' ? 'Flow started · Ask us button' : startsFromOf(flow) === 'link' ? 'Flow started · Website button or link' : 'Flow started'}
        </div>
        {history.map((h, i) => (
          <div key={i} className="space-y-3">
            <p className="whitespace-pre-wrap break-words rounded-xl rounded-tl-sm bg-[#2A2A35] p-3 text-sm leading-6 text-white">{h.prompt}</p>
            {h.note && <p data-handed-to className={NOTE}>{h.note}</p>}
            {/* The visitor's answer: a purple tint, not solid purple, so it doesn't read as a button (Chris 9 Dec 2026). */}
            <p data-flow-answer className="ml-8 whitespace-pre-wrap break-words rounded-xl rounded-tr-sm border border-[#6C60FF]/40 bg-[#6C60FF]/20 p-3 text-sm leading-6 text-white">{h.answer}</p>
          </div>
        ))}
        {contactNow ? (
          <div data-contact-step className="space-y-3">
            <p className="whitespace-pre-wrap break-words rounded-xl rounded-tl-sm bg-[#2A2A35] p-4 text-sm leading-6 text-white">
              Almost done. How can we reach you?
            </p>
            <div className="space-y-2 rounded-xl border border-[#3C3C48] p-3 text-sm text-slate-300">
              <p className="font-medium text-white">{CONTACT_TITLE}</p>
              <p>{contactSummary(flow)}</p>
            </div>
            <Button className="min-h-11 w-full bg-[#6C60FF] text-white hover:bg-[#5A4FE5]" onClick={sendContact}>
              Send details<ArrowRight className={ICON} />
            </Button>
          </div>
        ) : !step ? (
          <>
            <div className="rounded-xl border border-emerald-700 bg-emerald-950 p-4 text-sm text-emerald-200">
              <Check className="mb-2 h-5 w-5 shrink-0" />
              Flow complete. Answers are available to the AI.
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <span className="h-2 w-2 rounded-full bg-slate-400" />End of flow
            </div>
          </>
        ) : (
          <>
            <p className="whitespace-pre-wrap break-words rounded-xl rounded-tl-sm bg-[#2A2A35] p-4 text-sm leading-6 text-white">{step.prompt}</p>
            {noteFor(step) && <p data-handed-to className={NOTE}>{noteFor(step)}</p>}
            {choice && (
              <div className="space-y-2">
                {step.options.map((o) => (step.type === 'buttons' ? (
                  <DarkGhostButton
                    key={o.id}
                    className="w-full justify-start whitespace-normal border border-[#6C60FF] text-left text-white"
                    onClick={() => answer(o.label, answerRoute(step, [o.id]))}
                  >
                    <span className="min-w-0 break-words">{o.label}</span><ChevronRight className={`${ICON} ml-auto`} />
                  </DarkGhostButton>
                ) : (
                  <label key={o.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-[#3C3C48] p-3 text-sm text-white">
                    <input
                      type={step.type === 'checkbox' ? 'checkbox' : 'radio'}
                      name="test-answer"
                      checked={picked.includes(o.id)}
                      className="h-4 w-4 accent-[#8B80FF] focus-visible:ring-2"
                      onChange={() => setPicked((p) => (step.type === 'radio' ? [o.id] : p.includes(o.id) ? p.filter((x) => x !== o.id) : [...p, o.id]))}
                    />
                    <span className="min-w-0 break-words">{o.label}</span>
                  </label>
                )))}
              </div>
            )}
            {step.type === 'text' && (
              <Textarea aria-label="Test response" className={`${DARK_FIELD} min-h-24`} placeholder="Type your response…" value={typed} onChange={(e) => setTyped(e.target.value)} />
            )}
            {step.type === 'ai' && (
              <p className="rounded-lg border border-[#6C60FF] p-3 text-sm leading-6 text-slate-300">
                AI would respond here using these instructions and the answers collected above. This test does not call an AI service.
              </p>
            )}
            {step.type !== 'buttons' && (
              <Button className="min-h-11 w-full bg-[#6C60FF] text-white hover:bg-[#5A4FE5]" disabled={!canContinue} onClick={continueStep}>
                Continue<ArrowRight className={ICON} />
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
