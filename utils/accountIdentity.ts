// A salesperson account's name and photo are its property's too (Chris 16 Dec 2026: renamed "Linda L." to "Amy P." in
// Profile Settings, the header still said "Linda L."). The web API now keeps them in step (AccountIdentity); this keeps
// Studio's stored copy of the open property (selected_property, PropertyContext) from showing the old ones.

/** Fired after a save that may rename or re-photo an account (Profile Settings): the open property refreshes. */
export const ACCOUNT_IDENTITY_CHANGED_EVENT = 'stasht-account-identity-changed';

type Row = Record<string, unknown>;

/** Every property row in a GET /properties answer, whatever shape it came in (owned / shared / properties, nested or not). */
function rowsOf(payload: unknown): Row[] {
  const out: Row[] = [];
  const visit = (node: unknown, depth: number) => {
    if (!node || typeof node !== 'object' || depth > 3) return;
    if (Array.isArray(node)) {
      for (const item of node) if (item && typeof item === 'object' && 'id' in (item as Row)) out.push(item as Row);
      return;
    }
    for (const key of ['owned_properties', 'shared_properties', 'properties', 'all_properties', 'data']) {
      if (key in (node as Row)) visit((node as Row)[key], depth + 1);
    }
  };
  visit(payload, 0);
  return out;
}

/**
 * The name / image to merge into the open property from a fresh GET /properties answer, or null when it is not in
 * the answer or nothing changed. Only these two: the rest of the stored property (role, view flags) stays as it was.
 */
export function freshPropertyIdentity(
  payload: unknown,
  current: { id: number | string; name?: string; image?: string | null } | null,
): { name?: string; image?: string } | null {
  if (!current) return null;
  const row = rowsOf(payload).find((r) => String(r.id) === String(current.id));
  if (!row) return null;
  const patch: { name?: string; image?: string } = {};
  if (typeof row.name === 'string' && row.name.trim() && row.name !== current.name) patch.name = row.name;
  const image = typeof row.image === 'string' ? row.image : row.image === null ? '' : undefined;
  if (image !== undefined && image !== (current.image ?? '')) patch.image = image;
  return Object.keys(patch).length ? patch : null;
}
