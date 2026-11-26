// What the Add a Moment window (components/AddMomentModal.tsx) shows, by where it was opened from. Pure, so
// `node --test` loads it.
//
// Chris, 26 Nov 2026 (points 5, 8): "I tapped the + button in a campaign. So why does it ask you to select one? …
// Remove campaigns, and choose a moment." / "we just need an + Add Media button, this will allow you to add a photo or
// a video". Opened from a campaign (its "+" → Add Media, its "+ Add Media" buttons, a campaign card's "+", the Storeel
// preview's "+"), the window is "Add Media": photos or videos go into this campaign where the "+" was — no
// "Campaigns (optional)" list and no "Choose a Moment". Storeel step 2's "+ Campaigns" / "+ Products" (`openOn`,
// Chris 20 Nov 2026, I9) keep the Campaigns list. The media library's own window (library mode) and editing a held
// photo are unchanged.

export interface AddMediaWindowInput {
  libraryMode?: boolean;
  editing?: boolean;
  openOn?: 'product' | 'campaigns';
  /** The caller gave the window campaigns to link (MomentInventory.campaigns). */
  hasCampaigns?: boolean;
}

export interface AddMediaWindow {
  /** Opened from a campaign (not the media library, not editing a held photo). */
  inCampaign: boolean;
  title: 'Add Media' | 'Add a Moment';
  showCampaigns: boolean;
  showMomentPicker: boolean;
}

export function addMediaWindow({ libraryMode = false, editing = false, openOn, hasCampaigns = false }: AddMediaWindowInput): AddMediaWindow {
  const inCampaign = !libraryMode && !editing;
  return {
    inCampaign,
    title: inCampaign ? 'Add Media' : 'Add a Moment',
    showCampaigns: hasCampaigns && inCampaign && Boolean(openOn),
    showMomentPicker: !inCampaign,
  };
}
