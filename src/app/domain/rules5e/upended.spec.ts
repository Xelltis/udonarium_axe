import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn, hasCondition } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { feetLeft, speedOf } from '@axe/domain/rules5e/conditions';
import { pickUpsOf } from '@axe/domain/rules5e/dropped-weapons';
import { doByHand, HAND_UNHOLD, handUsesOf } from '@axe/domain/rules5e/hand';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { lyingUp, upendingAt } from '@axe/domain/rules5e/upended';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { reachOfOwn, walk } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 60;
const cell = (col: number, row: number) => row * COLS + col;
const FAIL: [number, number] = [2, 20];
const MADE: [number, number] = [19, 20];
const SPELL = 'reverse-gravity';
const GREATSWORD: AttackAction = {
  kind: 'attack',
  name: 'Greatsword',
  text: '',
  to: 'melee',
  bonus: 5,
  reach: 5,
  hit: { damage: [{ dice: '2d6', type: 'slashing' }] },
};

/** A caster twenty-one cells off two foes out in the open, with a wall along the top of the board. */
function apart(edition: RulesEdition, foe: Partial<Creature> = {}, more: Record<string, number> = {}): Battle {
  const ground = openGround(COLS, 30);
  for (let col = 0; col < COLS; col++) ground.cells[cell(col, 0)] |= GROUND.solid | GROUND.opaque;
  return battleOf(
    [
      ['a', casterOf({ [SPELL]: 7, ...more }, { hp: 100 }), 5, 12],
      ['foe', dummy({ hp: 200, ...foe }), 26, 12],
      ['foe2', dummy({ hp: 200 }), 26, 7],
    ],
    { edition, ground }
  );
}

function cast(battle: Battle, draw: Draw = rolls(), at = cell(26, 12), spell = SPELL): Beat[] {
  const a = fighterIn(battle, 'a');
  battle.turn = 'a';
  a.spent = freshTurn();
  return perform(
    battle,
    a,
    usesOf(battle, a, 'action').find((use) => use.cast?.spell.id === spell)!,
    { at },
    draw
  );
}

function letGo(battle: Battle, draw: Draw = rolls()): Beat[] {
  const a = fighterIn(battle, 'a');
  battle.turn = 'a';
  return doByHand(battle, a, { key: HAND_UNHOLD }, draw)!;
}

const asked = (beats: readonly Beat[]) => beats.flatMap((beat) => (beat.is === 'save' ? [beat.who] : []));
const risen = (beats: readonly Beat[]) => beats.flatMap((beat) => (beat.is === 'upended' ? [beat.who] : []));

