import { PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { feetBetween, openGround } from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { cellsToPutAt, handUsesOf } from '@axe/domain/rules5e/hand';
import { sap } from '@axe/domain/rules5e/harm';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 60;
const at = (col: number, row: number): number => row * COLS + col;
const FAIL = [1, 20] as const;
const MADE = [20, 20] as const;
const some = (count: number, face: number, sides: number) =>
  Array.from({ length: count }, () => [face, sides] as const);

/** One with a spell, a friend by it and two foes further off, on open ground. */
function fight(spell: string, slot: number, over: Partial<Creature> = {}): Battle {
  const battle = battleOf(
    [
      ['a', casterOf({ [spell]: slot }, { hp: 80, ...over }), 5, 10],
      ['b', dummy({ hp: 80 }), 5, 12],
      ['foe', dummy({ hp: 120 }), 15, 10],
      ['foe2', dummy({ hp: 120 }), 30, 10],
    ],
    { ground: openGround(COLS, 20) }
  );
  battle.turn = 'a';
  return battle;
}

const useOf = (battle: Battle, as: 'action' | 'bonus', kind?: string): Use | undefined =>
  usesOf(battle, fighterIn(battle, 'a'), as).find(({ action, cast }) => (kind ? action.kind === kind : cast));

/** Casts the one spell of the caster at a cell. */
function cast(battle: Battle, cell: number, draw: Draw = rolls()): Beat[] {
  return perform(battle, fighterIn(battle, 'a'), useOf(battle, 'action')!, { at: cell }, draw);
}

/** Has somebody walk on a turn of its own, along the cells given. */
function step(battle: Battle, id: string, way: number[], draw: Draw = rolls()): Beat[] {
  battle.turn = id;
  fighterIn(battle, id).spent = freshTurn();
  return walk(battle, fighterIn(battle, id), way, 100, draw);
}

const savesIn = (beats: readonly Beat[]): string[] => beats.flatMap((one) => (one.is === 'save' ? [one.who] : []));

const hpOf = (battle: Battle, id: string): number => fighterIn(battle, id).hp;

describe('a pack of spirits that goes along with its caster', () => {
  /** The pack stands two spaces wide with its first cell at 20, 10. */
  function pack(slot = 3): Battle {
    const battle = fight('conjure-animals', slot);
    cast(battle, at(20, 10));
    return battle;
  }

  it('asks nothing of anybody as it comes, and nothing of the friends of its caster', () => {
    const battle = fight('conjure-animals', 3);
    fighterIn(battle, 'b').at = at(20, 12);
    expect(savesIn(cast(battle, at(17, 10)))).toEqual([]);
    expect(battle.standing).toHaveLength(1);
    expect(savesIn(endTurn(battle, fighterIn(battle, 'b'), rolls()))).toEqual([]);
  });

  it('asks a Dexterity save of a foe that comes within 10 feet of it or ends a turn there, once a turn', () => {
    const battle = pack();
    const come = step(battle, 'foe', [at(15, 10), at(16, 10), at(17, 10)]);
    expect(savesIn(come)).toEqual([]);
    const beats = walk(battle, fighterIn(battle, 'foe'), [at(17, 10), at(18, 10)], 100, rolls(...some(3, 7, 10), FAIL));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'save', who: 'foe', ability: 'dex', made: false }));
    expect(dealtTo(beats, 'foe')).toEqual({ slashing: 21 });
    expect(savesIn(endTurn(battle, fighterIn(battle, 'foe'), rolls()))).toEqual([]);
    beginTurn(battle, fighterIn(battle, 'foe'), rolls());
    const over = endTurn(battle, fighterIn(battle, 'foe'), rolls(...some(3, 7, 10), MADE));
    expect([savesIn(over), dealtTo(over, 'foe')]).toEqual([['foe'], {}]);
  });

  it('leaves alone one its caster does not see, or does not have save', () => {
    const make = (): Battle => {
      const battle = pack();
      fighterIn(battle, 'foe').at = at(18, 10);
      battle.turn = 'foe';
      return battle;
    };
    const ending = (picks: string[]) =>
      askedThrough(make, (on, draw) => endTurn(on, fighterIn(on, 'foe'), draw), rolls(...some(3, 7, 10), FAIL), picks);
    const about = { is: 'forces', who: 'foe', name: 'conjure-animals' };
    expect(ending(['forces']).asked).toEqual([expect.objectContaining({ who: 'a', about })]);
    expect([hpOf(ending(['forces']).battle, 'foe'), hpOf(ending([PASS]).battle, 'foe')]).toEqual([99, 120]);
    const unseen = make();
    fighterIn(unseen, 'a').effects.push({ name: 'x', from: '', condition: 'blinded' });
    expect(savesIn(endTurn(unseen, fighterIn(unseen, 'foe'), rolls()))).toEqual([]);
  });

  it('goes along once a turn, once its caster has moved, up to 30 feet to a free space', () => {
    const battle = pack();
    const me = fighterIn(battle, 'a');
    me.spent = freshTurn();
    expect(useOf(battle, 'bonus', 'shift')).toBeUndefined();
    walk(battle, me, [me.at, at(6, 10)], 100, rolls());
    const cells = cellsToPutAt(
      battle,
      me,
      handUsesOf(battle, me).find(({ as, name }) => as === 'bonus' && name === 'conjure-animals')!.key
    );
    expect([at(15, 10), at(14, 10), at(13, 10), at(14, 4)].map((cell) => cells.includes(cell))).toEqual([
      false,
      false,
      false,
      true,
    ]);
    me.spent.bonus = true;
    const beats = perform(battle, me, useOf(battle, 'bonus', 'shift')!, { at: at(16, 11) }, rolls());
    expect(beats).toContainEqual({ is: 'shift', who: 'a', spell: 'conjure-animals', feet: 20 });
    expect(savesIn(beats)).toEqual(['foe']);
    expect(battle.standing[0].centre).toBe(at(16, 11));
    expect([useOf(battle, 'bonus', 'shift'), me.spent.action]).toEqual([undefined, undefined]);
  });

  it('gives its caster Advantage on Strength saving throws within 5 feet of it, and nobody else', () => {
    const battle = pack();
    const gets = (id: string): boolean =>
      fighterIn(battle, id).effects.some(({ boon }) => Array.isArray(boon?.savesWell) && boon.savesWell[0] === 'str');
    expect(gets('a')).toBe(false);
    step(battle, 'a', [at(5, 10), at(6, 10)]);
    perform(battle, fighterIn(battle, 'a'), useOf(battle, 'bonus', 'shift')!, { at: at(14, 8) }, rolls());
    step(battle, 'a', [at(6, 10), at(7, 10), at(8, 10), at(9, 10), at(10, 10), at(11, 10), at(12, 10)]);
    fighterIn(battle, 'b').at = at(16, 10);
    expect(feetBetween(battle.ground.grid, fighterIn(battle, 'a'), { at: at(14, 8), span: 2 })).toBe(10);
    expect([gets('a'), gets('b')]).toEqual([false, false]);
    step(battle, 'a', [at(12, 10), at(13, 10)]);
    expect([gets('a'), gets('b')]).toEqual([true, false]);
    step(battle, 'a', [at(13, 10), at(12, 10)]);
    expect(gets('a')).toBe(false);
  });

  it('harms by a die more for each level of the slot over the third', () => {
    const battle = pack(5);
    fighterIn(battle, 'foe').at = at(18, 10);
    expect(dealtTo(endTurn(battle, fighterIn(battle, 'foe'), rolls(...some(5, 2, 10), FAIL)), 'foe')).toEqual({
      slashing: 10,
    });
  });

  it('is led by a foe over one it has not caught yet, a step taken for no more than that', () => {
    const battle = battleOf(
      [
        ['foe', casterOf({ 'conjure-animals': 3 }, { hp: 80, speed: { walk: 30 } }), 5, 10],
        ['b', dummy({ hp: 80 }), 20, 10],
      ],
      { ground: openGround(COLS, 20) }
    );
    const foe = fighterIn(battle, 'foe');
    battle.turn = 'foe';
    const use = usesOf(battle, foe, 'action').find(({ cast: one }) => one)!;
    perform(battle, foe, use, { at: at(14, 10) }, rolls());
    expect(savesIn(endTurn(battle, foe, rolls()))).toEqual([]);
    foe.spent = { ...freshTurn(), action: true, bonus: true };
    battle.turn = 'foe';
    const beats: Beat[] = [];
    for (let done = takeStep(battle, foe, rolls()); done; done = takeStep(battle, foe, rolls())) beats.push(...done);
    expect(beats.map(({ is }) => is)).toContain('shift');
    expect(savesIn(beats)).toEqual(['b']);
  });
});

