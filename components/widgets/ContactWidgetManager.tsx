import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ArrowLeft, Camera, Check, Code2, Copy, Loader2, Lock, Pencil, Plus, Trash2, UserRound, X } from 'lucide-react';
import { toast } from 'sonner';
import { toUploadableImage } from '../../utils/uploadFiles';
import { orderWidgets } from '../../utils/widgetListOrder';
import { widgetsAPI } from '../../services/widgetsAPI';
import type {
  ContactWidget, ContactWidgetInput, FormFieldKey, FormFieldSetting, FormFieldSettings, LeadRecipient, WidgetBubblePosition, WidgetStatus,
  WidgetGreetingPages, WidgetLauncherIcon, WidgetLauncherStyle, WidgetTeamOption,
} from '../../services/widgetsAPI';
import { useAuth } from '../../contexts/AuthContext';
import { FRONT_DESK_AVATAR } from '../../constants/brandIcons';
import { openBillingUpgrade } from '../connectors/websiteCatalogue';
import { liveToast, teamsRowActions, statusFromShowSwitch } from '../connectors/contactWidget';
import { Switch } from '../ui/switch';
import { WidgetPreview } from './WidgetPreview';
import { LauncherSettings } from './LauncherSettings';
import { launcherIconFrom, launcherStyleFrom } from './preview/frontDeskLook';
import type { WidgetPreviewValues } from './WidgetPreview';
import FrontDeskHomepagePreview from './preview/FrontDeskHomepagePreview';
import FrontDeskPreviewChat from './preview/FrontDeskPreviewChat';
import { builderAskForVisit } from './preview/previewChat';
import AllowedDomainRow from './preview/AllowedDomainRow';
import AskUsSettings from './AskUsSettings';
import { ASK_LABEL_DEFAULT, askLabelProblem, askVariantOf, type AskVariant } from './askUs';
import { defaultWidgetName } from './widgetNameDefault';
import { InstallGuide } from './InstallGuide';
import { InstallStatusLine } from './InstallStatus';
import { widgetEngagementFrom, widgetEngagementLine, widgetEngagementTitle } from './frontDeskEngagement';
import { AfterHoursSettings } from './AfterHoursSettings';
import type { AfterHoursValue } from './AfterHoursSettings';
import type { AiKnowledgeHandle, WebsiteImportState } from './AiKnowledge';
import { LeadRecipientsPanel } from './LeadRecipientsPanel';
import ContextFlowsSection from './flows/ContextFlowsSection';
import { askFlowForPage, launcherFlowForPage, type ContextFlow, type StartsFrom } from './flows/flowModel';
import { FieldError, SelectField, errorInputClass, inputClass } from './builderFields';
import {
  DEFAULT_BRAND, DEFAULT_CALLOUT, DEFAULT_WELCOME, DEFAULT_FORM_FIELD_SETTINGS, FORM_FIELD_KEYS, FORM_FIELD_LABEL_MAX, FORM_FIELD_NAMES, WELCOME_MAX, copyText,
  formCanReply, installSnippet, isContactChoice, withFormFieldChange, CONTACT_CHOICE_NOTE, isHexColor, isPlausibleDomain, normalizeDomain, resolveFormFields, safeColor,
  safeHttpsUrl, squareAvatarDataUrl,
  AI_NOTES_MAX, DEFAULT_WEEK_HOURS, weekFromApi, weekProblem, weekToApi, shownPathFromInput, shownPathsProblem, withShownPath, SHOWN_PATHS_MAX, hidePathFromInput,
  hoursOnlyFromTheme,
  hoursOnlyToSave,
  closedDatesFromApi,
  closedDatesProblem,
  closedDatesToApi,
} from './widgetHelpers';

const BRAND = '#6C60FF';
const REPLY_RULE = 'Show Mobile number or Email, so every visitor leaves a way for you to reply.';
const CALLOUT_MAX = 60;
const AGENT_MAX = 40;
const NAME_MAX = 80;

// "End the chat after" (Chris 11 Nov 2026): no message either way for this long and the chat ends.
const CHAT_TIMEOUT_OPTIONS: { minutes: number; label: string }[] = [
  { minutes: 15, label: '15 minutes' },
  { minutes: 30, label: '30 minutes' },
  { minutes: 60, label: '1 hour' },
  { minutes: 240, label: '4 hours' },
  { minutes: 1440, label: '24 hours' },
];
const DEFAULT_CHAT_TIMEOUT = 30;
// "Kiosk mode" (12 Dec 2026, off by default; Chris: keep it for a kiosk one day): on a shared screen the chat ends and
// the widget clears itself after this long untouched. Saved as the chat timeout: 2 or 5 minutes = kiosk mode.
const KIOSK_TIMEOUT = 2;
const KIOSK_TIMEOUTS = [2, 5];

const STATUS_META: Record<WidgetStatus, { label: string; dot: string; text: string }> = {
  live: { label: 'Live', dot: 'bg-green-500', text: 'text-green-700' },
  draft: { label: 'Draft', dot: 'bg-gray-400', text: 'text-gray-600' },
  paused: { label: 'Paused', dot: 'bg-amber-500', text: 'text-amber-700' },
};

// ---------------------------------------------------------------------------
// Form state <-> API
// ---------------------------------------------------------------------------

interface FormState extends AfterHoursValue {
  name: string;
  agentName: string;
  calloutText: string;
  welcomeSubtext: string;
  primaryColor: string; // '' = embed default
  logoUrl: string;
  position: WidgetBubblePosition;
  // "Front-end launcher" and "Launcher icon" (Chris 11 Dec 2026): how Front Desk shows before it is opened.
  launcherStyle: WidgetLauncherStyle;
  launcherIcon: WidgetLauncherIcon;
  greetingPages: WidgetGreetingPages; // "Initiate chat response" (Chris 12 Dec 2026)
  domains: string[];
  // "Also show on these pages" (owner decision 2026-10-15): page addresses ("/contact",
  // "/inventory/*") besides the home page, where the widget always shows.
  shownPaths: string[];
  // "Hide on these pages" (Chris 11 Nov 2026): page addresses where the widget never shows.
  hidePaths: string[];
  status: WidgetStatus;
  formFields: FormFieldSettings;
  propertyId: number | null; // the dealership whose team takes over leads; null = only the owner
  chatTimeout: number; // minutes with no message either way before the chat ends (Chris 11 Nov 2026)
  // Keys of unticked, unlocked "who gets this widget's leads" rows (spec 2026-09-30). Starts from
  // the widget's last-saved lead_recipients and is edited only by the panel's checkboxes.
  excludedRecipients: string[];
  // Ask us… on product cards (Chris, 9 Dec 2026): off by default.
  askEnabled: boolean;
  askPagesEnabled: boolean;
  askLabel: string;
  askVariant: AskVariant;
}

const emptyForm: FormState = {
  name: '',
  agentName: '',
  calloutText: '',
  welcomeSubtext: '',
  primaryColor: DEFAULT_BRAND,
  logoUrl: '',
  position: 'bottom-right',
  launcherStyle: 'circle',
  launcherIcon: 'support',
  greetingPages: 'home', // Chris 12 Dec 2026: the greeting on the home page only, unless the owner picks otherwise
  domains: [],
  shownPaths: [],
  hidePaths: [],
  status: 'draft',
  formFields: resolveFormFields(null),
  propertyId: null,
  chatTimeout: DEFAULT_CHAT_TIMEOUT,
  excludedRecipients: [],
  askEnabled: false,
  askPagesEnabled: false,
  askLabel: ASK_LABEL_DEFAULT,
  askVariant: 'button',
  hoursOn: false,
  hoursOnly: false,
  hours: DEFAULT_WEEK_HOURS,
  timezone: '',
  closedDates: [],
  // A new Front Desk starts with the AI on (Chris 28 Nov 2026: "it should always be active no matter what").
  aiEnabled: true,
  aiNotes: '',
};

// Keys of unticked, unlocked rows — undefined recipients (not yet loaded) means "don't know", not
// "nobody excluded", so callers must not treat its [] result as safe to send unless recipients
// was actually loaded (see the `withRecipients` guard in inputFromForm's call site).
function excludedKeysFrom(recipients?: LeadRecipient[]): string[] {
  return (recipients || []).filter((r) => !r.locked && !r.connected).map((r) => r.key);
}

function formFromWidget(w: ContactWidget): FormState {
  const week = weekFromApi(w.business_hours);
  return {
    name: w.name || '',
    agentName: w.agent_name || '',
    calloutText: w.callout_text || '',
    welcomeSubtext: w.welcome_subtext || '',
    primaryColor: w.theme?.primary_color || '',
    logoUrl: w.theme?.logo_url || '',
    position: w.theme?.bubble_position === 'bottom-left' ? 'bottom-left' : 'bottom-right',
    launcherStyle: launcherStyleFrom(w.theme?.launcher_style),
    launcherIcon: launcherIconFrom(w.theme?.launcher_icon),
    // Unset = home page only (Chris 12 Dec 2026); a saved 'all' stays 'all'.
    greetingPages: w.theme?.greeting_pages === 'all' || w.theme?.greeting_pages === 'off' ? w.theme.greeting_pages : 'home',
    domains: [...(w.allowed_domains || [])],
    shownPaths: [...(w.shown_paths || [])],
    hidePaths: [...(w.hide_paths || [])],
    status: w.status || 'draft',
    formFields: resolveFormFields(w.form_fields),
    propertyId: w.property_id ?? null,
    chatTimeout: [...KIOSK_TIMEOUTS, ...CHAT_TIMEOUT_OPTIONS.map((o) => o.minutes)].includes(w.chat_timeout_minutes as number) ? (w.chat_timeout_minutes as number) : DEFAULT_CHAT_TIMEOUT,
    excludedRecipients: excludedKeysFrom(w.lead_recipients),
    askEnabled: w.ask_us?.enabled === true,
    // An older API without the split: newsletters and Storeels followed the website switch.
    askPagesEnabled: typeof w.ask_us?.pages_enabled === 'boolean' ? w.ask_us.pages_enabled : w.ask_us?.enabled === true,
    askLabel: (w.ask_us?.label ?? '').trim() || ASK_LABEL_DEFAULT,
    askVariant: askVariantOf(w.ask_us?.variant),
    hoursOn: week !== null,
    hoursOnly: hoursOnlyFromTheme(w.theme),
    hours: week ?? DEFAULT_WEEK_HOURS,
    timezone: w.timezone || '',
    closedDates: closedDatesFromApi(w.closed_dates),
    aiEnabled: !!w.ai_enabled,
    aiNotes: w.faq_notes || '',
  };
}

