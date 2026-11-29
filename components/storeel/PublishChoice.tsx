// Chris 9 Nov 2026 (point 6): the Send card's options are one choice — Public pre-selected on an unpublished
// campaign, its own mode on a published one — that Save & Send applies (POST /memories/{id}/storeel-send publish_role).
// Tapping an option publishes nothing. The campaign page wraps its Edit / Send stepper in this provider so the
// Visibility section (which sets the choice) and the Send step (which sends it) share it. Create Campaign holds its own
// (Chris 29 Nov 2026, point 1b), so its sends carry publish_role too.
// Chris 29 Nov 2026 (point 1): "Publish now" is gone. Save Changes applies the choice where a send can't (a live
// campaign switched to another mode, or Private: lib/publishing saveAppliesChoice) through `apply` — the campaign
// page's own publish call.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { defaultPublishChoice, publishedRole, type PublishRole } from './lib/publishing';

export interface PublishChoiceValue {
  role: PublishRole;
  setRole(role: PublishRole): void;
  /** Publish with this role, or switch the published campaign to it (never unpublishes). True when it worked. */
  apply?(role: PublishRole): Promise<boolean>;
}

const PublishChoiceContext = createContext<PublishChoiceValue | null>(null);

/**
 * The choice's state: Public pre-selected on an unpublished campaign, its own mode on a published one, following the
 * campaign's mode when it changes. The campaign page's provider holds it; Create Campaign (Chris 29 Nov 2026, point 1b:
 * "Yes, show Visibility choice") holds its own in components/CreateMemory and shares it with PublishChoiceValueProvider.
 */
export function usePublishChoiceState(published: unknown, onApply?: (role: PublishRole) => Promise<boolean>): PublishChoiceValue {
  const current = publishedRole(published);
  const [role, setRole] = useState<PublishRole>(() => defaultPublishChoice(current));
  // Published / switched / unpublished (Save Changes, Save & Send, Unpublish): the choice follows the campaign's mode again.
  useEffect(() => { setRole(defaultPublishChoice(current)); }, [current]);
  return useMemo(() => ({ role, setRole, apply: onApply }), [role, onApply]);
}

export function PublishChoiceProvider({ published, onApply, children }: {
  published: unknown;
  onApply?: (role: PublishRole) => Promise<boolean>;
  children: ReactNode;
}) {
  const value = usePublishChoiceState(published, onApply);
  return <PublishChoiceContext.Provider value={value}>{children}</PublishChoiceContext.Provider>;
}

/** Shares a choice held elsewhere (Create Campaign's own) with the Visibility section and the Send step. */
export function PublishChoiceValueProvider({ value, children }: { value: PublishChoiceValue | null; children: ReactNode }) {
  return <PublishChoiceContext.Provider value={value}>{children}</PublishChoiceContext.Provider>;
}

/** The Visibility choice, or null outside a stepper that has one. */
export function usePublishChoice(): PublishChoiceValue | null {
  return useContext(PublishChoiceContext);
}
