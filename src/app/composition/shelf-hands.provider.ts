import { inject, Injector, Provider } from '@angular/core';
import { SHELF_HANDS } from '@axe/application/shelf/shelf-hands';
import { ReloadNoticeService } from '@axe/application/ui/reload-notice.service';

/**
 * Hands the menus of things on the table and the keys what puts things on this browser's shelf and copies
 * them. It is fetched apart from the code the page starts with, and a fetch that fails after a release asks
 * the reader to reload; the notice is looked up only then, as the overlays' is.
 */
export const SHELF_HANDS_PROVIDER: Provider = {
  provide: SHELF_HANDS,
  useFactory: () => {
    const injector = inject(Injector);
    return () =>
      injector
        .get(ReloadNoticeService)
        .noticingFailure(() =>
          import('@axe/features/shelf/shelf-hands.service').then((m) => injector.get(m.ShelfHandsService))
        )();
  },
};
