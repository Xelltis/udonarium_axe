import {
  ApplicationRef,
  enableProdMode,
  ɵChangeDetectionScheduler as ChangeDetectionScheduler,
  Provider,
} from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { AppComponent } from '@axe/app.component';
import { APP_INITIALIZERS, APP_PROVIDERS } from '@axe/composition/app-providers';
import { watchUncaughtFaults } from '@axe/core/logging/fault-log';
import { Logger } from '@axe/core/logging/logger';
import { setNetworkTick } from '@axe/core/network/network-messaging';
import { wipeBrowserDataIfRequested } from '@axe/core/storage/browser-data-wipe';
import { asksToWatch } from '@axe/domain/replay/watch/watch-link';
import { tellLoadingFailed } from '@axe/infrastructure/ui/loading-screen';
import { environment } from '@env/environment';

if (environment.production) {
  enableProdMode();
}

watchUncaughtFaults();

/**
 * Has the screen checked again after what arrives from the network, which changes objects outside
 * anything Angular listens to.
 *
 * `ɵChangeDetectionScheduler` is private to Angular, and so is the `0` handed to it, which is
 * `NotificationSource.MarkAncestorsForTraversal`: a check asked for and run a moment later, the
 * arrivals before it runs sharing the one check. The public `ApplicationRef.tick()` checks at once,
 * for every arrival, so it is no replacement. This is the only place the app reaches for it; see
 * that the token and the number still mean this whenever Angular is upgraded.
 */
function checkAfterNetworkArrivals(appRef: ApplicationRef): void {
  const scheduler = appRef.injector.get(ChangeDetectionScheduler);
  setNetworkTick(() => scheduler.notify(0));
}

/**
 * Whether the page was opened to show a replay, which starts none of the app: no room, nothing read or kept in this
 * browser, and no table for the replay to come in the way of. An address changed from one to the other opens the page
 * anew, as neither can turn into the other.
 */
const isWatching = asksToWatch(location.hash);
window.addEventListener('hashchange', () => {
  if (asksToWatch(location.hash) !== isWatching || isWatching) location.reload();
});

/** The rest of what the app is started with, sent for before this file does anything else. */
const besideMain = isWatching ? null : import('@axe/composition/beside-main');

function bootstrap(beside: Provider[]): Promise<void> {
  return bootstrapApplication(AppComponent, {
    providers: [...APP_PROVIDERS, ...beside, ...APP_INITIALIZERS],
  }).then(checkAfterNetworkArrivals);
}

// Starts the app once whatever the page before asked to be wiped from this browser is gone, and the
// rest of it has come.
void wipeBrowserDataIfRequested()
  .catch((err) => Logger.error('[Bootstrap] failed to wipe the browser data', err))
  .then(async () => {
    const beside = await besideMain;
    if (beside) await bootstrap(beside.BESIDE_MAIN_PROVIDERS);
    else await (await import('@axe/composition/watch-main')).showWatchPage();
  })
  .catch((err) => {
    Logger.error('[Bootstrap] failed to bootstrap application', err);
    tellLoadingFailed();
  });
