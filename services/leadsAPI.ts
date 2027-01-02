import { apiRequest, isPartialAdmin, getPartialAdminEmail } from '../utils/authUtils';
import type { LeadLocation } from '../utils/leadLink';
import { leadViaText } from '../utils/leadVia';

// Fail closed: a session flagged as partial-admin with no email on record is
// corrupted, not "not partial admin" — sending nothing here would let the
// request run unscoped as the full owner. Surface it as an error instead of
// silently escalating access.
const requirePartialAdminEmail = (): string => {
  const email = getPartialAdminEmail();
  if (!email) {
    throw new Error('Partial admin session is missing its email — please sign in again.');
  }
  return email;
};

// Extra body fields for scoped partial-admin sessions — {} otherwise.
const partialAdminBody = (): Record<string, string> =>
  isPartialAdmin() ? { partial_admin_email: requirePartialAdminEmail() } : {};

// Query-string suffix ("&partial_admin_email=..." or "?partial_admin_email=..." or "")
// for GET/DELETE endpoints. Pass '?' when the URL has no existing query string.
const partialAdminQuery = (sep: '?' | '&' = '&'): string =>
  isPartialAdmin() ? `${sep}partial_admin_email=${encodeURIComponent(requirePartialAdminEmail())}` : '';

export interface LeadUser {
  // null for guest leads (photo submitted from a published page, no account) —
  // the backend still fills name/email/phone from the viewer_* columns on the
  // lead row, only `id` is absent.
  id: number | null;
  name: string;
  email: string;
  profile_image?: string;
  // A registered lead's profile colour (their avatar); guests have none (utils/leadAvatar picks one from the name).
  profile_color?: string | null;
  phone_number?: string;
  phone?: string;
  location?: string;
  city?: string;
  country?: string;
}

export interface LeadStory {
  id: number;
  title: string;
}

export interface LeadCommentUser {
  id: number;
  name: string;
  profile_image?: string;
}

export interface LeadComment {
  id: number;
  image_id: number;
  parent_id: number | null;
  description: string;
  created_at: string;
  user: LeadCommentUser;
}

export interface LeadMessageAttachment {
  id: number;
  filename: string;
  content_type: string;
  url: string;
  size: number;
}

// "+ Campaign" picked into the message box (Chris 14 Nov 2026): sent with the message; the server creates the campaign
// on Send and swaps "[campaign link]" in the text for its link.
// 'shopify' = the connected Shopify store's products (shopify_products.id — a different id space from 'product', ticket
// wdy2xh1320); one kind per campaign.
export type CampaignKind = 'vehicle' | 'product' | 'shopify';
export interface ComposerCampaignPick { kind: CampaignKind; ids: number[]; title?: string }

/** The share / start-conversation body key for one kind's ids. */
export function campaignIdsBody(kind: CampaignKind, ids: number[]): { car_ids?: number[]; catalog_item_ids?: number[]; shopify_product_ids?: number[] } {
  if (kind === 'shopify') return { shopify_product_ids: ids };
  return kind === 'product' ? { catalog_item_ids: ids } : { car_ids: ids };
}
export interface SentCampaign { campaign?: { id: number; title: string; url: string; items?: number } }

export interface LeadMessage {
  id: number;
  parent_message_id: number | null;
  direction: 'outbound' | 'inbound';
  channel: 'email' | 'sms' | 'app' | 'widget';
  body: string;
  subject?: string | null;
  status: string;
  provider_message_id?: string | null;
  sent_at: string;
  attachments?: LeadMessageAttachment[];
  // The website widget's after-hours AI wrote it (a reply or its after-hours notice).
  is_ai?: boolean;
  // Who on the team wrote an outbound reply (several people answer one lead), null for the AI / inbound.
  sender_name?: string | null;
  // The business's own texting number an outbound SMS left from (e.g. Royal Wood's main line); null = the shared number.
  sent_from?: string | null;
  // Set on a scripted Front Desk flow bubble (Task 12); null/absent on every other message.
  flow_step_id?: string | null;
}

// One conversation flow a visitor went through, with the answers collected (newest run first in the thread).
export type FlowRunStatus = 'running' | 'completed' | 'handed_off' | 'exited' | 'stopped';
// kind 'handoff' = where a Team handoff sent the conversation (answer "Handed to {name}"); kind 'questions' = a Visitor
// question's count (answer "{n} questions asked" / "No questions", shown under the step's title).
// kind 'form' = a quote form (2 Jan 2027): its fields and the answer message's files.
export interface FlowRunAnswerField { id?: string; label: string; type: string; value: string }
export interface FlowRunAnswerFile { id?: number; filename: string; content_type: string; url: string; size?: number }
export interface FlowRunAnswer { title: string; prompt: string; answer: string; kind?: string; fields?: FlowRunAnswerField[]; files?: FlowRunAnswerFile[] }
export interface FlowRun {
  id: number;
  flow_name: string;
  status: FlowRunStatus;
  started_at?: string | null;
  answers: FlowRunAnswer[];
}

