// utils/widgetAiBar.ts — when Studio's website chat AI bar shows, and which button it offers.
// Pure (no React) so tests/leads/widgetAiBar.test.mjs can run it under node.

export interface WidgetAiBarState {
  ai_enabled: boolean;
  handled_by: { user_id: number; name: string; is_me: boolean } | null;
  handoff_waiting?: boolean;
}

export type WidgetAiBarAction = 'take-over' | 'hand-back' | 'join' | null;

/**
 * Whether the bar shows (permissions/archive checks are the caller's): the AI is on, a context flow is waiting for the
 * team, or a teammate is handling the chat. The last one is so the owner can Join with the AI off too (Chris 17 Dec 2026).
 */
export function widgetAiBarVisible(state: WidgetAiBarState | null | undefined): boolean {
  if (!state) return false;
  return !!state.ai_enabled || state.handoff_waiting === true || (!!state.handled_by && !state.handled_by.is_me);
}

/**
 * The bar's button: "Take over" while the AI answers, "Hand back to Chip" when you handle it (or a flow waits),
 * "Join" when a teammate handles it (Chris 17 Dec 2026), none when the customer last wrote by text or email.
 */
export function widgetAiBarAction(state: WidgetAiBarState, offChat = false): WidgetAiBarAction {
  const handler = state.handled_by;
  if (!handler) {
    if (offChat) return null;
    return state.handoff_waiting ? 'hand-back' : 'take-over';
  }
  return handler.is_me ? 'hand-back' : 'join';
}
