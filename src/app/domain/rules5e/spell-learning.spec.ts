import { RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import {
  cantripsOf,
  CASTER_ROLES,
  firstRanked,
  highestSlotOf,
  learntSpells,
  rankingOf,
  readyCountOf,
  slotsOf,
} from '@axe/domain/rules5e/spell-learning';
import { rulesShelf } from '@axe/testing/rules5e-fights';

const LEVELS = Array.from({ length: 20 }, (_, at) => at + 1);

describe('the spell slots and the spells a caster has by its level', () => {
  it('gives each its slots by the table of its calling', () => {
    expect(slotsOf('wizard', 1, '5.2.1')).toEqual({ '1': 2 });
    expect(slotsOf('cleric', 20, '5.1')).toEqual({
      '1': 4,
      '2': 3,
      '3': 3,
      '4': 3,
      '5': 3,
      '6': 2,
      '7': 2,
      '8': 1,
      '9': 1,
    });
    expect(slotsOf('paladin', 1, '5.2.1')).toEqual({ '1': 2 });
    expect([slotsOf('ranger', 1, '5.1'), slotsOf('ranger', 2, '5.1')]).toEqual([{}, { '1': 2 }]);
    expect(slotsOf('paladin', 20, '5.1')).toEqual({ '1': 4, '2': 3, '3': 3, '4': 3, '5': 2 });
    expect([1, 2, 3, 11, 17].map((level) => slotsOf('warlock', level, '5.2.1'))).toEqual([
      { '1': 1 },
      { '1': 2 },
      { '2': 2 },
      { '5': 3 },
      { '5': 4 },
    ]);
    expect([1, 5, 9, 17].map((level) => highestSlotOf('sorcerer', level, '5.2.1'))).toEqual([1, 3, 5, 9]);
  });

  it('knows more cantrips at the fourth and the tenth level, and the half casters none', () => {
    expect([1, 4, 10].map((level) => cantripsOf('wizard', level))).toEqual([3, 4, 5]);
    expect([1, 4, 10].map((level) => cantripsOf('sorcerer', level))).toEqual([4, 5, 6]);
    expect([cantripsOf('paladin', 20), cantripsOf('ranger', 20)]).toEqual([0, 0]);
  });

  it('has as many spells ready as the table says, or as its ability and level do where the edition has none', () => {
    expect([1, 5, 20].map((level) => readyCountOf('cleric', level, '5.2.1', 0))).toEqual([4, 9, 22]);
    expect([1, 5, 20].map((level) => readyCountOf('cleric', level, '5.1', 3))).toEqual([4, 8, 23]);
    expect([1, 2, 9].map((level) => readyCountOf('paladin', level, '5.1', 2))).toEqual([0, 3, 6]);
    expect(readyCountOf('druid', 1, '5.1', -1)).toBe(1);
    expect([1, 20].map((level) => readyCountOf('bard', level, '5.1', 5))).toEqual([4, 22]);
  });

  it('puts things in the same order wherever they are chosen from', () => {
    const rank = rankingOf('k2x9');
    const all = ['a', 'b', 'c', 'd', 'e'];
    const first = firstRanked(all, rank, (one) => one)!;
    expect(
      firstRanked(
        all.filter((one) => one !== 'c' || first === 'c'),
        rank,
        (one) => one
      )
    ).toBe(first);
    expect(firstRanked([], rank, (one: string) => one)).toBeUndefined();
  });
});

describe.each(RULES_EDITIONS)('the spells each caster chooses, %s', (edition) => {
  const { spells, spellOf } = rulesShelf(edition);

  it.each(CASTER_ROLES)('%s chooses as many as it may of its own list, within its slots', (role) => {
    for (const seed of ['a', 'k2x9']) {
      for (const level of LEVELS) {
        const mods = LEVELS.map(() => 3);
        const chosen = learntSpells({ role, level, edition, mods, spells, seed, given: [] });
        const tag = `${seed} ${level}`;
        expect(new Set(chosen.map(({ spell }) => spell)).size, tag).toBe(chosen.length);
        expect(
          chosen.filter(({ level: at }) => at === 0),
          tag
        ).toHaveLength(cantripsOf(role, level));
        const top = highestSlotOf(role, level, edition);
        const own = chosen.filter((one) => one.level > 0 && !one.isOnlyFree);
        expect(own.length, tag).toBe(readyCountOf(role, level, edition, 3));
        for (const one of chosen) {
          expect(spellOf(one.spell)?.classes, `${tag} ${one.spell}`).toContain(role);
          expect(spellOf(one.spell)?.level, `${tag} ${one.spell}`).toBe(one.level);
          if (!one.isOnlyFree) expect(one.level, `${tag} ${one.spell}`).toBeLessThanOrEqual(top);
        }
      }
    }
  });

  it('gives a warlock one spell of each level from the sixth on, to cast once without a slot', () => {
    const arcana = (level: number) =>
      learntSpells({ role: 'warlock', level, edition, mods: LEVELS.map(() => 3), spells, seed: 'a', given: [] })
        .filter(({ isOnlyFree }) => isOnlyFree)
        .map(({ level: at }) => at);
    expect([10, 11, 13, 15, 17, 20].map(arcana)).toEqual([[], [6], [6, 7], [6, 7, 8], [6, 7, 8, 9], [6, 7, 8, 9]]);
  });

  it('does not choose again what it was given, and keeps what it chose as it grows', () => {
    const given = [{ spell: 'cure-wounds', level: 1, isExtra: true }];
    const at = (level: number) =>
      learntSpells({ role: 'cleric', level, edition, mods: LEVELS.map(() => 3), spells, seed: 'zz', given });
    for (const level of LEVELS.slice(1)) {
      const before = at(level - 1).map(({ spell }) => spell);
      const now = at(level).map(({ spell }) => spell);
      expect(now).not.toContain('cure-wounds');
      expect(now, `${level}`).toEqual(expect.arrayContaining(before));
    }
  });
});