// A line in the thread that isn't a message: "Linda joined" (Chris 13 Nov 2026 evening).
export interface LeadThreadEvent {
  type: 'joined';
  user_id: number;
  body: string;
  at: string;
}

export interface Lead {
  id: number;
  // null when there's no viewer account AND no guest details on the lead row
  // (rare/malformed rows); guest leads still populate this from viewer_* columns.
  user: LeadUser | null;
  // Leads list (30 Dec 2026): how to call the lead ("Website visitor" for a no-form website chat with no name, phone
  // or email — user is null then) and whether it can be texted or emailed. Read through utils/leadDisplay.
  display_name?: string | null;
  has_contact?: boolean;
  // The lead's own endpoint may send the raw guest columns instead of a user block.
  viewer_name?: string | null;
  viewer_email?: string | null;
  viewer_phone?: string | null;
  // null for a direct lead started from "+ Send Message" without a campaign.
  story: LeadStory | null;
  // The lead's campaign was deleted: the lead stays listed and story keeps its
  // title, shown with a "Campaign deleted" tag (ClickUp wdy2xh2a38).
  campaign_deleted?: boolean;
  // 'widget' = captured by the Contact Us website widget (no campaign, no account).
  source?: 'memory' | 'widget';
  // Chris 7 Nov: a direct lead made from a newsletter list — its "Via" line reads "List: <name>".
  source_list?: { id: number; name: string; added_at?: string | null } | null;
  status: 'hot' | 'warm' | 'cold' | 'visited' | 'sold' | null;
  engagement: number;
  comments: LeadComment[];
  messages_count?: number;
  sent_count?: number;
  unread_count?: number;
  comment_unread_count?: number;
  last_engaged_at: string;
  first_seen_at: string;
  // True when the current user can see this lead but not message it (e.g. a rep
  // looking at an unassigned lead they haven't accepted) — read-only in the UI.
  // Backend sets it to !can_message (spec 2026-09-23).
  is_rollup?: boolean;
  // Lead assignment / inbox fields (spec 2026-09-23 "Leads inbox & assignment").
  property_id?: number | null;
  assignee?: LeadAssignee | null;
  latest_message?: LeadLatestMessage | null;
  last_activity_at?: string | null;
  can_message?: boolean;
  can_assign?: boolean;
  // Switched in as an Admin / Partial Admin and the owner only holds this widget lead on arrival, or the owner looking at
  // an Open lead (Chris 11 Nov 2026): it can be accepted.
  can_accept?: boolean;
  can_delete?: boolean;
  // Another account's lead in your own Leads list (team leads, Chris 10 Nov 2026): the business it is for. Null for
  // your own account's leads.
  account?: { owner_id: number; name: string | null } | null;
  // Nobody has taken it yet (the owner's arrival hold, or unassigned; Chris 11 Nov 2026): shown as "Open" in every
  // view, not as the owner's. released_from: the person it was released from when they were offline and the visitor wrote again.
  waiting?: boolean;
  released_from?: { id: number; name: string | null } | null;
  // Someone else on the team has it (Chris 13 Nov 2026): shown "Claimed" (who: assignee). can_open false: this person
  // may no longer open it (no message text is sent). can_remove: "Remove" hides it from their own list only.
  claimed?: boolean;
  can_open?: boolean;
  can_remove?: boolean;
  // Join (Chris 13 Nov 2026 evening): can_join — offered "Join" on a lead someone else claimed; joined — they did, so
  // they read and reply to it as themselves (the claimer stays the assignee; the row stays "Claimed").
  joined?: boolean;
  can_join?: boolean;
  // The conversation header's "Read" button (mark unread for everyone): marked_unread — marked and not opened by
  // this person since (unread_count is then at least 1); can_mark_unread — the button is offered.
  marked_unread?: boolean;
  can_mark_unread?: boolean;
  // Answered YES to "Want to see more like this?" (Chris 14 Nov 2026): the "Wants more" tag.
  wants_more?: boolean;
  // Ask us… (Chris, 9 Dec 2026): the product whose "Ask us…" button started this lead; null / absent otherwise.
  ask_product?: { id: number; title: string; url: string | null } | null;
  // Ask us… as a conversation (Chris, 12 Dec 2026): came in as a quote request or a question handed to a rep; null /
  // absent otherwise (or before the API's SQL). The "Quote" / "Rep" badge beside the product.
  ask_intent?: 'quote' | 'handover' | null;
  // Opted out (texted STOP, said NO to a Storeel, or unsubscribed from Leads email): the API refuses texts and emails.
  opted_out?: boolean;
  opted_out_at?: string | null;
  // When they texted STOP (their number is on the stop list), else null: the "Texts off" tag (Chris 17 Nov 2026).
  texts_stopped_at?: string | null;
  // Shared note (ClickUp wdy2xh13mn): readable by anyone who sees the lead.
  notes?: string | null;
  notes_updated_at?: string | null;
  notes_updated_by?: { id: number; name: string | null } | null;
}

