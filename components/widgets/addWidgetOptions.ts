// The campaign page's "+" → "Add Widget" chooser (images/198.jpg): its options, in its order, with its words. Pure, so
// `node --test` loads it; AddWidgetChooser.tsx draws them. Chris, 8 Nov 2026 (point 1): the Storeel preview's "+"
// opens this same chooser — every option, never a narrower copy.
import { DOCUSIGN_ENABLED } from '../../constants/features.ts';

export const ADD_WIDGET_KINDS = ['moment', 'video', 'cta', 'request_moment', 'voice', 'html', 'youtube', 'quote', 'ai_creator', 'before_after', 'alvin', 'shopify_product', 'docusign'] as const;
export type AddWidgetKind = typeof ADD_WIDGET_KINDS[number];

export interface AddWidgetOption {
  kind: AddWidgetKind;
  label: string;
  desc: string;
  /** Shown but not pickable yet (e.g. Edit Storeel still loading), with why. */
  disabled?: boolean;
  disabledReason?: string;
}

const BASE: AddWidgetOption[] = [
  // Chris, 26 Nov 2026 (points 5, 8): one "Add Media" (photos OR videos, in the one Add Media window) instead of
  // "Moment" + "Video". The 'video' kind (VideoMomentDialog) stays for code paths that still open it, but is not offered.
  { kind: 'moment', label: 'Add Media', desc: 'Add photos or videos' },
  { kind: 'cta', label: 'Call to Action', desc: 'Add a button with a link' },
  { kind: 'request_moment', label: 'Share Request a Moment', desc: 'Allow photos and caption contributions' },
  { kind: 'voice', label: 'Voice to Text', desc: 'Create moment captions' },
  { kind: 'html', label: 'HTML', desc: 'Add custom HTML content' },
  { kind: 'youtube', label: 'Youtube', desc: 'Embed a YouTube link' },
  { kind: 'quote', label: 'Quote', desc: 'Add an inspirational quote' },
  { kind: 'ai_creator', label: 'AI Creator', desc: 'Generate content with AI' },
  { kind: 'before_after', label: 'Before & After', desc: 'Show a before and after photo' },
];

/** Alvin v2 (wdy2xh3maz): next to AI Creator, which stays until Chris decides. Opens Alvin on this campaign. */
const ALVIN: AddWidgetOption = { kind: 'alvin', label: 'Alvin AI', desc: 'Ask Alvin to write it' };

/**
 * The options: the desktop chooser's (Add Media … AI Creator), Alvin AI when Alvin can create for the account, Shopify Product when asked (the campaign page's phone "+"
 * menu has it), DocuSign only when DocuSign is connected (as on the campaign page) AND the DocuSign feature is on
 * (FEATURES.docusign, constants/features.ts — off since 8 Nov 2026). `docuSignFeature` is for tests.
 */
export function addWidgetOptions({ docuSign, shopifyProduct = false, docuSignFeature = DOCUSIGN_ENABLED, alvin = false }: { docuSign: boolean; shopifyProduct?: boolean; docuSignFeature?: boolean; alvin?: boolean }): AddWidgetOption[] {
  return [
    ...BASE,
    ...(alvin ? [ALVIN] : []),
    ...(shopifyProduct ? [{ kind: 'shopify_product' as const, label: 'Shopify Product', desc: 'Add products from your store' }] : []),
    ...(docuSign && docuSignFeature ? [{ kind: 'docusign' as const, label: 'DocuSign', desc: 'Send for signature' }] : []),
  ];
}
