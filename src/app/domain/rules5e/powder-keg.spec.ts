import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { cellsToPutAt, doByHand, handUsesOf, likeliestCell, takenBy } from '@axe/domain/rules5e/hand';
import { isHouseName } from '@axe/domain/rules5e/house-names';
import { type Creature, RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { blastsFrom, isSet, kegAt, kegsInReach, lightKeg, spring } from '@axe/domain/rules5e/snares';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, seededDraw } from '@axe/testing/rules5e-fights';

const COLS = 20;
/** The cell of a column of the second row. */
const at = (col: number): number => COLS + col;
/** Every die comes up low: a save of seven, and two on each of six sides. */
const low = (): number => 0.3;
const LIGHT = 'action/deed/light-keg';

const told = <K extends Beat['is']>(beats: readonly Beat[], is: K): Extract<Beat, { is: K }>[] =>
  beats.filter((beat): beat is Extract<Beat, { is: K }> => beat.is === is);
const harmed = (beats: readonly Beat[]) =>
  Object.fromEntries(told(beats, 'hurt').map(({ who, amount }) => [who, amount]));

/** A fight on one row, each told by the column they stand in, with kegs at some others. */
function rowOf(standing: Record<string, number>, kegs: readonly number[], over: Partial<Creature> = {}): Battle {
  const battle = battleOf(
    Object.entries(standing).map(([id, col]) => [id, dummy({ hp: 60, ...over }), col, 1] as const)
  );
  battle.snares = kegs.map((col, nth) => kegAt(`k${nth}`, at(col), 0));
  return battle;
}

