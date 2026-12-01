import { useAlvinCreates } from './useAlvinEnabled';

// "Ask Alvin to build it / draft it / add it" (Alvin v2, wdy2xh3mb0): a small link on a create flow's first step.
// Nothing when Alvin can't create for this account (Alvin off, create actions off, partial admins). The caller closes
// its own full-screen layer first (they trap focus / sit above the Alvin panel), then opens Alvin.

const GRADIENT_TEXT = 'linear-gradient(171deg, #ff60e0 15.959%, #6c60ff 57.472%)';

export default function AskAlvinLink({ label, onClick, className = '' }: { label: string; onClick: () => void; className?: string }) {
  const on = useAlvinCreates();
  if (!on) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      data-name="AskAlvinLink"
      className={`inline-flex items-center gap-1.5 rounded-md text-sm font-semibold hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff] ${className}`}
    >
      <img src="/alvin/alvin-logo-button.svg" alt="" width={18} height={15} className="w-[18px] h-[15px] shrink-0" />
      <span className="bg-clip-text text-transparent" style={{ backgroundImage: GRADIENT_TEXT, WebkitBackgroundClip: 'text' }}>
        {label}
      </span>
    </button>
  );
}
