import { useLayoutEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import {
  CALLOUT_SUBTEXT, FRONT_DESK_PREVIEW_CSS, LAUNCHER_ICON_PATHS, LAUNCHER_LABEL, LAUNCHER_NAME, WIDGET_FONTS_URL, WIDGET_SCOPE, calloutCountText, headerStatusText,
  headerTitle, initialsInk, safeBrand, widgetVars,
} from './frontDeskLook';
import { launcherIconFrom, type LauncherIcon, type LauncherStyle } from './frontDeskLook';
import { POWERED_BY_URL, STASHT_MARK_PATH, STASHT_MARK_VIEWBOX, safeHttpsUrl } from '../widgetHelpers';

// The live widget's parts (public/widget-embed.js closed(), calloutCard(), stackRow(), head(), poweredBy(), promptRow())
// as React, with the same class names and markup, styled by the live stylesheet scoped to .fdw (frontDeskLook.ts).
// Studio's previews build on these, so they look exactly like the widget on a customer's site.

const STYLE_ID = 'fdw-preview-css';
const FONTS_ID = 'fdw-preview-fonts';

/** Adds the widget's stylesheet and Chris's fonts to the page once (the live widget loads them inside its frame). */
export function useWidgetStyles(): void {
  useLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      document.head.appendChild(style);
    }
    if (style.textContent !== FRONT_DESK_PREVIEW_CSS) style.textContent = FRONT_DESK_PREVIEW_CSS;
    if (!document.getElementById(FONTS_ID)) {
      const link = document.createElement('link');
      link.id = FONTS_ID;
      link.rel = 'stylesheet';
      link.href = WIDGET_FONTS_URL;
      document.head.appendChild(link);
    }
  }, []);
}

/** The widget's own page, in a preview: its colours (widgetVars) on a .fdw wrapper. */
export function WidgetRoot({ brand, className = '', style, children, hidden = false, inert = false }: {
  brand: string; className?: string; style?: CSSProperties; children: ReactNode; hidden?: boolean; inert?: boolean;
}) {
  useWidgetStyles();
  return (
    <div
      className={`${WIDGET_SCOPE} ${className}`.trim()}
      style={{ ...(widgetVars(brand) as CSSProperties), ...style }}
      aria-hidden={hidden || undefined}
      ref={(el) => { if (el) { if (inert) el.setAttribute('inert', ''); else el.removeAttribute('inert'); } }}
    >
      {children}
    </div>
  );
}

// --- Icons: the Front Desk design's stroke glyphs (widget-embed.js icon()) -------------------------------------------

