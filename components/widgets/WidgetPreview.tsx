import { Fragment } from 'react';
import type { CSSProperties } from 'react';
import {
  consentLine, DEFAULT_CALLOUT, DEFAULT_WELCOME, FORM_FIELD_KEYS, contactMethodLabel, fieldPlaceholder, isContactChoice,
  resolveFormFields,
} from './widgetHelpers';
import type { FormFieldSettings, WidgetBubblePosition, WidgetGreetingPages, WidgetLauncherIcon, WidgetLauncherStyle } from '../../services/widgetsAPI';
import {
  CalloutCard, CalloutText, ClipIcon, EdgeLauncher, Launcher, MailIcon, PanelHead, PhoneIcon, PoweredBy, PromptRow, WidgetRoot, type StackLook,
} from './preview/FrontDeskParts';
import { CONTACT_CHOICE_LEGEND, DEFAULT_DIAL_CODE, PHONE_COUNTRIES, STACK_PEOPLE_MAX, TAB_INSET } from './preview/frontDeskLook';

export interface WidgetPreviewValues {
  agentName: string;
  calloutText: string;
  welcomeSubtext: string;
  primaryColor: string; // may be '' or partially typed; falls back to the embed default
  logoUrl: string;
  position: WidgetBubblePosition;
  // "Front-end launcher" and "Launcher icon" (Chris 11 Dec 2026). Absent = circle / support.
  launcherStyle?: WidgetLauncherStyle;
  launcherIcon?: WidgetLauncherIcon;
  greetingPages?: WidgetGreetingPages; // "Initiate chat response" (Chris 12 Dec 2026). Absent = home.
  formFields?: FormFieldSettings;
  // Sample "who's online" (the embed shows the real team from the server).
  online?: { name: string; initials: string; color: string; avatarUrl?: string | null }[];
  businessName?: string | null; // the header's title and the consent line
  businessLogo?: string; // the account's avatar: the header's square tile (else the chat glyph)
  assistant?: boolean; // the AI answers (its disc ends the stack)
}

/** The avatar stack a preview shows for the editor's current values. */
export function stackLookOf(values: WidgetPreviewValues): StackLook {
  return {
    logoUrl: values.logoUrl,
    businessLogo: values.businessLogo || '',
    businessName: values.businessName,
    agentName: values.agentName,
    people: (values.online || []).slice(0, STACK_PEOPLE_MAX),
    assistant: !!values.assistant,
  };
}

const NO_TAB = -1;
const dialLabel = (code: string) => {
  const c = PHONE_COUNTRIES.find((x) => x.dialCode === code);
  return c ? `${c.code} ${c.dialCode}` : code;
};