describe('spirits of the woods that flit about their caster', () => {
  /** The spirits go 10 feet out from their caster at 5, 10. */
  function woods(slot = 4): Battle {
    const battle = fight('conjure-woodland-beings', slot);
    fighterIn(battle, 'foe').at = at(9, 10);
    cast(battle, at(5, 10));
    return battle;
  }

  it('ask a Wisdom save as they come over a foe, half of the harm where it is made, and none of a friend', () => {
    const battle = woods();
    expect(savesIn(step(battle, 'a', [at(5, 10), at(6, 10)]))).toEqual([]);
    const beats = walk(battle, fighterIn(battle, 'a'), [at(6, 10), at(7, 10)], 100, rolls(...some(5, 4, 8), MADE));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'save', who: 'foe', ability: 'wis', made: true }));
    expect([dealtTo(beats, 'foe'), savesIn(beats)]).toEqual([{ force: 10 }, ['foe']]);
  });

  it('let their caster disengage with a bonus action for as long as they stay', () => {
    const battle = woods();
    const me = fighterIn(battle, 'a');
    const slips = (): boolean => usesOf(battle, me, 'bonus').some(({ action }) => action.kind === 'slip');
    expect(slips()).toBe(true);
    expect(usesOf(battle, fighterIn(battle, 'b'), 'bonus').some(({ action }) => action.kind === 'slip')).toBe(false);
    battle.standing = [];
    step(battle, 'a', [at(5, 10), at(4, 10)]);
    expect(slips()).toBe(false);
  });
});

