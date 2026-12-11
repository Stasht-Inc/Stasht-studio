import { apiRequest, API_BASE_URL, clearApiCache, readApiResponse, type ApiResponse } from '../utils/authUtils';
import { currentPropertyViewHeaders } from '../utils/inventoryView';
import { streamAlvin, type OnAlvinStep } from './alvinStream';

/** Card version this Studio renders: 3 = Alvin v3 lists, drafts and lead cards too (the web API keeps v3 from cards: 2 clients). */
const ALVIN_CARDS = 3;

export type { AlvinLiveStep, OnAlvinStep } from './alvinStream';

// Alvin AI help centre chat (ClickUp wdy2xh1r0r), /api/react/alvin/*.

export type AlvinRole = 'user' | 'assistant';

// A "Take me there" button: a Studio page id (App's app-navigate ids) and its name.
export interface AlvinPageLink {
  page: string;
  label: string;
}

// A file sent with a question (the file itself isn't kept on the server).
export interface AlvinAttachmentInfo {
  name: string;
  mime: string;
  size: number;
  kind: 'image' | 'document';
}

// Alvin v2 card values (contract §2).
export interface AlvinChecklistItem {
  key: string;
  title: string;
  description?: string;
  count?: number;
  checked: boolean;
}
export interface AlvinMediaItem {
  id: string;
  url: string;
  name?: string;
}
export interface AlvinSectionItem {
  key: string;
  label: string;
  summary?: string;
  checked: boolean;
}
export interface AlvinMoney {
  amount: string;
  currency: string;
}

export type AlvinFieldType =
  | 'text' | 'textarea' | 'email' | 'select' | 'multiselect'
  | 'checklist' | 'media' | 'sections' | 'money' | 'number' | 'date' | 'toggle';

export type AlvinFieldValue = string | string[] | AlvinChecklistItem[] | AlvinMediaItem[] | AlvinSectionItem[] | AlvinMoney | null;

// A detail on a confirmation card (app/Services/Alvin/Actions in the web API).
export interface AlvinActionField {
  key: string;
  label: string;
  type: AlvinFieldType;
  value: AlvinFieldValue;
  required?: boolean;
  // Not required while another field has this value (e.g. campaigns aren't needed for full admins).
  required_unless?: { key: string; value: string };
  // A checklist with options (Alvin v3 leads cards, contract §4): one row per option, `value` = the ticked values.
  options?: { value: string; label: string; sublabel?: string }[];
  help?: string;
}

// The confirm button's words follow the ticks on one checklist field (Alvin v3 leads cards): "Send to {n} leads".
export interface AlvinConfirmCount {
  field: string;
  one: string;
  many: string;
}

// Something Alvin offers to do; nothing happens until the person confirms.
export interface AlvinActionCard {
  id: string;
  type: string;
  title: string;
  confirm_label: string;
  fields: AlvinActionField[];
  notes?: string[];
  // 0 → "Free" (Alvin v3 housekeeping cards: assign, add to group, mark read).
  credits: number;
  confirm_count?: AlvinConfirmCount | null;
  // e.g. "2 for the draft + 5 for the header image" (Alvin v2)
  credits_breakdown?: string | null;
  credits_left?: number;
  // 'running': the action is being done right now (web API claims the card before it runs).
  status: 'proposed' | 'running' | 'done' | 'failed' | 'cancelled';
  problem?: string | null;
  // Done, but only part of it worked: `problem` says what was made (no retry is offered).
  partial?: boolean;
  // Set when done (Alvin v2): what was made, for the "Open campaign" / "Open draft" / … button.
  result?: AlvinActionResultLink | null;
  needs_cards?: number;
  // What confirming did ("Done in N sec"), when the API keeps it on the card (thinking contract §3).
  steps?: AlvinStep[];
  thought_ms?: number;
}

export interface AlvinActionResultLink {
  // leads: the Leads page; lead: that lead's conversation (Alvin v3).
  kind: 'campaign' | 'newsletter' | 'product' | 'campaigns' | 'leads' | 'lead';
  id?: number;
  ids?: number[];
  label: string;
}

