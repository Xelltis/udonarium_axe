import { TestBed } from '@angular/core/testing';
import { SeatViewPreferenceService } from '@axe/application/ui/seat-view-preference.service';
import { followingRecommendation, SEAT_VIEWS, SeatView, settingFine } from '@axe/domain/tabletop/seat-view';
import { TabletopDisplayOwn } from '@axe/domain/tabletop/tabletop-display';
import { TopDownLook } from '@axe/domain/tabletop/top-down-look';

/** Has this seat look at every table one way, `isometric` being along it, or as each recommends for `auto`. */
export function lookBy(view: SeatView | 'isometric' | 'auto'): void {
  TestBed.inject(SeatViewPreferenceService).update((choice) => {
    if (view === 'auto') return followingRecommendation(choice);
    const along = view === 'isometric' || view === 'perspective';
    const chosen = { ...choice, chosen: along ? 'perspective' : view, whereFlat: null } as const;
    return along ? settingFine(chosen, 'perspective', { isometric: view === 'isometric' }) : chosen;
  });
}

/** Sets how this screen draws and reaches a flat table, whichever way the seat looks at it. */
export function setSeatDisplay(display: TabletopDisplayOwn): void {
  TestBed.inject(SeatViewPreferenceService).update((choice) =>
    SEAT_VIEWS.reduce((held, view) => settingFine(held, view, {}, display), choice)
  );
}

/** Sets how this seat is shown a table from straight above, whichever way it looks straight down. */
export function setSeatLook(look: TopDownLook): void {
  TestBed.inject(SeatViewPreferenceService).update((choice) =>
    settingFine(settingFine(choice, 'flat', { look }), 'tabletop', { look })
  );
}
