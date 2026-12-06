// A campaign card's count badge (components/MemoryCard.tsx). Chris, 26 Nov 2026: "Remove moment in badge. Just show the
// number" — a campaign's count (photos + videos + YouTube videos, from the web API) is a bare number. A card that counts
// something else names it (a published author entry: "3 campaigns"). Pure, so `node --test` loads it.

export function cardCountBadge(count: number, label?: string | null): string {
  const word = String(label ?? '').trim();
  if (!word) return String(count);
  return `${count} ${count === 1 ? word.replace(/s$/, '') : word}`;
}
