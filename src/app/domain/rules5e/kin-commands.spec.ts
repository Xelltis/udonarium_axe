import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { die } from '@axe/domain/rules5e/harm';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { takeSides } from '@axe/domain/rules5e/swaying';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const TELEPATHY = 'Shark Telepathy';
const COMMANDERS: readonly (readonly [RulesEdition, string])[] = [
  ['5.1', 'sahuagin'],
  ['5.2.1', 'sahuagin-warrior'],
];

/** One that commands sharks, with something so many feet off that fights for the others. */
function sea(edition: RulesEdition, id: string, other: Creature, feet: number, as = 'foe'): Battle {
  return battleOf(
    [
      [as, rulesShelf(edition).monster(id), 0, 0],
      [as === 'foe' ? 'shark' : 'foeShark', other, feet / 5, 0],
    ],
    { edition, ground: openGround(60, 3) }
  );
}
const sways = (beats: readonly Beat[]): [string, boolean][] =>
  beats.flatMap((beat): [string, boolean][] => (beat.is === 'sway' ? [[beat.who, beat.on]] : []));

describe.each(COMMANDERS)('the telepathy of a creature that commands sharks (%s)', (edition, id) => {
  const shark = (kind = 'reef-shark'): Creature => rulesShelf(edition).monster(kind);
  const begun = (battle: Battle, who = 'foe'): Beat[] => beginTurn(battle, fighterIn(battle, who), rolls());

  it('has each kind of shark within 120 feet fight for its side, and no other beast nor a shark farther off', () => {
    const sideOf = (other: Creature, feet: number): string => {
      const battle = sea(edition, id, other, feet);
      begun(battle);
      return fighterIn(battle, 'shark').side;
    };
    for (const kind of ['reef-shark', 'hunter-shark', 'giant-shark']) expect(sideOf(shark(kind), 100)).toBe('foes');
    expect([sideOf(shark(), 120), sideOf(shark(), 125)]).toEqual(['foes', 'party']);
    expect(sideOf(rulesShelf(edition).monster('killer-whale'), 50)).toBe('party');
  });

  it('tells of it once, for as long as the shark heeds it', () => {
    const battle = sea(edition, id, shark(), 50);
    const beats = begun(battle);
    expect(beats).toContainEqual({ is: 'use', who: 'foe', name: TELEPATHY, as: 'trait', targets: ['shark'] });
    expect(sways(beats)).toEqual([['shark', true]]);
    expect(sways(begun(battle))).toEqual([]);
    expect(fighterIn(battle, 'shark').effects.filter(({ name }) => name === TELEPATHY)).toHaveLength(1);
  });

  it('has nothing to tell a shark that fights for its side already', () => {
    const battle = battleOf(
      [
        ['foe', rulesShelf(edition).monster(id), 0, 0],
        ['foeShark', shark(), 5, 0],
      ],
      { edition, ground: openGround(60, 3) }
    );
    expect(begun(battle).filter((beat) => beat.is === 'use')).toEqual([]);
    expect(fighterIn(battle, 'foeShark').effects.some(({ name }) => name === TELEPATHY)).toBe(false);
  });

  it('lets a shark go its own way that is farther off, or as the one that commands it dies', () => {
    const battle = sea(edition, id, shark(), 50);
    begun(battle);
    const one = fighterIn(battle, 'shark');
    one.at = 30;
    expect([sways(takeSides(battle)), one.side]).toEqual([[['shark', false]], 'party']);
    one.at = 10;
    expect([sways(takeSides(battle)), one.side]).toEqual([[['shark', true]], 'foes']);
    die(battle, fighterIn(battle, 'foe'), rolls());
    expect(one.side).toBe('party');
  });

  it('takes no hold of one with only the shape of a shark, one in the power of another, or while it is out', () => {
    const isHeeded = (change: (battle: Battle, one: Fighter) => void): boolean => {
      const battle = sea(edition, id, shark(), 50);
      change(battle, fighterIn(battle, 'shark'));
      return sways(begun(battle)).length > 0;
    };
    expect(isHeeded(() => undefined)).toBe(true);
    expect(isHeeded((_, one) => (one.unshaped = dummy()))).toBe(false);
    expect(isHeeded((_, one) => (one.home = 'foes'))).toBe(false);
    expect(isHeeded((_, one) => (one.gone = true))).toBe(false);
    const stun = { name: 'x', from: 'shark', condition: 'stunned' } as const;
    expect(isHeeded((battle) => fighterIn(battle, 'foe').effects.push(stun))).toBe(false);
  });

  it('asks a hand that has it which of them it commands', () => {
    const make = (): Battle => sea(edition, id, shark(), 50, 'me');
    const doing = (battle: Battle): string => {
      begun(battle, 'me');
      return fighterIn(battle, 'foeShark').side;
    };
    expect(askedThrough(make, doing, rolls()).done).toBe('foes');
    const { done, asked } = askedThrough(make, doing, rolls(), [TELEPATHY]);
    expect(done).toBe('party');
    expect(asked.map(({ about }) => about)).toEqual([
      { is: 'commandsKin', who: 'me', at: 'foeShark', name: TELEPATHY },
    ]);
  });
});
