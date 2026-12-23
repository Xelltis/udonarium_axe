import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { type BattleGround, ETHEREAL, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { brinksOver, cellsDown, goDown, goDownAfter, waysDown } from '@axe/domain/rules5e/descending';
import { cellsToPutAt, doByHand, HAND_CLIMB, HAND_DOWN, handUsesOf, takenBy } from '@axe/domain/rules5e/hand';
import { bring } from '@axe/domain/rules5e/harm';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { groundAfter, type Snare } from '@axe/domain/rules5e/snares';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 14;
const at = (col: number, row = 0): number => row * COLS + col;
const DEPTHS = [10, 30, 60, 120];

const told = <K extends Beat['is']>(beats: readonly Beat[] | null, is: K) =>
  (beats ?? []).filter((beat): beat is Extract<Beat, { is: K }> => beat.is === is);

interface Dug {
  edition?: RulesEdition;
  tier?: number;
  cells?: number[];
  kind?: Snare['kind'];
  others?: [id: string, creature: Creature, col: number, row: number][];
}

/** Somebody on the brink of an open pit, two cells of one row, with a foe at the far end of the board. */
function onBrink(
  creature: Creature,
  { edition = '5.1', tier = 0, cells = [at(3), at(4)], kind = 'pit', others = [] }: Dug = {}
) {
  const snare: Snare = { id: 'p', kind, cells, tier, sprung: 1, known: true };
  const ground: BattleGround = openGround(COLS, 3);
  const battle = battleOf([['me', creature, 2, 0], ...others, ['foe', dummy({ hp: 200 }), 13, 2]], {
    edition,
    ground: groundAfter(ground, [snare]),
  });
  battle.snares = [snare];
  battle.round = 2;
  return { battle, snare, me: fighterIn(battle, 'me') };
}

const plain = (over: Partial<Creature> = {}): Creature => dummy({ hp: 200, ...over });
const climber = (): Creature => plain({ speed: { walk: 30, climb: 30 } });
const winged = (): Creature => plain({ speed: { walk: 30, fly: 30 } });
const nameOf = (battle: Battle, me: Fighter) =>
  handUsesOf(battle, me)
    .filter(({ key }) => key === HAND_DOWN.climbs || key === HAND_DOWN.jumps)
    .map(({ name, asks, isReady }) => [name, asks, isReady]);

describe('climbing down into a pit', () => {
  it.each([
    [plain, 25],
    [climber, 15],
    [winged, 15],
  ] as const)('costs the step and two feet for each foot of it, or one to what climbs or flies', (made, feet) => {
    const { battle, me } = onBrink(made());
    const beats = goDown(battle, me, 'climbs', at(3), rolls());
    expect(beats.map(({ is }) => is)).toEqual(['walk', 'climb']);
    expect(told(beats, 'climb')).toEqual([{ is: 'climb', who: 'me', feet: 10, left: 0, down: true }]);
    expect([me.at, me.up, me.climbing, me.hp, me.spent.feet]).toEqual([at(3), -10, undefined, 200, feet]);
    expect(settleStanding(battle, rolls())).toEqual([]);
  });

  it('gets as far as its feet take it, holds on there, and goes on from there in its next turn', () => {
    const { battle, me } = onBrink(plain(), { tier: 1 });
    expect(told(goDown(battle, me, 'climbs', at(3), rolls()), 'climb')).toEqual([
      { is: 'climb', who: 'me', feet: 10, left: 20, down: true },
    ]);
    expect([me.up, me.climbing, me.spent.feet]).toEqual([-10, true, 25]);
    expect(settleStanding(battle, rolls())).toEqual([]);
    expect(goDown(battle, me, 'climbs', undefined, rolls())).toEqual([]);
    me.spent = freshTurn();
    expect(goDown(battle, me, 'climbs', undefined, rolls())).toEqual([
      { is: 'climb', who: 'me', feet: 15, left: 5, down: true },
    ]);
    expect([me.up, me.climbing, me.spent.feet]).toEqual([-25, true, 30]);
    me.spent = freshTurn();
    goDown(battle, me, 'climbs', undefined, rolls());
    expect([me.up, me.climbing, me.spent.feet]).toEqual([-30, undefined, 10]);
    expect(waysDown(battle, me)).toEqual([]);
  });

  it('is not begun with feet for less than five of the way, nor lying down', () => {
    const short = onBrink(plain({ speed: { walk: 10 } }));
    expect(cellsDown(short.battle, short.me, 'climbs')).toEqual([]);
    expect(cellsDown(short.battle, short.me, 'jumps')).toEqual([at(3)]);
    const lying = onBrink(plain());
    bring(lying.battle, lying.me, { is: 'prone' }, { name: 'x', by: 'foe' });
    expect(cellsDown(lying.battle, lying.me, 'climbs')).toEqual([]);
    expect(cellsDown(lying.battle, lying.me, 'jumps')).toEqual([at(3)]);
  });

  it('is beyond most by the newer rules, unless a rope is let down there or the pit is a cleft', () => {
    const { battle, me, snare } = onBrink(plain(), { edition: '5.2.1' });
    expect(waysDown(battle, me)).toEqual([
      { way: 'climbs', asks: true, isReady: false },
      { way: 'jumps', asks: true, isReady: true },
    ]);
    snare.roped = true;
    expect(cellsDown(battle, me, 'climbs')).toEqual([at(3)]);
    const cleft = onBrink(plain(), { edition: '5.2.1', kind: 'fissure' });
    expect(cellsDown(cleft.battle, cleft.me, 'climbs')).toEqual([at(3)]);
    const spider = onBrink(climber(), { edition: '5.2.1' });
    expect(cellsDown(spider.battle, spider.me, 'climbs')).toEqual([at(3)]);
  });

  it('is holding on to the wall of it, which no rough ground there trips one up on', () => {
    const { battle, me } = onBrink(plain());
    battle.ground.cells[at(3)] |= GROUND.rough;
    expect(goDown(battle, me, 'climbs', at(3), rolls([1, 20])).map(({ is }) => is)).toEqual(['walk', 'climb']);
    expect(me.effects).toEqual([]);
  });

  it('draws a blow from whoever it goes out of the reach of', () => {
    const biter = plain({ actions: dummy().actions });
    const { battle, me } = onBrink(plain(), { others: [['foe2', biter, 2, 1]] });
    const beats = goDown(battle, me, 'climbs', at(3), rolls([10, 1]));
    expect(told(beats, 'attack').map(({ who }) => who)).toEqual(['foe2']);
  });

  it('is of nobody with others in the way there, with a floor over it, or out of its turn', () => {
    const { battle, me } = onBrink(plain(), { others: [['b', plain(), 3, 0]] });
    fighterIn(battle, 'b').up = -10;
    expect([cellsDown(battle, me, 'climbs'), cellsDown(battle, me, 'jumps')]).toEqual([[], []]);
    const other = onBrink(plain());
    other.battle.turn = 'foe';
    expect(cellsDown(other.battle, other.me, 'jumps')).toEqual([]);
    other.battle.turn = 'me';
    for (const cell of other.snare.cells) other.battle.ground.cells[cell] |= GROUND.lidded;
    expect(waysDown(other.battle, other.me)).toEqual([]);
  });

  it('is of none on the ethereal plane, up in the air, or that goes the way it is compelled', () => {
    const { battle, me } = onBrink(plain());
    const both = () => [cellsDown(battle, me, 'climbs'), cellsDown(battle, me, 'jumps')];
    expect(both()).toEqual([[at(3)], [at(3)]]);
    me.within = ETHEREAL;
    expect(both()).toEqual([[], []]);
    me.within = undefined;
    me.up = 5;
    expect(both()).toEqual([[], []]);
    me.up = undefined;
    me.effects.push({ name: 'compulsion', from: 'foe', heading: 90, boon: { compelled: true } });
    expect(both()).toEqual([[], []]);
  });

  it('goes past no corner of a wall', () => {
    const { battle, me } = onBrink(plain(), { cells: [at(3, 1)] });
    expect(cellsDown(battle, me, 'jumps')).toEqual([at(3, 1)]);
    battle.ground.cells[at(3)] |= GROUND.solid;
    expect(cellsDown(battle, me, 'jumps')).toEqual([]);
  });
});

describe('jumping into a pit', () => {
  it.each([
    [0, 'pit', 1, 4],
    [1, 'pit', 1, 12],
    [1, 'spikes', 2, 12],
  ] as const)('takes the step alone, and is a fall like any (tier %d, %s)', (tier, kind, parts, harm) => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, me } = onBrink(plain(), { edition, tier, kind });
      const beats = goDown(battle, me, 'jumps', at(3), rolls());
      const hurts = told(beats, 'hurt').flatMap((one) => one.parts);
      expect(told(beats, 'fall').map(({ feet }) => feet)).toEqual([DEPTHS[tier]]);
      expect([hurts.length, hurts[0].type, hurts[0].amount]).toEqual([parts, 'bludgeoning', harm]);
      expect([me.at, me.up, me.climbing, me.spent.feet]).toEqual([at(3), -DEPTHS[tier], undefined, 5]);
      expect(me.effects.map(({ condition }) => condition)).toContain('prone');
    }
  });

  it('takes the feet for the step over the brink', () => {
    const { battle, me } = onBrink(plain());
    me.spent.feet = 25;
    expect(cellsDown(battle, me, 'jumps')).toEqual([at(3)]);
    me.spent.feet = 30;
    expect(cellsDown(battle, me, 'jumps')).toEqual([]);
  });

  it('is of none that flies, which goes down on the wing', () => {
    const { battle, me } = onBrink(winged());
    expect(cellsDown(battle, me, 'jumps')).toEqual([]);
    expect(nameOf(battle, me)).toEqual([['Climb Down', 'place', true]]);
    expect(goDown(battle, me, 'jumps', at(3), rolls())).toEqual([]);
  });

  it('is letting go of the wall for one that holds on to it, which falls no farther than is left', () => {
    const { battle, me } = onBrink(plain(), { tier: 1 });
    goDown(battle, me, 'climbs', at(3), rolls());
    expect(nameOf(battle, me)).toEqual([
      ['Climb Down', 'nothing', false],
      ['Let Go', 'nothing', true],
    ]);
    const beats = doByHand(battle, me, { key: HAND_DOWN.jumps }, rolls());
    expect(told(beats, 'fall').map(({ feet }) => feet)).toEqual([20]);
    expect([me.up, me.climbing]).toEqual([-30, undefined]);
  });
});

