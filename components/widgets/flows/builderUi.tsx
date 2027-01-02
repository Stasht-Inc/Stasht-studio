// Shared look of the dark Context flow builder (Chris's prototype classes, verbatim).
import { forwardRef, type ComponentProps, type ReactNode } from 'react';
import { ChevronDown, CircleDot, IdCard, MessageCircle, MessageCircleQuestion, MousePointer2, ShoppingBag, Sparkles, SquareCheckBig, Type, Users, type LucideIcon } from 'lucide-react';
import { Button } from '../../ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../ui/dropdown-menu';
import { ADD_CONTACT_DETAIL, ADD_CONTACT_LABEL, STEP_TYPES, type Route, type StepType } from './flowModel';

export const DARK_FIELD = 'min-h-11 rounded-lg border-[#3C3C48] bg-[#17171D] text-sm text-white placeholder:text-slate-300 focus-visible:ring-[#9B93FF]';
export const ICON = 'h-4 w-4 shrink-0';

export const STEP_ICONS: Record<StepType, LucideIcon> = {
  message: MessageCircle,
  product: ShoppingBag,
  radio: CircleDot,
  checkbox: SquareCheckBig,
  buttons: MousePointer2,
  text: Type,
  ai: Sparkles,
  visitor_question: MessageCircleQuestion,
  handoff: Users,
};

/** A step's icon; a type this Studio doesn't know yet (a newer API) gets the Message icon instead of crashing. */
export function stepIcon(type: string): LucideIcon {
  return (STEP_ICONS as Record<string, LucideIcon>)[type] ?? MessageCircle;
}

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

/**
 * Every dropdown in the builder (Chris, 6 Dec 2026: misaligned arrows are a repeat complaint). The native arrow is hidden
 * and one chevron sits at the same inset, vertically centred, so stacked dropdowns' arrows form one straight line.
 */
export const DarkSelect = forwardRef<HTMLSelectElement, ComponentProps<'select'>>(({ className = '', children, ...props }, ref) => (
  <span data-dark-select className="relative block w-full">
    <select
      ref={ref}
      {...props}
      className={`${DARK_FIELD} block w-full appearance-none border pl-3 pr-10 focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    >
      {children}
    </select>
    <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-300" />
  </span>
));
DarkSelect.displayName = 'DarkSelect';

// "Next step" / "End flow" / a later step by name. Routing is forward-only, so only later steps are offered.
export function RouteSelect({ value, onChange, label, later, disabled = false }: {
  value: Route; onChange(v: Route): void; label: string; later: { id: string; title: string }[]; disabled?: boolean;
}) {
  return (
    <DarkSelect aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      <option value="next">Next step</option>
      <option value="end">End flow</option>
      {later.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
    </DarkSelect>
  );
}

/**
 * The step-type menu behind every "+ Add step" / "+ Branch" button. onAddContact (the main path of a page flow whose
 * Contact details card was removed): a last "Contact form" choice that brings it back.
 */
export function StepTypeMenu({ disabled, onPick, onAddContact, children, className = '', types = STEP_TYPES }: {
  disabled?: boolean; onPick(type: StepType): void; onAddContact?(): void; children: ReactNode; className?: string;
  /** The flow's step library (flowModel stepTypesFor: the Product card only on an Ask us flow). */
  types?: typeof STEP_TYPES;
}) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <DarkGhostButton className={`gap-2 rounded-full border border-dashed border-[#777080] bg-[#202027] px-5 ${className}`} disabled={disabled}>
          {children}
        </DarkGhostButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="w-60 border border-[#3C3C48] bg-[#1C1C22] p-1 text-white">
        {types.map(({ type, label, detail }) => {
          const Icon = STEP_ICONS[type];
          return (
            <DropdownMenuItem
              key={type}
              onSelect={() => onPick(type)}
              className="cursor-pointer gap-3 rounded-md px-2 py-2 text-white focus:bg-[#30303A] focus:text-white data-[highlighted]:bg-[#30303A]"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2D2B40] text-[#B9B2FF]"><Icon className={ICON} /></span>
              <span className="min-w-0">
                <span className="block text-sm text-white">{label}</span>
                <span className="block text-xs text-slate-300">{detail}</span>
              </span>
            </DropdownMenuItem>
          );
        })}
        {onAddContact && (
          <DropdownMenuItem
            data-add-contact
            onSelect={() => onAddContact()}
            className="cursor-pointer gap-3 rounded-md px-2 py-2 text-white focus:bg-[#30303A] focus:text-white data-[highlighted]:bg-[#30303A]"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-900/50 text-emerald-300"><IdCard className={ICON} /></span>
            <span className="min-w-0">
              <span className="block text-sm text-white">{ADD_CONTACT_LABEL}</span>
              <span className="block text-xs text-slate-300">{ADD_CONTACT_DETAIL}</span>
            </span>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

