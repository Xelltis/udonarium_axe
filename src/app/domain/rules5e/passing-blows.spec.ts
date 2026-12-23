import type { Asked } from '@axe/domain/rules5e/asking';
import { AskedNow, askingWith, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { walk, watchersOf } from '@axe/domain/rules5e/walking';
import { rolls } from '@axe/testing/rules5e-fights';
import { armedHero, type ArmedHow, type Dueled, dueling } from '@axe/testing/rules5e-weapons';

const PIKEMAN = [
  { of: 'halberd', count: 1 },
  { of: 'mace', count: 1 },
] as const;

/** A foe on its way off from beside a fighter with a halberd and a mace, whose reaction that may draw. */
function leaving(edition: RulesEdition, how: ArmedHow = {}): Dueled {
  const at = dueling(armedHero('fighter', edition, PIKEMAN, how), edition);
  at.battle.turn = 'foe';
  return at;
}

/** Has the foe walk so many cells off, whoever is asked about it answering in order, and letting it go after that. */
function goOff(
  { battle, foe }: Dueled,
  cells: number,
  said?: readonly string[]
): { asked: readonly Asked[]; beats: Beat[] } {
  const way = Array.from({ length: cells + 1 }, (_, on) => foe.at + on);
  if (!said) return { asked: [], beats: walk(battle, foe, way, 30, rolls([15, 20])) };
  const asked: Asked[] = [];
  while (asked.length < 9) {
    const { spellOf, bestiary, ...rest } = battle;
    const again: Battle = { ...structuredClone(rest), spellOf, bestiary };
    again.asking = askingWith(
      ({ side }) => side !== 'party',
      asked.map(({ key }, at) => ({ key, pick: said[at] ?? PASS }))
    );
    try {
      const its = again.fighters.find(({ id }) => id === foe.id)!;
      return { asked, beats: walk(again, its, way, 30, rolls([15, 20])) };
    } catch (thrown) {
      if (!(thrown instanceof AskedNow)) throw thrown;
      asked.push(thrown.asked);
    }
  }
  return { asked, beats: [] };
}

const struckWith = (beats: readonly Beat[]): string[] =>
  beats.flatMap((one) => (one.is === 'attack' ? [one.name] : []));

describe('whoever leaves the reach of somebody with a weapon', () => {
  it('leaves that of each of its weapons in hand, and of its fists where that is as far', () => {
    const { battle, foe, me } = leaving('5.1');
    const seen = () => watchersOf(battle, foe).map(({ reach, blows, isBest }) => [reach, blows[0].name, isBest]);
    expect(seen()).toEqual([
      [10, 'Halberd', true],
      [5, 'Unarmed Strike', false],
    ]);
    me.grip = ['Mace'];
    expect(watchersOf(battle, foe).map(({ blows }) => blows.map(({ name }) => name))).toEqual([
      ['Mace', 'Unarmed Strike'],
    ]);
  });

  it('is struck at as it leaves the farther of them by one left to itself, with its hardest blow', () => {
    expect(struckWith(goOff(leaving('5.1'), 1).beats)).toEqual([]);
    expect(struckWith(goOff(leaving('5.1'), 2).beats)).toEqual(['Halberd']);
  });

  it('is asked about for each reach it leaves, and struck but once', () => {
    const { asked, beats } = goOff(leaving('5.1'), 2, [PASS, 'Halberd']);
    expect(asked.map(({ about, options }) => [about.is, options.map(({ id }) => id)])).toEqual([
      ['leaves', ['Unarmed Strike']],
      ['leaves', ['Halberd']],
    ]);
    expect(struckWith(beats)).toEqual(['Halberd']);
    const early = goOff(leaving('5.1'), 2, ['Unarmed Strike']);
    expect([early.asked.length, struckWith(early.beats)]).toEqual([1, ['Unarmed Strike']]);
  });

  it('is struck with any mastery the weapon may have by one who swaps them', () => {
    const { asked } = goOff(leaving('5.2.1', { level: 9 }), 2, [PASS, PASS]);
    expect(asked[1].options.map(({ id }) => id)).toEqual(
      ['cleave', 'push', 'sap', 'slow'].map((one) => `Halberd:${one}`)
    );
  });
});
