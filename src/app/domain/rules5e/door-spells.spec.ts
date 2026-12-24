import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND, groundIs, openGround, reachOf } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside, mayDoAside } from '@axe/domain/rules5e/casting-aside';
import { withSeals } from '@axe/domain/rules5e/door-spells';
import type { FloorThing } from '@axe/domain/rules5e/floor-facts';
import { moverOf } from '@axe/domain/rules5e/gait';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import { clearAfterFight } from '@axe/domain/rules5e/resting';
import { ROUNDS_WITHOUT_END, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { isUnderfoot, setsOff, shutBySnares, shutLid } from '@axe/domain/rules5e/snares';
import type { Lock } from '@axe/domain/rules5e/thieving';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const WALL = GROUND.solid | GROUND.opaque;
const LOCKED = [cell(8, 5), cell(8, 6)];
const SHUT = cell(8, 12);

/**
 * A caster on one side of a wall down the eighth column, with a door of two leaves in it that is locked and one of one
 * leaf that is only shut, a friend by them, and a foe on the other side.
 */
function hall(
  spell: string,
  {
    edition = '5.2.1',
    at = [7, 5],
    things = [],
    hex = false,
  }: {
    edition?: RulesEdition;
    at?: readonly [number, number];
    things?: readonly FloorThing[];
    hex?: boolean;
  } = {}
): { battle: Battle; me: Fighter; foe: Fighter } {
  const ground = openGround(COLS, 20);
  if (hex) ground.grid.type = 1;
  for (let row = 0; row < 20; row++) ground.cells[cell(8, row)] = WALL;
  ground.cells[SHUT] = GROUND.door | GROUND.opaque;
  const battle = battleOf(
    [
      ['me', casterOf({ [spell]: 5 }, { hp: 60 }), at[0], at[1]],
      ['pal', dummy(), 4, 4],
      ['foe', dummy(), 12, 5],
    ],
    { edition, ground }
  );
  battle.locks = [{ cells: LOCKED }];
  battle.floor = { things: () => things, doors: new Set([...LOCKED, SHUT]), natural: false, isKnown: () => true };
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
}

/** What casting a spell at a cell with no fight on works, or null where it may not be. */
function cast({ battle, me }: { battle: Battle; me: Fighter }, at: number, way?: string): Beat[] | null {
  const use = asideUsesOf(battle, me).find((one) => one.sort === 'spell' && one.way === way && !one.ritual);
  const beats = use ? doAside(battle, me, { key: use.key, at }, rolls()) : null;
  return beats && beats.filter(({ is }) => is === 'works');
}

const isOpenTo = ({ ground }: Battle, who: Fighter, at: number): boolean =>
  Number.isFinite(reachOf(ground, moverOf(who), Infinity).feet[at]);

describe('spells that work on doors and walls', () => {
  it.each(BOOKS)('undoes a lock in sight up to 60 feet off, and nothing where there is no lock, by %s', (edition) => {
    const near = hall('knock', { edition, at: [1, 5] });
    expect(cast(near, SHUT)).toBeNull();
    expect(cast(near, cell(8, 9))).toBeNull();
    expect(cast(near, LOCKED[1])).toMatchObject([{ is: 'works', wrought: { is: 'unlocked', at: LOCKED[1] } }]);
    expect(near.battle.locks).toEqual([{ cells: LOCKED, picked: true }]);
    for (const at of LOCKED) expect(groundIs(near.battle.ground, at, GROUND.solid)).toBe(false);
    for (const at of LOCKED) expect(groundIs(near.battle.ground, at, GROUND.door)).toBe(true);

    const stony = hall('knock', { edition });
    stony.battle.locks = [{ cells: LOCKED, sealed: true }];
    expect(cast(stony, LOCKED[0])).toBeNull();
    const blind = hall('knock', { edition });
    blind.me.effects.push({ name: 'x', from: 'foe', condition: 'blinded' });
    expect(cast(blind, LOCKED[0])).toBeNull();
    const far = hall('knock', { edition, at: [7, 19] });
    expect(cast(far, LOCKED[0])).toBeNull();
  });

  it('keeps a door shut to foes and open to the party for good, till it is dispelled', () => {
    const one = hall('arcane-lock', { at: [7, 12] });
    const { battle, me, foe } = one;
    battle.locks = [];
    for (const at of LOCKED) battle.ground.cells[at] = WALL;
    expect(isOpenTo(battle, foe, me.at)).toBe(true);
    expect(cast(one, SHUT)).toMatchObject([{ is: 'works', wrought: { is: 'bolted', at: SHUT } }]);
    expect(isOpenTo(battle, foe, me.at)).toBe(false);
    expect(isOpenTo(battle, me, foe.at)).toBe(true);
    expect(battle.standing).toMatchObject([{ spell: 'arcane-lock', cells: [SHUT], bolts: true }]);
    expect(battle.standing[0].turns).toBe(ROUNDS_WITHOUT_END);
    expect(cast(one, SHUT)).toBeNull();
  });

  it.each(BOOKS)('holds the lid of a pit shut that the party knows of, till it is dispelled, by %s', (edition) => {
    const one = hall('arcane-lock', { at: [3, 12], edition });
    const { battle, me } = one;
    const LID = cell(4, 12);
    battle.snares = [{ id: 't', kind: 'pit', cells: [LID], tier: 0 }];
    expect(cast(one, LID)).toBeNull();
    battle.snares[0].known = true;
    expect(isUnderfoot(battle, battle.snares[0])).toBe(true);

    expect(cast(one, LID)).toMatchObject([{ is: 'works', wrought: { is: 'lidHeld', at: LID } }]);
    expect([isUnderfoot(battle, battle.snares[0]), [...shutBySnares(battle, me)]]).toEqual([false, []]);
    me.at = LID;
    expect([setsOff(battle, battle.snares[0], me, cell(3, 12)), cast(one, LID)]).toEqual([false, null]);
    battle.ground = { ...battle.ground, bolted: undefined };
    expect(setsOff(battle, battle.snares[0], me, cell(3, 12))).toBe(true);
  });

  it('opens a lid that shut again over somebody by the undoing of a lock, and none that was never sprung', () => {
    const one = hall('knock', { at: [3, 12], edition: '5.1' });
    const { battle } = one;
    const LID = cell(4, 12);
    battle.snares = [{ id: 't', kind: 'pit', cells: [LID], tier: 0, known: true, cover: 'sprung' }];
    expect(cast(one, LID)).toBeNull();
    battle.snares[0].sprung = 1;
    shutLid(battle, battle.snares[0], true);
    expect(groundIs(battle.ground, LID, GROUND.gap)).toBe(false);

    expect(cast(one, LID)).toMatchObject([{ is: 'works', wrought: { is: 'unlidded', at: LID } }]);
    expect([battle.snares[0].shut, groundIs(battle.ground, LID, GROUND.gap)]).toEqual([undefined, true]);
  });

  it('takes gold dust worth 25 pieces of gold for a lock by magic', () => {
    const one = hall('arcane-lock', { at: [7, 12] });
    one.battle.goods = { 'material/gold-dust': 49 };
    cast(one, SHUT);
    expect(one.battle.goods).toEqual({ 'material/gold-dust': 24 });
    one.battle.standing = [];
    expect(cast(one, SHUT)).toBeNull();
  });

  it.each([
    ['5.1', undefined],
    ['5.2.1', 'seal'],
  ] as const)('runs the stone together about a door by %s, so that nobody opens it nor picks it', (edition, way) => {
    const one = hall('stone-shape', { edition, at: [7, 12] });
    const { battle, me, foe } = one;
    expect(cast(one, SHUT, way)).toMatchObject([{ is: 'works', wrought: { is: 'sealed', at: SHUT } }]);
    expect(groundIs(battle.ground, SHUT, GROUND.solid)).toBe(true);
    expect(isOpenTo(battle, me, foe.at)).toBe(false);
    expect(battle.locks).toContainEqual({ cells: [SHUT], sealed: true });
    expect(cast(one, SHUT, way)).toBeNull();
    const again: Lock[] = [{ cells: [SHUT] }, { cells: LOCKED }];
    expect(withSeals(battle, again)).toEqual([{ cells: [SHUT], sealed: true }, { cells: LOCKED }]);
  });

  it('opens a way through a wall a cell thick for good by the newer book alone', () => {
    const one = hall('stone-shape', { at: [7, 9] });
    expect(cast(one, cell(8, 9), 'tunnel')).toMatchObject([{ is: 'works', wrought: { is: 'tunnelled' } }]);
    expect(groundIs(one.battle.ground, cell(8, 9), WALL)).toBe(false);
    expect(one.battle.standing).toMatchObject([{ forGood: true, passage: { cells: [cell(8, 9)] } }]);
    clearAfterFight(one.battle.fighters, one.battle.standing);
    expect(one.battle.standing).toHaveLength(1);

    const thick = hall('stone-shape', { at: [7, 9] });
    thick.battle.ground.cells[cell(9, 9)] = WALL;
    for (const col of [8, 9]) expect(cast(thick, cell(col, 9), 'tunnel')).toBeNull();
    const icy = hall('stone-shape', { at: [7, 9] });
    icy.battle.ground = { ...icy.battle.ground, land: 'snowy' };
    expect(cast(icy, cell(8, 9), 'tunnel')).toBeNull();
    expect(asideUsesOf(hall('stone-shape', { edition: '5.1' }).battle, fighterIn(one.battle, 'me'))).not.toContainEqual(
      expect.objectContaining({ name: 'stone-shape', way: 'tunnel' })
    );
  });

  it.each(BOOKS)(
    'opens a door that is not locked, a chest and a lever up to 30 feet off with a hand, by %s',
    (edition) => {
      const chest: FloorThing = { id: 'c', kind: 'treasureChest', cells: [cell(3, 14)], handy: true };
      const spring: FloorThing = { id: 'f', kind: 'holyFountain', cells: [cell(3, 15)] };
      const one = hall('mage-hand', { edition, at: [4, 12], things: [chest, spring] });
      expect(cast(one, SHUT)).toMatchObject([{ is: 'works', wrought: { is: 'handled', at: SHUT } }]);
      expect(cast(one, chest.cells[0])).toMatchObject([{ wrought: { is: 'handled' } }]);
      expect(cast(one, spring.cells[0])).toBeNull();
      expect(cast(one, LOCKED[0])).toBeNull();
      expect(cast(hall('mage-hand', { edition, at: [1, 12] }), SHUT)).toBeNull();
    }
  );

  it('has a hand of magic open nothing in a fight', () => {
    const { battle, me } = hall('mage-hand', { at: [4, 12] });
    expect(handUsesOf(battle, me).some(({ name }) => name === 'mage-hand')).toBe(false);
    expect(asideUsesOf(battle, me).some(({ name }) => name === 'mage-hand')).toBe(true);
  });

  it('works on a floor of hexes alike', () => {
    const one = hall('knock', { at: [2, 5], hex: true });
    const use = asideUsesOf(one.battle, one.me).find(({ name }) => name === 'knock')!;
    expect(mayDoAside(one.battle, one.me, { key: use.key, at: LOCKED[0] })).toBe(true);
    expect(cast(one, LOCKED[0])).toMatchObject([{ wrought: { is: 'unlocked' } }]);
  });
});
