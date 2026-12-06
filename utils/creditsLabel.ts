// The account's AI credits as the header shows them (Chris 27 Nov 2026: "we are missing credits here").
// The balance is /user/check-memory-limit's ai_connects (hooks/useMemoryLimit), the same number behind the
// "AI Credits Limit Reached" banner. Until it has loaded (or when it failed) there is no label: never a wrong number.
export function creditsLabel(credits: unknown): string | null {
  if (typeof credits !== 'number' || !Number.isFinite(credits)) return null;
  const n = Math.max(0, Math.floor(credits));
  return `${n.toLocaleString('en-US')} ${n === 1 ? 'credit' : 'credits'}`;
}
