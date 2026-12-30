import { useEffect, useState } from 'react';
import LeadsTab from '../components/LeadsTab';
import LeadDetailDrawer from '../components/LeadDetailDrawer';
import GroupDetailDrawer from '../components/GroupDetailDrawer';
import ConversationDrawer from '../components/ConversationDrawer';
import SendMessageDialog from '../components/leads/SendMessageDialog';
import DesktopAlertsBar from '../components/leads/DesktopAlertsBar';
import { Plus } from 'lucide-react';
import { Lead, CommentaryTarget, Conversation, leadsAPI } from '../services/leadsAPI';
import { useAuth } from '../contexts/AuthContext';
import { LEADS_SHOW_LIST_EVENT } from '../utils/leadsNav';

interface LeadsPageProps {
  // Set by App when a lead_message notification is clicked; consumed (and cleared)
  // here by opening that lead's "My Conversations" thread.
  openConversationLeadId?: number | null;
  onConversationOpened?: () => void;
  onNavigate?: (page: string) => void;
  onViewStoreelReport?: (propertyId?: number | string, propertyName?: string) => void;
  // Set by App when a lead_unassigned / lead_assigned notification is clicked;
  // opens that lead once the list has it. Cleared through onLeadOpened.
  openLeadId?: number | null;
  openLeadHint?: string | null;
  onLeadOpened?: () => void;
  // Set by App when "Send Message" is picked from the phone "+" menu; opens the
  // Send Message dialog, then cleared through onSendMessageOpened.
  openSendMessage?: boolean;
  onSendMessageOpened?: () => void;
  // Set by App after a Storeel is sent to a Single person (Chris 30 Nov 2026): the Leads list, with that lead's row
  // flashing yellow as just added. Cleared through onFlashLeadHandled.
  flashLeadId?: number | null;
  onFlashLeadHandled?: () => void;
}

