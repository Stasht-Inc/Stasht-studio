// Dev-only harness (Front Desk engagement numbers, Chris 31 Dec 2026): the Connectors → Front Desk "Your widgets" list and
// the Leads Report, for screenshots. Every API answer comes from the screenshot script (fd-engagement-shots.mjs).
// ?view=widgets | report. Not part of the app build. Open /tests/widget/ui/fd-engagement.html with `npx vite`.
import { createRoot } from 'react-dom/client';
import '../../../styles/globals.css';
import { ContactWidgetManager } from '../../../components/widgets/ContactWidgetManager';
import StoreelReportPage from '../../../pages/StoreelReportPage';

const view = new URLSearchParams(location.search).get('view');

createRoot(document.getElementById('root')!).render(
  view === 'report'
    ? <div className="min-h-screen bg-gray-50"><StoreelReportPage onBack={() => {}} /></div>
    : <ContactWidgetManager onClose={() => {}} />,
);
