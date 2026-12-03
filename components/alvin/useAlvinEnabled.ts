import { useEffect, useState } from 'react';
import { apiRequest, isPartialAdmin } from '../../utils/authUtils';
import type { AlvinSuggestion } from './askAlvinSuggestions';

// Alvin's status for the signed-in account (web API GET /alvin/status): whether it's switched on
// (ALVIN_ENABLED_FOR), whether they've used it (no first-time popover then) and their "Getting
// started" checklist. Asked once per sign-in and shared; off until the answer arrives.
// Never for partial admins: they work with the owner's sign-in, so Alvin would act with the owner's
// full access (and show the owner's leads) rather than theirs.

export interface AlvinSetupStep {
  key: string;
  label: string;
  done: boolean;
  ask: string;
}

export interface AlvinStatus {
  enabled: boolean;
  hasUsed: boolean;
  setup: AlvinSetupStep[];
  // Alvin can create and add things (web API ALVIN_CREATE_ACTIONS, Alvin v2): moments from a campaign's photos,
  // newsletter drafts, products. Off → the page keeps its own tools (e.g. the AI Campaign Wizard) instead of Alvin.
  createActions: boolean;
  // Alvin v3 (web API ALVIN_V3_FOR): account lookups + leads helper (Ask Alvin on a lead).
  v3: boolean;
  // useAlvinStatus only: false until the answer has arrived, so callers can wait instead of showing the "off" view first.
  ready?: boolean;
}

const OFF: AlvinStatus = { enabled: false, hasUsed: false, setup: [], createActions: false, v3: false };
let cached: { token: string | null; result: Promise<AlvinStatus> } | null = null;
// A fresh check already on its way: every useAlvinStatus listening to 'alvin-status-refresh' shares it (one request, not one each).
let freshInFlight: { token: string | null; result: Promise<AlvinStatus> } | null = null;

export function loadAlvinStatus(fresh = false): Promise<AlvinStatus> {
  if (isPartialAdmin()) return Promise.resolve(OFF);
  const token = localStorage.getItem('stasht_token');
  if (fresh && freshInFlight && freshInFlight.token === token) return freshInFlight.result;
  if (fresh || !cached || cached.token !== token) {
    const result = apiRequest<{ data?: { enabled?: boolean; has_used?: boolean; setup?: AlvinSetupStep[]; create_actions?: boolean; v3?: boolean } }>('/alvin/status', { method: 'GET', skipCache: true } as RequestInit)
      .then((res) => {
        if (!res.success) cached = null; // a failed check is asked again next time
        const d = res.success ? res.data?.data : undefined;
        // An API without create_actions (older deploy): the new create actions stay hidden.
        return d?.enabled
          ? { enabled: true, hasUsed: !!d.has_used, setup: d.setup ?? [], createActions: d.create_actions === true, v3: d.v3 === true }
          : OFF;
      })
      .catch(() => {
        cached = null;
        return OFF;
      });
    cached = { token, result };
    if (fresh) {
      const mine = { token, result };
      freshInFlight = mine;
      void result.finally(() => {
        if (freshInFlight === mine) freshInFlight = null;
      });
    }
  }
  return cached.result;
}

export function useAlvinStatus(): AlvinStatus {
  const [status, setStatus] = useState<AlvinStatus>({ ...OFF, ready: false });
  useEffect(() => {
    let live = true;
    loadAlvinStatus().then((s) => live && setStatus({ ...s, ready: true }));
    // Alvin did something (or was used for the first time): tick the checklist again.
    const refresh = () => loadAlvinStatus(true).then((s) => live && setStatus({ ...s, ready: true }));
    window.addEventListener('alvin-status-refresh', refresh);
    return () => {
      live = false;
      window.removeEventListener('alvin-status-refresh', refresh);
    };
  }, []);
  return status;
}

export function refreshAlvinStatus() {
  window.dispatchEvent(new Event('alvin-status-refresh'));
}

