import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { hasCondition } from '@axe/domain/rules5e/battle';
import { feetBetween, GROUND } from '@axe/domain/rules5e/battle-ground';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import {
  disarm,
  dropCellsOf,
  harmOfBlow,
  isLostWith,
  isWeaponBlow,
  mayBeDroppedAt,
  mostMissedOf,
  pickUp,
  pickUpsOf,
  shareLostWithout,
  weaponsByHarm,
  weaponsHeldBy,
  worthFetching,
} from '@axe/domain/rules5e/dropped-weapons';
import { doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import type { AttackAction, Creature, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const OBJECT = 'action/spell/telekinesis/5/object';
const CREATURE = 'action/spell/telekinesis/5/creature';

/** A blow struck in one hand. */
function blow(name: string, dice: string): AttackAction {
  return {
    kind: 'attack',
    name,
    text: '',
    to: 'melee',
    bonus: 5,
    reach: 5,
    hit: { damage: [{ dice, type: 'slashing' }] },
  };
}

/** One who strikes twice with a greatsword, bites, and has a dagger in the other hand. */
function armed(over: Partial<Creature> = {}): Creature {
  return dummy({
    hp: 200,
    actions: [
      { kind: 'multi', name: 'Multiattack', text: '', steps: [{ times: 2, of: ['Greatsword'] }] },
      blow('Greatsword', '2d6+3'),
      blow('Bite', '1d4'),
    ],
    bonus: [blow('Off-Hand Dagger', '1d4')],
    ...over,
  });
}

/** One who casts telekinesis by wisdom, adding the modifier given. */
function caster(plus = 0): Creature {
  const spells: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'wis',
    dc: 13,
    bonus: 5,
    spells: [{ spell: 'telekinesis', slot: 5 }],
    slots: { 5: 4 },
  };
  return dummy({ hp: 200, scores: [10, 10, 10, 10, 10 + plus * 2, 10], actions: [...dummy().actions!, spells] });
}

/** A caster beside an armed foe, and a foe with nothing in its hands further off, by an edition. */
function fight(edition: RulesEdition = '5.2.1', plus = 0) {
  const battle = battleOf(
    [
      ['me', caster(plus), 5, 5],
      ['foe', armed(), 6, 5],
      ['foe2', dummy({ hp: 200, actions: [{ ...blow('Claw', '1d6'), name: 'Claw' }] }), 9, 9],
    ],
    { edition }
  );
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe'), other: fighterIn(battle, 'foe2') };
}

/** Pulls a weapon of one away with the spell, putting it where it is told, with the dice given. */
function pull(
  battle: Battle,
  me: Fighter,
  who: string,
  to: { at?: number; item?: string },
  ...faces: [number, number][]
) {
  me.spent = { feet: 0, dashed: 0, walks: 0 };
  battle.turn = me.id;
  return doByHand(battle, me, { key: OBJECT, targets: [who], ...to }, rolls(...faces));
}

const disarmed = (beats: readonly Beat[] | null) => (beats ?? []).filter(({ is }) => is === 'disarmed');

describe('weapons by the tables of the books', () => {
  it.each([
    ['5.1', 'Net', true],
    ['5.2.1', 'Net', false],
    ['5.2.1', 'Musket', true],
    ['5.1', 'Musket', false],
    ['5.2.1', 'Pistol', true],
    ['5.2.1', 'greatsword', true],
    ['5.1', 'Off-Hand Dagger', true],
    ['5.2.1', 'Light Hammer', true],
    ['5.2.1', 'Hammer', false],
    ['5.2.1', 'Daggers', false],
    ['5.2.1', 'Bite', false],
    ['5.2.1', 'Flame Sword', true],
    ['5.2.1', 'Necrotic Bow', true],
    ['5.1', 'Flame Sword', false],
    ['5.1', 'Sword', false],
    ['5.2.1', 'Bladed Arm', false],
    ['5.2.1', 'Tailwhip', false],
    ['5.2.1', 'Force Bolt', false],
  ] as const)('by the %s rules, takes %s for a weapon: %s', (edition, name, is) => {
    expect(isWeaponBlow(edition, name)).toBe(is);
  });

  it('tells the weapons one holds, each once, and leaves out those lying on the board', () => {
    const { battle, foe } = fight();
    expect(weaponsHeldBy(battle, foe)).toEqual(['Greatsword', 'Off-Hand Dagger']);
    battle.dropped = [{ who: 'foe', name: 'Greatsword', at: 0 }];
    expect(weaponsHeldBy(battle, foe)).toEqual(['Off-Hand Dagger']);
    const twice = battleOf([['me', dummy({ bonus: [blow('Club', '1d4')] }), 0, 0]]);
    expect(weaponsHeldBy(twice, fighterIn(twice, 'me'))).toEqual(['Club']);
  });

  it('reckons what a blow deals in a turn, as many times as an attack of several strikes it', () => {
    const { foe } = fight();
    expect(['Greatsword', 'Bite', 'Off-Hand Dagger', 'Claw'].map((name) => harmOfBlow(foe, name))).toEqual([
      20, 2.5, 2.5, 0,
    ]);
  });

  it('finds the weapon one would miss most, and how much of what it deals it would lose without it', () => {
    const { battle, foe, other } = fight();
    expect(mostMissedOf(battle, foe)).toBe('Greatsword');
    expect([shareLostWithout(battle, foe, 'Greatsword'), shareLostWithout(battle, foe, 'Off-Hand Dagger')]).toEqual([
      0.875, 0,
    ]);
    battle.dropped = [{ who: 'foe', name: 'Greatsword', at: 0 }];
    expect([mostMissedOf(battle, foe), shareLostWithout(battle, foe, 'Off-Hand Dagger')]).toEqual([
      'Off-Hand Dagger',
      0,
    ]);
    battle.dropped.push({ who: 'foe', name: 'Off-Hand Dagger', at: 0 });
    expect([mostMissedOf(battle, foe), mostMissedOf(battle, other)]).toEqual([undefined, undefined]);
    const bare = battleOf([['me', dummy({ actions: [] }), 0, 0]]);
    expect(shareLostWithout(bare, fighterIn(bare, 'me'), 'Club')).toBe(0);
  });
});

describe('pulling a weapon away', () => {
  it('puts the weapon named where it is told, as one that lies there', () => {
    const { battle, me, foe } = fight();
    expect(disarm(battle, me, foe, 30, 60, { at: foe.at + 6, item: 'Off-Hand Dagger' })).toEqual([
      { is: 'disarmed', who: 'foe', name: 'Off-Hand Dagger', at: 112 },
    ]);
    expect(battle.dropped).toEqual([{ who: 'foe', name: 'Off-Hand Dagger', at: 112 }]);
  });

  it('pulls the one it would miss most away where none it holds is named, and lets it fall where it stands untold', () => {
    const { battle, me, foe } = fight();
    expect(disarm(battle, me, foe, 30, 60, { at: me.at, item: 'Bite' })).toEqual([
      { is: 'disarmed', who: 'foe', name: 'Greatsword', at: me.at },
    ]);
    expect(disarm(battle, me, foe, 30, 60, undefined)).toEqual([
      { is: 'disarmed', who: 'foe', name: 'Off-Hand Dagger', at: foe.at },
    ]);
    expect(disarm(battle, me, foe, 30, 60, { at: foe.at + 1 })).toEqual([]);
    expect(battle.dropped).toHaveLength(2);
  });

  it('lets it fall where its holder stands where it cannot be put where told', () => {
    const at = (where: number, feet = 30, range = 60) => {
      const { battle, me, foe } = fight();
      battle.ground.cells[foe.at + 1] |= GROUND.door;
      battle.ground.cells[foe.at + 20] |= GROUND.solid;
      battle.ground.cells[foe.at - 20] |= GROUND.solid | GROUND.barred;
      return disarm(battle, me, foe, feet, range, { at: foe.at + where }).map(
        (beat) => beat.is === 'disarmed' && beat.at
      );
    };
    expect(at(-6)).toEqual([100]);
    expect(at(-6, 25)).toEqual([106]);
    expect(at(-6, 30, 20)).toEqual([106]);
    expect(at(20)).toEqual([106]);
    expect(at(2)).toEqual([106]);
    expect(at(-40)).toEqual([106]);
  });

  it('loses it for the fight where it falls into a drop', () => {
    const { battle, me, foe } = fight();
    battle.ground.cells[foe.at + 3] |= GROUND.gap;
    expect(disarm(battle, me, foe, 30, 60, { at: foe.at + 3 })).toEqual([
      { is: 'disarmed', who: 'foe', name: 'Greatsword', at: 109, lost: true },
    ]);
    expect(mayBeDroppedAt(battle, me, foe, 30, 60, foe.at + 3)).toBe(true);
  });

  it('puts one where somebody stands', () => {
    const { battle, me, foe } = fight();
    expect(mayBeDroppedAt(battle, me, foe, 30, 60, me.at)).toBe(true);
  });

  it('tells every cell it may be put on, near enough to its holder and to the one who moves it', () => {
    const { battle, me, foe } = fight();
    expect(dropCellsOf(battle, me, foe, 5, 60)).toEqual([85, 86, 87, 105, 106, 107, 125, 126, 127]);
    expect(dropCellsOf(battle, me, foe, 5, 5)).toEqual([85, 86, 105, 106, 125, 126]);
    battle.ground.cells[87] |= GROUND.solid;
    expect(dropCellsOf(battle, me, foe, 5, 60)).not.toContain(87);
  });

  it('lists the weapons one holds, the one it would miss most first', () => {
    const { battle, foe, other } = fight();
    expect(weaponsByHarm(battle, foe)).toEqual(['Greatsword', 'Off-Hand Dagger']);
    foe.creature = { ...foe.creature, bonus: [blow('Off-Hand Dagger', '6d6')] };
    expect(weaponsByHarm(battle, foe)).toEqual(['Off-Hand Dagger', 'Greatsword']);
    battle.dropped = [{ who: 'foe', name: 'Off-Hand Dagger', at: 0 }];
    expect([weaponsByHarm(battle, foe), weaponsByHarm(battle, other)]).toEqual([['Greatsword'], []]);
  });
});

describe('telekinesis turned on a weapon in hand', () => {
  it('pulls it away from one that fails its save, holding the creature nowhere', () => {
    const { battle, me, foe } = fight();
    const beats = pull(battle, me, 'foe', { at: foe.at + 6, item: 'Off-Hand Dagger' }, [1, 20]);
    expect(disarmed(beats)).toEqual([{ is: 'disarmed', who: 'foe', name: 'Off-Hand Dagger', at: 112 }]);
    expect([foe.at, hasCondition(foe, 'restrained'), foe.effects]).toEqual([106, false, []]);
  });

  it('leaves it in the hands of one that makes its save', () => {
    const { battle, me, foe } = fight();
    expect(disarmed(pull(battle, me, 'foe', { at: foe.at + 6 }, [20, 20]))).toEqual([]);
    expect(battle.dropped ?? []).toEqual([]);
  });

  it('asks a contest by the older rules, which the holder wins on a tie', () => {
    const tie = fight('5.1', 2);
    expect(disarmed(pull(tie.battle, tie.me, 'foe', { at: tie.foe.at }, [10, 20], [12, 20]))).toEqual([]);
    const lost = fight('5.1', 2);
    expect(disarmed(pull(lost.battle, lost.me, 'foe', { at: lost.foe.at }, [10, 20], [11, 20]))).toHaveLength(1);
  });

  it('tells a hand how far what it carries off is carried, and which way the spell standing is turned again', () => {
    const { battle, me, foe } = fight();
    me.spent = { feet: 0, dashed: 0, walks: 0 };
    battle.turn = me.id;
    const first = (key: string) => handUsesOf(battle, me).find((use) => use.key === key);
    expect([first(OBJECT)?.carries, first(CREATURE)?.carries]).toEqual([{ feet: 30 }, { feet: 30, lifts: true }]);
    doByHand(battle, me, { key: CREATURE, targets: ['foe'], at: foe.at, up: 20 }, rolls([1, 20]));
    battle.round++;
    me.spent = { feet: 0, dashed: 0, walks: 0 };
    const again = handUsesOf(battle, me)
      .filter(({ key }) => key.startsWith('action/standing/'))
      .map(({ key, way, carries, slot }) => ({ key, way, carries, slot }));
    expect(again).toEqual([
      {
        key: 'action/standing/telekinesis/creature',
        way: 'creature',
        carries: { feet: 30, lifts: true },
        slot: undefined,
      },
      { key: 'action/standing/telekinesis/object', way: 'object', carries: { feet: 30 }, slot: undefined },
    ]);
  });

  it('pulls a weapon from a holder of any size, though only a huge creature or smaller is gripped', () => {
    const { battle, me, foe } = fight();
    foe.creature = { ...foe.creature, size: 'gargantuan' };
    const reach = handReach(battle, me);
    expect(prospectsOf(battle, me, OBJECT, reach).map(({ who }) => who)).toContain('foe');
    expect(prospectsOf(battle, me, CREATURE, reach).map(({ who }) => who)).not.toContain('foe');
  });

  it('is turned on nobody with nothing in hand', () => {
    const { battle, me } = fight();
    const who = prospectsOf(battle, me, OBJECT, handReach(battle, me)).map(({ who }) => who);
    expect(who).toContain('foe');
    expect(who).not.toContain('foe2');
    expect(pull(battle, me, 'foe2', {}, [1, 20])).toBeNull();
  });

  it('lets go of a creature it held as it is turned on a weapon, that of the same creature too', () => {
    const { battle, me, foe } = fight();
    me.spent = { feet: 0, dashed: 0, walks: 0 };
    doByHand(battle, me, { key: CREATURE, targets: ['foe'], at: foe.at, up: 20 }, rolls([1, 20]));
    expect(hasCondition(foe, 'restrained')).toBe(true);
    battle.round++;
    me.spent = { feet: 0, dashed: 0, walks: 0 };
    const beats = doByHand(
      battle,
      me,
      { key: 'action/standing/telekinesis/object', targets: ['foe'], at: foe.at },
      rolls()
    );
    expect([hasCondition(foe, 'restrained'), foe.up ?? 0]).toEqual([false, 0]);
    expect((beats ?? []).filter(({ is }) => is === 'fall' || is === 'disarmed')).toEqual([
      { is: 'disarmed', who: 'foe', name: 'Greatsword', at: 106 },
      { is: 'fall', who: 'foe', feet: 20 },
    ]);
  });
});

describe('fighting without a weapon', () => {
  it('keeps one from striking with a weapon out of its hands, and from an attack of several made with it alone', () => {
    const { battle, foe } = fight();
    const blows = () => usesOf(battle, foe, 'action').map(({ action }) => action.name);
    expect(blows()).toEqual(expect.arrayContaining(['Multiattack', 'Greatsword', 'Bite']));
    battle.dropped = [{ who: 'foe', name: 'Greatsword', at: 0 }];
    expect(blows()).not.toContain('Greatsword');
    expect(blows()).not.toContain('Multiattack');
    expect(blows()).toContain('Bite');
    const [multi, greatsword, bite] = foe.creature.actions!;
    expect([
      isLostWith(battle, foe, multi),
      isLostWith(battle, foe, greatsword),
      isLostWith(battle, foe, bite),
    ]).toEqual([true, true, false]);
  });

  it('leaves it an attack of several with another blow in it, and everything while it holds its weapons', () => {
    const { battle, foe } = fight();
    const mixed = { kind: 'multi' as const, name: 'Rend', text: '', steps: [{ times: 1, of: ['Greatsword', 'Bite'] }] };
    expect(isLostWith(battle, foe, mixed)).toBe(false);
    battle.dropped = [{ who: 'foe', name: 'Greatsword', at: 0 }];
    expect(isLostWith(battle, foe, mixed)).toBe(false);
    expect(isLostWith(battle, foe, { ...mixed, steps: [{ times: 1, of: ['Greatsword'] }] })).toBe(true);
    const both = [
      { times: 1, of: ['Greatsword'] },
      { times: 1, of: ['Bite'] },
    ];
    expect(isLostWith(battle, foe, { ...mixed, steps: both })).toBe(false);
    expect(isLostWith(battle, foe, { ...mixed, steps: [] })).toBe(false);
    battle.dropped = [{ who: 'foe2', name: 'Greatsword', at: 0 }];
    expect(isLostWith(battle, foe, foe.creature.actions![1])).toBe(false);
  });
});

describe('picking a weapon up', () => {
  /** An armed foe whose greatsword lies where told, in its own turn. */
  function lying(at: (foe: Fighter) => number, over: Partial<Creature> = {}) {
    const battle = battleOf([
      ['foe', armed(over), 10, 5],
      ['me', dummy({ hp: 200 }), 2, 5],
    ]);
    const foe = fighterIn(battle, 'foe');
    battle.dropped = [{ who: 'foe', name: 'Greatsword', at: at(foe) }];
    beginTurn(battle, foe, rolls());
    return { battle, foe };
  }

  it('picks up a weapon of its own where it stands, once in a turn, and strikes with it again', () => {
    const { battle, foe } = lying((foe) => foe.at);
    battle.dropped!.push({ who: 'foe', name: 'Off-Hand Dagger', at: foe.at });
    expect(pickUpsOf(battle, foe).map(({ name }) => name)).toEqual(['Greatsword', 'Off-Hand Dagger']);
    expect(pickUp(battle, foe, 'Greatsword')).toEqual([{ is: 'pickUp', who: 'foe', name: 'Greatsword' }]);
    expect([battle.dropped, foe.spent.handled]).toEqual([[{ who: 'foe', name: 'Off-Hand Dagger', at: foe.at }], true]);
    expect([pickUpsOf(battle, foe), pickUp(battle, foe, 'Off-Hand Dagger')]).toEqual([[], []]);
    expect(usesOf(battle, foe, 'action').map(({ action }) => action.name)).toContain('Greatsword');
  });

  it('picks up nothing lying elsewhere, in a drop, or of somebody else', () => {
    const aside = lying((foe) => foe.at + 1);
    expect(pickUpsOf(aside.battle, aside.foe)).toEqual([]);
    const gap = lying((foe) => foe.at);
    gap.battle.ground.cells[gap.foe.at] |= GROUND.gap;
    expect(pickUpsOf(gap.battle, gap.foe)).toEqual([]);
    const other = lying((foe) => foe.at);
    other.battle.dropped = [{ who: 'me', name: 'Greatsword', at: other.foe.at }];
    expect(pickUp(other.battle, other.foe, 'Greatsword')).toEqual([]);
  });

  it('picks one up anywhere in the space of one that takes up more than a cell', () => {
    const { battle, foe } = lying((foe) => foe.at + 21, { size: 'large' });
    expect(pickUpsOf(battle, foe).map(({ name }) => name)).toEqual(['Greatsword']);
  });

  it('is offered to a hand, which keeps the blows of the weapon lost marked till then', () => {
    const { battle, foe } = lying((foe) => foe.at);
    const uses = handUsesOf(battle, foe);
    expect(uses.find(({ key }) => key === 'pick/Greatsword')).toMatchObject({
      sort: 'pickUp',
      name: 'Greatsword',
      isFree: true,
      isReady: true,
    });
    const lost = (name: string) => uses.find((use) => use.name === name && use.sort !== 'pickUp')?.lost;
    expect([lost('Greatsword'), lost('Bite')]).toEqual([true, undefined]);
    expect(doByHand(battle, foe, { key: 'pick/Greatsword', targets: [] }, rolls())).toEqual([
      { is: 'pickUp', who: 'foe', name: 'Greatsword' },
    ]);
    expect(handUsesOf(battle, foe).some(({ sort, lost }) => sort === 'pickUp' || lost)).toBe(false);
    expect(doByHand(battle, foe, { key: 'pick/Greatsword', targets: [] }, rolls())).toBeNull();
  });

  it('is offered to none who cannot act', () => {
    const { battle, foe } = lying((foe) => foe.at);
    foe.effects.push({ name: 'Stun', from: 'me', condition: 'stunned' });
    expect(handUsesOf(battle, foe).some(({ sort }) => sort === 'pickUp')).toBe(false);
  });
});

describe('weapons by those who fight', () => {
  it('pulls away the weapon a foe would miss most, as far from it as it may', () => {
    const { battle, me, foe } = fight();
    const use = usesOf(battle, me, 'action').find(
      (one) => one.cast?.spell.id === 'telekinesis' && one.cast.way === 'object'
    );
    const { aim, worth } = bestAim(battle, me, use!, temperOf(me));
    expect([aim.targets, aim.item]).toEqual([['foe'], 'Greatsword']);
    expect(feetBetween(battle.ground.grid, foe, { at: aim.at!, span: 1 })).toBe(30);
    battle.ground.cells[foe.at + 2] |= GROUND.gap;
    const deep = bestAim(battle, me, use!, temperOf(me));
    expect(deep.aim.at).toBe(foe.at + 2);
    expect(deep.worth).toBeGreaterThan(worth);
  });

  /** An armed foe whose weapon lies where told, two cells from it or as far as said, facing one with a club. */
  function owner(at: number, name = 'Greatsword') {
    const battle = battleOf([
      ['foe', armed(), 10, 5],
      ['me', dummy({ hp: 200 }), 2, 5],
    ]);
    const foe = fighterIn(battle, 'foe');
    battle.dropped = [{ who: 'foe', name, at }];
    beginTurn(battle, foe, rolls());
    return { battle, foe };
  }

  it('goes to fetch a weapon it is better off with first, and picks it up', () => {
    const { battle, foe } = owner(112);
    expect(worthFetching(battle, foe)).toEqual({ who: 'foe', name: 'Greatsword', at: 112 });
    const walk = takeStep(battle, foe, rolls());
    expect(walk?.find(({ is }) => is === 'walk')).toMatchObject({ who: 'foe', way: [110, 111, 112] });
    expect(takeStep(battle, foe, rolls())).toEqual([{ is: 'pickUp', who: 'foe', name: 'Greatsword' }]);
    expect(battle.dropped).toEqual([]);
  });

  it('picks one up where it stands before anything else', () => {
    const { battle, foe } = owner(110);
    expect(takeStep(battle, foe, rolls())).toEqual([{ is: 'pickUp', who: 'foe', name: 'Greatsword' }]);
  });

  it('leaves a weapon it cannot come to in its turn, one in a drop, and one no better than what it holds', () => {
    const far = owner(118);
    const step = takeStep(far.battle, far.foe, rolls());
    expect(step?.find(({ is }) => is === 'walk')).toMatchObject({ way: expect.arrayContaining([109]) });
    const gap = owner(112);
    gap.battle.ground.cells[112] |= GROUND.gap;
    expect(worthFetching(gap.battle, gap.foe)).toBeUndefined();
    const dagger = owner(112, 'Off-Hand Dagger');
    expect(worthFetching(dagger.battle, dagger.foe)).toBeUndefined();
    const handled = owner(112);
    handled.foe.spent.handled = true;
    const after = takeStep(handled.battle, handled.foe, rolls());
    expect(after?.find(({ is }) => is === 'walk')).toMatchObject({ way: expect.arrayContaining([109]) });
  });

  it('leaves a weapon it deals only as much with as with a blow it may strike as it is', () => {
    const battle = battleOf([
      ['foe', dummy({ actions: [blow('Club', '1d4'), blow('Bite', '1d4')] }), 10, 5],
      ['me', dummy({ hp: 200 }), 2, 5],
    ]);
    const foe = fighterIn(battle, 'foe');
    battle.dropped = [{ who: 'foe', name: 'Club', at: 112 }];
    expect(worthFetching(battle, foe)).toBeUndefined();
    foe.creature = { ...foe.creature, actions: [blow('Club', '1d6'), blow('Bite', '1d4')] };
    expect(worthFetching(battle, foe)).toEqual({ who: 'foe', name: 'Club', at: 112 });
  });
});