describe('a pillar of light from above', () => {
  /** The pillar is cast 10 feet about where the foe stands, its caster and a hurt friend by it. */
  function lit(picks: { b?: number; foe?: number } = {}): Battle {
    const battle = fight('conjure-celestial', 7);
    Object.assign(fighterIn(battle, 'b'), { at: at(14, 10), hp: picks.b ?? 10 });
    return battle;
  }
  const HEALED = some(4, 6, 12);
  const SEARED = some(6, 3, 12);

  it('heals the friends in it and sears the foes there as it comes, by itself', () => {
    const battle = lit();
    const beats = cast(battle, at(15, 10), rolls(...SEARED, ...HEALED, MADE));
    const plus = useOf(lit(), 'action')!.cast!.plus;
    expect(hpOf(battle, 'b')).toBe(10 + 24 + plus);
    expect([savesIn(beats), dealtTo(beats, 'foe')]).toEqual([['foe'], { radiant: 9 }]);
  });

  it('has nothing to ask a friend of that needs no healing as it comes', () => {
    const beats = cast(lit({ b: 80 }), at(15, 10));
    expect([savesIn(beats), dealtTo(beats, 'b')]).toEqual([['foe'], {}]);
  });

  it('asks a player which light shines on each it takes in', () => {
    const make = (): Battle => lit();
    const casting = (picks: string[]) =>
      askedThrough(make, (on, draw) => cast(on, at(15, 10), draw), rolls(...HEALED, ...SEARED, FAIL), picks);
    const had = casting(['healing-light', 'healing-light']);
    expect(had.asked.map(({ about }) => about)).toEqual([
      { is: 'ways', who: 'a', at: 'b', name: 'conjure-celestial' },
      { is: 'ways', who: 'a', at: 'foe', name: 'conjure-celestial' },
    ]);
    expect(had.asked[1].options.map(({ id }) => id)).toEqual(['searing-light', 'healing-light']);
    expect(savesIn(had.done)).toEqual([]);
    expect(savesIn(casting(['searing-light', 'searing-light']).done)).toEqual(['b', 'foe']);
  });

  it('lights once a turn whoever ends a turn in it, comes into it, or has it moved over them', () => {
    const battle = lit();
    cast(battle, at(15, 10));
    const hp = hpOf(battle, 'b');
    expect(endTurn(battle, fighterIn(battle, 'b'), rolls())).toEqual([]);
    expect(hpOf(battle, 'b')).toBe(hp);
    beginTurn(battle, fighterIn(battle, 'b'), rolls());
    fighterIn(battle, 'b').hp = 5;
    endTurn(battle, fighterIn(battle, 'b'), rolls());
    expect(hpOf(battle, 'b')).toBeGreaterThan(5);
    step(battle, 'a', [at(5, 10), at(6, 10)]);
    for (const one of battle.standing) one.caught = undefined;
    const use = useOf(battle, 'bonus', 'shift')!;
    expect(use.action).toMatchObject({ distance: 30 });
    const beats = perform(battle, fighterIn(battle, 'a'), use, { at: at(20, 10) }, rolls());
    expect(savesIn(beats)).toEqual([]);
    expect(savesIn(step(battle, 'foe2', [at(23, 10), at(22, 10), at(21, 10)]))).toEqual(['foe2']);
  });

  it('gets a fallen friend up at the end of its turn, and leaves alone one its caster would spare', () => {
    const make = (): Battle => {
      const battle = lit();
      cast(battle, at(15, 10));
      beginTurn(battle, fighterIn(battle, 'b'), rolls());
      Object.assign(fighterIn(battle, 'b'), { hp: 0 });
      return battle;
    };
    const battle = make();
    endTurn(battle, fighterIn(battle, 'b'), rolls());
    expect(hpOf(battle, 'b')).toBeGreaterThan(0);
    const spared = askedThrough(make, (on, draw) => endTurn(on, fighterIn(on, 'b'), draw), rolls(), [PASS]);
    expect([spared.asked.length, hpOf(spared.battle, 'b')]).toEqual([1, 0]);
  });

  it('heals and sears by a die more for each level of the slot over the seventh', () => {
    const battle = fight('conjure-celestial', 9);
    Object.assign(fighterIn(battle, 'b'), { at: at(14, 10), hp: 10 });
    const beats = cast(battle, at(15, 10), rolls(...some(6, 1, 12), ...some(8, 1, 12), FAIL));
    expect(hpOf(battle, 'b')).toBe(16 + useOf(fight('conjure-celestial', 9), 'action')!.cast!.plus);
    expect(dealtTo(beats, 'foe')).toEqual({ radiant: 8 });
  });

  it('is put by one that plays itself where it heals its friends and sears its foes', () => {
    const battle = lit();
    const me = fighterIn(battle, 'a');
    const { aim, worth } = bestAim(battle, me, useOf(battle, 'action')!, temperOf(me));
    expect([...(aim.targets ?? [])].sort()).toEqual(['b', 'foe']);
    const whole = lit({ b: 80 });
    const alone = bestAim(whole, fighterIn(whole, 'a'), useOf(whole, 'action')!, temperOf(me));
    expect(alone.worth).toBeGreaterThan(0);
    expect(alone.worth).toBeLessThan(worth);
  });
});

