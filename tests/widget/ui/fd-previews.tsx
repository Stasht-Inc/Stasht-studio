// Dev-only harness (Front Desk redesign, 9 Dec 2026): Studio's widget previews in the new look, for screenshots.
// Not part of the app build (Vite builds index.html only). Open /tests/widget/ui/fd-previews.html with:
//   ?view=setup&brand=%231F5742&pos=bottom-right&mode=open|closed&choice=1   the builder's live preview
//   ?view=home&brand=…&pos=…&flow=none|first|after|pricing&saved=1             the homepage preview + test chat
//   ?view=home&flow=ask-after|ask-pricing|ask-first&tap=1                       an Ask us flow; a test button taps Ask us (c29dec)
//   &launcher=circle|tab|bookmark&icon=support|chat|message                     either view: the closed launcher (c11dec)
//   ?view=builder&ask=1                                                          the Context Flows section + builder, Ask us on (c29dec)
//   ?view=home&flow=…&pages=/shop,/x/*&path=/shop&hidden=1                       the flow's pages, the page opened, a hidden flow (bug pass)
//   ?view=home&flow=ask-after&builder=1&launcherpage=/shop                        the builder's Preview of an Ask us flow (one tap, visit 0),
//                                                                                  plus a launcher flow on /shop (final review S2)
//   ?view=home&flow=link-after|link-first|link-pricing&builder=1                  the builder's Preview of a website button flow (one click,
//                                                                                  visit 0; c31dec)
//   ?view=home&flow=never|after&question=1&saved=1                             a Visitor question then a Team handoff (c31dec)
// The homepage frame and the test-chat API are answered by the Playwright script (nothing real is called).
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'sonner';
import '../../../styles/globals.css';
import { WidgetPreview, type WidgetPreviewValues } from '../../../components/widgets/WidgetPreview';
import FrontDeskHomepagePreview from '../../../components/widgets/preview/FrontDeskHomepagePreview';
import FrontDeskPreviewChat from '../../../components/widgets/preview/FrontDeskPreviewChat';
import { resolveFormFields } from '../../../components/widgets/widgetHelpers';
import { builderAskForVisit } from '../../../components/widgets/preview/previewChat';
import { askFlowForPage, launcherFlowForPage, type ContextFlow } from '../../../components/widgets/flows/flowModel';
import { launcherIconFrom, launcherStyleFrom } from '../../../components/widgets/preview/frontDeskLook';
import ContextFlowsSection from '../../../components/widgets/flows/ContextFlowsSection';

const q = new URLSearchParams(location.search);
const fields = resolveFormFields(null);
fields.company = { ...fields.company, label: 'Business' };
if (q.get('choice') === '1') fields.email = { ...fields.email, show: true };

const look: WidgetPreviewValues = {
  agentName: 'Front Desk', calloutText: 'Hi there! Have a question?',
  welcomeSubtext: 'Ask your question below and someone from the counter will get right back to you.',
  primaryColor: q.get('brand') || '#6C60FF', logoUrl: '', position: q.get('pos') === 'bottom-left' ? 'bottom-left' : 'bottom-right',
  formFields: fields, businessName: 'The Floor Company', assistant: true,
  // "Front-end launcher" / "Launcher icon" (c11dec): ?launcher=circle|tab|bookmark&icon=support|chat|message
  launcherStyle: launcherStyleFrom(q.get('launcher')), launcherIcon: launcherIconFrom(q.get('icon')),
  online: [{ name: 'Dana', initials: 'D', color: '#E07A5F', avatarUrl: 'https://avatars.example.test/fd-1.png' }],
};

