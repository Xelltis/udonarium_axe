import { PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn, hasCondition } from '@axe/domain/rules5e/battle';
import { ETHEREAL, GROUND } from '@axe/domain/rules5e/battle-ground';
import { feetLeft } from '@axe/domain/rules5e/conditions';
import { waysDown } from '@axe/domain/rules5e/descending';
import { doByHand, HAND_WALK, handHeights, handReach } from '@axe/domain/rules5e/hand';
import { bring, pushTo } from '@axe/domain/rules5e/harm';
import { highestLeap } from '@axe/domain/rules5e/high-jumps';
import { leaderOf, mountLedBy, thoseOn } from '@axe/domain/rules5e/mounted';
import {
  cellsToGetOff,
  getOff,
  getOn,
  hasBack,
  mayGetOn,
  mayLead,
  mayTurnReins,
  mountsBeside,
  sitOn,
  turnReins,
} from '@axe/domain/rules5e/riding';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { fallIn, groundAfter } from '@axe/domain/rules5e/snares';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { stepTo, walk } from '@axe/domain/rules5e/walking';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 20;
const on = (col: number, row = 5): number => row * COLS + col;
const BOTH = ['5.1', '5.2.1'] as const;

/** Somebody beside a horse of its own side, a foe far off. */
function withHorse(edition: RulesEdition, horse = 'warhorse'): { battle: Battle; me: Fighter; mount: Fighter } {
  const battle = battleOf(
    [
      ['me', dummy(), 5, 5],
      ['horse', rulesShelf(edition).monster(horse), 6, 5],
      ['foe', dummy(), 17, 5],
    ],
    { edition }
  );
  const [me, mount] = [fighterIn(battle, 'me'), fighterIn(battle, 'horse')];
  mount.clad = ['saddle-exotic'];
  beginTurn(battle, me, rolls());
  return { battle, me, mount };
}

/** The same, with that one on the horse, and all of its own feet to spend again. */
function mounted(edition: RulesEdition, leads = true, horse = 'warhorse'): ReturnType<typeof withHorse> {
  const at = withHorse(edition, horse);
  getOn(at.battle, at.me, at.mount, leads, rolls());
  at.me.spent = freshTurn();
  return at;
}

const isOf = <Is extends Beat['is']>(beats: readonly Beat[], is: Is): Extract<Beat, { is: Is }>[] =>
  beats.filter((beat): beat is Extract<Beat, { is: Is }> => beat.is === is);

describe.each(BOTH)('a mount on the wing, by the rules of %s', (edition) => {
  it('goes as high up as whoever leads it has it go, with that one on its back', () => {
    const { battle, me, mount } = mounted(edition);
    expect(handHeights(battle, me)).toBeNull();
    mount.effects.push({ name: 'fly', from: 'me', boon: { fly: 60 } });
    expect(handHeights(battle, me)).toMatchObject({ now: 0, least: 0, most: 60 });
    expect(handReach(battle, me, 30).cells).toContain(me.at);
    const beats = doByHand(battle, me, { key: HAND_WALK, to: me.at, aloft: 30 }, rolls());
    expect(isOf(beats ?? [], 'walk')[0]).toMatchObject({ who: 'horse', how: 'fly' });
    expect([mount.up, me.up, mount.spent.feet]).toEqual([30, 30, 30]);
  });
});

