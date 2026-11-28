// Dev-only harness (c28c): the builder's widget preview with the Mobile Number country code, as the embed now
// shows it. Not part of the app build (Vite builds index.html only). Open /tests/widget/ui/c28c-preview.html.
import { createRoot } from 'react-dom/client';
import '../../../styles/globals.css';
import { WidgetPreview } from '../../../components/widgets/WidgetPreview';
import { resolveFormFields } from '../../../components/widgets/widgetHelpers';

const base = {
  agentName: 'Chip', calloutText: 'What would you like to know?', welcomeSubtext: "What program are you interested in. Let's get you started!",
  primaryColor: '#111111', logoUrl: '', position: 'bottom-right' as const, businessName: 'Neolegend Sports',
};
const choice = resolveFormFields(null);
choice.email = { ...choice.email, show: true };

createRoot(document.getElementById('root')!).render(
  <main className="min-h-screen bg-gray-100 p-8 flex gap-8 items-end">
    <section data-preview="default" style={{ width: 420 }}><WidgetPreview mode="open" values={base} /></section>
    <section data-preview="choice" style={{ width: 420 }}><WidgetPreview mode="open" values={{ ...base, formFields: choice }} /></section>
  </main>,
);