describe('a hand that has one go down', () => {
  it('chooses where from the brink, and is offered nothing of it away from one', () => {
    const { battle, me } = onBrink(plain());
    expect(nameOf(battle, me)).toEqual([
      ['Climb Down', 'place', true],
      ['Jump Down', 'place', true],
    ]);
    for (const key of Object.values(HAND_DOWN)) {
      expect(cellsToPutAt(battle, me, key)).toEqual([at(3)]);
      expect(takenBy(battle, me, key, at(3))).toEqual({ cells: [at(3)], caught: [] });
      expect(takenBy(battle, me, key, at(4))).toBeNull();
      expect(doByHand(battle, me, { key, at: at(4) }, rolls())).toBeNull();
      expect(doByHand(battle, me, { key }, rolls())).toBeNull();
    }
    expect(told(doByHand(battle, me, { key: HAND_DOWN.climbs, at: at(3) }, rolls()), 'climb')).toHaveLength(1);
    me.spent = freshTurn();
    expect(nameOf(battle, me)).toEqual([]);
    expect(handUsesOf(battle, me).map(({ key }) => key)).toContain(HAND_CLIMB);
    me.up = undefined;
    me.at = at(1);
    expect(nameOf(battle, me)).toEqual([]);
  });
});

describe('one that goes for somebody down in a pit', () => {
  const biter = (over: Partial<Creature> = {}): Creature => plain({ actions: dummy().actions, ...over });

  /** A creature some way off from the pit its only foe is at the bottom of. */
  const sunk = (creature: Creature, set: Dug = {}) => {
    const made = onBrink(creature, set);
    const foe = fighterIn(made.battle, 'foe');
    Object.assign(foe, { at: at(4), up: -DEPTHS[set.tier ?? 0] });
    made.me.at = at(0);
    return { ...made, foe };
  };

  const play = (battle: Battle, me: Fighter): Beat[] => {
    const beats: Beat[] = [];
    battle.turn = me.id;
    me.spent = freshTurn();
    for (let nth = 0; nth < 8; nth++) {
      const done = takeStep(battle, me, rolls([15, 20], [4, 6]));
      if (!done) break;
      beats.push(...done);
    }
    return beats;
  };

  it('goes to the brink and down after them, where it would else have nobody to go at', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, me } = sunk(biter(), { edition });
      const beats = [...play(battle, me), ...play(battle, me)];
      expect([me.at, me.up]).toEqual([at(3), edition === '5.1' ? -5 : -10]);
      expect(told(beats, edition === '5.1' ? 'climb' : 'fall')).toHaveLength(1);
      expect(told(beats, 'attack').length).toBeGreaterThan(0);
    }
  });

  it('jumps into none that would take too much out of it', () => {
    const { battle, me, foe } = sunk(biter({ hp: 20 }), { edition: '5.2.1', tier: 1 });
    play(battle, me);
    play(battle, me);
    expect(me.up).toBeUndefined();
    me.at = at(2);
    me.spent = freshTurn();
    expect(goDownAfter(battle, me, [foe], rolls())).toBeNull();
    me.hp = 21;
    expect(told(goDownAfter(battle, me, [foe], rolls()), 'fall')).toHaveLength(1);
  });

  it('goes down into the pit they are in, not another beside that', () => {
    const { battle, me } = onBrink(biter());
    battle.snares!.push({ id: 'q', kind: 'pit', cells: [at(0, 1), at(1, 1)], tier: 0, sprung: 1, known: true });
    battle.ground = groundAfter(battle.ground, battle.snares!);
    const foe = fighterIn(battle, 'foe');
    Object.assign(foe, { at: at(0, 1), up: -10 });
    goDownAfter(battle, me, [foe], rolls());
    expect([me.at, me.up]).toEqual([at(1, 1), -10]);
  });

  it('comes to the brink only where it can step down from, to a cell of the pit with nobody in it', () => {
    const { battle, me } = onBrink(biter(), { cells: [at(3, 1), at(4, 1)] });
    const foe = fighterIn(battle, 'foe');
    Object.assign(foe, { at: at(4, 1), up: -10 });
    const brinks = [at(2, 0), at(2, 1), at(5, 1)];
    expect(brinks.map(brinksOver(battle, me, [foe]))).toEqual([true, true, false]);
    battle.ground.cells[at(3, 0)] |= GROUND.solid;
    expect(brinks.map(brinksOver(battle, me, [foe]))).toEqual([false, true, false]);
  });
});