describe.each(BOTH)('getting on the back of another, by the rules of %s', (edition) => {
  it('takes half of one’s speed, and has one be where the mount is', () => {
    const { battle, me, mount } = withHorse(edition);
    expect(mountsBeside(battle, me)).toEqual([mount]);
    const beats = getOn(battle, me, mount, true, rolls());
    expect(isOf(beats, 'mounts')).toEqual([{ is: 'mounts', who: 'me', on: 'horse', way: [on(5), on(6)], leads: true }]);
    expect(me).toMatchObject({ at: mount.at, span: 2, spent: { feet: 15 } });
  });

  it('is for one that has the feet for it, beside a mount that is larger, up, near and of its side', () => {
    const { battle, me, mount } = withHorse(edition);
    const mayWith = (change: () => void, back: () => void): boolean => {
      change();
      const may = mayGetOn(battle, me, mount);
      back();
      return may;
    };
    expect(mayGetOn(battle, me, mount)).toBe(true);
    expect(
      mayWith(
        () => (me.spent.feet = 20),
        () => (me.spent.feet = 0)
      )
    ).toBe(false);
    expect(
      mayWith(
        () => (mount.at = on(7)),
        () => (mount.at = on(6))
      )
    ).toBe(false);
    expect(
      mayWith(
        () => (mount.side = 'foes'),
        () => (mount.side = me.side)
      )
    ).toBe(false);
    expect(
      mayWith(
        () => (mount.creature = { ...mount.creature, size: 'medium' }),
        () => (mount.creature = { ...mount.creature, size: 'large' })
      )
    ).toBe(false);
    expect(
      mayWith(
        () => bring(battle, mount, { is: 'prone' }, { name: 'x', by: 'foe' }),
        () => (mount.effects = [])
      )
    ).toBe(false);
    expect(
      mayWith(
        () => bring(battle, me, { is: 'prone' }, { name: 'x', by: 'foe' }),
        () => (me.effects = [])
      )
    ).toBe(false);
    expect(mayGetOn(battle, me, mount)).toBe(true);
  });

  it.each<[string, (at: ReturnType<typeof withHorse>) => void]>([
    ['is swayed to the side of those it was not on', ({ mount }) => (mount.home = 'foes')],
    ['rides another itself', ({ mount }) => (mount.riding = { on: 'foe', at: mount.at })],
    ['is on another plane', ({ mount }) => (mount.within = ETHEREAL)],
    ['is ten feet up', ({ mount }) => (mount.up = 10)],
    [
      'is to bear one that bears another',
      ({ battle, me }) => (fighterIn(battle, 'foe').riding = { on: 'me', at: me.at }),
    ],
  ])('is not to be had of one that %s', (_, change) => {
    const at = withHorse(edition);
    change(at);
    expect([mayGetOn(at.battle, at.me, at.mount), mountsBeside(at.battle, at.me)]).toEqual([false, []]);
  });

  it('may be had of one five feet up, to be as high up as that', () => {
    const { battle, me, mount } = withHorse(edition, 'griffon');
    mount.up = 5;
    getOn(battle, me, mount, false, rolls());
    expect([me.riding?.on, me.up]).toEqual(['horse', 5]);
  });

  it('is on nothing without a back to it: no swarm, of beasts though it be', () => {
    const shelf = rulesShelf(edition);
    expect(['swarm-of-bats', 'giant-bat'].map((id) => shelf.monster(id).type)).toEqual(['beast', 'beast']);
    expect(hasBack(shelf.monster('swarm-of-bats'))).toBe(false);
    expect(hasBack(shelf.monster('giant-bat'))).toBe(true);
  });

  it('is somebody’s to lead at no word of a trained mount', () => {
    const { asked, battle } = askedThrough(
      () => withHorse(edition).battle,
      (one, draw) => getOn(one, fighterIn(one, 'me'), fighterIn(one, 'horse'), true, draw),
      rolls()
    );
    expect(asked).toEqual([]);
    expect(fighterIn(battle, 'me').riding).toMatchObject({ on: 'horse', leads: true });
  });

  it('begins no turn of the mount, nor puts it in any order, with no fight on', () => {
    const { battle, me, mount } = withHorse(edition);
    battle.leisure = true;
    const { initiative } = mount;
    getOn(battle, me, mount, true, rolls());
    expect([me.riding?.leads, mount.ledIn, mount.initiative]).toEqual([true, undefined, initiative]);
  });

  it('has one let go of a wall it held on to, and be on the ceiling where its mount is', () => {
    const { me, mount } = withHorse(edition);
    me.climbing = true;
    Object.assign(mount, { up: 20, overhead: true });
    sitOn(me, mount);
    expect(me).toMatchObject({ at: mount.at, up: 20, overhead: true, climbing: undefined });
  });

  it('has one that leads its mount go by the feet of that, and one that does not go nowhere', () => {
    const { battle, me, mount } = mounted(edition);
    expect(feetLeft(battle, me)).toBe(60);
    const beats = walk(battle, me, [on(6), on(7), on(8)], feetLeft(battle, me), rolls());
    expect(isOf(beats, 'walk').map(({ who, way }) => [who, way])).toEqual([
      ['horse', [on(6), on(7), on(8)]],
      ['me', [on(6), on(7), on(8)]],
    ]);
    expect([me.at, mount.at, feetLeft(battle, me), battle.turn]).toEqual([on(8), on(8), 50, 'me']);
    expect(me.spent.feet).toBe(0);

    const loose = mounted(edition, false);
    expect(feetLeft(loose.battle, loose.me)).toBe(0);
    expect(walk(loose.battle, loose.me, [on(6), on(7)], 60, rolls())).toEqual([]);
  });

  it('has one get down beside its mount again for half its speed, as large as it is', () => {
    const { battle, me, mount } = mounted(edition);
    const cells = cellsToGetOff(battle, me);
    expect(cells).toContain(on(5));
    expect(cells).not.toContain(on(7));
    expect(cells).not.toContain(on(9));
    const beats = getOff(battle, me, on(5));
    expect(isOf(beats, 'dismounts')).toEqual([
      { is: 'dismounts', who: 'me', from: 'horse', how: 'down', way: [on(6), on(5)] },
    ]);
    expect(me).toMatchObject({ at: on(5), span: 1, riding: undefined, spent: { feet: 15 } });
    expect(mount.at).toBe(on(6));
    expect(mayGetOn(battle, me, mount)).toBe(edition !== '5.1');
  });

  it('has nobody get down through what force shuts the two of them in', () => {
    const { battle, me } = mounted(edition);
    const mage = { ...fighterIn(battle, 'foe'), id: 'mage', at: on(6, 10), creature: casterOf({ forcecage: 7 }) };
    battle.fighters.push({ ...mage, effects: [], spent: freshTurn() });
    const caster = fighterIn(battle, 'mage');
    const box = usesOf(battle, caster, 'action').find(({ cast }) => cast?.way === 'box-10');
    expect(cellsToGetOff(battle, me).length).toBeGreaterThan(0);
    perform(battle, caster, box!, { at: on(6) }, rolls([1, 20]));
    expect(battle.ground.shells).toHaveLength(1);
    expect(cellsToGetOff(battle, me)).toEqual([]);
  });

  it('has the mount one leads take its turn within one’s own, once a round, and not its own', () => {
    const { battle, me, mount } = mounted(edition);
    endTurn(battle, me, rolls());
    battle.round = 2;
    mount.spent.feet = 60;
    beginTurn(battle, me, rolls());
    expect([mount.ledIn, mount.spent.feet, battle.turn]).toEqual([{ by: 'me', round: 2 }, 0, 'me']);
  });

  it('keeps one’s seat on a save as the mount is pushed, or falls off where it was', () => {
    const kept = mounted(edition);
    pushTo(kept.battle, kept.mount, [on(6), on(7), on(8)]);
    settleStanding(kept.battle, rolls([10, 20]));
    expect([kept.me.at, kept.me.riding?.on]).toEqual([on(8), 'horse']);

    const lost = mounted(edition);
    pushTo(lost.battle, lost.mount, [on(6), on(7), on(8)]);
    const beats = settleStanding(lost.battle, rolls([9, 20]));
    expect(isOf(beats, 'save')).toMatchObject([{ who: 'me', name: 'seat', ability: 'dex', dc: 10, made: false }]);
    expect([lost.me.riding, hasCondition(lost.me, 'prone')]).toEqual([undefined, true]);
    expect([on(6), on(7), on(6, 6), on(7, 6)]).toContain(lost.me.at);
  });
});