// What Alvin is working on (Alvin v2 page context): POST /alvin/messages `context`, GET /alvin/context.
export interface AlvinContextRef {
  type: 'campaign' | 'newsletter' | 'product' | 'lead';
  id: number | string;
  // Sent for a lead (contract §2); the other types are named by the server.
  name?: string;
}

// Alvin v3 (contract §1): what a lookup found, listed under the answer with an Open button per row.
export interface AlvinResultRow {
  id: string;
  label: string;
  sub?: string | null;
  time?: string | null;
  badge?: string | null;
  open?: { kind: 'lead' | 'campaign' | 'product' | 'newsletter'; id: number } | null;
}
export interface AlvinResults {
  title: string;
  total?: number;
  rows: AlvinResultRow[];
  more?: { page: string; label: string } | null;
}

// Alvin v3 (contract §3): a reply Alvin wrote for one lead. Studio only puts it in that lead's message box.
export interface AlvinLeadDraft {
  lead_id: number;
  lead_name?: string | null;
  channel: 'sms' | 'email';
  subject?: string | null;
  body: string;
}

export interface AlvinContextInfo extends AlvinContextRef {
  name: string;
  photo_count?: number;
  suggestions: string[];
}

export interface AlvinActionResult {
  ok: boolean;
  card?: AlvinMessage;
  done?: AlvinMessage;
  code?: string;
  message?: string;
  // The stream ended before its result: the action may still have run (re-read the chat).
  dropped?: boolean;
}

// A finished "Thinking" step as saved on a message (Alvin thinking contract §3).
export interface AlvinStep {
  label: string;
  detail?: string[];
}

export interface AlvinMessage {
  id: number | string;
  role: AlvinRole;
  body: string;
  meta: {
    failed?: boolean;
    links?: AlvinPageLink[];
    attachments?: AlvinAttachmentInfo[];
    action?: AlvinActionCard;
    results?: AlvinResults;
    draft?: AlvinLeadDraft;
    // What Alvin did to answer ("Thought for N sec"), and how long it took (server-measured).
    steps?: AlvinStep[];
    thought_ms?: number;
    [key: string]: unknown;
  };
  created_at: string | null;
}

export interface AlvinConversation {
  messages: AlvinMessage[];
  suggestions: string[];
  // Starter questions per Studio page; pages not listed use `suggestions`.
  suggestions_by_page?: Record<string, string[]>;
  questions_left_today: number;
}

export interface AlvinAnswer {
  question: AlvinMessage;
  answer: AlvinMessage;
  questions_left_today: number;
}

// ok: data is set. Not ok: message says why (dailyLimit when today's free questions are used up).
export interface AlvinSendResult {
  ok: boolean;
  data?: AlvinAnswer;
  dailyLimit?: boolean;
  // 'no_credits' (reading files needs an AI credit), 'file_rejected', 'daily_limit'
  code?: string;
  message?: string;
  // The stream ended before its result: the answer may still have been saved (re-read the chat).
  dropped?: boolean;
}

const NETWORK_ERROR = "Sorry, I couldn't reach Alvin. Check your connection and try again.";

