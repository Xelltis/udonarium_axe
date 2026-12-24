import { answered } from '@axe/domain/rules5e/answering';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { type Curing, isCuredBy } from '@axe/domain/rules5e/curing';
import { castOut, DEMONIC_POSSESSION, haunt } from '@axe/domain/rules5e/demon-possession';
import { tollOfRest } from '@axe/domain/rules5e/rest-toll';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { prayAtShrine } from '@axe/domain/rules5e/wonders';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

function there(edition: RulesEdition = '5.2.1'): { battle: Battle; me: Fighter } {
  const battle = battleOf(
    [
      ['me', dummy({ hp: 60 }), 5, 5],
      ['foe', dummy({ hp: 60 }), 5, 9],
    ],
    { edition }
  );
  const [me, foe] = ['me', 'foe'].map((id) => fighterIn(battle, id));
  [me.side, foe.side] = ['party', 'foes'];
  battle.turn = 'foe';
  return { battle, me };
}
const isPossessed = ({ effects }: Fighter): boolean =>
  effects.some(({ name, ails }) => name === DEMONIC_POSSESSION && ails === 'curse');
/** A save of somebody whose die came up at a face, with so much added. */
const rolled = (who: string, face: number, bonus = 0): Beat =>
  ({
    is: 'save',
    who,
    name: 'x',
    ability: 'dex',
    dc: 10,
    made: false,
    roll: { total: face + bonus, bonus, faces: [face] },
  }) as never;

describe('a demon without a body', () => {
  it('comes into one that does not save, by the newer book, and into nobody twice', () => {
    const { battle, me } = there();

    expect(haunt(battle, me, rolls([15, 20])).map(({ is }) => is)).toEqual(['save']);
    expect(isPossessed(me)).toBe(false);
    expect(haunt(battle, me, rolls([14, 20])).map(({ is }) => is)).toEqual(['save', 'boon']);
    expect(isPossessed(me)).toBe(true);
    expect(haunt(battle, me, rolls([1, 20]))).toEqual([]);
    const older = there('5.1');
    expect(haunt(older.battle, older.me, rolls([1, 20]))).toEqual([]);
  });

  it('takes hold of it as it rolls a 1, whatever it adds to that, and not as another does', () => {
    const { battle, me } = there();
    haunt(battle, me, rolls([1, 20]));

    answered(battle, [rolled('me', 2, 5)], rolls());
    answered(battle, [rolled('foe', 1)], rolls());
    expect(me.side).toBe('party');
    answered(battle, [rolled('me', 1, 5)], rolls());
    expect(me.side).toBe('wild');
  });

  it('lets go as a later turn of its own ends with a save, and stays in it', () => {
    const { battle, me } = there();
    haunt(battle, me, rolls([1, 20]));
    battle.turn = 'me';
    beginTurn(battle, me, rolls());
    answered(battle, [rolled('me', 1)], rolls());

    endTurn(battle, me, rolls([20, 20]));
    expect(me.side).toBe('wild');
    beginTurn(battle, me, rolls());
    endTurn(battle, me, rolls([14, 20]));
    expect(me.side).toBe('wild');
    beginTurn(battle, me, rolls());
    endTurn(battle, me, rolls([15, 20]));
    expect([me.side, isPossessed(me)]).toEqual(['party', true]);
  });

  it('is cast out by a save after a long rest, and by what ends a curse or dispels evil', () => {
    const { battle, me } = there();
    haunt(battle, me, rolls([1, 20]));
    const lifts = (over: Partial<Curing>): boolean =>
      me.effects.some((one) =>
        isCuredBy(battle, { id: 'x', conditions: undefined, lifts: undefined, endsOne: undefined, ...over }, one)
      );

    expect([lifts({ lifts: ['curse'] }), lifts({ id: 'dispel-evil-and-good' }), lifts({})]).toEqual([
      true,
      true,
      false,
    ]);
    castOut(battle, me, rolls([14, 20]));
    expect(isPossessed(me)).toBe(true);
    tollOfRest(battle, me, rolls([15, 20]));
    expect(me.effects).toEqual([]);
  });

  it('answers a prayer that is answered ill at a haunted place, and nowhere else', () => {
    const pray = (edition: RulesEdition, haunted: boolean, isIll: boolean): boolean => {
      const { battle, me } = there(edition);
      prayAtShrine(battle, me, rolls([isIll ? 1 : 10, 10], [1, 8]), rolls([1, 20]), { haunted });
      return isPossessed(me);
    };

    expect([pray('5.2.1', true, true), pray('5.2.1', false, true), pray('5.2.1', true, false)]).toEqual([
      true,
      false,
      false,
    ]);
    expect(pray('5.1', true, true)).toBe(false);
  });
});
