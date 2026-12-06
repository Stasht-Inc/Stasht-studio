// Social share links for a campaign's live QR link (Deepak 25 Nov 2026, N3: "Remove Turn off … Add social options").
// The same networks as the published link's Share menu (components/campaign/PublishedLinkPanel: Facebook, X, LinkedIn)
// plus WhatsApp and Email, which people at an event use most. Pure, so `node --test` loads it.

export type ShareTarget = 'facebook' | 'x' | 'linkedin' | 'whatsapp' | 'email';

export const SHARE_TARGETS: ReadonlyArray<{ target: ShareTarget; label: string }> = [
  { target: 'facebook', label: 'Facebook' },
  { target: 'x', label: 'X' },
  { target: 'linkedin', label: 'LinkedIn' },
  { target: 'whatsapp', label: 'WhatsApp' },
  { target: 'email', label: 'Email' },
];

/** The message that goes with the link: the campaign's title, or a plain invitation. */
export function shareText(title: string | null | undefined): string {
  const t = (title || '').trim();
  return t ? `${t} — add your moments` : 'Add your moments';
}

/** Where each network's share opens, for `url` (the live link) and `title`. */
export function shareUrl(target: ShareTarget, url: string, title?: string | null): string {
  const u = encodeURIComponent(url);
  const text = shareText(title);
  switch (target) {
    case 'facebook': return `https://www.facebook.com/sharer/sharer.php?u=${u}`;
    case 'x': return `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${u}`;
    case 'linkedin': return `https://www.linkedin.com/sharing/share-offsite/?url=${u}`;
    case 'whatsapp': return `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
    case 'email': return `mailto:?subject=${encodeURIComponent(text)}&body=${encodeURIComponent(`${text}\n\n${url}`)}`;
  }
}