// Website chat (ClickUp wdy2xh2upu): whether the widget's AI assistant answers this chat, and which
// person is handling it instead (they pressed "Take over" or replied in the last 12 h). Null when the AI answers.
export interface WidgetAiState {
  ai_enabled: boolean;
  assistant_name: string;
  handled_by: { user_id: number; name: string; is_me: boolean } | null;
  // A flow's Team handoff step is waiting for a person and nobody holds the chat (key only present when true).
  handoff_waiting?: boolean;
  // Chip has used this chat's replies for today, so he stays quiet (Deepak 16 Dec 2026; key only present when true).
  limit_reached?: boolean;
}

export interface LeadAssignee {
  id: number;
  name: string | null;
  profile_color: string | null;
  // Their uploaded profile photo (https), or null: initials on profile_color are shown instead.
  avatar_url?: string | null;
}

export interface LeadLatestMessage {
  body: string;
  direction: 'inbound' | 'outbound';
  channel: 'sms' | 'email' | 'app' | 'widget';
  sender_name: string | null;
  sent_at: string | null;
  attachment_name: string | null;
}

export interface AssignableUser extends LeadAssignee {
  role: 'owner' | 'admin' | 'rep' | string;
}

/** Text for a lead's "Via" line: its campaign, the website widget, its newsletter list, or a direct message. */
export function leadViaLabel(lead: Pick<Lead, 'story' | 'source' | 'source_list'>): string {
  return leadViaText(lead);
}

/** The "Via" line as plain text (tooltips), noting a deleted campaign. */
export function leadViaTitle(lead: Pick<Lead, 'story' | 'source' | 'source_list' | 'campaign_deleted'>): string {
  return lead.campaign_deleted ? `${leadViaLabel(lead)} (campaign deleted)` : leadViaLabel(lead);
}

/** Display label for a lead message's channel: Email, Website chat (Contact Us widget), Enquiry, else SMS. */
export function messageChannelLabel(channel: LeadMessage['channel'] | string | null | undefined, body?: string | null): string {
  if (channel === 'email') return 'Email';
  // A product's Enquire button (16 Nov) stores its message on the widget channel (no schema change): label it as what it is.
  if (channel === 'widget' && typeof body === 'string' && body.startsWith('Enquiry about ')) return 'Enquiry';
  if (channel === 'widget') return 'Website chat';
  return 'SMS';
}

export interface StartConversationPayload {
  channel: 'sms' | 'email';
  phone?: string;
  email?: string;
  name?: string;
  subject?: string;
  // May be '' when car_ids is set — the server then uses Share New Cars' wording.
  body: string;
  property_id?: number | string;
  // 'account': sent as the business itself (filed under no property, signed by the account) — "Send as" (20 Nov 2026).
  send_as?: 'account';
  memory_id?: number | string;
  // "+ Campaign": cars for a NEW campaign whose link goes out with the message.
  car_ids?: number[];
  // ...or Website Catalogue products (one kind per send).
  catalog_item_ids?: number[];
  // ...or Shopify products (shopify_products.id).
  shopify_product_ids?: number[];
  campaign_title?: string;
}

// Present only when the request sent `page` — the backend omits it otherwise.
export interface LeadsMeta {
  page: number;
  per_page: number;
  total_pages: number;
}

// An External (salesperson) account of this account, for the Leads staff dropdown (Chris 2 Dec 2026).
export interface StaffAccount { id: number; name: string | null; profile_image: string | null; profile_color: string | null }

export interface LeadsResponse {
  total: number;
  // Additive fields (Task M4): per-status breakdown and combined sent+received
  // message count across the full filtered/scoped result set — always present,
  // backend-computed pre-pagination so they're correct even when `leads` only
  // holds the current page. Optional here defensively (older cached responses,
  // partial mocks in tests).
  status_counts?: Partial<Record<'hot' | 'warm' | 'cold' | 'visited' | 'sold', number>>;
  messages_total?: number;
  // Open / Closed (archived) counts for the same filters — drives the tab labels.
  tab_counts?: { open: number; closed: number };
  // Signed in as yourself and on another account's team (Chris 11 Nov 2026): the list shows your leads + new ones;
  // can_see_all (a full Admin) adds "Assigned to: Anyone" (team=all). Null otherwise.
  team_leads?: { staff: boolean; can_see_all: boolean; scope: 'mine_and_new' | 'all' } | null;
  // This account's External (salesperson) accounts; empty for everyone else.
  staff_accounts?: StaffAccount[];
  leads: Lead[];
  meta?: LeadsMeta;
}

