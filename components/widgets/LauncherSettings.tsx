import type { CSSProperties } from 'react';
import { Headphones, MessageCircle, MessageSquareText } from 'lucide-react';
import type { WidgetBubblePosition, WidgetGreetingPages, WidgetLauncherIcon, WidgetLauncherStyle } from '../../services/widgetsAPI';
import { SelectField } from './builderFields';
import { safeBrand } from './preview/frontDeskLook';

// Chris's "Front-end launcher" and "Launcher icon" (Front Desk prototype, 11 Dec 2026), under Brand color / Position:
// how Front Desk shows before a visitor opens it, and the icon every closed style uses. Each card's mini page shows its
// launcher on the side Position picks, in the brand colour. Markup and classes follow the prototype.

const STYLES: { value: WidgetLauncherStyle; title: string; help: string }[] = [
  { value: 'circle', title: 'Floating circle', help: 'Callout with a round button' },
  { value: 'tab', title: 'Tab', help: 'Compact chat button' },
  { value: 'bookmark', title: 'Side bookmark', help: 'Attached to the page edge' },
  // Chris, 12 Dec 2026: no launcher; the chat opens when a visitor taps Ask us… (dealers keeping their own chat service).
  { value: 'genie', title: 'Genie', help: 'Opens chat directly' },
];

// "Initiate chat response" (Chris, 12 Dec 2026): where the greeting card pops up on its own.
const GREETINGS: { value: WidgetGreetingPages; label: string }[] = [
  { value: 'all', label: 'On every page' },
  { value: 'home', label: 'Home page only' },
  { value: 'off', label: 'Off' },
];

const ICONS: { value: WidgetLauncherIcon; Icon: typeof Headphones }[] = [
  { value: 'support', Icon: Headphones },
  { value: 'chat', Icon: MessageCircle },
  { value: 'message', Icon: MessageSquareText },
];

export const launcherIconComponent = (icon: WidgetLauncherIcon | undefined) => (ICONS.find((i) => i.value === icon) ?? ICONS[0]).Icon;

/** A card's mini page: the launcher drawn small, on the Position side. */
function MiniPage({ style, icon, left, brand }: { style: WidgetLauncherStyle; icon: WidgetLauncherIcon; left: boolean; brand: string }) {
  const Icon = launcherIconComponent(icon);
  const bg: CSSProperties = { backgroundColor: brand };
  return (
    <span
      className={`relative mb-3 flex h-16 items-end overflow-hidden rounded-lg border border-gray-200 bg-gradient-to-br from-gray-50 to-gray-100 p-2 ${left ? 'justify-start' : 'justify-end'}`}
      aria-hidden="true"
      data-launcher-mini={style}
      data-side={left ? 'left' : 'right'}
    >
      {style === 'genie' && (
        <span className="absolute inset-0 flex items-center justify-center text-xs font-medium text-gray-600">No launcher</span>
      )}
      {style === 'circle' && (
        <span className="flex h-9 w-9 items-center justify-center rounded-full text-white shadow-md" style={bg}>
          <Icon className="h-4 w-4" />
        </span>
      )}
      {style === 'tab' && (
        <span className={`absolute bottom-0 flex h-8 items-center gap-1.5 rounded-t-xl px-2.5 text-white shadow-md ${left ? 'left-2' : 'right-2'}`} style={bg}>
          <Icon className="h-3.5 w-3.5" />
          <span className="h-1.5 w-7 rounded-full bg-white/80" />
        </span>
      )}
      {style === 'bookmark' && (
        <span
          className={`absolute top-1/2 flex h-8 -translate-y-1/2 items-center gap-1.5 px-2.5 text-white shadow-md ${left ? 'left-0 rounded-r-xl' : 'right-0 rounded-l-xl'}`}
          style={bg}
        >
          <Icon className="h-3.5 w-3.5" />
          <span className="h-1.5 w-7 rounded-full bg-white/80" />
        </span>
      )}
    </span>
  );
}

