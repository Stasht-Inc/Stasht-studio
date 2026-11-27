// A lead's avatar colour (Chris 27 Nov 2026: "make Mark avatar a color not gray!"). Their profile colour when they
// have one; otherwise one picked from their name, so the same lead always gets the same colour. The palette and the
// name hash are userDisplayUtils.generateAvatarColor's (utils/authUtils), without its grays and slates, and without its
// purples (Chris 14 Nov 2026, "less purple": lead avatars are not purple).
const PALETTE = [
  '#E74C3C', '#27AE60', '#3498DB', '#F39C12', '#1ABC9C',
  '#16A085', '#2980B9', '#C0392B', '#D35400', '#8B4513',
];

export function leadAvatarColor(user: { profile_color?: string | null; name?: string | null } | null | undefined, fallbackName = ''): string {
  const own = typeof user?.profile_color === 'string' ? user.profile_color.trim() : '';
  if (/^#?[0-9a-fA-F]{6}$/.test(own)) return own.startsWith('#') ? own : `#${own}`;
  const name = (user?.name || fallbackName || '').trim();
  if (!name) return PALETTE[0];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

// White initials on dark colours, dark ones on light colours (a pale profile colour would hide white initials).
export function leadInitialsColor(bg: string): string {
  const hex = bg.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return '#ffffff';
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#1f2937' : '#ffffff';
}

export function leadAvatarStyle(user: { profile_color?: string | null; name?: string | null } | null | undefined, fallbackName = ''): { backgroundColor: string; color: string } {
  const backgroundColor = leadAvatarColor(user, fallbackName);
  return { backgroundColor, color: leadInitialsColor(backgroundColor) };
}