function Icon({ paths, width = '2' }: { paths: string[]; width?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths.map((d) => <path key={d} d={d} />)}
    </svg>
  );
}
export const ChatIcon = () => <Icon paths={['M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-3.9-.9L3 20.5l1.6-4.8A8.4 8.4 0 0 1 3.6 11 8.4 8.4 0 0 1 12 3h.5a8.4 8.4 0 0 1 8.5 8z']} />;
export const CloseIcon = () => <Icon paths={['M6 6l12 12M18 6L6 18']} width="2.4" />;
export const ClipIcon = () => <Icon paths={['M21.4 11.1l-8.8 8.8a5.5 5.5 0 0 1-7.8-7.8l8.9-8.8a3.7 3.7 0 0 1 5.2 5.2l-8.9 8.8a1.8 1.8 0 0 1-2.6-2.6l8.2-8.1']} width="1.9" />;
export const SendIcon = () => <Icon paths={['M4 12h15M13 6l6 6-6 6']} width="2.2" />;
export const PhoneIcon = () => <Icon paths={['M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z']} width="1.9" />;
export const MailIcon = () => <Icon paths={['M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 'M3.3 6.2L12 12.6l8.7-6.4']} width="1.9" />;
/** The saved "Launcher icon" (Chris, 11 Dec 2026): the support headset, a chat bubble or a message box. */
export const LauncherGlyph = ({ icon }: { icon?: LauncherIcon }) => <Icon paths={LAUNCHER_ICON_PATHS[launcherIconFrom(icon)]} />;
export const BagIcon = () => <Icon paths={['M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z', 'M3 6h18', 'M16 10a4 4 0 0 1-8 0']} />;

// --- The avatar stack: business mark, online people, the AI last (stackRow) --------------------------------------------

export interface StackPerson { name: string; initials: string; color: string; avatarUrl?: string | null }

export interface StackLook {
  logoUrl: string; // the agent photo: the AI's round face
  businessLogo?: string; // the account's avatar: the square tile
  businessName?: string | null;
  agentName: string;
  people: StackPerson[]; // online, front first (at most STACK_PEOPLE_MAX)
  assistant: boolean; // the AI answers: its disc comes last
}

function PersonFace({ person }: { person: StackPerson }) {
  const photo = safeHttpsUrl(person.avatarUrl ?? '');
  const [failed, setFailed] = useState(false);
  if (photo && !failed) return <img src={photo} alt="" onError={() => setFailed(true)} />;
  const color = safeBrand(person.color);
  return <span className="ini" style={{ background: color, color: initialsInk(color) }}>{person.initials}</span>;
}

// Chris, 15 Dec 2026 (as stackRow()): the square tile is the Stasht account's avatar (else the chat glyph), then the
// people online, then the AI's round face: the agent photo (else the chat glyph). A person whose photo is the account's
// avatar is the business itself (the owner) and is left out, and one whose photo is the agent photo shows initials:
// never the same picture twice.
export function StackRow({ look }: { look: StackLook }) {
  const mark = safeHttpsUrl(look.businessLogo ?? '');
  const agent = safeHttpsUrl(look.logoUrl);
  const people = look.people.filter((p) => !mark || safeHttpsUrl(p.avatarUrl ?? '') !== mark);
  const total = 1 + people.length + (look.assistant ? 1 : 0);
  // The front disc sits on top: each is drawn over the next one, which keeps every presence dot in view.
  const z = (i: number): CSSProperties => ({ zIndex: total - i });
  return (
    <span className="stack">
      <span className="disc mark" role="img" aria-label={headerTitle(look.businessName, look.agentName)} style={z(0)}>
        {mark ? <img src={mark} alt="" /> : <ChatIcon />}
      </span>
      {people.map((p, i) => (
        <span key={`${i}-${p.name}`} className="disc" role="img" aria-label={`${p.name}, online`} style={z(i + 1)}>
          <PersonFace person={look.assistant && agent && safeHttpsUrl(p.avatarUrl ?? '') === agent ? { ...p, avatarUrl: null } : p} /><span className="dot" />
        </span>
      ))}
      {look.assistant && (
        <span className={agent ? "disc ai has-img" : "disc ai"} role="img" aria-label={`${look.agentName || 'AI assistant'}, always on`} style={z(total - 1)}>
          {agent ? <img src={agent} alt="" /> : <ChatIcon />}<span className="dot" />
        </span>
      )}
    </span>
  );
}

// --- Closed: the callout card above the square launcher -----------------------------------------------------------------

/** The square launcher that grows into "Ask Front Desk" on hover / keyboard focus (launcher()). */
export function Launcher({ ariaLabel, onClick, tabIndex, icon }: { ariaLabel: string; onClick?: () => void; tabIndex?: number; icon?: LauncherIcon }) {
  return (
    <button className="launcher" type="button" aria-label={ariaLabel} onClick={onClick} tabIndex={tabIndex}>
      <LauncherGlyph icon={icon} />
      <span className="launch-label" aria-hidden="true">{LAUNCHER_LABEL}</span>
    </button>
  );
}

/**
 * The Tab (on the page's bottom edge) and the Side bookmark (on its side edge) of Chris's "Front-end launcher"
 * (11 Dec 2026; edgeLauncher()): the icon and "Front Desk", always shown. Wrap in `.closed.tab` / `.closed.bookmark`
 * (plus `.left`) as the live widget does.
 */
export function EdgeLauncher({ style, icon, ariaLabel, onClick, tabIndex }: {
  style: Exclude<LauncherStyle, 'circle' | 'genie'>; icon?: LauncherIcon; ariaLabel: string; onClick?: () => void; tabIndex?: number;
}) {
  return (
    <button className={style === 'tab' ? 'tab-launcher' : 'mark-launcher'} type="button" aria-label={ariaLabel} onClick={onClick} tabIndex={tabIndex}>
      {style === 'bookmark' ? <span className="mark-icon"><LauncherGlyph icon={icon} /></span> : <LauncherGlyph icon={icon} />}
      <span className="edge-label" aria-hidden="true">{LAUNCHER_NAME}</span>
    </button>
  );
}

/**
 * The callout card (calloutCard()): the stack, the count and × on top, then its text; the whole card a transparent
 * button that opens the chat, with the × and any answers above it.
 */
export function CalloutCard({ look, label, onOpen, onDismiss, children, chips, pop = false, onPopped, flowAttr, tabIndex }: {
  look: StackLook; label: string; onOpen?: () => void; onDismiss?: () => void; children: ReactNode; chips?: ReactNode;
  pop?: boolean; onPopped?: () => void; flowAttr?: boolean; tabIndex?: number;
}) {
  // The entrance (fade + lift + slight scale, 340 ms; none under reduced motion) plays when the card first shows.
  const [popping, setPopping] = useState(pop);
  const count = calloutCountText(look.people.length, look.assistant);
  const popped = () => { if (popping) { setPopping(false); onPopped?.(); } };
  return (
    <div className={popping ? 'callout pop' : 'callout'} data-page-flow-popup={flowAttr ? '' : undefined} onAnimationEnd={popped}>
      <button className="callout-hit" type="button" aria-label={label} onClick={onOpen} tabIndex={tabIndex} />
      <div className="ctop">
        <StackRow look={look} />
        {count && <span className="count"><span className="cdot" aria-hidden="true" />{count}</span>}
        <button className="dismiss" type="button" aria-label="Dismiss" onClick={onDismiss} tabIndex={tabIndex}><CloseIcon /></button>
      </div>
      {children}
      {chips}
    </div>
  );
}

/** The greeting card's text: the callout headline and "Chat with us here." */
export function CalloutText({ title, clamp = false, sub = true }: { title: string; clamp?: boolean; sub?: boolean }) {
  return (
    <>
      <div className={clamp ? 'ctitle clamp' : 'ctitle'}>{title}</div>
      {sub && <div className="csub">{CALLOUT_SUBTEXT}</div>}
    </>
  );
}

// --- The open panel ------------------------------------------------------------------------------------------------------

/** The header (head()): the stack, the business's name and the status line, and the close button. */
export function PanelHead({ look, onClose, closeLabel = 'Close chat', titleId, tabIndex }: {
  look: StackLook; onClose?: () => void; closeLabel?: string; titleId?: string; tabIndex?: number;
}) {
  return (
    <div className="head">
      <StackRow look={look} />
      <div className="who">
        <h2 id={titleId}>{headerTitle(look.businessName, look.agentName)}</h2>
        <p>{headerStatusText(look.people.length, look.assistant, null)}</p>
      </div>
      <button className="close" type="button" aria-label={closeLabel} onClick={onClose} tabIndex={tabIndex}><CloseIcon /></button>
    </div>
  );
}

/** "Powered by Stasht", in Stasht purple whatever the brand colour (poweredBy()). */
export function PoweredBy({ tabIndex }: { tabIndex?: number }) {
  return (
    <a className="powered" href={POWERED_BY_URL} target="_blank" rel="noopener noreferrer" tabIndex={tabIndex}>
      <span>Powered by</span>
      <svg viewBox={STASHT_MARK_VIEWBOX} aria-hidden="true"><path d={STASHT_MARK_PATH} fill="#6C60FF" /></svg>
      <strong>Stasht</strong>
    </a>
  );
}

/**
 * The form's opening line (promptRow()): the agent's picture (Chris, 11 Dec 2026: "this is the ai icon that you choose"),
 * else the chat glyph on the brand tint, beside a warm grey bubble.
 */
export function PromptRow({ text, avatarUrl }: { text: string; avatarUrl?: string | null }) {
  const avatar = safeHttpsUrl(avatarUrl ?? '');
  return (
    <div className="prompt">
      <span className={avatar ? 'pdisc has-img' : 'pdisc'} aria-hidden="true">{avatar ? <img src={avatar} alt="" /> : <ChatIcon />}</span>
      <p>{text}</p>
    </div>
  );
}
