import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Check, MessageCircle, X } from 'lucide-react';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import { Textarea } from '../../ui/textarea';
import { widgetsAPI } from '../../../services/widgetsAPI';
import type { FormFieldKey } from '../../../services/widgetsAPI';
import {
  DEFAULT_CALLOUT, DEFAULT_FORM_FIELD_SETTINGS, DEFAULT_WELCOME, FORM_FIELD_KEYS, isContactChoice, resolveFormFields,
  safeHttpsUrl, STASHT_MARK_PATH, STASHT_MARK_VIEWBOX,
} from '../widgetHelpers';
import type { HomepageChatSlot } from './FrontDeskHomepagePreview';
import { answer, canSendForm, formMessage, needsAi, start, withAiError, withAiReply, type ChatState } from './previewChat';
import PreviewChatThread from './PreviewChatThread';

// The chat bubble + form over the homepage preview: Chris's prototype JWe (FrontDeskHomepagePreview.tsx) for the
// closed, form and end states. For a saved widget "Send Message" becomes a live test chat (D12): pick-flow, the
// flow's steps, real AI replies from test-chat/reply. Nothing is sent to /submit and nothing persists: closing the
// chat (or leaving the preview, which unmounts this) throws the conversation away.

const icon = 'h-4 w-4 shrink-0';
const fieldClass = 'min-h-11 rounded-xl border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-600 focus-visible:ring-[#6C60FF]';
const FAILED = 'Something went wrong. Please try again.';

// The prototype's brand colour (a 6-digit hex, else #6C60FF) and its WCAG-luminance ink.
export function brandOf(color: string): { brand: string; ink: string } {
  const brand = /^#[0-9a-f]{6}$/i.test(color) ? color : '#6C60FF';
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(brand.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return { brand, ink: 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#111827' : '#FFFFFF' };
}

export default function FrontDeskPreviewChat({ look, publicId }: HomepageChatSlot) {
  const [open, setOpen] = useState(false);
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
  const canSend = canSendForm(fields, values, choice);

  useEffect(() => { setPhotoFailed(false); }, [photo]);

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
  };

  const close = () => { discard(); setOpen(false); };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    if (!publicId) { setPhase('ended'); return; } // not saved yet: the prototype's end screen
    const form = { ...values };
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

  return (
    <>
      {open ? (
        <section aria-label="Front Desk test chat" className="flex min-h-0 w-full flex-col overflow-hidden rounded-[20px] bg-white shadow-2xl ring-1 ring-black/10">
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
            <PreviewChatThread
              brand={brand}
              ink={ink}
              photo={photo && !photoFailed ? photo : null}
              pendingMessage={chat ? null : formMessage(values)}
              chat={chat}
              typing={picking || !!chat?.pending}
              onAnswer={(input) => setChat((c) => (c ? answer(c, input) : c))}
            />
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
                  <p className="mb-4 rounded-2xl rounded-tl-sm bg-gray-100 p-3 text-sm leading-6 text-gray-800">{look.welcomeSubtext.trim() || DEFAULT_WELCOME}</p>
                  {fields.map((f) => {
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
      ) : (
        <div className="max-w-full rounded-2xl rounded-br-sm border border-gray-200 bg-white px-5 py-4 text-sm font-medium text-gray-900 shadow-lg">
          {look.calloutText.trim() || DEFAULT_CALLOUT}
        </div>
      )}
      <Button
        aria-label={open ? 'Minimize Front Desk chat' : 'Open Front Desk chat'}
        aria-expanded={open}
        className="h-14 w-14 shrink-0 rounded-full p-0 shadow-xl"
        style={{ backgroundColor: brand, color: ink }}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? <X className="h-6 w-6 shrink-0" /> : <MessageCircle className="h-6 w-6 shrink-0" />}
      </Button>
    </>
  );
}

function inputType(key: FormFieldKey): string {
  return key === 'email' ? 'email' : key === 'mobile' ? 'tel' : 'text';
}
