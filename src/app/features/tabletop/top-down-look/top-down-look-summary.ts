import { TranslateFn } from '@axe/application/i18n/translate.token';
import { joinList } from '@axe/core/util/join-list';
import { TOP_DOWN_LOOK_KEYS, TopDownLook } from '@axe/domain/tabletop/top-down-look';

/**
 * A look named in a line of text, in the reader's language: the short names of the choices it takes
 * as one phrase, or the words for a look that takes none of them.
 */
export function summarizeTopDownLook(look: TopDownLook, t: TranslateFn, lang: string): string {
  const taken = TOP_DOWN_LOOK_KEYS.filter((key) => look[key]);
  if (taken.length === 0) return t('feature.tabletop.topDownLook.plain');
  return joinList(
    taken.map((key) => t(`feature.tabletop.topDownLook.short_${key}`)),
    lang
  );
}
