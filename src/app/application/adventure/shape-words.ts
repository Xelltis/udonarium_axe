import type { TranslateFn } from '@axe/application/i18n/translate.token';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import type { CreatureSize, Spell, SummonAsked } from '@axe/domain/rules5e/rules-data';

const GROUP = 'feature.dungeonRun.rules.shape';

/** What a shape is told with that is named elsewhere: kinds of creature, and sizes. */
export interface ShapeNames {
  readonly kinds: (kinds: readonly CreatureType[]) => string;
  readonly size: (size: CreatureSize) => string;
}

/**
 * What a spell that turns somebody into a shape does, line by line: what shape that may be, whose hit points one has in
 * it, what of its own one keeps, what one may not do in it, and how it ends or goes on.
 */
export function shapeWords(t: TranslateFn, { shape: asked, outlasts }: Spell, names: ShapeNames): string[] {
  const said = (key: string, params: Record<string, unknown> = {}): string => t(`${GROUP}.${key}`, params);
  if (!asked) return [];
  const { kinds, never, most, maxSize, things, living, spares, hp, temp, endsBare, keeps, mind, picked } = asked;
  const { again, quits, legendary, mute, wears, noFly, noSwim, seen } = asked;
  if (things) return [said('thing'), said('thingHp'), ...(outlasts ? [said('outlasts')] : [])];
  const cr = typeof most === 'number' ? said('crUpTo', { cr: most }) : said(most === 'own' ? 'crOwn' : 'crCaster');
  return [
    said('into', { what: kinds ? names.kinds(kinds) : said('creature'), cr }),
    maxSize ? said('maxSize', { size: names.size(maxSize) }) : '',
    never ? said('never', { kinds: names.kinds(never) }) : '',
    seen ? said('seen') : '',
    noFly && noSwim ? said('landOnly') : noFly ? said('noFly') : noSwim ? said('noSwim') : '',
    temp === 'form'
      ? said(endsBare ? 'tempEnds' : 'temp')
      : temp === 'level'
        ? said('tempLevel')
        : hp === 'own'
          ? said('ownHp')
          : hp === 'level'
            ? said('hpLevel')
            : picked
              ? said('hp')
              : '',
    keeps === 'features' ? said('features') : keeps === 'spells' ? said('spells') : mind && picked ? said('mind') : '',
    mute || (picked && kinds) ? said(mind && keeps === 'kind' ? 'casts' : 'mute') : '',
    legendary ? said('legendary') : '',
    wears ? said(wears === 'merged' ? 'wearsOrMerges' : 'wears') : '',
    again ? said('again') : '',
    quits ? said('quits') : '',
    spares?.includes('shapechanger') || living ? said(spares ? 'sparesChanger' : 'living') : '',
    outlasts ? said('outlasts') : '',
  ].filter((one) => one !== '');
}

/** What a creature a spell makes out of a thing is, and for how long it is its caster's to command. */
export function outOfThingWords(t: TranslateFn, { ways, maxSize }: SummonAsked, names: ShapeNames): string[] {
  const said = (key: string, params: Record<string, unknown> = {}): string => t(`${GROUP}.${key}`, params);
  return [said('outOfThing', { cr: ways[0].cr ?? 0, size: names.size(maxSize ?? 'large') }), said('outOfThingStays')];
}
