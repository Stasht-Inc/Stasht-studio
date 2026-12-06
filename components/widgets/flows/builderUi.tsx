// Shared look of the dark Context flow builder (Chris's prototype classes, verbatim).
import { forwardRef, type ComponentProps, type ReactNode } from 'react';
import { CircleDot, MessageCircle, MousePointer2, Sparkles, SquareCheckBig, Type, Users, type LucideIcon } from 'lucide-react';
import { Button } from '../../ui/button';
import type { Route, StepType } from './flowModel';

export const DARK_FIELD = 'min-h-11 rounded-lg border-[#3C3C48] bg-[#17171D] text-sm text-white placeholder:text-slate-300 focus-visible:ring-[#9B93FF]';
export const ICON = 'h-4 w-4 shrink-0';

export const STEP_ICONS: Record<StepType, LucideIcon> = {
  message: MessageCircle,
  radio: CircleDot,
  checkbox: SquareCheckBig,
  buttons: MousePointer2,
  text: Type,
  ai: Sparkles,
  handoff: Users,
};

export const DarkGhostButton = forwardRef<HTMLButtonElement, ComponentProps<typeof Button>>(({ className = '', ...props }, ref) => {
  return (
    <Button
      ref={ref}
      variant="ghost"
      className={`min-h-11 rounded-lg text-slate-300 hover:bg-[#30303A] hover:text-white focus-visible:ring-2 focus-visible:ring-[#9B93FF] ${className}`}
      {...props}
    />
  );
});
DarkGhostButton.displayName = 'DarkGhostButton';

export function FieldLabel({ children }: { children: ReactNode }) {
  return <span className="mb-2 block text-sm font-medium text-slate-300">{children}</span>;
}

// "Next step" / "End flow" / a later step by name. Routing is forward-only, so only later steps are offered.
export function RouteSelect({ value, onChange, label, later, disabled = false }: {
  value: Route; onChange(v: Route): void; label: string; later: { id: string; title: string }[]; disabled?: boolean;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className={`${DARK_FIELD} w-full border px-3 focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60`}
    >
      <option value="next">Next step</option>
      <option value="end">End flow</option>
      {later.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
    </select>
  );
}
