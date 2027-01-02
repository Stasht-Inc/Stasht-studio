import React, { useState, useEffect, useRef } from 'react';
import { groupMemberName, initialsOf } from '../utils/leadNames';
import { NO_CONTACT_DETAILS, WEBSITE_VISITOR, leadDisplayName as leadDisplayNameOf, leadHasContact } from '../utils/leadDisplay';
import { ArchiveRestore, Ban, Search, X, MoreHorizontal, MessageSquare, Clock, RefreshCw, Trash2, Archive, Check, CheckCheck, Loader2, Send, Users, ChevronLeft, Sparkles, Heart, Gift, Calendar, MessageCircle, ThumbsUp, TrendingUp, Lightbulb, UserRound, MapPin, CheckCircle2, SlidersHorizontal } from 'lucide-react';
import { useMemoryLimit, recheckMemoryLimit } from '../hooks/useMemoryLimit';
import { useDialogBehavior } from '../hooks/useDialogBehavior';
import { toast } from 'sonner';
import { Input } from './ui/input';
import { Button } from './ui/button';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from './ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from './ui/dropdown-menu';
import { leadsAPI, Lead, LeadsResponse, LeadMessage, CommentaryTarget, LeadGroupSummary, LeadGroup, Conversation, messageChannelLabel } from '../services/leadsAPI';
import { mapLimit } from '../utils/requestLimit';
import { createLivePoller, reconcileList, sameValue, type LivePoller } from '../utils/livePoll';
import { clearApiCache } from '../utils/authUtils';
import { leadLinkAction, leadLinkUrl, NOT_AVAILABLE } from '../utils/leadLink';
import { switchAccount, switchIntoAccountForLead } from './AccountChoiceModal';
import LeadsInboxTable, { choosableLeadIds } from './leads/LeadsInboxTable';
import CampaignDeletedTag from './leads/CampaignDeletedTag';
import LeadConfirmDialog, { type LeadConfirmKind } from './leads/LeadConfirmDialog';
import { bulkDeleteResult, deletableChosen, pageAfterDelete, showBulkDelete } from './leads/bulkDelete';
import LeadsFilterSheet from './leads/LeadsFilterSheet';
import LeadsStaffSwitch from './leads/LeadsStaffSwitch';
import type { StaffAccount } from '../services/leadsAPI';
import { assignedParams } from '../utils/leadsAssignedFilter';
import AssignedFilterMenu from './leads/AssignedFilterMenu';
import PullToRefreshIndicator from './PullToRefreshIndicator';
import { usePullToRefresh } from '../hooks/usePullToRefresh';
import { useIsMobile } from './ui/use-mobile';
import { useIsStarterPlan } from '../hooks/usePlan';
import ListsTab, { type ListsTabHandle } from './leads/lists/ListsTab';
import { useContactLists } from './leads/lists/useContactLists';

const STATUS_TRIGGER_CLASS: Record<string, string> = {
  hot: 'bg-red-100 text-red-600 border-red-200 hover:bg-red-100 focus:ring-0',
  warm: 'bg-orange-100 text-orange-500 border-orange-200 hover:bg-orange-100 focus:ring-0',
  cold: 'bg-blue-100 text-blue-500 border-blue-200 hover:bg-blue-100 focus:ring-0',
  visited: 'bg-purple-100 text-purple-600 border-purple-200 hover:bg-purple-100 focus:ring-0',
  sold: 'bg-green-100 text-green-600 border-green-200 hover:bg-green-100 focus:ring-0',
};

