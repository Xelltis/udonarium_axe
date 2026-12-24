import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canAct } from '@axe/domain/rules5e/battle';
import { isSurprised } from '@axe/domain/rules5e/conditions';
import { bring } from '@axe/domain/rules5e/harm';
import { rollInitiative } from '@axe/domain/rules5e/initiative';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { type Creature, RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { rageThroughSurprise, takenBySurprise } from '@axe/domain/rules5e/surprise';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { heroOf } from '@axe/testing/rules5e-adventurers';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const HARDY = { hp: 200, passivePerception: 12 };

/** Some of a party with two that come at them, of whom the books are not asked. */
function met(edition: RulesEdition, me: Creature, foe: Creature = dummy(HARDY)): Battle {
  return battleOf(
    [
      ['me', me, 5, 5],
      ['friend', dummy(HARDY), 5, 6],
      ['foe', foe, 6, 5],
      ['foe2', dummy(HARDY), 12, 5],
    ],
    { edition }
  );
}

const foesIn = ({ fighters }: Battle): Fighter[] => fighters.filter(({ side }) => side === 'foes');
const partyIn = ({ fighters }: Battle): Fighter[] => fighters.filter(({ side }) => side === 'party');
const caughtIn = (battle: Battle): string[] =>
  takenBySurprise(battle, partyIn(battle), foesIn(battle)).map(({ id }) => id);

/** Has somebody taken by surprise as the fight begins, by the rules of its edition. */
function catches(battle: Battle, caught: readonly Fighter[]): void {
  rollInitiative(battle, battle.fighters, caught, rolls());
}

describe('whom those who come at a side take by surprise', () => {
  it('is whoever notices none of them, all of them hiding', () => {
    for (const edition of RULES_EDITIONS) {
      const battle = met(edition, dummy({ ...HARDY, passivePerception: 16 }));
      const [first, second] = foesIn(battle);
      expect(caughtIn(battle), edition).toEqual([]);
      first.hidden = 15;
      expect(caughtIn(battle), edition).toEqual([]);
      second.hidden = 18;
      expect(caughtIn(battle), edition).toEqual(['friend']);
      first.hidden = 18;
      expect(caughtIn(battle), edition).toEqual(['me', 'friend']);
    }
  });

  it('is whoever takes a monster for a thing, and nobody where nobody comes', () => {
    const battle = met('5.1', dummy(HARDY), rulesShelf('5.1').monster('mimic'));
    battle.fighters = battle.fighters.filter(({ id }) => id !== 'foe2');
    expect(caughtIn(battle)).toEqual(['me', 'friend']);
    expect(takenBySurprise(battle, partyIn(battle), [])).toEqual([]);
  });

  it('is nobody whom a stone of awareness keeps from it, by the older rules', () => {
    const battle = met('5.1', withGear(dummy(HARDY), ['ioun-stone-of-awareness'], '5.1'));
    for (const foe of foesIn(battle)) foe.hidden = 25;
    expect(caughtIn(battle)).toEqual(['friend']);
  });
});

describe('somebody taken by surprise', () => {
  it('goes without its first turn and has no reaction till that is over, by the older rules', () => {
    const battle = met('5.1', dummy(HARDY));
    const [me, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe')];
    const strikes = (): boolean => {
      const was = battle.turn;
      battle.turn = foe.id;
      const beats = walk(battle, foe, [106, 107, 108], 30, rolls());
      Object.assign(battle, { turn: was });
      foe.at = 106;
      return beats.some((beat) => beat.is === 'use' && beat.who === 'me' && beat.as === 'reaction');
    };
    catches(battle, [me]);
    expect(strikes()).toBe(false);
    beginTurn(battle, me, rolls());
    expect([usesOf(battle, me, 'action').length, strikes()]).toEqual([0, false]);
    endTurn(battle, me, rolls());
    expect(isSurprised(me)).toBe(false);
    expect(strikes()).toBe(true);
    beginTurn(battle, me, rolls());
    expect(usesOf(battle, me, 'action').length).toBeGreaterThan(0);
  });

  it('rolls the worse for who goes first by the newer rules, and has its first turn', () => {
    const battle = met('5.2.1', dummy(HARDY));
    const me = fighterIn(battle, 'me');
    const [mine, theirs] = rollInitiative(battle, [me, fighterIn(battle, 'friend')], [me], rolls());
    expect([mine.mode, theirs.mode]).toEqual(['disadvantage', 'plain']);
    beginTurn(battle, me, rolls());
    expect(usesOf(battle, me, 'action').length).toBeGreaterThan(0);
  });

  it('does nothing at the end of the turns of others until its own first is over, by the older rules', () => {
    const battle = met('5.1', dummy(HARDY), rulesShelf('5.1').monster('lich'));
    const lich = fighterIn(battle, 'foe');
    const legendary = (): number => usesOf(battle, lich, 'legendary').length;
    battle.turn = 'me';
    expect(legendary()).toBeGreaterThan(0);
    catches(battle, [lich]);
    expect(legendary()).toBe(0);
    beginTurn(battle, lich, rolls());
    endTurn(battle, lich, rolls());
    battle.turn = 'me';
    expect(legendary()).toBeGreaterThan(0);
  });
});

describe('a barbarian of the older rules taken by surprise', () => {
  /** A barbarian of a level caught off its guard, with how its first turn begins. */
  function caught(level: number, spoil?: (battle: Battle, me: Fighter) => void): [Battle, Fighter, Beat[]] {
    const battle = met('5.1', adventurerOf('barbarian', level, '5.1', { spells: [] }));
    const me = fighterIn(battle, 'me');
    catches(battle, [me]);
    spoil?.(battle, me);
    return [battle, me, beginTurn(battle, me, rolls())];
  }

  it('rages before all else and acts as on any turn from the seventh level on', () => {
    const [battle, me, beats] = caught(7);
    expect(beats).toContainEqual(expect.objectContaining({ is: 'use', who: 'me', name: 'Rage' }));
    expect(isSurprised(me)).toBe(false);
    expect(me.reacted).toBeUndefined();
    expect(usesOf(battle, me, 'action').length).toBeGreaterThan(0);
  });

  it('is asked by which of the ways it has it rages, or whether it does', () => {
    const picks = { 'path@3': 'berserker' };
    const caughtAsked = (pick: string) =>
      askedThrough(
        () => {
          const battle = met('5.1', heroOf('barbarian', 7, '5.1', picks));
          catches(battle, [fighterIn(battle, 'me')]);
          return battle;
        },
        (battle, draw) => rageThroughSurprise(battle, fighterIn(battle, 'me'), draw),
        rolls(),
        [pick]
      );
    const frenzied = caughtAsked('Frenzy');
    expect(frenzied.asked[0].options.map(({ id }) => id)).toEqual(['Rage', 'Frenzy']);
    expect(frenzied.done).toContainEqual(expect.objectContaining({ is: 'use', name: 'Frenzy' }));
    const calm = caughtAsked('-');
    expect(calm.done).toEqual([]);
    expect(isSurprised(fighterIn(calm.battle, 'me'))).toBe(true);
  });

  it('does not of itself on any turn it was not surprised on', () => {
    const battle = met('5.1', adventurerOf('barbarian', 7, '5.1', { spells: [] }));
    const me = fighterIn(battle, 'me');
    expect(rageThroughSurprise(battle, me, rolls())).toEqual([]);
    expect(me.used['Rage'] ?? 0).toBe(0);
  });

  it('does not where it has no such instinct, no rage left, or can do nothing', () => {
    const [, green] = caught(6);
    const [, spent] = caught(7, (_, me) => (me.used['Rage'] = 9));
    const [battle, stunned] = caught(7, (within, me) => bring(within, me, { is: 'stunned' }, { name: 'x', by: 'foe' }));
    expect([green, spent, stunned].map(isSurprised)).toEqual([true, true, true]);
    expect(canAct(fighterIn(battle, 'me'))).toBe(false);
  });
});

describe('what has one act sooner', () => {
  it('is a weapon of warning, for those within thirty feet of whoever holds it', () => {
    const battle = met('5.2.1', withGear(dummy(HARDY), ['weapon-of-warning/Club'], '5.2.1'));
    const modes = (): string[] => partyIn(battle).map((one) => rollInitiative(battle, [one], [], rolls())[0].mode);
    expect(modes()).toEqual(['advantage', 'advantage']);
    fighterIn(battle, 'friend').at = 12 * 20 + 5;
    expect(modes()).toEqual(['advantage', 'plain']);
    expect(rollInitiative(battle, [fighterIn(battle, 'foe')], [], rolls())[0].mode).toBe('plain');
  });

  it('is a stone of awareness by the newer rules, which has one look about the better too', () => {
    const [newer, older] = (['5.2.1', '5.1'] as const).map((edition) => {
      const battle = met(edition, withGear(dummy(HARDY), ['ioun-stone-of-awareness'], edition));
      return rollInitiative(battle, [fighterIn(battle, 'me')], [], rolls())[0].mode;
    });
    expect([newer, older]).toEqual(['advantage', 'plain']);
  });
});
