import { Injector } from '@angular/core';
import { LOAD_FAILURE_NOTICE } from '@axe/application/ui/overlay-components';
import type { buildTextNoteContextMenuModel } from '@axe/features/tabletop/text-note/text-note-context-menu';

/** What builds the menu a shared note opens on a right click. */
export type BuildTextNoteMenu = typeof buildTextNoteContextMenuModel;

/** What builds a shared note's menu, once fetched. */
let fetchedBuild: BuildTextNoteMenu | null = null;
let fetchingBuild: Promise<BuildTextNoteMenu> | null = null;

/** Fetches the code that builds a shared note's menu, once for the app, and again where it failed. */
function fetchBuild(): Promise<BuildTextNoteMenu> {
  fetchingBuild ??= import('@axe/features/tabletop/text-note/text-note-context-menu').then(
    (m) => (fetchedBuild = m.buildTextNoteContextMenuModel),
    (error: unknown) => {
      fetchingBuild = null;
      throw error;
    }
  );
  return fetchingBuild;
}

/** Fetches what builds a shared note's menu ahead of the first right click, as the table has it once the app has started. */
export function fetchTextNoteMenuAhead(): Promise<void> {
  return fetchBuild().then(
    () => undefined,
    () => undefined
  );
}

/**
 * Hands `open` what builds a shared note's menu: at once where it has been fetched, and otherwise once it
 * has been, the first time it is wanted where it was not fetched ahead. Where it cannot be, the seat is
 * told to load the page again, and the next right click tries again.
 */
export function withTextNoteMenu(injector: Injector, open: (build: BuildTextNoteMenu) => void): void {
  if (fetchedBuild) {
    open(fetchedBuild);
    return;
  }
  fetchBuild().then(open, () => injector.get(LOAD_FAILURE_NOTICE)());
}