// Leads — its own top-level page (previously the first tab of the Users page).
export default function LeadsPage({ openConversationLeadId, onConversationOpened, onNavigate, onViewStoreelReport, openLeadId: requestedLeadId, openLeadHint, onLeadOpened, openSendMessage, onSendMessageOpened, flashLeadId: requestedFlashLeadId, onFlashLeadHandled }: LeadsPageProps = {}) {
  const { isAuthenticated } = useAuth();

  // Lead / group / conversation panel state
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [selectedConversation, setSelectedConversation] = useState<Conversation | null>(null);
  const [leadsRefreshTrigger, setLeadsRefreshTrigger] = useState(0);
  const [leadsStatusFilter, setLeadsStatusFilter] = useState('all');
  const [commentaryTarget, setCommentaryTarget] = useState<CommentaryTarget | null>(null);
  const [showSendMessage, setShowSendMessage] = useState(false);
  // Lead to open once the list loads it: a thread just started with "+ Send
  // Message", or a lead notification from App.
  const [openLeadId, setOpenLeadId] = useState<number | null>(null);
  const [openHint, setOpenHint] = useState<string | null>(null);
  useEffect(() => {
    if (requestedLeadId) {
      setOpenLeadId(requestedLeadId);
      setOpenHint(openLeadHint ?? null);
      setLeadsRefreshTrigger((t) => t + 1);
      onLeadOpened?.();
    }
  }, [requestedLeadId]);
  // The lead whose row flashes once the list has it (see LeadsTab). Any open lead / group / conversation closes so the
  // list is what shows, and the list is fetched afresh so the new row is in it.
  const [flashLeadId, setFlashLeadId] = useState<number | null>(null);
  useEffect(() => {
    if (requestedFlashLeadId) {
      setSelectedLead(null);
      setSelectedGroupId(null);
      setSelectedConversation(null);
      setFlashLeadId(requestedFlashLeadId);
      setLeadsRefreshTrigger((t) => t + 1);
      onFlashLeadHandled?.();
    }
  }, [requestedFlashLeadId]);
  // The sidebar's / bottom bar's Leads tap (utils/leadsNav): back to the list, as "‹ Leads" does.
  useEffect(() => {
    const showList = () => {
      // As the lead view's own "‹ Leads": the list refreshes and so does the unread count.
      setSelectedLead(null);
      setSelectedGroupId(null);
      setSelectedConversation(null);
      setCommentaryTarget(null);
      setLeadsRefreshTrigger((t) => t + 1);
      window.dispatchEvent(new CustomEvent('leads-unread-count-refresh'));
    };
    window.addEventListener(LEADS_SHOW_LIST_EVENT, showList);
    return () => window.removeEventListener(LEADS_SHOW_LIST_EVENT, showList);
  }, []);
  useEffect(() => {
    if (openSendMessage) {
      setShowSendMessage(true);
      onSendMessageOpened?.();
    }
  }, [openSendMessage]);
  // Full breakdown from GET /leads/unread-count, threaded down to LeadsTab for the
  // Groups sub-tab's unread summary cards — avoids a second call for the same data.
  const [leadsUnreadBreakdown, setLeadsUnreadBreakdown] = useState<{ total_unread_messages: number; total_unread_comments: number; total_unread: number } | null>(null);

  // Same source as the Sidebar's Leads badge. Refreshes on the shared event so both
  // stay in sync when leads are read.
  const fetchLeadsUnreadCount = () => {
    if (!isAuthenticated) return;
    leadsAPI.getUnreadCount().then((data: any) => {
      const payload = data?.data ?? data ?? {};
      const unread = payload?.total_unread ?? 0;
      setLeadsUnreadBreakdown({
        total_unread_messages: typeof payload?.total_unread_messages === 'number' ? payload.total_unread_messages : 0,
        total_unread_comments: typeof payload?.total_unread_comments === 'number' ? payload.total_unread_comments : 0,
        total_unread: typeof unread === 'number' ? unread : 0,
      });
    }).catch(() => {});
  };

  useEffect(() => {
    fetchLeadsUnreadCount();
  }, [isAuthenticated]);

  useEffect(() => {
    window.addEventListener('leads-unread-count-refresh', fetchLeadsUnreadCount);
    return () => window.removeEventListener('leads-unread-count-refresh', fetchLeadsUnreadCount);
  }, [isAuthenticated]);

  // Deep-link from a lead_message notification: open the matching conversation
  // thread, then clear the pending id so it doesn't reopen.
  useEffect(() => {
    if (!openConversationLeadId) return;
    let cancelled = false;
    (async () => {
      setSelectedLead(null);
      setSelectedGroupId(null);
      try {
        const res = await leadsAPI.getMyConversations();
        if (!cancelled && res.success && res.data) {
          const match = (res.data.conversations ?? []).find((c) => c.lead_id === openConversationLeadId);
          if (match) setSelectedConversation(match);
        }
      } catch {
        // ignore — nothing to open
      } finally {
        onConversationOpened?.();
      }
    })();
    return () => { cancelled = true; };
  }, [openConversationLeadId]);

  const isPanelOpen = !!selectedLead || !!selectedGroupId || !!selectedConversation;
  // A selected lead takes over the whole page (Chris's full-view design);
  // group / conversation panels keep the 30% side panel.
  const isLeadFullView = !!selectedLead;

  return (
    // The app header is 5rem tall, so in full view the page is exactly the space
    // under it and only the thread scrolls (see LeadDetailDrawer).
    <div className={`flex bg-white ${isLeadFullView ? 'sm:h-[calc(100dvh-5rem)] sm:overflow-hidden' : 'min-h-[calc(100dvh-5rem)]'}`}>

      {/* LEFT: page content — shrinks when a group/conversation panel is open, hidden
          (but kept mounted, so filters/search/scroll survive) in lead full view */}
      <div className={`transition-all duration-300 min-w-0 ${isLeadFullView ? 'hidden' : isPanelOpen ? 'hidden sm:block sm:w-[70%]' : 'w-full'}`}>
        <div className="py-2 sm:p-3 md:p-4">
          <div className="w-full sm:px-3 bg-white">
            {/* Phones get a plain "Leads" title — no card, subtitle or Send Message
                button (that lives in the "+" menu there, per Chris). md+ unchanged. */}
            <div className="pt-1 md:bg-white md:rounded-lg md:shadow-sm md:border md:border-gray-200 md:p-6 mb-3 md:mb-6 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-2xl font-bold md:font-semibold text-gray-900">Leads</h1>
                <p className="hidden md:block text-base text-gray-600 mt-1">Follow up with the people engaging with your campaigns</p>
              </div>
              <div className="shrink-0 hidden md:flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSendMessage(true)}
                className="shrink-0 inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-gray-900 hover:bg-gray-800 text-white text-sm font-semibold"
              >
                <Plus className="w-4 h-4" />Send Message
              </button>
              </div>
            </div>

            <DesktopAlertsBar />

            <LeadsTab
              selectedLead={selectedLead}
              onLeadSelect={(lead) => { setSelectedLead(lead); if (lead) { setSelectedGroupId(null); setSelectedConversation(null); } }}
              selectedGroupId={selectedGroupId}
              onGroupSelect={(id) => { setSelectedGroupId(id); if (id) { setSelectedLead(null); setSelectedConversation(null); } }}
              selectedConversationId={selectedConversation?.lead_id ?? null}
              onConversationSelect={(conv) => { setSelectedConversation(conv); if (conv) { setSelectedLead(null); setSelectedGroupId(null); } }}
              refreshTrigger={leadsRefreshTrigger}
              unreadBreakdown={leadsUnreadBreakdown}
              onLeadsRefreshed={(leads) => {
                if (selectedLead) {
                  const updated = leads.find((l) => l.id === selectedLead.id);
                  if (updated) setSelectedLead(updated);
                }
              }}
              onFilterChange={setLeadsStatusFilter}
              onCommentaryJump={(lead, target) => {
                setSelectedLead(lead);
                setCommentaryTarget(target);
              }}
              onViewStoreelReport={onViewStoreelReport ? () => onViewStoreelReport() : undefined}
              openLeadId={openLeadId}
              openLeadHint={openHint}
              onOpenLeadHandled={() => { setOpenLeadId(null); setOpenHint(null); }}
              flashLeadId={flashLeadId}
              onFlashLeadHandled={() => setFlashLeadId(null)}
            />
          </div>
        </div>
      </div>

      {/* RIGHT: lead full view, or group / conversation side panel */}
      {isPanelOpen && (
        <div className={isLeadFullView
          ? 'fixed inset-0 z-[60] bg-white flex flex-col sm:static sm:inset-auto sm:z-auto sm:flex-1 sm:min-w-0 sm:h-full sm:overflow-hidden'
          : 'fixed inset-0 z-[60] bg-white flex flex-col sm:static sm:inset-auto sm:z-auto sm:w-[30%] sm:border-l sm:border-gray-200 sm:sticky sm:top-20 sm:h-[calc(100dvh-5rem)] sm:overflow-hidden'}>
          {selectedLead ? (
            <LeadDetailDrawer
              lead={selectedLead}
              open={true}
              highlightTarget={commentaryTarget}
              onTargetHandled={() => setCommentaryTarget(null)}
              onNavigate={onNavigate}
              onClose={() => {
                setSelectedLead(null);
                setCommentaryTarget(null);
                setLeadsRefreshTrigger((t) => t + 1);
                window.dispatchEvent(new CustomEvent('leads-unread-count-refresh'));
              }}
              onRefreshLead={async () => {
                setLeadsRefreshTrigger((t) => t + 1);
              }}
              onLeadPatched={(patch) => setSelectedLead((prev) => (prev ? { ...prev, ...patch } : prev))}
              isArchived={leadsStatusFilter === 'archived'}
            />
          ) : selectedGroupId ? (
            <GroupDetailDrawer
              groupId={selectedGroupId}
              open={true}
              onClose={() => setSelectedGroupId(null)}
            />
          ) : (
            <ConversationDrawer
              conversation={selectedConversation}
              open={true}
              onClose={() => setSelectedConversation(null)}
            />
          )}
        </div>
      )}
      <SendMessageDialog
        open={showSendMessage}
        onOpenChange={setShowSendMessage}
        onSent={(leadId) => {
          setOpenHint(null);
          setOpenLeadId(leadId);
          setLeadsRefreshTrigger((t) => t + 1);
          window.dispatchEvent(new CustomEvent('leads-unread-count-refresh'));
        }}
      />
    </div>
  );
}
