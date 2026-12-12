// Dev-only harness (Ask us… as a conversation, Chris 12 Dec 2026): Studio's preview test chat as the Products page opens it
// with no allowed domain (components/products/AskUsPreview.tsx), with taps on two products. Not part of the app build.
// Open /tests/widget/ui/ask-preview.html with `npx vite --port 5762`; tests/widget/ui/c12dec-ask-preview.mjs answers the API.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../styles/globals.css';
import FrontDeskPreviewChat from '../../../components/widgets/preview/FrontDeskPreviewChat';
import type { WidgetPreviewValues } from '../../../components/widgets/WidgetPreview';
import { resolveFormFields } from '../../../components/widgets/widgetHelpers';

const fields = resolveFormFields(null);
fields.company = { ...fields.company, label: 'Business' };
fields.email = { ...fields.email, show: true };
const look: WidgetPreviewValues = {
  agentName: 'Front Desk', calloutText: 'Hi there! Have a question?', welcomeSubtext: '',
  primaryColor: '#1F5742', logoUrl: '', position: 'bottom-right', formFields: fields, businessName: 'The Floor Company',
  assistant: true, online: [{ name: 'Dana', initials: 'D', color: '#E07A5F' }],
};

function App() {
  const [ask, setAsk] = useState<{ name: string; nonce: number; productId?: number } | null>(null);
  const tap = (productId: number, name: string) => setAsk((a) => ({ name, productId, nonce: (a?.nonce ?? 0) + 1 }));
  return (
    <div className="relative h-screen w-full bg-gray-100">
      <div className="flex flex-wrap gap-2 p-4">
        <button type="button" id="tap-101" className="rounded border bg-white px-3 py-1" onClick={() => tap(101, 'Rift White Oak 4″')}>Ask us… Rift White Oak 4″</button>
        <button type="button" id="tap-201" className="rounded border bg-white px-3 py-1" onClick={() => tap(201, 'White Oak Plank 5″')}>Ask us… White Oak Plank 5″</button>
      </div>
      <div className="absolute bottom-7 right-7 flex max-h-[calc(100%-3.5rem)] w-[360px] max-w-[calc(100%-3.5rem)] flex-col items-end">
        <FrontDeskPreviewChat look={look} publicId="w_floorco123" position="bottom-right" fullscreen={false} path="/" visit={0} ask={ask} />
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
