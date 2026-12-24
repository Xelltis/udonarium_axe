import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { asideUsesOf, doAside, secondsAside } from '@axe/domain/rules5e/casting-aside';
import { type HandUse, handUsesOf } from '@axe/domain/rules5e/hand';
import { ritualsFor } from '@axe/domain/rules5e/leisurely';
import type { SpellsAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { facing, heroOf, knowing } from '@axe/testing/rules5e-adventurers';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

/** What there is to cast of a spell with no fight on. */
function castsOf(battle: Battle, who: Fighter, spell: string): HandUse[] {
  return asideUsesOf(battle, who).filter(({ name }) => name === spell);
}

function spellsActionOf({ creature }: Fighter): SpellsAction {
  const found = creature.actions?.find((one): one is SpellsAction => one.kind === 'spells');
  if (!found) throw new Error('casts nothing');
  return found;
}

/** Has somebody cast a spell with no fight on, the first way there is or the one picked out. */
function castAside(
  battle: Battle,
  who: Fighter,
  spell: string,
  targets: readonly string[] = [],
  isOne: (use: HandUse) => boolean = () => true,
  draw: Draw = rolls(),
  at?: number
): Beat[] {
  const use = castsOf(battle, who, spell).find((one) => one.isReady && isOne(one));
  const beats = use && doAside(battle, who, { key: use.key, targets, ...(at === undefined ? {} : { at }) }, draw);
  if (!beats) throw new Error(`${spell} cannot be cast`);
  return beats;
}

describe('casting with no fight on', () => {
  it('offers what only words tell of, which a turn in a fight does not, and what takes minutes in one go', () => {
    const { battle, me } = facing(casterOf({ 'raise-dead': 5, druidcraft: 0 }));
    const inFight = handUsesOf(battle, me).filter(({ sort }) => sort === 'spell');
    expect(inFight.map(({ name, chants }) => [name, chants])).toEqual([['raise-dead', 600]]);
    expect(castsOf(battle, me, 'raise-dead').map(({ chants }) => chants)).toEqual([undefined]);
    expect(castsOf(battle, me, 'druidcraft').length).toBeGreaterThan(0);
  });

  it('leaves out what is meant for a foe and what is cast as a reaction', () => {
    const { battle, me } = facing(casterOf({ 'guiding-bolt': 1, 'feather-fall': 1, 'cure-wounds': 1 }));
    expect(asideUsesOf(battle, me).flatMap(({ name, sort }) => (sort === 'spell' ? [name] : []))).toContain(
      'cure-wounds'
    );
    expect(castsOf(battle, me, 'guiding-bolt')).toEqual([]);
    expect(castsOf(battle, me, 'feather-fall')).toEqual([]);
    expect(asideUsesOf(battle, me).some(({ sort }) => sort === 'blow' || sort === 'plain')).toBe(false);
  });

  it('heals out of a slot, taking a round, and leaves the turn and the reactions as they were', () => {
    const { battle, me, foe, friend } = facing(casterOf({ 'cure-wounds': 1 }));
    battle.turn = '';
    friend.hp = 1;
    const [use] = castsOf(battle, me, 'cure-wounds');
    expect(secondsAside(battle, me, use.key)).toBe(6);
    castAside(battle, me, 'cure-wounds', ['friend']);
    expect(friend.hp).toBeGreaterThan(1);
    expect(me.used['slot:1']).toBe(1);
    expect(me.spent.action).toBeUndefined();
    expect(battle).toMatchObject({ turn: '' });
    expect(battle.leisure).toBeUndefined();
    expect(foe.reacted).toBeUndefined();
  });

  it('is not countered by a foe who has not noticed', () => {
    const { battle, me, friend } = facing(casterOf({ 'cure-wounds': 1 }), '5.2.1', {
      actions: casterOf({ counterspell: 3 }).actions,
    });
    friend.hp = 1;
    const beats = castAside(battle, me, 'cure-wounds', ['friend'], ({ slot }) => slot === 3);
    expect(beats.some((beat) => beat.is === 'use' && beat.spell === 'counterspell')).toBe(false);
    expect(friend.hp).toBeGreaterThan(1);
  });

  it('has no foe who has not noticed cut a check of the caster short', () => {
    const { battle, me, foe, friend } = facing(casterOf({ 'dispel-magic': 3 }), '5.2.1', heroOf('bard', 7, '5.2.1'));
    friend.effects.push({ name: 'hold-person', from: 'foe', level: 6, condition: 'paralyzed' });
    castAside(battle, me, 'dispel-magic', ['friend'], () => true, rolls([14, 20]));
    expect(friend.effects).toEqual([]);
    expect(foe.reacted).toBeUndefined();
  });

  it('lets go of what the caster concentrated on for a casting of a minute or more, and not for an action', () => {
    const { battle, me } = facing(casterOf({ bless: 1, augury: 2, 'cure-wounds': 1 }));
    castAside(battle, me, 'bless', ['me', 'friend']);
    expect(me.holding).toBe('bless');
    castAside(battle, me, 'cure-wounds', ['me']);
    expect(me.holding).toBe('bless');
    const use = castsOf(battle, me, 'augury').find(({ slot }) => slot)!;
    expect(secondsAside(battle, me, use.key)).toBe(60);
    castAside(battle, me, 'augury', [], ({ slot }) => slot !== undefined, rolls(), me.at);
    expect(me.holding).toBeUndefined();
    expect(me.effects.some(({ name }) => name === 'bless')).toBe(false);
  });

  it('puts an end to a spell of the caster', () => {
    const { battle, me, friend } = facing(casterOf({ 'mage-armor': 1 }));
    castAside(battle, me, 'mage-armor', ['friend']);
    expect(friend.effects.map(({ name }) => name)).toContain('mage-armor');
    const over = asideUsesOf(battle, me).find(({ sort }) => sort === 'dismiss');
    doAside(battle, me, { key: over!.key }, rolls());
    expect(friend.effects.map(({ name }) => name)).not.toContain('mage-armor');
  });
});

describe('rituals', () => {
  it('casts a spell at hand as a ritual ten minutes longer, at its own level and out of no slot', () => {
    const { battle, me } = facing(casterOf({ 'detect-magic': 1 }));
    const [slot, ritual] = ['slot', 'ritual'].map((by) =>
      castsOf(battle, me, 'detect-magic').find((use) => (by === 'ritual') === (use.ritual === true))
    );
    expect(secondsAside(battle, me, slot!.key)).toBe(6);
    expect(secondsAside(battle, me, ritual!.key)).toBe(606);
    me.used = { 'slot:1': 4, 'slot:2': 3, 'slot:3': 3, 'slot:4': 3, 'slot:5': 2 };
    me.used = { ...me.used, 'slot:6': 1, 'slot:7': 1, 'slot:8': 1, 'slot:9': 1 };
    const before = { ...me.used };
    const beats = castAside(battle, me, 'detect-magic', [], ({ ritual: isOne }) => isOne === true);
    expect(beats[0]).toMatchObject({ is: 'use', spell: 'detect-magic', ritual: true });
    expect(beats[0]).not.toHaveProperty('slot');
    expect(me.used).toEqual(before);
  });

  it('has only a spell with the tag cast so, and none in a fight', () => {
    const { battle, me } = facing(casterOf({ 'cure-wounds': 1, 'detect-magic': 1 }));
    expect(castsOf(battle, me, 'cure-wounds').some(({ ritual }) => ritual)).toBe(false);
    expect(handUsesOf(battle, me).some(({ ritual }) => ritual)).toBe(false);
  });

  it('is let by four callings alone by the older rules', () => {
    const { spells } = rulesShelf('5.1');
    for (const role of ['bard', 'cleric', 'druid', 'wizard'])
      expect(ritualsFor(role, '5.1', spells)).toEqual({ own: true });
    for (const role of ['paladin', 'ranger', 'sorcerer', 'warlock'])
      expect(ritualsFor(role, '5.1', spells)).toBeUndefined();
  });

  it('is there by the older rules for the spells of the calling, and not for those of its people', () => {
    const known = [
      { spell: 'detect-magic', slot: 1, of: 'cleric' },
      { spell: 'speak-with-animals', slot: 1 },
    ];
    const { battle, me } = facing(knowing(heroOf('cleric', 3, '5.1'), known, { 1: 2 }), '5.1');
    expect(castsOf(battle, me, 'detect-magic').some(({ ritual }) => ritual)).toBe(true);
    expect(castsOf(battle, me, 'speak-with-animals').some(({ ritual }) => ritual)).toBe(false);
    const learnt = spellsActionOf(facing(heroOf('cleric', 3, '5.1'), '5.1').me).spells;
    expect(learnt.filter(({ slot }) => slot).every(({ of }) => of === 'cleric')).toBe(true);
  });

  it('is there for a sorcerer who knows the spell by the newer rules alone', () => {
    for (const [edition, isThere] of [
      ['5.2.1', true],
      ['5.1', false],
    ] as const) {
      const known = [{ spell: 'detect-magic', slot: 1, of: 'sorcerer' }];
      const { battle, me } = facing(knowing(heroOf('sorcerer', 3, edition), known, { 1: 2 }), edition);
      expect(castsOf(battle, me, 'detect-magic').some(({ ritual }) => ritual)).toBe(isThere);
      expect(castsOf(battle, me, 'detect-magic').some(({ slot }) => slot === 1)).toBe(true);
    }
  });

  it('lets a wizard cast one of its book it has not at hand, which it cannot cast otherwise', () => {
    const { battle, me } = facing(heroOf('wizard', 9));
    const { rituals, spells } = spellsActionOf(me);
    const only = rituals!.book!.find((id) => !spells.some((one) => one.spell === id));
    expect(only).toBeDefined();
    const casts = castsOf(battle, me, only!);
    expect(casts.length).toBeGreaterThan(0);
    expect(casts.every(({ ritual, slot }) => ritual === true && slot === undefined)).toBe(true);
  });
});

describe('what a spell uses up', () => {
  it('is taken out of what the party has, and keeps it from being cast where that is not enough', () => {
    const { battle, me, friend } = facing(casterOf({ revivify: 3 }));
    friend.dead = true;
    friend.hp = 0;
    expect(castsOf(battle, me, 'revivify').some(({ isReady }) => isReady)).toBe(true);
    battle.goods = { 'material/diamond/50': 6, rope: 1 };
    battle.purse = 5000;
    const [use] = castsOf(battle, me, 'revivify');
    expect([use.isReady, use.lacks]).toEqual([false, [{ stuff: 'diamond', gp: 300, used: true }]]);
    battle.goods = { 'material/diamond/500': 1, 'material/diamond/300': 1, rope: 1 };
    expect(castsOf(battle, me, 'revivify')[0].lacks).toBeUndefined();
    castAside(battle, me, 'revivify', ['friend']);
    expect(friend.dead).toBeUndefined();
    expect([battle.purse, battle.goods]).toEqual([5000, { 'material/diamond/500': 1, rope: 1 }]);
  });

  it('is not asked of a foe', () => {
    const battle = battleOf([
      ['foe', casterOf({ revivify: 3 }), 5, 5],
      ['foe2', dummy(), 6, 5],
      ['me', dummy(), 12, 5],
    ]);
    battle.purse = 0;
    fighterIn(battle, 'foe2').dead = true;
    expect(castsOf(battle, fighterIn(battle, 'foe'), 'revivify').some(({ isReady }) => isReady)).toBe(true);
  });
});

describe('riding with no fight on', () => {
  /** Somebody of the older rules beside a warhorse of its side. */
  function besideHorse(): { battle: Battle; me: Fighter; mount: Fighter } {
    const battle = battleOf(
      [
        ['me', dummy(), 5, 5],
        ['horse', rulesShelf('5.1').monster('warhorse'), 6, 5],
      ],
      { edition: '5.1' }
    );
    return { battle, me: fighterIn(battle, 'me'), mount: fighterIn(battle, 'horse') };
  }
  const keysOf = (battle: Battle, who: Fighter): string[] =>
    asideUsesOf(battle, who)
      .filter(({ sort, key }) => sort === 'mount' || ['getOff', 'reins'].includes(key))
      .map(({ key }) => key);

  it('has one get on, lead the mount or not, and get down to a cell beside it, each in the time of an action', () => {
    const { battle, me, mount } = besideHorse();
    expect(keysOf(battle, me)).toEqual(['lead/horse', 'ride/horse']);
    expect(doAside(battle, me, { key: 'lead/horse' }, rolls())).toMatchObject([{ is: 'mounts', on: 'horse' }]);
    expect(me.riding).toMatchObject({ on: 'horse', leads: true });
    expect(keysOf(battle, me)).toEqual(['getOff', 'reins']);
    expect(doAside(battle, me, { key: 'reins' }, rolls())).toEqual([
      { is: 'reins', who: 'me', on: 'horse', leads: false },
    ]);
    expect(['lead/horse', 'reins', 'getOff'].map((key) => secondsAside(battle, me, key))).toEqual([6, 6, 6]);

    const beside = mount.at - 1;
    expect(doAside(battle, me, { key: 'getOff' }, rolls())).toBeNull();
    expect(doAside(battle, me, { key: 'getOff', at: mount.at + 5 }, rolls())).toBeNull();
    expect(doAside(battle, me, { key: 'getOff', at: beside }, rolls())).toMatchObject([
      { is: 'dismounts', how: 'down' },
    ]);
    expect([me.riding, me.at]).toEqual([undefined, beside]);
  });

  it('has nobody spur the mount on, which there is no turn for', () => {
    const { battle, me } = besideHorse();
    doAside(battle, me, { key: 'lead/horse' }, rolls());
    expect(asideUsesOf(battle, me).filter(({ by }) => by === 'horse')).toEqual([]);
  });
});
