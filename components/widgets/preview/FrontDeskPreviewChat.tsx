import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { Check, MessageCircle, X } from 'lucide-react';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import { Textarea } from '../../ui/textarea';
import { widgetsAPI } from '../../../services/widgetsAPI';
import type { FormFieldKey } from '../../../services/widgetsAPI';
import { askDetailsOf, type ContextFlow, type FlowTeam } from '../flows/flowModel';
import {
  DEFAULT_CALLOUT, DEFAULT_FORM_FIELD_SETTINGS, DEFAULT_WELCOME, FORM_FIELD_KEYS, isContactChoice, resolveFormFields,
  safeHttpsUrl, STASHT_MARK_PATH, STASHT_MARK_VIEWBOX,
} from '../widgetHelpers';
import type { HomepageChatSlot } from './FrontDeskHomepagePreview';
import {
  answer, canSendForm, canSendPageForm, formMessage, needsAi, openAskAfter, PAGE_FLOW_POPUP_DELAY_MS, pageFlowFields, pageFlowPopup,
  pageFlowTitle, start, startPageFlow, withAiError, withAiReply, withDetails, type ChatState,
} from './previewChat';
import PreviewChatThread from './PreviewChatThread';

// The chat bubble + form over the homepage preview: Chris's prototype JWe (FrontDeskHomepagePreview.tsx) for the
// closed, form and end states. For a saved widget "Send Message" becomes a live test chat (D12): pick-flow, the
// flow's steps, real AI replies from test-chat/reply. Nothing is sent to /submit and nothing persists: closing the
// chat (or leaving the preview, which unmounts this) throws the conversation away.

const icon = 'h-4 w-4 shrink-0';
const fieldClass = 'min-h-11 rounded-xl border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-600 focus-visible:border-[var(--fd-brand)] focus-visible:ring-[var(--fd-brand)]';
const FAILED = 'Something went wrong. Please try again.';
// The live pop-up's entrance (widget-embed.html .callout.pop), still for reduced motion.
const POP_CSS = '@keyframes fdpPop{from{opacity:0;transform:translateY(8px) scale(.97)}to{opacity:1;transform:none}}'
  + '.fdp-pop{animation:fdpPop .28s ease-out both}@media (prefers-reduced-motion:reduce){.fdp-pop{animation:none}}';

