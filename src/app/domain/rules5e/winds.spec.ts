import { type Battle, type Beat, freshTurn, type StandingSpell } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { takenBy } from '@axe/domain/rules5e/hand';
import type { Creature, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { blowAway } from '@axe/domain/rules5e/winds';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 24;
const cell = (col: number, row: number) => row * COLS + col;
const GUST = 'gust-of-wind';

/** One who raises winds, and the clouds and walls they blow on. */
function wizard(): Creature {
  const spells: SpellsAction['spells'] = [
    { spell: GUST, slot: 2 },
    { spell: 'thunderwave', slot: 1 },
    { spell: 'stinking-cloud', slot: 3 },
    { spell: 'wind-wall', slot: 3 },
    { spell: 'cloudkill', slot: 5 },
    { spell: 'prismatic-wall', slot: 9 },
  ];
  return dummy({
    hp: 200,
    scores: [10, 10, 10, 18, 10, 10],
    actions: [
      {
        kind: 'spells',
        name: 'Spellcasting',
        text: '',
        dc: 15,
        bonus: 7,
        spells,
        slots: { 1: 2, 2: 2, 3: 3, 5: 2, 9: 1 },
      },
    ],
  });
}

/** A fight on open ground of a caster at a place, another caster far off, and those given. */
function fight(
  edition: RulesEdition,
  at: readonly [number, number],
  others: readonly (readonly [string, Creature, number, number])[] = []
): Battle {
  const ground = openGround(COLS, COLS);
  return battleOf([['a', wizard(), at[0], at[1]], ['c', wizard(), 22, 22], ...others], { edition, ground });
}

/** Has a caster cast a spell as it is aimed, afresh this turn, and answers what came of it. */
function cast(battle: Battle, spell: string, aim: Parameters<typeof perform>[3], who = 'a', way?: string): Beat[] {
  const caster = fighterIn(battle, who);
  caster.spent = freshTurn();
  battle.turn = who;
  const use = usesOf(battle, caster, 'action').find(
    (one) => one.cast?.spell.id === spell && (way === undefined || one.cast.way === way)
  );
  if (!use) throw new Error(`no ${spell}`);
  return perform(battle, caster, use, aim, rolls());
}

/** Has the caster turn the wind it left toward a cell with its bonus action, where it may. */
function turnGust(battle: Battle, at: number): Beat[] | undefined {
  const caster = fighterIn(battle, 'a');
  caster.spent = freshTurn();
  const use = usesOf(battle, caster, 'bonus').find((one) => one.standing?.spell === GUST);
  return use && perform(battle, caster, use, { at }, rolls());
}

const gust = (battle: Battle): StandingSpell | undefined => battle.standing.find((one) => one.spell === GUST);
const placeOf = (battle: Battle, id: string): number => fighterIn(battle, id).at;

describe('a gust of wind', () => {
  it('blows a line from its caster that pushes everybody in it fifteen feet along it, at the times each book says', () => {
    const others = [
      ['foe', dummy(), 8, 10],
      ['b', dummy(), 8, 11],
      ['foe2', dummy(), 8, 14],
    ] as const;
    const newer = fight('5.2.1', [5, 10], others);
    cast(newer, GUST, { at: cell(10, 10) });
    expect(gust(newer)?.toward).toEqual({ x: 1, y: 0 });
    expect(gust(newer)?.held).toBe(true);
    expect([placeOf(newer, 'foe'), placeOf(newer, 'b'), placeOf(newer, 'foe2')]).toEqual([
      cell(11, 10),
      cell(11, 11),
      cell(8, 14),
    ]);
    const older = fight('5.1', [5, 10], others);
    cast(older, GUST, { at: cell(10, 10) });
    expect(placeOf(older, 'foe')).toBe(cell(8, 10));
    beginTurn(older, fighterIn(older, 'foe'), rolls());
    expect(placeOf(older, 'foe')).toBe(cell(11, 10));
    endTurn(older, fighterIn(older, 'foe'), rolls());
    expect(placeOf(older, 'foe')).toBe(cell(11, 10));
    beginTurn(older, fighterIn(older, 'b'), rolls());
    expect(placeOf(older, 'b')).toBe(cell(11, 11));
    beginTurn(newer, fighterIn(newer, 'foe'), rolls());
    expect(placeOf(newer, 'foe')).toBe(cell(11, 10));
    endTurn(newer, fighterIn(newer, 'foe'), rolls());
    expect(placeOf(newer, 'foe')).toBe(cell(14, 10));
  });

  it('pushes along a slanting line, not straight away from the caster, and not one who makes the save', () => {
    const battle = fight('5.2.1', [5, 5], [['foe', dummy(), 8, 7]]);
    cast(battle, GUST, { at: cell(15, 10) });
    expect(placeOf(battle, 'foe')).toBe(cell(11, 9));
    const saved = fight('5.2.1', [5, 5], [['foe', dummy(), 8, 7]]);
    const caster = fighterIn(saved, 'a');
    caster.spent = freshTurn();
    const use = usesOf(saved, caster, 'action').find((one) => one.cast?.spell.id === GUST)!;
    perform(saved, caster, use, { at: cell(15, 10) }, rolls([20, 20]));
    expect(placeOf(saved, 'foe')).toBe(cell(8, 7));
    const older = fight('5.1', [5, 5], [['foe', dummy(), 8, 7]]);
    cast(older, GUST, { at: cell(15, 10) });
    beginTurn(older, fighterIn(older, 'foe'), rolls());
    expect(placeOf(older, 'foe')).toBe(cell(11, 9));
    const steep = fight('5.2.1', [5, 5], [['foe', dummy(), 7, 8]]);
    cast(steep, GUST, { at: cell(10, 15) });
    expect(placeOf(steep, 'foe')).toBe(cell(9, 11));
    const waved = fight('5.2.1', [5, 10], [['foe', dummy(), 7, 11]]);
    cast(waved, 'thunderwave', { at: cell(7, 10) });
    expect(placeOf(waved, 'foe')).toBe(cell(9, 13));
  });

  it('costs one in the line two feet a foot of moving closer to its caster, and nothing more otherwise', () => {
    const battle = fight('5.1', [5, 10], [['foe', dummy(), 12, 16]]);
    cast(battle, 'stinking-cloud', { at: cell(14, 16) }, 'c');
    cast(battle, GUST, { at: cell(10, 10) });
    const foe = fighterIn(battle, 'foe');
    const stepCost = (from: number, to: number): number => {
      foe.at = from;
      foe.spent = freshTurn();
      walk(battle, foe, [from, to], 30, rolls());
      return foe.at === to ? foe.spent.feet : -1;
    };
    expect(stepCost(cell(12, 10), cell(11, 10))).toBe(10);
    expect(stepCost(cell(11, 10), cell(12, 10))).toBe(5);
    expect(stepCost(cell(12, 11), cell(11, 12))).toBe(10);
    expect(stepCost(cell(12, 12), cell(11, 11))).toBe(5);
    expect(stepCost(cell(12, 13), cell(11, 13))).toBe(5);
    expect(stepCost(cell(14, 16), cell(15, 17))).toBe(5);
    gust(battle)!.toward = { x: 0, y: 1 };
    expect(stepCost(cell(12, 10), cell(11, 10))).toBe(5);
  });

  it('is turned another way with a bonus action, from the turn it is cast in the older book and later in the newer', () => {
    const older = fight('5.1', [5, 10], [['foe', dummy(), 5, 13]]);
    cast(older, GUST, { at: cell(10, 10) });
    expect(takenBy(older, fighterIn(older, 'a'), 'bonus/standing/gust-of-wind', cell(5, 10))).toBeNull();
    const taken = takenBy(older, fighterIn(older, 'a'), 'bonus/standing/gust-of-wind', cell(5, 15));
    expect(taken?.cells).toContain(cell(5, 13));
    expect(taken?.cells).not.toContain(cell(8, 10));
    expect(taken?.caught).toEqual([{ who: 'foe', isFriend: false }]);
    expect(turnGust(older, cell(5, 10))).toEqual([]);
    expect(gust(older)?.toward).toEqual({ x: 1, y: 0 });
    expect(turnGust(older, cell(5, 15))).toEqual([{ is: 'veer', who: 'a', spell: GUST }]);
    expect(gust(older)?.toward).toEqual({ x: 0, y: 1 });
    expect(placeOf(older, 'foe')).toBe(cell(5, 13));
    beginTurn(older, fighterIn(older, 'foe'), rolls());
    expect(placeOf(older, 'foe')).toBe(cell(5, 16));
    const newer = fight('5.2.1', [5, 10]);
    cast(newer, GUST, { at: cell(10, 10) });
    expect(turnGust(newer, cell(5, 15))).toBeUndefined();
    newer.round = 2;
    expect(turnGust(newer, cell(5, 15))).toEqual([{ is: 'veer', who: 'a', spell: GUST }]);
  });

  it('disperses a cloud of gas it blows over at once, ending the spell, as each book has it', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const battle = fight(edition, [5, 10]);
      cast(battle, 'cloudkill', { at: cell(14, 16) }, 'c');
      cast(battle, GUST, { at: cell(10, 10) });
      expect(battle.standing.some((one) => one.spell === 'cloudkill')).toBe(true);
      battle.round = 2;
      const beats = turnGust(battle, cell(14, 16));
      expect(beats).toContainEqual({ is: 'blown', who: 'c', spell: 'cloudkill' });
      expect(battle.standing.some((one) => one.spell === 'cloudkill')).toBe(false);
      expect(fighterIn(battle, 'c').holding).toBeUndefined();
      expect(fighterIn(battle, 'a').holding).toBe(GUST);
    }
  });

  it('disperses a cloud its caster walks the wind into, and one a wall of wind is raised across', () => {
    const walked = fight('5.2.1', [5, 4]);
    cast(walked, 'cloudkill', { at: cell(14, 16) }, 'c');
    cast(walked, GUST, { at: cell(5, 15) });
    expect(walked.standing.some((one) => one.spell === 'cloudkill')).toBe(true);
    const caster = fighterIn(walked, 'a');
    const way = [cell(5, 4), cell(6, 5), cell(7, 6), cell(8, 7), cell(9, 7), cell(10, 7)];
    const beats = walk(walked, caster, way, 30, rolls());
    expect(beats).toContainEqual({ is: 'blown', who: 'c', spell: 'cloudkill' });
    expect(caster.at).toBe(cell(10, 7));
    const walled = fight('5.1', [5, 10]);
    cast(walled, 'cloudkill', { at: cell(14, 16) }, 'c');
    const wall = cast(walled, 'wind-wall', { wall: { points: [cell(10, 16), cell(19, 16)] } });
    expect(wall).toContainEqual({ is: 'blown', who: 'c', spell: 'cloudkill' });
  });

  it('disperses a stinking cloud of the older book once it has blown over it a whole round, and not if it stops', () => {
    const blown = fight('5.1', [5, 10]);
    cast(blown, 'stinking-cloud', { at: cell(14, 16) }, 'c');
    cast(blown, GUST, { at: cell(14, 16) });
    const cloud = blown.standing.find((one) => one.spell === 'stinking-cloud')!;
    expect(cloud.fadesAt).toEqual({ round: 2, turn: 'a' });
    beginTurn(blown, fighterIn(blown, 'c'), rolls());
    expect(blown.standing).toContain(cloud);
    blown.round = 2;
    beginTurn(blown, fighterIn(blown, 'c'), rolls());
    expect(blown.standing).toContain(cloud);
    expect(beginTurn(blown, fighterIn(blown, 'a'), rolls())).toContainEqual({
      is: 'blown',
      who: 'c',
      spell: 'stinking-cloud',
    });
    expect(blown.standing).not.toContain(cloud);
    const stopped = fight('5.1', [5, 10]);
    cast(stopped, 'stinking-cloud', { at: cell(14, 16) }, 'c');
    cast(stopped, GUST, { at: cell(14, 16) });
    turnGust(stopped, cell(5, 2));
    const left = stopped.standing.find((one) => one.spell === 'stinking-cloud')!;
    expect(left.fadesAt).toBeUndefined();
    stopped.round = 2;
    beginTurn(stopped, fighterIn(stopped, 'a'), rolls());
    expect(stopped.standing).toContain(left);
    const newer = fight('5.2.1', [5, 10]);
    cast(newer, 'stinking-cloud', { at: cell(14, 16) }, 'c');
    expect(cast(newer, GUST, { at: cell(14, 16) })).toContainEqual({ is: 'blown', who: 'c', spell: 'stinking-cloud' });
  });

  it('disperses a cloud as late as it comes to it, as the next turn begins, though it be the turn of one who is down', () => {
    const late = fight('5.1', [5, 10]);
    cast(late, 'stinking-cloud', { at: cell(14, 16) }, 'c');
    cast(late, GUST, { at: cell(14, 16) });
    late.round = 3;
    expect(beginTurn(late, fighterIn(late, 'c'), rolls())).toContainEqual({
      is: 'blown',
      who: 'c',
      spell: 'stinking-cloud',
    });
    const down = fight('5.1', [5, 10], [['foe', dummy(), 2, 2]]);
    cast(down, 'stinking-cloud', { at: cell(14, 16) }, 'c');
    cast(down, GUST, { at: cell(14, 16) });
    down.standing.find((one) => one.spell === 'stinking-cloud')!.fadesAt = { round: 2, turn: 'foe' };
    fighterIn(down, 'foe').hp = 0;
    down.round = 2;
    expect(beginTurn(down, fighterIn(down, 'foe'), rolls())).toContainEqual({
      is: 'blown',
      who: 'c',
      spell: 'stinking-cloud',
    });
  });

  it("disperses a cloud that drifts into the wind as its caster's turn begins, before it asks anything", () => {
    const battle = fight('5.2.1', [5, 10], [['foe', dummy(), 12, 12]]);
    cast(battle, 'cloudkill', { at: cell(14, 16) }, 'c');
    cast(battle, GUST, { at: cell(10, 10) });
    expect(battle.standing.some((one) => one.spell === 'cloudkill')).toBe(true);
    const beats = beginTurn(battle, fighterIn(battle, 'c'), rolls());
    expect(beats).toContainEqual(expect.objectContaining({ is: 'drift', who: 'c', spell: 'cloudkill' }));
    expect(beats).toContainEqual({ is: 'blown', who: 'c', spell: 'cloudkill' });
    expect(battle.standing.some((one) => one.spell === 'cloudkill')).toBe(false);
  });

  it('breaks the orange layer of a prismatic wall it blows on where that is outermost, and no other', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const battle = fight(edition, [5, 10]);
      cast(battle, 'prismatic-wall', { wall: { points: [cell(9, 4), cell(9, 16)] } }, 'a', 'straight');
      const wall = battle.standing.find((one) => one.spell === 'prismatic-wall')!;
      cast(battle, GUST, { at: cell(12, 10) });
      expect(wall.wall?.broken).toBeUndefined();
      wall.wall!.broken = 1;
      const beats = blowAway(battle);
      expect(beats).toContainEqual(expect.objectContaining({ is: 'peel', by: 'a', name: GUST, layer: 'orange' }));
      expect(wall.wall?.broken).toBe(2);
      expect(blowAway(battle)).toEqual([]);
    }
  });
});
