import { SeatView } from '@axe/domain/tabletop/seat-view';

const ICONS: Readonly<Record<SeatView, string>> = {
  perspective: 'view_in_ar',
  flat: 'grid_view',
  tabletop: 'tablet',
};

/** The mark of a way of looking at the table, worn by whatever opens the choice of one. */
export function seatViewIcon(seen: { readonly view: SeatView; readonly isometric: boolean }): string {
  return seen.isometric ? 'layers' : ICONS[seen.view];
}
