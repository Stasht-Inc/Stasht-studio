import { Fragment, useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { widgetsAPI } from '../../../services/widgetsAPI';
import type { FormFieldKey } from '../../../services/widgetsAPI';
import { askDetailsOf, type ContextFlow, type FlowTeam } from '../flows/flowModel';
import {
  consentLine, contactMethodLabel, DEFAULT_CALLOUT, DEFAULT_FORM_FIELD_SETTINGS, DEFAULT_WELCOME, FORM_FIELD_KEYS, fieldPlaceholder,
  isContactChoice, resolveFormFields,
} from '../widgetHelpers';
import type { HomepageChatSlot } from './FrontDeskHomepagePreview';
import {
  answer, askChatItems, askFirstChoices, canSendForm, canSendPageForm, formMessage, needsAi, needsFlowReply, openAskAfter, openNoContact, openPricing, PAGE_FLOW_DETAILS_PROMPT,
  PAGE_FLOW_POPUP_DELAY_MS, pageFlowFields, pageFlowPopup, pageFlowTitle, start, startFromAsk, startPageFlow, withAiError, withAiReply, withDetails,
  withFlowReply, withPricingForm, type AskStart, type ChatState,
} from './previewChat';
import {
  ASK_OPEN_DELAY_MS, ASK_STEP_DELAY_MS, askBranch, askCardsFrom, askChooseCard, askChooseIntent, askChosenReply, askConfirmationText,
  askFormFields, askIntentQuestion, askReplyOutcome, askReplyTurns, askStart, askVisitorSend, askWithOutcome, flowConfirmationText, flowReplyOutcome,
  type AskCard, type AskConvo, type AskIntentId,
} from './askConversation';
import PreviewChatThread, { ThreadRows } from './PreviewChatThread';
import {
  CalloutCard, CalloutText, ClipIcon, EdgeLauncher, Launcher, MailIcon, PanelHead, PhoneIcon, PoweredBy, PromptRow, WidgetRoot,
} from './FrontDeskParts';
import {
  CONTACT_CHOICE_LEGEND, DEFAULT_DIAL_CODE, END_CHAT_DETAIL, END_CHAT_QUESTION, MESSAGE_PLACEHOLDER, PHONE_COUNTRIES, TAB_INSET,
  launcherStyleFrom,
} from './frontDeskLook';
import { stackLookOf } from '../WidgetPreview';
import { greetingShownOn } from './frontDeskLook';
import { askOpenerText } from '../askUs';

// The chat bubble + panel over the homepage preview, drawn exactly as the live widget (Chris's Front Desk design,
// 9 Dec 2026: the square launcher, the callout card, the header, the intake form, the thread). For a saved widget
// "Send message" becomes a live test chat (D12): pick-flow, the flow's steps, real AI replies from test-chat/reply.
// Nothing is sent to /submit and nothing persists: ending the chat (or leaving the preview, which unmounts this)
// throws the conversation away.

const FAILED = 'Something went wrong. Please try again.';
type Method = 'mobile' | 'email';
interface Field { key: FormFieldKey; label: string; required: boolean }

export default function FrontDeskPreviewChat({ look, publicId, path, pageFlow = null, askFlow = null, ask = null, linkFlow = null, link = null, edgeLayer = null }: HomepageChatSlot & {
  // This page's context flow (Chris, 9 Dec 2026): it pops up 5 s after the page opens, and runs as on the live widget.
  pageFlow?: ContextFlow | null;
  // This page's Ask us flow (Chris, 29 Dec 2026): an Ask us… tap runs it instead of Ask us…'s own conversation.
  askFlow?: ContextFlow | null;
  // Ask us… tapped on a product (Studio's Products page; surface 'preview'): opens as the live widget does (plan
  // decision 7). A new `nonce` is a new tap. Nothing is sent or saved, as for the rest of the preview.
  ask?: { name: string; nonce: number; productId?: number } | null;
  // A website button flow (Chris, 31 Dec 2026): the builder's Preview opens it as if its button was clicked on the site.
  // A new `nonce` is a new click.
  linkFlow?: ContextFlow | null;
  link?: { nonce: number } | null;
}) {
  const [open, setOpen] = useState(false);
  const [popped, setPopped] = useState(false); // the page flow's pop-up is showing (after its delay)
  const [dismissed, setDismissed] = useState(false); // × on the pop-up (or the greeting): neither for this visit
  // The flow the panel was opened for (the page flow, or an Ask us flow with its tap), with the pop-up chip tapped (if
  // any). null = the ordinary chat.
  const [active, setActive] = useState<{ chipIds: string[]; flow?: ContextFlow; ask?: AskStart } | null>(null);
  const [teams, setTeams] = useState<FlowTeam[] | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [method, setMethod] = useState<Method>('mobile'); // Phone / Email when the form shows both
  const [dial, setDial] = useState(DEFAULT_DIAL_CODE);
  const [phase, setPhase] = useState<'form' | 'ended' | 'chat'>('form');
  const [chat, setChat] = useState<ChatState | null>(null);
  const [picking, setPicking] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false); // × with a conversation: "Would you like to end this chat?"
  // Cards whose entrance has played: like the live widget, a card pops in once, not again after the panel closes.
  const [shownCards, setShownCards] = useState<Record<string, boolean>>({});
  const session = useRef(0); // bumped when the conversation is thrown away: late answers are ignored
  const replying = useRef(false);
  const focusContact = useRef(false); // a Phone / Email switch moves the focus into the new box (live contactChoice)
  // Ask us… as a conversation (Chris, 12 Dec 2026): the anonymous exchange after a tap with no test chat running, as on
  // the live widget (askConversation.ts). `askGen` bumps on a new tap or a discard: pending steps stand down.
  const [askConvo, setAskConvo] = useState<AskConvo | null>(null);
  const askGen = useRef(0);
  const askCards = useRef<Promise<AskCard[]>>(Promise.resolve([]));
  const focusName = useRef(false);
  const [composerFocus, setComposerFocus] = useState(0);
  const detailsRef = useRef<HTMLDivElement>(null);
  const uid = useId();

  const left = look.position === 'bottom-left';
  // "Front-end launcher" (Chris, 11 Dec 2026): the circle keeps the greeting card; the Tab sits on the page's bottom edge
  // TAB_INSET px in, the Side bookmark on its side edge halfway down. Every style opens the same panel.
  const launcherStyle = launcherStyleFrom(look.launcherStyle);
  const edgeAt: CSSProperties = launcherStyle === 'tab'
    ? { position: 'absolute', bottom: 0, [left ? 'left' : 'right']: TAB_INSET }
    : { position: 'absolute', top: '50%', transform: 'translateY(-50%)', [left ? 'left' : 'right']: 0 };
  const stack = stackLookOf(look);
  const settings = resolveFormFields(look.formFields);
  const choice = isContactChoice(settings); // visitors fill one of the two; neither is required on its own
  const fields: Field[] = FORM_FIELD_KEYS.filter((k) => settings[k].show).map((key) => ({
    key,
    label: settings[key].label.trim() || DEFAULT_FORM_FIELD_SETTINGS[key].label,
    required: settings[key].required && !(choice && (key === 'mobile' || key === 'email')),
  }));
  const flow = active ? (active.flow ?? pageFlow) : null;
  // Ask us…'s form inside the thread, or an "Only for pricing" flow's (its chat's pricing / hand-over form).
  const pricingForm = phase === 'chat' ? chat?.pricingChat?.form ?? null : null;
  const askForm = askConvo?.form ?? pricingForm;
  const formFields = askForm ? askFormFields(fields) as Field[] : flow ? pageFlowFields(fields, flow) : fields;
  const canSend = flow && !askForm ? canSendPageForm(formFields, values, choice) : canSendForm(formFields, values, choice);
  const title = look.calloutText.trim() || DEFAULT_CALLOUT;

  // The page flow pops up PAGE_FLOW_POPUP_DELAY_MS after the page opens, like the live widget.
  useEffect(() => {
    if (!pageFlow) return undefined;
    const t = window.setTimeout(() => setPopped(true), PAGE_FLOW_POPUP_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [pageFlow]);

  // flow-targets names a Team handoff's property in its note; if it fails the plain note shows.
  useEffect(() => {
    if ((!pageFlow && !askFlow && !linkFlow) || !publicId) return;
    let live = true;
    widgetsAPI.flowTargets(publicId).then((res) => {
      if (live && res.ok && Array.isArray(res.data?.teams)) setTeams(res.data.teams);
    });
    return () => { live = false; };
  }, [pageFlow, askFlow, linkFlow, publicId]);

  // Whenever the conversation waits for the AI, ask test-chat/reply (one request at a time).
  useEffect(() => {
    const need = chat && publicId ? needsAi(chat) : null;
    if (!need || replying.current || !publicId) return;
    replying.current = true;
    const mine = session.current;
    widgetsAPI.testChatReply(publicId, need.transcript, need.flow, need.productId).then((res) => {
      if (mine !== session.current) return;
      replying.current = false;
      setChat((c) => (c ? (res.ok && res.data ? withAiReply(c, res.data) : withAiError(c, res.error || FAILED)) : c));
    });
  }, [chat, publicId]);

  // Only for pricing (Chris, 28 Dec 2026): a message typed in the chat at the flow's AI step goes to test-chat/flow-reply
  // (one at a time); with no saved widget there is nothing to ask, so a person is offered, as the live default.
  useEffect(() => {
    const need = chat ? needsFlowReply(chat, path) : null;
    if (!need || replying.current) return;
    if (!publicId) { setChat((c) => (c ? withFlowReply(c, { kind: 'handover', teamClosed: false }) : c)); return; }
    replying.current = true;
    const mine = session.current;
    widgetsAPI.testChatFlowReply(publicId, need).then((res) => {
      if (mine !== session.current) return;
      replying.current = false;
      setChat((c) => (c ? withFlowReply(c, flowReplyOutcome(res.status, res.body), res.error) : c));
    });
  }, [chat, publicId, path]);

  useEffect(() => {
    if (!focusContact.current) return;
    focusContact.current = false;
    document.getElementById(`${uid}-${method}`)?.focus();
  }, [method, uid]);

  // Ask after answers: once the flow needs the details, the form's end is brought into view (live scrollPanelToEnd).
  const needDetails = phase === 'chat' && !!chat?.details;
  useEffect(() => {
    const el = detailsRef.current;
    if (needDetails && el) el.scrollTop = el.scrollHeight;
  }, [needDetails]);

  // Ask us…: the form with the opener in its message box (a form without one sends it as the first message), focus on
  // the first field; a running test chat gets it as the visitor's message and the AI answers. The page flow's pop-up
  // gives way.
  const focusFirst = useRef(false);
  const askProduct = useRef<number | null>(null);
  const queuedAsks = useRef<{ text: string; productId?: number }[]>([]);
  // A queued tap goes in as soon as the reply it waited for has arrived.
  useEffect(() => {
    if (!chat || chat.pending || chat.details || !queuedAsks.current.length) return;
    const next = queuedAsks.current.shift()!;
    setChat((c) => (c ? answer(c, next) : c));
  }, [chat]);
  useEffect(() => {
    const opener = ask ? askOpenerText(ask.name) : '';
    if (!ask) return;
    setDismissed(true);
    setOpen(true);
    // An Ask us flow on this page, with no test chat running: it runs, with the product (29 Dec 2026).
    if (askFlow && phase !== 'chat') {
      openForFlow(askFlow, [], { productId: ask.productId, opener, name: ask.name });
      return;
    }
    if (!opener) return;
    if (phase === 'chat' && chat && !chat.details) {
      // While the AI is still replying, the tap waits its turn (answer() ignores input then).
      if (chat.pending) queuedAsks.current.push({ text: opener, productId: ask.productId });
      else setChat((c) => (c ? answer(c, { text: opener, productId: ask.productId }) : c));
      return;
    }
    if (phase === 'chat') return; // a reply is still being picked: leave it
    setActive(null);
    setPhase('form');
    // No test chat running and a known product (Chris, 12 Dec 2026): the conversation opens, not the form.
    if (ask.productId) {
      startAsk(ask.productId, ask.name);
      return;
    }
    setValues((v) => ({ ...v, message: opener }));
    askProduct.current = ask.productId ?? null; // goes with the form's first reply only
    focusFirst.current = true;
    // Runs per tap only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask?.nonce]);

  // A website button click (widget-embed.js performLinkFlow): its flow opens at once, the page's pop-up gives way; a test
  // chat already running is just shown.
  useEffect(() => {
    if (!link || !linkFlow) return;
    setDismissed(true);
    setOpen(true);
    if (phase !== 'chat') openForFlow(linkFlow);
    // Runs per click only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link?.nonce]);

  // A tap: the visitor's opener now, "What are you inquiring about?" with the pills ASK_OPEN_DELAY_MS later; the product's
  // card and its variants are fetched meanwhile (the widget's public lookup), for General question.
  const startAsk = (productId: number, name: string) => {
    askGen.current += 1;
    const gen = askGen.current;
    askCards.current = publicId ? widgetsAPI.askProductBody(publicId, productId).then(askCardsFrom).catch(() => []) : Promise.resolve([]);
    setAskConvo((prev) => askStart(prev, { id: productId, name }, prev?.cards ?? []));
    window.setTimeout(() => {
      if (askGen.current === gen) setAskConvo((c) => (c ? askIntentQuestion(c) : c));
    }, ASK_OPEN_DELAY_MS);
  };

  // A pill chosen: locked and echoed now; General question (the cards, the composer focused) or Quotation (the form)
  // ASK_STEP_DELAY_MS later.
  const askChoose = (itemId: number, intent: AskIntentId) => {
    const turn = askConvo?.turns.find((t) => t.id === itemId);
    if (!turn?.choice || turn.choice.chosen || turn.choice.locked) return;
    setAskConvo((c) => (c ? askChooseIntent(c, itemId, intent) : c));
    const gen = askGen.current;
    window.setTimeout(async () => {
      const cards = intent === 'general' ? await askCards.current : null;
      if (askGen.current !== gen) return;
      setAskConvo((c) => (c ? askBranch(cards ? { ...c, cards } : c, intent) : c));
      if (intent === 'general') setComposerFocus((n) => n + 1);
    }, ASK_STEP_DELAY_MS);
  };

  // A card tapped: that product from now on. In the test chat it became: its opener goes in with that product.
  const askPickCard = (card: AskCard) => {
    if (card.id <= 0) return; // a flow's Product card stand-in (the sample product): nothing to choose
    if (phase === 'chat') {
      const opener = askOpenerText(card.title);
      if (opener && chat && !chat.details) setChat((c) => (c ? answer(c, { text: opener, productId: card.id }) : c));
      return;
    }
    if (!askConvo) return;
    setAskConvo((c) => (c ? askChooseCard(c, card) : c));
    const gen = askGen.current;
    window.setTimeout(() => {
      if (askGen.current !== gen) return;
      setAskConvo((c) => (c ? askChosenReply(c, card.title) : c));
      setComposerFocus((n) => n + 1);
    }, ASK_STEP_DELAY_MS);
  };

  // A typed question: test-chat/reply's ask mode answers about the chosen product, or hands over (the rep form).
  const askSend = async (text: string) => {
    const next = askConvo && publicId ? askVisitorSend(askConvo, text) : null;
    if (!next || !publicId) return;
    setAskConvo(next);
    const gen = askGen.current;
    const mine = session.current;
    const res = await widgetsAPI.testChatAskReply(publicId, next.product.id, askReplyTurns(next));
    if (mine !== session.current) return;
    const outcome = askReplyOutcome(res.status, res.body);
    setAskConvo((c) => {
      if (!c) return c;
      // A newer tap's question is up now: no form for this one (as live).
      if (outcome.kind === 'handover' && askGen.current !== gen) return { ...c, replying: false };
      return askWithOutcome(c, outcome, res.error);
    });
  };

  // The form opens inside the thread: its message pre-filled, the focus on Name.
  useEffect(() => {
    if (!askForm) return;
    setValues((v) => ({ ...v, message: askForm.prefill }));
    focusName.current = true;
  }, [askForm]);
  useEffect(() => {
    if (!focusName.current || !askForm || !open) return;
    focusName.current = false;
    document.getElementById(`${uid}-${formFields.some((f) => f.key === 'name') ? 'name' : formFields[0]?.key}`)?.focus();
  });

  const discard = () => {
    session.current += 1;
    askGen.current += 1;
    setAskConvo(null);
    askProduct.current = null;
    queuedAsks.current = [];
    replying.current = false;
    setChat(null);
    setPicking(false);
    setPhase('form');
    setValues({});
    setActive(null);
    setConfirmEnd(false);
  };

  const close = () => { discard(); setOpen(false); };

  // The header's ×: with a conversation, ask first (live askToClose); otherwise close.
  const askToClose = () => {
    if (phase === 'chat') setConfirmEnd(true);
    else if (askConvo) setOpen(false); // as live: the Ask us… conversation stays for this visit; the launcher reopens it
    else close();
  };

  // Opens the panel for a flow (widget-embed.js openForPageFlow / startAskSession): Ask after answers starts on its
  // questions, Ask first on the form with the flow's opening line (an Ask us flow: the opener in the message box).
  const openForFlow = (target: ContextFlow | null, chipIds: string[] = [], ask?: AskStart) => {
    if (!target) return;
    discard();
    setActive({ chipIds, flow: target, ...(ask ? { ask } : {}) });
    const mode = askDetailsOf(target);
    if (mode === 'after') {
      setChat(openAskAfter(target, teams, chipIds, ask));
      setPhase('chat');
    } else if (mode === 'pricing') {
      // Only for pricing: its questions as Ask after answers, then the chat at its AI step (no form).
      setChat(openPricing(target, teams, chipIds, ask));
      setPhase('chat');
    } else if (mode === 'never') {
      // No contact form (Chris, 29 Dec 2026): as Only for pricing, the form only at a handoff or when the AI hands over.
      setChat(openNoContact(target, teams, chipIds, ask));
      setPhase('chat');
    } else if (ask?.opener) {
      setValues((v) => ({ ...v, message: ask.opener }));
    }
    setOpen(true);
  };
  const openForPageFlow = (chipIds: string[] = []) => openForFlow(pageFlow, chipIds);

  // The launcher: with this page's flow still offered (not dismissed, no conversation yet) it opens that flow.
  const toggle = () => {
    if (open) setOpen(false);
    else if (pageFlow && !dismissed && !active && phase === 'form') openForPageFlow();
    else setOpen(true);
  };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    if (askConvo?.form) {
      // The Ask us… form: as everywhere in the preview nothing is sent (live: /submit with ask_intent + ask_turns). The
      // form folds away and this becomes the test chat: the conversation so far, the form's message and the
      // confirmation the live server writes.
      const kind = askConvo.form.kind;
      setChat(startFromAsk(askConvo.turns, formMessage({ message: values.message ?? '' }), askConfirmationText(kind, {
        name: values.name, product: askConvo.product.name, business: look.businessName, teamClosed: askConvo.teamClosed,
      })));
      askGen.current += 1;
      setAskConvo(null);
      setPhase('chat');
      setComposerFocus((n) => n + 1);
      return;
    }
    if (pricingForm && chat?.pricingChat) {
      // Only for pricing's form: as for Ask us…, nothing is sent (live: /submit with the answers, ask_intent and
      // ask_turns). The chat so far, the form's message and the confirmation the live server writes; then the test chat.
      const confirmation = flowConfirmationText(pricingForm.kind, { name: values.name, business: look.businessName, teamClosed: chat.pricingChat.teamClosed });
      setChat((c) => (c ? withPricingForm(c, formMessage({ message: values.message ?? '' }), confirmation) : c));
      setComposerFocus((n) => n + 1);
      return;
    }
    if (!publicId) { setPhase('ended'); return; } // not saved yet: the prototype's end screen
    const form = { ...values };
    if (flow) {
      // Ask after answers: the details were the last thing the flow needed. Ask first: the flow starts now.
      setChat((c) => (c?.details ? withDetails(c, path) : startPageFlow(form, flow, path, teams, active?.chipIds, active?.ask)));
      setPhase('chat');
      return;
    }
    const mine = session.current;
    setPhase('chat');
    setPicking(true);
    // flow-targets names a Team handoff's property in its note; if it fails the plain note shows.
    const [res, targets] = await Promise.all([
      widgetsAPI.testChatPickFlow(publicId, formMessage(form)),
      widgetsAPI.flowTargets(publicId),
    ]);
    if (mine !== session.current) return;
    setPicking(false);
    const productId = askProduct.current ?? undefined;
    askProduct.current = null;
    setChat(start(form, res.ok ? res.data?.flow ?? null : null, targets.ok && Array.isArray(targets.data?.teams) ? targets.data.teams : null, productId));
  };

  // Phone / Email: switching clears what was typed (a half-typed number never ends up in the email box), as live.
  const pickMethod = (next: Method) => {
    if (next === method) return;
    focusContact.current = true;
    setMethod(next);
    setValues((v) => ({ ...v, mobile: '', email: '' }));
  };

  const waiting = chat && chat.stepIndex !== null ? chat.flow?.steps[chat.stepIndex] : undefined;
  // Ask after answers: no message box while its questions run (a text question and a Visitor question have it: the
  // visitor types there), none with the form (nor with an Only for pricing chat's form inside the thread).
  const composer = !chat?.details && !(chat?.askAfter && waiting?.type !== 'text' && waiting?.type !== 'visitor_question') && !pricingForm;
  const firstChoices = askFirstChoices(flow, active?.chipIds ?? []);
  const chipLabels = flow && active?.chipIds.length
    ? (flow.steps[0]?.options ?? []).filter((o) => active.chipIds.includes(o.id)).map((o) => o.label).join(', ') : '';
  // Genie (Chris, 12 Dec 2026): no pop-ups of any kind; the chat opens from Ask us… only.
  const pop = pageFlow && !dismissed && popped && !open && launcherStyle !== 'genie' ? pageFlowPopup(pageFlow, title) : null;

  // The intake form's controls (live form()): builder order, the chosen contact field only when both are shown.
  const shown = formFields.filter((f) => !(choice && (f.key === 'mobile' || f.key === 'email') && f.key !== method));
  const control = (f: Field) => {
    const id = `${uid}-${f.key}`;
    const required = f.required || (choice && f.key === method);
    const labelText = required ? f.label : `${f.label} (optional)`;
    const optionalMessage = f.key === 'message' && !required && f.label === DEFAULT_FORM_FIELD_SETTINGS.message.label;
    const placeholder = f.key === 'message' && askForm ? askForm.placeholder
      : optionalMessage ? `${MESSAGE_PLACEHOLDER} (optional)` : fieldPlaceholder(f.key, { show: true, required, label: f.label });
    const common = {
      id, name: f.key, placeholder, required,
      value: values[f.key] || '',
      maxLength: f.key === 'message' ? 2000 : 200,
      onChange: (ev: { target: { value: string } }) => setValues((v) => ({ ...v, [f.key]: ev.target.value })),
    };
    const label = <label className="sr" htmlFor={id}>{labelText}</label>;
    if (f.key === 'mobile') {
      return (
        <div className="phonebox">
          <label className="sr" htmlFor={`${uid}-cc`}>Country code</label>
          <select id={`${uid}-cc`} className="cc" value={dial} onChange={(e) => setDial(e.target.value)}>
            {PHONE_COUNTRIES.map((c) => <option key={c.code} value={c.dialCode}>{`${c.code} ${c.dialCode}`}</option>)}
          </select>
          {label}
          <input {...common} className="num" type="tel" inputMode="tel" autoComplete="tel-national" />
        </div>
      );
    }
    if (f.key === 'message') return <>{label}<textarea {...common} className="field" rows={4} /></>;
    return <>{label}<input {...common} className={f.key === 'name' ? 'field cue' : 'field'} type={inputType(f.key)} /></>;
  };
  const controls = shown.map((f) => (choice && f.key === method ? (
    <fieldset key={f.key} className="contact">
      <legend className="sr">{CONTACT_CHOICE_LEGEND}</legend>
      <div className="seg">
        {(['mobile', 'email'] as const).map((m) => (
          <label key={m}>
            <input type="radio" name={`${uid}-via`} value={m} checked={method === m} onChange={() => pickMethod(m)} />
            <span>{m === 'mobile' ? <PhoneIcon /> : <MailIcon />}{contactMethodLabel(m, settings[m])}</span>
          </label>
        ))}
      </div>
      {control(f)}
    </fieldset>
  ) : <Fragment key={f.key}>{control(f)}</Fragment>));
  const actions = (
    <>
      <p className="legal">{consentLine(look.businessName, shown.some((f) => f.key === 'mobile') ? 'sms' : 'email')}</p>
      <div className="actions">
        {/* Files never leave the preview: the paperclip is drawn as on the live widget, and does nothing. */}
        <button className="attach" type="button" aria-label="Attach a photo or PDF (not in the preview)" aria-disabled="true"><ClipIcon /></button>
        <button className="send" type="submit" disabled={!canSend}>{askForm?.button || 'Send message'}</button>
      </div>
    </>
  );

  const firstKey = shown[0]?.key;
  useEffect(() => {
    if (!focusFirst.current || !open || phase !== 'form' || !firstKey) return;
    focusFirst.current = false;
    document.getElementById(`${uid}-${firstKey}`)?.focus();
  });

  let body;
  if (phase === 'chat' && chat?.details) {
    // Ask after answers, details needed (live formIntro()): the conversation so far, "Almost done. How can we reach
    // you?" (or "How can we reach you?" with nothing answered yet), then the form.
    const rows = chat.items.filter((it, i) => !(i === chat.items.length - 1 && it.kind === 'agent' && it.body === PAGE_FLOW_DETAILS_PROMPT));
    body = (
      <div className="scroll" ref={detailsRef}>
        <form className="intake" noValidate aria-label="Your details" onSubmit={send}>
          <div className="intro">
            {rows.length > 0 && <div className="thread-rows"><ThreadRows items={rows} assistantSpeaks={false} locked timeOf={() => ''} /></div>}
            <PromptRow text={rows.length > 0 ? PAGE_FLOW_DETAILS_PROMPT : 'How can we reach you?'} avatarUrl={stack.logoUrl} />
          </div>
          {controls}
          {actions}
        </form>
      </div>
    );
  } else if (phase === 'chat' && pricingForm) {
    // Only for pricing, the visitor asked for pricing or the AI handed over (live flowChatBody()): the chat, then Ask us…'s
    // form inside the thread (no welcome bubble: the lead-in says it).
    body = (
      <>
        <PreviewChatThread pendingMessage={null} chat={chat} typing={false} composer={false} clip={false} withForm
          agentName={look.agentName} avatarUrl={stack.logoUrl} onAnswer={() => {}} />
        <div className="scroll askform">
          <form className="intake" noValidate aria-label="Your details" onSubmit={send}>
            {controls}
            {actions}
          </form>
        </div>
      </>
    );
  } else if (phase === 'chat') {
    body = (
      <PreviewChatThread
        pendingMessage={chat ? null : formMessage(values)}
        chat={chat}
        typing={picking || !!chat?.pending || !!chat?.pricingChat?.waiting}
        composer={composer}
        agentName={look.agentName}
        avatarUrl={stack.logoUrl}
        onAnswer={(input) => setChat((c) => (c ? answer(c, input) : c))}
        onPickCard={askPickCard}
        focusComposer={composerFocus}
      />
    );
  } else if (phase === 'ended') {
    body = (
      <div className="scroll">
        <div className="intake done-state" role="status">
          <span className="done-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
          </span>
          <h3>That's how it works!</h3>
          <p>Your test message was not sent. This is a preview of the visitor experience.</p>
          <button className="keep" type="button" onClick={() => { setPhase('form'); setValues({}); }}>Try again</button>
        </div>
      </div>
    );
  } else if (askConvo) {
    // Ask us… (live askBody()): the conversation, then the form inside the thread (no welcome bubble: the AI's lead-in
    // says it) or the typing box without a paperclip.
    const askChat: ChatState = {
      items: askChatItems(askConvo.turns), flow: null, running: false, handedOff: false, stepIndex: null, answers: [], pending: null, nextId: askConvo.nextId,
    };
    body = (
      <>
        <PreviewChatThread
          pendingMessage={null}
          chat={askChat}
          typing={askConvo.replying}
          composer={!askForm}
          clip={false}
          withForm={!!askForm}
          agentName={look.agentName}
          avatarUrl={stack.logoUrl}
          onAnswer={(input) => { if (input.text) void askSend(input.text); }}
          onChoose={askChoose}
          onPickCard={askPickCard}
          focusComposer={composerFocus}
        />
        {askForm && (
          <div className="scroll askform">
            <form className="intake" noValidate aria-label="Your details" onSubmit={send}>
              {controls}
              {actions}
            </form>
          </div>
        )}
      </>
    );
  } else {
    body = (
      <div className="scroll">
        <form className="intake" noValidate onSubmit={send}>
          {/* Ask first on a page flow: its opening line, and the pop-up chip tapped (live formIntro()). */}
          <div className="intro">
            <PromptRow text={(flow && pageFlowTitle(flow)) || look.welcomeSubtext.trim() || DEFAULT_WELCOME} avatarUrl={stack.logoUrl} />
            {chipLabels && <div className="thread-rows"><div className="msg me"><div className="bubble">{chipLabels}</div></div></div>}
            {/* Opened with no chip (the launcher, an Ask us tap): the first question's answers here, as live formIntro(). */}
            {firstChoices.length > 0 && (
              <div className="thread-rows">
                <div className="msg bot first-q">
                  <div className="flow" role="group" aria-label={pageFlowTitle(flow)}>
                    {firstChoices.map((o) => (
                      <button key={o.id} className={flow?.steps[0]?.type === 'radio' ? 'fchip radio' : 'fchip'} type="button" aria-pressed="false"
                        onClick={() => setActive((a) => (a ? { ...a, chipIds: [o.id] } : a))}>
                        {flow?.steps[0]?.type === 'radio' && <span className="fdot" />}
                        <span>{o.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
          {controls}
          {actions}
        </form>
      </div>
    );
  }

  return (
    <WidgetRoot brand={look.primaryColor} className="fdw-slot">
      {open ? (
        <section aria-label="Front Desk test chat" className={['panel', (phase === 'chat' || (phase === 'form' && askConvo)) && 'chat', left && 'left'].filter(Boolean).join(' ')}>
          <PanelHead look={stack} onClose={askToClose} closeLabel="Close test chat" titleId={`${uid}-title`} />
          {body}
          <PoweredBy />
          {confirmEnd && (
            <div className="endask">
              <div className="endcard" role="alertdialog" aria-modal="true" aria-labelledby={`${uid}-endq`} aria-describedby={`${uid}-endd`}>
                <h3 id={`${uid}-endq`}>{END_CHAT_QUESTION}</h3>
                <p id={`${uid}-endd`}>{END_CHAT_DETAIL}</p>
                <button className="send" type="button" onClick={close}>End chat</button>
                {/* Keep chatting: the panel closes with the conversation kept; the bubble opens it again. */}
                <button className="keep" type="button" autoFocus onClick={() => { setConfirmEnd(false); setOpen(false); }}>Keep chatting</button>
              </div>
            </div>
          )}
        </section>
      ) : (
        <div className={left ? 'closed left' : 'closed'} style={launcherStyle === 'tab' && edgeLayer ? tabCardRoom(left) : undefined}>
          {pop ? (
            // The page flow's pop-up (live pageCallout()): the callout card, its first question as the headline, up to 4
            // answers as chips; × hides it for this visit.
            <CalloutCard
              key="flow"
              look={stack}
              label={pop.title}
              pop={!shownCards.flow}
              onPopped={() => setShownCards((p) => ({ ...p, flow: true }))}
              flowAttr
              onOpen={() => (active ? setOpen(true) : openForPageFlow())}
              onDismiss={() => { setDismissed(true); if (active) close(); }}
              chips={pop.chips.length > 0 && !active ? (
                <div className="flow pchips" role="group" aria-label={pop.title}>
                  {pop.chips.map((o) => (
                    <button key={o.id} className={pop.radio ? 'fchip radio' : 'fchip'} type="button" aria-pressed="false" onClick={() => openForPageFlow([o.id])}>
                      {pop.radio && <span className="fdot" />}
                      <span>{o.label}</span>
                    </button>
                  ))}
                </div>
              ) : undefined}
            >
              <CalloutText title={pop.title} clamp sub={pop.greeting} />
            </CalloutCard>
          ) : launcherStyle === 'circle' && !pageFlow && !dismissed && greetingShownOn(path, look.greetingPages) ? (
            <CalloutCard key="greeting" look={stack} label={title} pop={!shownCards.greeting} onPopped={() => setShownCards((p) => ({ ...p, greeting: true }))} onOpen={() => setOpen(true)} onDismiss={() => setDismissed(true)}>
              <CalloutText title={title} />
            </CalloutCard>
          ) : null}
          {launcherStyle === 'genie' ? (
            // Genie: no launcher on the site. The preview gives the owner a way in (on the site: tapping Ask us…).
            <button type="button" className="rounded-lg border border-dashed border-gray-400 bg-white/90 px-3 py-2 text-xs font-medium text-gray-700 shadow-sm" onClick={toggle} data-genie-open="">
              No launcher (Genie). Open as if Ask us… was tapped
            </button>
          ) : launcherStyle === 'circle' ? (
            <Launcher ariaLabel="Open Front Desk chat" onClick={toggle} icon={look.launcherIcon} />
          ) : edgeLayer ? (
            // The Tab / the Side bookmark on the page's edges (live edgeLauncher()), drawn in the page's own box.
            createPortal(
              <div style={edgeAt} className="pointer-events-auto" data-launcher-preview={launcherStyle}>
                <WidgetRoot brand={look.primaryColor}>
                  <div className={`closed ${left ? 'left ' : ''}${launcherStyle}`}>
                    <EdgeLauncher style={launcherStyle} icon={look.launcherIcon} ariaLabel="Open Front Desk chat" onClick={toggle} />
                  </div>
                </WidgetRoot>
              </div>,
              edgeLayer,
            )
          ) : (
            <EdgeLauncher style={launcherStyle} icon={look.launcherIcon} ariaLabel="Open Front Desk chat" onClick={toggle} />
          )}
        </div>
      )}
    </WidgetRoot>
  );
}

/**
 * With the Tab (drawn on the page's bottom edge), the pop-up card sits above it as on the live widget (Chris, 12 Dec
 * 2026): the card's bottom TAB_HEIGHT + the closed stack's 15 px gap off the page's edge and TAB_INSET px in, where the
 * homepage preview's corner box is PREVIEW_CORNER px from both edges.
 */
const TAB_HEIGHT = 56; // .tab-launcher
const CLOSED_GAP = 15; // .closed gap
const PREVIEW_CORNER = 28; // FrontDeskHomepagePreview: bottom-7 / right-7
function tabCardRoom(left: boolean): CSSProperties {
  return { paddingBottom: TAB_HEIGHT + CLOSED_GAP - PREVIEW_CORNER, [left ? 'marginLeft' : 'marginRight']: TAB_INSET - PREVIEW_CORNER };
}

function inputType(key: FormFieldKey): string {
  return key === 'email' ? 'email' : key === 'mobile' ? 'tel' : 'text';
}
