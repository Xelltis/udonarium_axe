import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { pickUp, weaponsHeldBy, worthFetching } from '@axe/domain/rules5e/dropped-weapons';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { metalsOf } from '@axe/domain/rules5e/heated';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { METAL_CLAD } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 60;
const at = (col: number, row: number): number => row * COLS + col;

const SWORD: AttackAction = {
  kind: 'attack',
  name: 'Longsword',
  text: '',
  to: 'melee',
  bonus: 5,
  reach: 5,
  hit: { damage: [{ dice: '1d8+3', type: 'slashing' }] },
};
const CLUB: AttackAction = { ...SWORD, name: 'Club', hit: { damage: [{ dice: '1d4', type: 'bludgeoning' }] } };
const PLATED: Partial<Creature> = { tags: ['armoured', METAL_CLAD, 'shield'], actions: [SWORD] };

/** One who heats metal with a slot of a level, and a foe in front of it. */
function fight(edition: RulesEdition, foe: Partial<Creature>, level = 2): Battle {
  const battle = battleOf(
    [
      ['a', casterOf({ 'heat-metal': level }, { hp: 60 }), 10, 10],
      ['foe', dummy({ hp: 90, ...foe }), 13, 10],
    ],
    { edition, ground: openGround(COLS, 20) }
  );
  battle.turn = 'a';
  return battle;
}

const useOf = (battle: Battle, as: 'action' | 'bonus' = 'action'): Use | undefined =>
  usesOf(battle, fighterIn(battle, 'a'), as).find(({ cast }) => cast?.spell.id === 'heat-metal');
const cast = (battle: Battle, dice: Draw): Beat[] =>
  perform(battle, fighterIn(battle, 'a'), useOf(battle)!, { targets: ['foe'] }, dice);

/** Has the next turn of the caster begin. */
function next(battle: Battle): void {
  const a = fighterIn(battle, 'a');
  endTurn(battle, a, rolls());
  battle.round++;
  beginTurn(battle, a, rolls());
}

const isWorse = ({ effects }: Fighter): boolean => effects.some(({ boon }) => boon?.attacksBadly && boon.checksBadly);
const FOURS = [
  [4, 8],
  [4, 8],
] as const;
const FAIL = [1, 20] as const;
const MADE = [20, 20] as const;

