import { isBarred } from '@axe/domain/rules5e/barred-uses';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { takeStep } from '@axe/domain/rules5e/choose';
import {
  cellsToward,
  COMPASS,
  compassOf,
  compelledWay,
  headingTo,
  moveCompelled,
  steer,
  whereCompelled,
} from '@axe/domain/rules5e/compelled';
import {
  cellsToPutAt,
  doByHand,
  HAND_COMPELLED,
  HAND_WALK,
  handReach,
  handUsesOf,
  takenBy,
} from '@axe/domain/rules5e/hand';
import type { Creature, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;
const STEER = 'bonus/spell/compulsion/0';
const CAST = 'action/spell/compulsion/4';
const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

const CASTING: SpellsAction = {
  kind: 'spells',
  name: 'Spellcasting',
  text: '',
  ability: 'cha',
  dc: 13,
  bonus: 5,
  spells: [{ spell: 'compulsion', slot: 4 }],
  slots: { 4: 2 },
};

/** A bard who has cast compulsion on two foes that failed the save, one beside it and one three cells off. */
function fight(edition: RulesEdition, foe: Partial<Creature> = {}) {
  const battle = battleOf(
    [
      ['me', dummy({ scores: [10, 10, 10, 10, 10, 16], actions: [CASTING] }), 5, 10],
      ['foe', dummy({ hp: 200, ...foe }), 6, 10],
      ['foe2', dummy({ hp: 200 }), 8, 10],
    ],
    { edition }
  );
  const [me, one, two] = ['me', 'foe', 'foe2'].map((id) => fighterIn(battle, id));
  beginTurn(battle, me, rolls());
  doByHand(battle, me, { key: CAST, targets: ['foe', 'foe2'] }, rolls([1, 20], [1, 20]));
  return { battle, me, foe: one, other: two };
}

const isCompelled = (one: Fighter): boolean => one.effects.some((effect) => effect.boon?.compelled);
const beatsOf = (beats: Beat[] | null, is: Beat['is']): Beat[] => (beats ?? []).filter((one) => one.is === is);
const point = (battle: Battle, me: Fighter, cell: number): Beat[] | null =>
  doByHand(battle, me, { key: STEER, at: cell }, rolls());

describe('the ways a caster points', () => {
  it('are told as the nearest of eight, east first and round by south', () => {
    expect(COMPASS.map((_, nth) => compassOf(nth * 45))).toEqual([...COMPASS]);
    expect([-90, -45, 180, -180, 22, 23, 360].map(compassOf)).toEqual([
      'north',
      'northEast',
      'west',
      'west',
      'east',
      'southEast',
      'east',
    ]);
  });

  it('are measured from the middle of the space the caster takes up', () => {
    const { battle, me } = fight('5.2.1');
    expect([at(9, 10), at(5, 15), at(1, 10), at(5, 2), at(7, 12)].map((cell) => headingTo(battle, me, cell))).toEqual([
      0, 90, 180, -90, 45,
    ]);
    expect(headingTo(battle, me, me.at)).toBeUndefined();
    me.span = 3;
    expect(headingTo(battle, me, at(6, 5))).toBe(-90);
    expect(headingTo(battle, me, at(12, 11))).toBe(0);
  });

  it('are drawn as the cells on the line to the one pointed at, but its own', () => {
    const { battle, me } = fight('5.2.1');
    expect(cellsToward(battle, me, at(8, 10))).toEqual([at(6, 10), at(7, 10), at(8, 10)]);
    expect(cellsToward(battle, me, at(3, 8))).toEqual([at(4, 9), at(3, 8)]);
    me.span = 3;
    expect(cellsToward(battle, me, at(10, 11))).toEqual([at(8, 11), at(9, 11), at(10, 11)]);
  });
});

describe('pointing those a spell compels', () => {
  it.each(EDITIONS)('is offered as a bonus action at a place, while the spell compels somebody (%s)', (edition) => {
    const { battle, me, foe, other } = fight(edition);
    expect([isCompelled(foe), isCompelled(other)]).toEqual([true, true]);
    const steers = handUsesOf(battle, me).filter((use) => use.steers);
    expect(steers).toEqual([expect.objectContaining({ key: STEER, name: 'compulsion', asks: 'place', isReady: true })]);
    expect(steers[0].left).toBeUndefined();
    const cells = cellsToPutAt(battle, me, STEER);
    expect(cells).toHaveLength(COLS * COLS - 1);
    expect(cells).not.toContain(me.at);
    expect(takenBy(battle, me, STEER, at(7, 10))).toEqual({ cells: [at(6, 10), at(7, 10)], caught: [] });
    expect(takenBy(battle, me, STEER, me.at)).toBeNull();
    foe.effects = [];
    other.effects = [];
    expect(handUsesOf(battle, me).some((use) => use.steers)).toBe(false);
  });

  it('points every one of them, takes the bonus action and no slot, and may not be done twice', () => {
    const { battle, me, foe, other } = fight('5.2.1');
    const used = { ...me.used };
    expect(point(battle, me, at(5, 2))).toEqual([{ is: 'steer', who: 'me', name: 'compulsion', heading: -90 }]);
    expect([foe, other].map((one) => compelledWay(battle, one)?.heading)).toEqual([-90, -90]);
    expect([me.spent.bonus, me.used]).toEqual([true, used]);
    expect(point(battle, me, at(5, 15))).toBeNull();
  });

  it('is nothing of what another caster compels, nor turned on nowhere', () => {
    const { battle, me, foe, other } = fight('5.2.1');
    expect(steer(battle, me, undefined)).toEqual([]);
    expect(steer(battle, me, me.at)).toEqual([]);
    expect(steer(battle, foe, at(1, 1))).toEqual([]);
    expect([foe, other].map((one) => compelledWay(battle, one))).toEqual([undefined, undefined]);
    expect(usesOf(battle, foe, 'bonus').some(({ action }) => action.kind === 'steer')).toBe(false);
  });

  it('is no casting of a spell, which keeps one who may cast none from no pointing', () => {
    const { battle, me } = fight('5.2.1');
    const use = usesOf(battle, me, 'bonus').find(({ action }) => action.kind === 'steer')!;
    me.effects.push({ name: 'silent', from: 'foe', boon: { noSpells: true } });
    expect(isBarred(battle, me, use)).toBe(false);
    const cast = usesOf(battle, me, 'action').some((one) => one.cast);
    expect(cast).toBe(false);
  });
});

describe('one a spell compels', () => {
  it('moves as its turn begins by the newer rules, all its feet, and saves again', () => {
    const { battle, me, foe } = fight('5.2.1');
    point(battle, me, at(5, 2));
    const beats = beginTurn(battle, foe, rolls([1, 20]));
    expect(beatsOf(beats, 'compelled')).toEqual([
      { is: 'compelled', who: 'foe', from: 'me', name: 'compulsion', heading: -90 },
    ]);
    expect(foe.at).toBe(at(6, 4));
    expect(beatsOf(beats, 'save')).toEqual([expect.objectContaining({ ability: 'wis', dc: 13, made: false })]);
    expect(isCompelled(foe)).toBe(true);
    expect(compelledWay(battle, foe)).toBeUndefined();
    expect(handReach(battle, foe).cells).toEqual([]);
    expect(beatsOf(endTurn(battle, foe, rolls()), 'compelled')).toEqual([]);
  });

  it('is let go altogether once it makes the save after moving, and the others are not', () => {
    const { battle, me, foe, other } = fight('5.2.1');
    point(battle, me, at(5, 2));
    me.reacted = true;
    beginTurn(battle, foe, rolls([20, 20]));
    expect(foe.effects).toEqual([]);
    expect(isCompelled(other)).toBe(true);
  });

  it('is compelled by the newer rules only while the spell charms it, and by the older with no charm', () => {
    const { battle, me, foe } = fight('5.2.1');
    point(battle, me, at(5, 2));
    foe.effects = foe.effects.filter((one) => one.condition !== 'charmed');
    expect(compelledWay(battle, foe)).toBeUndefined();
    foe.effects.push({ name: 'compulsion', from: 'foe2', condition: 'charmed' });
    expect(compelledWay(battle, foe)).toBeUndefined();
    foe.effects.push({ name: 'charm-person', from: 'me', condition: 'charmed' });
    expect(compelledWay(battle, foe)).toBeUndefined();
    battle.edition = '5.1';
    expect(compelledWay(battle, foe)).toBeDefined();
    foe.hp = 0;
    expect(compelledWay(battle, foe)).toBeUndefined();
  });

  it('may act first by the older rules, but walks nowhere of its own before it has moved so', () => {
    const { battle, me, foe } = fight('5.1');
    point(battle, me, at(5, 2));
    expect(beatsOf(beginTurn(battle, foe, rolls()), 'compelled')).toEqual([]);
    expect(foe.at).toBe(at(6, 10));
    expect(handReach(battle, foe).cells).toEqual([]);
    expect(doByHand(battle, foe, { key: HAND_WALK, to: at(6, 9) }, rolls())).toBeNull();
    expect(doByHand(battle, foe, { key: 'action/blow/Club', targets: ['me'] }, rolls([2, 20]))).not.toBeNull();
    const beats = doByHand(battle, foe, { key: HAND_COMPELLED }, rolls([1, 20]));
    expect(beatsOf(beats, 'compelled')).toHaveLength(1);
    expect(foe.at).toBe(at(6, 4));
    expect(doByHand(battle, foe, { key: HAND_COMPELLED }, rolls())).toBeNull();
  });

  it('moves as its turn ends by the older rules, where it has not yet', () => {
    const { battle, me, foe } = fight('5.1');
    point(battle, me, at(5, 2));
    beginTurn(battle, foe, rolls());
    expect(beatsOf(endTurn(battle, foe, rolls([1, 20])), 'compelled')).toHaveLength(1);
    expect(foe.at).toBe(at(6, 4));
  });

  it('strikes first and moves after by the older rules, played by itself', () => {
    const { battle, me, foe } = fight('5.1');
    point(battle, me, at(5, 2));
    beginTurn(battle, foe, rolls());
    const first = takeStep(battle, foe, rolls([2, 20]));
    expect([beatsOf(first, 'compelled').length, foe.spent.action, foe.at]).toEqual([0, true, at(6, 10)]);
    const second = takeStep(battle, foe, rolls([1, 20]));
    expect(beatsOf(second, 'compelled')).toHaveLength(1);
    expect(foe.at).toBe(at(6, 4));
  });

  it('moves before anything else where nobody is in its reach, played by itself', () => {
    const { battle, me, other } = fight('5.1');
    point(battle, me, at(5, 2));
    beginTurn(battle, other, rolls());
    const beats = takeStep(battle, other, rolls([1, 20]));
    expect(beatsOf(beats, 'compelled')).toHaveLength(1);
    expect(other.spent.action).toBeFalsy();
    expect(other.at).toBe(at(8, 4));
  });

  it('saves again though it can move no farther', () => {
    const { battle, me, foe } = fight('5.2.1', { speed: { walk: 0 } });
    point(battle, me, at(5, 2));
    battle.turn = 'foe';
    const beats = moveCompelled(battle, foe, rolls([1, 20]));
    expect(beats.map(({ is }) => is)).toEqual(['compelled', 'save']);
    expect(foe.at).toBe(at(6, 10));
  });

  it('goes round whoever would strike at it by the newer rules, where that takes it as far', () => {
    const { battle, me, foe, other } = fight('5.2.1');
    other.at = at(19, 19);
    Object.assign(me, { at: at(9, 11), creature: dummy() });
    for (const effect of foe.effects) if (effect.boon?.compelled) effect.heading = 0;
    const beats = beginTurn(battle, foe, rolls([1, 20]));
    expect(beatsOf(beats, 'attack')).toEqual([]);
    expect(foe.at % COLS).toBe(12);
  });

  it('ends in harm left lying only by the newer rules, and there only where nowhere as far is safe', () => {
    const ends = (edition: RulesEdition, harmful: (cell: number) => boolean): number => {
      const { battle, foe } = fight(edition);
      battle.rouses = (_, cell) => harmful(cell);
      return whereCompelled(battle, foe, -90);
    };
    const row4 = (cell: number): boolean => Math.floor(cell / COLS) === 4;
    expect(EDITIONS.map((edition) => ends(edition, row4))).toEqual([at(6, 5), at(6, 4)]);
    const straight = EDITIONS.map((edition) => ends(edition, (cell) => cell === at(6, 4)));
    expect(straight.map((cell) => [Math.floor(cell / COLS), Math.abs((cell % COLS) - 6)])).toEqual([
      [4, 1],
      [4, 1],
    ]);
  });

  it('minds no blow on its way by the older rules, and saves no more where one fells it', () => {
    const { battle, me, foe, other } = fight('5.1');
    other.at = at(19, 19);
    Object.assign(me, { at: at(9, 11), creature: dummy() });
    foe.hp = 1;
    for (const effect of foe.effects) if (effect.boon?.compelled) effect.heading = 0;
    battle.turn = 'foe';
    const beats = moveCompelled(battle, foe, rolls([19, 20]));
    expect(beatsOf(beats, 'save')).toEqual([]);
    expect(foe.hp).toBe(0);
  });

  it('has no feet left to walk with where the edge of the board stops it short', () => {
    const { battle, me, foe } = fight('5.2.1');
    foe.at = at(6, 2);
    point(battle, me, at(5, 2));
    beginTurn(battle, foe, rolls([1, 20]));
    expect(foe.at).toBe(at(6, 0));
    expect(handReach(battle, foe).cells).toEqual([]);
    steer(battle, me, at(5, 2));
    foe.spent.feet = 0;
    expect(moveCompelled(battle, foe, rolls([1, 20])).map(({ is }) => is)).toEqual(['compelled', 'save']);
  });

  it('stays where it is with nothing but wall the way it is pointed', () => {
    const { battle, foe } = fight('5.2.1');
    foe.at = at(6, 0);
    expect(whereCompelled(battle, foe, -90)).toBe(at(6, 0));
    battle.rouses = (_, cell) => cell === foe.at;
    expect(whereCompelled(battle, foe, -90)).toBe(at(6, 0));
  });
});

describe('a caster played by itself', () => {
  it('points its foes away from its side', () => {
    const { battle, me, foe, other } = fight('5.2.1');
    const beats = takeStep(battle, me, rolls());
    expect(beatsOf(beats, 'steer')).toHaveLength(1);
    expect(compelledWay(battle, foe)?.heading).toBe(0);
    expect(whereCompelled(battle, other, 0)).toBe(at(14, 10));
  });

  it.each(EDITIONS)('casts it on foes at hand (%s)', (edition) => {
    const { battle, me, foe, other } = fight(edition);
    for (const one of [foe, other]) one.effects = [];
    me.holding = undefined;
    beginTurn(battle, me, rolls());
    for (let nth = 0; nth < 3 && !me.spent.action; nth++) takeStep(battle, me, rolls([1, 20], [1, 20]));
    expect([isCompelled(foe), isCompelled(other)]).toEqual([true, true]);
  });
});