/** Lays the condition on somebody that a blow would, and has what comes of it happen. */
function fell(battle: Battle, one: Fighter, ...dice: [number, number][]): Beat[] {
  return [
    ...bring(battle, one, { is: 'prone' }, { name: 'Test', by: 'foe' }),
    ...settleStanding(battle, rolls(...dice)),
  ];
}

describe.each(BOTH)('coming off a mount, by the rules of %s', (edition) => {
  it('has whoever is knocked prone in the saddle keep it on a save, up again, or fall off', () => {
    const kept = mounted(edition);
    fell(kept.battle, kept.me, [10, 20]);
    expect([kept.me.riding?.on, hasCondition(kept.me, 'prone')]).toEqual(['horse', false]);
    const lost = mounted(edition);
    const beats = fell(lost.battle, lost.me, [9, 20]);
    expect(isOf(beats, 'dismounts')).toMatchObject([{ who: 'me', how: 'thrown' }]);
    expect([lost.me.riding, hasCondition(lost.me, 'prone'), lost.me.span]).toEqual([undefined, true, 1]);
  });

  it('throws whoever has no hit points left, be it dead', () => {
    for (const isDead of [false, true]) {
      const { battle, me } = mounted(edition);
      me.hp = 0;
      if (isDead) me.dead = true;
      expect(isOf(settleStanding(battle, rolls()), 'dismounts')).toMatchObject([{ who: 'me', how: 'thrown' }]);
      expect([me.riding, me.span]).toEqual([undefined, 1]);
    }
  });

  it('has one be off a mount that is gone, on its feet and at no save, and tells nothing of one that is gone itself', () => {
    const left = mounted(edition);
    left.mount.gone = true;
    const beats = settleStanding(left.battle, rolls());
    expect([isOf(beats, 'dismounts'), isOf(beats, 'save')]).toMatchObject([[{ who: 'me', how: 'parted' }], []]);
    expect([left.me.riding, left.me.span, hasCondition(left.me, 'prone')]).toEqual([undefined, 1, false]);
    const gone = mounted(edition);
    gone.me.gone = true;
    expect(isOf(settleStanding(gone.battle, rolls()), 'dismounts')).toEqual([]);
    expect([gone.me.riding, gone.me.span]).toEqual([undefined, 1]);
  });

  it.each<[string, (at: ReturnType<typeof withHorse>) => void, Partial<Fighter>]>([
    ['is pushed out of the saddle', ({ battle, me }) => pushTo(battle, me, [on(6), on(5), on(4)]), { at: on(4) }],
    [
      'is lifted up out of it',
      ({ me }) => {
        me.up = 20;
        me.effects.push({ name: 'telekinesis', from: 'foe', holdsUp: true });
      },
      { up: 20 },
    ],
    [
      'goes to another plane',
      ({ me }) => me.effects.push({ name: 'etherealness', from: 'me', boon: { ethereal: true } }),
      { within: ETHEREAL },
    ],
  ])('parts whoever %s from a mount that stays where it is', (_, change, where) => {
    const at = mounted(edition);
    change(at);
    const beats = settleStanding(at.battle, rolls([1, 20]));
    expect(isOf(beats, 'dismounts')).toMatchObject([{ who: 'me', how: 'parted' }]);
    expect(isOf(beats, 'save')).toEqual([]);
    expect(at.me).toMatchObject({ ...where, riding: undefined, span: 1 });
    expect(at.mount).toMatchObject({ at: on(6) });
  });

  it.each<[string, (mount: Fighter) => void]>([
    ['is no larger than its rider any more', (mount) => (mount.creature = { ...mount.creature, size: 'medium' })],
    ['is swayed to the other side', (mount) => Object.assign(mount, { home: 'party', side: 'foes' })],
  ])('has one be off a mount that %s, on its feet', (_, change) => {
    const { battle, me, mount } = mounted(edition);
    change(mount);
    expect(isOf(settleStanding(battle, rolls([1, 20])), 'dismounts')).toMatchObject([{ who: 'me', how: 'parted' }]);
    expect(hasCondition(me, 'prone')).toBe(false);
  });

  it('asks a save as a mount is lifted, and none as it goes up or down in its own turn or that of its leader', () => {
    const saves = (turn: string, leads: boolean): number => {
      const { battle, mount } = mounted(edition, leads, leads ? 'warhorse' : 'griffon');
      battle.turn = turn;
      mount.up = 20;
      if (leads) mount.effects.push({ name: 'fly', from: 'me', boon: { fly: 60 } });
      return isOf(settleStanding(battle, rolls([20, 20])), 'save').length;
    };
    expect(saves('horse', false)).toBe(0);
    expect(saves('me', true)).toBe(0);
    expect([saves('foe', false), saves('foe', true)]).toEqual([1, 1]);
  });

  it('falls after a mount down a pit nobody knew of, to the floor of it beside that, and is hurt by its own fall', () => {
    const { battle, me, mount } = mounted(edition);
    const cells = [9, 10, 11].flatMap((col) => [5, 6, 7].map((row) => on(col, row)));
    const pit = { id: 'p', kind: 'pit' as const, cells, tier: 1 };
    battle.snares = [pit];
    battle.ground = groundAfter(battle.ground, battle.snares);
    const beats = walk(
      battle,
      me,
      [6, 7, 8, 9, 10].map((col) => on(col)),
      60,
      rolls()
    );
    expect(isOf(beats, 'hurt').map(({ who }) => who)).toEqual(['horse', 'me']);
    expect(isOf(beats, 'dismounts')).toMatchObject([{ who: 'me', how: 'parted' }]);
    expect([me.up, mount.up, me.riding, me.span]).toEqual([-30, -30, undefined, 1]);
    expect(cells).toContain(me.at);
    const under = [mount.at, mount.at + 1, mount.at + COLS, mount.at + COLS + 1];
    expect(under).not.toContain(me.at);
  });

  it('has its mount go no farther as a trap on their way fells it out of the saddle', () => {
    const { battle, me, mount } = mounted(edition);
    me.hp = 1;
    mount.hp = 200;
    battle.snares = [{ id: 't', kind: 'statue', cells: [on(10)], from: on(12), tier: 0 }];
    battle.ground.cells[on(12)] |= GROUND.solid;
    walk(battle, me, [on(6), on(7), on(8), on(9), on(9, 6), on(9, 7)], 60, rolls());
    expect([me.hp, me.riding, mount.hp > 0, mount.at]).toEqual([0, undefined, true, on(9)]);
  });

  it('falls once where the ground opens under the two of them, each by itself', () => {
    const { battle, me, mount } = mounted(edition);
    const cells = [5, 6, 7, 8].flatMap((col) => [5, 6, 7].map((row) => on(col, row)));
    const pit = { id: 'p', kind: 'pit' as const, cells, tier: 1, sprung: 1, known: true };
    battle.snares = [pit];
    battle.ground = groundAfter(battle.ground, battle.snares);
    const beats = [mount, me].flatMap((one) => fallIn(battle, pit, one, rolls()));
    beats.push(...settleStanding(battle, rolls()));
    expect(isOf(beats, 'hurt').map(({ who }) => who)).toEqual(['horse', 'me']);
    expect([me.up, me.riding, me.span, cells.includes(me.at)]).toEqual([-30, undefined, 1, true]);
  });

  it('falls where its mount lies, where a pit has room for nothing else', () => {
    const { battle, me, mount } = mounted(edition);
    const cells = [on(6), on(7), on(6, 6), on(7, 6)];
    const pit = { id: 'p', kind: 'pit' as const, cells, tier: 1, sprung: 1, known: true };
    battle.snares = [pit];
    battle.ground = groundAfter(battle.ground, battle.snares);
    fallIn(battle, pit, mount, rolls());
    settleStanding(battle, rolls());
    expect([me.at, me.up, me.riding]).toEqual([mount.at, -30, undefined]);
    expect(me.hp).toBeLessThan(me.maxHp);
  });

  it('falls down a pit after a mount that is pushed over it, and is hurt by that as well', () => {
    const { battle, me, mount } = mounted(edition);
    const cells = [on(9), on(10), on(9, 6), on(10, 6)];
    battle.snares = [{ id: 'p', kind: 'pit', cells, tier: 1, sprung: 1, known: true }];
    battle.ground = groundAfter(battle.ground, battle.snares);
    pushTo(battle, mount, [on(6), on(7), on(8), on(9)]);
    const beats = settleStanding(battle, rolls());
    expect(isOf(beats, 'hurt').map(({ who }) => who)).toEqual(expect.arrayContaining(['horse', 'me']));
    expect(me.riding).toBeUndefined();
    expect(me.up).toBeLessThan(0);
    expect(cells).toContain(me.at);
  });

  it('falls with a mount that is felled in the air', () => {
    const { battle, me, mount } = mounted(edition, false, 'griffon');
    mount.up = 40;
    battle.turn = mount.id;
    settleStanding(battle, rolls());
    expect(me.up).toBe(40);
    battle.turn = 'foe';
    fell(battle, mount, [20, 20]);
    expect([me.riding, me.up ?? 0, mount.up ?? 0]).toEqual([undefined, 0, 0]);
    expect(me.hp).toBeLessThan(me.maxHp);
  });

  it('stays behind where its mount teleports, and leaves it where it does so itself', () => {
    const away = mounted(edition);
    stepTo(away.battle, away.mount, on(12), rolls());
    expect([away.me.riding, away.me.at, away.mount.at]).toEqual([undefined, on(6), on(12)]);
    const off = mounted(edition);
    stepTo(off.battle, off.me, on(12), rolls());
    expect([off.me.riding, off.me.at, off.me.span, off.mount.at]).toEqual([undefined, on(12), 1, on(6)]);
  });

  it('makes room for two on one back, only the first of whom leads', () => {
    const { battle, me, mount } = mounted(edition);
    const other = {
      ...fighterIn(battle, 'foe'),
      id: 'other',
      side: 'party',
      at: on(8),
      effects: [],
      spent: freshTurn(),
    };
    battle.fighters.push(other as Fighter);
    const two = fighterIn(battle, 'other');
    const third = { ...two, id: 'third', at: on(6, 7), effects: [], spent: freshTurn() };
    battle.fighters.push(third);
    battle.turn = 'other';
    getOn(battle, two, mount, true, rolls());
    expect([two.riding?.on, two.riding?.leads, me.riding?.leads]).toEqual(['horse', undefined, true]);
    expect(thoseOn(battle, mount).map(({ id }) => id)).toEqual(['me', 'other']);
    battle.fighters.reverse();
    expect(thoseOn(battle, mount).map(({ id }) => id)).toEqual(['me', 'other']);
    expect(mayGetOn(battle, third, mount)).toBe(false);
    battle.turn = 'me';
    walk(battle, me, [on(6), on(7)], 60, rolls());
    expect([me.at, two.at, mount.at]).toEqual([on(7), on(7), on(7)]);
  });
});

