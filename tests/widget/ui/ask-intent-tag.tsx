// Dev-only harness (Chris, 12 Dec 2026): the lead conversation's "Asked about ‹product›" row (LeadDetailDrawer) with the
// Ask us… intent badge, for a render check. Not part of the app build. Open /tests/widget/ui/ask-intent-tag.html in Vite.
import { createRoot } from 'react-dom/client';
import { MessageCircle } from 'lucide-react';
import '../../../styles/globals.css';
import AskIntentTag from '../../../components/leads/AskIntentTag';

function Row({ intent }: { intent: string | null }) {
  return (
    <div className="flex items-center gap-2 py-2.5" data-row={intent ?? 'none'}>
      <div className="h-8 w-8 rounded-full bg-white flex items-center justify-center shrink-0">
        <MessageCircle className="w-4 h-4 text-gray-400" aria-hidden="true" />
      </div>
      <span className="text-sm text-gray-600 flex-1">
        Asked about <a href="#x" className="font-medium text-gray-700 underline underline-offset-2 hover:text-gray-900">Rift White Oak 4″</a>
        <AskIntentTag intent={intent} className="ml-2 align-middle" />
      </span>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <div className="w-[420px] bg-gray-50 p-4">
    <Row intent="quote" /><Row intent="handover" /><Row intent={null} />
  </div>,
);