describe('down being up', () => {
  it.each(EDITIONS)(
    'has all in it fall to the top of it with no save out in the open, and back down as it ends (%s)',
    (edition) => {
      const battle = apart(edition);
      const foe = fighterIn(battle, 'foe');
      const beats = cast(battle);
      expect([asked(beats), risen(beats), foe.up, foe.hp]).toEqual([[], ['foe', 'foe2'], 100, 200]);
      expect([speedOf(battle, foe), feetLeft(battle, foe)]).toEqual([0, 0]);
      expect(settleStanding(battle, rolls())).toEqual([]);
      const fell = letGo(battle, rolls(...Array.from({ length: 10 }, (): [number, number] => [4, 6])));
      expect(fell).toContainEqual({ is: 'fall', who: 'foe', feet: 100 });
      expect([dealtTo(fell, 'foe'), foe.up, hasCondition(foe, 'prone'), foe.effects.length]).toEqual([
        { bludgeoning: 40 },
        undefined,
        true,
        1,
      ]);
      expect([fighterIn(battle, 'a').holding, battle.standing]).toEqual([undefined, []]);
    }
  );

  it('lets one by a wall hold on to it by a dexterity save, for as long as it has one to hold and can', () => {
    const battle = apart('5.2.1');
    const foe = fighterIn(battle, 'foe2');
    foe.at = cell(26, 1);
    expect(asked(cast(battle, rolls(MADE), cell(26, 5)))).toEqual(['foe2']);
    expect([foe.up, fighterIn(battle, 'foe').up]).toEqual([undefined, 100]);
    foe.spent = freshTurn();
    battle.turn = 'foe2';
    expect(asked(walk(battle, foe, [foe.at, foe.at + 1], 30, rolls()))).toEqual([]);
    expect(foe.up).toBeUndefined();
    const off = walk(battle, foe, [foe.at, foe.at + COLS, foe.at + 2 * COLS], 25, rolls());
    expect([asked(off), risen(off), foe.up, foe.at]).toEqual([[], ['foe2'], 100, cell(27, 2)]);
  });

  it('has one by a wall that fails fall up, and one that held on and can no more', () => {
    const battle = apart('5.1');
    const foe = fighterIn(battle, 'foe2');
    foe.at = cell(26, 1);
    const failed = cast(battle, rolls(FAIL), cell(26, 5));
    expect([asked(failed), foe.up]).toEqual([['foe2'], 100]);
    const held = apart('5.1');
    const other = fighterIn(held, 'foe2');
    other.at = cell(26, 1);
    cast(held, rolls(MADE), cell(26, 5));
    other.effects.push({ name: 'x', from: 'a', condition: 'stunned' });
    expect([risen(settleStanding(held, rolls())), other.up]).toEqual([['foe2'], 100]);
  });

  it('gives one up in the air by a wall nothing to hold on to', () => {
    const battle = apart('5.2.1', { speed: { walk: 0, fly: 30 } });
    const foe = fighterIn(battle, 'foe');
    Object.assign(foe, { at: cell(26, 1), up: 20 });
    expect(risen(cast(battle, rolls(MADE), cell(26, 5)))).toContain('foe');
    expect(foe.up).toBe(100);
  });

  it('takes up whoever comes into it later, and lets go of one that is out of it', () => {
    const battle = apart('5.2.1');
    cast(battle);
    const a = fighterIn(battle, 'a');
    battle.turn = 'a';
    a.spent = freshTurn();
    a.at = cell(15, 12);
    const beats = walk(battle, a, [a.at, a.at + 1, a.at + 2], 30, rolls());
    expect([risen(beats), a.up, a.at]).toEqual([['a'], 100, cell(16, 12)]);
    a.at = cell(5, 12);
    expect(settleStanding(battle, rolls())).toContainEqual({ is: 'fall', who: 'a', feet: 100 });
  });

  it('takes a flier up as well, which flies down in it and stays up as it ends', () => {
    const battle = apart('5.2.1', { speed: { walk: 0, fly: 30 } });
    const foe = fighterIn(battle, 'foe');
    cast(battle);
    expect([foe.up, speedOf(battle, foe)]).toEqual([100, 30]);
    foe.spent = freshTurn();
    battle.turn = 'foe';
    walk(battle, foe, [foe.at, foe.at + 1], 30, rolls(), { aim: 80 });
    expect(foe.up).toBe(80);
    letGo(battle);
    expect([foe.hp, (foe.up ?? 0) > 0]).toEqual([200, true]);
  });

  it('leaves alone what webs or chains hold to the ground, and one above its top', () => {
    const battle = apart('5.2.1');
    const [, foe, other] = battle.fighters;
    foe.effects.push({ name: 'web', from: 'x', condition: 'restrained' });
    other.up = 120;
    other.effects.push({ name: 'telekinesis', from: 'x', holdsUp: true });
    expect(risen(cast(battle))).toEqual([]);
    foe.effects = [{ name: 'imprisonment', from: 'x', condition: 'restrained', boon: { chained: true } }];
    expect(risen(settleStanding(battle, rolls()))).toEqual([]);
    foe.effects = [{ name: 'hold-person', from: 'x', condition: 'restrained' }];
    expect(risen(settleStanding(battle, rolls()))).toEqual(['foe']);
  });

  it('takes up the dead as well, and has them down again as it ends', () => {
    const battle = apart('5.2.1');
    const foe = fighterIn(battle, 'foe');
    Object.assign(foe, { hp: 0, dead: true });
    expect([risen(cast(battle)), foe.up]).toEqual([['foe', 'foe2'], 100]);
    expect(risen(settleStanding(battle, rolls()))).toEqual([]);
    expect(letGo(battle)).toContainEqual({ is: 'fall', who: 'foe', feet: 100 });
    expect(foe.up).toBeUndefined();
  });

  it('does nothing where no magic does anything', () => {
    const battle = apart('5.2.1');
    const foe = fighterIn(battle, 'foe');
    battle.standing.push({ spell: 'antimagic-field', from: 'foe', level: 8, dc: 13, bonus: 5, plus: 3, turns: 600 });
    expect([risen(cast(battle)), foe.up]).toEqual([['foe2'], undefined]);
  });
});

