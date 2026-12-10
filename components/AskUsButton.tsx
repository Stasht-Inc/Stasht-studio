import { useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { outlineColors } from '../utils/buttonColor';
import { ASK_LABEL_DEFAULT, askUsName, type AskVariant } from './widgets/askUs';

/**
 * "Ask us…" on a product card (Chris, 9 Dec 2026 spec + the Floor Company demo's .fc-ask; plan decision 11): a real
 * <button type="button">, the chat glyph at 15 px, 42 px tall, white with a #D6CFC5 border and 9 px corners, Archivo 600
 * 14 px (the page's own font where Archivo isn't loaded); on hover the border and words take the brand colour; a
 * visible focus ring. Its accessible name is per product ("Ask us about 4x8 White Oak"). Variants: the bordered button,
 * the glyph alone (same name), or a text link.
 */
export function ChatGlyph({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-3.9-.9L3 20.5l1.6-4.8A8.4 8.4 0 0 1 3.6 11 8.4 8.4 0 0 1 12 3h.5a8.4 8.4 0 0 1 8.5 8z" />
    </svg>
  );
}

function archivoLoaded(): boolean {
  try {
    return typeof document !== 'undefined' && !!document.fonts && document.fonts.check('600 14px Archivo');
  } catch {
    return false;
  }
}

export default function AskUsButton({ productName, onAsk, label = ASK_LABEL_DEFAULT, variant = 'button', brandColor, className = '', preview = false }: {
  productName: string;
  onAsk: () => void;
  label?: string;
  variant?: AskVariant;
  /** The brand colour for hover (the product's / account's button colour); purple when none. */
  brandColor?: string | null;
  className?: string;
  /** A sample (the builder's): not focusable, hidden from screen readers, does nothing. */
  preview?: boolean;
}) {
  const [hover, setHover] = useState(false);
  const archivo = useMemo(archivoLoaded, []);
  const brand = outlineColors(brandColor);
  const text = label.trim() || ASK_LABEL_DEFAULT;
  const name = askUsName(productName);
  const base: CSSProperties = {
    fontFamily: archivo ? 'Archivo, system-ui, sans-serif' : undefined,
    fontWeight: 600,
    fontSize: 14,
    ['--tw-ring-color' as string]: brand.border,
  };
  const click = (e: React.MouseEvent) => { e.stopPropagation(); if (!preview) onAsk(); };
  const sample = preview ? { tabIndex: -1, 'aria-hidden': true as const } : {};

  if (variant === 'link') {
    return (
      <button
        type="button"
        data-testid="ask-us-button"
        data-variant="link"
        aria-label={name}
        {...sample}
        onClick={click}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-[9px] bg-transparent px-1 underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${className}`}
        style={{ ...base, color: hover ? brand.text : '#14110E' }}
      >
        <ChatGlyph />
        {text}
      </button>
    );
  }

  return (
    <button
      type="button"
      data-testid="ask-us-button"
      data-variant={variant}
      aria-label={name}
      {...sample}
      title={variant === 'icon' ? name : undefined}
      onClick={click}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className={`inline-flex h-[42px] flex-none items-center justify-center gap-1.5 rounded-[9px] border bg-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${variant === 'icon' ? 'w-[42px] px-0' : 'px-[13px]'} ${className}`}
      style={{ ...base, borderColor: hover ? brand.border : '#D6CFC5', color: hover ? brand.text : '#14110E' }}
    >
      <ChatGlyph />
      {variant !== 'icon' && text}
    </button>
  );
}
