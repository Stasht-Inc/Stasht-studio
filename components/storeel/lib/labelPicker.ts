// Chris, 26 Nov 2026: the campaign editor's Label is one box like Category — pick an existing label, type a new one
// ("Create \"X\""), or clear it. A campaign has one label (formData.label → sub_category). Pure, so `node --test` loads it.

export interface LabelOptions {
  /** Existing label names that match what was typed (all of them when nothing is typed), in the API's order. */
  names: string[];
  /** The typed name to offer as "Create \"X\"", or null (nothing typed, or a label with that name exists). */
  create: string | null;
}

/** The names of the account's labels: trimmed, non-empty, first of each name (case-insensitive) kept. */
export function labelNames(labels: ReadonlyArray<{ name?: unknown } | null | undefined> | null | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of labels ?? []) {
    const name = typeof l?.name === 'string' ? l.name.trim() : '';
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out;
}

/** What the Label box lists for the text typed in its search. */
export function labelOptions(
  labels: ReadonlyArray<{ name?: unknown } | null | undefined> | null | undefined,
  query: string,
): LabelOptions {
  const all = labelNames(labels);
  const q = String(query ?? '').trim();
  if (!q) return { names: all, create: null };
  const lower = q.toLowerCase();
  return {
    names: all.filter((n) => n.toLowerCase().includes(lower)),
    create: all.some((n) => n.toLowerCase() === lower) ? null : q,
  };
}
