import { RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import {
  cantripsOf,
  firstRanked,
  highestSlotOf,
  rankingOf,
  readyCountOf,
  readyingOf,
  slotsOf,
  type SpellReady,
} from '@axe/domain/rules5e/spell-learning';
import { rulesShelf } from '@axe/testing/rules5e-fights';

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

describe.each(RULES_EDITIONS)('the cures a caster may have ready in place of others, %s', (edition) => {
  const { spells } = rulesShelf(edition);

  it('may ready the cures of its own list it has slots for and lacks, but for those whose spells are learnt for good', () => {
    const chosen: SpellReady[] = [{ spell: 'bless', level: 1 }];
    const cures = (role: Parameters<typeof readyingOf>[0]['role'], level: number, book?: string[]) =>
      readyingOf({ role, level, edition, spells }, chosen, book)?.cures;
    const at = (level: number) => cures('cleric', level)!;
    expect(at(4)).toContain('lesser-restoration');
    expect(at(4)).not.toContain('remove-curse');
    expect(at(5)).toContain('remove-curse');
    expect(at(5)).not.toContain('greater-restoration');
    expect(at(9)).toContain('greater-restoration');
    expect(at(11)).toContain('heal');
    expect(at(20)).not.toContain('cure-wounds');
    expect(cures('druid', 9)).not.toContain('remove-curse');
    expect(cures('wizard', 9, ['remove-curse', 'sleep'])).toEqual(['remove-curse']);
    expect(cures('wizard', 9, ['sleep'])).toBeUndefined();
    expect((['bard', 'sorcerer', 'warlock'] as const).map((role) => cures(role, 20))).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    expect(cures('ranger', 20) !== undefined).toBe(edition === '5.2.1');
    expect(readyingOf({ role: 'paladin', level: 20, edition, spells }, chosen)?.most).toBe(
      edition === '5.2.1' ? 1 : undefined
    );
    expect(readyingOf({ role: 'cleric', level: 5, edition, spells }, chosen)).not.toHaveProperty('most');
  });

  it('gives up what it chose last and what heals nobody first, and nothing it has by anything but its calling', () => {
    const ready: SpellReady[] = [
      { spell: 'guidance', level: 0 },
      { spell: 'bless', level: 1 },
      { spell: 'cure-wounds', level: 1 },
      { spell: 'bane', level: 1 },
      { spell: 'lesser-restoration', level: 2 },
      { spell: 'aid', level: 2, isExtra: true },
      { spell: 'command', level: 1, isFree: true },
      { spell: 'sanctuary', level: 1, isAtWill: true },
      { spell: 'heroism', level: 1, isOnlyFree: true },
      { spell: 'death-ward', level: 4, isAhead: true },
    ];
    const readying = (had: readonly SpellReady[]) => readyingOf({ role: 'cleric', level: 9, edition, spells }, had);
    expect(readying(ready)?.spares).toEqual(['bane', 'bless', 'lesser-restoration', 'cure-wounds']);
    expect(readying(ready)?.cures).not.toContain('lesser-restoration');
    expect(readying(ready.filter(({ isExtra }) => isExtra))).toBeUndefined();
  });
});