// The prototype's brand colour (a 6-digit hex, else #6C60FF) and its WCAG-luminance ink.
export function brandOf(color: string): { brand: string; ink: string } {
  const brand = /^#[0-9a-f]{6}$/i.test(color) ? color : '#6C60FF';
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(brand.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return { brand, ink: 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#111827' : '#FFFFFF' };
}

export default function FrontDeskPreviewChat({ look, publicId, path, pageFlow = null }: HomepageChatSlot & {
  // This page's context flow (Chris, 9 Dec 2026): it pops up 3 s after the page opens, and runs as on the live widget.
  pageFlow?: ContextFlow | null;
}) {
  const [open, setOpen] = useState(false);
  const [popped, setPopped] = useState(false); // the page flow's pop-up is showing (after its delay)
  const [dismissed, setDismissed] = useState(false); // × on the pop-up: no pop-up and no greeting for this visit
  // The page flow the panel was opened for, with the pop-up chip tapped (if any). null = the ordinary chat.
  const [active, setActive] = useState<{ chipIds: string[] } | null>(null);
  const [teams, setTeams] = useState<FlowTeam[] | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [phase, setPhase] = useState<'form' | 'ended' | 'chat'>('form');
  const [chat, setChat] = useState<ChatState | null>(null);
  const [picking, setPicking] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const session = useRef(0); // bumped when the conversation is thrown away: late answers are ignored
  const replying = useRef(false);

  const { brand, ink } = brandOf(look.primaryColor);
  const photo = safeHttpsUrl(look.logoUrl);
  const agent = look.agentName.trim();
  const settings = resolveFormFields(look.formFields);
  const choice = isContactChoice(settings); // visitors fill one of the two; neither is required on its own
  const fields = FORM_FIELD_KEYS.filter((k) => settings[k].show).map((key) => ({
    key,
    label: settings[key].label.trim() || DEFAULT_FORM_FIELD_SETTINGS[key].label,
    required: settings[key].required && !(choice && (key === 'mobile' || key === 'email')),
  }));
  const flow = active ? pageFlow : null;
  const formFields = flow ? pageFlowFields(fields, flow) : fields;
  const canSend = flow ? canSendPageForm(formFields, values, choice) : canSendForm(fields, values, choice);

  useEffect(() => { setPhotoFailed(false); }, [photo]);

  // The page flow pops up CALLOUT_DELAY_MS after the page opens, like the live widget.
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
    widgetsAPI.testChatReply(publicId, need.transcript, need.flow).then((res) => {
      if (mine !== session.current) return;
      replying.current = false;
      setChat((c) => (c ? (res.ok && res.data ? withAiReply(c, res.data) : withAiError(c, res.error || FAILED)) : c));
    });
  }, [chat, publicId]);

  const discard = () => {
    session.current += 1;
    replying.current = false;
    setChat(null);
    setPicking(false);
    setPhase('form');
    setValues({});
    setActive(null);
  };

  const close = () => { discard(); setOpen(false); };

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
    setChat(start(form, res.ok ? res.data?.flow ?? null : null, targets.ok && Array.isArray(targets.data?.teams) ? targets.data.teams : null));
  };

  const waiting = chat && chat.stepIndex !== null ? chat.flow?.steps[chat.stepIndex] : undefined;
  // Ask after answers: no message box while its questions run (a text question has its own), none with the form.
  const composer = !chat?.details && !(chat?.askAfter && waiting?.type !== 'text');
  const chipLabels = flow && active?.chipIds.length
    ? (flow.steps[0]?.options ?? []).filter((o) => active.chipIds.includes(o.id)).map((o) => o.label).join(', ') : '';
  const pop = pageFlow && !dismissed && popped && !open ? pageFlowPopup(pageFlow, look.calloutText.trim() || DEFAULT_CALLOUT) : null;

  const formFieldsView = (
    <>
      {formFields.map((f) => {
        const common = {
          'aria-label': f.label,
          placeholder: `${f.label}${f.required ? ' *' : ' (optional)'}`,
          required: f.required,
          value: values[f.key] || '',
          maxLength: f.key === 'message' ? 2000 : 200,
          onChange: (ev: { target: { value: string } }) => setValues((v) => ({ ...v, [f.key]: ev.target.value })),
        };
        return f.key === 'message'
          ? <Textarea key={f.key} {...common} className={`${fieldClass} min-h-24`} />
          : <Input key={f.key} {...common} className={fieldClass} type={inputType(f.key)} />;
      })}
      <p className="text-xs leading-5 text-gray-600">Preview only. No messages are delivered or saved.</p>
      <Button
        type="submit"
        disabled={!canSend}
        className="min-h-12 w-full rounded-xl disabled:bg-gray-100 disabled:text-gray-600 disabled:opacity-100"
        style={canSend ? { backgroundColor: brand, color: ink } : undefined}
      >
        Send Message
      </Button>
    </>
  );

  return (
    <>
      <style>{POP_CSS}</style>
      {open ? (
        <section aria-label="Front Desk test chat" className="flex min-h-0 w-full flex-col overflow-hidden rounded-[20px] bg-white shadow-2xl ring-1 ring-black/10" style={{ '--fd-brand': brand } as CSSProperties}>
          <header className="flex shrink-0 items-center gap-3 px-4 py-3" style={{ backgroundColor: brand, color: ink }}>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/20">
              {photo && !photoFailed
                ? <img src={photo} alt="Agent" onError={() => setPhotoFailed(true)} className="h-full w-full object-cover" />
                : <MessageCircle className="h-5 w-5 shrink-0" aria-hidden="true" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold">{agent ? `Chat with ${agent}` : 'Chat with us'}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs">
                <span className="h-2 w-2 rounded-full bg-green-300 ring-1 ring-green-700" />Front Desk preview
              </p>
            </div>
            <Button variant="ghost" aria-label="Close test chat" className="h-11 w-11 p-0 hover:bg-black/10 hover:text-inherit" style={{ color: ink }} onClick={close}>
              <X className={icon} />
            </Button>
          </header>
          {phase === 'chat' ? (
            <>
              <PreviewChatThread
                brand={brand}
                ink={ink}
                photo={photo && !photoFailed ? photo : null}
                pendingMessage={chat ? null : formMessage(values)}
                chat={chat}
                typing={picking || !!chat?.pending}
                composer={composer}
                onAnswer={(input) => setChat((c) => (c ? answer(c, input) : c))}
              />
              {chat?.details && (
                <form aria-label="Your details" className="max-h-[55%] shrink-0 space-y-3 overflow-y-auto border-t border-gray-100 p-4" onSubmit={send}>
                  {formFieldsView}
                </form>
              )}
            </>
          ) : (
            <div className="min-h-0 overflow-y-auto p-4">
              {phase === 'ended' ? (
                <div className="space-y-4 py-5 text-center" role="status">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-50 text-green-700">
                    <Check className="h-6 w-6 shrink-0" />
                  </div>
                  <h3 className="text-lg font-semibold text-gray-900">That's how it works!</h3>
                  <p className="text-sm leading-6 text-gray-600">Your test message was not sent. This is a preview of the visitor experience.</p>
                  <Button variant="outline" className="min-h-11" onClick={() => { setPhase('form'); setValues({}); }}>Try again</Button>
                </div>
              ) : (
                <form className="space-y-3" onSubmit={send}>
                  {/* Ask first on a page flow: its opening line, and the pop-up chip tapped (live formIntro()). */}
                  <p className="mb-4 rounded-2xl rounded-tl-sm bg-gray-100 p-3 text-sm leading-6 text-gray-800">
                    {(flow && pageFlowTitle(flow)) || look.welcomeSubtext.trim() || DEFAULT_WELCOME}
                  </p>
                  {chipLabels && (
                    <p className="mb-4 ml-auto w-max max-w-[82%] rounded-2xl rounded-tr-sm px-3 py-2 text-sm leading-6" style={{ backgroundColor: brand, color: ink }}>{chipLabels}</p>
                  )}
                  {formFieldsView}
                </form>
              )}
            </div>
          )}
          <div className="flex shrink-0 items-center justify-center gap-1.5 border-t border-gray-100 py-3 text-xs text-gray-600">
            Powered by
            <svg viewBox={STASHT_MARK_VIEWBOX} className="h-3 w-[18px]" aria-hidden="true"><path d={STASHT_MARK_PATH} fill="#6C60FF" /></svg>
            <strong>Stasht</strong>
          </div>
        </section>
      ) : pop ? (
        // The page flow's pop-up (live pageCallout()): its first question, up to 4 answers as chips, × for this visit.
        <div data-page-flow-popup className="fdp-pop relative max-w-full rounded-2xl rounded-br-sm border border-gray-200 bg-white shadow-lg">
          <button type="button" className="block w-full rounded-2xl px-5 py-4 pr-11 text-left text-sm font-medium text-gray-900" onClick={() => (active ? setOpen(true) : openForPageFlow())}>
            {pop.title}
          </button>
          {pop.chips.length > 0 && !active && (
            <div role="group" aria-label={pop.title} className="flex flex-wrap gap-2 px-5 pb-4">
              {pop.chips.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="inline-flex min-h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-medium"
                  style={{ borderColor: brand, color: '#111827' }}
                  onClick={() => openForPageFlow([o.id])}
                >
                  {pop.radio && <span className="h-3 w-3 shrink-0 rounded-full border-2" style={{ borderColor: brand }} aria-hidden="true" />}
                  {o.label}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            aria-label="Dismiss"
            className="absolute right-1.5 top-1.5 flex h-9 w-9 items-center justify-center rounded-full text-lg leading-none text-gray-500 hover:bg-gray-100"
            onClick={() => { setDismissed(true); if (active) close(); }}
          >
            ×
          </button>
        </div>
      ) : !pageFlow ? (
        <div className="max-w-full rounded-2xl rounded-br-sm border border-gray-200 bg-white px-5 py-4 text-sm font-medium text-gray-900 shadow-lg">
          {look.calloutText.trim() || DEFAULT_CALLOUT}
        </div>
      ) : null}
      <Button
        aria-label={open ? 'Minimize Front Desk chat' : 'Open Front Desk chat'}
        aria-expanded={open}
        className="h-14 w-14 shrink-0 rounded-full p-0 shadow-xl"
        style={{ backgroundColor: brand, color: ink }}
        onClick={toggle}
      >
        {open ? <X className="h-6 w-6 shrink-0" /> : <MessageCircle className="h-6 w-6 shrink-0" />}
      </Button>
    </>
  );
}

function inputType(key: FormFieldKey): string {
  return key === 'email' ? 'email' : key === 'mobile' ? 'tel' : 'text';
}