describe('an aura that keeps life in those about its caster', () => {
  function aura(): Battle {
    const battle = fight('aura-of-life', 4);
    cast(battle, at(5, 10));
    return battle;
  }

  it('halves necrotic harm for the caster and its allies while they are in it, and for no foe', () => {
    const battle = aura();
    fighterIn(battle, 'foe').at = at(8, 10);
    step(battle, 'foe', [at(8, 10), at(7, 10)]);
    const has = (id: string): boolean => fighterIn(battle, id).effects.some(({ name }) => name === 'aura-of-life');
    expect(['a', 'b', 'foe'].map(has)).toEqual([true, true, false]);
    step(
      battle,
      'b',
      [12, 13, 14, 15, 16, 17, 18, 19].map((row) => at(5, row))
    );
    expect(has('b')).toBe(false);
    step(battle, 'a', [at(5, 10), at(5, 11), at(5, 12), at(5, 13)]);
    expect(has('b')).toBe(true);
  });

  it('keeps the most hit points of those in it from being lowered', () => {
    const lowered = (battle: Battle): number => {
      const who = fighterIn(battle, 'b');
      sap(battle, who, 10, { name: 'Life Drain', by: 'foe', till: 'rest' }, rolls());
      return who.maxHp;
    };
    expect([lowered(aura()), lowered(fight('aura-of-life', 4))]).toEqual([80, 70]);
  });

  it('gives an ally with nothing left 1 hit point as its turn starts, before a save against death', () => {
    const battle = aura();
    const fallen: Fighter = fighterIn(battle, 'b');
    fallen.hp = 0;
    const beats = beginTurn(battle, fallen, rolls());
    expect(fallen.hp).toBe(1);
    expect(beats.some(({ is }) => is === 'deathSave')).toBe(false);
    const outside = aura();
    Object.assign(fighterIn(outside, 'b'), { at: at(25, 18) });
    step(outside, 'a', [at(5, 10), at(5, 9)]);
    fighterIn(outside, 'b').hp = 0;
    beginTurn(outside, fighterIn(outside, 'b'), rolls());
    expect(hpOf(outside, 'b')).toBe(0);
  });
});
