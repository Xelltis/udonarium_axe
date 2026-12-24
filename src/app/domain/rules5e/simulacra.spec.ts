import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { asideUsesOf, doAside, secondsAside, usedUpAside } from '@axe/domain/rules5e/casting-aside';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import { heal, hurt } from '@axe/domain/rules5e/harm';
import { rollInitiative } from '@axe/domain/rules5e/initiative';
import { restLong, restShort } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { copyOf, REPAIR, repairAtRest, repairDeeds, SIMULACRUM } from '@axe/domain/rules5e/simulacra';
import { IMPROVISED } from '@axe/domain/rules5e/weapons';
import { handDoes, heroOf } from '@axe/testing/rules5e-adventurers';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;
const cell = (col: number, row: number): number => row * 20 + col;

/** A caster beside a friend, whom it has made a copy of. */
function copied(
  edition: RulesEdition,
  friend: Creature = heroOf('fighter', 5, edition),
  change: (friend: Fighter) => void = () => undefined
): { battle: Battle; me: Fighter; friend: Fighter; copy: Fighter } {
  const battle = battleOf(
    [
      ['me', casterOf({ [SIMULACRUM]: 7 }), 5, 5],
      ['friend', friend, 6, 5],
    ],
    { edition }
  );
  battle.purse = 5000;
  change(fighterIn(battle, 'friend'));
  const me = fighterIn(battle, 'me');
  make(battle, me, 'friend');
  return { battle, me, friend: fighterIn(battle, 'friend'), copy: copyIn(battle) };
}

const useOf = (battle: Battle, me: Fighter) => asideUsesOf(battle, me).find(({ name }) => name === SIMULACRUM)!;
const copyIn = (battle: Battle): Fighter => battle.fighters.find((one) => one.called?.copy && !one.dead)!;

function make(battle: Battle, me: Fighter, target: string): Beat[] | null {
  me.used = {};
  return doAside(battle, me, { key: useOf(battle, me).key, targets: [target] }, rolls());
}

describe('making a copy of somebody', () => {
  it.each(EDITIONS)('takes twelve hours and 1500 pieces of gold, and a beast or a humanoid (%s)', (edition) => {
    const { monster } = rulesShelf(edition);
    const battle = battleOf(
      [
        ['me', casterOf({ [SIMULACRUM]: 7 }), 5, 5],
        ['wolf', monster('wolf'), 6, 5],
        ['ogre', monster('ogre'), 5, 7],
      ],
      { edition }
    );
    battle.goods = { 'material/ruby-dust': 1500 };
    const me = fighterIn(battle, 'me');
    const { key, asks } = useOf(battle, me);
    expect(asks).toBe('ally');
    expect(secondsAside(battle, me, key)).toBe(43200);
    expect(usedUpAside(battle, me, key)).toMatchObject([{ stuff: 'ruby-dust', gp: 1500 }]);
    expect(doAside(battle, me, { key, targets: ['ogre'] }, rolls())).toBeNull();
    expect(make(battle, me, 'wolf')).not.toBeNull();
    expect(copyIn(battle)).toMatchObject({ calledBy: 'me', side: 'party', called: { of: 'wolf' } });
  });

  it.each(EDITIONS)('may be of its caster itself (%s)', (edition) => {
    const battle = battleOf([['me', casterOf({ [SIMULACRUM]: 7 }), 5, 5]], { edition });
    battle.goods = { 'material/ruby-dust': 1500 };
    expect(make(battle, fighterIn(battle, 'me'), 'me')).not.toBeNull();
    expect(copyIn(battle).called?.of).toBe('me');
  });

  it.each(EDITIONS)('has half the hit points and none of the slots spent (%s)', (edition) => {
    const { friend, copy } = copied(edition, heroOf('wizard', 5, edition), (one) => {
      one.used = { 'slot:1': 3, 'slot:3': 1 };
      one.hp = 1;
    });
    const half = Math.floor(friend.creature.hp / 2);
    expect(copy).toMatchObject({ hp: half, maxHp: half, used: { 'slot:1': 3, 'slot:3': 1 } });
  });

  it('wears and holds nothing by the older rules, and strikes with its bare hands', () => {
    const { battle, copy, friend } = copied('5.1');
    const dex = Math.floor((friend.creature.scores[1] - 10) / 2);
    expect(friend.creature.ac).toBeGreaterThan(10 + dex);
    expect(copy.creature.ac).toBe(10 + dex);
    expect(copy.creature.type).toBe('humanoid');
    battle.turn = copy.id;
    copy.spent = freshTurn();
    friend.at = copy.at + 1;
    friend.side = 'foes';
    const blows = (): string[] =>
      handUsesOf(battle, copy)
        .filter(({ name, asks, isReady }) => asks === 'foe' && isReady && !['Help', 'Influence'].includes(name))
        .map(({ name }) => name);
    expect(new Set(blows())).toEqual(new Set(['Unarmed Strike', IMPROVISED]));
    handDoes(battle, copy, 'Unarmed Strike', { targets: ['friend'] });
    expect(blows()).toContain('Unarmed Strike');
    handDoes(battle, copy, 'Unarmed Strike', { targets: ['friend'] });
    expect(blows()).toEqual([]);
  });

  it('is a construct by the newer rules with all the numbers of the first, but casts no copy of its own', () => {
    const { copy, friend } = copied('5.2.1');
    expect(copy.creature).toMatchObject({ type: 'construct', ac: friend.creature.ac });
    const second = copyOf(casterOf({ [SIMULACRUM]: 7, shield: 1 }), '5.2.1');
    const spells = second.actions!.flatMap((one) => (one.kind === 'spells' ? one.spells : []));
    expect(spells.map(({ spell }) => spell)).toEqual(['shield']);
  });

  it.each(EDITIONS)('acts right after its caster (%s)', (edition) => {
    const { battle, me, copy } = copied(edition);
    rollInitiative(battle, battle.fighters, [], rolls([20, 20], [1, 20], [1, 20]));
    const order = [...battle.fighters].sort((a, b) => b.initiative - a.initiative).map(({ id }) => id);
    expect(order.indexOf(copy.id)).toBe(order.indexOf(me.id) + 1);
  });

  it.each(EDITIONS)('melts at no hit points, and as another is made (%s)', (edition) => {
    const { battle, me, copy } = copied(edition);
    make(battle, me, 'friend');
    expect(copy.dead).toBe(true);
    const next = copyIn(battle);
    expect(next).not.toBe(copy);
    const beats = hurt(battle, next, [{ type: 'fire', amount: 999 }], { name: 'Test' }, rolls());
    expect(beats.some(({ is }) => is === 'vanish')).toBe(true);
    expect(next.dead).toBe(true);
  });

  it.each(EDITIONS)('is made again as it was out of what the room keeps (%s)', (edition) => {
    const { battle, copy } = copied(edition);
    const kept = JSON.parse(JSON.stringify(copy.called)) as NonNullable<Fighter['called']>;
    expect(battle.bestiary!.of(kept)).toEqual(copy.creature);
  });
});