describe('a mount that is knocked prone', () => {
  it('has whoever is on it land on their feet with their reaction by the older rules, or fall', () => {
    const { battle, me, mount } = mounted('5.1');
    const beats = fell(battle, mount);
    expect(isOf(beats, 'dismounts')).toMatchObject([{ who: 'me', how: 'feet' }]);
    expect([me.reacted, hasCondition(me, 'prone')]).toEqual([true, false]);
    const spent = mounted('5.1');
    spent.me.reacted = true;
    expect(isOf(fell(spent.battle, spent.mount), 'dismounts')).toMatchObject([{ who: 'me', how: 'thrown' }]);
    expect(hasCondition(spent.me, 'prone')).toBe(true);
  });

  it('asks somebody who may be asked whether to land so', () => {
    const fallen = askedThrough(
      () => mounted('5.1').battle,
      (battle) => fell(battle, fighterIn(battle, 'horse')),
      rolls()
    );
    expect(fallen.asked.map(({ about, who }) => [who, about.is, about.who])).toEqual([['me', 'lands', 'horse']]);
    const me = fighterIn(fallen.battle, 'me');
    expect([me.reacted ?? false, hasCondition(me, 'prone')]).toEqual([false, true]);
  });

  it('asks a mount with wits of its own whether it bears somebody', () => {
    const asks = (pick: string): [string[], boolean] => {
      const { asked, battle } = askedThrough(
        () => withHorse('5.1', 'griffon').battle,
        (battle, draw) => getOn(battle, fighterIn(battle, 'me'), fighterIn(battle, 'horse'), false, draw),
        rolls(),
        [pick]
      );
      return [asked.map(({ about, who }) => `${who} ${about.is}`), fighterIn(battle, 'me').riding !== undefined];
    };
    expect(asks('bear')).toEqual([['horse bears'], true]);
    expect(asks(PASS)).toEqual([['horse bears'], false]);
  });

  it('has whoever keeps the saddle of one that is felled by the newer rules come off it onto their feet', () => {
    const { battle, me, mount } = mounted('5.2.1');
    mount.hp = 0;
    const beats = settleStanding(battle, rolls([10, 20]));
    expect(isOf(beats, 'dismounts')).toMatchObject([{ who: 'me', how: 'feet' }]);
    expect([me.riding, hasCondition(me, 'prone')]).toEqual([undefined, false]);
  });

  it('has them keep the saddle on a save by the newer rules, once each time it goes down', () => {
    const { battle, me, mount } = mounted('5.2.1');
    const beats = fell(battle, mount, [10, 20]);
    expect(isOf(beats, 'save')).toMatchObject([{ who: 'me', made: true }]);
    expect(me.riding).toMatchObject({ on: 'horse', kept: true });
    expect(isOf(settleStanding(battle, rolls([1, 20])), 'save')).toEqual([]);
    mount.effects = [];
    settleStanding(battle, rolls());
    expect(me.riding?.kept).toBeUndefined();
    expect(isOf(fell(battle, mount, [9, 20]), 'dismounts')).toMatchObject([{ who: 'me', how: 'thrown' }]);
  });
});

