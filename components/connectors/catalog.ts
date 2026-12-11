// Connectors offered on the Connectors page (pages/MarketplacePage.tsx).
import { DOCUSIGN_ENABLED } from '../../constants/features.ts';
import { FRONT_DESK_TILE, STOREFRONT_TILE } from '../../constants/brandIcons';

export type ConnectorId = 'shopify' | 'docusign' | 'autotrader' | 'contact-widget' | 'website-catalogue';

export interface ConnectorDef {
  id: ConnectorId;
  name: string;
  category: string;
  description: string;
  features: string[];
  bannerLogo?: string;
  iconImage?: string;
  iconFill?: boolean;
}

/** A card whose state is richer than connected / not connected (the Website Catalogue): its own badge, line and button. */
export interface ConnectorCardOverride {
  badge?: { label: string; tone: 'green' | 'amber' | 'gray' };
  line?: string;
  /** A thin progress bar under the line (the Website Catalogue's import while it runs): 0–100, or null for an indeterminate bar. */
  progress?: number | null;
  actionLabel: string;
  outlined: boolean;
}

// Array order is the Connectors page order (Chris, 2026-10-10): Contact Us Widget, Website Catalogue, Shopify, DocuSign.
export const CONNECTORS: ConnectorDef[] = [
  {
    id: 'contact-widget',
    name: 'Front Desk',
    category: 'Website Lead Capture',
    description: 'Capture leads straight from your own website with a chat-style Front Desk.',
    features: ['Customizable color, agent name, and greeting', 'Leads land in your Leads inbox', 'One-line install'],
    // Chris's Design Kit logos (5 Dec, his own commit, live since 8 Dec) win over the earlier brand avatars here.
    bannerLogo: '/connectors/frontdesk-logo.svg',
    iconImage: '/connectors/frontdesk-icon.svg',
    // The Design Kit icon has its own rounded square: it fills the tile (9 Dec 2026: drawn smaller inside a second tile).
    iconFill: true,
  },
  {
    id: 'website-catalogue',
    name: 'Store Front',
    category: 'Connect your website',
    description: 'Import the products, vehicles or properties from your own website, keep them in sync every night, and build campaigns from them in a few clicks.',
    features: ['Works with most store and listing websites', 'Your items, synced nightly', 'Build campaigns from your items'],
    bannerLogo: '/connectors/storefront-logo.svg',
    iconImage: '/connectors/storefront-icon.svg',
    // The Design Kit icon has its own rounded square: it fills the tile (9 Dec 2026: drawn smaller inside a second tile).
    iconFill: true,
  },
  {
    id: 'shopify',
    name: 'Shopify',
    category: 'E-commerce Platform',
    description: 'Sync your Shopify product images and customer photos directly to Stasht. Organize product photography and create stunning photobooks from your e-commerce content.',
    features: ['Auto-sync product images', 'Organize by collection', 'Create product catalogs'],
    bannerLogo: '/connectors/shopify-logo.svg',
    iconImage: 'https://cdn.simpleicons.org/shopify/ffffff',
  },
  {
    id: 'docusign',
    name: 'DocuSign',
    category: 'Digital Signatures',
    description: 'Add documents to your campaigns that can be opened and signed with DocuSign. Perfect for important agreements, contracts, and legal documents that are part of your campaign.',
    features: ['Attach signable documents', 'Track signature status', 'Secure document storage'],
    bannerLogo: '/docusign-logo.png',
    iconImage: '/docusign-icon.png',
    iconFill: true,
  },
  {
    id: 'autotrader',
    name: 'AutoTrader',
    category: 'Vehicle Marketplace',
    description: 'Create campaigns from your vehicle listings and automotive adventures. Track your car collection journey, document restoration projects, and share memorable road trips with rich photo galleries.',
    features: ['Import vehicle photos', 'Import specifications', 'Create product catalogs'],
    bannerLogo: '/autotrader-logo.png',
    iconImage: '/autotrader-icon.png',
    iconFill: true,
  },
];

// AutoTrader hidden from the Connectors page (Deepak, 2026-09-22): its connect modal is kept,
// just not offered. The Website Catalogue card keeps its place in this order, but has its own
// plan / pilot / status logic, so MarketplacePage draws it with websiteCatalogueCard().
// DocuSign hidden while FEATURES.docusign is off (Deepak, 2026-11-08; constants/features.ts).
export const OFFERED_CONNECTORS = CONNECTORS.filter((c) => c.id !== 'autotrader' && (DOCUSIGN_ENABLED || c.id !== 'docusign'));

// Contact Us Widget tile colour, from Chris's original ContactWidgetCard design.
export const WIDGET_ICON_BLUE = '#0EA5E9';

export const brandColors: Record<ConnectorId, string> = {
  shopify: 'linear-gradient(145deg, #95BF47, #5E8E3E)',
  docusign: '#ffffff',
  autotrader: '#ffffff',
  'contact-widget': FRONT_DESK_TILE,
  'website-catalogue': STOREFRONT_TILE,
};

export const brandInitials: Partial<Record<ConnectorId, string>> = {
  shopify: 'S',
  docusign: 'D',
  autotrader: 'AT',
};

/** Name of the event the Connectors page fires so the sidebar badge updates without a reload. */
export const CONNECTORS_COUNT_EVENT = 'connectors-count-refresh';
