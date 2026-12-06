// The trial banner's data (components/TrialBanner) now shows on every page (Chris, 26 Nov 2026: "needs to go everywhere
// not just on Stats"), so GET /properties + GET /user/storage-overview are asked once per login and view (key: token +
// account/property view) instead of on every page change. An answer is kept for TRIAL_STATUS_TTL_MS so a plan bought on
// Billing shows within minutes; a failed answer is never kept. Pure (the fetch and clock are passed in):
// tests/utils/trialStatusCache.test.mjs.

type Fetcher<T> = () => Promise<T>;

export const TRIAL_STATUS_TTL_MS = 5 * 60 * 1000;

let cached: { key: string; at: number; promise: Promise<any> } | null = null;

/** The trial status for this key: the answer already asked for (within the TTL), else a new call (null when it threw). */
export function cachedTrialStatus<T>(key: string | null | undefined, fetcher: Fetcher<T>, now: number = Date.now()): Promise<T | null> {
  if (!key) return Promise.resolve(null);
  if (cached && cached.key === key && now - cached.at < TRIAL_STATUS_TTL_MS) return cached.promise;
  const promise: Promise<T | null> = fetcher().catch(() => null);
  const entry = { key, at: now, promise };
  cached = entry;
  void promise.then((res) => {
    if (res == null && cached === entry) cached = null;
  });
  return promise;
}

/** Forget the answer (sign-out, a card added, a plan change): the next banner asks again. */
export function clearTrialStatusCache(): void {
  cached = null;
}
