import { Injector, Type } from '@angular/core';
import { FaintConcealedService } from '@axe/application/tabletop/faint-concealed.service';
import { LOAD_FAILURE_NOTICE } from '@axe/application/ui/overlay-components';
import type { FaintPressEntry, FaintPressService } from '@axe/features/tabletop/board-switch/faint-press.service';

/** The class that takes presses on a thing drawn faint, once fetched. */
let fetchedPresses: Type<FaintPressService> | null = null;
let fetchingPresses: Promise<Type<FaintPressService>> | null = null;

/** Fetches the code that takes presses on a thing drawn faint, once for the app, and again where it failed. */
function fetchPresses(): Promise<Type<FaintPressService>> {
  fetchingPresses ??= import('@axe/features/tabletop/board-switch/faint-press.service').then(
    (m) => (fetchedPresses = m.FaintPressService),
    (error: unknown) => {
      fetchingPresses = null;
      throw error;
    }
  );
  return fetchingPresses;
}

/** Fetches what takes presses on a thing drawn faint ahead of the first, as the table has it once the app has started. */
export function fetchFaintPressAhead(): Promise<void> {
  return fetchPresses().then(
    () => undefined,
    () => undefined
  );
}

/**
 * How the table hands on a click and a right click on a thing this seat draws faint where it stood, or
 * nothing for one it does not. What they do is `FaintPressService.entryOf`'s, which is fetched the first
 * time it is wanted where it was not fetched ahead; where it cannot be, the seat is told to load the
 * page again, and the next press tries again.
 */
export function faintPressEntryOf(identifier: string, injector: Injector): FaintPressEntry | undefined {
  if (!injector.get(FaintConcealedService).isFaint(identifier)) return undefined;
  const hand = (take: (entry: FaintPressEntry) => void): void => {
    if (fetchedPresses) {
      const entry = injector.get(fetchedPresses).entryOf(identifier);
      if (entry) take(entry);
      return;
    }
    fetchPresses().then(
      (presses) => {
        const entry = injector.get(presses).entryOf(identifier);
        if (entry) take(entry);
      },
      () => injector.get(LOAD_FAILURE_NOTICE)()
    );
  };
  return {
    element: null,
    openMenu: () => hand((entry) => entry.openMenu()),
    press: (event) => hand((entry) => entry.press(event)),
  };
}
