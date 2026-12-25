import { readFileSync } from 'node:fs';

import { CREATURE_TYPES } from '@axe/domain/rules5e/creature-types';
import { isAbility, isConditionName, isDamageKind } from '@axe/domain/rules5e/rules-data';
import { isSkill } from '@axe/domain/rules5e/skills';
import { wayHeadOf } from '@axe/features/dungeon-run/turn-hand-band/way-heads';
import { APP_LANGUAGES } from '@axe/testing/app-words';
import { rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;
const LANGUAGES = APP_LANGUAGES;

const isKindOfCreature = (way: string): boolean => CREATURE_TYPES.some((one) => one === way);

/** Whether a way is told by what it is of: goods made, a kind of damage, or how wide it is (see `wayOfThing`). */
const isOfThing = (way: string): boolean => /^(creation-(?!else)|wish-resist-|growth-)/.test(way);

/** What tells the ways that go by a name of the rules, whose words are those of that. */
const NAMED = [isAbility, isConditionName, isDamageKind, isSkill, isKindOfCreature, isOfThing];

/** The words of the band a turn is taken with, in a language. */
function handWords(language: string): { way: Record<string, string>; wayHeads: Record<string, string> } {
  return JSON.parse(readFileSync(`src/assets/i18n/${language}.json`, 'utf8')).feature.dungeonRun.hand;
}

describe('what the ways a spell may be cast are a choice of', () => {
  it('is told of every spell with more than one way, in every language, and each way by a name', () => {
    const missing = LANGUAGES.flatMap((language) => {
      const { way, wayHeads } = handWords(language);
      return EDITIONS.flatMap((edition) =>
        rulesShelf(edition).spells.flatMap(({ id, ways = [] }) => {
          const ids = ways.map((one) => one.id);
          const head = wayHeadOf(ids);
          const unnamed = ids.filter((one) => !NAMED.some((isNamed) => isNamed(one)) && !way[one]);
          const unheaded = ids.length > 1 && !(head && wayHeads[head]) ? ['no head'] : [];
          return [...unheaded, ...unnamed].map((one) => `${language} ${edition} ${id}: ${one}`);
        })
      );
    });
    expect(missing).toEqual([]);
  });

  it('goes by what the most of them belong to, and of several such by the one with the fewest others', () => {
    expect(wayHeadOf(['object', 'laid'])).toBe('source');
    expect(wayHeadOf([undefined, 'thin', 'thick', 'str'])).toBe('thickness');
    expect([wayHeadOf(['str', 'dex']), wayHeadOf(['str', 'dex', 'attacks'])]).toEqual(['ability', 'curse']);
    expect([wayHeadOf(['acid', 'fire']), wayHeadOf(['weapon', 'radiant'])]).toEqual(['kind', 'damage']);
  });

  it('is nothing where it knows none of them', () => {
    expect(wayHeadOf([undefined, 'nothing'])).toBeNull();
    expect(wayHeadOf([])).toBeNull();
  });
});
