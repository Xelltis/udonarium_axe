import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { doSave } from '@axe/domain/rules5e/blows';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { feetLeft, isHeldBack } from '@axe/domain/rules5e/conditions';
import type { AttackAction, Creature, OneOf, SaveAction, SmallAction } from '@axe/domain/rules5e/rules-data';
import { doPlain, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

/** One with a dagger to throw as a bonus action besides its club. */
const QUICK: Partial<Creature> = {
  bonus: [
    {
      kind: 'attack',
      name: 'Dagger',
      text: '',
      to: 'melee',
      bonus: 4,
      reach: 5,
      hit: { damage: [{ dice: '1d4', type: 'piercing' }] },
    },
  ],
};

/** Something one may do as it attacks, which is no bonus action. */
const SACRED: SmallAction = { kind: 'gives', name: 'Sacred Weapon', text: '', free: true, gives: { toHit: 2 } };

/** A weak stone thrown from afar. */
const SLING: AttackAction = {
  kind: 'attack',
  name: 'Sling',
  text: '',
  to: 'ranged',
  bonus: 4,
  range: [30, 120],
  hit: { damage: [{ dice: '1', type: 'bludgeoning' }] },
};

/** A bonus action that heals oneself. */
const MEND: SmallAction = { kind: 'heal', name: 'Mend', text: '', dice: '1d4', on: 'self' };

/** A fight of a foe under something that lets it do only one of a few things on its turn, so far off the other. */
function heldBack(oneOf: OneOf, cols = 1) {
  const battle = battleOf([
    ['me', dummy({ hp: 200 }), 5, 5],
    ['foe', dummy(QUICK), 5 + cols, 5],
  ]);
  const [me, foe] = ['me', 'foe'].map((id) => fighterIn(battle, id));
  foe.effects.push({ name: 'held back', from: 'x', oneOf });
  battle.turn = 'foe';
  return { battle, me, foe };
}

/** Whether a fighter has anything left to do by its action and by its bonus action, and how far it may still go. */
function stillFree(battle: Battle, fighter: Fighter): [boolean, boolean, number] {
  const any = (as: 'action' | 'bonus') => usesOf(battle, fighter, as).length > 0;
  return [any('action'), any('bonus'), feetLeft(battle, fighter)];
}

describe('doing only one of a few things on a turn', () => {
  it('lets one that may only move, act or take a bonus action do no other once it has moved', () => {
    const { battle, foe } = heldBack('moveActionOrBonus');
    expect(stillFree(battle, foe)).toEqual([true, true, 30]);
    foe.spent.feet = 5;
    expect(stillFree(battle, foe)).toEqual([false, false, 25]);
    expect(doPlain(battle, foe, 'dodge', 'action', rolls())).toEqual([]);
  });

  it.each(['action', 'bonus'] as const)(
    'lets one that may only move, act or take a bonus action do no other once it took its %s',
    (as) => {
      const { battle, foe } = heldBack('moveActionOrBonus');
      foe.spent[as] = true;
      expect(stillFree(battle, foe)).toEqual([false, false, 0]);
      expect(isHeldBack(foe, 'move')).toBe(true);
    }
  );

  it('lets one that may move or act, not both, do either, and take no bonus action', () => {
    const { battle, foe } = heldBack('moveOrAction');
    expect(stillFree(battle, foe)).toEqual([true, false, 30]);
    foe.spent.feet = 5;
    expect(stillFree(battle, foe)).toEqual([false, false, 25]);
    foe.spent = { feet: 0, dashed: 0, walks: 0, action: true };
    expect(stillFree(battle, foe)).toEqual([false, false, 0]);
  });

  it('lets one that may take its action or its bonus action not take both, but move as it will', () => {
    const { battle, foe } = heldBack('actionOrBonus');
    foe.spent.feet = 5;
    expect(stillFree(battle, foe)).toEqual([true, true, 25]);
    foe.spent.action = true;
    expect(stillFree(battle, foe)).toEqual([false, false, 25]);
    expect(doPlain(battle, foe, 'dash', 'bonus', rolls())).toEqual([]);
    foe.spent = { feet: 0, dashed: 0, walks: 0, bonus: true };
    expect(usesOf(battle, foe, 'action')).toEqual([]);
  });

  it('lets one held to one thing still do what is free, once it has done that thing', () => {
    const { battle, foe } = heldBack('moveActionOrBonus');
    foe.creature = { ...foe.creature, bonus: [...foe.creature.bonus!, SACRED] };
    foe.spent.action = true;
    expect(usesOf(battle, foe, 'bonus').map((use) => use.action.name)).toEqual(['Sacred Weapon']);
  });

  const EITHER = ['moveActionOrBonus', 'moveOrAction'] as const;

  it.each(EITHER)(
    'has one held to %s throw what it has from where it stands, rather than walk up to strike',
    (oneOf) => {
      const { battle, foe } = heldBack(oneOf, 5);
      foe.creature = { ...foe.creature, actions: [...foe.creature.actions!, SLING] };
      const from = foe.at;
      const struck = takeStep(battle, foe, rolls([15, 20]));
      expect(struck?.find((beat) => beat.is === 'attack')).toMatchObject({ who: 'foe', name: 'Sling' });
      expect(foe.at).toBe(from);
    }
  );

  it('has one that may take its action or its bonus action strike rather than tend itself first', () => {
    const { battle, foe } = heldBack('actionOrBonus');
    foe.creature = { ...foe.creature, bonus: [MEND] };
    foe.hp = 5;
    const step = takeStep(battle, foe, rolls([15, 20]));
    expect(step?.find((beat) => beat.is === 'attack')).toMatchObject({ who: 'foe', name: 'Club' });
  });

  it.each(EITHER)('has one held to %s strike where it stands, and do nothing more', (oneOf) => {
    const { battle, me, foe } = heldBack(oneOf);
    const struck = takeStep(battle, foe, rolls([15, 20], [3, 6]));
    expect(struck?.find((beat) => beat.is === 'attack')).toMatchObject({ who: 'foe', name: 'Club', target: 'me' });
    expect(takeStep(battle, foe, rolls())).toBeNull();
    expect(feetBetween(battle.ground.grid, foe, me)).toBe(5);
  });

  it.each(EITHER)(
    'has one held to %s come nearer where it has nothing to strike, and strike none on the way',
    (oneOf) => {
      const { battle, foe } = heldBack(oneOf, 5);
      const steps: string[] = [];
      for (let step = takeStep(battle, foe, rolls()); step; step = takeStep(battle, foe, rolls())) {
        steps.push(...step.map((beat) => beat.is));
        expect(steps.length).toBeLessThan(40);
      }
      expect(steps).toContain('walk');
      expect(steps).not.toContain('use');
      expect(feetBetween(battle.ground.grid, foe, fighterIn(battle, 'me'))).toBe(5);
    }
  );
});

describe('abjuring foes by the newer book', () => {
  it('frightens the foes that fail, held to one thing each turn till they are hurt', () => {
    const paladin = adventurerOf('paladin', 9, '5.2.1');
    const battle = battleOf(
      [
        ['me', paladin, 2, 5],
        ['foe', dummy(), 8, 5],
      ],
      { edition: '5.2.1' }
    );
    const [me, foe] = ['me', 'foe'].map((id) => fighterIn(battle, id));
    const action = me.creature.actions!.find(({ name }) => name === 'Abjure Foes') as SaveAction;
    doSave(battle, me, action, { targets: ['foe'] }, 'action', rolls([1, 20]));
    expect(foe.effects).toMatchObject([{ name: 'Abjure Foes', condition: 'frightened', oneOf: 'moveActionOrBonus' }]);
  });

  it('weighs abjuring a foe above frightening it alone', () => {
    const worth = (oneOf?: OneOf) => {
      const paladin = adventurerOf('paladin', 9, '5.2.1');
      const action = paladin.actions!.find(({ name }) => name === 'Abjure Foes') as SaveAction;
      const plain = {
        ...action,
        fail: { conditions: [{ is: 'frightened' as const, until: 'hurt' as const, ...(oneOf ? { oneOf } : {}) }] },
      };
      const battle = battleOf(
        [
          ['me', { ...paladin, actions: [plain] }, 2, 5],
          ['foe', dummy(), 8, 5],
        ],
        { edition: '5.2.1' }
      );
      const me = fighterIn(battle, 'me');
      const use = usesOf(battle, me, 'action').find(({ action: one }) => one.name === 'Abjure Foes')!;
      return bestAim(battle, me, use, temperOf(me)).worth;
    };
    expect(worth('moveActionOrBonus')).toBeGreaterThan(worth());
  });
});