// Points the lead drawer at a specific message/comment to scroll-to + highlight.
export interface CommentaryTarget {
  kind: 'message' | 'comment';
  id: number;
}

export interface LeadGroupMember {
  lead_id: number;
  status: 'hot' | 'warm' | 'cold' | 'visited' | 'sold' | null;
  /** null when a lead with no account left no name, email or phone; id and name are null for a guest. */
  user: {
    id: number | null;
    name: string | null;
    email: string | null;
    profile_image?: string | null;
    phone_number?: string | null;
  } | null;
  has_email: boolean;
  has_phone: boolean;
}

// A past broadcast sent to the group (returned by GET /lead-groups/{id}).
export interface LeadGroupBroadcast {
  broadcast_id: string;
  subject: string;
  body: string;
  channels: string[];
  recipient_count: number;
  sent_at: string;
  attachments?: LeadMessageAttachment[];
}

export interface LeadGroup {
  id: number;
  name: string;
  member_count: number;
  created_at: string;
  updated_at: string;
  members: LeadGroupMember[];
  messages?: LeadGroupBroadcast[];
}

// Lightweight member preview included in the GET /lead-groups list response.
export interface LeadGroupMemberPreview {
  lead_id: number;
  /** null for a lead with no account (LeadGroupsController@index): show utils/leadNames groupMemberName. */
  name: string | null;
  profile_image: string | null;
  email?: string | null;
  phone?: string | null;
}

// Response from POST /lead-groups/{id}/broadcast. Note: sent/skipped_no_channel/
// failed are arrays of per-lead results; the integer counts live in `summary`.
export interface BroadcastResult {
  group_id: number;
  sent: unknown[];
  skipped_no_channel: unknown[];
  failed: unknown[];
  summary: { total: number; sent: number; skipped: number; failed: number };
}

// Summary row returned by GET /lead-groups (with a members preview for avatars).
export interface LeadGroupSummary {
  id: number;
  name: string;
  member_count: number;
  members: LeadGroupMemberPreview[];
  created_at: string;
  updated_at: string;
}

// ── My Conversations (viewer side) ─────────────────────────────────────────
export interface ConversationOwner {
  id: number;
  name: string;
  profile_image?: string;
}

export interface ConversationLastMessage {
  body: string;
  from_me: boolean;
  channel: string;
  sent_at: string;
}

export interface Conversation {
  lead_id: number;
  owner: ConversationOwner;
  // null for a direct conversation with no campaign.
  story: { id: number; title: string } | null;
  campaign_deleted?: boolean;
  last_message: ConversationLastMessage | null;
  unread_count: number;
  last_message_at: string;
}

export interface ConversationMessage {
  id?: number;
  from_me: boolean;
  channel: string;
  body: string;
  sent_at: string;
}

// The Leads page's background refresh (utils/livePoll): skipCache bypasses apiRequest's 15 s GET cache, signal lets
// a filter change or unmount cancel it.
export type LiveRequestInit = { signal?: AbortSignal; skipCache?: boolean };

