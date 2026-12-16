// Dev-only harness (Ask us…, Chris 9 Dec 2026): the shared button's variants on a product card row, the builder's
// section in each state, and the test chat opened from a tap, for screenshots. Not part of the app build.
// Open /tests/widget/ui/ask-us.html with `npx vite --port 5215`.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../styles/globals.css';
import AskUsButton from '../../../components/AskUsButton';
import AskUsSettings, { type AskUsValue } from '../../../components/widgets/AskUsSettings';
import FrontDeskPreviewChat from '../../../components/widgets/preview/FrontDeskPreviewChat';
import type { WidgetPreviewValues } from '../../../components/widgets/WidgetPreview';
import { resolveFormFields } from '../../../components/widgets/widgetHelpers';
import type { AskUsInfo } from '../../../components/widgets/askUs';

const BRAND = '#1F5742';
const look: WidgetPreviewValues = {
  agentName: 'Front Desk', calloutText: 'Hi there! Have a question?', welcomeSubtext: 'Ask your question below.',
  primaryColor: BRAND, logoUrl: '', position: 'bottom-right', formFields: resolveFormFields(null), businessName: 'The Floor Company',
  assistant: true, online: [{ name: 'Dana', initials: 'D', color: '#E07A5F' }],
};

function Card({ variant }: { variant: 'button' | 'icon' | 'link' }) {
  return (
    <div className="w-72 rounded-2xl border border-gray-100 bg-white p-4">
      <p className="font-semibold">4x8 White Oak</p>
      <div className="mt-3 flex items-center gap-2">
        <div className="min-w-0 flex-1"><button type="button" className="h-[42px] w-full rounded-xl text-white" style={{ background: BRAND }}>Add to cart</button></div>
        <AskUsButton productName="4x8 White Oak" variant={variant} brandColor={BRAND} onAsk={() => {}} />
      </div>
    </div>
  );
}

function Settings({ info, initial }: { info: AskUsInfo | undefined; initial: AskUsValue }) {
  const [value, setValue] = useState(initial);
  return (
    <div className="w-[480px] rounded-xl border border-gray-200 bg-white p-5">
      <AskUsSettings info={info} value={value} onChange={(p) => setValue((v) => ({ ...v, ...p }))} idPrefix={Math.random().toString(36).slice(2)} brandColor={BRAND}
        error={value.askLabel.trim() ? undefined : 'Enter a label.'} />
    </div>
  );
}

function Chat() {
  const [ask, setAsk] = useState<{ name: string; nonce: number } | null>(null);
  return (
    <div className="relative h-[640px] w-[420px] rounded-xl bg-gray-100">
      <button type="button" id="tap" className="m-3 rounded border bg-white px-3 py-1" onClick={() => setAsk((a) => ({ name: '4x8 White Oak', nonce: (a?.nonce ?? 0) + 1 }))}>Tap Ask us</button>
      <div className="absolute bottom-4 right-4 flex w-[360px] flex-col items-end">
        <FrontDeskPreviewChat look={look} publicId={null} position="bottom-right" fullscreen={false} path="/" visit={0} ask={ask} />
      </div>
    </div>
  );
}

const ready: AskUsInfo = { enabled: true, ready: true, reason: null, product_count: 248, stats_30d: { card_views: 120, taps: 9, ask_leads: 3, launcher_leads: 11 } };
createRoot(document.getElementById('root')!).render(
  <div className="flex flex-wrap gap-6 bg-gray-50 p-6">
    <div className="flex flex-col gap-4"><Card variant="button" /><Card variant="icon" /><Card variant="link" /></div>
    <div className="flex flex-col gap-4">
      <Settings info={undefined} initial={{ askEnabled: false, askPagesEnabled: false, askLabel: 'Ask us…', askVariant: 'button' }} />
      <Settings info={{ enabled: false, ready: false, reason: 'importing', product_count: 0 }} initial={{ askEnabled: false, askPagesEnabled: false, askLabel: 'Ask us…', askVariant: 'button' }} />
      <Settings info={ready} initial={{ askEnabled: true, askPagesEnabled: false, askLabel: 'Ask us…', askVariant: 'button' }} />
    </div>
    <Chat />
  </div>,
);