describe('a ceiling over where down is up', () => {
  /** The same under a ceiling so high, but for the cells the test leaves open. */
  function roofed(high: number, foe: Partial<Creature> = {}, open: readonly number[] = []): Battle {
    const battle = apart('5.2.1', foe);
    battle.ground = { ...battle.ground, ceiling: { high, cells: { get: (at) => !open.includes(at) } } };
    return battle;
  }

  it('is struck as the ground would be, by all but what falls less than ten feet, and again as they fall back', () => {
    const battle = roofed(25);
    const foe = fighterIn(battle, 'foe');
    const beats = cast(battle, rolls([4, 6], [3, 6], [1, 6], [1, 6]));
    expect(beats).toContainEqual({ is: 'upended', who: 'foe', name: SPELL, up: 20, ceiling: true });
    expect([dealtTo(beats, 'foe'), foe.up, hasCondition(foe, 'prone')]).toEqual([{ bludgeoning: 7 }, 20, true]);
    const down = letGo(battle, rolls([2, 6], [2, 6], [1, 6], [1, 6]));
    expect(down).toContainEqual({ is: 'fall', who: 'foe', feet: 20 });
    expect([dealtTo(down, 'foe'), foe.up, foe.overhead]).toEqual([{ bludgeoning: 4 }, undefined, undefined]);
    const low = roofed(10);
    const struck = cast(low);
    expect([dealtTo(struck, 'foe'), fighterIn(low, 'foe').up, hasCondition(fighterIn(low, 'foe'), 'prone')]).toEqual([
      {},
      5,
      false,
    ]);
  });

  it('is not struck by one that a friend has fall slowly as they fall up', () => {
    const battle = roofed(50, { hp: 12 });
    fighterIn(battle, 'foe2').creature = casterOf({ 'feather-fall': 1 });
    const beats = cast(battle);
    expect(beats).toContainEqual(expect.objectContaining({ is: 'use', who: 'foe2', spell: 'feather-fall' }));
    expect([dealtTo(beats, 'foe'), fighterIn(battle, 'foe').up]).toEqual([{}, 45]);
  });

  it('is gone about on by whoever fell to it, over what is on the ground, and left only to fall from', () => {
    const battle = roofed(10);
    battle.ground.cells[cell(27, 12)] |= GROUND.gap;
    cast(battle);
    const foe = fighterIn(battle, 'foe');
    battle.turn = 'foe';
    foe.spent = freshTurn();
    expect(feetLeft(battle, foe)).toBe(30);
    walk(battle, foe, [foe.at, foe.at + 1, foe.at + 2], 30, rolls());
    expect([foe.at, foe.up, foe.spent.feet]).toEqual([cell(28, 12), 5, 10]);
    foe.at = cell(36, 12);
    const out = walk(battle, foe, [foe.at, foe.at + 1], 20, rolls());
    expect(out).toContainEqual({ is: 'fall', who: 'foe', feet: 5 });
    expect([foe.at, foe.up, foe.overhead]).toEqual([cell(37, 12), undefined, undefined]);
  });

  it('is fallen on from, up to the top, by one that comes out from under it', () => {
    const battle = roofed(10, {}, [cell(27, 12)]);
    cast(battle);
    const foe = fighterIn(battle, 'foe');
    battle.turn = 'foe';
    foe.spent = freshTurn();
    const beats = walk(battle, foe, [foe.at, foe.at + 1], 30, rolls());
    expect(beats).toContainEqual({ is: 'upended', who: 'foe', name: SPELL, up: 100 });
    expect([foe.up, foe.overhead, speedOf(battle, foe)]).toEqual([100, undefined, 0]);
  });

  it('holds nobody on it that flies, who comes down again as it likes', () => {
    const battle = roofed(25, { speed: { walk: 0, fly: 30 } });
    cast(battle, rolls([1, 6], [1, 6], [1, 6], [1, 6]));
    const foe = fighterIn(battle, 'foe');
    expect([foe.up, foe.overhead, foe.hp]).toEqual([20, undefined, 198]);
    battle.turn = 'foe';
    foe.spent = freshTurn();
    foe.effects = foe.effects.filter(({ condition }) => condition !== 'prone');
    walk(battle, foe, [foe.at, foe.at + 1], 30, rolls(), { aim: 0 });
    expect(foe.up).toBeUndefined();
    expect(settleStanding(battle, rolls())).toEqual([]);
  });

  it('has what lies loose there out of the reach of those on the ground, and in that of those on the ceiling', () => {
    const battle = roofed(25);
    const [a, foe] = [fighterIn(battle, 'a'), fighterIn(battle, 'foe')];
    cast(battle);
    expect([lyingUp(battle, foe.at), lyingUp(battle, a.at)]).toEqual([20, 0]);
    foe.creature = { ...foe.creature, actions: [GREATSWORD] };
    battle.dropped = [{ who: 'foe', name: 'Greatsword', at: foe.at }];
    foe.spent = freshTurn();
    expect(pickUpsOf(battle, foe)).toHaveLength(1);
    foe.up = undefined;
    expect(pickUpsOf(battle, foe)).toEqual([]);
  });

  it('is worth less to a mind of its own than open air to fall up in, and least of all where it is low', () => {
    const worth = (battle: Battle) => {
      const a = fighterIn(battle, 'a');
      battle.turn = 'a';
      return bestAim(
        battle,
        a,
        usesOf(battle, a, 'action').find((use) => use.cast?.spell.id === SPELL)!,
        temperOf(a)
      ).worth;
    };
    const [open, high, low] = [worth(apart('5.2.1')), worth(roofed(30)), worth(roofed(10))];
    expect(open).toBeGreaterThan(high);
    expect(high).toBeGreaterThan(low);
    expect(low).toBeLessThanOrEqual(0);
  });

  it('is worth as much as the same number of dice in the open, where it harms them twice by half as many', () => {
    const shooter: Partial<Creature> = {
      actions: [{ ...GREATSWORD, name: 'Longbow', to: 'ranged', range: [150, 600] }],
    };
    const worths = [apart('5.2.1', shooter), roofed(55, shooter)].map((battle) => {
      battle.fighters = battle.fighters.filter(({ id }) => id !== 'foe2');
      const a = fighterIn(battle, 'a');
      battle.turn = 'a';
      return bestAim(
        battle,
        a,
        usesOf(battle, a, 'action').find((use) => use.cast?.spell.id === SPELL)!,
        temperOf(a)
      ).worth;
    });
    expect(worths[0]).toBeGreaterThan(0);
    expect(worths[1]).toBeCloseTo(worths[0]);
  });
});

