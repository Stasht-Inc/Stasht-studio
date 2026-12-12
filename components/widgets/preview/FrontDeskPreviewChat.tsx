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
  answer, canSendForm, canSendPageForm, formMessage, needsAi, openAskAfter, PAGE_FLOW_DETAILS_PROMPT, PAGE_FLOW_POPUP_DELAY_MS,
  pageFlowFields, pageFlowPopup, pageFlowTitle, start, startPageFlow, withAiError, withAiReply, withDetails, type ChatState,
} from './previewChat';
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

export default function FrontDeskPreviewChat({ look, publicId, path, pageFlow = null, ask = null, edgeLayer = null }: HomepageChatSlot & {
  // This page's context flow (Chris, 9 Dec 2026): it pops up 5 s after the page opens, and runs as on the live widget.
  pageFlow?: ContextFlow | null;
  // Ask us… tapped on a product (Studio's Products page; surface 'preview'): opens as the live widget does (plan
  // decision 7). A new `nonce` is a new tap. Nothing is sent or saved, as for the rest of the preview.
  ask?: { name: string; nonce: number; productId?: number } | null;
}) {
  const [open, setOpen] = useState(false);
  const [popped, setPopped] = useState(false); // the page flow's pop-up is showing (after its delay)
  const [dismissed, setDismissed] = useState(false); // × on the pop-up (or the greeting): neither for this visit
  // The page flow the panel was opened for, with the pop-up chip tapped (if any). null = the ordinary chat.
  const [active, setActive] = useState<{ chipIds: string[] } | null>(null);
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
  const flow = active ? pageFlow : null;
  const formFields = flow ? pageFlowFields(fields, flow) : fields;
  const canSend = flow ? canSendPageForm(formFields, values, choice) : canSendForm(fields, values, choice);
  const title = look.calloutText.trim() || DEFAULT_CALLOUT;

  // The page flow pops up PAGE_FLOW_POPUP_DELAY_MS after the page opens, like the live widget.
  useEffect(() => {
    if (!pageFlow) return undefined;
    const t = window.setTimeout(() => setPopped(true), PAGE_FLOW_POPUP_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [pageFlow]);

  // flow-targets names a Team handoff's property in its note; if it fails the plain note shows.
  useEffect(() => {
    if (!pageFlow || !publicId) return;
    let live = true;
    widgetsAPI.flowTargets(publicId).then((res) => {
      if (live && res.ok && Array.isArray(res.data?.teams)) setTeams(res.data.teams);
    });
    return () => { live = false; };
  }, [pageFlow, publicId]);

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
    setValues((v) => ({ ...v, message: opener }));
    askProduct.current = ask.productId ?? null; // goes with the form's first reply only
    focusFirst.current = true;
    // Runs per tap only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask?.nonce]);

  const discard = () => {
    session.current += 1;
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
    else close();
  };

  // Opens the panel for the page flow (widget-embed.js openForPageFlow): Ask after answers starts on its questions,
  // Ask first on the form with the flow's opening line.
  const openForPageFlow = (chipIds: string[] = []) => {
    if (!pageFlow) return;
    discard();
    setActive({ chipIds });
    if (askDetailsOf(pageFlow) === 'after') {
      setChat(openAskAfter(pageFlow, teams, chipIds));
      setPhase('chat');
    }
    setOpen(true);
  };

  // The launcher: with this page's flow still offered (not dismissed, no conversation yet) it opens that flow.
  const toggle = () => {
    if (open) setOpen(false);
    else if (pageFlow && !dismissed && !active && phase === 'form') openForPageFlow();
    else setOpen(true);
  };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    if (!publicId) { setPhase('ended'); return; } // not saved yet: the prototype's end screen
    const form = { ...values };
    if (flow) {
      // Ask after answers: the details were the last thing the flow needed. Ask first: the flow starts now.
      setChat((c) => (c?.details ? withDetails(c, path) : startPageFlow(form, flow, path, teams, active?.chipIds)));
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
  // Ask after answers: no message box while its questions run (a text question has its own), none with the form.
  const composer = !chat?.details && !(chat?.askAfter && waiting?.type !== 'text');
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
    const placeholder = optionalMessage ? `${MESSAGE_PLACEHOLDER} (optional)` : fieldPlaceholder(f.key, { show: true, required, label: f.label });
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
        <button className="send" type="submit" disabled={!canSend}>Send message</button>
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
  } else if (phase === 'chat') {
    body = (
      <PreviewChatThread
        pendingMessage={chat ? null : formMessage(values)}
        chat={chat}
        typing={picking || !!chat?.pending}
        composer={composer}
        agentName={look.agentName}
        avatarUrl={stack.logoUrl}
        onAnswer={(input) => setChat((c) => (c ? answer(c, input) : c))}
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
  } else {
    body = (
      <div className="scroll">
        <form className="intake" noValidate onSubmit={send}>
          {/* Ask first on a page flow: its opening line, and the pop-up chip tapped (live formIntro()). */}
          <div className="intro">
            <PromptRow text={(flow && pageFlowTitle(flow)) || look.welcomeSubtext.trim() || DEFAULT_WELCOME} avatarUrl={stack.logoUrl} />
            {chipLabels && <div className="thread-rows"><div className="msg me"><div className="bubble">{chipLabels}</div></div></div>}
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
        <section aria-label="Front Desk test chat" className={['panel', phase === 'chat' && 'chat', left && 'left'].filter(Boolean).join(' ')}>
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
