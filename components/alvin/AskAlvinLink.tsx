import { Button } from '../ui/button';
import { useAlvinCreates, useAlvinV3 } from './useAlvinEnabled';

// "Ask Alvin" (Alvin v2, wdy2xh3mb0) on Create a Campaign, the newsletter composer and Products.
// Deepak 1 Dec 2026: a real button, not a text link, and just "Ask Alvin". It is the campaign Media panel's Alvin AI
// button (MemoryDetailsPage, CampaignAlvinButton): white, gradient outline, Alvin logo, gradient text; as tall as the
// buttons beside it (h-10).
// Nothing when Alvin can't create for this account (Alvin off, create actions off, partial admins).

const GRADIENT_BORDER = 'linear-gradient(#ffffff, #ffffff) padding-box, linear-gradient(173.44deg, #ff60e0 15.959%, #6c60ff 57.472%) border-box';
const GRADIENT_TEXT = 'linear-gradient(171deg, #ff60e0 15.959%, #6c60ff 57.472%)';

// needsV3: only when Alvin v3 is on too (Ask Alvin on a lead — ALVIN_V3_FOR on the web API).
export default function AskAlvinLink({ onClick, className = '', needsV3 = false }: { onClick: () => void; className?: string; needsV3?: boolean }) {
  const creates = useAlvinCreates();
  const v3 = useAlvinV3();
  if (!creates || (needsV3 && !v3)) return null;
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onClick}
      data-name="AskAlvinButton"
      className={`h-10 flex-shrink-0 items-center justify-center gap-1.5 rounded-lg px-4 text-sm ${className}`}
      style={{ background: GRADIENT_BORDER, border: '1.5px solid transparent' }}
    >
      <img src="/alvin/alvin-logo-button.svg" alt="" width={20} height={17} className="h-[17px] w-5 flex-shrink-0" />
      <span
        className="font-semibold"
        style={{ backgroundImage: GRADIENT_TEXT, WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text', display: 'inline-block' }}
      >
        Ask Alvin
      </span>
    </Button>
  );
}