// withTeam: only send property_id when the owner has dealerships to choose from.
// withRecipients: true only once lead_recipients has actually been loaded for this widget (the
// widget list/index response doesn't include it). Absent data must never be sent as "everyone
// ticked" — that would silently clear whatever the owner had already unticked.
// withAsk: only when the API reports ask_us (an older API has no Ask us…; a new widget gets it after its first save).
function inputFromForm(f: FormState, domains: string[], shownPaths: string[], hidePaths: string[], withTeam: boolean, withRecipients: boolean, withAsk = false): ContactWidgetInput {
  return {
    ...(withAsk ? { ask_enabled: f.askEnabled, ask_pages_enabled: f.askPagesEnabled, ask_label: f.askLabel.trim() || ASK_LABEL_DEFAULT, ask_variant: f.askVariant } : {}),
    ...(withTeam ? { property_id: f.propertyId } : {}),
    ...(withRecipients ? { excluded_recipients: f.excludedRecipients } : {}),
    name: f.name.trim(),
    status: f.status,
    agent_name: f.agentName.trim(),
    callout_text: f.calloutText.trim(),
    welcome_subtext: f.welcomeSubtext.trim(),
    theme: {
      primary_color: f.primaryColor.trim() || null,
      logo_url: f.logoUrl.trim() || null,
      bubble_position: f.position,
      hours_only: hoursOnlyToSave(f.hoursOn, f.hoursOnly, f.closedDates.length > 0),
      launcher_style: f.launcherStyle,
      launcher_icon: f.launcherIcon,
      greeting_pages: f.greetingPages,
    },
    allowed_domains: domains,
    shown_paths: shownPaths,
    hide_paths: hidePaths,
    form_fields: Object.fromEntries(FORM_FIELD_KEYS.map((k) => [k, { ...f.formFields[k], label: f.formFields[k].label.trim() }])),
    // AI assistant + business hours (spec 2026-09-29 part 2 §2). The AI answers at any hour; hours only tell visitors when the team is in.
    business_hours: f.hoursOn ? weekToApi(f.hours) : null,
    timezone: f.timezone || null,
    closed_dates: closedDatesToApi(f.closedDates),
    faq_notes: f.aiNotes.trim() || null,
    ai_enabled: f.aiEnabled,
    chat_timeout_minutes: f.chatTimeout,
  };
}

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