describe('a keg of powder', () => {
  it('goes up over whoever stands within two cells of it, friend and foe alike, and only once', () => {
    const battle = rowOf({ a: 0, b: 4, foe1: 7, foe2: 9 }, [6]);
    fighterIn(battle, 'b').creature = dummy({ saves: [0, 9, 0, 0, 0, 0] });
    const beats = lightKeg(battle, fighterIn(battle, 'a'), at(6), low);
    expect(beats[0]).toEqual({
      is: 'use',
      who: 'a',
      name: 'light-keg',
      as: 'action',
      targets: [],
      aim: at(6),
      types: ['fire'],
    });
    expect(told(beats, 'sprung')).toMatchObject([{ who: 'a', name: 'snare-keg', at: at(6) }]);
    expect(harmed(beats)).toEqual({ b: 3, foe1: 6 });
    expect(isSet('5.2.1', battle.snares![0])).toBe(false);
    expect(told(lightKeg(battle, fighterIn(battle, 'a'), at(6), low), 'sprung')).toEqual([]);
  });

  it('strikes as hard as the level of the party it stands before', () => {
    const harm = [0, 1, 2, 3].map((tier) => {
      const battle = rowOf({ a: 0, foe1: 7 }, [6], { hp: 400 });
      battle.snares![0].tier = tier;
      return harmed(lightKeg(battle, fighterIn(battle, 'a'), at(6), low))['foe1'];
    });
    expect(harm).toEqual([6, 12, 20, 28]);
  });

  it('sets off those its fire comes over, each once, and leaves alone one farther off', () => {
    const battle = rowOf({ a: 0, foe1: 10 }, [6, 8, 13]);
    const beats = lightKeg(battle, fighterIn(battle, 'a'), at(6), low);
    expect(told(beats, 'sprung').map((beat) => beat.at)).toEqual([at(6), at(8)]);
    expect(harmed(beats)).toEqual({ foe1: 6 });
    expect(battle.snares!.map((keg) => isSet('5.2.1', keg))).toEqual([false, false, true]);
  });

  it('does nothing to those behind a wall from it', () => {
    const ground = openGround(COLS, 5);
    for (let row = 0; row < 5; row++) ground.cells[row * COLS + 7] = GROUND.solid | GROUND.opaque;
    const battle = { ...rowOf({ a: 0, foe1: 5, foe2: 8 }, [6]), ground };
    expect(harmed(lightKeg(battle, fighterIn(battle, 'a'), at(6), low))).toEqual({ foe1: 6 });
  });

  it('may be lit from within sixty feet with a clear view of it, the nearest of several first', () => {
    const battle = rowOf({ a: 0 }, [13, 12, 4]);
    const who = fighterIn(battle, 'a');
    const reached = () => kegsInReach(battle, who).map(({ id }) => id);
    expect(reached()).toEqual(['k2', 'k1']);
    battle.snares![2].sprung = 1;
    expect(reached()).toEqual(['k1']);
    const ground = openGround(COLS, 5);
    for (let row = 0; row < 5; row++) ground.cells[row * COLS + 2] = GROUND.solid | GROUND.opaque;
    battle.ground = ground;
    expect(reached()).toEqual([]);
  });

  it('goes up at any fire that comes over it, of a spell, a breath or a statue, and at nothing else', () => {
    const { spellOf } = rowOf({}, []);
    const cast = (id: string, over: Partial<Battle> = {}): Beat[] => {
      const battle = { ...rowOf({ a: 0, foe1: 8 }, [6]), ...over };
      const caster = fighterIn(battle, 'a');
      caster.creature = adventurerOf('wizard', 5, '5.2.1');
      const use = usesOf(battle, caster, 'action').find((one) => one.cast?.spell.id === id)!;
      return perform(battle, caster, use, { at: at(7) }, low);
    };
    expect(spellOf('fireball')).toBeDefined();
    expect(told(cast('fireball'), 'sprung')).toHaveLength(1);
    expect(told(cast('shatter'), 'sprung')).toEqual([]);

    const breath = (type: 'fire' | 'cold') => {
      const battle = rowOf({ foe1: 3, a: 8 }, [6]);
      const fail = { damage: [{ dice: '1d6', type }] };
      const action = { kind: 'save', name: 'Breath', text: '', save: 'dex', dc: 10, fail } as const;
      const area = { shape: 'cone', size: 30 } as const;
      return perform(
        battle,
        fighterIn(battle, 'foe1'),
        { as: 'action', action: { ...action, area } },
        { at: at(8) },
        low
      );
    };
    expect([told(breath('fire'), 'sprung').length, told(breath('cold'), 'sprung').length]).toEqual([1, 0]);

    const statue = rowOf({ a: 3 }, [5]);
    const trap = { id: 't', kind: 'statue', cells: [at(3)], from: at(1), tier: 1 } as const;
    expect(
      told(spring(statue, { ...trap, cells: [...trap.cells] }, fighterIn(statue, 'a'), low), 'sprung')
    ).toMatchObject([{ name: 'snare-statue' }, { name: 'snare-keg' }]);
  });

  it('does not go up at a fire spell that is stopped on its way', () => {
    const cast = (isReady: boolean) => {
      const battle = rowOf({ a: 0, foe1: 8 }, [7]);
      const [caster, stopper] = ['a', 'foe1'].map((id) => fighterIn(battle, id));
      for (const one of [caster, stopper]) one.creature = adventurerOf('wizard', 5, '5.2.1');
      stopper.reacted = !isReady;
      const use = usesOf(battle, caster, 'action').find((one) => one.cast?.spell.id === 'fireball')!;
      const beats = perform(battle, caster, use, { at: at(8) }, low);
      return [told(beats, 'use').map(({ spell }) => spell), told(beats, 'sprung').length];
    };
    expect(cast(true)).toEqual([['fireball', 'counterspell'], 0]);
    expect(cast(false)).toEqual([['fireball'], 1]);
  });

  it('tells what a fire takes in by every keg it would set off', () => {
    const battle = rowOf({}, [6, 8]);
    expect(blastsFrom(battle, [at(5)])).toEqual([]);
    expect(blastsFrom(battle, [at(6)]).map(({ keg: { id } }) => id)).toEqual(['k0', 'k1']);
  });
});