function getTimeAgo(dateString: string): string {
  if (!dateString) return 'Never';
  const diffDays = Math.floor((Date.now() - new Date(dateString).getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays} days ago`;
  if (diffDays < 365) return `${Math.floor(diffDays / 30)} months ago`;
  return `${Math.floor(diffDays / 365)} years ago`;
}

function formatDate(dateString: string): string {
  if (!dateString) return '—';
  return new Date(dateString).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// Null-safe (review, batch 3): a group member with no account comes with name null, which crashed Leads → Groups.
const getInitials = initialsOf;

// Guest leads (photo submitted from a published page, no account) carry a
// `user` block with name/email/phone but a null `id`. Malformed rows can
// have no `user` at all — fall back to an em-dash placeholder for those.
function leadDisplayName(lead: Lead): string {
  // Website-widget forms can hide the Name field, so fall back to how the lead can be reached; nothing at all (a
  // no-form website chat) reads "Website visitor".
  return leadDisplayNameOf(lead);
}
function leadDisplayEmail(lead: Lead): string {
  return lead.user?.email || '—';
}

// Small badge marking a lead with no account (guest submission) — matches
// GroupDetailDrawer's "No contact info" badge styling.
function GuestBadge() {
  return (
    <span className="flex items-center gap-1 px-2 h-6 rounded-md bg-blue-50 text-blue-500 border border-blue-200 text-[12px] font-medium shrink-0">
      <UserRound className="w-3 h-3" /> Guest
    </span>
  );
}

// AI Suggest actions for the Message Group composer (same 7 as the lead drawer).
const AI_GROUP_ACTIONS: { key: string; icon: typeof Heart; title: string; desc: string }[] = [
  { key: 'feedback', icon: MessageSquare, title: 'Request Feedback', desc: 'Ask for their thoughts and opinions' },
  { key: 'thanks', icon: Heart, title: 'Thank You Message', desc: 'Show appreciation for their engagement' },
  { key: 'related', icon: Gift, title: 'Share Related Content', desc: 'Recommend another campaign they might enjoy' },
  { key: 'call', icon: Calendar, title: 'Schedule a Call', desc: 'Invite them to discuss the campaign over a call' },
  { key: 'followup', icon: MessageCircle, title: 'Generate Follow-up', desc: 'Create a thoughtful response to their recent activity' },
  { key: 'support', icon: ThumbsUp, title: 'Offer Support', desc: "Let them know you're available to help" },
  { key: 'reengage', icon: TrendingUp, title: 'Re-engagement Message', desc: 'Bring them back with news about updates' },
];

// Highlights every (case-insensitive) occurrence of `query` inside `text`.
function highlightMatch(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q || !text) return text;
  const lower = text.toLowerCase();
  const lowerQ = q.toLowerCase();
  const parts: React.ReactNode[] = [];
  let i = 0;
  let key = 0;
  while (i <= text.length) {
    const idx = lower.indexOf(lowerQ, i);
    if (idx === -1) {
      parts.push(text.slice(i));
      break;
    }
    if (idx > i) parts.push(text.slice(i, idx));
    parts.push(
      <mark key={key++} className="bg-yellow-200 text-gray-900 rounded px-0.5">
        {text.slice(idx, idx + q.length)}
      </mark>
    );
    i = idx + q.length;
  }
  return parts;
}

// A single searchable item across all leads' messages + comments.
interface CommentaryEntry {
  lead: Lead;
  kind: 'message' | 'comment';
  targetId: number; // id of the source message, or the parent comment for replies
  title: string; // message subject (blank for comments / no-subject messages)
  body: string;  // message body or comment text
  meta: string;  // e.g. "Email · Outbound", "SMS · Inbound", "Comment"
  date: string;
}

// Sortable desktop-table column header: a button that cycles asc → desc →
// default, with an inline chevron on the active column and aria-sort on the
// <th> for assistive tech (sub-plan #4 builds further accessibility on this).
function SortableTh({
  label,
  field,
  activeField,
  direction,
  onSort,
}: {
  label: string;
  field: 'name' | 'last_engaged' | 'status';
  activeField: 'name' | 'last_engaged' | 'status' | null;
  direction: 'asc' | 'desc';
  onSort: (field: 'name' | 'last_engaged' | 'status') => void;
}) {
  const isActive = activeField === field;
  return (
    <th
      className="px-6 py-3 text-left text-sm font-bold text-gray-700"
      aria-sort={isActive ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button
        type="button"
        onClick={() => onSort(field)}
        className="flex items-center gap-1 hover:text-gray-900 transition-colors"
      >
        {label}
        <span className={`text-[12px] ${isActive ? 'text-gray-900' : 'text-gray-300'}`}>
          {isActive ? (direction === 'asc' ? '▲' : '▼') : '▲'}
        </span>
      </button>
    </th>
  );
}

function StatusSelect({ lead, onUpdate, disabled }: { lead: Lead; onUpdate: (id: number, status: 'hot' | 'warm' | 'cold' | 'visited' | 'sold' | null) => void; disabled: boolean }) {
  return (
    <Select
      value={lead.status ?? 'none'}
      disabled={disabled}
      onValueChange={(val) => onUpdate(lead.id, val === 'none' ? null : val as 'hot' | 'warm' | 'cold' | 'visited' | 'sold')}
    >
      <SelectTrigger
        className={`h-6 text-xs font-medium rounded-md px-2 w-auto min-w-[68px] border shadow-none outline-none focus:ring-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6C60FF] focus-visible:ring-offset-1 ${
          lead.status
            ? STATUS_TRIGGER_CLASS[lead.status]
            : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50 focus:ring-0'
        }`}
      >
        {lead.status === 'hot' && <span className="flex items-center gap-1.5"><img src="/hot-icon.svg" className="w-3 h-3.5" />Hot</span>}
        {lead.status === 'warm' && <span className="flex items-center gap-1.5"><img src="/warm-icon.svg" className="w-2 h-3.5" />Warm</span>}
        {lead.status === 'cold' && <span className="flex items-center gap-1.5"><img src="/cold-icon.svg" className="w-3.5 h-3.5" />Cold</span>}
        {lead.status === 'visited' && <span className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" />Visited</span>}
        {lead.status === 'sold' && <span className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5" />Sold</span>}
        {!lead.status && <SelectValue placeholder="Set status" />}
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">Set status</SelectItem>
        <SelectItem value="hot"><span className="flex items-center gap-1.5"><img src="/hot-icon.svg" className="w-3 h-3.5" />Hot</span></SelectItem>
        <SelectItem value="warm"><span className="flex items-center gap-1.5"><img src="/warm-icon.svg" className="w-2 h-3.5" />Warm</span></SelectItem>
        <SelectItem value="cold"><span className="flex items-center gap-1.5"><img src="/cold-icon.svg" className="w-3.5 h-3.5" />Cold</span></SelectItem>
        <SelectSeparator />
        <SelectItem value="visited"><span className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" />Visited</span></SelectItem>
        <SelectItem value="sold"><span className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5" />Sold</span></SelectItem>
      </SelectContent>
    </Select>
  );
}

interface LeadsTabProps {
  selectedLead: Lead | null;
  onLeadSelect: (lead: Lead | null) => void;
  refreshTrigger: number;
  onLeadsRefreshed?: (leads: Lead[]) => void;
  onFilterChange?: (filter: string) => void;
  onCommentaryJump?: (lead: Lead, target: CommentaryTarget) => void;
  selectedGroupId?: number | null;
  onGroupSelect?: (id: number | null) => void;
  selectedConversationId?: number | null;
  onConversationSelect?: (conversation: Conversation | null) => void;
  // Leads-wide unread breakdown from GET /leads/unread-count, already fetched
  // once by UsersPage for the sidebar/tab badge — threaded down as a prop
  // (rather than refetched here) so the Groups sub-tab's unread cards don't
  // duplicate that call.
  unreadBreakdown?: { total_unread_messages: number; total_unread_comments: number; total_unread: number } | null;
  // Opens the Storeel Report screen — property resolution happens on that
  // screen itself (auto-selects when there's only one), so this tab doesn't
  // need to know about properties at all.
  onViewStoreelReport?: () => void;
  // Open this lead once the list has loaded it (new "+ Send Message" thread, or a
  // lead notification). Cleared through onOpenLeadHandled.
  openLeadId?: number | null;
  // Why it may be gone, from the notification (e.g. "accepted by Sam").
  openLeadHint?: string | null;
  onOpenLeadHandled?: () => void;
  // Show this lead's row in the list, flashing yellow as just added (a Storeel just sent to a Single person, Chris
  // 30 Nov 2026). Handled once the fresh list arrives; cleared through onFlashLeadHandled.
  flashLeadId?: number | null;
  onFlashLeadHandled?: () => void;
}

// The just-added row: yellow for FLASH_HOLD_MS, then a FLASH_FADE_MS fade to its usual background.
const FLASH_HOLD_MS = 3000;
const FLASH_FADE_MS = 1000;

// One summary-card row above the sub-tab content, scoped to whichever
// sub-tab (Groups / My Conversations) is currently active. Lists has its own row.
interface SummaryCardData {
  label: string;
  value: number | string;
  valueClassName?: string;
}

function SummaryCardRow({ cards }: { cards: SummaryCardData[] }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
      {cards.map((card) => (
        <div key={card.label} className="rounded-xl border border-gray-200 bg-white p-4">
          <p className="text-xs font-medium text-gray-600">{card.label}</p>
          <p className={`text-2xl font-semibold text-gray-900 mt-1 ${card.valueClassName ?? ''}`}>{card.value}</p>
        </div>
      ))}
    </div>
  );
}

export default function LeadsTab({ selectedLead, onLeadSelect, refreshTrigger, onLeadsRefreshed, onFilterChange, onCommentaryJump, selectedGroupId, onGroupSelect, selectedConversationId, onConversationSelect, unreadBreakdown, onViewStoreelReport, openLeadId, openLeadHint, onOpenLeadHandled, flashLeadId, onFlashLeadHandled }: LeadsTabProps) {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  // Inbox (spec 2026-09-23): Open / Closed tabs (Closed = archived) and "Assigned to".
  const [showClosed, setShowClosed] = useState(false);
  const [assignedFilter, setAssignedFilter] = useState<string>('all');
  // Staff in their own account (Chris 11 Nov 2026 (d)): 'all' (the default) then means "Me + Open"; see utils/leadsAssignedFilter.
  const [teamLeads, setTeamLeads] = useState<LeadsResponse['team_leads']>(null);
  const teamLeadsRef = useRef<LeadsResponse['team_leads']>(null);
  teamLeadsRef.current = teamLeads;
  // Leads staff dropdown (Chris 2 Dec 2026): this account's External accounts, and the one picked (null = all).
  const [staffAccounts, setStaffAccounts] = useState<StaffAccount[]>([]);
  const [staffAccount, setStaffAccount] = useState<number | null>(null);
  const staffAccountRef = useRef<number | null>(null);
  staffAccountRef.current = staffAccount;
  const [tabCounts, setTabCounts] = useState<{ open: number; closed: number }>({ open: 0, closed: 0 });
  // Which tab counts have loaded at least once: until then the tab shows no number (never a "0" that then jumps).
  const [countsLoaded, setCountsLoaded] = useState({ leads: false, groups: false, conversations: false });
  const markLoaded = (key: 'leads' | 'groups' | 'conversations') => setCountsLoaded((c) => (c[key] ? c : { ...c, [key]: true }));
  // Lead the parent wants opened (see the openLeadId effect below); read by fetchLeads.
  const openLeadIdRef = useRef<number | null>(null);
  // The lead link already being handled (see fetchLeads).
  const handledLeadLink = useRef<number | null>(null);
  openLeadIdRef.current = openLeadId ?? null;
  // The lead whose row should flash (see the flashLeadId effect below); read by fetchLeads, like openLeadIdRef.
  const flashLeadIdRef = useRef<number | null>(null);
  const handledFlash = useRef<number | null>(null);
  flashLeadIdRef.current = flashLeadId ?? null;
  const [flash, setFlash] = useState<{ id: number; fading: boolean } | null>(null);
  const flashTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const startFlash = (id: number) => {
    flashTimers.current.forEach(clearTimeout);
    setFlash({ id, fading: false });
    flashTimers.current = [
      setTimeout(() => setFlash((f) => (f && f.id === id ? { id, fading: true } : f)), FLASH_HOLD_MS),
      setTimeout(() => setFlash((f) => (f && f.id === id ? null : f)), FLASH_HOLD_MS + FLASH_FADE_MS),
    ];
  };
  useEffect(() => () => flashTimers.current.forEach(clearTimeout), []);
  const [timeFilter, setTimeFilter] = useState<'all' | 'daily' | 'weekly' | 'monthly' | 'annually'>('all');
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sorting + pagination — backend params already exist (Task M1); this state
  // drives them. `sortField` null = default backend ordering (last_engaged desc).
  const [sortField, setSortField] = useState<'name' | 'last_engaged' | 'status' | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  // "Latest fetch args" ref for effects that register once (`[]` deps, e.g.
  // the visibilitychange listener below) and would otherwise permanently
  // close over the search/status/sort/page values from the render they
  // mounted on. Updated after every render so any []-effect can read the
  // *current* filter/sort/page state instead of stale mount-time defaults.
  const fetchArgsRef = useRef({ search: '', status: 'all', sort: null as 'name' | 'last_engaged' | 'status' | null, direction: 'asc' as 'asc' | 'desc', page: 1, closed: false, assigned: 'all' });
  const perPage = 50;
  // Bulk "Mark read" (Chris 16 Nov 2026): leads chosen with the row checkboxes, on the page in view.
  const [chosen, setChosen] = useState<Set<number>>(() => new Set());
  const [bulkReading, setBulkReading] = useState(false);
  // Bulk Close / Reopen (Chris 16 Dec 2026: "there is no way to move leads to closed").
  const [bulkClosing, setBulkClosing] = useState(false);
  // Closed tab bar Delete (Chris 2 Jan 2027): asks first (LeadConfirmDialog, bulk-delete), holds the count it asked about.
  const [bulkDeleteCount, setBulkDeleteCount] = useState<number | null>(null);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  // Summary-card data for the Leads sub-tab (Task M4) — backend-computed
  // across the full filtered/scoped result set, not just the current page.
  const [statusCounts, setStatusCounts] = useState<Partial<Record<'hot' | 'warm' | 'cold' | 'visited' | 'sold', number>>>({});
  const [messagesTotal, setMessagesTotal] = useState(0);

  // Search Group (commentary search across the currently loaded leads page)
  const [showSearchGroup, setShowSearchGroup] = useState(false);
  const [groupQuery, setGroupQuery] = useState('');
  const [commentaryEntries, setCommentaryEntries] = useState<CommentaryEntry[]>([]);
  const [isBuildingIndex, setIsBuildingIndex] = useState(false);
  const groupInputRef = useRef<HTMLInputElement>(null);

  // Approach B: build the search index client-side — comments come from the
  // already-loaded leads, messages are fetched per-lead on demand.
  const buildCommentaryIndex = async () => {
    if (isBuildingIndex) return;
    setIsBuildingIndex(true);
    try {
      const entries: CommentaryEntry[] = [];

      // Comments / activity are already attached to each lead. Replies are
      // rendered nested under their parent in the drawer, so target the parent.
      leads.forEach((lead) => {
        (lead.comments ?? []).forEach((c) => {
          if (c.description) {
            entries.push({
              lead,
              kind: 'comment',
              targetId: c.parent_id ?? c.id,
              title: '',
              body: c.description,
              meta: 'Comment',
              date: c.created_at,
            });
          }
        });
      });

      // Messages — one request per lead. `leads` is now the current page only
      // (<= per_page, default 50) rather than the full unpaginated list — the
      // index only covers what's loaded on this page. Still concurrency-capped:
      // an unbounded Promise.all here would fire up to `per_page` requests in
      // the same tick and trip the backend rate limiter.
      const fetched = await mapLimit(leads, async (lead) => {
        try {
          const res = await leadsAPI.getMessages(lead.id);
          if (res.success && res.data?.messages) return { lead, messages: res.data.messages };
        } catch {
          // ignore — a failed lead simply contributes no messages
        }
        return { lead, messages: [] as LeadMessage[] };
      });

      fetched.forEach(({ lead, messages }) => {
        messages.forEach((m) => {
          const channel = messageChannelLabel(m.channel, m.body);
          const dir = m.direction === 'outbound' ? 'Outbound' : 'Inbound';
          entries.push({
            lead,
            kind: 'message',
            targetId: m.id,
            title: m.subject && m.subject !== 'Following up' ? m.subject : '',
            body: m.body ?? '',
            meta: `${channel} · ${dir}`,
            date: m.sent_at,
          });
        });
      });

      setCommentaryEntries(entries);
    } finally {
      setIsBuildingIndex(false);
    }
  };

  const openSearchGroup = () => {
    setShowSearchGroup(true);
    setGroupQuery('');           // start fresh — no prefilled previous query
    buildCommentaryIndex();      // rebuild so results reflect the latest data
    setTimeout(() => groupInputRef.current?.focus(), 50);
  };

  const groupQ = groupQuery.toLowerCase().trim();
  const groupResults = groupQ
    ? commentaryEntries.filter((e) => e.body.toLowerCase().includes(groupQ) || e.title.toLowerCase().includes(groupQ))
    : [];
  const groupLeadCount = new Set(groupResults.map((r) => r.lead.id)).size;

  // Message Group (bulk message to multiple leads)
  const [showMessageGroup, setShowMessageGroup] = useState(false);
  const [mgSearch, setMgSearch] = useState('');
  const [mgSelected, setMgSelected] = useState<Set<number>>(new Set());
  const [mgMessage, setMgMessage] = useState('');
  const [mgSending, setMgSending] = useState(false);
  const [mgStatusFilter, setMgStatusFilter] = useState('all');
  const [mgGroupName, setMgGroupName] = useState('');
  const [showMgAiActions, setShowMgAiActions] = useState(false);
  const [mgGeneratingAction, setMgGeneratingAction] = useState<string | null>(null);
  const [mgLastAiAction, setMgLastAiAction] = useState<string | null>(null);
  // Idempotency key for the group broadcast compose — regenerated only after a
  // confirmed send, reused on failure/retry so a duplicate request dedupes
  // server-side (Task B3).
  const mgIdemKeyRef = useRef<string>(crypto.randomUUID());
  // Picker needs every matching lead, not just the current page (final-review
  // Finding 1, sub-plan #3): `leads` only holds the current page since
  // pagination landed, which silently dropped recipients >50 leads deep from
  // the bulk-broadcast picker/search/Select All. Fetched fresh each time the
  // popover opens, unpaginated (the backend returns the full filtered set
  // when `page` is omitted) using the same search/status filters as the
  // main table — independent of the paginated `leads` state.
  const [mgAllLeads, setMgAllLeads] = useState<Lead[]>([]);
  const [mgLoading, setMgLoading] = useState(false);
  const [mgLoadError, setMgLoadError] = useState<string | null>(null);
  // Sequence guard so a stale in-flight fetch (popover reopened before the
  // previous fetch resolved) can't clobber a newer response.
  const mgFetchSeqRef = useRef(0);
  const { limitData } = useMemoryLimit();
  const [mgAiCredits, setMgAiCredits] = useState<number>(limitData.ai_connects ?? 0);
  useEffect(() => { setMgAiCredits(limitData.ai_connects ?? 0); }, [limitData.ai_connects]);

  // Both popovers are conditionally rendered ({showXGroup && (...)}) rather
  // than always-mounted-but-hidden, so panelRef is null until the panel
  // actually mounts. That's fine here: React commits the DOM (mounting the
  // panel) before running effects, so by the time this hook's effect body
  // runs on the open:false->true transition, panelRef.current is already
  // set. Two separate hook instances since both popovers live in this one
  // component — each needs its own ref/focus-trap state.
  const { panelRef: searchGroupPanelRef, dialogProps: searchGroupDialogProps } = useDialogBehavior({
    open: showSearchGroup,
    onClose: () => setShowSearchGroup(false),
    labelledBy: 'search-group-title',
  });
  const { panelRef: messageGroupPanelRef, dialogProps: messageGroupDialogProps } = useDialogBehavior({
    open: showMessageGroup,
    onClose: () => setShowMessageGroup(false),
    labelledBy: 'message-group-title',
  });

  const handleMgAiAction = async (action: string, noCredit = false) => {
    if (mgGeneratingAction) return;
    setMgGeneratingAction(action);
    try {
      const res = await leadsAPI.aiSuggestGroup(action, noCredit);
      if (res.success && res.data?.message) {
        setMgMessage(res.data.message);
        setMgLastAiAction(action); // enables the Retry button
        if (typeof res.data.credits_remaining === 'number') setMgAiCredits(res.data.credits_remaining);
        if (!noCredit) recheckMemoryLimit();
        setShowMgAiActions(false);
      } else {
        const msg = ((res as any).message || res.error || '').toString();
        if (/out of credits/i.test(msg)) { setMgAiCredits(0); toast.error('Out of credits'); }
        else toast.error(msg || 'Failed to generate suggestion.');
      }
    } catch {
      toast.error('Failed to generate suggestion.');
    } finally {
      setMgGeneratingAction(null);
    }
  };

  // One row per person — the same user can appear under multiple stories.
  // Guest leads have no account (user.id is null), so dedupe those by lead id
  // instead — otherwise every guest would collapse into a single null key.
  // Sourced from mgAllLeads (the unpaginated fetch above), not the paginated
  // `leads` state, so the picker covers every matching lead.
  const uniqueLeads = (() => {
    const seen = new Set<number | string>();
    return mgAllLeads.filter((l) => {
      const key = l.user?.id ?? `guest-${l.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  })();
  const mgQ = mgSearch.toLowerCase().trim();
  const mgFiltered = uniqueLeads.filter(
    (l) =>
      (!mgQ || leadDisplayName(l).toLowerCase().includes(mgQ) || leadDisplayEmail(l).toLowerCase().includes(mgQ)) &&
      (mgStatusFilter === 'all' || l.status === mgStatusFilter)
  );
  const allFilteredSelected = mgFiltered.length > 0 && mgFiltered.every((l) => mgSelected.has(l.id));

  // Fetches the full (unpaginated) matching-lead set for the Message Group
  // picker. Guarded against stale responses via mgFetchSeqRef.
  const loadMgAllLeads = async () => {
    const seq = ++mgFetchSeqRef.current;
    setMgLoading(true);
    setMgLoadError(null);
    try {
      const res = await leadsAPI.getLeads({ search: searchQuery, status: statusFilter });
      if (seq !== mgFetchSeqRef.current) return; // superseded by a newer fetch
      if (res.success && res.data) {
        setMgAllLeads((res.data.leads ?? []).filter((l) => l != null));
      } else {
        setMgAllLeads([]);
        const msg = res.error || 'Failed to load leads.';
        setMgLoadError(msg);
        toast.error(msg);
      }
    } catch {
      if (seq !== mgFetchSeqRef.current) return;
      setMgAllLeads([]);
      setMgLoadError('Failed to load leads.');
      toast.error('Failed to load leads for the picker.');
    } finally {
      if (seq === mgFetchSeqRef.current) setMgLoading(false);
    }
  };

  const openMessageGroup = () => {
    setShowMessageGroup(true);
    setMgSearch('');
    setMgSelected(new Set());
    setMgMessage('');
    setMgStatusFilter('all');
    setMgGroupName('');
    setShowMgAiActions(false);
    setMgLastAiAction(null);
    // Fresh compose session — new idempotency key.
    mgIdemKeyRef.current = crypto.randomUUID();
    loadMgAllLeads();
  };

  const toggleMgSelect = (id: number) => {
    setMgSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setMgSelected((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) mgFiltered.forEach((l) => next.delete(l.id));
      else mgFiltered.forEach((l) => next.add(l.id));
      return next;
    });
  };

  const handleSendGroup = async () => {
    if (mgSending) return; // handler-level guard against double-send races
    const targets = uniqueLeads.filter((l) => mgSelected.has(l.id));
    const body = mgMessage.trim();
    const name = mgGroupName.trim();
    if (targets.length === 0 || !body || !name) return;
    setMgSending(true);
    try {
      // 1. Create the persistent lead group (POST /api/react/lead-groups).
      const groupRes = await leadsAPI.createLeadGroup(name, targets.map((l) => l.id));
      if (!groupRes.success || !groupRes.data) {
        toast.error(groupRes.error || 'Failed to create group.');
        return;
      }
      const created = groupRes.data as LeadGroup | { group: LeadGroup };
      const newGroup = 'id' in created ? created : created.group;

      // 2. Broadcast the message to the group (server fans out to email/SMS).
      const key = mgIdemKeyRef.current;
      const bRes = await leadsAPI.broadcastToGroup(newGroup.id, body, undefined, key);
      if (bRes.success) {
        mgIdemKeyRef.current = crypto.randomUUID(); // confirmed success → fresh key for the next compose
        const sent = bRes.data?.summary?.sent ?? 0;
        const skipped = bRes.data?.summary?.skipped ?? 0;
        toast.success(`Group "${name}" created · sent to ${sent} member${sent === 1 ? '' : 's'}${skipped ? `, ${skipped} skipped (no contact)` : ''}.`);
      } else {
        toast.error('Group created, but the broadcast failed.');
        // failure → key intentionally kept for retry
      }
      setShowMessageGroup(false);
      // Re-fetch leads + groups so the list reflects the newly created group.
      fetchLeads();
      fetchLeadGroups();
    } finally {
      setMgSending(false);
    }
  };

  const [silentLeadsFetch, setSilentLeadsFetch] = useState(false);
  // Live refresh bookkeeping: request counter (newest wins), fetch running, the list on screen, last extras seen.
  const leadsReqSeq = useRef(0);
  const leadsFetchInFlight = useRef(false);
  const leadsRef = useRef<Lead[]>([]);
  leadsRef.current = leads;
  const lastLeadsExtras = useRef<unknown>(null);
  const livePollerRef = useRef<LivePoller | null>(null);
  const fetchLeads = async (
    search?: string,
    status?: string,
    sort?: 'name' | 'last_engaged' | 'status' | null,
    direction?: 'asc' | 'desc',
    pageNum?: number,
    closed?: boolean,
    assigned?: string,
    opts?: { silent?: boolean; background?: boolean; signal?: AbortSignal },
  ): Promise<boolean> => {
    // Live refresh (utils/livePoll): a background check never shows a spinner or an error, never overlaps a fetch
    // already running, and its answer is dropped if anything newer was asked for meanwhile.
    const background = !!opts?.background;
    if (background && leadsFetchInFlight.current) return true;
    const seq = ++leadsReqSeq.current;
    if (!background) livePollerRef.current?.abort();
    leadsFetchInFlight.current = true;
    if (!background) {
      // A phone pull refresh keeps the list on screen; any other fetch (e.g. a filter
      // changed mid-refresh) clears the flag so its loading state shows as usual.
      setSilentLeadsFetch(!!opts?.silent);
      setIsLoading(true);
      setError(null);
    }
    try {
      const effectiveSort = sort !== undefined ? sort : sortField;
      const effectiveDirection = direction ?? sortDirection;
      const effectivePage = pageNum ?? page;
      const effectiveAssigned = assigned ?? assignedFilter;
      const res = await leadsAPI.getLeads({
        search: search ?? searchQuery,
        status: status ?? statusFilter,
        ...(effectiveSort ? { sort: effectiveSort, direction: effectiveDirection } : {}),
        page: effectivePage,
        per_page: perPage,
        archived: closed ?? showClosed,
        // "Assigned to" (Chris 11 Nov 2026 (d)): default = Anyone + Open for owners / switched in, Me + Open for staff.
        ...assignedParams(effectiveAssigned, teamLeadsRef.current),
        account: staffAccountRef.current,
      }, background ? { signal: opts?.signal, skipCache: true } : undefined);
      // Something newer was asked for (filter, tab, page, search) — this answer is stale.
      if (seq !== leadsReqSeq.current) return true;
      if (background) {
        if (!res.success || !res.data) return false;
        const freshLeads = (res.data.leads ?? []).filter((l) => l != null);
        const prevLeads = leadsRef.current;
        const merged = reconcileList(prevLeads, freshLeads, (l) => l.id);
        const d = res.data;
        const extrasChanged = !sameValue(lastLeadsExtras.current, [d.total, d.tab_counts, d.messages_total, d.status_counts, d.team_leads]);
        if (merged === prevLeads && !extrasChanged) return true;
        lastLeadsExtras.current = [d.total, d.tab_counts, d.messages_total, d.status_counts, d.team_leads];
        if (merged !== prevLeads) { setLeads(merged); onLeadsRefreshed?.(merged); }
        setTeamLeads((t) => (sameValue(t, d.team_leads ?? null) ? t : (d.team_leads ?? null)));
        setTotal(d.total ?? 0);
        setStatusCounts((c) => (sameValue(c, d.status_counts ?? {}) ? c : (d.status_counts ?? {})));
        setMessagesTotal(d.messages_total ?? 0);
        setTotalPages(d.meta?.total_pages ?? 1);
        if (d.tab_counts) { const tc = d.tab_counts; setTabCounts((c) => (sameValue(c, tc) ? c : tc)); }
        // The Sidebar's Leads badge and the unread cards follow straight away (fresh, not from the 15 s GET cache).
        clearApiCache();
        window.dispatchEvent(new CustomEvent('leads-unread-count-refresh'));
        return true;
      }
      if (res.success && res.data) {
        // Guest leads (no account) and rollup leads are rendered, not dropped —
        // only guard against genuinely malformed rows (null/undefined entries).
        const rawLeads = res.data.leads ?? [];
        const freshLeads = rawLeads.filter((l) => l != null);
        lastLeadsExtras.current = [res.data.total, res.data.tab_counts, res.data.messages_total, res.data.status_counts, res.data.team_leads];
        setLeads(freshLeads);
        setTeamLeads(res.data.team_leads ?? null);
        setStaffAccounts((s) => { const n = res.data!.staff_accounts ?? []; return sameValue(s, n) ? s : n; });
        setTotal(res.data.total ?? 0);
        setStatusCounts(res.data.status_counts ?? {});
        setMessagesTotal(res.data.messages_total ?? 0);
        setTotalPages(res.data.meta?.total_pages ?? 1);
        if (res.data.tab_counts) {
          setTabCounts(res.data.tab_counts);
          markLoaded('leads');
        }
        onLeadsRefreshed?.(freshLeads);
        const wanted = openLeadIdRef.current;
        // Several list loads can finish while a lead link is being opened: only the first one handles it.
        if (wanted && wanted !== handledLeadLink.current) {
          handledLeadLink.current = wanted;
          const match = freshLeads.find((l) => l.id === wanted);
          if (match) {
            onLeadSelect(match);
          } else {
            // Not in this page of the list: the search, status, "Assigned to" filter, tab or
            // page may simply hide it (e.g. a thread just started with + Send Message while
            // the list is searched). Look it up by id before calling it unavailable.
            const found = await leadsAPI.getLeads({ leadId: wanted })
              .then((r) => (r.success ? (r.data?.leads ?? []).find((l) => l?.id === wanted) : undefined))
              .catch(() => undefined);
            if (found) {
              onLeadSelect(found);
              toast.info('Opened the conversation. Your current filters hide it in the list.');
            } else {
              // Not in this list. Team leads open in the person's own account (Chris 10 Nov 2026), so a lead link
              // never switches into the business; switched elsewhere, it goes back to their own account.
              const loc = await leadsAPI.locateLead(wanted)
                .then((r) => (r.success ? r.data : null))
                .catch(() => null);
              const action = leadLinkAction(loc, openLeadHint);
              if (action.kind === 'switch') {
                // An Admin / Partial Admin: the business's leads are worked from inside it (Chris 14 Nov 2026).
                toast.info(`Opening ${action.ownerName}…`);
                const sw = await switchIntoAccountForLead(action.ownerId, action.partial, action.ownerEmail);
                if (sw.ok) {
                  window.location.assign(leadLinkUrl(wanted));
                  return true;
                }
                toast.error(sw.error || 'Could not open that account.');
              } else if (action.kind === 'personal') {
                if (await switchAccount(null).catch(() => false)) {
                  window.location.assign(leadLinkUrl(wanted));
                  return true;
                }
                toast.info(NOT_AVAILABLE);
              } else {
                toast.info(action.text);
              }
            }
          }
          onOpenLeadHandled?.();
        }
        const flashWanted = flashLeadIdRef.current;
        // As for a lead link: only the first list load after the send handles it.
        if (flashWanted && flashWanted !== handledFlash.current) {
          handledFlash.current = flashWanted;
          let shown = freshLeads.some((l) => l.id === flashWanted);
          if (!shown) {
            // The filters, sort or page hide it: look it up by id and put it at the top, so the cue is always seen.
            const found = await leadsAPI.getLeads({ leadId: flashWanted })
              .then((r) => (r.success ? (r.data?.leads ?? []).find((l) => l?.id === flashWanted) : undefined))
              .catch(() => undefined);
            if (found && seq === leadsReqSeq.current) {
              setLeads((prev) => [found, ...prev.filter((l) => l.id !== found.id)]);
              shown = true;
            }
          }
          if (shown) startFlash(flashWanted);
          onFlashLeadHandled?.();
        }
      } else {
        setError(res.error || 'Failed to load leads');
      }
      return !!res.success;
    } catch {
      if (seq !== leadsReqSeq.current) return true;
      if (!background) setError('An error occurred while fetching leads');
      return false;
    } finally {
      if (seq === leadsReqSeq.current) {
        leadsFetchInFlight.current = false;
        if (!background) setIsLoading(false);
      }
    }
  };

  const [leadGroups, setLeadGroups] = useState<LeadGroupSummary[]>([]);
  const [leadsView, setLeadsView] = useState<'leads' | 'lists' | 'groups' | 'conversations'>('leads');
  // Lists (newsletter contact lists): paid plans only. Nothing is asked of the API until the plan is known
  // to be paid, so a Starter account never gets 403 plan_required (or a badge).
  const plan = useIsStarterPlan();
  const listsEnabled = plan.known; // every plan since 16 Nov 2026 (Starter: email newsletters + lists)
  const contactLists = useContactLists(listsEnabled);
  const listsRef = useRef<ListsTabHandle>(null);
  // null until the lists have loaded (and always on Starter, where they can't be).
  const listTabCount = listsEnabled && contactLists.lists ? contactLists.lists.length : null;
  // Refresh spins for the lists fetch only while Lists shows (the badge's background fetch stays quiet).
  const listsRefreshing = leadsView === 'lists' && contactLists.loading;
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [isLoadingConversations, setIsLoadingConversations] = useState(false);

  const fetchMyConversations = async () => {
    setIsLoadingConversations(true);
    try {
      const res = await leadsAPI.getMyConversations();
      if (res.success && res.data) {
        setConversations(res.data.conversations ?? []);
        markLoaded('conversations');
      }
    } catch {
      // silently ignore
    } finally {
      setIsLoadingConversations(false);
    }
  };
  // Live refresh of My Conversations: no spinner, rows kept unless they changed.
  const pollMyConversations = async (signal: AbortSignal): Promise<boolean> => {
    const res = await leadsAPI.getMyConversations({ signal, skipCache: true });
    if (signal.aborted) return true;
    if (!res.success || !res.data) return false;
    const fresh = res.data.conversations ?? [];
    setConversations((prev) => reconcileList(prev, fresh, (c) => c.lead_id));
    return true;
  };

  useEffect(() => {
    const onRefresh = () => fetchMyConversations();
    window.addEventListener('my-conversations-refresh', onRefresh);
    return () => window.removeEventListener('my-conversations-refresh', onRefresh);
  }, []);

  // When a conversation gets selected (e.g. from a notification deep-link),
  // make sure the conversations view is showing.
  useEffect(() => {
    if (selectedConversationId && leadsView !== 'conversations') {
      setLeadsView('conversations');
      fetchMyConversations();
    }
  }, [selectedConversationId]);

  const fetchLeadGroups = async () => {
    try {
      const res = await leadsAPI.getLeadGroups();
      if (res.success && res.data) {
        const data = res.data as LeadGroupSummary[] | { groups: LeadGroupSummary[] };
        setLeadGroups(Array.isArray(data) ? data : (data.groups ?? []));
        markLoaded('groups');
      }
    } catch {
      // silently ignore — groups are supplementary
    }
  };

  // Live refresh of Groups: same, quietly.
  const pollLeadGroups = async (signal: AbortSignal): Promise<boolean> => {
    const res = await leadsAPI.getLeadGroups({ signal, skipCache: true });
    if (signal.aborted) return true;
    if (!res.success || !res.data) return false;
    const data = res.data as LeadGroupSummary[] | { groups: LeadGroupSummary[] };
    const fresh = Array.isArray(data) ? data : (data.groups ?? []);
    setLeadGroups((prev) => reconcileList(prev, fresh, (g) => g.id));
    return true;
  };

  useEffect(() => { fetchLeads(); fetchLeadGroups(); fetchMyConversations(); }, []);
  useEffect(() => { if (refreshTrigger > 0) fetchLeads(); }, [refreshTrigger]);

  // Keep fetchArgsRef current after every render — deliberately no dep array.
  useEffect(() => {
    fetchArgsRef.current = { search: searchQuery, status: statusFilter, sort: sortField, direction: sortDirection, page, closed: showClosed, assigned: assignedFilter };
  });

  // Live list (Deepak 13 Nov 2026, option A): while the Leads page is showing, the sub-tab on screen is quietly asked
  // for again every ~10 s, and at once when the browser tab or window comes back (utils/livePoll: paused while hidden,
  // backs off on errors, never overlaps). Reads fetchArgsRef so the current page/sort/search/status/tab/"Assigned to"
  // are kept. Lists (newsletter contact lists) aren't live data and keep their Refresh button. While a lead is open in
  // full view the list is hidden and the conversation polls itself (LeadDetailDrawer), so the list waits; closing the
  // lead reloads it.
  const liveRunRef = useRef<(signal: AbortSignal) => Promise<boolean>>(async () => true);
  liveRunRef.current = async (signal) => {
    if (leadsView === 'leads') {
      const { search, status, sort, direction, page: currentPage, closed, assigned } = fetchArgsRef.current;
      return fetchLeads(search, status, sort, direction, currentPage, closed, assigned, { background: true, signal });
    }
    if (leadsView === 'conversations') return pollMyConversations(signal);
    if (leadsView === 'groups') return pollLeadGroups(signal);
    return true;
  };
  const livePollPaused = !!selectedLead;
  useEffect(() => {
    if (livePollPaused) return;
    const poller = createLivePoller((signal) => liveRunRef.current(signal));
    livePollerRef.current = poller;
    return () => { poller.stop(); if (livePollerRef.current === poller) livePollerRef.current = null; };
  }, [livePollPaused]);

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setPage(1);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    searchTimeout.current = setTimeout(() => fetchLeads(value, statusFilter, undefined, undefined, 1), 300);
  };

  const handleStatusFilterChange = (value: string) => {
    setStatusFilter(value);
    setPage(1);
    fetchLeads(searchQuery, value, undefined, undefined, 1);
    onFilterChange?.(value);
  };

  // Cycles a column through asc → desc → default (unsorted, back to the
  // backend's default last_engaged-desc ordering). Sorting always jumps back
  // to page 1 so the user isn't left staring at an out-of-range page.
  const handleSort = (field: 'name' | 'last_engaged' | 'status') => {
    let nextField: 'name' | 'last_engaged' | 'status' | null = field;
    let nextDirection: 'asc' | 'desc' = 'asc';
    if (sortField === field) {
      if (sortDirection === 'asc') {
        nextDirection = 'desc';
      } else {
        nextField = null;
      }
    }
    setSortField(nextField);
    setSortDirection(nextDirection);
    setPage(1);
    fetchLeads(searchQuery, statusFilter, nextField, nextDirection, 1);
  };

  const handlePageChange = (newPage: number) => {
    if (newPage < 1 || newPage > totalPages || newPage === page) return;
    setPage(newPage);
    fetchLeads(searchQuery, statusFilter, sortField, sortDirection, newPage);
  };

  const handleClear = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setTimeFilter('all');
    setAssignedFilter('all');
    setPage(1);
    fetchLeads('', 'all', sortField, sortDirection, 1, showClosed, 'all');
  };

  const handleTabChange = (closed: boolean) => {
    if (closed === showClosed) return;
    setShowClosed(closed);
    setPage(1);
    fetchLeads(searchQuery, statusFilter, sortField, sortDirection, 1, closed);
    // LeadsPage reads 'archived' to put the open lead view in read-only mode.
    onFilterChange?.(closed ? 'archived' : statusFilter);
  };

  const handleStaffAccountChange = (id: number | null) => {
    if (id === staffAccountRef.current) return;
    setStaffAccount(id);
    staffAccountRef.current = id;
    setPage(1);
    fetchLeads(searchQuery, statusFilter, sortField, sortDirection, 1, showClosed);
  };

  const handleAssignedChange = (value: string) => {
    setAssignedFilter(value);
    setPage(1);
    fetchLeads(searchQuery, statusFilter, sortField, sortDirection, 1, showClosed, value);
  };

  const patchLead = (leadId: number, patch: Partial<Lead>) => {
    setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, ...patch } : l)));
    if (selectedLead?.id === leadId) onLeadSelect({ ...selectedLead, ...patch });
  };

  const handleMarkRead = async (lead: Lead) => {
    try {
      await leadsAPI.markRead(lead.id);
      patchLead(lead.id, { unread_count: 0, comment_unread_count: 0, marked_unread: false });
      window.dispatchEvent(new CustomEvent('leads-unread-count-refresh'));
    } catch {
      toast.error('Could not mark as read');
    }
  };

  // The row's ••• "Mark unread" (Chris 17 Dec 2026): the conversation header's unread — unread for the team until each
  // opens it again. The row shows it unread at once (a marked-unread lead counts 1, as the server sends it).
  const handleMarkUnread = async (lead: Lead) => {
    try {
      const res = await leadsAPI.markUnread(lead.id);
      if (!res.success) {
        toast.error("Couldn't mark it unread");
        return;
      }
      patchLead(lead.id, { unread_count: Math.max(1, lead.unread_count ?? 0), marked_unread: true });
      window.dispatchEvent(new CustomEvent('leads-unread-count-refresh'));
      window.dispatchEvent(new CustomEvent('notifications-count-refresh'));
      toast.success('Marked unread');
    } catch {
      toast.error("Couldn't mark it unread");
    }
  };

  const handleBulkMarkRead = async () => {
    const ids = [...chosen];
    if (!ids.length || bulkReading) return;
    setBulkReading(true);
    try {
      const res = await leadsAPI.markReadBulk(ids);
      if (!res.success) {
        toast.error(res.message || res.error || "Couldn't mark them read");
        return;
      }
      const marked = new Set(res.data?.marked_lead_ids ?? ids);
      const read = { unread_count: 0, comment_unread_count: 0, marked_unread: false };
      setLeads((prev) => prev.map((l) => (marked.has(l.id) ? { ...l, ...read } : l)));
      if (selectedLead && marked.has(selectedLead.id)) onLeadSelect({ ...selectedLead, ...read });
      setChosen(new Set());
      window.dispatchEvent(new CustomEvent('leads-unread-count-refresh'));
      window.dispatchEvent(new CustomEvent('notifications-count-refresh'));
      const n = marked.size;
      toast.success(n === 1 ? 'Marked 1 lead read' : `Marked ${n} leads read`);
    } catch {
      toast.error("Couldn't mark them read");
    } finally {
      setBulkReading(false);
    }
  };

  // Close the chosen leads (Open tab) or reopen them (Closed tab). The ones this person may not close (a teammate
  // accepts a lead first) stay where they are and the toast says how many.
  const handleBulkClose = async () => {
    const ids = [...chosen];
    if (!ids.length || bulkClosing) return;
    const closing = !showClosed;
    setBulkClosing(true);
    try {
      const res = await leadsAPI.closeBulk(ids, closing);
      if (!res.success) {
        toast.error(res.message || res.error || (closing ? "Couldn't close them" : "Couldn't reopen them"));
        return;
      }
      const moved = new Set(res.data?.lead_ids ?? []);
      const n = moved.size;
      const skipped = res.data?.skipped ?? ids.length - n;
      if (n > 0) {
        setLeads((prev) => prev.filter((l) => !moved.has(l.id)));
        setTotal((t) => Math.max(0, t - n));
        setTabCounts((c) => (closing ? { open: Math.max(0, c.open - n), closed: c.closed + n } : { open: c.open + n, closed: Math.max(0, c.closed - n) }));
      }
      setChosen(new Set());
      const done = closing ? (n === 1 ? 'Closed 1 lead' : `Closed ${n} leads`) : (n === 1 ? 'Reopened 1 lead' : `Reopened ${n} leads`);
      const left = skipped > 0 ? ` · ${skipped} not yours to ${closing ? 'close' : 'reopen'} (accept first)` : '';
      if (n === 0) toast.error(`${skipped === 1 ? 'That lead is' : 'Those leads are'} not yours to ${closing ? 'close' : 'reopen'}. Accept first.`);
      else toast.success(done + left);
    } catch {
      toast.error(closing ? "Couldn't close them" : "Couldn't reopen them");
    } finally {
      setBulkClosing(false);
    }
  };

  // Delete the chosen leads for good (Closed tab only, Chris 2 Jan 2027). The server skips any lead reopened meanwhile
  // or no longer deletable and the toast says how many. A page left empty loads again (or the last page left).
  // Returns whether it worked, so the confirmation stays open on failure.
  const handleBulkDelete = async (): Promise<boolean> => {
    // Only the chosen leads this person may delete (what the dialog counted); the server still checks each one.
    const ids = deletableChosen(displayLeads, chosen);
    if (!ids.length) return false;
    try {
      const res = await leadsAPI.deleteBulk(ids);
      if (!res.success) {
        toast.error(res.message || res.error || "Couldn't delete them");
        return false;
      }
      const gone = new Set(res.data?.lead_ids ?? []);
      const n = gone.size;
      const skipped = res.data?.skipped ?? ids.length - n;
      if (n > 0) {
        setLeads((prev) => prev.filter((l) => !gone.has(l.id)));
        setTotal((t) => Math.max(0, t - n));
        setTabCounts((c) => ({ ...c, closed: Math.max(0, c.closed - n) }));
        if (selectedLead && gone.has(selectedLead.id)) onLeadSelect(null);
        window.dispatchEvent(new CustomEvent('leads-unread-count-refresh'));
        window.dispatchEvent(new CustomEvent('notifications-count-refresh'));
        // The rows actually shown (a time filter hides some of `leads`).
        const next = pageAfterDelete(page, displayLeads.filter((l) => !gone.has(l.id)).length, total - n, perPage);
        if (next !== null) {
          setPage(next);
          fetchLeads(searchQuery, statusFilter, sortField, sortDirection, next, undefined, undefined, { silent: true });
        }
      }
      setChosen(new Set());
      const result = bulkDeleteResult(n, skipped);
      if (result.ok) toast.success(result.message); else toast.error(result.message);
      return true;
    } catch {
      toast.error("Couldn't delete them");
      return false;
    }
  };

  // Open a specific lead (new "+ Send Message" thread or a lead notification).
  // If it's already listed, open it now; otherwise the parent bumps
  // refreshTrigger and fetchLeads resolves it once the fresh list arrives — so
  // a stale list never produces a false "not available".
  useEffect(() => {
    if (!openLeadId) return;
    handledLeadLink.current = null;
    const match = leads.find((l) => l.id === openLeadId);
    if (match) {
      onLeadSelect(match);
      onOpenLeadHandled?.();
    }
  }, [openLeadId]);

  // A lead to show as just added: on the Leads sub-view's Open tab (LeadsPage fetches the list afresh, and fetchLeads
  // starts the flash once the row is in it).
  useEffect(() => {
    if (!flashLeadId) return;
    handledFlash.current = null;
    setLeadsView('leads');
    if (showClosed) handleTabChange(false);
  }, [flashLeadId]);
  // Bring the flashing row into view (the table on desktop, the card on phones: whichever is displayed).
  useEffect(() => {
    if (!flash || flash.fading) return;
    const raf = requestAnimationFrame(() => {
      const rows = Array.from(document.querySelectorAll<HTMLElement>(`[data-lead-row="${flash.id}"]`));
      rows.find((el) => el.getClientRects().length > 0)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(raf);
  }, [flash?.id, flash?.fading]);

  // Both return whether it worked, so the confirmation dialog can stay open on failure.
  const handleDeleteLead = async (leadId: number): Promise<boolean> => {
    try {
      const res = await leadsAPI.deleteLead(leadId);
      if (res.success) {
        setLeads(prev => prev.filter(l => l.id !== leadId));
        setTotal((t) => Math.max(0, t - 1));
        setTabCounts((c) => (showClosed ? { ...c, closed: Math.max(0, c.closed - 1) } : { ...c, open: Math.max(0, c.open - 1) }));
        toast.success('Lead deleted');
        return true;
      }
      toast.error('Failed to delete lead');
    } catch {
      toast.error('Failed to delete lead');
    }
    return false;
  };

  const handleArchiveLead = async (leadId: number): Promise<boolean> => {
    try {
      const res = await leadsAPI.archiveLead(leadId);
      if (res.success) {
        setLeads(prev => prev.filter(l => l.id !== leadId));
        setTotal((t) => Math.max(0, t - 1));
        setTabCounts((c) => (res.data?.is_archived
          ? { open: Math.max(0, c.open - 1), closed: c.closed + 1 }
          : { open: c.open + 1, closed: Math.max(0, c.closed - 1) }));
        toast.success(res.data?.is_archived ? 'Lead closed' : 'Lead reopened');
        return true;
      }
      toast.error(showClosed ? 'Failed to reopen lead' : 'Failed to close lead');
    } catch {
      toast.error(showClosed ? 'Failed to reopen lead' : 'Failed to close lead');
    }
    return false;
  };

  // "Remove" a lead someone else on the team claimed: off this person's list only (Chris 13 Nov 2026). Nothing is
  // deleted; it comes back if it is released to Open.
  const handleRemoveFromList = async (lead: Lead) => {
    try {
      const res = await leadsAPI.removeFromMyList(lead.id);
      if (res.success) {
        setLeads(prev => prev.filter(l => l.id !== lead.id));
        setTotal((t) => Math.max(0, t - 1));
        setTabCounts((c) => (showClosed ? { ...c, closed: Math.max(0, c.closed - 1) } : { ...c, open: Math.max(0, c.open - 1) }));
        if (selectedLead?.id === lead.id) onLeadSelect(null);
        window.dispatchEvent(new CustomEvent('leads-unread-count-refresh'));
        toast.success('Removed');
        return;
      }
      toast.error("Couldn't remove it");
    } catch {
      toast.error("Couldn't remove it");
    }
  };

  // "Join" a lead someone else on the team claimed (Chris 13 Nov 2026 evening): it opens for them to read and reply as
  // themselves. The claimer keeps it (the row stays "Claimed"); the list reloads to show its messages and unread.
  const handleJoin = async (lead: Lead) => {
    try {
      const res = await leadsAPI.joinLead(lead.id);
      if (res.success) {
        toast.dismiss(); // the "Claimed by …" toast the Join may have come from
        const joined: Lead = { ...lead, joined: true, can_join: false, can_open: true, can_message: true, is_rollup: false, can_mark_unread: true };
        patchLead(lead.id, joined);
        onLeadSelect(joined);
        fetchLeads(undefined, undefined, undefined, undefined, undefined, undefined, undefined, { silent: true });
        window.dispatchEvent(new CustomEvent('leads-unread-count-refresh'));
        return;
      }
      toast.error("Couldn't join it");
    } catch {
      toast.error("Couldn't join it");
    }
  };

  // Delete and Close ask first (LeadConfirmDialog); Reopen is harmless and runs straight away.
  const [confirming, setConfirming] = useState<{ kind: LeadConfirmKind; lead: Lead } | null>(null);
  const runConfirmed = async (): Promise<boolean> => {
    if (bulkDeleteCount !== null) {
      const done = await handleBulkDelete();
      if (done) setBulkDeleteCount(null);
      return done;
    }
    if (!confirming) return false;
    const ok = confirming.kind === 'delete'
      ? await handleDeleteLead(confirming.lead.id)
      : await handleArchiveLead(confirming.lead.id);
    if (ok) setConfirming(null);
    return ok;
  };

  const handleUpdateStatus = async (leadId: number, newStatus: 'hot' | 'warm' | 'cold' | 'visited' | 'sold' | null) => {
    setUpdatingId(leadId);
    try {
      const res = await leadsAPI.updateLeadStatus(leadId, newStatus);
      if (res.success) {
        setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, status: newStatus } : l)));
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const hasActiveFilters = searchQuery.trim() !== '' || (statusFilter !== 'all' && statusFilter !== '') || timeFilter !== 'all' || assignedFilter !== 'all';
  // Phone "Filters" button badge: the filters that live in the sheet (search has its own field).
  const activeSheetFilterCount = [statusFilter !== 'all' && statusFilter !== '', assignedFilter !== 'all', timeFilter !== 'all'].filter(Boolean).length;

  // Reloads whatever sub-tab is showing — the Refresh button (md+) and phone
  // pull-to-refresh (silent: the list stays up, the floating spinner shows progress).
  const refreshCurrentView = async (silent = false) => {
    if (leadsView === 'leads') {
      await fetchLeads(undefined, undefined, undefined, undefined, undefined, undefined, undefined, { silent });
    } else if (leadsView === 'groups') {
      await fetchLeadGroups();
    } else if (leadsView === 'lists') {
      await listsRef.current?.refresh();
    } else {
      setSilentConversationsFetch(silent);
      try { await fetchMyConversations(); } finally { setSilentConversationsFetch(false); }
    }
  };
  const [silentConversationsFetch, setSilentConversationsFetch] = useState(false);

  // Phone filters sheet; pull-to-refresh is phone-only and paused while a sheet/popover is open.
  const [showFilterSheet, setShowFilterSheet] = useState(false);
  const isPhone = useIsMobile();
  useEffect(() => { if (!isPhone) setShowFilterSheet(false); }, [isPhone]);
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  // Group tool picked in the sheet: opened once the sheet has finished closing, with
  // focus back on the Filters button so the panel returns focus there when it closes.
  const pendingGroupToolRef = useRef<'message' | 'search' | null>(null);
  const handleFilterSheetCloseAutoFocus = (e: Event) => {
    const tool = pendingGroupToolRef.current;
    if (!tool) return;
    pendingGroupToolRef.current = null;
    e.preventDefault();
    // Next tick: this runs while the sheet's focus trap is still tearing down, and
    // the trap would pull an immediate focus() straight back into the sheet.
    setTimeout(() => {
      filtersButtonRef.current?.focus();
      if (tool === 'message') { setShowSearchGroup(false); openMessageGroup(); }
      else { setShowMessageGroup(false); openSearchGroup(); }
    }, 0);
  };
  const handleClearSheetFilters = () => {
    setStatusFilter('all');
    setTimeFilter('all');
    setAssignedFilter('all');
    setPage(1);
    fetchLeads(searchQuery, 'all', sortField, sortDirection, 1, showClosed, 'all');
  };
  const pullToRefresh = usePullToRefresh(() => refreshCurrentView(true), {
    enabled: isPhone && !showFilterSheet && !showSearchGroup && !showMessageGroup && !confirming,
  });
  const showListLoading = isLoading && !silentLeadsFetch;
  const showConversationsLoading = isLoadingConversations && !silentConversationsFetch;

  // Admin-only teammate options for the "Assigned to" filter: everyone currently
  // assigned a lead in view (kept once seen, so filtering by one doesn't drop the rest).
  const assigneeOptionsRef = useRef(new Map<number, { id: number; name: string | null }>());
  if (leads.some((l) => l.can_assign)) {
    leads.forEach((l) => { if (l.assignee) assigneeOptionsRef.current.set(l.assignee.id, { id: l.assignee.id, name: l.assignee.name }); });
  }
  const assigneeOptions = Array.from(assigneeOptionsRef.current.values()).sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
  const conversationsUnread = conversations.reduce((sum, c) => sum + (c.unread_count ?? 0), 0);
  // Every tab in the Leads | Lists | Groups | My Conversations row shows its count as plain number text, no pill
  // (Chris, 1 Nov). Leads = Open + Closed for the current search / "Assigned to" (as the Open / Closed counts below);
  // Lists only once lists can be loaded (paid plans), so a Starter account never shows a made-up 0. No number at all
  // until that tab's count has loaded (null).
  const tabCount = (n: number | null) => (n === null ? null : (
    // Under 400px a size smaller (12px) so the four tabs still fit 360px with three-digit counts and unread replies.
    <span data-tab-count="" className="text-xs min-[400px]:text-sm font-medium tabular-nums text-gray-500">{n}</span>
  ));

  // Summary cards scoped to the ACTIVE sub-tab only (Task M4 / product
  // decision): switching sub-tabs swaps the whole card row, it never mixes
  // metrics from more than one dataset.
  const summaryCards: SummaryCardData[] = (() => {
    if (leadsView === 'leads') {
      return [
        { label: 'Total Leads', value: total },
        { label: 'Hot', value: statusCounts.hot ?? 0, valueClassName: 'text-red-600' },
        { label: 'Warm', value: statusCounts.warm ?? 0, valueClassName: 'text-orange-500' },
        { label: 'Cold', value: statusCounts.cold ?? 0, valueClassName: 'text-blue-500' },
        { label: 'Visited', value: statusCounts.visited ?? 0, valueClassName: 'text-purple-600' },
        { label: 'Sold', value: statusCounts.sold ?? 0, valueClassName: 'text-green-600' },
        // Messages = sent + received combined (backend messages_total).
        { label: 'Messages', value: messagesTotal },
      ];
    }
    if (leadsView === 'groups') {
      const totalMembers = leadGroups.reduce((sum, g) => sum + (g.member_count ?? 0), 0);
      const cards: SummaryCardData[] = [
        { label: 'Total Groups', value: leadGroups.length },
        { label: 'Total Members', value: totalMembers },
      ];
      // Only add the unread cards when the breakdown was actually threaded in —
      // cheap because it rides on UsersPage's existing /leads/unread-count call.
      if (unreadBreakdown) {
        cards.push({ label: 'Unread Messages', value: unreadBreakdown.total_unread_messages });
        cards.push({ label: 'Unread Comments', value: unreadBreakdown.total_unread_comments });
      }
      return cards;
    }
    // My Conversations
    return [
      { label: 'Total Conversations', value: conversations.length },
      { label: 'Unread', value: conversationsUnread, valueClassName: conversationsUnread > 0 ? 'text-red-600' : undefined },
    ];
  })();

  // Time filter — show only leads first seen within the selected period (by first_seen_at).
  const displayLeads = (() => {
    if (timeFilter === 'all') return leads;
    const now = new Date();
    const cutoff = new Date(now);
    if (timeFilter === 'daily') cutoff.setDate(now.getDate() - 1);
    else if (timeFilter === 'weekly') cutoff.setDate(now.getDate() - 7);
    else if (timeFilter === 'monthly') cutoff.setMonth(now.getMonth() - 1);
    else if (timeFilter === 'annually') cutoff.setFullYear(now.getFullYear() - 1);
    return leads.filter((l) => {
      if (!l.first_seen_at) return false;
      const seen = new Date(l.first_seen_at);
      return !isNaN(seen.getTime()) && seen >= cutoff;
    });
  })();

  // Only leads still on the page stay chosen (a new page, tab, filter or search drops the rest).
  const choosableKey = choosableLeadIds(displayLeads).join(',');
  useEffect(() => {
    const onPage = new Set(choosableKey ? choosableKey.split(',').map(Number) : []);
    setChosen((prev) => {
      const next = new Set([...prev].filter((id) => onPage.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [choosableKey]);

  return (
    <div className="space-y-3 md:space-y-6" {...pullToRefresh.handlers}>
      <PullToRefreshIndicator
        isPulling={pullToRefresh.isPulling}
        isRefreshing={pullToRefresh.isRefreshing}
        pullDistance={pullToRefresh.pullDistance}
        threshold={pullToRefresh.threshold}
        className="md:hidden"
      />
      {/* Sub-tab toggle (Leads / Lists / Groups / My Conversations, each with its count) + Refresh on the far right.
          Phones: tabs span the width; Leads Report / Refresh are gone (pull to refresh). */}
      <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex w-full md:inline-flex md:w-auto items-center gap-0.5 md:gap-1 bg-gray-100 rounded-lg p-1">
        <button
          onClick={() => { setLeadsView('leads'); onGroupSelect?.(null); onConversationSelect?.(null); }}
          className={`h-10 md:h-8 px-0.5 min-[400px]:px-1 md:px-4 flex-auto md:flex-none justify-center whitespace-nowrap rounded-md text-sm font-medium transition-colors flex items-center gap-0.5 min-[400px]:gap-1 md:gap-1.5 ${leadsView === 'leads' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-700'}`}
        >
          Leads
          {tabCount(countsLoaded.leads ? tabCounts.open + tabCounts.closed : null)}
        </button>
        <button
          onClick={() => { setLeadsView('lists'); onGroupSelect?.(null); onLeadSelect(null); onConversationSelect?.(null); if (listsEnabled) void contactLists.reload(); }}
          className={`h-10 md:h-8 px-0.5 min-[400px]:px-1 md:px-4 flex-auto md:flex-none justify-center whitespace-nowrap rounded-md text-sm font-medium transition-colors flex items-center gap-0.5 min-[400px]:gap-1 md:gap-1.5 ${leadsView === 'lists' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-700'}`}
        >
          Lists
          {tabCount(listTabCount)}
        </button>
        <button
          onClick={() => { setLeadsView('groups'); onGroupSelect?.(null); onLeadSelect(null); onConversationSelect?.(null); }}
          className={`h-10 md:h-8 px-0.5 min-[400px]:px-1 md:px-4 flex-auto md:flex-none justify-center whitespace-nowrap rounded-md text-sm font-medium transition-colors flex items-center gap-0.5 min-[400px]:gap-1 md:gap-1.5 ${leadsView === 'groups' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-700'}`}
        >
          Groups
          {tabCount(countsLoaded.groups ? leadGroups.length : null)}
        </button>
        <button
          onClick={() => { setLeadsView('conversations'); onLeadSelect(null); onGroupSelect?.(null); onConversationSelect?.(null); fetchMyConversations(); }}
          className={`h-10 md:h-8 px-0.5 min-[400px]:px-1 md:px-4 flex-auto md:flex-none justify-center whitespace-nowrap rounded-md text-sm font-medium transition-colors flex items-center gap-0.5 min-[400px]:gap-1 md:gap-1.5 ${leadsView === 'conversations' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-700'}`}
        >
          {/* Phones under 400px read "Conversations" so the four tabs fit 360px with two-digit badges;
              "My " stays for screen readers. */}
          <span className="whitespace-nowrap"><span className="sr-only min-[400px]:not-sr-only">My{'\u00A0'}</span>Conversations</span>
          {tabCount(countsLoaded.conversations ? conversations.length : null)}
          {/* Unread replies keep their red alert badge (not a count of the tab's rows). */}
          {conversationsUnread > 0 && (
            <span className="flex items-center justify-center min-w-[18px] md:min-w-[20px] h-5 px-0.5 md:px-1 rounded-full bg-red-500 text-white text-[12px] font-bold">
              {conversationsUnread}
            </span>
          )}
        </button>
      </div>

      {/* Right side of the tabs row: Leads Report + Refresh (md+ only — Chris) */}
      <div className="hidden md:flex items-center gap-2">
        {/* Leads Report (internally "Storeel") — teal, distinct from the purple
            actions; opens in a new tab. */}
        {onViewStoreelReport && (
          <button
            type="button"
            onClick={onViewStoreelReport}
            className="h-9 px-3.5 inline-flex items-center gap-2 rounded-lg border border-[#0D9488] bg-white text-sm font-medium text-[#0D9488] hover:bg-teal-50 transition-colors shrink-0"
          >
            <TrendingUp className="w-4 h-4" />
            Leads Report
          </button>
        )}
      {/* Refresh whatever tab is showing */}
      <button
        type="button"
        onClick={() => { refreshCurrentView(); }}
        disabled={isLoading || isLoadingConversations || listsRefreshing}
        className="h-9 px-3.5 inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white text-sm font-medium text-gray-700 hover:bg-gray-50 hover:text-gray-900 transition-colors shrink-0 disabled:opacity-50"
      >
        <RefreshCw className={`w-4 h-4 ${isLoading || isLoadingConversations || listsRefreshing ? 'animate-spin' : ''}`} />
        Refresh
      </button>
      </div>
      </div>

      {/* Summary cards — scoped to the active sub-tab, above its content. The
          Leads inbox has none: its counts live on the Open / Closed tabs. */}
      {leadsView !== 'leads' && leadsView !== 'lists' && <SummaryCardRow cards={summaryCards} />}

      {leadsView === 'leads' ? (
      <>
      {/* Search & Filter Bar */}
      {/* Phones: just the search field + a Filters button (the sheet holds the rest). */}
      <div className="md:bg-white md:rounded-lg md:shadow-sm md:border md:border-gray-200 md:px-6 md:py-4">
        <div className="relative flex flex-wrap items-center gap-2 md:gap-3">
          {/* Search — takes remaining width (wraps the filters below it on narrow screens) */}
          <div className="relative flex-1 min-w-[10rem]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
            <Input
              placeholder="Search users or emails..."
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              enterKeyHint="search"
              onKeyDown={(e) => {
                // Phones: Enter searches straight away (no 300ms wait) and closes the keyboard.
                if (!isPhone || e.key !== 'Enter') return;
                if (searchTimeout.current) clearTimeout(searchTimeout.current);
                fetchLeads(searchQuery, statusFilter, undefined, undefined, 1);
                (e.target as HTMLInputElement).blur();
              }}
              className="pl-9 w-full bg-gray-50 border-gray-200 placeholder:text-gray-400 h-10 md:h-9 text-base md:text-sm"
            />
          </div>

          {/* Phone: Filters button (count badge when any sheet filter is on) */}
          <button
            ref={filtersButtonRef}
            type="button"
            onClick={() => setShowFilterSheet(true)}
            aria-label={activeSheetFilterCount > 0 ? `Filters, ${activeSheetFilterCount} on` : 'Filters'}
            className={`md:hidden relative h-10 px-3 inline-flex items-center gap-1.5 rounded-md border text-sm font-medium shrink-0 transition-colors ${activeSheetFilterCount > 0 ? 'border-gray-400 text-gray-900 bg-gray-100' : 'border-gray-200 text-gray-700 bg-white active:bg-gray-50'}`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            Filters
            {activeSheetFilterCount > 0 && (
              <span className="flex items-center justify-center min-w-[20px] h-5 px-1 rounded-full bg-[#202224] text-white text-xs font-bold">
                {activeSheetFilterCount}
              </span>
            )}
          </button>

          {/* Status filter */}
          <Select value={statusFilter} onValueChange={handleStatusFilterChange}>
            <SelectTrigger className="hidden md:flex w-32 bg-white border-gray-200 h-9 text-sm shrink-0 !ring-0 !outline-none !shadow-none focus:!ring-0 focus-visible:!ring-2 focus-visible:!ring-gray-400 focus-visible:!ring-offset-1">
              {statusFilter === 'hot' && <span className="flex items-center gap-1.5"><img src="/hot-icon.svg" className="w-3 h-3.5" />Hot</span>}
              {statusFilter === 'warm' && <span className="flex items-center gap-1.5"><img src="/warm-icon.svg" className="w-2 h-3.5" />Warm</span>}
              {statusFilter === 'cold' && <span className="flex items-center gap-1.5"><img src="/cold-icon.svg" className="w-3.5 h-3.5" />Cold</span>}
              {statusFilter === 'visited' && <span className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" />Visited</span>}
              {statusFilter === 'sold' && <span className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5" />Sold</span>}
              {statusFilter === 'opted_out' && <span className="flex items-center gap-1.5 whitespace-nowrap"><Ban className="w-3.5 h-3.5" />Opted out</span>}
              {statusFilter === 'all' && <SelectValue placeholder="Status" />}
            </SelectTrigger>
            <SelectContent className="leads-filter-menu">
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="hot"><span className="flex items-center gap-1.5"><img src="/hot-icon.svg" className="w-3 h-3.5" />Hot</span></SelectItem>
              <SelectItem value="warm"><span className="flex items-center gap-1.5"><img src="/warm-icon.svg" className="w-2 h-3.5" />Warm</span></SelectItem>
              <SelectItem value="cold"><span className="flex items-center gap-1.5"><img src="/cold-icon.svg" className="w-3.5 h-3.5" />Cold</span></SelectItem>
              <SelectItem value="visited"><span className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" />Visited</span></SelectItem>
              <SelectItem value="sold"><span className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5" />Sold</span></SelectItem>
              {/* The stop list (Chris 17 Nov 2026: "Where is stop list?"): everyone who replied STOP or unsubscribed. */}
              <SelectItem value="opted_out"><span className="flex items-center gap-1.5"><Ban className="w-3.5 h-3.5" />Opted out</span></SelectItem>
            </SelectContent>
          </Select>

          {/* Assigned to — a checkbox per choice, unioned (Chris 11 Nov 2026 (d)); admins also get each
              teammate seen in the list. */}
          <AssignedFilterMenu value={assignedFilter} onChange={handleAssignedChange} teamLeads={teamLeads} teammates={assigneeOptions} />

          {/* Time filter — leads by first-seen period */}
          <Select value={timeFilter} onValueChange={(v) => setTimeFilter(v as typeof timeFilter)}>
            <SelectTrigger className="hidden md:flex w-32 bg-white border-gray-200 h-9 text-sm shrink-0 !ring-0 !outline-none !shadow-none focus:!ring-0 focus-visible:!ring-2 focus-visible:!ring-gray-400 focus-visible:!ring-offset-1">
              <SelectValue placeholder="All Time" />
            </SelectTrigger>
            <SelectContent className="leads-filter-menu">
              <SelectItem value="all">All Time</SelectItem>
              <SelectItem value="daily">Daily</SelectItem>
              <SelectItem value="weekly">Weekly</SelectItem>
              <SelectItem value="monthly">Monthly</SelectItem>
              <SelectItem value="annually">Annually</SelectItem>
            </SelectContent>
          </Select>

          {/* Message Group — bulk messaging */}
          <Button
            onClick={() => (showMessageGroup ? setShowMessageGroup(false) : openMessageGroup())}
            className="hidden md:inline-flex h-9 px-4 text-sm bg-[#6C60FF] hover:bg-[#5A4FE5] text-white shrink-0 gap-1.5"
          >
            <MessageSquare className="w-4 h-4" />
            <span className="hidden sm:inline">Message Group</span>
          </Button>

          {/* Search Group — global commentary search */}
          <Button
            variant="outline"
            onClick={() => (showSearchGroup ? setShowSearchGroup(false) : openSearchGroup())}
            className={`hidden md:inline-flex h-9 px-4 text-sm shrink-0 gap-1.5 border-gray-300 text-gray-800 hover:bg-gray-100 hover:text-gray-900 ${showSearchGroup ? 'bg-gray-100 border-gray-400' : ''}`}
          >
            <Search className="w-4 h-4" />
            <span className="hidden sm:inline">Search Group</span>
          </Button>

          {/* Clear */}
          <Button
            variant="outline"
            onClick={handleClear}
            className="hidden md:inline-flex h-9 px-4 text-sm border-gray-200 text-gray-600 hover:bg-gray-50 shrink-0"
          >
            Clear
          </Button>


          {/* Search Group Commentary popover */}
          {showSearchGroup && (
            <>
              <div className="fixed inset-0 z-40" aria-hidden="true" onClick={() => setShowSearchGroup(false)} />
              <div
                ref={searchGroupPanelRef}
                {...searchGroupDialogProps}
                className="absolute right-0 top-full mt-2 z-50 w-[520px] max-w-[92vw] bg-white rounded-xl shadow-2xl border border-gray-200 overflow-hidden"
              >
                {/* Header */}
                <div className="flex items-start gap-3 px-4 pt-4 pb-3">
                  <div className="h-9 w-9 rounded-full bg-gray-100 flex items-center justify-center shrink-0">
                    <Search className="w-4 h-4 text-gray-700" />
                  </div>
                  <div className="min-w-0">
                    <p id="search-group-title" className="text-sm font-bold text-gray-900">Search Group Commentary</p>
                    <p className="text-xs text-gray-600">Search messages and activity for the leads on this page</p>
                  </div>
                </div>

                {/* Search input */}
                <div className="px-4 pb-3">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      ref={groupInputRef}
                      value={groupQuery}
                      onChange={(e) => setGroupQuery(e.target.value)}
                      placeholder="Search..."
                      className="w-full h-10 pl-9 pr-9 text-sm border-2 border-gray-300 focus:border-gray-500 rounded-lg outline-none bg-white text-gray-700 placeholder:text-gray-400"
                    />
                    {groupQuery && (
                      <button
                        onClick={() => { setGroupQuery(''); groupInputRef.current?.focus(); }}
                        aria-label="Clear search"
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Results */}
                <div className="max-h-[320px] overflow-y-auto border-t border-gray-100">
                  {isBuildingIndex ? (
                    <div className="flex items-center justify-center gap-2 py-10">
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-gray-600" />
                      <span className="text-sm text-gray-600">Loading messages...</span>
                    </div>
                  ) : !groupQ ? (
                    <p className="text-sm text-gray-600 text-center py-10">Type to search messages &amp; comments…</p>
                  ) : groupResults.length === 0 ? (
                    <p className="text-sm text-gray-600 text-center py-10">No results found</p>
                  ) : (
                    groupResults.map((r, idx) => (
                      <button
                        key={`${r.lead.id}-${r.kind}-${idx}`}
                        onClick={() => {
                          if (onCommentaryJump) onCommentaryJump(r.lead, { kind: r.kind, id: r.targetId });
                          else onLeadSelect(r.lead);
                          setShowSearchGroup(false);
                        }}
                        className="w-full text-left px-4 py-3 hover:bg-gray-50 flex gap-3 border-b border-gray-50 last:border-0 transition-colors"
                      >
                        <Avatar className="h-9 w-9 shrink-0">
                          <AvatarImage src={r.lead.user?.profile_image} alt={leadDisplayName(r.lead)} />
                          <AvatarFallback className="bg-[#E5E7EB] text-[#202224] text-xs font-medium">
                            {getInitials(leadDisplayName(r.lead))}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-gray-900 truncate">{leadDisplayName(r.lead)}</span>
                            <span className="text-xs text-gray-600 shrink-0">{r.meta}</span>
                          </div>
                          {r.title && (
                            <p className="text-xs font-medium text-gray-700 mt-0.5 truncate">{highlightMatch(r.title, groupQuery)}</p>
                          )}
                          <p className="text-xs text-gray-600 mt-0.5 line-clamp-2">{highlightMatch(r.body, groupQuery)}</p>
                        </div>
                      </button>
                    ))
                  )}
                </div>

                {/* Footer count */}
                {groupQ && !isBuildingIndex && (
                  <div className="px-4 py-2.5 border-t border-gray-100 bg-gray-50 text-xs text-gray-600">
                    {groupResults.length} result{groupResults.length === 1 ? '' : 's'} found across {groupLeadCount} leads on this page
                  </div>
                )}
              </div>
            </>
          )}

          {/* Message Group popover */}
          {showMessageGroup && (
            <>
              <div className="fixed inset-0 z-40" aria-hidden="true" onClick={() => setShowMessageGroup(false)} />
              <div
                ref={messageGroupPanelRef}
                {...messageGroupDialogProps}
                className="absolute right-0 top-full mt-2 z-50 w-[380px] max-w-[92vw] bg-white rounded-xl shadow-2xl border border-gray-200 overflow-hidden flex flex-col"
              >
                {/* Header */}
                <div className="flex items-start gap-3 px-4 pt-4 pb-3">
                  <div className="h-9 w-9 rounded-lg bg-gray-100 flex items-center justify-center shrink-0">
                    <MessageSquare className="w-4 h-4 text-gray-700" />
                  </div>
                  <div className="min-w-0">
                    <p id="message-group-title" className="text-sm font-bold text-gray-900">Message Group</p>
                    <p className="text-xs text-gray-600">Send a message to multiple leads</p>
                  </div>
                </div>

                {/* Search leads */}
                <div className="px-4 pb-3">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      value={mgSearch}
                      onChange={(e) => setMgSearch(e.target.value)}
                      placeholder="Search leads..."
                      className="w-full h-10 pl-9 pr-3 text-sm border border-gray-200 rounded-lg outline-none bg-gray-50 text-gray-700 placeholder:text-gray-400 focus:border-gray-400"
                    />
                  </div>
                </div>

                {/* Group name */}
                <div className="px-4 pb-3">
                  <p className="text-sm font-semibold text-gray-900 mb-1.5">Group Name</p>
                  <input
                    value={mgGroupName}
                    onChange={(e) => setMgGroupName(e.target.value)}
                    placeholder="Enter group name..."
                    className="w-full h-10 px-3 text-sm border border-gray-200 rounded-lg outline-none bg-white text-gray-700 placeholder:text-gray-400 focus:border-gray-400"
                  />
                </div>

                {/* Select All + status filter + AI Suggest */}
                <div className="px-4 flex items-center gap-2 relative">
                  <button
                    onClick={toggleSelectAll}
                    disabled={mgFiltered.length === 0}
                    className="flex-1 min-w-0 flex items-center gap-1.5 px-2 py-2 rounded-lg border border-gray-200 bg-gray-50 text-xs font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50 transition-colors"
                  >
                    <span className={`h-4 w-4 rounded border flex items-center justify-center shrink-0 ${allFilteredSelected ? 'bg-[#202224] border-[#202224]' : 'border-gray-300 bg-white'}`}>
                      {allFilteredSelected && <Check className="w-3 h-3 text-white" />}
                    </span>
                    <span className="truncate">Select All ({mgSelected.size})</span>
                  </button>
                  <Select value={mgStatusFilter} onValueChange={setMgStatusFilter}>
                    <SelectTrigger className="w-24 h-[42px] bg-white border-gray-200 text-sm shrink-0 !ring-0 !outline-none !shadow-none focus:!ring-0 focus-visible:!ring-2 focus-visible:!ring-[#6C60FF] focus-visible:!ring-offset-1">
                      {mgStatusFilter === 'hot' && <span className="flex items-center gap-1.5"><img src="/hot-icon.svg" className="w-3 h-3.5" />Hot</span>}
                      {mgStatusFilter === 'warm' && <span className="flex items-center gap-1.5"><img src="/warm-icon.svg" className="w-2 h-3.5" />Warm</span>}
                      {mgStatusFilter === 'cold' && <span className="flex items-center gap-1.5"><img src="/cold-icon.svg" className="w-3.5 h-3.5" />Cold</span>}
                      {mgStatusFilter === 'visited' && <span className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" />Visited</span>}
                      {mgStatusFilter === 'sold' && <span className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5" />Sold</span>}
                      {mgStatusFilter === 'all' && <SelectValue placeholder="Status" />}
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Status</SelectItem>
                      <SelectItem value="hot"><span className="flex items-center gap-1.5"><img src="/hot-icon.svg" className="w-3 h-3.5" />Hot</span></SelectItem>
                      <SelectItem value="warm"><span className="flex items-center gap-1.5"><img src="/warm-icon.svg" className="w-2 h-3.5" />Warm</span></SelectItem>
                      <SelectItem value="cold"><span className="flex items-center gap-1.5"><img src="/cold-icon.svg" className="w-3.5 h-3.5" />Cold</span></SelectItem>
                      <SelectItem value="visited"><span className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" />Visited</span></SelectItem>
                      <SelectItem value="sold"><span className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5" />Sold</span></SelectItem>
                    </SelectContent>
                  </Select>

                  {/* AI Suggest */}
                  <button
                    onClick={() => setShowMgAiActions((v) => !v)}
                    title="AI Suggest"
                    className="h-9 px-4 rounded-lg shrink-0 flex items-center gap-1.5 whitespace-nowrap hover:opacity-90 transition-opacity"
                    style={{
                      border: '1.5px solid transparent',
                      backgroundImage: 'linear-gradient(white, white), linear-gradient(to right, #6C60FF, #FF5FAD)',
                      backgroundOrigin: 'border-box',
                      backgroundClip: 'padding-box, border-box',
                    }}
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0 text-[#6C60FF]" />
                    <span className="bg-gradient-to-r from-[#6C60FF] to-[#FF5FAD] bg-clip-text text-transparent text-xs font-semibold">AI Suggest</span>
                  </button>

                  {showMgAiActions && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setShowMgAiActions(false)} />
                      <div className="absolute right-4 top-full mt-2 z-50 w-[280px] max-w-[88vw] bg-white rounded-xl shadow-2xl border border-gray-200 overflow-hidden">
                        <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-gray-100">
                          <div className="flex items-center gap-1.5">
                            <Lightbulb className="w-3.5 h-3.5 text-[#6C60FF]" />
                            <p className="text-[12px] font-semibold text-gray-600 uppercase tracking-wider">Suggested Actions</p>
                          </div>
                          {mgAiCredits > 0 && (
                            <span className="flex items-center gap-1 px-2 h-6 rounded-full bg-purple-100 text-[#6C60FF] text-[12px] font-semibold shrink-0">
                              <Sparkles className="w-3 h-3" /> 1 credit
                            </span>
                          )}
                        </div>
                        <div className="max-h-[280px] overflow-y-auto p-2 space-y-1.5">
                          {AI_GROUP_ACTIONS.map((a) => {
                            const Icon = a.icon;
                            const isGenerating = mgGeneratingAction === a.key;
                            return (
                              <button
                                key={a.key}
                                onClick={() => handleMgAiAction(a.key)}
                                disabled={mgGeneratingAction !== null}
                                className="w-full text-left flex items-start gap-3 px-3 py-2.5 rounded-lg border border-gray-200 hover:border-[#6C60FF] hover:bg-purple-50/40 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                              >
                                {isGenerating ? (
                                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-[#6C60FF] shrink-0 mt-0.5" />
                                ) : (
                                  <Icon className="w-4 h-4 text-gray-500 shrink-0 mt-0.5" />
                                )}
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-gray-900">{a.title}</p>
                                  <p className="text-xs text-gray-600">{isGenerating ? 'Generating…' : a.desc}</p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Leads list */}
                <div className="px-4 py-3">
                  <div className="max-h-[200px] overflow-y-auto rounded-lg border border-gray-100 divide-y divide-gray-50">
                    {mgLoading ? (
                      <div className="flex items-center justify-center gap-2 py-8">
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-[#6C60FF]" />
                        <span className="text-sm text-gray-600">Loading leads...</span>
                      </div>
                    ) : mgLoadError ? (
                      <p className="text-sm text-red-500 text-center py-8">{mgLoadError}</p>
                    ) : mgFiltered.length === 0 ? (
                      <p className="text-sm text-gray-600 text-center py-8">No leads found</p>
                    ) : (
                      mgFiltered.map((lead) => {
                        const checked = mgSelected.has(lead.id);
                        return (
                          <button
                            key={lead.id}
                            onClick={() => toggleMgSelect(lead.id)}
                            className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-gray-50 transition-colors"
                          >
                            <span className={`h-4 w-4 rounded border flex items-center justify-center shrink-0 ${checked ? 'bg-[#6C60FF] border-[#6C60FF]' : 'border-gray-300 bg-white'}`}>
                              {checked && <Check className="w-3 h-3 text-white" />}
                            </span>
                            <Avatar className="h-8 w-8 shrink-0">
                              <AvatarImage src={lead.user?.profile_image} alt={leadDisplayName(lead)} />
                              <AvatarFallback className="bg-[#6C60FF] text-white text-[12px] font-medium">
                                {getInitials(leadDisplayName(lead))}
                              </AvatarFallback>
                            </Avatar>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-semibold text-gray-900 truncate flex items-center gap-1.5">
                                {leadDisplayName(lead)}
                                {!lead.user?.id && <GuestBadge />}
                              </div>
                              <div className="text-xs text-gray-600 truncate">{leadHasContact(lead) ? leadDisplayEmail(lead) : NO_CONTACT_DETAILS}</div>
                            </div>
                            {lead.status && (
                              <span
                                role="img"
                                aria-label={`${lead.status.charAt(0).toUpperCase()}${lead.status.slice(1)} lead`}
                                className={`flex items-center justify-center h-6 w-7 rounded-md border shrink-0 ${STATUS_TRIGGER_CLASS[lead.status]}`}
                              >
                                {lead.status === 'hot' && <img src="/hot-icon.svg" className="w-3 h-3.5" alt="" />}
                                {lead.status === 'warm' && <img src="/warm-icon.svg" className="w-2 h-3.5" alt="" />}
                                {lead.status === 'cold' && <img src="/cold-icon.svg" className="w-3.5 h-3.5" alt="" />}
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Message body */}
                <div className="px-4 pb-3">
                  <div className="flex items-center justify-between mb-1.5">
                    <p className="text-sm font-semibold text-gray-900">Message</p>
                    {mgLastAiAction && (
                      <button
                        onClick={() => handleMgAiAction(mgLastAiAction, true)}
                        disabled={mgGeneratingAction !== null}
                        title="Regenerate (free)"
                        className="flex items-center gap-1 px-2 h-6 rounded-md border border-[#6C60FF] text-[#6C60FF] bg-purple-50 hover:bg-purple-100 text-[12px] font-medium disabled:opacity-50 transition-colors"
                      >
                        {mgGeneratingAction ? (
                          <div className="animate-spin rounded-full h-3 w-3 border-b-2 border-[#6C60FF]" />
                        ) : (
                          <RefreshCw className="w-3 h-3" />
                        )}
                        Retry
                      </button>
                    )}
                  </div>
                  <textarea
                    value={mgMessage}
                    onChange={(e) => { setMgMessage(e.target.value); if (e.target.value === '') setMgLastAiAction(null); }}
                    placeholder="Type your message here..."
                    rows={3}
                    className="w-full text-sm text-gray-700 placeholder:text-gray-400 resize-none border border-gray-200 rounded-lg outline-none focus:border-[#6C60FF] px-3 py-2.5 leading-relaxed"
                  />
                </div>

                {/* Footer actions */}
                <div className="flex items-center gap-3 px-4 py-3 border-t border-gray-100">
                  <button
                    onClick={() => setShowMessageGroup(false)}
                    className="flex-1 h-10 rounded-lg border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSendGroup}
                    disabled={mgSelected.size === 0 || !mgMessage.trim() || !mgGroupName.trim() || mgSending}
                    className="flex-1 flex items-center justify-center gap-2 h-10 rounded-lg bg-[#6C60FF] hover:bg-[#5A4FE5] text-white text-sm font-medium disabled:opacity-50 transition-colors"
                  >
                    <Send className="w-4 h-4" />
                    {mgSending ? 'Sending...' : `Send to ${mgSelected.size}`}
                  </button>
                </div>
              </div>
            </>
          )}

        </div>
      </div>

      {/* Open / Closed tabs (Closed = archived) */}
      {/* Toggle buttons (aria-pressed), not role="tab": an app-wide
          [aria-selected="true"] rule paints selected elements solid purple. */}
      <div className="flex items-center gap-6 border-b border-gray-200 px-1" aria-label="Open or closed leads">
        {([['Open', false, tabCounts.open], ['Closed', true, tabCounts.closed]] as const).map(([label, closed, count]) => (
          <button
            key={label}
            type="button"
            aria-pressed={showClosed === closed}
            onClick={() => handleTabChange(closed)}
            className={`-mb-px pb-2.5 text-sm font-semibold uppercase tracking-wide border-b-2 transition-colors ${showClosed === closed ? 'border-[#6C60FF] text-gray-900' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
          >
            {label} <span className="ml-1 text-gray-500 font-medium">({count})</span>
          </button>
        ))}
        {/* Leads staff dropdown (Chris 2 Dec 2026): all of this account's leads, or one External account's. */}
        <div className="ml-auto flex items-center">
          <LeadsStaffSwitch accounts={staffAccounts} value={staffAccount} onChange={handleStaffAccountChange} />
        </div>
      </div>

      <LeadsFilterSheet
        open={showFilterSheet}
        onOpenChange={setShowFilterSheet}
        statusFilter={statusFilter}
        onStatusChange={handleStatusFilterChange}
        assignedFilter={assignedFilter}
        onAssignedChange={handleAssignedChange}
        teamLeads={teamLeads}
        assigneeOptions={assigneeOptions}
        timeFilter={timeFilter}
        onTimeChange={setTimeFilter}
        canClear={activeSheetFilterCount > 0}
        onClear={handleClearSheetFilters}
        onMessageGroup={() => { pendingGroupToolRef.current = 'message'; setShowFilterSheet(false); }}
        onSearchGroup={() => { pendingGroupToolRef.current = 'search'; setShowFilterSheet(false); }}
        onCloseAutoFocus={handleFilterSheetCloseAutoFocus}
      />

      <LeadConfirmDialog
        kind={bulkDeleteCount !== null ? 'bulk-delete' : confirming?.kind ?? null}
        count={bulkDeleteCount ?? 0}
        leadName={confirming ? (confirming.lead.user?.name?.trim() || confirming.lead.user?.phone_number || confirming.lead.user?.email || WEBSITE_VISITOR) : ''}
        onCancel={() => { setConfirming(null); setBulkDeleteCount(null); }}
        onConfirm={runConfirmed}
      />

      {/* Inbox list — phones render each lead as its own card, so no outer card there */}
      <div className="md:bg-white md:rounded-lg md:shadow-sm md:border md:border-gray-200">
        {chosen.size > 0 && (
          // As on a List's page: the count, the action, and a clear button.
          <div className="flex flex-wrap md:flex-nowrap items-center gap-x-2 gap-y-1 md:gap-2 rounded-lg md:rounded-none md:rounded-t-lg border md:border-0 md:border-b border-gray-100 bg-[#6C60FF]/5 px-3 py-2 mb-2 md:mb-0 md:px-4" data-testid="leads-bulk-bar">
            <span className="order-1 md:order-none mr-auto text-sm font-medium text-gray-900" aria-live="polite">{chosen.size} chosen</span>
            <button
              type="button"
              onClick={handleBulkMarkRead}
              disabled={bulkReading}
              data-testid="leads-bulk-mark-read"
              className="order-3 md:order-none flex-1 md:flex-none whitespace-nowrap inline-flex h-10 md:h-8 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6C60FF]/40"
            >
              {bulkReading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCheck className="h-4 w-4" aria-hidden="true" />}
              Mark read
            </button>
            {/* Close on the Open tab, Reopen on the Closed tab (Chris 16 Dec 2026), as each row's own button. */}
            <button
              type="button"
              onClick={handleBulkClose}
              disabled={bulkClosing}
              data-testid="leads-bulk-close"
              className="order-3 md:order-none flex-1 md:flex-none whitespace-nowrap inline-flex h-10 md:h-8 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6C60FF]/40"
            >
              {bulkClosing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : showClosed ? <ArchiveRestore className="h-4 w-4" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
              {showClosed ? 'Reopen' : 'Close'}
            </button>
            {/* Delete on the Closed tab only (Chris 2 Jan 2027), when a chosen lead may be deleted; asks first. */}
            {showBulkDelete(showClosed, displayLeads, chosen) && (
              <button
                type="button"
                onClick={() => setBulkDeleteCount(deletableChosen(displayLeads, chosen).length)}
                data-testid="leads-bulk-delete"
                className="order-3 md:order-none flex-1 md:flex-none whitespace-nowrap inline-flex h-10 md:h-8 items-center justify-center gap-2 rounded-lg border border-red-200 bg-white px-3 text-sm font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete
              </button>
            )}
            <button
              type="button"
              onClick={() => setChosen(new Set())}
              aria-label="Clear the choice"
              className="order-2 md:order-none inline-flex h-10 w-10 md:h-8 md:w-8 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6C60FF]/40"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            {/* Phones: the count and the clear button on the first row, the actions on their own row (2 Jan 2027). */}
            <div className="order-2 basis-full h-0 md:hidden" aria-hidden="true" />
          </div>
        )}
        <LeadsInboxTable
          leads={displayLeads}
          isLoading={showListLoading}
          error={error}
          emptyState={
            <>
              <p className="text-sm text-gray-600">{showClosed ? 'No closed leads' : 'No leads found'}</p>
              {hasActiveFilters && (
                <button onClick={handleClear} className="mt-2 text-xs text-[#6C60FF] hover:underline">Clear filters</button>
              )}
            </>
          }
          selectedLeadId={selectedLead?.id ?? null}
          flash={flash}
          isClosedTab={showClosed}
          onSelect={(lead) => onLeadSelect(lead)}
          onArchive={(lead) => (showClosed ? handleArchiveLead(lead.id) : setConfirming({ kind: 'close', lead }))}
          onDelete={(lead) => setConfirming({ kind: 'delete', lead })}
          onMarkRead={handleMarkRead}
          onMarkUnread={handleMarkUnread}
          onLeadPatched={patchLead}
          onRemove={handleRemoveFromList}
          onJoin={handleJoin}
          chosen={chosen}
          onChoose={(id) => setChosen((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
          })}
          onChoosePage={(ids) => setChosen((prev) => (ids.every((id) => prev.has(id)) ? new Set() : new Set(ids)))}
        />

        {/* Pagination footer */}
        {!showListLoading && !error && total > 0 && (
          <div className="flex items-center justify-between gap-3 px-1 md:px-6 py-3 md:border-t md:border-gray-100">
            <span className="text-xs sm:text-sm text-gray-600">
              Showing {(page - 1) * perPage + 1}–{Math.min(page * perPage, total)} of {total}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => handlePageChange(page - 1)}
                disabled={page <= 1}
                className="h-8 px-3 rounded-md border border-gray-200 text-gray-600 text-xs font-medium hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent transition-colors"
              >
                Prev
              </button>
              <span className="text-xs text-gray-600 whitespace-nowrap">Page {page} of {totalPages}</span>
              <button
                onClick={() => handlePageChange(page + 1)}
                disabled={page >= totalPages}
                className="h-8 px-3 rounded-md border border-gray-200 text-gray-600 text-xs font-medium hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent transition-colors"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
      </>
      ) : leadsView === 'lists' ? (
        /* ─── Lists view (newsletter contact lists; own summary cards) ─── */
        <ListsTab
          ref={listsRef}
          state={contactLists}
          plan={plan}
          groups={leadGroups.map((g) => ({ id: g.id, name: g.name, member_count: g.member_count ?? 0 }))}
        />
      ) : leadsView === 'groups' ? (
        /* ─── Groups view (table) ─────────────────────────────────── */
        <div className="bg-white rounded-lg shadow-sm border border-gray-200">
          {leadGroups.length === 0 ? (
            <div className="text-center py-16">
              <span className="inline-flex h-12 w-12 rounded-xl bg-purple-100 items-center justify-center mb-3">
                <Users className="w-6 h-6 text-[#6C60FF]" />
              </span>
              <p className="text-sm font-medium text-gray-700">No groups yet</p>
              <p className="text-xs text-gray-600 mt-1">Create one from the Leads tab using "Message Group".</p>
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-gray-100">
                      <th className="px-6 py-3 text-left text-sm font-bold text-gray-700">Group</th>
                      <th className="px-6 py-3 text-left text-sm font-bold text-gray-700">Members</th>
                      <th className="px-6 py-3 text-left text-sm font-bold text-gray-700">Created</th>
                      <th className="px-6 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {leadGroups.map((g) => {
                      const isSelected = selectedGroupId === g.id;
                      return (
                        <tr
                          key={g.id}
                          className={`transition-colors cursor-pointer ${isSelected ? 'bg-purple-50' : 'hover:bg-gray-50'}`}
                          style={isSelected ? { boxShadow: 'inset 3px 0 0 #6C60FF' } : {}}
                          onClick={() => onGroupSelect?.(g.id)}
                        >
                          <td className="px-6 py-3">
                            <div className="flex items-center gap-2.5">
                              <span className="h-9 w-9 rounded-lg bg-purple-100 flex items-center justify-center shrink-0">
                                <Users className="w-4 h-4 text-[#6C60FF]" />
                              </span>
                              <span className="text-base font-semibold text-gray-900">{g.name}</span>
                            </div>
                          </td>
                          <td className="px-6 py-3">
                            <div className="flex items-center">
                              {(g.members ?? []).slice(0, 4).map((m, i) => (
                                <Avatar key={m.lead_id} className={`h-8 w-8 border-2 border-white ${i > 0 ? '-ml-2' : ''}`}>
                                  <AvatarImage src={m.profile_image ?? undefined} alt={groupMemberName(m)} />
                                  <AvatarFallback className="bg-[#6C60FF] text-white text-[12px] font-medium">{getInitials(groupMemberName(m))}</AvatarFallback>
                                </Avatar>
                              ))}
                              {g.member_count > 4 && (
                                <span className="-ml-2 h-8 w-8 rounded-full border-2 border-white bg-gray-100 text-gray-600 text-[12px] font-semibold flex items-center justify-center">
                                  +{g.member_count - 4}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-3">
                            <span className="text-gray-600">{formatDate(g.created_at)}</span>
                          </td>
                          <td className="px-6 py-3 text-right">
                            <ChevronLeft className="w-4 h-4 text-gray-300 rotate-180 inline-block" />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <div className="md:hidden divide-y divide-gray-100">
                {leadGroups.map((g) => {
                  const isSelected = selectedGroupId === g.id;
                  return (
                    <div
                      key={g.id}
                      className={`px-4 py-4 cursor-pointer ${isSelected ? 'bg-purple-50' : ''}`}
                      onClick={() => onGroupSelect?.(g.id)}
                    >
                      <div className="flex items-center gap-3">
                        <span className="h-9 w-9 rounded-lg bg-purple-100 flex items-center justify-center shrink-0">
                          <Users className="w-4 h-4 text-[#6C60FF]" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-gray-900 truncate">{g.name}</div>
                          <div className="text-xs text-gray-600 mt-0.5">
                            {g.member_count} member{g.member_count === 1 ? '' : 's'} · {formatDate(g.created_at)}
                          </div>
                        </div>
                        <div className="flex items-center shrink-0">
                          {(g.members ?? []).slice(0, 3).map((m, i) => (
                            <Avatar key={m.lead_id} className={`h-7 w-7 border-2 border-white ${i > 0 ? '-ml-2' : ''}`}>
                              <AvatarImage src={m.profile_image ?? undefined} alt={groupMemberName(m)} />
                              <AvatarFallback className="bg-[#6C60FF] text-white text-[12px] font-medium">{getInitials(groupMemberName(m))}</AvatarFallback>
                            </Avatar>
                          ))}
                          {g.member_count > 3 && (
                            <span className="-ml-2 h-7 w-7 rounded-full border-2 border-white bg-gray-100 text-gray-600 text-[12px] font-semibold flex items-center justify-center">
                              +{g.member_count - 3}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      ) : (
        /* ─── My Conversations view ───────────────────────────────── */
        <div className="bg-white rounded-lg shadow-sm border border-gray-200">
          {showConversationsLoading ? (
            <div className="flex items-center justify-center gap-2 py-16">
              <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-[#6C60FF]" />
              <span className="text-sm text-gray-600">Loading conversations...</span>
            </div>
          ) : conversations.length === 0 ? (
            <div className="text-center py-16">
              <span className="inline-flex h-12 w-12 rounded-xl bg-purple-100 items-center justify-center mb-3">
                <MessageSquare className="w-6 h-6 text-[#6C60FF]" />
              </span>
              <p className="text-sm font-medium text-gray-700">No conversations yet</p>
              <p className="text-xs text-gray-600 mt-1">Messages with campaign owners will appear here.</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {conversations.map((c) => {
                const isSelected = selectedConversationId === c.lead_id;
                const lm = c.last_message;
                return (
                  <div
                    key={c.lead_id}
                    className={`flex items-center gap-3 px-4 sm:px-6 py-3 cursor-pointer transition-colors ${isSelected ? 'bg-purple-50' : 'hover:bg-gray-50'}`}
                    style={isSelected ? { boxShadow: 'inset 3px 0 0 #6C60FF' } : {}}
                    onClick={() => onConversationSelect?.(c)}
                  >
                    <Avatar className="h-10 w-10 shrink-0">
                      <AvatarImage src={c.owner.profile_image} alt={c.owner.name} />
                      <AvatarFallback className="bg-[#6C60FF] text-white text-xs font-medium">{getInitials(c.owner.name)}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-gray-900 truncate">{c.owner.name}</span>
                        <span className="text-xs text-gray-600 shrink-0">{getTimeAgo(c.last_message_at)}</span>
                      </div>
                      {c.story?.title && (
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs text-gray-600 truncate">Re: {c.story.title}</span>
                          {c.campaign_deleted && <CampaignDeletedTag />}
                        </div>
                      )}
                      {lm && (
                        <div className="text-xs text-gray-600 truncate mt-0.5">
                          {lm.from_me && <span className="text-gray-600">You: </span>}{lm.body}
                        </div>
                      )}
                    </div>
                    {c.unread_count > 0 && (
                      <span className="flex items-center justify-center min-w-[22px] h-5 px-1 rounded-lg bg-red-500 text-white text-[12px] font-bold shrink-0">
                        {c.unread_count}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

    </div>
  );
}
