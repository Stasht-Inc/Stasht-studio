import { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { createPortal } from 'react-dom';
import { widgetsAPI, type ContactWidget } from '../../services/widgetsAPI';
import { askFlowForPage, type ContextFlow } from '../widgets/flows/flowModel';
import type { WidgetPreviewValues } from '../widgets/WidgetPreview';
import FrontDeskHomepagePreview from '../widgets/preview/FrontDeskHomepagePreview';
import FrontDeskPreviewChat from '../widgets/preview/FrontDeskPreviewChat';
import { Button } from '../ui/button';
import { resolveFormFields } from '../widgets/widgetHelpers';
import { useAuth } from '../../contexts/AuthContext';

/**
 * Ask us… on Studio's Products page (Chris, 9 Dec 2026; plan decision 5): a card's button opens the Front Desk homepage
 * preview — the same screen as the builder's Allowed domains → Preview — with the test chat opened on that product's
 * opener, so the merchant sees what visitors get. Preview mode: nothing is sent or saved. With no allowed domain to show
 * behind it, the test chat opens on its own.
 */
export function lookFromWidget(w: ContactWidget, me: { name?: string | null; avatar?: string | null; profile_color?: string | null } | null): WidgetPreviewValues {
  const full = (me?.name || 'You').trim();
  const words = full.split(/\s+/).filter(Boolean);
  const initials = ((words[0]?.[0] || 'Y') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
  return {
    agentName: w.agent_name || '',
    calloutText: w.callout_text || '',
    welcomeSubtext: w.welcome_subtext || '',
    primaryColor: w.theme?.primary_color || '',
    logoUrl: w.theme?.logo_url || '',
    position: w.theme?.bubble_position === 'bottom-left' ? 'bottom-left' : 'bottom-right',
    formFields: resolveFormFields(w.form_fields),
    online: [{ name: words[0] || 'You', initials, color: me?.profile_color || '#6C60FF', avatarUrl: w.theme?.logo_url || me?.avatar || null }],
    assistant: !!w.ai_enabled,
    businessName: w.property?.name ?? me?.name ?? null,
  };
}

export default function AskUsPreview({ widget, ask, onClose }: {
  widget: ContactWidget;
  ask: { name: string; nonce: number; productId?: number };
  onClose(): void;
}) {
  const { user } = useAuth();
  const look = lookFromWidget(widget, user ? { name: user.name, avatar: user.avatar, profile_color: user.profile_color } : null);
  const domain = widget.allowed_domains?.[0] ?? null;
  const backRef = useRef<HTMLButtonElement>(null);
  // The widget's flows (Chris, 29 Dec 2026): the page's Ask us flow runs on the tap. The chat waits for them (null =
  // loading), since the tap runs once, when the chat opens; if they fail to load, Ask us… runs as before.
  const [flows, setFlows] = useState<ContextFlow[] | null>(null);
  useEffect(() => {
    let live = true;
    void widgetsAPI.listFlows(widget.id).then((res) => { if (live) setFlows(res.ok && Array.isArray(res.data) ? res.data : []); });
    return () => { live = false; };
  }, [widget.id]);

  // Without the homepage screen (no domain), Esc and Back close it here.
  useEffect(() => {
    if (domain) return undefined;
    backRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [domain, onClose]);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Front Desk preview" className="fixed inset-0 z-[70] flex flex-col bg-white">
      {domain ? (
        <FrontDeskHomepagePreview
          domain={domain}
          look={look}
          publicId={widget.id}
          onBack={onClose}
          renderChat={(slot) => (flows ? <FrontDeskPreviewChat key={`${slot.path} ${slot.visit}`} {...slot} askFlow={askFlowForPage(flows, slot.path)} ask={ask} /> : null)}
        />
      ) : (
        <div className="flex h-full flex-col bg-gray-100">
          <header className="flex items-center gap-3 border-b border-gray-200 bg-white px-5 py-4">
            <Button ref={backRef} type="button" variant="ghost" aria-label="Back to Products" className="h-11 w-11 p-0" onClick={onClose}>
              <ArrowLeft className="h-5 w-5 shrink-0" />
            </Button>
            <h2 className="text-lg font-semibold text-gray-900">Front Desk preview</h2>
            <span className="ml-auto rounded-full border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-800">No real messages are sent</span>
          </header>
          <div className="relative flex-1">
            <div className={`absolute bottom-7 flex max-h-[calc(100%-3.5rem)] w-[360px] max-w-[calc(100%-3.5rem)] flex-col ${look.position === 'bottom-left' ? 'left-7 items-start' : 'right-7 items-end'}`}>
              {flows && <FrontDeskPreviewChat look={look} publicId={widget.id} position={look.position} fullscreen={false} path="/" visit={0} askFlow={askFlowForPage(flows, '/')} ask={ask} />}
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