function StatusBadge({ status }: { status: WidgetStatus }) {
  const meta = STATUS_META[status] || STATUS_META.draft;
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-semibold ${meta.text}`}>
      <span className={`w-2.5 h-2.5 rounded-full ${meta.dot}`} aria-hidden="true" />
      {meta.label}
    </span>
  );
}

function InstallSnippetBox({ widgetId, onOpenGuide }: { widgetId: string; onOpenGuide: () => void }) {
  const snippet = installSnippet(widgetId);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    const ok = await copyText(snippet);
    if (ok) {
      setCopied(true);
      toast.success('Install code copied');
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      toast.error('Could not copy. Select the code and copy it manually.');
    }
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
      <h3 className="text-sm font-bold text-gray-900">Install on your website</h3>
      <p className="text-xs text-gray-600 mt-1">
        Paste this before the closing <span className="font-mono">&lt;/body&gt;</span> tag on every page where you want the widget to appear.
      </p>
      <pre
        className="mt-3 bg-white border border-gray-200 rounded-lg px-3 py-2.5 font-mono text-[12px] text-gray-800 overflow-x-auto whitespace-pre-wrap break-all select-all"
        aria-label="Install code"
      >
        {snippet}
      </pre>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white transition-colors hover:opacity-90"
          style={{ background: BRAND }}
        >
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          {copied ? 'Copied' : 'Copy install code'}
        </button>
        <button
          type="button"
          onClick={onOpenGuide}
          className="text-sm font-semibold text-[#4a40d4] hover:underline"
        >
          Step-by-step install instructions
        </button>
      </div>
      <p className="text-xs text-gray-500 mt-3">
        The widget only shows on your site when its status is Live.
      </p>
    </div>
  );
}

// FieldError, SelectField, inputClass and errorInputClass live in ./builderFields (shared with AfterHoursSettings).

// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------

function WidgetBuilder({
  widget,
  onBack,
  onSaved,
  onStatusChanged,
  onCreatedInPlace,
  onDeleted,
  onDirtyChange,
  onOpenGuide,
  onPreviewChange,
  teamOptions,
  propertyId,
  propertyName,
  propertyLogo,
}: {
  teamOptions: WidgetTeamOption[];
  widget: ContactWidget | null; // null = creating
  onBack: () => void;
  onSaved: (w: ContactWidget, created: boolean) => void;
  /** The Show on site switch saved a new status (the builder stays open). */
  onStatusChanged?: (w: ContactWidget) => void;
  // A new widget saved without leaving the builder (first file upload / website import during setup).
  onCreatedInPlace: (w: ContactWidget) => void;
  onDeleted: (id: string) => void;
  onDirtyChange: (dirty: boolean) => void;
  onOpenGuide: (w: ContactWidget) => void;
  // The homepage preview is open (the modal goes full screen around it, as in the prototype).
  onPreviewChange?: (open: boolean) => void;
  propertyId?: number;
  propertyName?: string;
  propertyLogo?: string | null;
}) {
  const uid = useId();
  const [saved, setSaved] = useState<ContactWidget | null>(widget);
  const { user } = useAuth();
  // A new widget starts on the owner's only dealership (the server does the same), named after its business
  // ("Front Desk - KHB Electric", Chris 11 Dec 2026) so nobody has to type a name.
  const baseline = useMemo(() => {
    if (saved) return formFromWidget(saved);
    const startProperty = propertyId ?? (teamOptions.length === 1 ? teamOptions[0].id : null);
    const business = teamOptions.find((t) => t.id === startProperty)?.name ?? propertyName ?? user?.name;
    return { ...emptyForm, propertyId: startProperty, name: defaultWidgetName(business) };
  }, [saved, teamOptions, propertyId, propertyName, user?.name]);
  const [form, setForm] = useState<FormState>(baseline);
  const [domainInput, setDomainInput] = useState('');
  // Homepage preview (D16): the domain being previewed replaces the editor; the editor stays mounted (hidden) so
  // nothing unsaved is lost, and Back returns focus to that row's Preview button.
  const [previewDomain, setPreviewDomain] = useState<string | null>(null);
  const lastPreviewRef = useRef<string | null>(null);
  // The builder's Preview of an Ask us flow: the preview opens as if Ask us… was tapped (no product named).
  const [previewAsk, setPreviewAsk] = useState<{ name: string; nonce: number } | null>(null);
  // The builder's Preview of a website button flow (31 Dec 2026): the preview opens as if its button was clicked.
  const [previewLink, setPreviewLink] = useState<{ flowId: number; nonce: number } | null>(null);
  const closePreview = useCallback(() => { setPreviewDomain(null); setPreviewAsk(null); setPreviewLink(null); }, []);
  // Context flows in the preview (Chris, 9 Dec 2026: show prospects the flow working): the saved flows, the page the
  // preview opens on, and the shown flows' pages for its address bar.
  const [savedFlows, setSavedFlows] = useState<ContextFlow[]>([]);
  const [previewPath, setPreviewPath] = useState('/');
  // Launcher flows pop up on their pages; Ask us flows run on an Ask us… tap (29 Dec 2026). Each only for its own starting point.
  const flowPages = Array.from(new Set(savedFlows.filter((f) => f.is_enabled).flatMap((f) => f.trigger_pages ?? [])));
  const flowForPage = (path: string) => launcherFlowForPage(savedFlows, path);
  const previewFlowPage = useCallback((path: string, from: StartsFrom = 'launcher', flowId?: number) => {
    if (!form.domains[0]) return;
    setPreviewAsk(from === 'ask' ? { name: '', nonce: Date.now() } : null);
    setPreviewLink(from === 'link' && flowId ? { flowId, nonce: Date.now() } : null);
    setPreviewPath(path);
    setPreviewDomain(form.domains[0]);
  }, [form.domains]);
  useEffect(() => {
    onPreviewChange?.(!!previewDomain);
    if (previewDomain) {
      lastPreviewRef.current = previewDomain;
    } else if (lastPreviewRef.current) {
      const back = lastPreviewRef.current;
      lastPreviewRef.current = null;
      Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-preview-domain]'))
        .find((b) => b.dataset.previewDomain === back)?.focus();
    }
  }, [previewDomain, onPreviewChange]);
  useEffect(() => () => onPreviewChange?.(false), [onPreviewChange]);
  const [domainError, setDomainError] = useState('');
  const [pageInput, setPageInput] = useState('');
  const [pageError, setPageError] = useState('');
  const [hideInput, setHideInput] = useState('');
  const [hideError, setHideError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [previewMode, setPreviewMode] = useState<'closed' | 'open'>('open');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInput = useRef<HTMLInputElement>(null);

  // The widget list/builder-open object comes from the index endpoint, which doesn't include
  // lead_recipients (it's per-widget: show/update only). Fetch the full widget once so the panel
  // has real data and excluded_recipients is never computed from an empty/missing list — see
  // widgetsAPI.get usage in InstallGuide.tsx for the same "list is thin, fetch the full one" shape.
  const [recipientsLoading, setRecipientsLoading] = useState(!!widget);
  const [recipientsError, setRecipientsError] = useState(false);
  // Guards the fetch-resolution handler from clobbering a tick/untick the user made in the brief
  // window before the GET resolved.
  const recipientsEditedRef = useRef(false);
  // Set once a save succeeds; the opening GET is then older than what the save returned.
  const savedSinceOpenRef = useRef(false);
  // First setup (Chris 28 Nov 2026): uploading a file or importing the website saves a new widget
  // first and the builder stays open. The id is kept in a ref too so a second upload in the same
  // tick can't create a second widget, and the later "Save changes" still counts as the create.
  const savedIdRef = useRef<string | null>(widget?.id ?? null);
  const createdHereRef = useRef(false);
  const creatingRef = useRef<Promise<ContactWidget | null> | null>(null);
  // "Import your website" alert at the top (Chris 9 Dec 2026: "they need to do this for Front Desk to work
  // properly so we need the alert in their face"). AiKnowledge, at the bottom, owns the import and reports here.
  const knowledgeRef = useRef<AiKnowledgeHandle>(null);
  const [websiteImport, setWebsiteImport] = useState<WebsiteImportState>({ needed: false, busy: false });

  const onAvatarPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = ''; // allow picking the same file again
    const file = await toUploadableImage(picked, (m) => toast.error(m)); // HEIC → JPEG (Chris 19 Nov 2026)
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Choose a JPG, PNG or WebP image.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      toast.error('That image is too large. Choose one under 15 MB.');
      return;
    }
    setUploadingAvatar(true);
    try {
      const res = await widgetsAPI.uploadAvatar(await squareAvatarDataUrl(file));
      if (res.ok && res.data?.url) {
        set('logoUrl', res.data.url);
      } else {
        toast.error(res.error || 'Could not upload the avatar.');
      }
    } catch {
      toast.error('Could not read that image. Try another one.');
    } finally {
      setUploadingAvatar(false);
    }
  };
  // The preview shows you as the online team member only with your own photo (Chris, 12 Dec 2026: an initials disc
  // like "KI" read as a stranger); visitors see whoever is really online.
  const previewOnline = useMemo(() => {
    const photo = safeHttpsUrl(user?.avatar || '');
    if (!photo) return [];
    const words = (user?.name || 'You').trim().split(/\s+/).filter(Boolean);
    const initials = ((words[0]?.[0] || 'Y') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
    return [{ name: words[0] || 'You', initials, color: user?.profile_color || '#6C60FF', avatarUrl: photo }];
  }, [user]);

  const dirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(baseline) || domainInput.trim() !== '' || pageInput.trim() !== '' || hideInput.trim() !== '',
    [form, baseline, domainInput, pageInput, hideInput],
  );
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => {
      const map: Record<string, string> = {
        name: 'name', agentName: 'agent_name', calloutText: 'callout_text', welcomeSubtext: 'welcome_subtext',
        primaryColor: 'theme.primary_color', logoUrl: 'theme.logo_url', position: 'theme.bubble_position',
        launcherStyle: 'theme.launcher_style', launcherIcon: 'theme.launcher_icon', greetingPages: 'theme.greeting_pages',
        domains: 'allowed_domains', shownPaths: 'shown_paths', hidePaths: 'hide_paths', status: 'status', formFields: 'form_fields', propertyId: 'property_id',
        excludedRecipients: 'excluded_recipients', chatTimeout: 'chat_timeout_minutes',
        askEnabled: 'ask_enabled', askPagesEnabled: 'ask_pages_enabled', askLabel: 'ask_label', askVariant: 'ask_variant',
        hoursOn: 'business_hours', hoursOnly: 'theme.hours_only', hours: 'business_hours', timezone: 'timezone', aiEnabled: 'ai_enabled', aiNotes: 'faq_notes',
        closedDates: 'closed_dates',
      };
      if (!e[map[key]]) return e;
      const { [map[key]]: _drop, ...rest } = e;
      return rest;
    });
  };

  useEffect(() => {
    if (!widget) return;
    let cancelled = false;
    (async () => {
      const res = await widgetsAPI.get(widget.id);
      if (cancelled) return;
      setRecipientsLoading(false);
      if (!res.ok || !res.data) {
        setRecipientsError(true);
        return;
      }
      // A save that landed first already brought fresher recipients; this older read would revert them.
      if (savedSinceOpenRef.current) return;
      const recipients = res.data.lead_recipients;
      setSaved((prev) => (prev ? { ...prev, lead_recipients: recipients, ask_us: res.data?.ask_us ?? prev.ask_us } : res.data));
      if (!recipientsEditedRef.current) set('excludedRecipients', excludedKeysFrom(recipients));
    })();
    return () => { cancelled = true; };
    // Runs once: this builder instance is remounted (fresh `key`) whenever a different widget opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Returns the domain list including anything typed but not yet added; null if the pending text is invalid.
  const addDomain = (raw: string, current: string[]): string[] | null => {
    const domain = normalizeDomain(raw);
    if (!domain) return current;
    if (!isPlausibleDomain(domain)) {
      setDomainError(`"${raw.trim()}" doesn't look like a domain. Use something like example.com.`);
      return null;
    }
    setDomainError('');
    return current.includes(domain) ? current : [...current, domain];
  };

  const commitDomain = () => {
    const next = addDomain(domainInput, form.domains);
    if (next === null) return;
    set('domains', next);
    setDomainInput('');
  };

  // Returns the page list including anything typed but not yet added; null if the pending text can't be added.
  const addPage = (raw: string, current: string[], domains: string[]): string[] | null => {
    if (!raw.trim()) return current;
    const result = shownPathFromInput(raw, domains);
    if (result.error !== undefined) {
      setPageError(result.error);
      return null;
    }
    const next = withShownPath(current, result.path);
    if (next.length > SHOWN_PATHS_MAX) {
      setPageError(`You can list up to ${SHOWN_PATHS_MAX} pages.`);
      return null;
    }
    setPageError('');
    return next;
  };

  // A pasted link is checked against the domains above, including one typed there but not yet added.
  const domainsForPages = (): string[] => {
    const pending = normalizeDomain(domainInput);
    return pending && isPlausibleDomain(pending) && !form.domains.includes(pending) ? [...form.domains, pending] : form.domains;
  };

  const commitPage = () => {
    const next = addPage(pageInput, form.shownPaths, domainsForPages());
    if (next === null) return;
    set('shownPaths', next);
    setPageInput('');
  };

  // Same as addPage, for "Hide on these pages" (the home page may be listed here).
  const addHide = (raw: string, current: string[], domains: string[]): string[] | null => {
    if (!raw.trim()) return current;
    const result = hidePathFromInput(raw, domains);
    if (result.error !== undefined) {
      setHideError(result.error);
      return null;
    }
    const next = withShownPath(current, result.path);
    if (next.length > SHOWN_PATHS_MAX) {
      setHideError(`You can list up to ${SHOWN_PATHS_MAX} pages.`);
      return null;
    }
    setHideError('');
    return next;
  };

  const commitHide = () => {
    const next = addHide(hideInput, form.hidePaths, domainsForPages());
    if (next === null) return;
    set('hidePaths', next);
    setHideInput('');
  };

  const validate = (shownPaths: string[]): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!form.name.trim()) e.name = 'Give the widget a name.';
    if (form.primaryColor.trim() && !isHexColor(form.primaryColor)) e['theme.primary_color'] = 'Use a hex color like #2f5fac.';
    if (form.logoUrl.trim()) {
      try {
        if (new URL(form.logoUrl.trim()).protocol !== 'https:') e['theme.logo_url'] = 'The avatar link must start with https://';
      } catch {
        e['theme.logo_url'] = 'Enter a full URL starting with https://';
      }
    }
    if (form.welcomeSubtext.length > WELCOME_MAX) e.welcome_subtext = `Keep this under ${WELCOME_MAX} characters.`;
    if (!formCanReply(form.formFields)) e.form_fields = REPLY_RULE;
    if (form.hoursOn) {
      const hoursProblem = weekProblem(form.hours);
      if (hoursProblem) e.business_hours = hoursProblem;
      if (!form.timezone) e.timezone = 'Choose the timezone your business hours are in.';
    }
    const closedProblem = closedDatesProblem(form.closedDates);
    if (closedProblem) e.closed_dates = closedProblem;
    if (form.closedDates.length > 0 && !form.timezone && !e.timezone) e.timezone = 'Choose the timezone your closed dates are in.';
    const pagesProblem = shownPathsProblem(shownPaths);
    if (pagesProblem) e.shown_paths = pagesProblem;
    if (form.aiNotes.length > AI_NOTES_MAX) e.faq_notes = 'Notes for the AI can be up to 2,000 characters.';
    if (saved?.ask_us && form.askEnabled) {
      const askProblem = askLabelProblem(form.askLabel);
      if (askProblem) e.ask_label = askProblem;
    }
    return e;
  };

  // Validates and saves (create or update). Resolves with the saved widget, or null when nothing
  // was saved (invalid form, API error — both already shown) or a save is already running.
  const persist = async (): Promise<{ widget: ContactWidget; created: boolean } | null> => {
    if (saving) return null;
    const domains = addDomain(domainInput, form.domains);
    if (domains === null) return null;
    const shownPaths = addPage(pageInput, form.shownPaths, domains);
    if (shownPaths === null) return null;
    const hidePaths = addHide(hideInput, form.hidePaths, domains);
    if (hidePaths === null) return null;
    const clientErrors = validate(shownPaths);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length) {
      toast.error('Please fix the highlighted fields.');
      return null;
    }

    setSaving(true);
    const existingId = saved?.id ?? savedIdRef.current;
    const payload = inputFromForm(form, domains, shownPaths, hidePaths, propertyId != null || teamOptions.length > 0, !!saved?.lead_recipients, !!saved?.ask_us);
    const res = existingId ? await widgetsAPI.update(existingId, payload) : await widgetsAPI.create(payload);
    setSaving(false);

    if (!res.ok || !res.data) {
      setErrors(res.fieldErrors);
      if (res.fieldErrors.allowed_domains) setDomainError(res.fieldErrors.allowed_domains);
      toast.error(res.error || 'Could not save the widget.');
      return null;
    }

    const created = !existingId;
    savedSinceOpenRef.current = true;
    savedIdRef.current = res.data.id;
    setSaved(res.data);
    setForm(formFromWidget(res.data));
    setDomainInput('');
    setDomainError('');
    setPageInput('');
    setPageError('');
    setHideInput('');
    setHideError('');
    setErrors({});
    return { widget: res.data, created };
  };

  const save = async () => {
    const result = await persist();
    if (!result) return;
    // Any successful save sends the manager back to the list (this builder unmounts). A new widget
    // gets its own toast there (also when the first upload/import already created it); an update keeps this one.
    const created = result.created || createdHereRef.current;
    onSaved(result.widget, created);
    if (!created) toast.success('Widget saved');
  };

  // AiKnowledge during first setup: save the new widget (once — concurrent callers share the same
  // save) and stay in the builder, now editing it. Resolves with its id, or null if it wasn't saved.
  const ensureSavedForKnowledge = async (): Promise<string | null> => {
    if (savedIdRef.current) return savedIdRef.current;
    if (!creatingRef.current) {
      creatingRef.current = persist()
        .then((result) => {
          if (!result) return null;
          if (result.created) {
            createdHereRef.current = true;
            onCreatedInPlace(result.widget);
          }
          return result.widget;
        })
        .finally(() => { creatingRef.current = null; });
    }
    const w = await creatingRef.current;
    // The name is the one required field and sits at the top, far from this section: take the owner to it.
    if (!w && !form.name.trim()) document.getElementById(id('name'))?.focus();
    return w?.id ?? null;
  };

  // Show on site (Chris, 2 Dec 2026): hide a widget from the website without deleting it, and show it again. A saved
  // widget saves at once (PATCH {status} alone, so other unsaved edits stay unsaved); a new one just sets the form.
  const [statusBusy, setStatusBusy] = useState(false);
  const onShowSwitch = async (on: boolean) => {
    const next = statusFromShowSwitch(on, !saved);
    if (!saved) {
      set('status', next);
      return;
    }
    if (statusBusy) return;
    setStatusBusy(true);
    const res = await widgetsAPI.update(saved.id, { status: next });
    setStatusBusy(false);
    if (!res.ok || !res.data) {
      toast.error(res.error || 'Could not change the widget.');
      return;
    }
    const status = res.data.status;
    setSaved((prev) => (prev ? { ...prev, status } : prev));
    setForm((f) => ({ ...f, status }));
    onStatusChanged?.({ ...saved, status });
    // "again" only when it really was Live before (a Draft going Live for the first time is just "Live").
    toast.success(liveToast(status, saved.status));
  };

  const remove = async () => {
    if (!saved || deleting) return;
    setDeleting(true);
    const res = await widgetsAPI.remove(saved.id);
    setDeleting(false);
    if (!res.ok) {
      toast.error(res.error || 'Could not delete the widget.');
      setConfirmingDelete(false);
      return;
    }
    toast.success('Widget deleted');
    onDeleted(saved.id);
  };

  const onDomainKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      commitDomain();
    } else if (e.key === 'Backspace' && !domainInput && form.domains.length) {
      set('domains', form.domains.slice(0, -1));
    }
  };

  const onPageKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    // Enter only: commas can be part of a page address.
    if (e.key === 'Enter') {
      e.preventDefault();
      commitPage();
    } else if (e.key === 'Backspace' && !pageInput && form.shownPaths.length) {
      set('shownPaths', form.shownPaths.slice(0, -1));
    }
  };

  const onHideKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitHide();
    } else if (e.key === 'Backspace' && !hideInput && form.hidePaths.length) {
      set('hidePaths', form.hidePaths.slice(0, -1));
    }
  };

  const setField = (key: FormFieldKey, patch: Partial<FormFieldSetting>) => {
    set('formFields', withFormFieldChange(form.formFields, key, patch));
  };
  // Both shown: visitors pick one, so neither has its own Required box. One shown: it is always required.
  const contactChoice = isContactChoice(form.formFields);
  const formFieldsError = errors.form_fields
    || Object.entries(errors).find(([k]) => k.startsWith('form_fields.'))?.[1];

  const setAfterHours = (patch: Partial<AfterHoursValue>) => {
    (Object.keys(patch) as (keyof AfterHoursValue)[]).forEach((key) => set(key, patch[key] as FormState[typeof key]));
  };

  // connected=true (ticked) drops the key from the excluded list; connected=false (unticked) adds it.
  const toggleRecipient = (key: string, connected: boolean) => {
    recipientsEditedRef.current = true;
    set(
      'excludedRecipients',
      connected
        ? form.excludedRecipients.filter((k) => k !== key)
        : form.excludedRecipients.includes(key) ? form.excludedRecipients : [...form.excludedRecipients, key],
    );
  };

  // "Invite admin" leaves the builder for the Users tab; gate it behind the same unsaved-changes
  // confirmation as every other way out of this form (Back, delete, closing the modal).
  const inviteAdmin = () => {
    if (dirty && !window.confirm('You have unsaved changes. Discard them?')) return;
    window.dispatchEvent(new CustomEvent('app-navigate', { detail: 'users' }));
  };

  const busy = saving || deleting;
  const liveWithoutDomain = form.status === 'live' && form.domains.length === 0 && !domainInput.trim();
  const id = (name: string) => `${uid}-${name}`;

  const look: WidgetPreviewValues = {
    agentName: form.agentName,
    calloutText: form.calloutText,
    welcomeSubtext: form.welcomeSubtext,
    primaryColor: form.primaryColor,
    logoUrl: form.logoUrl,
    position: form.position,
    launcherStyle: form.launcherStyle,
    launcherIcon: form.launcherIcon,
    greetingPages: form.greetingPages,
    formFields: form.formFields,
    online: previewOnline,
    assistant: form.aiEnabled, // the AI answers: its disc ends the stack, as on the live widget
    // Same as the server: the widget's dealership, else the owner's name.
    businessName: teamOptions.find((t) => t.id === form.propertyId)?.name ?? propertyName ?? user?.name,
    // The square tile (Chris 15 Dec 2026): the account's own avatar, as the server sends it (Widget::businessLogo):
    // the property's image, else the owner's photo. Never the agent photo, which is the AI's round face.
    businessLogo: safeHttpsUrl(propertyLogo || '') || safeHttpsUrl(user?.avatar || '') || '',
  };

  return (
    <>
    {previewDomain && (
      <FrontDeskHomepagePreview
        domain={previewDomain}
        look={look}
        publicId={saved?.id ?? null}
        onBack={closePreview}
        pages={flowPages}
        initialPath={previewPath}
        renderChat={(slot) => {
          const link = builderAskForVisit(previewLink, slot.visit);
          return <FrontDeskPreviewChat key={`${slot.path} ${slot.visit}`} {...slot} pageFlow={flowForPage(slot.path)} askFlow={askFlowForPage(savedFlows, slot.path)} ask={builderAskForVisit(previewAsk, slot.visit)}
            linkFlow={link ? savedFlows.find((f) => f.id === link.flowId && f.is_enabled) ?? null : null} link={link} />;
        }}
      />
    )}
    <div className={previewDomain ? 'hidden' : 'flex flex-col flex-1 min-h-0'}>
      {/* Builder header */}
      <div className="flex items-center gap-3 px-6 py-3 border-b border-gray-100 flex-wrap">
        <button
          type="button"
          onClick={onBack}
          disabled={busy}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-gray-900 disabled:opacity-50"
        >
          <ArrowLeft className="w-4 h-4" /> All widgets
        </button>
        <span className="text-gray-300" aria-hidden="true">/</span>
        <span className="text-sm font-semibold text-gray-900 truncate max-w-[16rem]">
          {saved ? saved.name : 'New widget'}
        </span>
        {saved && <StatusBadge status={saved.status} />}
        <div className="ml-auto flex items-center gap-2">
          <label className="inline-flex items-center gap-2 px-2 py-2 text-sm font-medium text-gray-700">
            {statusBusy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <Switch
              checked={form.status === 'live'}
              onCheckedChange={(v) => void onShowSwitch(v)}
              disabled={statusBusy || busy}
              aria-describedby={id('show-help')}
            />
            Visible
            <span id={id('show-help')} className="sr-only">Off hides the widget from your website and keeps its settings.</span>
          </label>
          <button
            type="button"
            onClick={save}
            disabled={busy}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold text-white transition-colors hover:opacity-90 disabled:opacity-60"
            style={{ background: BRAND }}
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {saved ? 'Save changes' : 'Save widget'}
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] gap-8 p-6">
          {websiteImport.needed && (
            <div role="status" data-testid="website-import-alert" className="lg:col-span-2 rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-amber-500 flex-shrink-0" aria-hidden="true" />
              <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-amber-900">Import your website</p>
                  <p className="text-sm text-amber-900">Front Desk needs it to answer questions.</p>
                </div>
                <button
                  type="button"
                  onClick={() => knowledgeRef.current?.importWebsite()}
                  disabled={websiteImport.busy}
                  // Secondary button in the alert's own colours (Chris 9 Dec 2026: "we are over using purple").
                  className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:opacity-60 flex-shrink-0"
                >
                  {websiteImport.busy && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                  {websiteImport.busy ? 'Importing…' : 'Import now'}
                </button>
              </div>
            </div>
          )}
          {/* Form column */}
          <form
            className="space-y-5 min-w-0"
            onSubmit={(e) => { e.preventDefault(); void save(); }}
            noValidate
          >
            <div>
              <label htmlFor={id('name')} className="block text-sm font-medium text-gray-800 mb-1.5">
                Widget name<span className="text-red-500">*</span>
              </label>
              <input
                id={id('name')}
                type="text"
                value={form.name}
                maxLength={NAME_MAX}
                onChange={(e) => set('name', e.target.value)}
                placeholder="Homepage widget"
                aria-invalid={!!errors.name}
                aria-describedby={errors.name ? id('name-err') : id('name-help')}
                className={inputClass + (errors.name ? errorInputClass : '')}
              />
              <p id={id('name-help')} className="text-xs text-gray-400 mt-1">Only you see this. It helps you tell widgets apart.</p>
              <FieldError id={id('name-err')} message={errors.name} />
            </div>

            {/* Agent name and photo together — upload only; a default avatar shows until one is added. */}
            <div>
              <label htmlFor={id('agent')} className="block text-sm font-medium text-gray-800 mb-1.5">Agent name and photo</label>
              <div className="flex items-start gap-4">
                <button
                  type="button"
                  onClick={() => avatarInput.current?.click()}
                  disabled={uploadingAvatar}
                  aria-label={form.logoUrl ? 'Change agent photo' : 'Upload agent photo'}
                  title={form.logoUrl ? 'Change photo' : 'Upload photo'}
                  className="relative w-14 h-14 shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6C60FF] focus-visible:ring-offset-2 disabled:opacity-70"
                >
                  {safeHttpsUrl(form.logoUrl) ? (
                    <img src={safeHttpsUrl(form.logoUrl)!} alt="Agent avatar" className="w-14 h-14 rounded-full object-cover border border-gray-200 bg-white" />
                  ) : (
                    <span className="w-14 h-14 rounded-full bg-gray-100 border border-gray-200 flex items-center justify-center" aria-label="Default avatar">
                      <UserRound className="w-7 h-7 text-gray-400" aria-hidden="true" />
                    </span>
                  )}
                  <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full text-white flex items-center justify-center ring-2 ring-white" style={{ background: BRAND }} aria-hidden="true">
                    {uploadingAvatar ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                  </span>
                </button>
                <div className="flex-1 min-w-0">
                  <input
                    id={id('agent')}
                    type="text"
                    value={form.agentName}
                    maxLength={AGENT_MAX}
                    onChange={(e) => set('agentName', e.target.value)}
                    onFocus={() => setPreviewMode('open')}
                    placeholder="Sarah"
                    aria-invalid={!!errors.agent_name}
                    aria-describedby={errors.agent_name ? id('agent-err') : id('avatar-help')}
                    className={inputClass + (errors.agent_name ? errorInputClass : '')}
                  />
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5">
                    <button
                      type="button"
                      onClick={() => avatarInput.current?.click()}
                      disabled={uploadingAvatar}
                      className="text-sm font-semibold hover:underline disabled:opacity-60"
                      style={{ color: '#5A4FE5' }}
                    >
                      {uploadingAvatar ? 'Uploading…' : form.logoUrl ? 'Change photo' : 'Upload photo'}
                    </button>
                    {form.logoUrl && !uploadingAvatar && (
                      <button type="button" onClick={() => set('logoUrl', '')} className="text-sm font-medium text-gray-500 hover:text-gray-800 hover:underline">
                        Remove photo
                      </button>
                    )}
                    <span id={id('avatar-help')} className="text-xs text-gray-400">JPG, PNG or WebP. A default avatar shows until you add one.</span>
                  </div>
                  <FieldError id={id('agent-err')} message={errors.agent_name} />
                  <FieldError id={id('logo-err')} message={errors['theme.logo_url']} />
                </div>
                <input ref={avatarInput} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" hidden onChange={onAvatarPicked} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label htmlFor={id('callout')} className="block text-sm font-medium text-gray-800 mb-1.5">Callout text</label>
                <input
                  id={id('callout')}
                  type="text"
                  value={form.calloutText}
                  maxLength={CALLOUT_MAX}
                  onChange={(e) => set('calloutText', e.target.value)}
                  onFocus={() => setPreviewMode('closed')}
                  placeholder={DEFAULT_CALLOUT}
                  aria-invalid={!!errors.callout_text}
                  aria-describedby={errors.callout_text ? id('callout-err') : id('callout-count')}
                  className={inputClass + (errors.callout_text ? errorInputClass : '')}
                />
                <div className="flex justify-between mt-1">
                  <p className="text-xs text-gray-400">The headline on the card above the chat button.</p>
                  <span id={id('callout-count')} className="text-xs text-gray-400">{form.calloutText.length}/{CALLOUT_MAX}</span>
                </div>
                <FieldError id={id('callout-err')} message={errors.callout_text} />
              </div>
            </div>

            <div>
              <label htmlFor={id('welcome')} className="block text-sm font-medium text-gray-800 mb-1.5">Welcome sub-text</label>
              <textarea
                id={id('welcome')}
                value={form.welcomeSubtext}
                maxLength={WELCOME_MAX}
                rows={4}
                onChange={(e) => set('welcomeSubtext', e.target.value)}
                onFocus={() => setPreviewMode('open')}
                placeholder={DEFAULT_WELCOME}
                aria-invalid={!!errors.welcome_subtext}
                aria-describedby={errors.welcome_subtext ? id('welcome-err') : id('welcome-count')}
                className={inputClass + ' resize-y' + (errors.welcome_subtext ? errorInputClass : '')}
              />
              <div className="flex justify-end mt-1">
                <span id={id('welcome-count')} className="text-xs text-gray-400">{form.welcomeSubtext.length}/{WELCOME_MAX}</span>
              </div>
              <FieldError id={id('welcome-err')} message={errors.welcome_subtext} />
            </div>

            <fieldset onFocus={() => setPreviewMode('open')}>
              <legend className="block text-sm font-medium text-gray-800 mb-1">Form fields</legend>
              <p className="text-xs text-gray-400 mb-2">
                Choose what visitors fill in and rename any label. Show Mobile number, Email or both so you can always reply.
              </p>
              <div className="rounded-xl border border-gray-200 divide-y divide-gray-100">
                <div className="hidden sm:grid grid-cols-[7.5rem_minmax(0,1fr)_10rem] gap-3 px-3 py-2 text-xs font-semibold text-gray-500">
                  <span>Field</span>
                  <span>Label visitors see</span>
                  <span className="grid grid-cols-2 text-center"><span>Show</span><span>Required</span></span>
                </div>
                {FORM_FIELD_KEYS.map((key) => {
                  const f = form.formFields[key];
                  const name = FORM_FIELD_NAMES[key];
                  const isContact = key === 'mobile' || key === 'email';
                  const choiceRow = isContact && contactChoice;
                  // The only contact field shown: required, and it can't be unticked.
                  const lockedRequired = isContact && f.show && !contactChoice;
                  return (
                    <div key={key} className="grid grid-cols-[7.5rem_minmax(0,1fr)] sm:grid-cols-[7.5rem_minmax(0,1fr)_10rem] gap-x-3 gap-y-2 items-center px-3 py-2.5">
                      <span className={`text-sm font-medium ${f.show ? 'text-gray-900' : 'text-gray-400'}`}>{name}</span>
                      <input
                        type="text"
                        value={f.label}
                        maxLength={FORM_FIELD_LABEL_MAX}
                        disabled={!f.show}
                        onChange={(e) => setField(key, { label: e.target.value })}
                        placeholder={DEFAULT_FORM_FIELD_SETTINGS[key].label}
                        aria-label={`${name}: label visitors see`}
                        className={inputClass + ' !py-1.5 disabled:opacity-50'}
                      />
                      <div className="col-span-2 sm:col-span-1 flex gap-5 sm:grid sm:grid-cols-2 sm:gap-0">
                        <label className="inline-flex items-center gap-1.5 text-sm text-gray-700 sm:justify-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={f.show}
                            onChange={(e) => setField(key, { show: e.target.checked })}
                            aria-label={`Show ${name}`}
                            className="w-4 h-4 accent-[#6C60FF]"
                          />
                          <span className="sm:sr-only">Show</span>
                        </label>
                        {choiceRow ? (
                          <span className="inline-flex items-center text-xs text-gray-400 sm:justify-center" title={CONTACT_CHOICE_NOTE}>
                            Visitor picks
                          </span>
                        ) : (
                          <label
                            className={`inline-flex items-center gap-1.5 text-sm sm:justify-center ${f.show && !lockedRequired ? 'text-gray-700 cursor-pointer' : 'text-gray-300'}`}
                            title={lockedRequired ? 'Required: it is the only way to reply' : undefined}
                          >
                            <input
                              type="checkbox"
                              checked={f.required}
                              disabled={!f.show || lockedRequired}
                              onChange={(e) => setField(key, { required: e.target.checked })}
                              aria-label={lockedRequired ? `${name} required (the only way to reply)` : `${name} required`}
                              className="w-4 h-4 accent-[#6C60FF] disabled:opacity-40"
                            />
                            <span className="sm:sr-only">Required</span>
                          </label>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              {contactChoice && (
                <p className="text-xs text-gray-500 mt-1.5">{CONTACT_CHOICE_NOTE}</p>
              )}
              {!formCanReply(form.formFields) && !formFieldsError && (
                <p className="text-xs text-amber-700 mt-1">{REPLY_RULE}</p>
              )}
              <FieldError id={id('fields-err')} message={formFieldsError} />
            </fieldset>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label htmlFor={id('color-hex')} className="block text-sm font-medium text-gray-800 mb-1.5">Brand color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Pick brand color"
                    value={safeColor(form.primaryColor)}
                    onChange={(e) => set('primaryColor', e.target.value)}
                    className="h-10 w-12 rounded-lg border border-gray-200 bg-white p-1 cursor-pointer"
                  />
                  <input
                    id={id('color-hex')}
                    type="text"
                    value={form.primaryColor}
                    maxLength={7}
                    onChange={(e) => set('primaryColor', e.target.value)}
                    placeholder={DEFAULT_BRAND}
                    spellCheck={false}
                    aria-invalid={!!errors['theme.primary_color']}
                    aria-describedby={errors['theme.primary_color'] ? id('color-err') : undefined}
                    className={inputClass + ' font-mono' + (errors['theme.primary_color'] ? errorInputClass : '')}
                  />
                </div>
                <FieldError id={id('color-err')} message={errors['theme.primary_color']} />
              </div>

              <fieldset>
                <legend className="block text-sm font-medium text-gray-800 mb-1.5">Position</legend>
                <div className="flex gap-4 pt-2">
                  {([['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right']] as const).map(([value, label]) => (
                    <label key={value} className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                      <input
                        type="radio"
                        name={id('position')}
                        value={value}
                        checked={form.position === value}
                        onChange={() => set('position', value)}
                        className="accent-[#6C60FF]"
                      />
                      {label}
                    </label>
                  ))}
                </div>
                <FieldError id={id('position-err')} message={errors['theme.bubble_position']} />
              </fieldset>
            </div>

            <div>
              <LauncherSettings
                idPrefix={id('launcher')}
                style={form.launcherStyle}
                icon={form.launcherIcon}
                position={form.position}
                brand={form.primaryColor}
                onStyle={(v) => set('launcherStyle', v)}
                onIcon={(v) => set('launcherIcon', v)}
                greeting={form.greetingPages}
                onGreeting={(v) => set('greetingPages', v)}
                askOn={!!saved?.ask_us?.ready && form.askEnabled}
              />
              <FieldError id={id('launcher-err')} message={errors['theme.launcher_style'] || errors['theme.launcher_icon'] || errors['theme.greeting_pages']} />
            </div>

            <ContextFlowsSection publicId={saved?.id ?? null} ensurePublicId={saved ? undefined : ensureSavedForKnowledge} domains={form.domains} onFlowsChange={setSavedFlows} onPreview={previewFlowPage} askUsOn={saved?.ask_us?.enabled === true && form.askEnabled} />

            <div>
              <label htmlFor={id('domain')} className="block text-sm font-medium text-gray-800 mb-1.5">Allowed domains</label>
              <div className="flex gap-2">
                <input
                  id={id('domain')}
                  type="text"
                  value={domainInput}
                  onChange={(e) => { setDomainInput(e.target.value); if (domainError) setDomainError(''); }}
                  onKeyDown={onDomainKey}
                  onBlur={() => { if (domainInput.trim()) commitDomain(); }}
                  placeholder={form.domains.length ? 'Add another domain' : 'example.com'}
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={!!(domainError || errors.allowed_domains)}
                  aria-describedby={[form.domains.length === 0 ? id('domain-help') : '', (domainError || errors.allowed_domains) ? id('domain-err') : ''].filter(Boolean).join(' ') || undefined}
                  className={inputClass + ((domainError || errors.allowed_domains) ? errorInputClass : '')}
                />
                {/* Turns purple once something is typed, so it's clear the domain still needs adding. */}
                <button
                  type="button"
                  onClick={commitDomain}
                  className={`inline-flex items-center gap-1.5 px-4 rounded-xl border text-sm font-medium flex-shrink-0 transition-colors ${
                    domainInput.trim()
                      ? 'border-transparent bg-[#6C60FF] text-white hover:bg-[#5A4FE5]'
                      : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <Plus className="w-4 h-4" /> Add
                </button>
              </div>
              {/* Rows under the input, as in the prototype. */}
              {form.domains.length > 0 && (
                <ul className="space-y-2 pt-2" aria-label="Allowed domains">
                  {form.domains.map((d) => (
                    <AllowedDomainRow
                      key={d}
                      domain={d}
                      onPreview={() => { setPreviewPath('/'); setPreviewDomain(d); }}
                      onRemove={() => set('domains', form.domains.filter((x) => x !== d))}
                    />
                  ))}
                </ul>
              )}
              {/* The example only until a domain is added (Chris 11 Dec 2026). */}
              {form.domains.length === 0 && (
                <p id={id('domain-help')} className="text-xs text-gray-400 mt-1">
                  The domain(s) of the site where the widget will be installed, e.g. example.com. Press Enter to add each one.
                </p>
              )}
              <FieldError id={id('domain-err')} message={domainError || errors.allowed_domains} />
            </div>

            <div>
              <label htmlFor={id('page')} className="block text-sm font-medium text-gray-800 mb-1.5">Also show on these pages</label>
              {form.shownPaths.length > 0 && (
                <ul className="flex flex-wrap gap-2 mb-2" aria-label="Also show on these pages">
                  {form.shownPaths.map((p) => (
                    <li key={p} className="inline-flex items-center gap-1.5 max-w-full bg-[#6C60FF]/10 text-[#4a40d4] rounded-full pl-3 pr-1.5 py-1 text-sm font-medium">
                      <span className="min-w-0 break-all">{p}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${p}`}
                        onClick={() => set('shownPaths', form.shownPaths.filter((x) => x !== p))}
                        className="w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 hover:bg-[#6C60FF]/20"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex gap-2">
                <input
                  id={id('page')}
                  type="text"
                  inputMode="url"
                  value={pageInput}
                  onChange={(e) => { setPageInput(e.target.value); if (pageError) setPageError(''); }}
                  onKeyDown={onPageKey}
                  onBlur={() => { if (pageInput.trim()) commitPage(); }}
                  placeholder={form.domains[0] ? `${form.domains[0]}/contact` : 'example.com/contact'}
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={!!(pageError || errors.shown_paths)}
                  aria-describedby={id('page-help') + ((pageError || errors.shown_paths) ? ' ' + id('page-err') : '')}
                  className={inputClass + ((pageError || errors.shown_paths) ? errorInputClass : '')}
                />
                {/* Turns purple once something is typed, so it's clear the page still needs adding. */}
                <button
                  type="button"
                  onClick={commitPage}
                  className={`inline-flex items-center gap-1.5 px-4 rounded-xl border text-sm font-medium flex-shrink-0 transition-colors ${
                    pageInput.trim()
                      ? 'border-transparent bg-[#6C60FF] text-white hover:bg-[#5A4FE5]'
                      : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <Plus className="w-4 h-4" /> Add
                </button>
              </div>
              <p id={id('page-help')} className="text-xs text-gray-400 mt-1">
                The widget shows on your home page. Add any other pages where it should also appear, e.g. example.com/contact, or example.com/inventory/* for a whole section. Press Enter to add each one. It never shows on admin pages.
              </p>
              <FieldError id={id('page-err')} message={pageError || errors.shown_paths} />
            </div>

            <div>
              <label htmlFor={id('hide')} className="block text-sm font-medium text-gray-800 mb-1.5">Hide on these pages</label>
              {form.hidePaths.length > 0 && (
                <ul className="flex flex-wrap gap-2 mb-2" aria-label="Hide on these pages">
                  {form.hidePaths.map((p) => (
                    <li key={p} className="inline-flex items-center gap-1.5 max-w-full bg-gray-100 text-gray-700 rounded-full pl-3 pr-1.5 py-1 text-sm font-medium">
                      <span className="min-w-0 break-all">{p}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${p}`}
                        onClick={() => set('hidePaths', form.hidePaths.filter((x) => x !== p))}
                        className="w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 hover:bg-gray-200"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex gap-2">
                <input
                  id={id('hide')}
                  type="text"
                  inputMode="url"
                  value={hideInput}
                  onChange={(e) => { setHideInput(e.target.value); if (hideError) setHideError(''); }}
                  onKeyDown={onHideKey}
                  onBlur={() => { if (hideInput.trim()) commitHide(); }}
                  placeholder="/catalogue"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={!!(hideError || errors.hide_paths)}
                  aria-describedby={id('hide-help') + ((hideError || errors.hide_paths) ? ' ' + id('hide-err') : '')}
                  className={inputClass + ((hideError || errors.hide_paths) ? errorInputClass : '')}
                />
                <button
                  type="button"
                  onClick={commitHide}
                  className={`inline-flex items-center gap-1.5 px-4 rounded-xl border text-sm font-medium flex-shrink-0 transition-colors ${
                    hideInput.trim()
                      ? 'border-transparent bg-[#6C60FF] text-white hover:bg-[#5A4FE5]'
                      : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <Plus className="w-4 h-4" /> Add
                </button>
              </div>
              <p id={id('hide-help')} className="text-xs text-gray-400 mt-1">
                Paths where the chat won't show, e.g. /catalogue or /products/*
              </p>
              <FieldError id={id('hide-err')} message={hideError || errors.hide_paths} />
            </div>

            <AskUsSettings
              info={saved?.ask_us}
              unsaved={!saved}
              value={{ askEnabled: form.askEnabled, askPagesEnabled: form.askPagesEnabled, askLabel: form.askLabel, askVariant: form.askVariant }}
              onChange={(patch) => (Object.keys(patch) as (keyof typeof patch)[]).forEach((key) => set(key, patch[key] as never))}
              error={errors.ask_label}
              idPrefix={uid}
              brandColor={form.primaryColor}
            />

            {propertyId != null ? (
              <div>
                <p className="block text-sm font-medium text-gray-800 mb-1.5">New leads go to</p>
                <p className="text-sm text-gray-600">The {propertyName || 'property'} team.</p>
              </div>
            ) : teamOptions.length > 0 && (
              <div>
                {/* Deepak 16 Dec 2026: "Who handles this widget's leads" read as who replies; it is who gets new leads. */}
                <label htmlFor={id('team')} className="block text-sm font-medium text-gray-800 mb-1.5">New leads go to</label>
                <SelectField
                  id={id('team')}
                  value={form.propertyId ?? ''}
                  onChange={(e) => set('propertyId', e.target.value === '' ? null : Number(e.target.value))}
                  aria-describedby={id('team-help')}
                  wrapperClassName="sm:max-w-xs"
                >
                  {teamOptions.map((t) => <option key={t.id} value={t.id}>{t.name} team</option>)}
                  <option value="">Me only</option>
                </SelectField>
                <p id={id('team-help')} className="text-xs text-gray-400 mt-1">
                  {form.propertyId
                    ? 'Everyone on the team gets an alert. The first to accept takes the lead. The chat shows who is online.'
                    : 'Only you get an alert. Your team is not told about new leads from this chat.'}
                </p>
                <FieldError id={id('team-err')} message={errors.property_id} />
              </div>
            )}

            <div>
              <label htmlFor={id('status')} className="block text-sm font-medium text-gray-800 mb-1.5">Status</label>
              <SelectField
                id={id('status')}
                value={form.status}
                onChange={(e) => set('status', e.target.value as WidgetStatus)}
                aria-describedby={id('status-help')}
                wrapperClassName="sm:max-w-xs"
              >
                <option value="draft">Draft</option>
                <option value="live">Live</option>
                <option value="paused">Paused</option>
              </SelectField>
              <p id={id('status-help')} className="text-xs text-gray-400 mt-1">Live widgets appear on the site. Draft and Paused widgets are hidden from visitors.</p>
              {liveWithoutDomain && (
                <p className="text-xs text-amber-700 mt-1">Tip: add your website's domain above so we can flag messages sent from other sites.</p>
              )}
              <FieldError id={id('status-err')} message={errors.status} />
            </div>

            <div>
              {!KIOSK_TIMEOUTS.includes(form.chatTimeout) && (
                <>
                  <label htmlFor={id('chat-timeout')} className="block text-sm font-medium text-gray-800 mb-1.5">End the chat after</label>
                  <SelectField
                    id={id('chat-timeout')}
                    value={form.chatTimeout}
                    onChange={(e) => set('chatTimeout', Number(e.target.value))}
                    aria-describedby={id('chat-timeout-help')}
                    wrapperClassName="sm:max-w-xs"
                  >
                    {CHAT_TIMEOUT_OPTIONS.map((o) => <option key={o.minutes} value={o.minutes}>{o.label} with no messages</option>)}
                  </SelectField>
                  <p id={id('chat-timeout-help')} className="text-xs text-gray-400 mt-1">
                    The visitor starts a new chat next time and won't see the old one. You keep the whole conversation in Leads.
                  </p>
                </>
              )}
              <FieldError id={id('chat-timeout-err')} message={errors.chat_timeout_minutes} />
              <div className={`flex items-center justify-between gap-4 ${KIOSK_TIMEOUTS.includes(form.chatTimeout) ? '' : 'mt-4'}`}>
                <label htmlFor={id('kiosk')} className="text-sm font-medium text-gray-800">Kiosk mode</label>
                <Switch
                  id={id('kiosk')}
                  checked={KIOSK_TIMEOUTS.includes(form.chatTimeout)}
                  onCheckedChange={(on) => set('chatTimeout', on ? KIOSK_TIMEOUT : DEFAULT_CHAT_TIMEOUT)}
                  aria-describedby={id('kiosk-help')}
                  className="h-6 w-11 [&>span]:size-5"
                />
              </div>
              <p id={id('kiosk-help')} className="text-xs text-gray-400 mt-1">
                For a shared screen in your store: after {KIOSK_TIMEOUTS.includes(form.chatTimeout) ? form.chatTimeout : KIOSK_TIMEOUT} minutes untouched the chat ends and the screen clears for the next customer.
              </p>
            </div>

            <AfterHoursSettings
              idPrefix={id('after-hours')}
              value={{ hoursOn: form.hoursOn, hoursOnly: form.hoursOnly, hours: form.hours, timezone: form.timezone, closedDates: form.closedDates, aiEnabled: form.aiEnabled, aiNotes: form.aiNotes }}
              onChange={setAfterHours}
              errors={errors}
              publicId={saved?.id ?? null}
              firstDomain={form.domains[0]}
              ensurePublicId={saved ? undefined : ensureSavedForKnowledge}
              knowledgeRef={knowledgeRef}
              onImportNeededChange={setWebsiteImport}
            />

            {/* Submit on Enter from single-line inputs */}
            <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true" disabled={busy}>Save</button>
          </form>

          {/* Preview + install column */}
          <div className="space-y-5 min-w-0">
            {/* Install box first once saved: it's what the user needs next. (The preview used to be
                sticky, which left this box stuck underneath it and unclickable.) */}
            {saved ? (
              <InstallSnippetBox widgetId={saved.id} onOpenGuide={() => onOpenGuide(saved)} />
            ) : (
              <div className="rounded-xl border border-dashed border-gray-300 p-4 text-sm text-gray-500">
                Save the widget to get your install code.
              </div>
            )}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-bold text-gray-900">Live preview</h3>
                <div className="inline-flex rounded-lg border border-gray-200 p-0.5 bg-gray-50" role="group" aria-label="Preview state">
                  {(['open', 'closed'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={previewMode === mode}
                      onClick={() => setPreviewMode(mode)}
                      className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                        previewMode === mode ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                      }`}
                    >
                      {mode === 'open' ? 'Opened panel' : 'Closed launcher'}
                    </button>
                  ))}
                </div>
              </div>
              <div
                className="relative rounded-2xl border border-gray-200 bg-gradient-to-b from-gray-100 to-gray-50 p-4 overflow-hidden"
                // The Tab and the Side bookmark sit on this page's edges: a taller page so the bookmark sits halfway down.
                style={{ minHeight: previewMode === 'open' ? 620 : form.launcherStyle === 'circle' ? 200 : 320 }}
                data-testid="widget-live-preview"
              >
                <div className="space-y-2 mb-4 opacity-60" aria-hidden="true">
                  <div className="h-3 w-1/3 rounded bg-gray-300" />
                  <div className="h-2.5 w-full rounded bg-gray-200" />
                  <div className="h-2.5 w-5/6 rounded bg-gray-200" />
                </div>
                <div style={{ minHeight: previewMode === 'open' ? 540 : 120 }} className="flex">
                  <div className="w-full">
                    <WidgetPreview mode={previewMode} values={look} />
                  </div>
                </div>
              </div>
              <p className="text-xs text-gray-400 mt-2">This is how visitors will see the widget on your site.</p>
            </div>

            <LeadRecipientsPanel
              hasWidget={!!saved}
              recipients={saved?.lead_recipients}
              loading={recipientsLoading}
              loadError={recipientsError}
              excludedRecipients={form.excludedRecipients}
              onToggle={toggleRecipient}
              onInviteAdmin={inviteAdmin}
            />

          </div>
        </div>

        {/* Delete is the very last thing in the editor, never beside Save changes (Chris, 6 Dec 2026). */}
        {saved && (
          <div data-delete-widget className="mx-6 mb-8 mt-2 border-t border-gray-100 pt-6">
            <h3 className="text-sm font-bold text-gray-900">Delete widget</h3>
            <p className="mt-1 text-sm text-gray-500">Removes this widget and its install code from your website. Its leads stay in Leads.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
            {saved && !confirmingDelete && (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" /> Delete
              </button>
            )}
            {saved && confirmingDelete && (
              <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-1.5" role="alert">
                <span className="text-sm text-red-700">Delete this widget? Its install code will stop working.</span>
                <button
                  type="button"
                  onClick={remove}
                  disabled={deleting}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60"
                >
                  {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Yes, delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  disabled={deleting}
                  className="px-3 py-1.5 rounded-md text-sm font-medium text-gray-700 hover:bg-white"
                >
                  Cancel
                </button>
              </div>
            )}
            </div>
          </div>
        )}
      </div>
    </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Manager modal
// ---------------------------------------------------------------------------

export function ContactWidgetManager({
  onClose,
  onWidgetsChange,
  propertyId,
  propertyName,
  propertyLogo,
}: {
  onClose: () => void;
  // Called with the current list after it loads and after every create/save/delete.
  onWidgetsChange?: (widgets: ContactWidget[]) => void;
  // Property view: list and create that property's widgets (its owner and admins manage them).
  propertyId?: number;
  propertyName?: string;
  /** The property's own image (properties.image): the header's square tile in the preview. */
  propertyLogo?: string | null;
}) {
  const [widgets, setWidgets] = useState<ContactWidget[] | null>(null);
  const [teamOptions, setTeamOptions] = useState<WidgetTeamOption[]>([]);
  // Creating or changing a widget needs the Business plan (5 Nov 2026). On Teams the widgets it has keep working: the
  // list, the install code and Delete stay; New widget / Edit open the plans instead.
  const [businessPlanRequired, setBusinessPlanRequired] = useState(false);
  // Teams rows (review of 5 Nov 2026): the widget being paused / resumed / deleted, and the one asking "Delete?".
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');
  const [view, setView] = useState<'list' | 'builder' | 'install'>('list');
  // The builder's homepage preview is open: the modal fills the screen and hides its header.
  const [previewOpen, setPreviewOpen] = useState(false);
  const [editing, setEditing] = useState<ContactWidget | null>(null);
  const [installing, setInstalling] = useState<ContactWidget | null>(null);
  // Bumped each time the builder opens so it always starts from fresh state.
  const [builderKey, setBuilderKey] = useState(0);
  const [justCreatedId, setJustCreatedId] = useState<string | null>(null);
  const dirtyRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  const setDirty = useCallback((d: boolean) => { dirtyRef.current = d; }, []);

  const load = useCallback(async () => {
    setLoadError('');
    setWidgets(null);
    const res = await widgetsAPI.listWithTeams({ propertyId });
    if (!res.ok || !res.data) {
      setLoadError(res.error || (propertyId != null ? 'Could not load the widgets.' : 'Could not load your widgets.'));
      return;
    }
    setTeamOptions(res.data.teamOptions);
    setBusinessPlanRequired(res.data.businessPlanRequired === true);
    setWidgets(res.data.widgets);
  }, [propertyId]);

  useEffect(() => { void load(); }, [load]);

  const onWidgetsChangeRef = useRef(onWidgetsChange);
  onWidgetsChangeRef.current = onWidgetsChange;
  useEffect(() => {
    if (widgets) onWidgetsChangeRef.current?.(widgets);
  }, [widgets]);

  const confirmDiscard = () => !dirtyRef.current || window.confirm('You have unsaved changes. Discard them?');

  const requestClose = useCallback(() => {
    if (confirmDiscard()) onClose();
  }, [onClose]);

  const openBuilder = (w: ContactWidget | null) => {
    if (businessPlanRequired) {
      openBillingUpgrade();
      return;
    }
    setJustCreatedId(null);
    setEditing(w);
    setBuilderKey((k) => k + 1);
    setView('builder');
  };

  // Most accounts have one widget: with none yet, skip the empty list and open the
  // builder. First load only — deleting your last widget later returns to the list.
  const firstLoadHandled = useRef(false);
  useEffect(() => {
    if (widgets === null || firstLoadHandled.current) return;
    firstLoadHandled.current = true;
    if (widgets.length === 0 && !businessPlanRequired) openBuilder(null);
  }, [widgets, businessPlanRequired]);

  const backToList = () => {
    if (!confirmDiscard()) return;
    dirtyRef.current = false;
    setView('list');
    setEditing(null);
    setInstalling(null);
  };

  const openInstall = (w: ContactWidget) => {
    if (!confirmDiscard()) return;
    dirtyRef.current = false;
    setJustCreatedId(null);
    setEditing(null);
    setInstalling(w);
    setView('install');
  };

  const handleInstallUpdated = (w: ContactWidget) => {
    setInstalling(w);
    setWidgets((list) => (list || []).map((x) => (x.id === w.id ? w : x)));
  };

  // Escape to close, Tab focus trap, focus restore on unmount.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      // The Context flow builder (full-screen, portalled) handles its own Esc (unsaved-changes check) and focus.
      if (document.querySelector('[data-cfb-root]')) return;
      // The homepage preview handles its own Esc (leave full screen, else Back); Tab stays trapped here.
      if (e.key === 'Escape' && document.querySelector('[data-fdp-root]')) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        requestClose();
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null);
      if (!focusable.length) {
        e.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === dialogRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [requestClose]);

  // First setup: the first file upload / website import saved the new widget and the builder stays
  // open on it. List it now (once — handleSaved de-dupes too), so Back, close or a later save can't
  // leave it out or add it twice; it's marked New on the list like any just-created widget.
  const handleCreatedInPlace = (w: ContactWidget) => {
    setWidgets((list) => [w, ...(list || []).filter((x) => x.id !== w.id)]);
    setJustCreatedId(w.id);
  };

  // The editor's Show on site switch saved a new status: the list row follows (the builder stays open).
  const handleStatusChanged = (w: ContactWidget) => {
    setWidgets((list) => (list || []).map((x) => (x.id === w.id ? { ...x, status: w.status } : x)));
  };

  const handleSaved = (w: ContactWidget, created: boolean) => {
    setWidgets((list) => {
      const current = list || [];
      return created ? [w, ...current.filter((x) => x.id !== w.id)] : current.map((x) => (x.id === w.id ? w : x));
    });
    // Saving closes the editor (Chris, 2026-10-03). A new widget's row is highlighted with its
    // install code one click away.
    dirtyRef.current = false;
    setEditing(null);
    setJustCreatedId(created ? w.id : null);
    setView('list');
    if (created) toast.success('Widget created. Click "Install" for step-by-step instructions to add it to your site.');
  };

  // Pausing / resuming and deleting from the list, for accounts that can't open the editor (not on Business).
  const setRowStatus = async (w: ContactWidget, status: 'paused' | 'live') => {
    if (rowBusy) return;
    setRowBusy(w.id);
    const res = await widgetsAPI.update(w.id, { status });
    setRowBusy(null);
    if (!res.ok || !res.data) {
      toast.error(res.error || 'Could not change the widget.');
      return;
    }
    const updated = res.data;
    setWidgets((list) => (list || []).map((x) => (x.id === w.id ? { ...x, ...updated } : x)));
    toast.success(liveToast(status, w.status));
  };

  const removeRow = async (w: ContactWidget) => {
    if (rowBusy) return;
    setRowBusy(w.id);
    const res = await widgetsAPI.remove(w.id);
    setRowBusy(null);
    setConfirmDeleteId(null);
    if (!res.ok) {
      toast.error(res.error || 'Could not delete the widget.');
      return;
    }
    setWidgets((list) => (list || []).filter((x) => x.id !== w.id));
    toast.success('Widget deleted');
  };

  const handleDeleted = (id: string) => {
    dirtyRef.current = false;
    setWidgets((list) => (list || []).filter((x) => x.id !== id));
    setEditing(null);
    setView('list');
  };


  // Portalled to <body> (5 Dec 2026): rendered inside the page, Studio's phone bottom nav and its "+" button (z-50, later
  // in the DOM) sat on top of this modal and of the homepage preview's test chat. On <body> it is above them, like the
  // Context flow builder; desktop looks the same.
  return createPortal(
    <div
      className={`fixed inset-0 bg-black/50 flex items-center justify-center z-50 ${previewOpen ? 'p-0' : 'p-4'}`}
      onMouseDown={(e) => { if (e.target === e.currentTarget) requestClose(); }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={previewOpen
          // The homepage preview fills the screen (prototype: the dialog becomes h-dvh w-screen, bg-gray-100).
          ? 'bg-gray-100 w-screen max-w-none h-dvh max-h-dvh flex flex-col overflow-hidden outline-none'
          : 'bg-white rounded-2xl w-full max-w-6xl max-h-[92vh] h-[92vh] flex flex-col shadow-2xl outline-none'}
      >
        {/* Header */}
        <div className={previewOpen ? 'hidden' : 'flex items-start justify-between p-6 pb-4'}>
          <div className="flex items-start gap-3">
            <img src={FRONT_DESK_AVATAR} alt="" className="w-12 h-12 rounded-xl flex-shrink-0" />
            <div>
              <h2 id={titleId} className="text-lg font-bold text-gray-900">Front Desk</h2>
              <p className="text-sm text-gray-500 mt-0.5 leading-snug">
                A chat-style contact form for your own website. Leads land in your Leads inbox.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close"
            className="text-gray-400 hover:text-gray-600 ml-2 flex-shrink-0 mt-0.5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {view === 'install' && installing ? (
          <InstallGuide
            widget={installing}
            onBack={backToList}
            onEdit={() => openBuilder(installing)}
            onWidgetUpdated={handleInstallUpdated}
          />
        ) : view === 'builder' ? (
          <WidgetBuilder
            key={builderKey}
            widget={editing}
            onBack={backToList}
            onSaved={handleSaved}
            onStatusChanged={handleStatusChanged}
            onCreatedInPlace={handleCreatedInPlace}
            onDeleted={handleDeleted}
            onDirtyChange={setDirty}
            onOpenGuide={openInstall}
            onPreviewChange={setPreviewOpen}
            teamOptions={teamOptions}
            propertyId={propertyId}
            propertyName={propertyName}
            propertyLogo={propertyLogo}
          />
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-gray-900">
                {propertyId != null ? `${propertyName || 'Property'} widgets` : 'Your widgets'}
              </h3>
              {businessPlanRequired ? (
                // On Teams, New widget only opens the plans: shown as a Business-plan option (outline + lock), not as an
                // action (release fixes, 5 Nov 2026).
                <button
                  type="button"
                  onClick={() => openBuilder(null)}
                  title="Available on the Business plan"
                  className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap px-4 py-2 rounded-lg text-sm font-semibold border border-[#6C60FF] text-[#6C60FF] bg-white hover:bg-[#F3F2FF]"
                >
                  <Lock className="w-4 h-4" /> New widget
                  <span className="text-[12px] font-medium px-1.5 py-0.5 rounded-full bg-[#F3F2FF]">Business</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openBuilder(null)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white hover:opacity-90"
                  style={{ background: BRAND }}
                >
                  <Plus className="w-4 h-4" /> New widget
                </button>
              )}
            </div>
            {businessPlanRequired && (
              <p className="text-sm text-gray-500 mb-4">
                Your widgets keep working on your website, and you can pause or delete them. Creating or editing a widget is available on the Business plan.{' '}
                <button type="button" onClick={openBillingUpgrade} className="font-semibold text-[#6C60FF] hover:underline">See plans</button>
              </p>
            )}

            {widgets === null && !loadError && (
              <div className="flex items-center justify-center gap-2 py-16 text-gray-500 text-sm" role="status">
                <Loader2 className="w-5 h-5 animate-spin" /> Loading your widgets...
              </div>
            )}

            {loadError && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700 flex items-center justify-between gap-3" role="alert">
                <span>{loadError}</span>
                <button type="button" onClick={() => void load()} className="font-semibold underline flex-shrink-0">Try again</button>
              </div>
            )}

            {widgets !== null && widgets.length === 0 && (
              <div className="rounded-2xl border border-dashed border-gray-300 py-14 px-6 text-center">
                <img src={FRONT_DESK_AVATAR} alt="" className="w-14 h-14 rounded-2xl mx-auto mb-4 block" />
                <h4 className="text-lg font-bold text-gray-900">Create your first Front Desk widget</h4>
                <p className="text-sm text-gray-500 mt-1.5 max-w-md mx-auto">
                  Pick your colors and greeting, paste one line of code on your website, and new enquiries arrive in your Leads inbox.
                </p>
                <button
                  type="button"
                  onClick={() => openBuilder(null)}
                  className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white hover:opacity-90"
                  style={{ background: BRAND }}
                >
                  <Plus className="w-4 h-4" /> Create widget
                </button>
              </div>
            )}

            {widgets !== null && widgets.length > 0 && (
              <ul className="rounded-2xl border border-gray-200 divide-y divide-gray-100 overflow-hidden">
                {/* Live first (most recently seen at the top), then paused, then drafts (Chris, plan to 3 January). */}
                {orderWidgets(widgets).map((w) => (
                  <li
                    key={w.id}
                    className={`flex items-center gap-4 px-5 py-4 flex-wrap ${w.id === justCreatedId ? 'bg-[#6C60FF]/5' : ''}`}
                  >
                    <div className="w-24 flex-shrink-0"><StatusBadge status={w.status} /></div>
                    <div className="flex-1 min-w-[10rem]">
                      <p className="text-base font-semibold text-gray-900 truncate">
                        {w.name}
                        {w.id === justCreatedId && (
                          <span className="ml-2 align-middle text-xs font-semibold text-[#4a40d4] bg-[#6C60FF]/10 rounded-full px-2 py-0.5">New</span>
                        )}
                      </p>
                      <InstallStatusLine widget={w} />
                      {!propertyId && w.property?.name && (
                        <p className="text-xs text-gray-400 mt-0.5">{w.property.name} team</p>
                      )}
                    </div>
                    {/* Same gray count badge as the Studio sidebar (Campaigns, Leads...): components/Sidebar.tsx. */}
                    <div className="min-w-[6rem] flex-shrink-0">
                      <span className="text-sm px-2 py-1 rounded-full bg-gray-100 text-gray-600 whitespace-nowrap">
                        {w.leads_count ?? 0} {w.leads_count === 1 ? 'lead' : 'leads'}
                      </span>
                      {(() => {
                        // Front Desk engagement numbers (Chris, 31 Dec 2026), last 30 days; nothing before the SQL.
                        const engagement = widgetEngagementFrom(w.engagement);
                        return engagement && (
                          <p className="text-xs text-gray-400 mt-1.5 whitespace-nowrap" title={widgetEngagementTitle(engagement)}>
                            {widgetEngagementLine(engagement)}
                          </p>
                        );
                      })()}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap max-w-full min-w-0">
                      {(() => {
                        const extra = teamsRowActions(w.status, businessPlanRequired);
                        if (confirmDeleteId === w.id) {
                          return (
                            <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-1.5 flex-wrap max-w-full" role="alert">
                              <span className="text-sm text-red-700 min-w-0">Delete this widget? Its install code will stop working.</span>
                              <button
                                type="button"
                                onClick={() => void removeRow(w)}
                                disabled={rowBusy === w.id}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60"
                              >
                                {rowBusy === w.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Yes, delete
                              </button>
                              <button type="button" onClick={() => setConfirmDeleteId(null)} disabled={rowBusy === w.id} className="px-3 py-1.5 rounded-md text-sm font-medium text-gray-700 hover:bg-white">
                                Cancel
                              </button>
                            </div>
                          );
                        }
                        return (
                          <>
                            {extra.toggle && (
                              <button
                                type="button"
                                onClick={() => void setRowStatus(w, extra.toggle!.status)}
                                disabled={rowBusy === w.id}
                                aria-label={`${extra.toggle.label} ${w.name}`}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                              >
                                {rowBusy === w.id && <Loader2 className="w-4 h-4 animate-spin" />} {extra.toggle.label}
                              </button>
                            )}
                            {extra.canDelete && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(w.id)}
                                disabled={rowBusy === w.id}
                                aria-label={`Delete ${w.name}`}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                              >
                                <Trash2 className="w-4 h-4" /> Delete
                              </button>
                            )}
                          </>
                        );
                      })()}
                      <button
                        type="button"
                        onClick={() => openBuilder(w)}
                        aria-label={`Edit ${w.name}`}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50"
                      >
                        <Pencil className="w-4 h-4" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => openInstall(w)}
                        aria-label={`Install ${w.name} on your website`}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border-[1.5px] border-gray-800 bg-white text-sm font-medium text-gray-800 hover:bg-gray-50"
                      >
                        <Code2 className="w-4 h-4" /> Install
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
