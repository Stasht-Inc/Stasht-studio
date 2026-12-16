import { useRef, type KeyboardEvent } from 'react';
import { Switch } from '../ui/switch';
import { FieldError, errorInputClass, inputClass } from './builderFields';
import { ASK_LABEL_DEFAULT, ASK_LABEL_MAX, ASK_VARIANTS, askStatsLine, askUsState, type AskUsInfo, type AskVariant } from './askUs';
import AskUsButton from '../AskUsButton';

/**
 * The builder's "Ask us…" section (Chris, 9 Dec 2026 spec "Studio"; plan decisions 1–2), next to Allowed domains and the
 * page lists since it is also about where the widget appears. Off by default. Until Storefront is connected and its
 * first import has products, the section stays visible but switched off with the reason and a link to Products (the
 * spec: it sells Storefront). Saved with the widget's own Save.
 */
export interface AskUsValue {
  askEnabled: boolean;
  /** Newsletters and Storeels: their own switch, not the website's (Deepak 16 Dec 2026). */
  askPagesEnabled: boolean;
  askLabel: string;
  askVariant: AskVariant;
}

// The website switch (Deepak 16 Dec 2026): newsletters and Storeels have their own switch below.
const WHERE = ['Your website', 'Studio Products'];

export default function AskUsSettings({ info, value, onChange, error, idPrefix, brandColor, unsaved = false }: {
  info: AskUsInfo | null | undefined;
  /** A new widget not saved yet: Ask us… comes after the first save. */
  unsaved?: boolean;
  value: AskUsValue;
  onChange(patch: Partial<AskUsValue>): void;
  error?: string;
  idPrefix: string;
  brandColor?: string | null;
}) {
  const id = (name: string) => `${idPrefix}-ask-${name}`;
  const state = askUsState(info, { unsaved });
  const usable = state.available && state.ready;
  const stats = askStatsLine(info?.stats_30d);
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const onVariantKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const back = e.key === 'ArrowLeft' || e.key === 'ArrowUp';
    if (!back && e.key !== 'ArrowRight' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const next = (index + (back ? ASK_VARIANTS.length - 1 : 1)) % ASK_VARIANTS.length;
    onChange({ askVariant: ASK_VARIANTS[next].value });
    refs.current[next]?.focus();
  };
  const openProducts = () => window.dispatchEvent(new CustomEvent('app-navigate', { detail: 'products' }));

  return (
    <section aria-labelledby={id('title')} data-testid="ask-us-settings">
      <h3 id={id('title')} className="block text-sm font-medium text-gray-800 mb-1.5">Ask us…</h3>
      <div className="flex items-center justify-between gap-4">
        <label htmlFor={id('on')} className={`text-sm ${usable ? 'text-gray-700' : 'text-gray-400'}`}>Show on product cards</label>
        <Switch
          id={id('on')}
          checked={usable && value.askEnabled}
          disabled={!usable}
          onCheckedChange={(on) => onChange({ askEnabled: on })}
          aria-describedby={id('help')}
          className="h-6 w-11 [&>span]:size-5"
        />
      </div>
      <p id={id('help')} className="text-xs text-gray-400 mt-1">
        {usable
          ? `Visitors tap it to ask Front Desk about that product. We can place this on ${state.productCount.toLocaleString()} of your products.`
          : (
            <>
              {state.reasonText}.{' '}
              {!unsaved && <button type="button" onClick={openProducts} className="font-medium text-[#6C60FF] hover:underline focus:outline-none focus-visible:underline">
                Go to Products
              </button>}
            </>
          )}
      </p>

      {usable && (
        <div className="mt-4">
          <div className="flex items-center justify-between gap-4">
            <label htmlFor={id('pages')} className="text-sm text-gray-700">Show in newsletters and Storeels</label>
            <Switch
              id={id('pages')}
              checked={value.askPagesEnabled}
              onCheckedChange={(on) => onChange({ askPagesEnabled: on })}
              aria-describedby={id('pages-help')}
              className="h-6 w-11 [&>span]:size-5"
            />
          </div>
          <p id={id('pages-help')} className="text-xs text-gray-400 mt-1">An Ask us link on the products in your newsletters and Storeel pages.</p>
        </div>
      )}

      {usable && value.askEnabled && (
        <div className="mt-4 space-y-4">
          <div>
            <label htmlFor={id('label')} className="block text-sm font-medium text-gray-800 mb-1.5">Label</label>
            <input
              id={id('label')}
              type="text"
              value={value.askLabel}
              maxLength={ASK_LABEL_MAX}
              onChange={(e) => onChange({ askLabel: e.target.value })}
              placeholder={ASK_LABEL_DEFAULT}
              aria-invalid={!!error}
              aria-describedby={error ? id('label-err') : undefined}
              className={`${inputClass} sm:max-w-xs${error ? errorInputClass : ''}`}
            />
            <FieldError id={id('label-err')} message={error} />
          </div>

          <div>
            <p id={id('variant')} className="block text-sm font-medium text-gray-800 mb-1.5">Variant</p>
            <div className="flex flex-wrap items-center gap-4">
              <div role="radiogroup" aria-labelledby={id('variant')} className="inline-flex items-center gap-1 rounded-lg bg-gray-100 p-1">
                {ASK_VARIANTS.map((v, index) => {
                  const active = v.value === value.askVariant;
                  return (
                    <button
                      key={v.value}
                      ref={(el) => { refs.current[index] = el; }}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      tabIndex={active ? 0 : -1}
                      onClick={() => onChange({ askVariant: v.value })}
                      onKeyDown={(e) => onVariantKey(e, index)}
                      className={`h-8 rounded-md px-3 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6C60FF]/40 ${active ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-900'}`}
                    >
                      {v.label}
                    </button>
                  );
                })}
              </div>
              {/* How it looks on a card: the shared button, not clickable here. */}
              <AskUsButton productName="your product" label={value.askLabel} variant={value.askVariant} brandColor={brandColor} onAsk={() => {}} preview />
            </div>
          </div>

          <div>
            <p className="block text-sm font-medium text-gray-800 mb-1.5">Where it appears</p>
            <ul className="flex flex-wrap gap-2" aria-label="Where it appears">
              {WHERE.map((w) => (
                <li key={w} className="rounded-full bg-gray-100 px-3 py-1 text-sm text-gray-700">{w}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {stats && <p className="text-xs text-gray-500 mt-3" data-testid="ask-us-stats">{stats}</p>}
    </section>
  );
}