describe('a light put to a keg in a turn', () => {
  it('is for the party alone to think of, of either edition, while there is a keg to light', () => {
    for (const edition of RULES_EDITIONS) {
      const battle = { ...rowOf({ a: 0, foe1: 8 }, [6]), edition };
      const lit = (id: string) =>
        usesOf(battle, fighterIn(battle, id), 'action').filter(({ action: { name } }) => isHouseName(name));
      expect([lit('a').length, lit('foe1').length]).toEqual([1, 0]);
      battle.snares![0].sprung = 1;
      expect(lit('a')).toEqual([]);
    }
  });

  it('is put at the cell of a keg and nowhere else, and tells whom that would catch', () => {
    const battle = rowOf({ a: 0, b: 5, foe1: 8 }, [6, 12]);
    const who = fighterIn(battle, 'a');
    expect(handUsesOf(battle, who).find(({ key }) => key === LIGHT)).toMatchObject({
      name: 'light-keg',
      sort: 'deed',
      asks: 'place',
      isReady: true,
    });
    expect(cellsToPutAt(battle, who, LIGHT)).toEqual([at(6), at(12)]);
    expect(takenBy(battle, who, LIGHT, at(7))).toBeNull();
    expect(takenBy(battle, who, LIGHT, at(6))?.caught).toEqual([
      { who: 'b', isFriend: true },
      { who: 'foe1', isFriend: false },
    ]);
    expect(doByHand(battle, who, { key: LIGHT, at: at(7) }, low)).toBeNull();
    expect(harmed(doByHand(battle, who, { key: LIGHT, at: at(6) }, low)!)).toEqual({ b: 6, foe1: 6 });
    expect(who.spent.action).toBe(true);
  });

  it('shows what a fire spell would set off along with what it takes in itself', () => {
    const battle = rowOf({ a: 0, foe1: 16 }, [13]);
    const who = fighterIn(battle, 'a');
    who.creature = adventurerOf('wizard', 5, '5.2.1');
    const caught = (key: string, cell: number) => takenBy(battle, who, key, cell)?.caught.map((one) => one.who);
    battle.snares!.push(kegAt('k1', at(15), 0));
    expect(caught('action/spell/fireball/3', at(9))).toEqual(['foe1']);
    battle.snares = [];
    expect(caught('action/spell/fireball/3', at(9))).toEqual([]);
  });

  it('is what somebody left to themselves does where it does the most good, and not over a friend', () => {
    const lights = (standing: Record<string, number>) => {
      const battle = rowOf({ a: 0, ...standing }, [9], { hp: 8 });
      const [who, draw, beats] = [fighterIn(battle, 'a'), seededDraw(1), [] as Beat[]];
      for (let step = takeStep(battle, who, draw); step; step = takeStep(battle, who, draw)) beats.push(...step);
      return told(beats, 'use').some(({ name }) => name === 'light-keg');
    };
    expect(lights({ foe1: 8, foe2: 10, foe3: 11 })).toBe(true);
    expect(lights({ b: 8, c: 10, foe1: 11 })).toBe(false);
    expect(lights({ foe1: 14 })).toBe(false);
  });

  it('is begun from the keg it does the most good at', () => {
    const battle = rowOf({ a: 0, foe1: 3, foe2: 8, foe3: 9 }, [4, 10]);
    expect(likeliestCell(battle, fighterIn(battle, 'a'), LIGHT)).toBe(at(10));
  });

  it('draws the fire of a spell by what it would add, but not over those who are no part of the fight yet', () => {
    const burns = (standing: Record<string, number>, keg: number, about?: string): boolean => {
      const battle = rowOf({ a: 0, ...standing }, [keg]);
      const who = fighterIn(battle, 'a');
      who.creature = adventurerOf('wizard', 5, '5.2.1');
      battle.about = battle.fighters.filter(({ id }) => id === about);
      battle.fighters = battle.fighters.filter(({ id }) => id !== about);
      const key = 'action/spell/fireball/3';
      return takenBy(battle, who, key, likeliestCell(battle, who, key)!)!.cells.includes(at(keg));
    };
    expect(burns({ foe1: 4, foe2: 16 }, 18)).toBe(true);
    expect(burns({ foe1: 10 }, 12)).toBe(true);
    expect(burns({ foe1: 10, foe2: 14 }, 12, 'foe2')).toBe(false);
  });

  it('leaves be a keg by those who are no part of the fight yet, left to themselves', () => {
    const battle = rowOf({ a: 0, foe1: 8, foe2: 10 }, [9], { hp: 8 });
    const other = { ...fighterIn(battle, 'foe2'), id: 'foe9', at: at(11) };
    battle.about = [other];
    expect(likeliestCell(battle, fighterIn(battle, 'a'), LIGHT)).toBeNull();
    battle.about = [];
    expect(likeliestCell(battle, fighterIn(battle, 'a'), LIGHT)).toBe(at(9));
  });
});