describe('a copy that has been hurt', () => {
  it('regains hit points but no slots by resting, by the older rules', () => {
    const { copy } = copied('5.1', heroOf('wizard', 5, '5.1'));
    copy.used = { 'slot:1': 4, 'slot:3': 2 };
    copy.hp = 1;
    restShort(copy, rolls());
    restLong(copy, '5.1');
    expect(copy.hp).toBe(copy.maxHp);
    expect(copy.used).toMatchObject({ 'slot:1': 4, 'slot:3': 2 });
  });

  it('has nothing of a rest nor of any healing by the newer rules', () => {
    const { battle, copy, me } = copied('5.2.1', heroOf('wizard', 5, '5.2.1'));
    copy.used = { 'slot:1': 4, hitDice: 2 };
    copy.hp = 1;
    restShort(copy, rolls());
    restLong(copy, '5.2.1');
    heal(battle, copy, 10, 'Test', me.id);
    expect(copy).toMatchObject({ hp: 1, used: { 'slot:1': 4, hitDice: 2 } });
  });

  it('is repaired as its caster rests long, for 100 pieces of gold a hit point, as far as they go', () => {
    const { battle, me, copy } = copied('5.2.1');
    copy.hp = 5;
    battle.purse = 350;
    battle.leisure = true;
    expect(repairDeeds(battle, me).map(({ name }) => name)).toEqual([REPAIR]);
    expect(repairAtRest(battle, [me])).toEqual([]);
    me.repairs = true;
    expect(repairDeeds(battle, me).map(({ name }) => name)).toEqual(['Leave Simulacrum Unrepaired']);
    expect(repairAtRest(battle, [me])).toMatchObject([{ is: 'heal', who: copy.id, amount: 3, hp: 8 }]);
    expect(battle.purse).toBe(50);
    expect(me.repairs).toBeUndefined();
    expect(repairDeeds(battle, me)).toEqual([]);
  });

  it('is repaired by none of that in a fight, nor by the older rules', () => {
    const { battle, me, copy } = copied('5.1');
    copy.hp = 5;
    battle.leisure = true;
    expect(repairDeeds(battle, me)).toEqual([]);
    battle.edition = '5.2.1';
    expect(repairDeeds(battle, me)).toHaveLength(1);
    battle.leisure = undefined;
    expect(repairDeeds(battle, me)).toEqual([]);
  });

  it('stays unchanged where the one it is of is hurt', () => {
    const { battle, friend, copy } = copied('5.2.1', dummy({ hp: 40 }));
    hurt(battle, friend, [{ type: 'fire', amount: 15 }], { name: 'Test' }, rolls());
    expect(copy).toMatchObject({ hp: 20, at: expect.any(Number) as number });
    expect(copy.at).not.toBe(cell(6, 5));
  });
});
