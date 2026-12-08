// What Alvin offers when an "Ask Alvin" button opens it (Deepak 1 Dec 2026: "open Alvin and show a few predefined
// commands based on the view, don't execute one"). Nothing is sent until the person taps one.
// - A complete suggestion is asked as it is.
// - fill: it needs the person's own words (a topic, a price): it goes into the message box, cursor at the end;
//   attach also opens the photo chooser.
// Each one is something Alvin can do (help articles in the web API's resources/alvin/help, alvin-create.md).

export interface AlvinSuggestion {
  label: string;
  ask: string;
  fill?: boolean;
  /** With fill: also open the photo chooser (the person said they have photos). */
  attach?: boolean;
}

export type AskAlvinView = 'newsletter' | 'campaign' | 'products' | 'lead';

export const ASK_ALVIN_SUGGESTIONS: Record<AskAlvinView, AlvinSuggestion[]> = {
  newsletter: [
    { label: 'Draft a newsletter about my newest products', ask: 'Draft a newsletter about my newest products' },
    { label: 'Draft a newsletter about…', ask: 'Draft a newsletter about ', fill: true },
    { label: 'How do I send a test email?', ask: 'How do I send a test email?' },
    { label: 'How do I use my own HTML email?', ask: 'How do I use my own HTML email?' },
  ],
  campaign: [
    { label: 'Build a campaign with my newest products', ask: 'Build a campaign with my newest products' },
    { label: 'Build a campaign with my latest photos', ask: 'Build a campaign with my latest photos from Media' },
    { label: 'Build a campaign about…', ask: 'Build a campaign about ', fill: true },
    { label: 'How do I publish and share a campaign?', ask: 'How do I publish and share a campaign?' },
  ],
  products: [
    { label: 'Add a product from photos…', ask: 'Add this as a product. Price: ', fill: true, attach: true },
    { label: 'Make a campaign with my newest products', ask: 'Make a campaign with my newest products' },
    { label: 'Draft a newsletter about my newest products', ask: 'Draft a newsletter about my newest products' },
    { label: 'How do I import products from my website?', ask: 'How do I import products from my website?' },
  ],
  // A lead's conversation (Alvin v3, contract Studio side). Sent with the lead as context. Drafts only fill the box.
  lead: [
    { label: 'Sum up this lead', ask: 'Sum up this lead' },
    { label: 'Draft a reply', ask: 'Draft a reply to this lead' },
    { label: 'Draft a follow-up', ask: 'Draft a follow-up for this lead' },
    { label: 'Assign this lead to…', ask: 'Assign this lead to ', fill: true },
  ],
};

// Photos dropped or attached in Alvin with nothing typed (Deepak 1 Dec 2026: "it should ask if I want to create new
// campaign with these or add these to an already created campaign … super smart"): what to do with them, for where the
// person is. Tapping one sends the photos with that request (web API add_photos_to_campaign, create_campaign_from_photos,
// create_product). Newsletters come later.
export interface AlvinPhotoOption {
  label: string;
  ask: string;
  /** 'here': send it about the campaign on screen; 'none': about no item (another campaign); absent: as usual. */
  context?: 'here' | 'none';
  /** The photos become moments: with 2 or more, Alvin first asks one moment or one each (Deepak 1 Dec 2026). */
  moments?: boolean;
}

/**
 * "How should I add these N photos?" (Deepak 1 Dec 2026: "ask the user if they want all the photos as single moment or
 * different moments for each photo"). The words go with the request; the web API's add_photos_to_campaign and
 * create_campaign_from_photos read "each" as one moment per photo and anything else as one moment.
 */
export function momentChoices(count: number): Array<{ label: string; suffix: string }> {
  return [
    { label: `One moment with all ${count} photos`, suffix: ' as one moment' },
    { label: 'A moment for each photo', suffix: ', a separate moment for each photo' },
  ];
}

export function photoOptions(count: number, where: { campaignName?: string | null; onCampaign: boolean; page?: string | null }): AlvinPhotoOption[] {
  const these = count === 1 ? 'this photo' : 'these photos';
  const newCampaign: AlvinPhotoOption = { label: 'Make a new campaign', ask: `Make a new campaign with ${these}`, context: 'none', moments: true };
  const product: AlvinPhotoOption = { label: 'Add as a product', ask: count === 1 ? 'Add this as a product' : 'Add these as a product', context: 'none' };
  if (where.onCampaign) {
    const name = (where.campaignName ?? '').trim();
    return [
      { label: name ? `Add to “${name.length > 40 ? `${name.slice(0, 39)}…` : name}”` : 'Add to this campaign', ask: `Add ${these} to this campaign`, context: 'here', moments: true },
      newCampaign,
      { label: 'Add to another campaign', ask: `Add ${these} to another of my campaigns`, context: 'none', moments: true },
      product,
    ];
  }
  const toCampaign: AlvinPhotoOption = { label: 'Add to a campaign', ask: `Add ${these} to one of my campaigns`, context: 'none', moments: true };
  if (where.page === 'products') return [product, newCampaign, toCampaign];
  return [newCampaign, toCampaign, product];
}
