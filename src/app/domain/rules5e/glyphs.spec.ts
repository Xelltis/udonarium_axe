import { type Battle, type Beat, type Fighter, hasBoon } from '@axe/domain/rules5e/battle';
import { feetBetween, GROUND } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { attacksLeftOf, hasCondition, isCowed } from '@axe/domain/rules5e/conditions';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import { shedOf } from '@axe/domain/rules5e/light-sources';
import { ROUNDS_WITHOUT_END, RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { search } from '@axe/domain/rules5e/searching';
import { enterStanding, enterWhereMoved, standIn } from '@axe/domain/rules5e/standing-spells';
import type { Question } from '@axe/domain/rules5e/telling';
import { knowsOf, lookBefore } from '@axe/domain/rules5e/trodden-ground';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { watchersOf } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const RUNES = 'glyph-of-warding';
const at = (col: number, row: number): number => row * 20 + col;

/** One who makes glyphs with a friend some way off, and a foe that sees none of it made, no fight going on. */
function floor(edition: RulesEdition = '5.2.1', foe = dummy({ hp: 400 }), hex = false) {
  const maker = casterOf({ [RUNES]: 3, symbol: 7 }, { hp: 400 });
  const battle = battleOf(
    [
      ['me', maker, 5, 10],
      ['pal', dummy({ hp: 400 }), 9, 10],
      ['foe', foe, 17, 10],
    ],
    { edition, pouch: { gold: 5000 } }
  );
  if (hex) battle.ground.grid.type = 1;
  battle.turn = '';
  fighterIn(battle, 'foe').effects.push({ name: 'x', from: 'me', condition: 'blinded' });
  return { battle, me: fighterIn(battle, 'me'), pal: fighterIn(battle, 'pal'), foe: fighterIn(battle, 'foe') };
}

/** Has one make a glyph one way at a cell, and gives back what is left of it once the one who saw nothing sees again. */
function make(
  battle: Battle,
  me: Fighter,
  spell: string,
  way: string,
  cell: number,
  of: Question[] = [],
  slot?: number
) {
  const use = asideUsesOf(battle, me).find(
    (one) => one.name === spell && one.way === way && (slot === undefined || one.slot === slot)
  )!;
  const beats = doAside(
    battle,
    me,
    { key: use.key, at: cell, ...(of.length ? { asked: { of, words: [] } } : {}) },
    rolls()
  );
  for (const one of battle.fighters) one.effects = one.effects.filter(({ name }) => name !== 'x');
  battle.turn = 'foe';
  return { beats, left: battle.standing[0] };
}

/** Moves somebody to a cell, going past none between, and gives back what comes of it. */
function goTo(
  battle: Battle,
  one: Fighter,
  cell: number,
  faces: Parameters<typeof rolls> = [],
  skims?: true | 'lands'
) {
  const from = one.at;
  one.at = cell;
  return enterStanding(battle, one, { at: from }, rolls(...faces), skims);
}

const wentOff = (beats: readonly Beat[]) =>
  beats.flatMap((beat) => (beat.is === 'works' && beat.wrought.is === 'wentOff' ? [beat.who] : []));

describe('a glyph put on the ground', () => {
  it.each(RULES_EDITIONS)('goes off on everybody in its area as a foe steps on it, by the rules of %s', (edition) => {
    const { battle, me, pal, foe } = floor(edition);
    const { beats, left } = make(battle, me, RUNES, 'fire', at(6, 10));
    expect(beats).toContainEqual({ is: 'works', who: 'me', name: RUNES, wrought: { is: 'inscribed', at: at(6, 10) } });
    expect([left.turns, left.glyph]).toEqual([ROUNDS_WITHOUT_END, { within: 0 }]);
    expect(goTo(battle, foe, at(12, 10))).toEqual([]);
    const off = goTo(battle, foe, at(6, 10));
    expect(wentOff(off)).toEqual(['foe']);
    for (const one of [me, pal, foe]) expect(dealtTo(off, one.id)['fire']).toBeGreaterThanOrEqual(5);
    expect(battle.standing).toEqual([]);
  });

  it('deals a die more for each level of its slot past the third', () => {
    const thrown = (slot: number) => {
      const { battle, me, foe } = floor();
      const [casting] = me.creature.actions!;
      if (casting.kind === 'spells') casting.spells.push({ spell: RUNES, slot });
      make(battle, me, RUNES, 'cold', at(6, 10), [], slot);
      return dealtTo(goTo(battle, foe, at(6, 10)), 'foe')['cold'];
    };
    expect([thrown(3), thrown(5)]).toEqual([5 * 5, 7 * 5]);
  });

  it('is not set off by those of its maker’s side, nor by one who leaps or flies over it', () => {
    const { battle, me, pal, foe } = floor();
    make(battle, me, RUNES, 'acid', at(6, 10));
    expect(goTo(battle, pal, at(6, 10))).toEqual([]);
    expect(goTo(battle, foe, at(6, 10), [], true)).toEqual([]);
    foe.up = 10;
    expect(goTo(battle, foe, at(6, 10))).toEqual([]);
    foe.up = undefined;
    foe.creature = { ...foe.creature, speed: { walk: 0, fly: 60 } };
    expect(goTo(battle, foe, at(6, 10))).toEqual([]);
    foe.creature = { ...foe.creature, speed: { walk: 30 } };
    foe.hp = 0;
    expect(goTo(battle, foe, at(6, 10))).toEqual([]);
    foe.hp = 400;
    expect(wentOff(goTo(battle, foe, at(6, 10), [], 'lands'))).toEqual(['foe']);
  });

  it('is set off by one that comes onto it by magic, and does nothing before to whoever is on it', () => {
    const { battle, me, pal, foe } = floor();
    make(battle, me, 'symbol', 'death', at(6, 10));
    pal.at = at(6, 10);
    expect(standIn(battle, pal, 'end', rolls())).toEqual([]);
    foe.at = at(6, 10);
    const stepped: Beat = { is: 'walk', who: 'foe', way: [at(17, 10), at(6, 10)], feet: 0, how: 'step' };
    expect(wentOff(enterWhereMoved(battle, [stepped], rolls()))).toEqual(['foe']);
  });

  it('does not go off where all magic is stilled', () => {
    const { battle, me, foe } = floor();
    make(battle, me, RUNES, 'fire', at(6, 10));
    const cells = [5, 6, 7].flatMap((col) => [9, 10, 11].map((row) => at(col, row)));
    const { dc, bonus, plus, turns } = battle.standing[0];
    battle.standing.push({ spell: 'antimagic-field', from: 'pal', level: 8, dc, bonus, plus, turns, cells });
    expect(goTo(battle, foe, at(6, 10))).toEqual([]);
    battle.standing.pop();
    expect(wentOff(goTo(battle, foe, at(6, 10)))).toEqual(['foe']);
  });

  it.each([
    ['squares', false],
    ['hexes', true],
  ])('goes off as a foe comes as near as its maker says, with no wall in between, on %s', (_, hex) => {
    const near = (walled: boolean) => {
      const { battle, me, foe } = floor('5.2.1', dummy({ hp: 400 }), hex);
      make(battle, me, RUNES, 'thunder', at(6, 10), ['within20']);
      if (walled) for (let row = 0; row < 20; row++) battle.ground.cells[at(8, row)] = GROUND.solid | GROUND.opaque;
      return [at(11, 10), at(10, 10)].map((cell) => wentOff(goTo(battle, foe, cell)).length);
    };
    expect([near(false), near(true)]).toEqual([
      [0, 1],
      [0, 0],
    ]);
  });

  it('is put within five feet on ground it can lie on', () => {
    const { battle, me } = floor();
    battle.ground.cells[at(4, 10)] = GROUND.solid;
    const { key } = asideUsesOf(battle, me).find(({ name, way }) => name === RUNES && way === 'fire')!;
    expect([at(4, 10), at(7, 10)].map((cell) => doAside(battle, me, { key, at: cell }, rolls()))).toEqual([null, null]);
  });

  it('is put past no wall', () => {
    const isPut = (walls: number[]) => {
      const { battle, me } = floor();
      for (const cell of walls) battle.ground.cells[cell] = GROUND.solid | GROUND.opaque;
      const { key } = asideUsesOf(battle, me).find(({ name, way }) => name === RUNES && way === 'fire')!;
      return doAside(battle, me, { key, at: at(6, 11) }, rolls()) !== null;
    };
    expect([isPut([]), isPut([at(6, 10), at(5, 11)])]).toEqual([true, false]);
  });

  it('is known to those alone who saw it made, till one who searches finds it', () => {
    const found = (edition: RulesEdition, skills: Record<string, number>) => {
      const { battle, me, pal, foe } = floor(edition, dummy({ hp: 400, skills }));
      const { left } = make(battle, me, 'symbol', 'pain', at(6, 10));
      expect([me, pal, foe].map((one) => knowsOf(battle, left, one))).toEqual([true, true, false]);
      search(battle, foe, rolls([5, 20]));
      return knowsOf(battle, left, foe);
    };
    const perceptive = { perception: 9 };
    const shrewd = { investigation: 9 };
    expect(found('5.2.1', perceptive)).toBe(true);
    expect(found('5.2.1', shrewd)).toBe(false);
    expect(found('5.1', perceptive)).toBe(false);
    expect(found('5.1', shrewd)).toBe(true);
  });

  it('is looked for by nobody about to step on it', () => {
    const { battle, me, foe } = floor('5.1');
    make(battle, me, RUNES, 'fire', at(6, 10));
    foe.at = at(9, 10);
    expect(lookBefore(battle, foe, at(7, 10), rolls())).toEqual([]);
  });
});

describe('a symbol', () => {
  it.each([
    ['5.1', 'pain', 'incapacitated'],
    ['5.2.1', 'pain', 'incapacitated'],
    ['5.1', 'stunning', 'stunned'],
    ['5.2.1', 'sleep', 'unconscious'],
    ['5.1', 'fear', 'frightened'],
  ] as const)(
    'by the rules of %s, one of %s has everybody within sixty feet %s, whoever they are',
    (edition, way, is) => {
      const { battle, me, pal, foe } = floor(edition);
      make(battle, me, 'symbol', way, at(6, 10));
      goTo(battle, foe, at(6, 10), [
        [2, 20],
        [2, 20],
        [2, 20],
      ]);
      expect([me, pal, foe].map((one) => hasCondition(one, is))).toEqual([true, true, true]);
      const turns = way === 'sleep' ? 100 : 10;
      expect(foe.effects.find(({ condition }) => condition === is)?.turns).toBe(turns);
    }
  );

  it.each(RULES_EDITIONS)('has those it sets at odds attack and check badly, by the rules of %s', (edition) => {
    const { battle, me, foe } = floor(edition);
    make(battle, me, 'symbol', 'discord', at(6, 10));
    const beats = goTo(battle, foe, at(6, 10), [
      [2, 20],
      [2, 20],
      [2, 20],
    ]);
    expect(hasBoon(foe, 'attacksBadly') && hasBoon(foe, 'checksBadly')).toBe(true);
    const saves = beats.flatMap((beat) => (beat.is === 'save' ? [beat.ability] : []));
    expect(new Set(saves)).toEqual(new Set([edition === '5.1' ? 'con' : 'wis']));
  });

  it('glows on for ten minutes once it has gone off, and sheds no light before', () => {
    const { battle, me, foe } = floor();
    const { left } = make(battle, me, 'symbol', 'death', at(6, 10));
    expect(shedOf(battle, left)).toBeUndefined();
    goTo(battle, foe, at(6, 10));
    expect([left.turns, left.glyph, shedOf(battle, left)]).toEqual([100, undefined, { fills: 'dim' }]);
    expect(left.cells).toContain(at(17, 10));
  });

  it('asks again of whoever ends a turn in it, but once a turn by the newer rules alone', () => {
    const asked = (edition: RulesEdition) => {
      const { battle, me, foe } = floor(edition);
      make(battle, me, 'symbol', 'death', at(6, 10));
      goTo(battle, foe, at(6, 10));
      const count = () => standIn(battle, foe, 'end', rolls()).filter(({ is }) => is === 'save').length;
      const first = count();
      for (const one of battle.standing) one.caught = undefined;
      return [first, count()];
    };
    expect([asked('5.1'), asked('5.2.1')]).toEqual([
      [1, 1],
      [0, 1],
    ]);
  });

  it('has one afraid of it go thirty feet off the glyph on its own feet, and no farther, its action left', () => {
    const { battle, me, foe } = floor('5.2.1', dummy({ hp: 400, speed: { walk: 60 } }));
    make(battle, me, 'symbol', 'fear', at(6, 10), ['within10']);
    goTo(battle, foe, at(8, 10), [
      [2, 20],
      [2, 20],
      [2, 20],
    ]);
    me.at = at(12, 10);
    me.hp = 0;
    const beats = beginTurn(battle, foe, rolls());
    expect(beats).toContainEqual({ is: 'flee', who: 'foe', from: 'me', name: 'symbol', place: true });
    const far = feetBetween(battle.ground.grid, foe, { at: at(6, 10), span: 1 });
    expect([far, foe.spent.action, foe.spent.feet]).toEqual([40, undefined, 30]);
  });

  it('daunts one afraid of it while the glyph is in sight, wherever whoever made it is', () => {
    const { battle, me, foe } = floor();
    make(battle, me, 'symbol', 'fear', at(6, 10));
    goTo(battle, foe, at(6, 10), [
      [2, 20],
      [2, 20],
      [2, 20],
    ]);
    foe.at = at(12, 10);
    for (let row = 0; row < 20; row++) battle.ground.cells[at(8, row)] = GROUND.solid | GROUND.opaque;
    me.at = at(10, 10);
    expect(isCowed(battle, foe)).toBe(false);
    foe.at = at(7, 12);
    expect(isCowed(battle, foe)).toBe(true);
  });

  it('leaves the hopeless nothing harmful to do, and the rest of their turn', () => {
    const { battle, me, foe } = floor('5.1', casterOf({ fireball: 3, 'cure-wounds': 1 }, { hp: 400 }));
    make(battle, me, 'symbol', 'hopelessness', at(6, 10));
    goTo(battle, foe, at(6, 10), [
      [2, 20],
      [2, 20],
      [2, 20],
    ]);
    const ready = handUsesOf(battle, foe).flatMap(({ name, isReady }) => (isReady ? [name] : []));
    expect([ready.includes('fireball'), ready.includes('Club'), ready.includes('cure-wounds')]).toEqual([
      false,
      false,
      true,
    ]);
    expect(attacksLeftOf(battle, foe)).toBe(0);
    me.at = at(7, 10);
    expect(watchersOf(battle, me)).toEqual([]);
    foe.effects = [];
    expect(watchersOf(battle, me).map(({ foe: one }) => one.id)).toEqual(['foe']);
  });

  it('has the insane do nothing but wander the way a die sends them', () => {
    const { battle, me, foe } = floor('5.1');
    make(battle, me, 'symbol', 'insanity', at(6, 10));
    goTo(battle, foe, at(6, 10), [
      [2, 20],
      [2, 20],
      [2, 20],
    ]);
    const beats = beginTurn(battle, foe, rolls([5, 8]));
    expect(beats).toContainEqual({ is: 'addled', who: 'foe', name: 'symbol', die: 8, face: 5, does: 'wander' });
    expect([foe.at, foe.spent.action]).toEqual([at(6, 16), true]);
  });
});
