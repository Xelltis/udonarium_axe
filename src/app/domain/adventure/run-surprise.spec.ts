import { adventureZoneOf } from '@axe/domain/adventure/adventure-zone';
import { lurkersIn, standsBeside, type SurpriseAsked, surpriseIn } from '@axe/domain/adventure/run-surprise';
import type { OpenedKind } from '@axe/domain/adventure/run-things';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { budgetOf } from '@axe/domain/rules5e/encounter';
import { RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { dummy, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const MANY = Array.from({ length: 2000 }, (_, at) => at);

const asked = (kind: OpenedKind, nth: number, over: Partial<SurpriseAsked> = {}): SurpriseAsked => ({
  thing: { id: `f${nth}`, kind },
  floor: 1,
  seed: 7,
  traps: 2,
  edition: '5.2.1',
  levels: [3, 3, 3, 3],
  ...over,
});

describe('what waits in a thing as it is opened', () => {
  const shareOf = (kind: OpenedKind, what: string, over: Partial<SurpriseAsked> = {}): number =>
    MANY.filter((nth) => surpriseIn(asked(kind, nth, over)) === what).length / MANY.length;

  it('is something in one chest in ten and one coffin in five, and nothing in anything else', () => {
    expect(shareOf('treasureChest', 'needle')).toBeCloseTo(0.06, 1);
    expect(shareOf('treasureChest', 'needle') + shareOf('treasureChest', 'ambush')).toBeCloseTo(0.1, 1);
    expect(shareOf('sarcophagus', 'ambush')).toBeCloseTo(0.15, 1);
    expect(shareOf('sarcophagus', 'needle') + shareOf('sarcophagus', 'ambush')).toBeCloseTo(0.2, 1);
    for (const kind of ['barrel', 'crate', 'wardrobe', 'bookshelf', 'storageJars'] as const)
      expect(shareOf(kind, 'needle') + shareOf(kind, 'ambush')).toBe(0);
  });

  it('is the same each time it is asked, and another on another floor', () => {
    const all = (over: Partial<SurpriseAsked> = {}) => MANY.map((nth) => surpriseIn(asked('sarcophagus', nth, over)));
    expect(all()).toEqual(all());
    expect(all({ floor: 2 })).not.toEqual(all());
  });

  it('is nothing on a floor asked to have no traps', () => {
    expect(shareOf('sarcophagus', 'needle', { traps: 0 }) + shareOf('sarcophagus', 'ambush', { traps: 0 })).toBe(0);
  });

  it('is no needle that would kill one of a party that has seen little, as the one of the older rules would', () => {
    const at = (edition: (typeof RULES_EDITIONS)[number], level: number) =>
      shareOf('treasureChest', 'needle', { edition, levels: [level, level] }) > 0;
    expect([at('5.1', 1), at('5.1', 2), at('5.1', 3), at('5.2.1', 1)]).toEqual([false, false, true, true]);
  });
});

describe('who waits in a thing', () => {
  const zone = adventureZoneOf('cathedral');

  it('is one or two of the dead in a coffin, worth no more than half an easy fight', () => {
    for (const edition of RULES_EDITIONS)
      for (const level of [1, 5, 12, 20])
        for (const nth of MANY.slice(0, 40)) {
          const levels = [level, level, level, level];
          const { monsters } = rulesShelf(edition);
          const lurkers = lurkersIn(asked('sarcophagus', nth, { edition, levels }), { monsters, zone });
          const worth = lurkers.reduce((sum, { xp }) => sum + xp, 0);
          expect(lurkers.length, `${edition} ${level}`).toBeGreaterThan(0);
          expect(lurkers.length).toBeLessThan(3);
          expect(lurkers.every(({ type }) => type === 'undead')).toBe(true);
          expect(worth, `${edition} ${level}`).toBeLessThanOrEqual(budgetOf(levels, 'low') / 2);
        }
  });

  it('is what only looked like a chest, where the party is a match for it', () => {
    const { monsters } = rulesShelf('5.2.1');
    const inChest = (level: number) =>
      lurkersIn(asked('treasureChest', 1, { levels: [level, level, level, level] }), { monsters, zone }).map(
        ({ id }) => id
      );
    expect([inChest(1), inChest(3)]).toEqual([[], ['mimic']]);
  });
});

describe('where those who come out of a thing stand', () => {
  const ground = openGround(8, 6);
  const cell = (col: number, row: number): number => row * 8 + col;
  const coffin = { x: 3, y: 2, w: 1, h: 2 };
  for (const at of [cell(3, 2), cell(3, 3)]) ground.cells[at] |= GROUND.solid;
  for (let row = 0; row < 6; row++) ground.cells[cell(5, row)] |= GROUND.solid;

  it('is as near it as there is room, on nobody and on no one cell twice', () => {
    const taken = new Set([cell(2, 2), cell(2, 3)]);
    const stands = standsBeside(ground, coffin, cell(2, 2), taken, [dummy(), dummy(), dummy({ size: 'large' })]);
    const cells = stands.flatMap(({ at, span }) => (span > 1 ? [at, at + 1, at + 8, at + 9] : [at]));
    expect(stands.map(({ at }) => at).slice(0, 2)).toEqual([cell(4, 2), cell(4, 3)]);
    expect(stands[2].span).toBe(2);
    expect(new Set(cells).size).toBe(6);
    expect(cells.some((one) => taken.has(one) || ground.cells[one] & GROUND.solid)).toBe(false);
  });

  it('is nowhere for those there is no room for, and never behind a wall', () => {
    const free = cell(4, 2);
    const taken = new Set([...ground.cells.keys()].filter((one) => one % 8 < 5 && one !== free));
    expect(standsBeside(ground, coffin, cell(2, 2), taken, [dummy(), dummy()]).map(({ at }) => at)).toEqual([free]);
  });
});
