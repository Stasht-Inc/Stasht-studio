import { useEffect, useRef } from 'react';
import { useSyncProgress } from '../contexts/SyncProgressContext';
import { catalogueAPI, type CatalogueOverview, type CatalogueSource } from '../services/catalogueAPI';
import { CATALOGUE_SYNC_FINISHED_EVENT, CATALOGUE_SYNC_STARTED_EVENT } from './connectors/websiteCatalogue';

const SERVICE_ID = 'website-catalogue';
const SERVICE_TYPE = 'catalogue'; // Sidebar: "Importing {host} (n%)", and View catalogue when it's done
const IDLE_MS = 60_000; // no import running
const ACTIVE_MS = 10_000; // an import is running (or was just announced)
const ANNOUNCED_MS = 2 * 60_000; // after Connect / Sync now, check every 10 s for this long even before the import shows
const CONFIRM_END_MS = 3_000; // an import just ended without a success time: look once more after this
const SUCCESS_SLACK_MS = 2_000; // the engine writes last_sync_at and last_success_at at the end of a run, a moment apart

/** The run that just ended succeeded: last_success_at is at or after last_sync_at (both ISO strings from the API). */
function finishedWithSuccess(source: CatalogueSource): boolean {
  if (!source.last_success_at) return false;
  const success = Date.parse(source.last_success_at);
  if (Number.isNaN(success)) return false;
  if (!source.last_sync_at) return true; // no run time to compare with: trust the success time
  const run = Date.parse(source.last_sync_at);
  return Number.isNaN(run) || success >= run - SUCCESS_SLACK_MS;
}

/**
 * Shows the Website Catalogue's import in the sidebar's sync bar (SyncProgressContext), wherever the user is in
 * Studio. Mounted once in App.tsx; `enabled` only for a signed-in user in the personal view (the catalogue is a
 * personal-account connector). It asks GET /website-catalogue on start, every 60 s while a website is connected,
 * every 10 s while an import runs, and at once when the connect or Sync now flows announce a sync
 * (CATALOGUE_SYNC_STARTED_EVENT), then every 10 s for 2 minutes.
 *
 * It never takes the bar from another service's sync (Google Photos, Dropbox, …) that is running or showing its
 * failure: it waits and tries again at the next check. A finished import of another service is replaced.
 */
