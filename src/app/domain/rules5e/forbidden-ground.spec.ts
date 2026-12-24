import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { ETHEREAL, GROUND, isEthereal, openGround } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import { grant } from '@axe/domain/rules5e/harm';
import { settlePlanes } from '@axe/domain/rules5e/planes';
import { RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { spellSeen } from '@axe/domain/rules5e/standing-looks';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { usesOf } from '@axe/domain/rules5e/uses';
import { reachOfOwn, stepTo, walk } from '@axe/domain/rules5e/walking';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 60;
const at = (col: number, row: number): number => row * COLS + col;
const FIFTY = Array.from({ length: 5 }, () => [10, 10] as const);

/** A cleric on a long floor with a wall across it, a friend by them, and a foe of some kind beyond the ward. */
function floor(edition: RulesEdition = '5.2.1', type: CreatureType = 'fiend', rows = 10) {
  const ground = openGround(COLS, rows);
  for (let row = 0; row < rows - 1; row++) ground.cells[at(25, row)] = GROUND.solid | GROUND.opaque;
  const battle = battleOf(
    [
      ['me', casterOf({ forbiddance: 6 }, { hp: 90 }), 20, 5],
      ['pal', dummy({ hp: 90 }), 21, 5],
      ['foe', dummy({ hp: 200, type }), 50, 5],
    ],
    { edition, ground }
  );
  battle.leisure = true;
  return { battle, me: fighterIn(battle, 'me'), pal: fighterIn(battle, 'pal'), foe: fighterIn(battle, 'foe') };
}

const usesFor = (battle: Battle, me: Fighter) =>
  asideUsesOf(battle, me).filter(({ name, sort }) => name === 'forbiddance' && sort === 'spell');

/** Has the cleric forbid the ground in one of the two ways. */
function forbid(battle: Battle, me: Fighter, way = 'radiant'): Beat[] {
  const { key } = usesFor(battle, me).find((use) => use.key.endsWith(way))!;
  const beats = doAside(battle, me, { key }, rolls())!;
  me.spent = freshTurn();
  battle.leisure = undefined;
  return beats;
}

/** The harm somebody is dealt by the ward, by its kind. */
const harmOf = (beats: readonly Beat[], who: string) =>
  beats.flatMap((beat) =>
    beat.is === 'hurt' && beat.who === who && beat.name === 'forbiddance' ? beat.parts.map(({ type }) => type) : []
  );

describe('ground nobody comes into by magic', () => {
  it.each(RULES_EDITIONS)(
    'is forty thousand square feet about its caster, through walls, for a day, by %s',
    (edition) => {
      const { battle, me } = floor(edition, 'fiend', 50);
      me.at = at(25, 49);
      forbid(battle, me);
      const [ward] = battle.standing;
      const cells = new Set(ward.cells);
      expect([cells.has(at(24, 40)), cells.has(at(26, 40)), ward.turns]).toEqual([true, true, 14_400]);
      const inner = floor(edition, 'fiend', 50);
      inner.me.at = at(28, 25);
      forbid(inner.battle, inner.me);
      expect(inner.battle.standing[0].cells).toHaveLength(40 * 40 - 40);
    }
  );

  it('asks for no place, and lies over no other such ground', () => {
    const { battle, me } = floor();
    expect(usesFor(battle, me).length).toBeGreaterThan(1);
    expect(usesFor(battle, me).every(({ asks, isReady }) => asks === 'nothing' && isReady)).toBe(true);
    forbid(battle, me);
    battle.leisure = true;
    me.used = {};
    expect(usesFor(battle, me)).toEqual([]);
    battle.standing[0].cells = [at(59, 0)];
    expect(usesFor(battle, me).every(({ isReady }) => isReady)).toBe(true);
  });

  it.each(RULES_EDITIONS)(
    'lets nobody teleport into it, by %s, but about it, out of it, and in it over its height',
    (edition) => {
      const { battle, me, pal, foe } = floor(edition);
      forbid(battle, me);
      const beats = stepTo(battle, foe, at(30, 5), rolls());
      expect([foe.at, beats]).toEqual([at(50, 5), [{ is: 'pent', who: 'foe', spell: 'forbiddance', out: true }]]);
      stepTo(battle, foe, at(52, 5), rolls());
      expect(foe.at).toBe(at(52, 5));
      foe.up = 30;
      stepTo(battle, foe, at(30, 5), rolls());
      expect(foe.at).toBe(at(30, 5));
      stepTo(battle, pal, at(10, 5), rolls());
      expect(pal.at).toBe(at(10, 5));
      stepTo(battle, pal, at(45, 5), rolls());
      expect(pal.at).toBe(at(45, 5));
      stepTo(battle, pal, at(10, 5), rolls());
      expect(pal.at).toBe(at(45, 5));
    }
  );

  it('is walked into as any other', () => {
    const { battle, me, foe } = floor();
    forbid(battle, me);
    foe.at = at(41, 5);
    battle.turn = 'foe';
    expect(reachOfOwn(battle, foe, 30).stops(at(38, 5))).toBe(true);
  });

  it('has one who comes from the ethereal plane come out beside it, or stay there where all is forbidden', () => {
    const { battle, me, foe } = floor();
    forbid(battle, me);
    foe.at = at(38, 5);
    foe.within = ETHEREAL;
    const beats = settlePlanes(battle, rolls());
    expect([isEthereal(foe), foe.at]).toEqual([false, at(41, 5)]);
    expect(beats).toContainEqual({ is: 'pent', who: 'foe', spell: 'forbiddance', out: true });
    foe.at = at(38, 5);
    foe.within = ETHEREAL;
    battle.standing[0].cells = Array.from(battle.ground.cells, (_, cell) => cell);
    expect(settlePlanes(battle, rolls())).toEqual([{ is: 'pent', who: 'foe', spell: 'forbiddance', out: true }]);
    expect([isEthereal(foe), foe.at]).toEqual([true, at(38, 5)]);
    expect(settlePlanes(battle, rolls())).toEqual([]);
    battle.standing = [];
    settlePlanes(battle, rolls());
    expect([isEthereal(foe), foe.at]).toEqual([false, at(38, 5)]);
  });

  it('lets those in it go over to the ethereal plane', () => {
    const { battle, me, pal } = floor();
    forbid(battle, me);
    grant(battle, pal, { ethereal: true }, { name: 'etherealness', by: 'me', turns: 10 }, rolls());
    settlePlanes(battle, rolls());
    expect(isEthereal(pal)).toBe(true);
  });

  it.each([
    ['5.1', 'start'],
    ['5.2.1', 'end'],
  ] as const)(
    'harms a foe of the kinds picked that comes in, and as its turns there %2$s, by %1$s',
    (edition, when) => {
      const { battle, me, pal, foe } = floor(edition);
      forbid(battle, me, 'necrotic');
      foe.at = at(41, 5);
      battle.turn = 'foe';
      const beats = walk(battle, foe, [at(41, 5), at(40, 5), at(39, 5), at(38, 5)], 30, rolls(...FIFTY));
      expect([harmOf(beats, 'foe'), 200 - foe.hp]).toEqual([['necrotic'], 50]);
      const [begins, ends] = [beginTurn, endTurn].map((turn) => harmOf(turn(battle, foe, rolls()), 'foe').length);
      expect([begins, ends]).toEqual(when === 'start' ? [1, 0] : [0, 1]);
      pal.creature = { ...pal.creature, type: 'fiend' };
      battle.turn = 'pal';
      expect([beginTurn, endTurn].flatMap((turn) => harmOf(turn(battle, pal, rolls()), 'pal'))).toEqual([]);
    }
  );

  it('is laid against the kinds its caster picks alone, aberrations among them by the newer rules', () => {
    const harmed = (type: CreatureType, kinds: readonly string[], edition: RulesEdition = '5.2.1'): boolean => {
      const make = (): Battle => floor(edition, type).battle;
      const { battle } = askedThrough(make, (on) => forbid(on, fighterIn(on, 'me')), rolls(), kinds);
      expect(battle.standing[0].kinds).toEqual(kinds);
      const foe = fighterIn(battle, 'foe');
      foe.at = at(35, 5);
      battle.turn = 'foe';
      return [beginTurn, endTurn].flatMap((turn) => harmOf(turn(battle, foe, rolls()), 'foe')).length > 0;
    };
    expect([harmed('fiend', ['fiend']), harmed('undead', ['fiend']), harmed('beast', ['fiend'])]).toEqual([
      true,
      false,
      false,
    ]);
    expect([harmed('aberration', ['aberration']), harmed('aberration', ['fiend'], '5.1')]).toEqual([true, false]);
  });

  it('is told of the kinds it harms, and is seen as a pale floor', () => {
    const { battle, me } = floor();
    const beats = forbid(battle, me);
    expect(beats).toContainEqual({
      is: 'circles',
      who: 'me',
      spell: 'forbiddance',
      kinds: ['aberration', 'celestial', 'elemental', 'fey', 'fiend', 'undead'],
      harms: true,
    });
    const seen = spellSeen(battle, battle.standing[0], me.side)!;
    expect(seen.floors.map(({ opacity, edge }) => [opacity, edge])).toEqual([[0.1, 'whole']]);
  });

  it('is never begun by one left to itself', () => {
    const { battle, me } = floor();
    battle.leisure = undefined;
    battle.turn = 'me';
    const use = usesOf(battle, me, 'action').find(({ cast }) => cast?.spell.id === 'forbiddance')!;
    expect(bestAim(battle, me, use, temperOf(me)).worth).toBe(0);
    me.chant = { spell: 'forbiddance', slot: 6, way: 'radiant', left: 1 };
    const last = usesOf(battle, me, 'action').find(({ cast }) => cast?.way === 'radiant')!;
    expect(bestAim(battle, me, last, temperOf(me)).worth).toBeGreaterThan(0);
  });
});
