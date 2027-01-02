// "Test flow" tab of the Context flow builder: a client-only script simulation (port of the prototype's test
// panel). Same routing as the runtime: an option's route wins over the step's, 'end' finishes, a later step id
// jumps, an unknown or backward one ends. A Visitor question (Chris, 31 Dec 2026) is the one live part: each typed
// question gets a real AI answer from test-chat/reply (nothing saved, no lead, no alert).
import { useRef, useState } from 'react';
import { ArrowRight, Check, ChevronRight, RotateCcw, ShoppingBag, X } from 'lucide-react';
import { Button } from '../../ui/button';
import { Textarea } from '../../ui/textarea';
import {
  answerRoute, CONTACT_TITLE, contactBefore, contactSummary, continueLabelOf, handedToNote, handoffPropertyName, isChoiceType, isLastOnPath,
  QUESTION_CANT_ANSWER, QUESTION_TEST_OFFLINE, QUESTION_TYPE, questionsText, questionTestTranscript, routeTarget, startsFromOf, leadTagNote, sampleProductCard, productChipText,
  type ContextFlow, type FlowTeam, type Route,
} from './flowModel';
import { DarkGhostButton, DarkSelect, DARK_FIELD, ICON } from './builderUi';
import { Input } from '../../ui/input';
import {
  FIELD_VALUE_MAX, FORM_FILE_TYPES, fieldTypeOf, formAnswerText, formFilesAccept, formValueErrors, isFormStep, removeFormFile, type FlowField,
} from './flowFields';
import { widgetsAPI } from '../../../services/widgetsAPI';
import type { Product } from '../preview/previewChat';
import {
  bodyWithoutProducts, endsWithShowMoreQuestion, isShowMoreReply, PRODUCT_CARDS_LABEL, PRODUCT_CARDS_LIMIT, PRODUCT_SHOW_MORE, productCardsMore, productCardsShown,
} from '../preview/frontDeskLook';

// products: an AI answer's product cards (the live widget's, 3 at a time with "Show more", Chris 2 Jan 2027).
type Turn = { from: 'visitor' | 'agent' | 'system'; body: string; products?: Product[] };
// thread: a Visitor question's questions and answers, shown under its prompt; its `answer` is then "{n} questions asked".
interface Exchange { prompt: string; answer: string; note?: string | null; thread?: Turn[]; product?: boolean }

const NOTE = 'text-xs text-slate-300'; // gray 12px, like "Flow started"

