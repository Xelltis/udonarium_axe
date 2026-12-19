import { inject, Injector, Provider } from '@angular/core';
import { ReloadNoticeService } from '@axe/application/ui/reload-notice.service';
import { SELECTION_MENU_GROUPS } from '@axe/application/ui/selection-menu-groups';

/**
 * Hands the menu of a selection what builds its groups for how the pieces among it are shown and
 * handled, what state they are in, and who sees and owns them, which only the feature that builds a
 * piece's menu knows. It is fetched apart from the code the page starts with, and a fetch that fails
 * after a release asks the reader to reload; the notice is looked up only then, as the overlays' is.
 */
export const SELECTION_MENU_GROUPS_PROVIDER: Provider = {
  provide: SELECTION_MENU_GROUPS,
  useFactory: () => {
    const injector = inject(Injector);
    return () =>
      injector
        .get(ReloadNoticeService)
        .noticingFailure(() =>
          import('@axe/features/character/game-character/piece-selection-groups.service').then((m) =>
            injector.get(m.PieceSelectionGroupsService)
          )
        )();
  },
};