describe('leading a mount', () => {
  it('is getting on or off once a turn by the older rules, and as often as the feet last by the newer ones', () => {
    for (const [edition, may] of [
      ['5.1', false],
      ['5.2.1', true],
    ] as const) {
      const { battle, me, mount } = withHorse(edition);
      getOn(battle, me, mount, true, rolls());
      expect(cellsToGetOff(battle, me).length > 0).toBe(may);
    }
  });

  it.each(BOTH)(
    'has a mount that acted before in the round go again as it is mounted, and come after its rider (%s)',
    (edition) => {
      const { battle, me, mount } = withHorse(edition);
      battle.order = ['horse', 'me', 'foe'];
      [mount.initiative, me.initiative] = [18, 12];
      mount.spent = { ...freshTurn(), action: true, feet: 60 };
      getOn(battle, me, mount, true, rolls());
      expect(battle.order).toEqual(['me', 'horse', 'foe']);
      expect([mount.initiative < 12, mount.initiative > 11]).toEqual([true, true]);
      expect([mount.ledIn, mount.spent.feet]).toEqual([{ by: 'me', round: 1, again: true }, 0]);
    }
  );

  it('is up to somebody who can do anything: a mount goes as it likes under one who cannot', () => {
    const { battle, me, mount } = mounted('5.2.1');
    expect(mountLedBy(battle, me)).toBe(mount);
    me.effects.push({ name: 'hold', from: 'foe', condition: 'incapacitated' });
    expect([mountLedBy(battle, me), leaderOf(battle, mount)]).toEqual([undefined, undefined]);
  });

  it('is not taken by one who can do nothing', () => {
    const { battle, me } = mounted('5.2.1', false);
    expect(mayTurnReins(battle, me)).toBe(true);
    me.effects.push({ name: 'hold', from: 'foe', condition: 'incapacitated' });
    expect(mayTurnReins(battle, me)).toBe(false);
  });

  it.each(BOTH)('gives a mount no more to go by as its reins are let go of and taken again (%s)', (edition) => {
    const { battle, me, mount } = mounted(edition);
    walk(battle, me, [on(6), on(7), on(8)], 60, rolls());
    mount.spent.action = true;
    for (const leads of [undefined, true]) {
      turnReins(battle, me, rolls());
      expect(me.riding?.leads).toBe(leads);
    }
    expect([feetLeft(battle, me), mount.spent.action]).toEqual([50, true]);
  });

  it.each(BOTH)('is of no use before the next round where the mount has had its turn of this one (%s)', (edition) => {
    const { battle, me, mount } = withHorse(edition);
    battle.order = ['horse', 'me', 'foe'];
    getOn(battle, me, mount, false, rolls());
    mount.spent = { ...freshTurn(), feet: 20 };
    turnReins(battle, me, rolls());
    expect([me.riding?.leads, feetLeft(battle, me), mount.spent.action]).toEqual([true, 0, true]);
    expect(battle.order).toEqual(['me', 'horse', 'foe']);
    endTurn(battle, me, rolls());
    battle.round = 2;
    beginTurn(battle, me, rolls());
    expect([feetLeft(battle, me), mount.spent.action]).toEqual([60, freshTurn().action]);
  });

  it('has nobody go down a pit, dig or leap up from the saddle', () => {
    const { battle, me, mount } = mounted('5.2.1');
    battle.snares = [{ id: 'p', kind: 'pit', cells: [on(5)], tier: 1, sprung: 1, known: true }];
    battle.ground = groundAfter(battle.ground, battle.snares);
    expect([waysDown(battle, me), waysDown(battle, mount), highestLeap(battle, me)]).toEqual([[], [], 0]);
    getOff(battle, me, on(5, 6));
    expect(waysDown(battle, me).length).toBeGreaterThan(0);
  });
});