describe('ending what one concentrates on', () => {
  it('is there to be done by a hand while there is anything, and takes nothing of the turn', () => {
    const battle = apart('5.1');
    const a = fighterIn(battle, 'a');
    battle.turn = 'a';
    const offered = () => handUsesOf(battle, a).filter(({ key }) => key === HAND_UNHOLD);
    expect([offered(), doByHand(battle, a, { key: HAND_UNHOLD }, rolls())]).toEqual([[], null]);
    cast(battle);
    expect(offered()).toMatchObject([{ isFree: true, isReady: true, name: 'End Concentration' }]);
    a.spent = freshTurn();
    letGo(battle);
    expect([a.spent.action, a.spent.bonus, offered()]).toEqual([undefined, undefined, []]);
  });
});

describe('a mind of its own where down is up', () => {
  const castOf = (battle: Battle, a: Fighter) =>
    bestAim(
      battle,
      a,
      usesOf(battle, a, 'action').find((use) => use.cast?.spell.id === SPELL)!,
      temperOf(a)
    );

  it('casts it over foes and not over friends, and never for the sake of one that flies', () => {
    const battle = apart('5.2.1');
    const a = fighterIn(battle, 'a');
    battle.turn = 'a';
    const worth = castOf(battle, a).worth;
    expect(worth).toBeGreaterThan(0);
    const flying = apart('5.2.1', { speed: { walk: 0, fly: 30 } });
    expect(castOf(flying, fighterIn(flying, 'a')).worth).toBeLessThan(worth);
  });

  it('lets them fall as its next turn begins, but not a friend with them', () => {
    const battle = apart('5.2.1');
    cast(battle);
    const a = fighterIn(battle, 'a');
    expect(a.holding).toBe(SPELL);
    a.spent = freshTurn();
    expect(takeStep(battle, a, rolls())).toContainEqual({ is: 'fall', who: 'foe', feet: 100 });
    expect(a.holding).toBeUndefined();
    const mixed = apart('5.2.1');
    fighterIn(mixed, 'foe2').side = 'party';
    cast(mixed);
    fighterIn(mixed, 'a').spent = freshTurn();
    takeStep(mixed, fighterIn(mixed, 'a'), rolls());
    expect(fighterIn(mixed, 'a').holding).toBe(SPELL);
  });

  it('keeps out of it going of its own will', () => {
    const battle = apart('5.2.1');
    cast(battle);
    const a = fighterIn(battle, 'a');
    a.at = cell(15, 12);
    a.spent = freshTurn();
    const reach = reachOfOwn(battle, a, 30);
    expect([reach.stops(cell(16, 12)), reach.stops(cell(14, 12))]).toEqual([false, true]);
    const near = apart('5.2.1');
    cast(near, rolls(), cell(26, 5));
    const falls = upendingAt(near, fighterIn(near, 'a'))!;
    expect([falls(cell(26, 5)), falls(cell(26, 1)), falls(cell(26, 20))]).toEqual([true, false, false]);
  });

  it('is what both books have it be', () => {
    for (const edition of EDITIONS) {
      expect(rulesShelf(edition).spellOf(SPELL)).toMatchObject({
        kind: 'zone',
        level: 7,
        concentration: true,
        upends: true,
        range: 100,
        area: { size: 50, high: 100 },
      });
    }
  });
});
