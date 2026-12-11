import { Fragment } from 'react';
import {
  consentLine, DEFAULT_CALLOUT, DEFAULT_WELCOME, FORM_FIELD_KEYS, contactMethodLabel, fieldPlaceholder, isContactChoice,
  resolveFormFields,
} from './widgetHelpers';
import type { FormFieldSettings, WidgetBubblePosition } from '../../services/widgetsAPI';
import {
  CalloutCard, CalloutText, ClipIcon, Launcher, MailIcon, PanelHead, PhoneIcon, PoweredBy, PromptRow, WidgetRoot, type StackLook,
} from './preview/FrontDeskParts';
import { CONTACT_CHOICE_LEGEND, DEFAULT_DIAL_CODE, PHONE_COUNTRIES, STACK_PEOPLE_MAX } from './preview/frontDeskLook';

export interface WidgetPreviewValues {
  agentName: string;
  calloutText: string;
  welcomeSubtext: string;
  primaryColor: string; // may be '' or partially typed; falls back to the embed default
  logoUrl: string;
  position: WidgetBubblePosition;
  formFields?: FormFieldSettings;
  // Sample "who's online" (the embed shows the real team from the server).
  online?: { name: string; initials: string; color: string; avatarUrl?: string | null }[];
  businessName?: string | null; // the header's title and the consent line
  assistant?: boolean; // the AI answers (its disc ends the stack)
}

/** The avatar stack a preview shows for the editor's current values. */
export function stackLookOf(values: WidgetPreviewValues): StackLook {
  return {
    logoUrl: values.logoUrl,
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
    return <input className="field" type={key === 'email' ? 'email' : 'text'} placeholder={placeholder} readOnly tabIndex={NO_TAB} />;
  };

  return (
    <div className={`flex flex-col ${left ? 'items-start' : 'items-end'} justify-end h-full`}>
      <WidgetRoot brand={values.primaryColor} hidden inert style={{ maxWidth: '100%' }}>
        {mode === 'closed' ? (
          <div className={left ? 'closed left' : 'closed'}>
            <CalloutCard look={look} label={title} tabIndex={NO_TAB}><CalloutText title={title} /></CalloutCard>
            <Launcher ariaLabel={title} tabIndex={NO_TAB} />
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
