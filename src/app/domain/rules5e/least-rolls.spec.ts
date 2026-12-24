import { chanceOfCheck, type CheckAsked, rollCheck } from '@axe/domain/rules5e/ability-checks';
import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { chanceToSave, rollSave } from '@axe/domain/rules5e/battle-rolls';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { bring } from '@axe/domain/rules5e/harm';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const NEWER: RulesEdition = '5.2.1';
const OLDER: RulesEdition = '5.1';

function one(role: AdventurerRole, level: number, edition: RulesEdition): { battle: Battle; me: Fighter } {
  const battle = battleOf(
    [
      ['me', adventurerOf(role, level, edition), 5, 5],
      ['foe', dummy(), 6, 5],
    ],
    { edition }
  );
  return { battle, me: fighterIn(battle, 'me') };
}

describe('a rogue whose talent is reliable', () => {
  const STEALTH: CheckAsked = { ability: 'dex', skill: 'stealth', dc: 15 };
  const totalOf = (level: number, edition: RulesEdition, asked: CheckAsked, face: number): number => {
    const { battle, me } = one('rogue', level, edition);
    const roll = rollCheck(battle, me, asked, rolls([face, 20]));
    return roll.total - roll.bonus;
  };

  it('counts a low die as a 10 in what it is proficient in, from its level on', () => {
    expect([totalOf(6, NEWER, STEALTH, 3), totalOf(7, NEWER, STEALTH, 3)]).toEqual([3, 10]);
    expect([totalOf(10, OLDER, STEALTH, 3), totalOf(11, OLDER, STEALTH, 3)]).toEqual([3, 10]);
    expect(totalOf(7, NEWER, STEALTH, 14)).toBe(14);
  });

  it('counts it as it is in a check without its proficiency', () => {
    expect(totalOf(7, NEWER, { ability: 'cha', skill: 'persuasion' }, 3)).toBe(3);
    expect(totalOf(7, NEWER, { ability: 'dex' }, 3)).toBe(3);
  });

  it('tells of the die it had, and is sure of what a 10 comes to', () => {
    const { battle, me } = one('rogue', 7, NEWER);
    const roll = rollCheck(battle, me, STEALTH, rolls([3, 20]));
    expect(roll.faces).toEqual([3]);
    expect(roll.aids).toEqual([{ by: 'Reliable Talent', from: 3, least: { die: 10 } }]);
    const { bonus } = roll;
    expect([chanceOfCheck(battle, me, STEALTH, bonus + 10), chanceOfCheck(battle, me, STEALTH, bonus + 11)]).toEqual([
      1, 0.5,
    ]);
  });
});

describe('a barbarian of indomitable might', () => {
  const strengthOf = ({ creature }: Fighter): number => creature.scores[0];

  it('comes to its strength at the least in a check of strength', () => {
    for (const edition of [NEWER, OLDER]) {
      const { battle, me } = one('barbarian', 18, edition);
      const athletics = { ability: 'str', skill: 'athletics', dc: strengthOf(me) } as const;
      const roll = rollCheck(battle, me, athletics, rolls([1, 20]));
      expect(roll.total).toBe(strengthOf(me));
      expect(roll.aids).toEqual([{ by: 'Indomitable Might', least: { total: strengthOf(me) } }]);
      expect(chanceOfCheck(battle, me, athletics, strengthOf(me))).toBe(1);
      expect(rollCheck(battle, me, { ability: 'con' }, rolls([1, 20])).total).toBeLessThan(strengthOf(me));
    }
  });

  it('comes to it in a saving throw by the newer rules alone, and in none it fails whatever it comes to', () => {
    const against = { name: 'x', by: 'foe' };
    const made = (edition: RulesEdition, limp = false): [boolean, number] => {
      const { battle, me } = one('barbarian', 18, edition);
      if (limp) bring(battle, me, { is: 'paralyzed' }, against);
      const dc = strengthOf(me);
      return [
        rollSave(battle, me, 'str', dc, against, rolls([1, 20])).made,
        chanceToSave(battle, me, 'str', dc, against),
      ];
    };
    expect(made(NEWER)).toEqual([true, 1]);
    expect(made(OLDER)[0]).toBe(false);
    expect(made(OLDER)[1]).toBeLessThan(1);
    expect(made(NEWER, true)).toEqual([false, 0]);
  });
});

describe('a tongue made glib by a spell', () => {
  it.each([OLDER, NEWER])('has a low die of a check of Charisma count as a 15, and no other test, by %s', (edition) => {
    const battle = battleOf([['me', casterOf({ glibness: 8 }), 5, 5]], { edition });
    const me = fighterIn(battle, 'me');
    const faceOf = (face: number, asked: Partial<CheckAsked> = {}): number => {
      const { total, bonus } = rollCheck(battle, me, { ability: 'cha', dc: 15, ...asked }, rolls([face, 20]));
      return total - bonus;
    };
    expect(faceOf(3)).toBe(3);
    const use = asideUsesOf(battle, me).find(({ name }) => name === 'glibness')!;
    expect(doAside(battle, me, { key: use.key }, rolls())).not.toBeNull();
    expect(me.effects).toMatchObject([{ name: 'glibness', turns: 600 }]);
    expect([faceOf(3), faceOf(3, { skill: 'persuasion' }), faceOf(18), faceOf(3, { ability: 'int' })]).toEqual([
      15, 15, 18, 3,
    ]);
    const against = { name: 'x', by: 'me' };
    expect(rollSave(battle, me, 'cha', 15, against, rolls([3, 20])).made).toBe(false);
  });
});