export default function useAlvinEnabled(): boolean {
  return useAlvinStatus().enabled;
}

// Alvin is on and may create/add things for this person (Alvin v2 entry points: Media panel button, + menu,
// "Ask Alvin to …" links). Always false for partial admins (their status is always off).
export function useAlvinCreates(): boolean {
  const s = useAlvinStatus();
  return s.enabled && s.createActions;
}

// Alvin v3 is on for this person (Ask Alvin on a lead, account lookups). An older API without `v3` → off.
export function useAlvinV3(): boolean {
  const s = useAlvinStatus();
  return s.enabled && s.v3;
}

// "Open straight into Alvin" links (ClickUp wdy2xh2a2q): the app's "Ask Alvin" opens Studio in its WebView
// at /dashboard?code=<SSO code>&alvin=1. Read once as Studio loads, before the router or the SSO exchange
// rewrites the address; takeOpenAlvinFromUrl() hands it over once and takes ?alvin=1 out of the address.
let openFromUrl = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('alvin') === '1';

export function takeOpenAlvinFromUrl(): boolean {
  const wanted = openFromUrl;
  openFromUrl = false;
  const params = new URLSearchParams(window.location.search);
  if (params.has('alvin')) {
    params.delete('alvin');
    const query = params.toString();
    window.history.replaceState(window.history.state, '', window.location.pathname + (query ? `?${query}` : '') + window.location.hash);
  }
  return wanted;
}

// The page item Alvin is working on (Alvin v2 page context). Without a name the panel fetches it (GET /alvin/context).
export interface AlvinContext {
  type: 'campaign' | 'newsletter' | 'product' | 'lead';
  id: number | string;
  name?: string;
}

export interface AlvinOpenDetail {
  ask?: string;
  /** "Ask Alvin" buttons: suggestions for that screen, shown as chips; nothing is sent until one is tapped. */
  suggestions?: AlvinSuggestion[];
  context?: AlvinContext;
  /** Opened from a full-window layer (newsletter composer, Create Campaign): Alvin shows on top of it, and the layer
   *  stays where it is (Deepak 1 Dec 2026: "open it on whichever view the user is, not jump to Home"). */
  overLayer?: boolean;
}

// Opens Alvin from anywhere (e.g. the Get Started checklist), optionally asking a question and/or pointed at a
// campaign, newsletter or product. openAlvin('question') still works.
export function openAlvin(arg?: string | AlvinOpenDetail) {
  const detail: AlvinOpenDetail | undefined = typeof arg === 'string' ? (arg ? { ask: arg } : undefined) : arg;
  window.dispatchEvent(new CustomEvent('alvin-open', { detail }));
}

// The page an item was open on is going away or showing another item (e.g. a campaign page switching campaigns):
// Alvin stops working on that item. InteractiveNav clears its context when it is this one.
export function clearAlvinContext(context: Pick<AlvinContext, 'type' | 'id'>) {
  window.dispatchEvent(new CustomEvent('alvin-context-clear', { detail: context }));
}

// The item the page itself shows (a campaign page: that campaign), whether or not Alvin was opened from it. Photos
// dropped in Alvin there offer "Add to this campaign" (Deepak 1 Dec 2026). The page sets it and clears it on leaving.
let pageItem: AlvinContext | null = null;
export function setAlvinPageItem(item: AlvinContext | null) {
  pageItem = item;
  window.dispatchEvent(new CustomEvent('alvin-page-item', { detail: item }));
}
/** Clears it only when it is still this item (the next page may have set its own already). */
export function clearAlvinPageItem(item: Pick<AlvinContext, 'type' | 'id'>) {
  if (pageItem && pageItem.type === item.type && String(pageItem.id) === String(item.id)) setAlvinPageItem(null);
}
export function useAlvinPageItem(): AlvinContext | null {
  const [item, setItem] = useState<AlvinContext | null>(pageItem);
  useEffect(() => {
    const onChange = (e: Event) => setItem((e as CustomEvent<AlvinContext | null>).detail ?? null);
    window.addEventListener('alvin-page-item', onChange);
    setItem(pageItem);
    return () => window.removeEventListener('alvin-page-item', onChange);
  }, []);
  return item;
}

