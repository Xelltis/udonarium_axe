import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { modeOfBlow, rollSave } from '@axe/domain/rules5e/battle-rolls';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { endDodging, isDisplaced, isDodging } from '@axe/domain/rules5e/dodging';
import { bring, grant, hurt } from '@axe/domain/rules5e/harm';
import type { ConditionName, CreatureTrait, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { doPlain } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;

function pair(edition: RulesEdition, traits: CreatureTrait[] = []): { battle: Battle; me: Fighter; foe: Fighter } {
  const battle = battleOf(
    [
      ['me', dummy({ hp: 60, traits }), 5, 5],
      ['foe', dummy({}), 6, 5],
    ],
    { edition }
  );
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
}

const lay = (battle: Battle, one: Fighter, is: ConditionName): void => {
  bring(battle, one, { is }, { name: `the ${is}`, by: 'foe' });
};
const modeAt = (battle: Battle): string =>
  modeOfBlow(battle, fighterIn(battle, 'foe'), fighterIn(battle, 'me'), { far: false, long: false });

describe.each(EDITIONS)('one that dodges, %s', (edition) => {
  it('is harder to hit and better at dexterity saves', () => {
    const { battle, me } = pair(edition);
    expect(modeAt(battle)).toBe('plain');
    doPlain(battle, me, 'dodge', 'action', rolls());
    expect([isDodging(battle, me), modeAt(battle)]).toEqual([true, 'disadvantage']);
    const save = rollSave(battle, me, 'dex', 15, { name: 'A Pit', by: 'foe' }, rolls([4, 20], [16, 20]));
    expect(save.made).toBe(true);
  });

  it.each(['grappled', 'restrained'] as const)('has no good of it from when it is %s till it dodges again', (is) => {
    const { battle, me } = pair(edition);
    doPlain(battle, me, 'dodge', 'action', rolls());
    lay(battle, me, is);
    expect([me.dodging, isDodging(battle, me)]).toEqual([undefined, false]);
    dropEffects(me, () => true);
    expect(modeAt(battle)).toBe('plain');
    me.spent = freshTurn();
    doPlain(battle, me, 'dodge', 'action', rolls());
    expect(modeAt(battle)).toBe('disadvantage');
  });

  it('has no good of it once something takes all of its speed, or it falls', () => {
    const { battle, me } = pair(edition);
    doPlain(battle, me, 'dodge', 'action', rolls());
    grant(battle, me, { slows: 10, until: 'sourceStart' }, { name: 'cold', by: 'foe' }, rolls());
    expect(me.dodging).toBe(true);
    grant(battle, me, { slows: 30, until: 'sourceStart' }, { name: 'more cold', by: 'foe' }, rolls());
    expect(me.dodging).toBeUndefined();
    const other = pair(edition);
    doPlain(other.battle, other.me, 'dodge', 'action', rolls());
    hurt(other.battle, other.me, [{ type: 'fire', amount: 70 }], { name: 'Flames', by: 'foe' }, rolls());
    expect(other.me.dodging).toBeUndefined();
  });

  it('has none where it is held already as it dodges', () => {
    const { battle, me } = pair(edition);
    lay(battle, me, 'grappled');
    doPlain(battle, me, 'dodge', 'action', rolls());
    expect([me.dodging, isDodging(battle, me), modeAt(battle)]).toEqual([true, false, 'plain']);
    endDodging(battle, me);
    expect(me.dodging).toBeUndefined();
  });
});

describe('a cloak that has its wearer seem to stand beside where it does', () => {
  const CLOAK: CreatureTrait[] = [{ name: 'cloak-of-displacement', text: '', does: 'displaced' }];

  it.each(EDITIONS)('fools nobody while its wearer is kept from moving, or once it takes damage, %s', (edition) => {
    for (const is of ['grappled', 'restrained', 'paralyzed'] as const) {
      const { battle, me } = pair(edition, CLOAK);
      expect(modeAt(battle)).toBe('disadvantage');
      lay(battle, me, is);
      expect(isDisplaced(battle, me)).toBe(false);
      dropEffects(me, () => true);
      expect(isDisplaced(battle, me)).toBe(true);
    }
    const { battle, me } = pair(edition, CLOAK);
    hurt(battle, me, [{ type: 'fire', amount: 3 }], { name: 'Flames', by: 'foe' }, rolls());
    expect(isDisplaced(battle, me)).toBe(false);
    me.spent = freshTurn();
    expect(isDisplaced(battle, me)).toBe(true);
  });

  it('still does while its wearer is but incapacitated by the newer rules alone', () => {
    const seen = EDITIONS.map((edition) => {
      const { battle, me } = pair(edition, CLOAK);
      lay(battle, me, 'incapacitated');
      return isDisplaced(battle, me);
    });
    expect(seen).toEqual([false, true]);
  });
});