/** An answer's product cards from test-chat/reply: those with an http(s) page, at most 9. */
const cardsOf = (raw: unknown): Product[] => (Array.isArray(raw) ? raw : [])
  .filter((p): p is Product => !!p && typeof p.title === 'string' && typeof p.url === 'string' && /^https?:\/\//i.test(p.url))
  .slice(0, PRODUCT_CARDS_LIMIT);

export default function FlowTestPanel({ flow, teams = null, publicId = null }: { flow: ContextFlow; teams?: FlowTeam[] | null; publicId?: string | null }) {
  const [index, setIndex] = useState(0);
  const [history, setHistory] = useState<Exchange[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [typed, setTyped] = useState('');
  const [contactDone, setContactDone] = useState(false);
  const [thread, setThread] = useState<Turn[]>([]);
  const [asking, setAsking] = useState(false);
  const [shown, setShown] = useState<Map<Turn, number>>(new Map()); // "Show more": cards showing, by answer
  const gen = useRef(0); // a reply that arrives after Restart is dropped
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

  const restart = () => { gen.current += 1; setIndex(0); setHistory([]); setPicked([]); setTyped(''); setContactDone(false); setThread([]); setAsking(false); };

  const answer = (text: string, route: Route = step.next) => {
    // A tagged step (2 Jan 2027) says so under its bubble, after any "Handed to …".
    const note = [noteFor(step), leadTagNote(step)].filter(Boolean).join(' · ') || null;
    setHistory((h) => [...h, { prompt: step.prompt, answer: text, note, ...(step.type === 'product' ? { product: true } : {}) }]);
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

  const isQuestion = step?.type === QUESTION_TYPE;
  const asked = thread.filter((t) => t.from === 'visitor').length;
  // A Visitor question (Chris, 31 Dec 2026): each typed question gets a live AI answer from test-chat/reply (the step's
  // instructions, the answers so far), nothing saved; Continue (its own label) moves on.
  const ask = async () => {
    const q = typed.trim();
    if (!q || asking || !step) return;
    // A short "yes" to "Want me to show more?": the next cards, as on the live widget; nothing sent to the AI.
    const last = thread[thread.length - 1];
    if (last?.from === 'agent' && isShowMoreReply(q) && hiddenCards(last) && endsWithShowMoreQuestion(bodyWithoutProducts(last.body, last.products))) {
      showMore(last);
      setTyped('');
      return;
    }
    const next: Turn[] = [...thread, { from: 'visitor', body: q }];
    setThread(next);
    setTyped('');
    if (!publicId) { setThread([...next, { from: 'system', body: QUESTION_TEST_OFFLINE }]); return; }
    setAsking(true);
    const mine = gen.current;
    try {
      const res = await widgetsAPI.testChatReply(publicId, questionTestTranscript(step.prompt, next), {
        // The answers so far, as live: a Visitor question's count and the Contact details row are not answers.
        instructions: step.ai_instructions ?? '', answers: history.filter((h) => !h.thread && h.prompt !== CONTACT_TITLE).map((h) => ({ prompt: h.prompt, answer: h.answer })),
      });
      if (mine !== gen.current) return;
      setThread((cur) => [...cur, res.ok && res.data
        ? (res.data.ai === false ? { from: 'agent' as const, body: QUESTION_CANT_ANSWER } : { from: 'agent' as const, body: res.data.reply, products: cardsOf(res.data.products) })
        : { from: 'system' as const, body: res.error || 'Could not reach the AI. Try again.' }]);
    } catch {
      // A request that threw: a gray line, and Send works again (finally).
      if (mine === gen.current) setThread((cur) => [...cur, { from: 'system' as const, body: 'Could not reach the AI. Try again.' }]);
    } finally {
      if (mine === gen.current) setAsking(false);
    }
  };
  const continueQuestion = () => {
    if (!step) return;
    setHistory((h) => [...h, { prompt: step.prompt, answer: questionsText(asked), thread }]);
    setIndex(routeTarget(flow.steps, index, step.next) ?? flow.steps.length);
    setThread([]);
    setTyped('');
  };
  const cardsShown = (t: Turn) => productCardsShown((t.products ?? []).length, shown.get(t));
  const hiddenCards = (t: Turn) => cardsShown(t) < productCardsShown((t.products ?? []).length, PRODUCT_CARDS_LIMIT);
  const showMore = (t: Turn) => setShown((m) => new Map(m).set(t, productCardsMore((t.products ?? []).length, m.get(t))));
  const turnRow = (t: Turn, i: number) => (t.from === 'visitor'
    ? <p key={i} data-question-turn className="ml-8 whitespace-pre-wrap break-words rounded-xl rounded-tr-sm border border-[#6C60FF]/40 bg-[#6C60FF]/20 p-3 text-sm leading-6 text-white">{t.body}</p>
    : t.from === 'agent'
      ? (
        <div key={i} data-question-turn className="space-y-2">
          {/* The text without the pages its cards carry (the live widget's bodyWithoutProducts). */}
          <p className="whitespace-pre-wrap break-words rounded-xl rounded-tl-sm bg-[#2A2A35] p-3 text-sm leading-6 text-white">{bodyWithoutProducts(t.body, t.products)}</p>
          {(t.products ?? []).length > 0 && (
            <div data-test-cards className="space-y-2">
              <p className={`${NOTE} font-semibold uppercase tracking-wider`}>{PRODUCT_CARDS_LABEL}</p>
              {(t.products ?? []).slice(0, cardsShown(t)).map((p, j) => (
                <a key={`${p.url}-${j}`} href={p.url} target="_blank" rel="noopener noreferrer"
                  className="flex min-h-11 items-center gap-3 rounded-lg border border-[#3C3C48] p-3 text-sm text-white hover:border-[#6C60FF]">
                  <span className="min-w-0 flex-1 break-words">{p.title}</span>
                  {p.price && <span className="shrink-0 font-semibold">{p.price}</span>}
                </a>
              ))}
              {hiddenCards(t) && (
                <button type="button" className="min-h-9 px-0.5 text-sm font-semibold text-[#A59DFF] hover:underline" onClick={() => showMore(t)}>{PRODUCT_SHOW_MORE}</button>
              )}
            </div>
          )}
        </div>
      )
      : <p key={i} data-question-turn className={NOTE}>{t.body}</p>);

  const choice = step ? isChoiceType(step.type) : false;
  const canContinue = !step ? false : choice ? picked.length > 0 : step.type === 'text' ? typed.trim().length > 0 : true;

  return (
    <div className="flex h-full min-h-[400px] flex-col">
      <div className="flex items-center justify-between border-b border-[#303039] p-5">
        <div>
          <h3 className="text-sm font-semibold text-white">Test conversation</h3>
          <p className="mt-1 text-xs text-slate-300">{flow.steps.some((s) => s.type === QUESTION_TYPE) ? 'Script simulation' : 'Script simulation · no live AI'}</p>
        </div>
        <DarkGhostButton aria-label="Restart test" onClick={restart}><RotateCcw className={ICON} /></DarkGhostButton>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto p-5" aria-live="polite">
        <div data-flow-started className="flex items-center gap-2 text-xs text-slate-300">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />{startsFromOf(flow) === 'ask' ? 'Flow started · Ask us button' : startsFromOf(flow) === 'link' ? 'Flow started · Website button or link' : 'Flow started'}
        </div>
        {history.map((h, i) => (
          <div key={i} className="space-y-3">
            {h.prompt.trim() && <p className="whitespace-pre-wrap break-words rounded-xl rounded-tl-sm bg-[#2A2A35] p-3 text-sm leading-6 text-white">{productChipText(h.prompt)}</p>}
            {h.product && <TestProductCard />}
            {h.note && <p data-handed-to className={NOTE}>{h.note}</p>}
            {/* A Visitor question: its questions and answers, then "{n} questions asked" as a gray line (not something said). */}
            {h.thread ? (
              <>
                {h.thread.map(turnRow)}
                <p data-flow-answer className={NOTE}>{h.answer}</p>
              </>
            ) : (
              /* The visitor's answer: a purple tint, not solid purple, so it doesn't read as a button (Chris 9 Dec 2026). */
              <p data-flow-answer className="ml-8 whitespace-pre-wrap break-words rounded-xl rounded-tr-sm border border-[#6C60FF]/40 bg-[#6C60FF]/20 p-3 text-sm leading-6 text-white">{h.answer}</p>
            )}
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
            {(step.type !== 'product' || step.prompt.trim()) && <p className="whitespace-pre-wrap break-words rounded-xl rounded-tl-sm bg-[#2A2A35] p-4 text-sm leading-6 text-white">{productChipText(step.prompt)}</p>}
            {step.type === 'product' && <TestProductCard />}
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
            {/* A quote form (2 Jan 2027): its fields and Send, checked as live; files by name only (nothing uploaded). */}
            {isFormStep(step) && (
              <TestForm key={`${index}-${step.id}`} fields={step.fields ?? []} onSend={(text) => answer(text)} />
            )}
            {step.type === 'text' && !isFormStep(step) && (
              <Textarea aria-label="Test response" className={`${DARK_FIELD} min-h-24`} placeholder="Type your response…" value={typed} onChange={(e) => setTyped(e.target.value)} />
            )}
            {step.type === 'ai' && (
              <p className="rounded-lg border border-[#6C60FF] p-3 text-sm leading-6 text-slate-300">
                AI would respond here using these instructions and the answers collected above. This test does not call an AI service.
              </p>
            )}
            {isQuestion && (
              <div className="space-y-3">
                {thread.map(turnRow)}
                {asking && <p className={NOTE}>Typing…</p>}
                <Textarea aria-label="Test question" className={`${DARK_FIELD} min-h-24`} placeholder="Type a question…" value={typed} onChange={(e) => setTyped(e.target.value)} />
                <Button className="min-h-11 w-full bg-[#6C60FF] text-white hover:bg-[#5A4FE5]" disabled={!typed.trim() || asking} onClick={() => { void ask(); }}>
                  Send<ArrowRight className={ICON} />
                </Button>
                {!isLastOnPath(flow, step.id) && (
                  <Button className="min-h-11 w-full border border-[#6C60FF] bg-transparent text-white hover:bg-[#30303A]" disabled={asking} onClick={continueQuestion}>
                    {continueLabelOf(step)}<ArrowRight className={ICON} />
                  </Button>
                )}
              </div>
            )}
            {step.type !== 'buttons' && !isQuestion && !isFormStep(step) && (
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

// The Test tab's quote form: each field in the dark-panel style, its error under it, Send in place of Continue.
// A Product card step's stand-in (2 Jan 2027): the live widget shows the product the visitor tapped and its variants.
function TestProductCard() {
  const card = sampleProductCard();
  return (
    <div data-test-product className="flex min-h-11 items-center gap-3 rounded-lg border border-[#3C3C48] p-3 text-sm text-white">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#2D2B40] text-[#B9B2FF]"><ShoppingBag className={ICON} /></span>
      <span className="min-w-0 flex-1">
        <span className="block break-words">{card.title}</span>
        <span className="block text-xs text-slate-300">{card.spec}</span>
      </span>
      <span className="shrink-0 font-semibold">{card.price}</span>
    </div>
  );
}

function TestForm({ fields, onSend }: { fields: FlowField[]; onSend(text: string): void }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [fileNames, setFileNames] = useState<Record<string, string[]>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const idOf = (f: FlowField) => `cfb-test-field-${f.id}`;
  const send = () => {
    const found = formValueErrors(fields, values, fileNames);
    setErrors(found);
    const bad = fields.find((f) => found[f.id]) ?? (found[''] ? fields[0] : undefined);
    if (bad) { document.getElementById(idOf(bad))?.focus(); return; }
    onSend(formAnswerText(fields, values, fileNames));
  };
  return (
    <div data-test-form className="space-y-3">
      {fields.map((f) => {
        const type = fieldTypeOf(f.type); // an early email / phone field: short text
        const id = idOf(f);
        const error = errors[f.id];
        const common = {
          id, 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? `${id}-err` : undefined,
          className: `${DARK_FIELD} ${error ? 'border-rose-400 focus-visible:ring-rose-400' : ''}`,
        };
        const set = (v: string) => setValues((x) => ({ ...x, [f.id]: v }));
        return (
          <div key={f.id} className="space-y-1.5">
            <label htmlFor={id} className="block text-sm font-medium text-white">{f.label}{f.required && <span className="text-rose-300" aria-hidden="true"> *</span>}</label>
            {type === 'long_text' ? (
              <Textarea {...common} className={`${common.className} min-h-20`} maxLength={FIELD_VALUE_MAX.long_text} value={values[f.id] ?? ''} onChange={(e) => set(e.target.value)} />
            ) : type === 'dropdown' ? (
              <DarkSelect {...common} className={error ? 'border-rose-400' : ''} value={values[f.id] ?? ''} onChange={(e) => set(e.target.value)}>
                <option value="">Choose…</option>
                {(f.options ?? []).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </DarkSelect>
            ) : type === 'upload' ? (
              <>
                <input
                  {...common} type="file" multiple accept={FORM_FILE_TYPES.join(',')}
                  className="block w-full min-w-0 text-sm text-slate-300 file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-[#30303A] file:px-3 file:text-white"
                  onChange={(e) => {
                    const r = formFilesAccept(fileNames, f.id, Array.from(e.target.files ?? []).map((x) => ({ name: x.name, type: x.type, size: x.size })));
                    setFileNames(r.fileNames);
                    setErrors((x) => ({ ...x, [f.id]: r.error ?? '' }));
                    e.target.value = '';
                  }}
                />
                {(fileNames[f.id] ?? []).map((n, i) => (
                  <div key={`${n}-${i}`} data-test-file className="flex min-w-0 items-center gap-1">
                    <p className={`${NOTE} min-w-0 flex-1 break-words`}>{n}</p>
                    <DarkGhostButton aria-label={`Remove ${n}`} className="w-11 shrink-0 p-0" onClick={() => setFileNames((x) => removeFormFile(x, f.id, i))}>
                      <X className={ICON} />
                    </DarkGhostButton>
                  </div>
                ))}
              </>
            ) : (
              <Input
                {...common}
                className={`${common.className} ${type === 'date' ? '[color-scheme:dark]' : ''}`}
                type={type === 'date' ? 'date' : 'text'}
                inputMode={type === 'number' ? 'decimal' : undefined}
                maxLength={type === 'date' ? undefined : FIELD_VALUE_MAX[type as keyof typeof FIELD_VALUE_MAX]}
                value={values[f.id] ?? ''}
                onChange={(e) => set(e.target.value)}
              />
            )}
            {error && <p id={`${id}-err`} className="text-xs leading-5 text-rose-300">{error}</p>}
          </div>
        );
      })}
      {errors[''] && <p role="alert" className="text-xs leading-5 text-rose-300">{errors['']}</p>}
      <Button className="min-h-11 w-full bg-[#6C60FF] text-white hover:bg-[#5A4FE5]" onClick={send}>
        Send<ArrowRight className={ICON} />
      </Button>
    </div>
  );
}
