// Bulk "Delete" on the Leads Closed tab (Chris 2 Jan 2027: "In closed, we should have the option to delete").
// The bar's button shows on the Closed tab only, when at least one chosen lead may be deleted (the row's own Delete
// rule, lead.can_delete). The server checks each lead again and skips the rest.

interface DeletableLead {
  id: number;
  can_delete?: boolean;
}

/** The chosen leads on the page this person may delete (the ones the dialog counts). */
export function deletableChosen(leads: DeletableLead[], chosen: Set<number>): number[] {
  return leads.filter((l) => chosen.has(l.id) && l.can_delete === true).map((l) => l.id);
}

export function showBulkDelete(isClosedTab: boolean, leads: DeletableLead[], chosen: Set<number>): boolean {
  return isClosedTab && deletableChosen(leads, chosen).length > 0;
}

export function bulkDeleteCopy(n: number): { title: string; body: string } {
  return {
    title: n === 1 ? 'Delete 1 conversation?' : `Delete ${n} conversations?`,
    body: n === 1
      ? 'This permanently removes it and everything in its conversation. This can’t be undone.'
      : 'This permanently removes them and everything in their conversations. This can’t be undone.',
  };
}

/** The toast after a bulk delete: "2 deleted", plus "· 1 skipped — you can't delete these" when some were skipped. */
export function bulkDeleteResult(deleted: number, skipped: number): { ok: boolean; message: string } {
  if (deleted === 0) {
    return { ok: false, message: skipped === 1 ? 'You can’t delete that one' : 'You can’t delete these' };
  }
  const left = skipped > 0 ? ` · ${skipped} skipped — you can’t delete ${skipped === 1 ? 'that one' : 'these'}` : '';
  return { ok: true, message: `${deleted} deleted${left}` };
}

/**
 * After a bulk delete empties the page in view: the page to load (the same one, or the last one left), or null when
 * rows remain on the page or nothing is left at all.
 */
export function pageAfterDelete(page: number, leftOnPage: number, totalLeft: number, perPage: number): number | null {
  if (leftOnPage > 0 || totalLeft <= 0) return null;
  return Math.min(page, Math.max(1, Math.ceil(totalLeft / perPage)));
}