describe('who a mount that leaves a reach has struck at', () => {
  /** Rides out of the reach of a foe that stands beside, and answers whom that strikes at. */
  function struckAt(edition: RulesEdition, spur?: 'slip', deals = '1d6+2'): string[] {
    const { battle, me, mount } = mounted(edition);
    const foe = fighterIn(battle, 'foe');
    foe.at = on(6, 7);
    foe.creature = {
      ...foe.creature,
      actions: (foe.creature.actions ?? []).map((one) =>
        one.kind === 'attack' ? { ...one, hit: { damage: [{ dice: deals, type: 'bludgeoning' }] } } : one
      ),
    };
    if (spur) mount.spent.slipped = true;
    const beats = walk(battle, me, [on(6), on(6, 4), on(6, 3)], 60, rolls());
    return isOf(beats, 'attack').map(({ target }) => target);
  }

  it('is whoever is on it by the older rules, where the blow does not fell it, and the mount alone by the newer', () => {
    expect(struckAt('5.1')).toEqual(['me']);
    expect(struckAt('5.1', undefined, '20d10')).toEqual(['horse']);
    expect(struckAt('5.2.1')).toEqual(['horse']);
  });

  it.each(BOTH)('is nobody as the mount has disengaged (%s)', (edition) => {
    expect(struckAt(edition, 'slip')).toEqual([]);
  });
});