describe('a spell that has metal glow', () => {
  it('burns whoever holds a weapon without a save, and has it drop that on a failed one', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition, { actions: [CLUB, SWORD] });
      const foe = fighterIn(battle, 'foe');
      const beats = cast(battle, rolls(...FOURS, FAIL));
      expect(dealtTo(beats, 'foe')).toEqual({ fire: 8 });
      expect(beats).toContainEqual(expect.objectContaining({ is: 'save', who: 'foe', ability: 'con', made: false }));
      expect(beats).toContainEqual({ is: 'disarmed', who: 'foe', name: 'Longsword', at: foe.at });
      expect([weaponsHeldBy(battle, foe), isWorse(foe)]).toEqual([['Club'], false]);
    }
  });

  it('has one that keeps hold of it attack and make its checks badly till the caster’s next turn', () => {
    const battle = fight('5.2.1', { actions: [SWORD] });
    const foe = fighterIn(battle, 'foe');
    cast(battle, rolls(...FOURS, MADE));
    expect([weaponsHeldBy(battle, foe), isWorse(foe)]).toEqual([['Longsword'], true]);
    next(battle);
    expect(isWorse(foe)).toBe(false);
  });

  it('has one in armour that glows do so whatever it does, no save asked', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition, PLATED);
      const beats = cast(battle, rolls(...FOURS));
      expect(beats.some(({ is }) => is === 'save')).toBe(false);
      expect([weaponsHeldBy(battle, fighterIn(battle, 'foe')), isWorse(fighterIn(battle, 'foe'))]).toEqual([
        ['Longsword'],
        true,
      ]);
    }
  });

  it('has nothing glow but what is picked, of armour, a shield and the weapons of metal', () => {
    const { asked, battle } = askedThrough(
      () => fight('5.1', { ...PLATED, actions: [CLUB, SWORD] }),
      (on) => cast(on, rolls(...FOURS, FAIL)),
      rolls(...FOURS, FAIL),
      ['weapon/Longsword']
    );
    expect(asked.map(({ about, options }) => [about.is, options.map(({ id }) => id)])).toEqual([
      ['heats', ['armour', 'shield', 'weapon/Longsword']],
    ]);
    expect(weaponsHeldBy(battle, fighterIn(battle, 'foe'))).toEqual(['Club']);
  });

  it('takes a shield for one of metal only with armour of metal, and a character of a player’s own for clad in none', () => {
    const wears = (over: Partial<Creature>): string[] => {
      const battle = fight('5.2.1', over);
      return metalsOf(battle, fighterIn(battle, 'foe')).map(({ what }) => what);
    };
    expect(wears(PLATED)).toEqual(['armour', 'shield', 'weapon']);
    expect(wears({ ...PLATED, tags: ['armoured', 'shield'] })).toEqual(['weapon']);
    expect(wears({ ...PLATED, id: 'own' })).toEqual(['weapon']);
  });

  it('has the armour of metal a monster is told to wear glow by either book', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition, rulesShelf(edition).monster('knight'));
      expect([edition, metalsOf(battle, fighterIn(battle, 'foe'))[0]]).toEqual([edition, { what: 'armour' }]);
    }
  });

  it('is cast on nobody without anything of metal', () => {
    const battle = fight('5.2.1', { actions: [CLUB] });
    expect(dealtTo(cast(battle, rolls(...FOURS)), 'foe')).toEqual({});
  });

  it('does nothing more to one that takes no harm of it', () => {
    const battle = fight('5.1', { actions: [SWORD], immune: ['fire'] });
    const beats = cast(battle, rolls(...FOURS));
    expect(beats.some(({ is }) => is === 'save')).toBe(false);
    expect([weaponsHeldBy(battle, fighterIn(battle, 'foe')).length, isWorse(fighterIn(battle, 'foe'))]).toEqual([
      1,
      false,
    ]);
  });

  it('burns whoever still touches it again with a bonus action on later turns, a die more for each level above', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition, PLATED, 3);
      const a = fighterIn(battle, 'a');
      expect(dealtTo(cast(battle, rolls(...FOURS, [4, 8])), 'foe')).toEqual({ fire: 12 });
      expect(useOf(battle, 'bonus')).toBeUndefined();
      next(battle);
      const tile = handUsesOf(battle, a).find(({ name, as }) => name === 'heat-metal' && as === 'bonus')!;
      expect(tile.asks).toBe('nothing');
      const beats = doByHand(battle, a, { key: tile.key }, rolls(...FOURS, [4, 8]))!;
      expect([dealtTo(beats, 'foe'), a.spent.action ?? false]).toEqual([{ fire: 12 }, false]);
    }
  });

  it('burns nobody while a weapon it has glow lies there, and whoever picks that up', () => {
    const battle = fight('5.2.1', { actions: [SWORD, CLUB] });
    const foe = fighterIn(battle, 'foe');
    cast(battle, rolls(...FOURS, FAIL));
    next(battle);
    expect(useOf(battle, 'bonus')).toBeUndefined();
    expect(worthFetching(battle, foe)).toBeUndefined();
    foe.spent = freshTurn();
    pickUp(battle, foe, 'Longsword');
    expect(useOf(battle, 'bonus')).toBeDefined();
    pickUp(battle, foe, 'Longsword');
    foe.effects = foe.effects.filter(({ boon }) => !boon?.heated);
    battle.dropped = [{ who: 'foe', name: 'Longsword', at: foe.at }];
    expect(worthFetching(battle, foe)?.name).toBe('Longsword');
  });

  it('reaches one however far off later by the older book, and no farther than its range by the newer', () => {
    const isLeft = EDITIONS.map((edition) => {
      const battle = fight(edition, PLATED);
      cast(battle, rolls(...FOURS));
      next(battle);
      fighterIn(battle, 'foe').at = at(23, 10);
      return useOf(battle, 'bonus') !== undefined;
    });
    expect(isLeft).toEqual([true, false]);
  });

  it('is thought the most of on one that cannot be rid of it, and gone on with', () => {
    const worthOf = (foe: Partial<Creature>): number => {
      const battle = fight('5.2.1', foe);
      const a = fighterIn(battle, 'a');
      return bestAim(battle, a, useOf(battle)!, temperOf(a)).worth;
    };
    expect(worthOf(PLATED)).toBeGreaterThan(worthOf({ actions: [SWORD] }));
    expect(worthOf({ actions: [SWORD] })).toBeGreaterThan(worthOf({ actions: [SWORD, { ...SWORD, name: 'Mace' }] }));
    expect(worthOf({ actions: [CLUB] })).toBeLessThanOrEqual(0);
    const battle = fight('5.2.1', PLATED);
    cast(battle, rolls(...FOURS));
    next(battle);
    const a = fighterIn(battle, 'a');
    expect(bestAim(battle, a, useOf(battle, 'bonus')!, temperOf(a)).worth).toBeGreaterThan(0);
  });
});
