import { freshTurn } from '@axe/domain/rules5e/battle';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { isFitFor } from '@axe/domain/rules5e/fit-for';
import { isOfFlesh } from '@axe/domain/rules5e/flesh';
import { doByHand } from '@axe/domain/rules5e/hand';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, casterOf, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const of = (id: string): boolean => isOfFlesh(rulesShelf('5.1').monster(id));

describe('a body of flesh', () => {
  it.each(['bandit', 'wolf', 'zombie', 'ghoul', 'vampire', 'imp', 'adult-red-dragon', 'aboleth'])(
    'is had by %s',
    (id) => {
      expect(of(id)).toBe(true);
    }
  );

  it.each([
    'stone-golem',
    'animated-armor',
    'fire-elemental',
    'black-pudding',
    'shrieker',
    'skeleton',
    'ghost',
    'specter',
  ])('is not had by %s', (id) => {
    expect(of(id)).toBe(false);
  });

  it('is had by a thing made of it', () => {
    expect(of('flesh-golem')).toBe(true);
  });
});

describe('turning flesh to stone', () => {
  /** Whether a creature is held fast by it, its save failed. */
  function hardens(edition: RulesEdition, id: string): boolean {
    const battle = battleOf(
      [
        ['me', casterOf({ 'flesh-to-stone': 6 }), 5, 5],
        ['foe', rulesShelf(edition).monster(id), 7, 5],
      ],
      { edition }
    );
    const me = fighterIn(battle, 'me');
    me.spent = freshTurn();
    doByHand(battle, me, { key: 'action/spell/flesh-to-stone/6', targets: ['foe'] }, rolls([1, 20]));
    return hasCondition(fighterIn(battle, 'foe'), 'restrained');
  }

  it('does nothing by the older rules to what has none', () => {
    expect([hardens('5.1', 'bandit'), hardens('5.1', 'skeleton'), hardens('5.1', 'black-pudding')]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('asks for none by the newer', () => {
    expect([hardens('5.2.1', 'bandit'), hardens('5.2.1', 'skeleton')]).toEqual([true, true]);
    expect(rulesShelf('5.2.1').spellOf('flesh-to-stone')?.needs).toBeUndefined();
  });

  it('is a matter of the body one is in', () => {
    const battle = battleOf(
      [
        ['me', casterOf({}), 4, 5],
        ['foe', rulesShelf('5.1').monster('skeleton'), 5, 5],
      ],
      { edition: '5.1' }
    );
    const [me, foe] = battle.fighters;
    expect(isFitFor(battle, me, foe, { needs: ['flesh'] })).toBe(false);
    foe.creature = rulesShelf('5.1').monster('wolf');
    expect(isFitFor(battle, me, foe, { needs: ['flesh'] })).toBe(true);
  });
});