describe('who may be led', () => {
  it('is what is sold to be ridden, and the steed one has called up, but nobody with wits of its own', () => {
    const { me, mount } = withHorse('5.1');
    expect(mayLead(mount, me)).toBe(true);
    const griffon = withHorse('5.1', 'griffon');
    expect(mayLead(griffon.mount, griffon.me)).toBe(false);
    griffon.mount.calledBy = 'me';
    griffon.mount.effects.push({ name: 'find-steed', from: 'me', binds: true });
    expect(mayLead(griffon.mount, griffon.me)).toBe(true);
    griffon.mount.calledBy = 'foe';
    expect(mayLead(griffon.mount, griffon.me)).toBe(false);
    mount.unshaped = dummy();
    expect(mayLead(mount, me)).toBe(false);
  });
});

describe('a blow struck as a mount moves off', () => {
  /** A foe with a club beside a rider on a horse with so many hit points, which walks off under them. */
  function walksOff(edition: RulesEdition, hp: number, picks: readonly string[] = []) {
    const side = { edition };
    const make = (): Battle => {
      const battle = battleOf(
        [
          ['foe', dummy(), 5, 6],
          ['me', dummy(), 5, 5],
          ['horse', rulesShelf(edition).monster('warhorse'), 6, 5],
        ],
        side
      );
      const [me, horse] = [fighterIn(battle, 'me'), fighterIn(battle, 'horse')];
      beginTurn(battle, me, rolls());
      getOn(battle, me, horse, true, rolls());
      me.spent = freshTurn();
      horse.hp = hp;
      return battle;
    };
    const act = (battle: Battle, draw: Draw): Beat[] =>
      walk(battle, fighterIn(battle, 'me'), [on(6), on(7), on(8), on(9)], 60, draw);
    return askedThrough(make, act, rolls([15, 20], [3, 6]), picks);
  }
  const struck = (beats: readonly Beat[]): string[] => isOf(beats, 'attack').map(({ target }) => target);

  it('goes for the rider by the older rules, unless it is as good as sure to fell the mount', () => {
    expect(struck(walksOff('5.1', 19).done)).toEqual(['me']);
    expect(struck(walksOff('5.1', 5).done)).toEqual(['horse']);
  });

  it('goes for the mount alone by the newer ones', () => {
    expect(struck(walksOff('5.2.1', 19).done)).toEqual(['horse']);
  });
});
