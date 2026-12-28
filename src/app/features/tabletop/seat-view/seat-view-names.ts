import { TranslateFn } from '@axe/application/i18n/translate.token';
import { joinList } from '@axe/core/util/join-list';
import { SeatView } from '@axe/domain/tabletop/seat-view';
import { TOP_DOWN_LOOK_KEYS, TopDownLook } from '@axe/domain/tabletop/top-down-look';

/** The translation key of what a way of looking at the table is called in a line of text. */
export function seatViewNameKey(seen: { readonly view: SeatView; readonly isometric: boolean }): string {
  return `feature.tabletop.seatView.name_${seen.isometric ? 'isometric' : seen.view}`;
}

/**
 * A look from straight above named in a line of text, in the reader's language: the short names of the
 * choices it takes as one phrase, or the words for a look that takes none of them.
 */
export function summarizeTopDownLook(look: TopDownLook, t: TranslateFn, lang: string): string {
  const taken = TOP_DOWN_LOOK_KEYS.filter((key) => look[key]);
  if (taken.length === 0) return t('feature.tabletop.seatView.lookPlain');
  return joinList(
    taken.map((key) => t(`feature.tabletop.seatView.lookShort_${key}`)),
    lang
  );
}
