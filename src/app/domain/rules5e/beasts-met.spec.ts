import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { hasSeenBeast, isOrdinary, meetBeasts } from '@axe/domain/rules5e/beasts-met';
import { canSee } from '@axe/domain/rules5e/conditions';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { formsFor } from '@axe/domain/rules5e/shapes';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { wildShapeAsked } from '@axe/domain/rules5e/wild-shapes';
import { type Faced, facing, heroOf } from '@axe/testing/rules5e-adventurers';
import { rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const beast = (id: string) => rulesShelf('5.1').monster(id);

/** A druid of level 8 with a beast before it, where it counts which beasts it has met. */
function druid(foe = 'stirge', edition: RulesEdition = '5.1', meets = true): Faced {
  const at = facing(heroOf('druid', 8, edition), edition, rulesShelf(edition).monster(foe));
  if (meets) at.battle.meets = true;
  return at;
}

const mayBe = ({ battle, me }: Faced, id: string): boolean =>
  formsFor(battle, me, wildShapeAsked(8, battle.edition), me).some((one) => one.id === id);

describe('the beasts a druid of the older rules has seen', () => {
  it('are the animals of the land, no giant ones and none out of tales', () => {
    expect(['wolf', 'brown-bear', 'raven'].map((id) => isOrdinary(beast(id)))).toEqual([true, true, true]);
    expect(['giant-spider', 'dire-wolf', 'stirge'].map((id) => isOrdinary(beast(id)))).toEqual([false, false, false]);
  });

  it('are any others from the turn on that it sees one', () => {
    const at = druid();
    expect([mayBe(at, 'wolf'), mayBe(at, 'stirge'), mayBe(at, 'blood-hawk')]).toEqual([true, false, false]);
    beginTurn(at.battle, at.foe, rolls());
    expect(at.me.beastsMet).toEqual(['stirge']);
    expect([mayBe(at, 'stirge'), mayBe(at, 'blood-hawk')]).toEqual([true, false]);
    meetBeasts(at.battle);
    expect(at.me.beastsMet).toEqual(['stirge']);
  });

  it('are none it does not see, nor what is no beast or an ordinary one', () => {
    const dark = druid();
    dark.battle.ground.cells = dark.battle.ground.cells.map(() => GROUND.dark);
    dark.me.creature = { ...dark.me.creature, senses: {} };
    expect(canSee(dark.battle, dark.me, dark.foe)).toBe(false);
    for (const at of [dark, druid('wolf'), druid('zombie')]) {
      meetBeasts(at.battle);
      expect(at.me.beastsMet).toBeUndefined();
    }
  });

  it('are kept count of for a druid alone, by the older rules, and where the room has it so', () => {
    const wizard = facing(heroOf('wizard', 8, '5.1'), '5.1', beast('stirge'));
    wizard.battle.meets = true;
    for (const at of [wizard, druid('stirge', '5.2.1'), druid('stirge', '5.1', false)]) {
      meetBeasts(at.battle);
      expect(at.me.beastsMet).toBeUndefined();
    }
    const free = druid('stirge', '5.1', false);
    expect(hasSeenBeast(free.battle, free.me, beast('blood-hawk'))).toBe(true);
    expect(mayBe(free, 'blood-hawk')).toBe(true);
  });
});