const step = (id: string, type: ContextFlow['steps'][number]['type'], prompt: string, options: string[] = []) => ({
  id, type, title: prompt, prompt, next: 'next', options: options.map((label, i) => ({ id: `${id}o${i}`, label, next: 'next' })),
});
const flowKind = q.get('flow') || 'none';
// flow=ask-…: the same flow as an Ask us flow (starts_from 'ask', all pages), run by an Ask us tap, not the launcher.
const isAsk = flowKind.startsWith('ask-');
// flow=link-…: a website button flow (starts_from 'link', short name "quote", no pages), run only by a click (c31dec).
const isLink = flowKind.startsWith('link-');
const askMode = isAsk ? flowKind.slice(4) : isLink ? flowKind.slice(5) : flowKind;
const flowDef: ContextFlow | null = flowKind === 'none' ? null : {
  id: 7, name: 'Shopping', trigger_instruction: '', is_enabled: q.get('hidden') !== '1',
  trigger_pages: isLink ? [] : q.get('pages') ? q.get('pages')!.split(',') : isAsk ? ['/*'] : ['/'],
  ask_details: askMode === 'after' || askMode === 'pricing' || askMode === 'never' ? askMode : 'first',
  ...(isAsk ? { starts_from: 'ask' as const } : {}),
  ...(isLink ? { starts_from: 'link' as const, link_handle: 'quote' } : {}),
  // &question=1 (c31dec): a radio, then a Visitor question (Continue "Next"), then a Team handoff.
  steps: q.get('question') === '1'
    ? [step('s1', 'radio', 'What are you shopping for today?', ['Hardwood flooring']),
      { ...step('s2', 'visitor_question', 'Anything else you\'d like to know?'), ai_instructions: 'Only oak.', continue_label: 'Next' },
      { ...step('s3', 'handoff', 'Passing you to the team.'), next: 'end', property_id: null }]
    : [step('s1', 'radio', 'What are you shopping for today?', ['Hardwood flooring', 'Sheet goods', 'Veneer']), step('s2', 'ai', 'Recommend products.')],
};
// As ContactWidgetManager: the page's flow by the live widget's page matching (launcherFlowForPage / askFlowForPage).
const launcherPage = q.get('launcherpage');
const launcherDef: ContextFlow | null = launcherPage ? {
  id: 8, name: 'Shop pop-up', trigger_instruction: '', is_enabled: true, trigger_pages: [launcherPage], ask_details: 'after', starts_from: 'launcher',
  steps: [step('l1', 'radio', 'Which room are you working on?', ['Kitchen', 'Bath']), step('l2', 'ai', 'Help.')],
} : null;
const savedFlows = [flowDef, launcherDef].filter((f): f is ContextFlow => !!f);
// builder=1: as ContactWidgetManager's previewFlowPage(…, 'ask'): one Ask us tap (no product) for the first visit only.
const builderAsk = q.get('builder') === '1' && !isLink;
// builder=1 on a link flow: as previewFlowPage(…, 'link', id): one click of its button, for the first visit only.
const builderLink = q.get('builder') === '1' && isLink;

function HomeView() {
  const [ask, setAsk] = useState<{ name: string; nonce: number; productId?: number } | null>(builderAsk ? { name: '', nonce: 1 } : null);
  return (
    <div className="flex h-screen flex-col">
      {q.get('tap') === '1' && <button type="button" data-test-ask onClick={() => setAsk({ name: 'Baltic Birch 4x8', productId: 55, nonce: Date.now() })}>Tap Ask us (test)</button>}
      <FrontDeskHomepagePreview
        domain="floor.example.test"
        initialPath={q.get('path') || '/'}
        pages={Array.from(new Set(savedFlows.flatMap((f) => f.trigger_pages ?? [])))}
        look={look}
        publicId={q.get('saved') === '1' ? 'w_abcdefghij' : null}
        onBack={() => {}}
        renderChat={(slot) => <FrontDeskPreviewChat key={`${slot.path} ${slot.visit}`} {...slot} pageFlow={launcherFlowForPage(savedFlows, slot.path)} askFlow={askFlowForPage(savedFlows, slot.path)} ask={builderAsk ? builderAskForVisit(ask, slot.visit) : ask}
          linkFlow={builderLink ? flowDef : null} link={builderLink ? builderAskForVisit({ nonce: 1 }, slot.visit) : null} />}
      />
    </div>
  );
}

function App() {
  // ?view=builder&ask=1   the Context Flows section and its builder (c29dec): the API is answered by the Playwright script.
  if (q.get('view') === 'builder') {
    return (
      <main className="min-h-screen bg-white p-6">
        {/* As App.tsx: the builder's and the section's toasts ("Flow hidden", "Save the flow to preview it.") show. */}
        <Toaster position="top-right" richColors />
        <div className="mx-auto max-w-[520px]">
          <ContextFlowsSection publicId="w_abcdefghij" domains={['floor.example.test']} askUsOn={q.get('ask') === '1'}
            onPreview={(path, from, flowId) => { document.body.dataset.previewed = `${path} ${from ?? ''}${flowId ? ` ${flowId}` : ''}`; }} />
        </div>
      </main>
    );
  }
  if (q.get('view') === 'setup') {
    // As the builder lays it out (ContactWidgetManager "Live preview"): a grey page band, the widget in the corner.
    return (
      <main className="min-h-screen bg-white p-6">
        <div data-shot="setup" className="relative mx-auto w-full max-w-[460px] rounded-2xl border border-gray-200 bg-gradient-to-b from-gray-100 to-gray-50 p-4 overflow-hidden"
          style={{ minHeight: q.get('mode') === 'closed' ? 200 : 620 }}>
          <div className="space-y-2 mb-4 opacity-60" aria-hidden="true">
            <div className="h-3 w-1/3 rounded bg-gray-300" /><div className="h-2.5 w-full rounded bg-gray-200" /><div className="h-2.5 w-5/6 rounded bg-gray-200" />
          </div>
          <div style={{ minHeight: q.get('mode') === 'closed' ? 120 : 540 }} className="flex">
            <div className="w-full"><WidgetPreview mode={q.get('mode') === 'closed' ? 'closed' : 'open'} values={look} /></div>
          </div>
        </div>
      </main>
    );
  }
  return <HomeView />;
}

createRoot(document.getElementById('root')!).render(<App />);