export const alvinAPI = {
  // Never throws: null when the chat couldn't be loaded.
  async getConversation(): Promise<AlvinConversation | null> {
    try {
      // apiRequest's `data` is the whole response body ({ success, data }).
      // cards=3: Studio renders v2 cards + v3 lists/drafts (an older client gets cards read-only).
      const res = await apiRequest<{ data?: AlvinConversation }>(`/alvin/conversation?cards=${ALVIN_CARDS}`, { method: 'GET', skipCache: true } as RequestInit);
      const conv = res.success ? res.data?.data : undefined;
      return conv ? { ...conv, messages: conv.messages ?? [], suggestions: conv.suggestions ?? [] } : null;
    } catch {
      return null;
    }
  },

  // `cards: 3` = Studio renders Alvin v2 cards and v3 lists/drafts/lead cards; always sent.
  // With onStep: asks for the live "Thinking" stream (onStep per step); the result goes through the same handling.
  async send(message: string, page: string | null, context?: AlvinContextRef | null, onStep?: OnAlvinStep): Promise<AlvinSendResult> {
    const body = { message, page, cards: ALVIN_CARDS, ...(context ? { context: contextBody(context) } : {}) };
    try {
      if (onStep) {
        const out = await streamAlvin('/alvin/messages', body, onStep);
        if (out.kind === 'dropped') return { ok: false, dropped: true, message: NETWORK_ERROR };
        if (out.kind === 'expired') return { ok: false, message: 'Authentication token has expired. Please log in again.' };
        return sendResult(await readWrite('/alvin/messages', out.response));
      }
      const res = await apiRequest<{ data?: AlvinAnswer }>('/alvin/messages', {
        method: 'POST',
        body: JSON.stringify(body),
        // A 429 here is the daily question limit or the per-minute throttle: retrying can't help.
        noRateLimitRetry: true,
      } as RequestInit);
      return sendResult(res);
    } catch {
      return { ok: false, dailyLimit: false, message: NETWORK_ERROR };
    }
  },

  // Multipart, so it can't go through apiRequest (which always sends JSON).
  async sendWithFiles(message: string, page: string | null, files: File[], context?: AlvinContextRef | null, onStep?: OnAlvinStep): Promise<AlvinSendResult> {
    const form = new FormData();
    if (message) form.append('message', message);
    if (page) form.append('page', page);
    form.append('cards', String(ALVIN_CARDS));
    if (context) {
      form.append('context[type]', context.type);
      form.append('context[id]', String(context.id));
      if (context.type === 'lead' && context.name) form.append('context[name]', context.name);
    }
    files.forEach((f) => form.append('files[]', f));

    try {
      let res: Response;
      if (onStep) {
        const out = await streamAlvin('/alvin/messages', form, onStep);
        if (out.kind === 'dropped') return { ok: false, dropped: true, message: NETWORK_ERROR };
        if (out.kind === 'expired') return { ok: false, message: 'Your session has ended. Please sign in again.' };
        res = out.response;
      } else {
        const token = localStorage.getItem('stasht_token');
        res = await fetch(`${API_BASE_URL}/alvin/messages`, {
          method: 'POST',
          // The property view too (utils/inventoryView): Alvin offers the main account's cars only from the External view.
          headers: { Accept: 'application/json', ...currentPropertyViewHeaders(), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: form,
        });
      }
      const data = await res.json().catch(() => null);
      return filesResult(res.status, data);
    } catch {
      return { ok: false, message: NETWORK_ERROR };
    }
  },

  // Confirm (with the person's edits) or cancel a confirmation card. Errors still return the updated card.
  // cards: 2 — the web API only lets a client that renders v2 cards confirm a v2 card.
  // With onStep: the live "Working…" steps while it runs (same handling of the result).
  async confirmAction(messageId: number | string, fields: Record<string, unknown>, onStep?: OnAlvinStep): Promise<AlvinActionResult> {
    const path = `/alvin/actions/${messageId}/confirm`;
    const body = { fields, cards: ALVIN_CARDS };
    if (!onStep) return actionCall(path, body);
    try {
      const out = await streamAlvin(path, body, onStep);
      if (out.kind === 'dropped') return { ok: false, dropped: true, message: NETWORK_ERROR };
      if (out.kind === 'expired') return { ok: false, message: 'Authentication token has expired. Please log in again.' };
      return actionResult(await readWrite(path, out.response));
    } catch {
      return { ok: false, message: NETWORK_ERROR };
    }
  },

  async cancelAction(messageId: number | string): Promise<AlvinActionResult> {
    return actionCall(`/alvin/actions/${messageId}/cancel`, { cards: ALVIN_CARDS });
  },

  // The item's name and its chips for the "Working on" strip. 'not_found' = the server refused it (404: gone or not
  // allowed — the strip must go); null = couldn't load (keep what's shown).
  async getContext(type: string, id: number | string): Promise<AlvinContextInfo | 'not_found' | null> {
    try {
      const res = await apiRequest<{ data?: AlvinContextInfo }>(
        `/alvin/context?type=${encodeURIComponent(type)}&id=${encodeURIComponent(String(id))}`,
        { method: 'GET', skipCache: true } as RequestInit,
      );
      if (!res.success && ((res as any).statusCode === 404 || (res as any).statusCode === 403)) return 'not_found';
      const d = res.success ? res.data?.data : undefined;
      return d?.name ? { ...d, suggestions: d.suggestions ?? [] } : null;
    } catch {
      return null;
    }
  },

  async startOver(): Promise<boolean> {
    try {
      const res = await apiRequest('/alvin/conversation/reset', { method: 'POST' });
      return res.success;
    } catch {
      return false;
    }
  },
};

// The context as sent with a message: {type, id}, plus the name for a lead (contract §2).
function contextBody(context: AlvinContextRef): { type: string; id: number; name?: string } {
  return { type: context.type, id: Number(context.id), ...(context.type === 'lead' && context.name ? { name: context.name } : {}) };
}

// A write's response, read as apiRequest reads it (and, as apiRequest does after a write, the GET cache cleared).
async function readWrite(path: string, response: Response): Promise<ApiResponse<any>> {
  const res = await readApiResponse<any>(path, response);
  if (res.success) clearApiCache();
  return res;
}

// POST /alvin/messages (JSON) → the send result. apiRequest's `data` is the whole body ({ success, data }).
function sendResult(res: ApiResponse<{ data?: AlvinAnswer }>): AlvinSendResult {
  const answer = res.success ? res.data?.data : undefined;
  if (answer?.question && answer?.answer) {
    return { ok: true, data: answer };
  }
  const r = res as any;
  return {
    ok: false,
    code: r.code,
    dailyLimit: r.code === 'daily_limit',
    message: r.message || r.error || NETWORK_ERROR,
  };
}

// POST /alvin/messages (multipart) → the send result, from the HTTP status and the JSON body.
function filesResult(status: number, data: any): AlvinSendResult {
  if (status >= 200 && status < 300 && data?.data?.question && data?.data?.answer) {
    return { ok: true, data: data.data };
  }
  if (status === 401) {
    return { ok: false, message: 'Your session has ended. Please sign in again.' };
  }
  if (status === 413) {
    return { ok: false, message: 'These files are too big to send together. Try fewer or smaller files.' };
  }
  if (status === 429 && data?.code !== 'daily_limit') {
    return { ok: false, message: "You're sending messages quickly. Please wait a moment and try again." };
  }
  if (status === 422 && !data?.code && data?.errors && Object.keys(data.errors).some((k) => k.startsWith('files'))) {
    return { ok: false, message: "A file didn't upload. Files can be up to 10 MB (images up to 5 MB), and up to 5 at a time." };
  }
  const firstError = data?.errors ? (Object.values(data.errors)[0] as string[] | undefined)?.[0] : undefined;
  return {
    ok: false,
    code: data?.code,
    dailyLimit: data?.code === 'daily_limit',
    message: (data?.code ? data?.message : firstError || data?.message) || NETWORK_ERROR,
  };
}

async function actionCall(path: string, body: Record<string, unknown>): Promise<AlvinActionResult> {
  try {
    const res = await apiRequest<any>(path, { method: 'POST', body: JSON.stringify(body), noRateLimitRetry: true } as RequestInit);
    return actionResult(res);
  } catch {
    return { ok: false, message: NETWORK_ERROR };
  }
}

// Success: `data` is the whole body ({ success, data }). Errors: the body is spread into the result.
function actionResult(res: ApiResponse<any>): AlvinActionResult {
  const r = res as any;
  const payload = res.success ? r.data?.data : r.data;
  return {
    ok: !!res.success,
    card: payload?.card,
    done: payload?.done,
    code: r.code,
    message: res.success ? undefined : r.message || r.error || NETWORK_ERROR,
  };
}