export function CatalogueSyncWatcher({ enabled }: { enabled: boolean }) {
  // The context's functions are new on every render, so the checks read the latest ones from a ref.
  const syncContext = useSyncProgress();
  const contextRef = useRef(syncContext);
  contextRef.current = syncContext;

  useEffect(() => {
    if (!enabled) return undefined;

    let cancelled = false;
    let timer: number | undefined;
    let inFlight = false;
    let checkAgainAfter = false; // an announcement arrived while a check was in flight
    let importing = false; // the last answer had an import running
    let announcedUntil = 0;
    let confirmingEnd = false; // our import ended without a success time yet: one quick re-check before failing
    // No routine checks outside the pilot (not_available) or while no website is connected; an announcement
    // (Connect, Sync now) is still answered, with its 2-minute fast window.
    let unavailable = false;
    let waitingForVisible = false; // a check was skipped because the tab was hidden

    const ownsRunningBar = () => {
      const current = contextRef.current.syncProgress;
      return current?.serviceId === SERVICE_ID && current.status === 'syncing';
    };

    const apply = (overview: CatalogueOverview) => {
      const { syncProgress, startSync, updateProgress, completeSync, failSync, clearSync } = contextRef.current;
      const source = overview.source;
      const running = source?.sync ?? null;
      importing = running !== null;
      const wasConfirming = confirmingEnd;
      confirmingEnd = false;
      const ours = syncProgress?.serviceId === SERVICE_ID;
      const oursRunning = ours && syncProgress?.status === 'syncing';

      if (running && source) {
        // Another service's sync is running or showing its failure: leave its bar alone and wait.
        if (syncProgress && !ours && syncProgress.status !== 'completed') return;
        if (!oursRunning) startSync(SERVICE_ID, source.host, SERVICE_TYPE);
        // No percentage from the API (starting, a total not known yet, an unknown phase): keep the last known
        // number (or 0) for the context and mark the bar indeterminate, so the sidebar shows no number.
        const previous = oursRunning && syncProgress ? syncProgress.progress : 0;
        updateProgress(Math.round(running.percent ?? previous), running.label, running.percent === null);
        return;
      }

      if (!oursRunning) return; // nothing of ours on the bar
      if (!source || source.status === 'paused' || source.status === 'plan_required') {
        clearSync(); // disconnected or paused while importing: nothing to report
      } else if (source.status === 'active') {
        // A failed run keeps the source active but does not move last_success_at: only a run that succeeded
        // (last_success_at written with last_sync_at at its end) is "done".
        // The engine marks the run finished a moment before it writes those times, so a first "not yet" is
        // checked again in a few seconds before the bar says the import didn't finish.
        if (finishedWithSuccess(source)) {
          completeSync(source.item_count);
          window.dispatchEvent(new CustomEvent(CATALOGUE_SYNC_FINISHED_EVENT));
        }
        else if (!wasConfirming) confirmingEnd = true;
        else failSync("The import didn't finish. We'll try again tonight.");
      } else {
        // blocked / needs attention / unverified: the import stopped; the card and Manage say why.
        failSync(source.message || "We couldn't finish importing your catalogue.");
      }
    };

    const schedule = () => {
      if (cancelled) return;
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
      const announced = Date.now() < announcedUntil;
      if (confirmingEnd) {
        timer = window.setTimeout(check, CONFIRM_END_MS);
        return;
      }
      if (unavailable && !importing && !announced) return;
      // Background tab: no routine checks until it's visible again (an announced sync keeps its fast window).
      // Tabs left open all day kept the server's CPU above its AWS baseline (4 Dec 2026).
      if (document.hidden && !announced) {
        waitingForVisible = true;
        return;
      }
      timer = window.setTimeout(check, importing || announced ? ACTIVE_MS : IDLE_MS);
    };

    const check = async () => {
      timer = undefined;
      waitingForVisible = false;
      inFlight = true;
      const res = await catalogueAPI.getOverview();
      inFlight = false;
      if (cancelled) return;
      if (res.ok && res.data) {
        unavailable = res.data.reason === 'not_available' || res.data.source == null;
        apply(res.data);
      }
      if (checkAgainAfter) {
        checkAgainAfter = false;
        void check();
        return;
      }
      schedule();
    };

    const onAnnounced = () => {
      announcedUntil = Date.now() + ANNOUNCED_MS;
      if (inFlight) {
        checkAgainAfter = true;
        return;
      }
      if (timer !== undefined) window.clearTimeout(timer);
      void check();
    };

    const onVisibility = () => {
      if (document.hidden) {
        // Hidden: drop the routine check that's waiting (an announced sync or an end check keeps going).
        if (timer !== undefined && !confirmingEnd && Date.now() >= announcedUntil) {
          window.clearTimeout(timer);
          timer = undefined;
          waitingForVisible = true;
        }
        return;
      }
      if (!waitingForVisible || inFlight || timer !== undefined) return;
      waitingForVisible = false;
      void check();
    };

    window.addEventListener(CATALOGUE_SYNC_STARTED_EVENT, onAnnounced);
    document.addEventListener('visibilitychange', onVisibility);
    void check();

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener(CATALOGUE_SYNC_STARTED_EVENT, onAnnounced);
      document.removeEventListener('visibilitychange', onVisibility);
      // Signed out or switched to a property: a bar that would no longer be updated must not stay behind.
      if (ownsRunningBar()) contextRef.current.clearSync();
    };
  }, [enabled]);

  return null;
}