// The builder's live preview: the widget exactly as visitors see it (Chris's Front Desk design, 9 Dec 2026), drawn with
// the live widget's own markup and stylesheet (preview/FrontDeskParts.tsx). Closed: the callout card above the square
// launcher. Open: the header and the intake form as it opens. Static: nothing here can be focused or sent.
export function WidgetPreview({ values, mode }: { values: WidgetPreviewValues; mode: 'closed' | 'open' }) {
  const title = values.calloutText.trim() || DEFAULT_CALLOUT;
  const welcome = values.welcomeSubtext.trim() || DEFAULT_WELCOME;
  const left = values.position === 'bottom-left';
  const fields = values.formFields || resolveFormFields(null);
  // With the Mobile phone / Email choice the form shows the segmented control and the mobile box (the default).
  const choice = isContactChoice(fields);
  const shown = FORM_FIELD_KEYS.filter((k) => fields[k].show && !(choice && k === 'email'));
  const look = stackLookOf(values);

  const control = (key: (typeof shown)[number]) => {
    const placeholder = fieldPlaceholder(key, choice && key === 'mobile' ? { ...fields[key], required: true } : fields[key]);
    if (key === 'mobile') {
      return (
        <div className="phonebox">
          <select className="cc" tabIndex={NO_TAB} value={DEFAULT_DIAL_CODE} onChange={() => {}}>
            <option value={DEFAULT_DIAL_CODE}>{dialLabel(DEFAULT_DIAL_CODE)}</option>
          </select>
          <input className="num" type="tel" placeholder={placeholder} readOnly tabIndex={NO_TAB} />
        </div>
      );
    }
    if (key === 'message') return <textarea className="field" rows={4} placeholder={placeholder} readOnly tabIndex={NO_TAB} />;
    return <input className={key === 'name' ? 'field cue' : 'field'} type={key === 'email' ? 'email' : 'text'} placeholder={placeholder} readOnly tabIndex={NO_TAB} />;
  };

  const style = values.launcherStyle ?? 'circle';
  // The Tab and the Side bookmark sit on the preview page's own edges (its nearest positioned box, as the live widget
  // sits on the viewport's): the Tab on the bottom edge TAB_INSET px in, the bookmark on the side edge halfway down.
  // Genie (Chris, 12 Dec 2026): closed, nothing of the widget shows on the page; Ask us… opens the panel.
  if (mode === 'closed' && style === 'genie') {
    return (
      <div className="flex h-full items-center justify-center" data-launcher-preview="genie">
        <p className="rounded-lg border border-dashed border-gray-300 bg-white/70 px-3 py-2 text-xs text-gray-600">No launcher. The chat opens when a visitor taps Ask us…</p>
      </div>
    );
  }
  if (mode === 'closed' && style !== 'circle') {
    const at: CSSProperties = style === 'tab'
      ? { position: 'absolute', bottom: 0, [left ? 'left' : 'right']: TAB_INSET }
      : { position: 'absolute', top: '50%', transform: 'translateY(-50%)', [left ? 'left' : 'right']: 0 };
    return (
      <div style={at} data-launcher-preview={style}>
        <WidgetRoot brand={values.primaryColor} hidden inert>
          <div className={`closed ${left ? 'left ' : ''}${style}`}>
            <EdgeLauncher style={style as 'tab' | 'bookmark'} icon={values.launcherIcon} ariaLabel={title} tabIndex={NO_TAB} />
          </div>
        </WidgetRoot>
      </div>
    );
  }

  return (
    <div className={`flex flex-col ${left ? 'items-start' : 'items-end'} justify-end h-full`}>
      <WidgetRoot brand={values.primaryColor} hidden inert style={{ maxWidth: '100%' }}>
        {mode === 'closed' ? (
          <div className={left ? 'closed left' : 'closed'}>
            <CalloutCard look={look} label={title} tabIndex={NO_TAB}><CalloutText title={title} /></CalloutCard>
            <Launcher ariaLabel={title} tabIndex={NO_TAB} icon={values.launcherIcon} />
          </div>
        ) : (
          <div className={left ? 'panel left' : 'panel'}>
            <PanelHead look={look} tabIndex={NO_TAB} />
            <div className="scroll">
              <div className="intake">
                <div className="intro"><PromptRow text={welcome} avatarUrl={look.logoUrl} /></div>
                {shown.map((key) => (
                  <Fragment key={key}>
                    {choice && key === 'mobile' ? (
                      <fieldset className="contact">
                        <legend className="sr">{CONTACT_CHOICE_LEGEND}</legend>
                        <div className="seg">
                          {(['mobile', 'email'] as const).map((method) => (
                            <label key={method}>
                              <input type="radio" name="fdw-preview-via" checked={method === 'mobile'} onChange={() => {}} tabIndex={NO_TAB} />
                              <span>{method === 'mobile' ? <PhoneIcon /> : <MailIcon />}{contactMethodLabel(method, fields[method])}</span>
                            </label>
                          ))}
                        </div>
                        {control(key)}
                      </fieldset>
                    ) : control(key)}
                  </Fragment>
                ))}
                <p className="legal">{consentLine(values.businessName, shown.includes('mobile') ? 'sms' : 'email')}</p>
                <div className="actions">
                  <button className="attach" type="button" tabIndex={NO_TAB} aria-label="Attach a photo or PDF"><ClipIcon /></button>
                  <button className="send" type="button" tabIndex={NO_TAB}>Send message</button>
                </div>
              </div>
            </div>
            <PoweredBy tabIndex={NO_TAB} />
          </div>
        )}
      </WidgetRoot>
    </div>
  );
}
