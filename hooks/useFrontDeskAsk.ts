import { useCallback, useEffect, useRef } from 'react';
import { getApiBaseUrl } from '../utils/authUtils';

/**
 * Ask us… on a published campaign (Storeel) page (Chris, 9 Dec 2026; plan decision 3): when the payload names the owner's
 * Front Desk (front_desk.widget_id), the page loads that widget with the same loader merchants paste — Studio's own
 * /widget-loader.js — marked data-surface="storeel" so it shows on this page. It is removed again on unmount. `ask`
 * hands a product to it (window.StashtFrontDesk.ask), waiting for the loader if a tap comes first. One 'view' event per
 * page load counts the product cards shown (contract G). Pass widgetId null to do nothing at all.
 */
const WAIT_MS = 300;
const WAIT_TRIES = 50; // 15 s

interface StashtFrontDeskApi {
  ask: (options: { id: number; name: string; surface?: string; widget?: string }) => boolean;
}
type WithFrontDesk = Window & { StashtFrontDesk?: StashtFrontDeskApi; __stashtFrontDesk?: { widgetId: string }[] };

export function loaderUrl(origin: string): string {
  return `${origin}/widget-loader.js`;
}

export default function useFrontDeskAsk(widgetId: string | null, viewIds: number[]): (product: { id: number; name: string }) => void {
  const waitTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!widgetId || typeof document === 'undefined') return undefined;
    const script = document.createElement('script');
    script.src = loaderUrl(window.location.origin);
    script.async = true;
    script.setAttribute('data-widget-id', widgetId);
    script.setAttribute('data-surface', 'storeel');
    script.setAttribute('data-stasht-ask', '1');
    document.body.appendChild(script);
    return () => {
      if (waitTimer.current !== null) window.clearTimeout(waitTimer.current);
      waitTimer.current = null;
      script.remove();
      document.getElementById(`stasht-widget-${widgetId}`)?.remove();
      document.getElementById(`stasht-widget-${widgetId}-shade`)?.remove();
      const w = window as WithFrontDesk;
      if (Array.isArray(w.__stashtFrontDesk)) w.__stashtFrontDesk = w.__stashtFrontDesk.filter((x) => x.widgetId !== widgetId);
    };
  }, [widgetId]);

  // One 'view' per page load (and per widget): the product cards this page shows.
  const viewKey = widgetId && viewIds.length ? `${widgetId}:${viewIds.join(',')}` : '';
  const sentView = useRef('');
  useEffect(() => {
    if (!viewKey || !widgetId || sentView.current === viewKey) return;
    sentView.current = viewKey;
    fetch(`${getApiBaseUrl()}/widgets/${encodeURIComponent(widgetId)}/ask-events`, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ event: 'view', surface: 'storeel', product_ids: viewIds.slice(0, 50) }),
    }).catch(() => { /* not counted */ });
    // viewKey carries viewIds
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewKey, widgetId]);

  return useCallback((product: { id: number; name: string }) => {
    if (!widgetId) return;
    if (waitTimer.current !== null) window.clearTimeout(waitTimer.current); // the latest tap wins while waiting
    let tries = 0;
    const attempt = () => {
      waitTimer.current = null;
      const api = (window as WithFrontDesk).StashtFrontDesk;
      const sent = !!api && typeof api.ask === 'function' && api.ask({ id: product.id, name: product.name, surface: 'storeel', widget: widgetId }) === true;
      if (!sent && ++tries < WAIT_TRIES) waitTimer.current = window.setTimeout(attempt, WAIT_MS);
    };
    attempt();
  }, [widgetId]);
}