export const leadsAPI = {
  getLeads: async (params?: {
    search?: string;
    status?: string;
    sort?: 'name' | 'last_engaged' | 'first_seen' | 'status';
    direction?: 'asc' | 'desc';
    page?: number;
    per_page?: number;
    // Closed tab (archived leads). The legacy status==='archived' still works.
    archived?: boolean;
    // any = has an assignee; default = Anyone for owners / "Me + new" for staff (Chris 11 Nov 2026). Omitted = every lead.
    // One choice or several, comma-separated (unioned): 'any,open', 'me,open', '42,unassigned'…
    assigned?: string | number;
    // A full Admin's "Assigned to: Anyone": every lead of the accounts they help run.
    team?: 'all';
    // One lead by id, ignoring the list filters (still only leads this user may see).
    leadId?: number;
    // One External (salesperson) account: the leads it owns or is working (the staff dropdown).
    account?: number | null;
  }, init?: LiveRequestInit) => {
    const query = new URLSearchParams();
    if (params?.leadId != null) query.append('lead_id', String(params.leadId));
    if (params?.search?.trim()) query.append('search', params.search.trim());
    if (params?.status === 'archived' || params?.archived) {
      query.append('archived', '1');
    }
    if (params?.status && params.status !== 'all' && params.status !== 'archived') {
      query.append('status', params.status);
    }
    if (params?.assigned != null) query.append('assigned', String(params.assigned));
    if (params?.team === 'all') query.append('team', 'all');
    if (params?.account != null && params?.leadId == null) query.append('account', String(params.account));
    if (params?.sort) query.append('sort', params.sort);
    if (params?.direction) query.append('direction', params.direction);
    if (params?.page != null) query.append('page', String(params.page));
    if (params?.per_page != null) query.append('per_page', String(params.per_page));
    if (isPartialAdmin()) query.append('partial_admin_email', getPartialAdminEmail());
    const url = `/leads${query.toString() ? `?${query.toString()}` : ''}`;
    return apiRequest<LeadsResponse>(url, { method: 'GET', ...init });
  },

  // Lead assignment (spec 2026-09-23). accept → 409 {message, taken_by} when
  // another teammate got there first; apiRequest surfaces that as success:false.
  // Where a lead lives and whether the person signed in may switch into its account (web API 10 Nov 2026,
  // utils/leadLink): used when a lead link opens a lead that isn't in this account's list.
  locateLead: async (leadId: number) => {
    return apiRequest<LeadLocation>(`/leads/${leadId}/locate`, { method: 'GET' });
  },

  acceptLead: async (leadId: number) => {
    return apiRequest<{ lead_id: number; assignee: LeadAssignee | null; taken_by?: LeadAssignee; message?: string; can_assign?: boolean }>(
      `/leads/${leadId}/accept`, { method: 'POST' },
    );
  },

  // A lead someone else on the team claimed: hide it from MY list only (Chris 13 Nov 2026). Nothing is deleted.
  removeFromMyList: async (leadId: number) => {
    return apiRequest<{ lead_id: number; removed: boolean }>(`/leads/${leadId}/remove-from-my-list`, { method: 'POST' });
  },

  // Join a lead someone else on the team claimed: read and reply to it as yourself (Chris 13 Nov 2026 evening).
  joinLead: async (leadId: number) => {
    return apiRequest<{ lead_id: number; joined: boolean }>(`/leads/${leadId}/join`, { method: 'POST' });
  },

  // The conversation header's "Read" button: unread for everyone on the team until each of them opens it.
  markUnread: async (leadId: number) => {
    return apiRequest<{ lead_id: number; marked_unread: boolean }>(`/leads/${leadId}/messages/mark-unread`, { method: 'POST' });
  },

  assignLead: async (leadId: number, userId: number | null) => {
    return apiRequest<{ lead_id: number; assignee: LeadAssignee | null }>(`/leads/${leadId}/assign`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
  },

  getAssignableUsers: async (leadId: number) => {
    return apiRequest<{ users: AssignableUser[] }>(`/leads/${leadId}/assignable-users`, { method: 'GET', skipCache: true } as RequestInit);
  },

  // Save the lead's shared note; blank clears it. Max 2000 characters.
  updateNotes: async (leadId: number, notes: string) => {
    return apiRequest<{ notes: string | null; notes_updated_at: string; notes_updated_by: { id: number; name: string | null } }>(
      `/leads/${leadId}/notes`, { method: 'PATCH', body: JSON.stringify({ notes }) },
    );
  },

  // Rename a lead from Contact Details (Chris 14 Nov 2026). Only this lead; guests only (a Stasht user keeps their own name).
  updateName: async (leadId: number, name: string) => {
    return apiRequest<{ id: number; name: string }>(
      `/leads/${leadId}/name`, { method: 'PATCH', body: JSON.stringify({ name, ...partialAdminBody() }) },
    );
  },

  // "+ Send Message": new SMS/email conversation; reuses the contact's lead if one exists.
  startConversation: async (payload: StartConversationPayload) => {
    return apiRequest<{ lead_id: number; created: boolean; message_id: number }>('/leads/start-conversation', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateLeadStatus: async (leadId: number, status: 'hot' | 'warm' | 'cold' | 'visited' | 'sold' | null) => {
    return apiRequest(`/leads/${leadId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, ...partialAdminBody() }),
    });
  },

  // `fresh` bypasses apiRequest's 15s GET cache — a thread must never show a stale copy
  // (opening a lead, Refresh, and the live poll in LeadDetailDrawer all pass it), otherwise a
  // customer's reply can sit unseen for up to 15s.
  // visitor_online: a Contact Us widget lead whose widget checked in within the last 20 s
  // ("On your website now"; false for every other lead).
  getMessages: async (leadId: number, fresh = false) => {
    return apiRequest<{ messages: LeadMessage[]; events?: LeadThreadEvent[]; visitor_online?: boolean; widget_ai?: WidgetAiState | null; flow_runs?: FlowRun[] }>(
      `/leads/${leadId}/messages${partialAdminQuery('?')}`,
      { method: 'GET', ...(fresh ? { skipCache: true } : {}) } as RequestInit,
    );
  },

  // POST /api/react/leads/{id}/ai-suggest — generate a suggested message.
  // no_credit:true (retry) regenerates without consuming a credit.
  aiSuggest: async (leadId: number, action: string, noCredit = false) => {
    return apiRequest<{ message?: string; credits_remaining?: number }>(`/leads/${leadId}/ai-suggest`, {
      method: 'POST',
      body: JSON.stringify({ action, no_credit: noCredit, ...partialAdminBody() }),
    });
  },

  // POST /api/react/lead-groups — create a persistent group from selected leads.
  // lead_ids are leads.id values (the id from GET /leads), not viewer user ids.
  createLeadGroup: async (name: string, leadIds: number[]) => {
    return apiRequest<LeadGroup>('/lead-groups', {
      method: 'POST',
      body: JSON.stringify({ name, lead_ids: [...new Set(leadIds)], ...partialAdminBody() }),
    });
  },

  // POST /api/react/lead-groups/ai-suggest — generate a group message.
  // groupId is sent only when the group already exists (the drawer); the create
  // modal omits it. no_credit:true = free retry.
  aiSuggestGroup: async (action: string, noCredit = false, groupId?: number) => {
    const body: Record<string, unknown> = { action, no_credit: noCredit, ...partialAdminBody() };
    if (groupId != null) body.group_id = groupId;
    return apiRequest<{ message?: string; credits_remaining?: number }>(`/lead-groups/ai-suggest`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  // GET /api/react/lead-groups — list of groups (summary, no members).
  getLeadGroups: async (init?: LiveRequestInit) => {
    return apiRequest<LeadGroupSummary[] | { groups: LeadGroupSummary[] }>(`/lead-groups${partialAdminQuery('?')}`, { method: 'GET', ...init });
  },

  // GET /api/react/lead-groups/{id} — one group with its members.
  getLeadGroup: async (id: number) => {
    return apiRequest<LeadGroup | { group: LeadGroup }>(`/lead-groups/${id}${partialAdminQuery('?')}`, { method: 'GET' });
  },

  // GET /api/react/my-conversations — conversations where I'm the viewer.
  getMyConversations: async (init?: LiveRequestInit) => {
    return apiRequest<{ total: number; conversations: Conversation[] }>(`/my-conversations${partialAdminQuery('?')}`, { method: 'GET', ...init });
  },

  // GET /api/react/my-conversations/{lead_id}/messages — thread (auto-marks read).
  getConversationMessages: async (leadId: number) => {
    return apiRequest<{ messages: ConversationMessage[] } | ConversationMessage[]>(
      `/my-conversations/${leadId}/messages${partialAdminQuery('?')}`,
      { method: 'GET' }
    );
  },

  // POST /api/react/my-conversations/{lead_id}/reply — viewer replies in-app.
  // NOTE: no idempotencyKey param — this route is served by a different
  // controller (MyConversationsController) than the lead-messaging endpoints
  // above and does not implement server-side idempotency. Double-send
  // protection for this call site is a client-side guard only (see
  // ConversationDrawer.handleSend).
  replyToConversation: async (leadId: number, body: string) => {
    return apiRequest(`/my-conversations/${leadId}/reply`, {
      method: 'POST',
      body: JSON.stringify({ body, ...partialAdminBody() }),
    });
  },

  // POST /api/react/my-conversations/{lead_id}/mark-read — mark owner messages read.
  markConversationRead: async (leadId: number) => {
    return apiRequest(`/my-conversations/${leadId}/mark-read`, {
      method: 'POST',
      body: JSON.stringify({ ...partialAdminBody() }),
    });
  },

  // POST /api/react/lead-groups/{id}/broadcast — send one message to the whole
  // group; the server fans out to each member (email if available, else SMS).
  // idempotencyKey (optional): when set, sent as idempotency_key so a retried
  // request (e.g. double Enter/click) is deduped server-side (Task B3).
  broadcastToGroup: async (
    groupId: number,
    message: string,
    attachments?: { filename: string; data: string }[],
    idempotencyKey?: string,
  ) => {
    return apiRequest<BroadcastResult>(
      `/lead-groups/${groupId}/broadcast`,
      {
        method: 'POST',
        body: JSON.stringify({
          body: message,
          ...(attachments && attachments.length ? { attachments } : {}),
          ...partialAdminBody(),
          ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
        }),
      }
    );
  },

  // idempotencyKey (optional): see broadcastToGroup above. attachments make it
  // a picture message (MMS): JPG/PNG/GIF/PDF, 5 MB in total (server-checked).
  sendSMS: async (
    leadId: number,
    body: string,
    idempotencyKey?: string,
    attachments?: { filename: string; data: string }[],
    campaign?: ComposerCampaignPick,
    memoryId?: number | null,
  ) => {
    return apiRequest<LeadMessage & SentCampaign>(`/leads/${leadId}/messages/sms`, {
      method: 'POST',
      body: JSON.stringify({
        body,
        ...(attachments && attachments.length ? { attachments } : {}),
        ...(campaign ? { campaign } : {}),
        // an existing campaign whose link is in the text: sent as the lead's tracked link (23 Nov 2026, G)
        ...(!campaign && memoryId ? { memory_id: memoryId } : {}),
        ...partialAdminBody(),
        ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
      }),
    });
  },

  // idempotencyKey (optional): see broadcastToGroup above.
  sendEmail: async (
    leadId: number,
    subject: string,
    body: string,
    attachments?: { filename: string; data: string }[],
    idempotencyKey?: string,
    campaign?: ComposerCampaignPick,
    memoryId?: number | null,
  ) => {
    return apiRequest<LeadMessage & SentCampaign>(`/leads/${leadId}/messages/email`, {
      method: 'POST',
      body: JSON.stringify({
        subject,
        body,
        ...(attachments && attachments.length ? { attachments } : {}),
        ...(campaign ? { campaign } : {}),
        ...(!campaign && memoryId ? { memory_id: memoryId } : {}),
        ...partialAdminBody(),
        ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
      }),
    });
  },

  // Website chat (Contact Us widget, spec 2026-09-29): the reply shows in the visitor's widget
  // within seconds. 409 {code: 'visitor_offline'} once they've left the site (nothing is sent),
  // 422 for a lead that didn't come from the widget. Same attachments shape as sendSMS: up to 3
  // photos (JPG, PNG, GIF, WebP) or PDFs. idempotencyKey: see broadcastToGroup above.
  sendChat: async (
    leadId: number,
    body: string,
    idempotencyKey?: string,
    attachments?: { filename: string; data: string }[],
    campaign?: ComposerCampaignPick,
    memoryId?: number | null,
  ) => {
    return apiRequest<LeadMessage & SentCampaign>(`/leads/${leadId}/messages/chat`, {
      method: 'POST',
      body: JSON.stringify({
        body,
        ...(attachments && attachments.length ? { attachments } : {}),
        ...(campaign ? { campaign } : {}),
        ...(!campaign && memoryId ? { memory_id: memoryId } : {}),
        ...partialAdminBody(),
        ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
      }),
    });
  },

  // Website chat (ClickUp wdy2xh2upu): stop the AI assistant answering this chat at once (no message
  // is sent; the visitor's widget shows "{name} has joined the conversation"), or let it answer again
  // from the visitor's next message. Same rights as sendChat; 422 {code: 'ai_off'} when the AI is off.
  takeOverChat: async (leadId: number) => {
    return apiRequest<{ widget_ai: WidgetAiState }>(`/leads/${leadId}/widget-ai/take-over`, {
      method: 'POST',
      body: JSON.stringify({ ...partialAdminBody() }),
    });
  },

  handBackChat: async (leadId: number) => {
    return apiRequest<{ widget_ai: WidgetAiState }>(`/leads/${leadId}/widget-ai/hand-back`, {
      method: 'POST',
      body: JSON.stringify({ ...partialAdminBody() }),
    });
  },

  // Join a website chat a teammate is handling (Chris 17 Dec 2026): you become the one handling it (the visitor's
  // widget shows "{name} has joined the conversation"); the lead's assignee stays. Works with the AI on or off.
  joinChat: async (leadId: number) => {
    return apiRequest<{ widget_ai: WidgetAiState }>(`/leads/${leadId}/widget-ai/join`, {
      method: 'POST',
      body: JSON.stringify({ ...partialAdminBody() }),
    });
  },

  // "Share new cars" — puts cars from the dealer's own inventory (GET /cars) into
  // a NEW campaign (named `title`; the server defaults it to "Vehicles Just for
  // You") and sends the lead that campaign's own link. Never appends to the
  // lead's existing campaign (Chris, 2026-09-20). Same endpoint the mobile app's
  // Share New Cars sheet uses.
  // GET /leads/campaign-sources: what "+ Campaign" offers this account — Products when a Website Catalogue is
  // connected, Vehicles when it has a car inventory (Deepak, 13 Nov 2026).
  // "+ Campaign" into the message box (Chris 14 Nov 2026): the wording for the picked items, with `placeholder`
  // ("[campaign link]") where the link goes. Creates nothing — the campaign is made when the message is sent.
  campaignDraft: async (kind: CampaignKind, ids: number[]) => {
    return apiRequest<{ body: string; count: number; placeholder: string }>('/leads/campaign-draft', {
      method: 'POST',
      body: JSON.stringify({ kind, ids }),
    });
  },

  getCampaignSources: async () => {
    return apiRequest<any>('/leads/campaign-sources', { method: 'GET' });
  },

  // ids are vehicle ids, Website Catalogue / manual product ids when kind is 'product', or Shopify product ids when
  // 'shopify' (one kind per share).
  shareCars: async (leadId: number, carIds: number[], title?: string, kind: CampaignKind = 'vehicle') => {
    return apiRequest<{
      message: string;
      cars_added: number;
      cars_total: number;
      channels: string[];
      campaign?: { id: number; title: string; url: string };
    }>(
      `/leads/${leadId}/share-cars`,
      {
        method: 'POST',
        body: JSON.stringify({ ...campaignIdsBody(kind, carIds), ...(title ? { title } : {}), ...partialAdminBody() }),
      },
    );
  },

  markRead: async (leadId: number) => {
    return apiRequest<{ marked_read: number }>(`/leads/${leadId}/messages/mark-read`, {
      method: 'POST',
      body: JSON.stringify({ ...partialAdminBody() }),
    });
  },

  // Chris 16 Nov 2026: "bulk marked as read". Each lead is read as opening it would; ones this person can't see are skipped.
  markReadBulk: async (leadIds: number[]) => {
    return apiRequest<{ marked_lead_ids: number[]; marked: number }>(`/leads/bulk/mark-read`, {
      method: 'POST',
      body: JSON.stringify({ lead_ids: leadIds, ...partialAdminBody() }),
    });
  },

  // Chris 16 Dec 2026: close (closed true) or reopen the chosen leads; each goes by its own Close button's rules, the
  // rest are skipped (a teammate accepts a lead first).
  closeBulk: async (leadIds: number[], closed: boolean) => {
    return apiRequest<{ lead_ids: number[]; count: number; skipped: number; closed: boolean }>(`/leads/bulk/close`, {
      method: 'POST',
      body: JSON.stringify({ lead_ids: leadIds, closed, ...partialAdminBody() }),
    });
  },

  // Delete the chosen Closed leads for good (Chris 2 Jan 2027). Open leads and ones this person may not delete are skipped.
  deleteBulk: async (leadIds: number[]) => {
    return apiRequest<{ lead_ids: number[]; deleted: number; skipped: number }>(`/leads/bulk/delete`, {
      method: 'POST',
      body: JSON.stringify({ lead_ids: leadIds, ...partialAdminBody() }),
    });
  },

  markCommentsRead: async (leadId: number) => {
    return apiRequest<{ marked_read: number }>(`/leads/${leadId}/comments/mark-read`, {
      method: 'POST',
      body: JSON.stringify({ ...partialAdminBody() }),
    });
  },

  deleteLead: async (leadId: number) => {
    return apiRequest<{ message: string }>(`/leads/${leadId}${partialAdminQuery('?')}`, { method: 'DELETE' });
  },

  archiveLead: async (leadId: number) => {
    return apiRequest<{ id: number; is_archived: boolean }>(`/leads/${leadId}/archive`, {
      method: 'POST',
      body: JSON.stringify({ ...partialAdminBody() }),
    });
  },

  // idempotencyKey (optional): see broadcastToGroup above.
  replyToMessage: async (leadId: number, messageId: number, body: string, idempotencyKey?: string) => {
    return apiRequest<LeadMessage>(`/leads/${leadId}/messages/${messageId}/reply`, {
      method: 'POST',
      body: JSON.stringify({ body, ...partialAdminBody(), ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}) }),
    });
  },

  // NOTE: no idempotencyKey param — this hits /memory-images/comments (a
  // non-lead endpoint with no server-side idempotency support). Double-send
  // protection for this call site is a client-side guard only (see
  // LeadDetailDrawer.handleCommentReplySubmit).
  replyToComment: async (imageId: number, comment: string, parentId: number) => {
    return apiRequest('/memory-images/comments', {
      method: 'POST',
      body: JSON.stringify({ image_id: imageId, comment, parent_id: parentId, ...partialAdminBody() }),
    });
  },

  // GET /leads/unread-count — the Sidebar's Leads badge and the Leads page cards. Scoped like getLeads (a switched-in
  // Partial Admin sends partial_admin_email), so the badge never counts a lead their list can't show (Chris 11 Nov 2026).
  getUnreadCount: async () => {
    return apiRequest<any>(`/leads/unread-count${partialAdminQuery('?')}`, { method: 'GET' });
  },

  // GET /leads/admin-accounts-unread — the Leads quick switch (14 Nov 2026): the signed-in person's own Admin / Partial
  // Admin accounts with each one's unread count as its Leads view would show them (utils/leadsQuickSwitch.ts).
  getAdminAccountsUnread: async (fresh = false) => {
    return apiRequest<{ accounts: Array<{ owner_id: number; name: string; email: string; profile_image: string | null; profile_color: string | null; role: 'admin' | 'partial_admin'; unread: number | null }> }>(
      '/leads/admin-accounts-unread',
      { method: 'GET', ...(fresh ? { skipCache: true } : {}) } as RequestInit,
    );
  },
};
