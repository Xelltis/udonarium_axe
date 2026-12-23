import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { doByHand, type HandUse, handUsesOf } from '@axe/domain/rules5e/hand';
import { LAY_ON_HANDS_POOL } from '@axe/domain/rules5e/roles/paladin';
import type { ConditionName, Creature, Curable, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

/** A fight of a paladin of the level given beside a friend of its, at so many hit points of 30, and a foe far off. */
function handsFight(edition: RulesEdition, level: number, hp = 10, friend: Partial<Creature> = {}) {
  const battle = battleOf(
    [
      ['me', adventurerOf('paladin', level, edition), 5, 5],
      ['friend', dummy({ hp: 30, ...friend }), 6, 5],
      ['foe', dummy(), 15, 15],
    ],
    { edition }
  );
  const [me, ally] = ['me', 'friend'].map((id) => fighterIn(battle, id));
  ally.hp = hp;
  return { battle, me, friend: ally };
}

/** What the hand is offered of Lay on Hands. */
function handsOf(battle: Battle, me: Fighter): HandUse {
  return handUsesOf(battle, me).find(({ name }) => name === 'Lay on Hands')!;
}

/** Lays hands on the friend as the hand asks, or null where that cannot be done. */
function lay(battle: Battle, me: Fighter, order: { amount?: number; cures?: Curable[] } = {}) {
  return doByHand(battle, me, { key: handsOf(battle, me).key, targets: ['friend'], ...order }, rolls());
}

/** Lays a condition on one, as something of the foe's would. */
function afflict(one: Fighter, ...conditions: ConditionName[]): void {
  for (const condition of conditions) one.effects.push({ name: `foul ${condition}`, from: 'foe', condition });
}

describe('lay on hands', () => {
  it.each([
    ['5.1', 'action'],
    ['5.2.1', 'bonus'],
  ] as const)('heals as many points as asked out of a store of five times the level (%s)', (edition, as) => {
    const { battle, me, friend } = handsFight(edition, 5);
    expect(handsOf(battle, me)).toMatchObject({ as, left: 25, pooled: { cost: 5 } });
    lay(battle, me, { amount: 7 });
    expect([friend.hp, me.used[LAY_ON_HANDS_POOL], handsOf(battle, me).left]).toEqual([17, 7, 18]);
  });

  it('heals what is missing where no amount is asked, and no more than the store has left', () => {
    const { battle, me, friend } = handsFight('5.1', 5, 22);
    lay(battle, me);
    expect([friend.hp, handsOf(battle, me).left]).toEqual([30, 17]);
    friend.hp = 1;
    me.spent.action = false;
    lay(battle, me, { amount: 25 });
    expect([friend.hp, handsOf(battle, me).left, handsOf(battle, me).isReady]).toEqual([18, 0, false]);
  });

  it('ends a poison for five points of the store, which heal nothing, before it heals with what is left', () => {
    const { battle, me, friend } = handsFight('5.1', 2);
    afflict(friend, 'poisoned');
    lay(battle, me, { amount: 9, cures: ['poisoned'] });
    expect([hasCondition(friend, 'poisoned'), friend.hp, me.used[LAY_ON_HANDS_POOL]]).toEqual([false, 15, 10]);
  });

  it.each([
    ['5.2.1', 14, [false, false, 12, 12]],
    ['5.2.1', 13, [false, true, 12, 7]],
    ['5.1', 14, [false, true, 12, 7]],
  ] as const)(
    'ends what the touch restores from the fourteenth level of the newer book only (%s, %i)',
    (edition, level, after) => {
      const { battle, me, friend } = handsFight(edition, level);
      afflict(friend, 'poisoned', 'frightened');
      lay(battle, me, { amount: 2, cures: ['poisoned', 'frightened'] });
      const conditions = [hasCondition(friend, 'poisoned'), hasCondition(friend, 'frightened')];
      expect([...conditions, friend.hp, me.used[LAY_ON_HANDS_POOL]]).toEqual(after);
    }
  );

  it('asks for nothing the store would not be drawn on for', () => {
    const { battle, me, friend } = handsFight('5.1', 5, 30);
    expect([lay(battle, me), lay(battle, me, { amount: 0, cures: ['poisoned'] })]).toEqual([null, null]);
    friend.hp = 20;
    expect(lay(battle, me, { amount: 0 })).toBeNull();
    expect(me.used[LAY_ON_HANDS_POOL]).toBeUndefined();
  });

  it('ends each condition but once, heals less than nothing as nothing, and is done for an ending alone', () => {
    const { battle, me, friend } = handsFight('5.1', 5, 20);
    afflict(friend, 'poisoned');
    const beats = lay(battle, me, { amount: -3, cures: ['poisoned', 'poisoned'] });
    expect([beats === null, hasCondition(friend, 'poisoned'), friend.hp, me.used[LAY_ON_HANDS_POOL]]).toEqual([
      false,
      false,
      20,
      5,
    ]);
    expect(beats!.map(({ is }) => is)).not.toContain('heal');
  });

  it('cures each disease and each poison for five points of the store by the older book', () => {
    const { battle, me, friend } = handsFight('5.1', 4);
    const sick = (name: string) => ({ name, from: 'foe', ails: 'disease', until: 'cured' }) as const;
    friend.effects.push(sick('Bite'), sick('Tentacle'));
    afflict(friend, 'poisoned');
    lay(battle, me, { amount: 3, cures: ['disease', 'poisoned'] });
    expect([friend.effects, friend.hp, me.used[LAY_ON_HANDS_POOL]]).toEqual([[], 13, 18]);
  });

  it.each([
    ['5.1', 10],
    ['5.2.1', 30],
  ] as const)('does nothing for the undead by the older book (%s)', (edition, hp) => {
    const { battle, me, friend } = handsFight(edition, 5, 10, { type: 'undead' });
    lay(battle, me);
    expect(friend.hp).toBe(hp);
  });

  it('has one in need cured of its poison and healed of what it is missing, as the paladin would do it itself', () => {
    const { battle, me, friend } = handsFight('5.1', 5, 5);
    const aimOf = () => {
      const use = usesOf(battle, me, 'action').find(({ action }) => action.name === 'Lay on Hands')!;
      return bestAim(battle, me, use, temperOf(me));
    };
    afflict(friend, 'poisoned');
    expect(aimOf().aim).toEqual({ targets: ['friend'], amount: 20, cures: ['poisoned'] });
    friend.hp = 25;
    expect(aimOf().aim).toEqual({ targets: ['friend'], amount: 0, cures: ['poisoned'] });
    friend.effects = [];
    expect(aimOf().worth).toBe(0);
  });

  it('leaves to themselves the undead by the older book, and those out of its reach, as it chooses for itself', () => {
    const aimIn = (battle: Battle, me: Fighter) => {
      const use = usesOf(battle, me, 'action').find(({ action }) => action.name === 'Lay on Hands')!;
      return bestAim(battle, me, use, temperOf(me));
    };
    const undead = handsFight('5.1', 5, 5, { type: 'undead' });
    expect(aimIn(undead.battle, undead.me).worth).toBe(0);
    const battle = battleOf(
      [
        ['me', adventurerOf('paladin', 5, '5.1'), 5, 5],
        ['friend', dummy({ hp: 30 }), 9, 5],
        ['foe', dummy(), 15, 15],
      ],
      { edition: '5.1' }
    );
    fighterIn(battle, 'friend').hp = 5;
    expect(aimIn(battle, fighterIn(battle, 'me')).worth).toBe(0);
  });
});
