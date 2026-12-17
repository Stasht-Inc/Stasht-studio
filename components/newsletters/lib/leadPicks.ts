// Chris 17 Dec 2026 (point 3): the Leads composer's "+ Products" / "+ Vehicles" / "+ Campaign" all open the newsletter's
// Campaigns | Products | Vehicles picker (CampaignPickerDialog) instead of their own dialogs. The Leads rules differ
// from a newsletter section's 6 cards in all:
//  - products or vehicles picked become ONE new campaign on Send (POST /leads/campaign-draft + the send's `campaign`):
//    one kind per campaign, so products and vehicles can't be mixed, and up to the web API's per-campaign limit
//    (config catalog.max_items_per_campaign = 50);
//  - campaigns go into the message as their title and link, up to 6 as before.
// Pure, so `node --test` loads it directly.
import type { CampaignKind, CampaignSelection } from '../../../services/newslettersAPI.ts';
import { CAMPAIGNS_MAX, selectionKey, toggleSelection } from './campaignsBlock.ts';

/** The web API's per-campaign product limit, which the Leads picker allows for products or vehicles. */
export const LEAD_ITEM_MAX = 50;

export type ItemKind = 'product' | 'vehicle';
export const isItemKind = (k: CampaignKind | undefined): k is ItemKind => k === 'product' || k === 'vehicle';

/** The kind of the products / vehicles already picked (the first one's), or null when none is. */
export function itemKindOf(list: readonly CampaignSelection[]): ItemKind | null {
  const first = list.find((s) => isItemKind(s.kind));
  return first ? (first.kind as ItemKind) : null;
}

/**
 * Why a row of this kind can't be ticked now: 'full' (the limit is reached), 'other-kind' (Leads: vehicles are picked
 * and this is a product, or the other way round), or null. itemMax undefined: the newsletter's rule (6 in all).
 */
export function pickBlock(list: readonly CampaignSelection[], kind: CampaignKind, itemMax?: number): 'full' | 'other-kind' | null {
  if (itemMax === undefined) return list.length >= CAMPAIGNS_MAX ? 'full' : null;
  if (!isItemKind(kind)) return list.filter((s) => !isItemKind(s.kind)).length >= CAMPAIGNS_MAX ? 'full' : null;
  const held = itemKindOf(list);
  if (held && held !== kind) return 'other-kind';
  return list.filter((s) => isItemKind(s.kind)).length >= itemMax ? 'full' : null;
}

/** Tick or untick one pick. itemMax undefined: as a newsletter (toggleSelection). Order is kept; a blocked pick is
 *  refused (the same array comes back); a ticked one can always be unticked. */
export function togglePick(list: readonly CampaignSelection[], pick: CampaignSelection, itemMax?: number): CampaignSelection[] {
  if (itemMax === undefined) return toggleSelection(list, pick);
  const key = selectionKey(pick);
  if (list.some((s) => selectionKey(s) === key)) return list.filter((s) => selectionKey(s) !== key);
  if (pickBlock(list, pick.kind, itemMax) !== null) return list as CampaignSelection[];
  return [...list, { kind: pick.kind, id: pick.id }];
}

/** The picks as the composer uses them: campaigns (title + link) and the one kind of products / vehicles (a new campaign). */
export function splitLeadPicks(list: readonly CampaignSelection[]): { campaigns: CampaignSelection[]; itemKind: ItemKind | null; itemIds: number[] } {
  const itemKind = itemKindOf(list);
  return {
    campaigns: list.filter((s) => s.kind === 'campaign'),
    itemKind,
    itemIds: itemKind ? list.filter((s) => s.kind === itemKind).map((s) => s.id) : [],
  };
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** The Leads picker's footer line: "3 products · 1 campaign", and when products / vehicles are at the limit, says so. */
export function leadPickSummary(list: readonly CampaignSelection[], itemMax: number = LEAD_ITEM_MAX): string {
  const { campaigns, itemKind, itemIds } = splitLeadPicks(list);
  const parts: string[] = [];
  if (itemKind) parts.push(count(itemIds.length, itemKind));
  if (campaigns.length) parts.push(count(campaigns.length, 'campaign'));
  if (!parts.length) return 'None chosen';
  return `${parts.join(' · ')}${itemKind && itemIds.length >= itemMax ? ` (up to ${itemMax})` : ''}`;
}

/** The Leads picker's "Chosen" heading (no "of 6": products go up to 50, campaigns to 6). */
export const leadChosenHeading = (n: number): string => `Chosen (${n})`;

/** The line shown on a tab whose rows are locked because the other kind is picked. */
export const OTHER_KIND_NOTE: Record<ItemKind, string> = {
  product: 'Vehicles are picked. Products go in a separate message.',
  vehicle: 'Products are picked. Vehicles go in a separate message.',
};