// Alvin is about to show another page (a done card's "Open draft", a help link): a full-window layer that Alvin was
// opened over closes first, or the new page would sit hidden under it.
export const ALVIN_LEAVE_LAYERS_EVENT = 'alvin-leave-layers';
export function leaveLayersForAlvin() {
  window.dispatchEvent(new Event(ALVIN_LEAVE_LAYERS_EVENT));
}

// Whether Alvin's panel is showing (InteractiveNav sets it). A full-window layer under it stops trapping the focus
// and leaves Escape to Alvin while it shows.
let panelOpen = false;
export function setAlvinPanelOpen(open: boolean) {
  if (panelOpen === open) return;
  panelOpen = open;
  window.dispatchEvent(new CustomEvent('alvin-visibility', { detail: open }));
}
export function isAlvinPanelOpen(): boolean {
  return panelOpen;
}
export function useAlvinPanelOpen(): boolean {
  const [open, setOpen] = useState(panelOpen);
  useEffect(() => {
    const onChange = (e: Event) => setOpen(Boolean((e as CustomEvent<boolean>).detail));
    window.addEventListener('alvin-visibility', onChange);
    setOpen(panelOpen);
    return () => window.removeEventListener('alvin-visibility', onChange);
  }, []);
  return open;
}

// Fired after Alvin finished an action (web API meta.action.result) so the page underneath can reload.
export interface AlvinActionDone {
  type: string;
  result: { kind: 'campaign' | 'newsletter' | 'product' | 'campaigns' | 'leads' | 'lead'; id?: number; ids?: number[]; label: string } | null;
}

// Alvin v3 "Use this reply" (contract, Studio side): Alvin's draft goes into that lead's message box in the lead's
// conversation (LeadDetailDrawer). Nothing is sent: the person checks it and presses the drawer's own Send.
export const ALVIN_FILL_LEAD_EVENT = 'alvin-fill-lead-message';
export interface AlvinLeadFill {
  leadId: number;
  body: string;
  subject?: string | null;
  channel?: 'sms' | 'email' | null;
}
// The lead's conversation isn't open: the fill waits here while App opens that lead, and the drawer takes it as it opens.
// A lead that couldn't be opened (not visible any more) doesn't get it a minute later when opened by hand.
const PENDING_FILL_MS = 60_000;
let pendingLeadFill: (AlvinLeadFill & { at: number }) | null = null;
/**
 * Asks the lead's open conversation to take the fill (the drawer marks the event handled, preventDefault). None took it:
 * the fill waits and App opens that lead (beforeOpen runs first, e.g. leaving a full-window layer). Returns whether an
 * open conversation took it. Never relies on Alvin's page item alone (another page may have replaced it, review 3 Dec).
 */
export function fillLeadMessage(fill: AlvinLeadFill, beforeOpen?: () => void): boolean {
  const event = new CustomEvent(ALVIN_FILL_LEAD_EVENT, { detail: fill, cancelable: true });
  if (!window.dispatchEvent(event)) {
    pendingLeadFill = null;
    return true;
  }
  pendingLeadFill = { ...fill, at: Date.now() };
  beforeOpen?.();
  window.dispatchEvent(new CustomEvent('alvin-open-result', { detail: { kind: 'lead', id: fill.leadId } }));
  return false;
}
/** The waiting fill for this lead (handed over once), or null. */
export function takePendingLeadFill(leadId: number): AlvinLeadFill | null {
  if (!pendingLeadFill || pendingLeadFill.leadId !== leadId) return null;
  const { at, ...fill } = pendingLeadFill;
  pendingLeadFill = null;
  return Date.now() - at < PENDING_FILL_MS ? fill : null;
}
