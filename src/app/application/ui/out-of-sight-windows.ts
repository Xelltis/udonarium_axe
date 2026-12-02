import { effect, EnvironmentInjector, Injector, untracked } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { GameObject } from '@axe/core/sync/game-object';
import { isInStore } from '@axe/core/sync/object-store';

/**
 * Whether a window about a thing may open on this seat: the thing is still in the room, and this
 * seat may know of it however the master may have put it out of sight.
 */
export function mayOpenWindowAbout(about: GameObject, injector: Injector): boolean {
  return isInStore(about) && untracked(() => injector.get(ConcealmentService).isKnownHere(about));
}

/**
 * Withdraws a window, a panel or a sheet from the bottom, once this seat may no longer know of
 * something it is about, and tells the reader that a window went, without saying what it showed.
 *
 * What it is about is read as a signal, so content that comes to show something else is watched for
 * that instead. Coming back into sight opens nothing again: the reader opens it again as they would
 * have to begin with. Answers what stops the watch, which the window calls as its content goes.
 */
export function withdrawWhenOutOfSight(
  injector: Injector,
  about: () => readonly GameObject[],
  withdraw: () => void
): () => void {
  const watch = effect(
    () => {
      const things = about();
      if (things.length === 0) return;
      const concealment = injector.get(ConcealmentService);
      if (things.every((thing) => concealment.isKnownHere(thing))) return;
      untracked(() => {
        withdraw();
        injector.get(SnackbarService).show(injector.get(TRANSLATE_FN)('common.panel.closedOutOfSight'));
      });
    },
    { injector: injector.get(EnvironmentInjector), manualCleanup: true }
  );
  return () => watch.destroy();
}