export function LauncherSettings({ idPrefix, style, icon, position, brand, onStyle, onIcon, greeting = 'home', onGreeting, askOn = true }: {
  idPrefix: string;
  style: WidgetLauncherStyle;
  icon: WidgetLauncherIcon;
  position: WidgetBubblePosition;
  brand: string;
  onStyle: (value: WidgetLauncherStyle) => void;
  onIcon: (value: WidgetLauncherIcon) => void;
  greeting?: WidgetGreetingPages;
  onGreeting?: (value: WidgetGreetingPages) => void;
  /** Ask us… is on and ready: Genie's only way in. */
  askOn?: boolean;
}) {
  const left = position === 'bottom-left';
  const color = safeBrand(brand);
  return (
    <div className="space-y-5">
      <fieldset>
        <legend id={`${idPrefix}-style`} className="block text-sm font-medium text-gray-800 mb-1.5">Front-end launcher</legend>
        <div className="grid grid-cols-1 gap-2 min-[540px]:grid-cols-2 min-[900px]:grid-cols-4">
          {STYLES.map((s) => {
            const on = style === s.value;
            return (
              <label
                key={s.value}
                className={`cursor-pointer rounded-xl border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#6C60FF]/40 ${
                  on ? 'border-[#6C60FF] bg-[#F5F3FF]' : 'border-gray-200 bg-white hover:border-gray-300'
                }`}
              >
                <input
                  type="radio"
                  name={`${idPrefix}-launcher-style`}
                  className="sr-only"
                  value={s.value}
                  checked={on}
                  onChange={() => onStyle(s.value)}
                />
                <MiniPage style={s.value} icon={icon} left={left} brand={color} />
                <span className="block text-sm text-gray-900">{s.title}</span>
                <span className="mt-1 block text-xs leading-4 text-gray-600">{s.help}</span>
              </label>
            );
          })}
        </div>
        <p className="text-xs text-gray-400 mt-1">Choose how visitors open Front Desk. Genie opens chat on activation without a visible launcher.</p>
        {style === 'genie' && !askOn && (
          <p className="text-xs text-amber-700 mt-1" data-testid="genie-ask-off">Genie opens from Ask us… only. Turn on Ask us… below, or visitors can't open the chat.</p>
        )}
      </fieldset>

      {style !== 'genie' && (<div>
        <p id={`${idPrefix}-icon`} className="block text-sm font-medium text-gray-800 mb-1.5">Launcher icon</p>
        <div className="flex flex-wrap gap-2" role="group" aria-labelledby={`${idPrefix}-icon`}>
          {ICONS.map(({ value, Icon }) => {
            const on = icon === value;
            return (
              <button
                key={value}
                type="button"
                aria-label={`Use ${value} icon for Front Desk`}
                aria-pressed={on}
                onClick={() => onIcon(value)}
                className={`inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-3 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6C60FF]/40 ${
                  on ? 'border-[#6C60FF] bg-[#F5F3FF] text-[#5A4FE5]' : 'border-gray-200 bg-white text-gray-900 hover:bg-gray-50'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                Front Desk
              </button>
            );
          })}
        </div>
        <p className="text-xs text-gray-400 mt-1">Shown on the circle, tab, and side bookmark.</p>
      </div>)}

      {style === 'circle' && onGreeting && (
        <div>
          <label htmlFor={`${idPrefix}-greeting`} className="block text-sm font-medium text-gray-800 mb-1.5">Initiate chat response</label>
          <SelectField
            id={`${idPrefix}-greeting`}
            value={greeting}
            onChange={(e) => onGreeting(e.target.value as WidgetGreetingPages)}
            aria-describedby={`${idPrefix}-greeting-help`}
            wrapperClassName="sm:max-w-xs"
          >
            {GREETINGS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
          </SelectField>
          <p id={`${idPrefix}-greeting-help`} className="text-xs text-gray-400 mt-1">The card that pops up on its own to start a chat. Page flows still pop up on their own pages.</p>
        </div>
      )}
    </div>
  );
}
