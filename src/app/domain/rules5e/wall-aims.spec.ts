import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { bestPlan, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { RULES_EDITIONS, type RulesEdition, type WallForm } from '@axe/domain/rules5e/rules-data';
import { bestWall } from '@axe/domain/rules5e/wall-aims';
import { layWall, sideOf } from '@axe/domain/rules5e/walls';
import { battleOf, casterOf, dummy, fighterIn, rulesShelf, seededDraw } from '@axe/testing/rules5e-fights';

const COLS = 24;
const ROWS = 16;
const cell = (col: number, row: number) => row * COLS + col;

/** The walls anybody casts by themselves, each with the level of the slot it takes. */
const WALLS = {
  'wall-of-fire': 4,
  'wind-wall': 3,
  'wall-of-thorns': 6,
  'blade-barrier': 6,
  'wall-of-force': 5,
  'wall-of-ice': 6,
  'wall-of-stone': 5,
  'prismatic-wall': 9,
} as const;

type WallSpell = keyof typeof WALLS;

interface Scene {
  readonly edition?: RulesEdition;
  readonly ground?: BattleGround;
  /** Where the caster’s friend stands. */
  readonly friend?: readonly [number, number];
}

/** A hall three cells wide, all else of the ground being rock. */
function hall(): BattleGround {
  const ground = openGround(COLS, ROWS);
  for (let at = 0; at < COLS * ROWS; at++) {
    const row = Math.floor(at / COLS);
    if (row < 6 || row > 8) ground.cells[at] = GROUND.solid;
  }
  return ground;
}

/** A caster and its friend with an ogre and two more foes some way off, the caster knowing one spell. */
function fight(spell: string, slot: number, { edition = '5.2.1', ground, friend = [4, 7] }: Scene = {}): Battle {
  const battle = battleOf(
    [
      ['a', casterOf({ [spell]: slot }, { hp: 60 }), 2, 7],
      ['b', dummy({ hp: 60 }), ...friend],
      ['foe-x', rulesShelf(edition).monster('ogre'), 14, 6],
      ['foe-y', dummy({ hp: 40 }), 14, 8],
      ['foe-z', dummy({ hp: 40 }), 16, 8],
    ],
    { edition, ground: ground ?? openGround(COLS, ROWS) }
  );
  battle.turn = 'a';
  return battle;
}

/** Has the caster go on with its turn by itself till it has cast something that stands. */
function castBy(battle: Battle): void {
  const draw = seededDraw(3);
  for (let step = 0; step < 4 && battle.standing.length < 1; step++) takeStep(battle, fighterIn(battle, 'a'), draw);
}

const isHurt = ({ hp, maxHp }: Fighter) => hp < maxHp;

describe('the walls one who acts by itself raises', () => {
  for (const edition of RULES_EDITIONS) {
    it.each(Object.keys(WALLS) as WallSpell[])(`casts %s by itself, sparing its own side, by ${edition}`, (spell) => {
      for (const friend of [
        [4, 7],
        [12, 7],
      ] as const) {
        const battle = fight(spell, WALLS[spell], { edition, friend });
        castBy(battle);
        expect(battle.standing.map((one) => one.spell)).toEqual([spell]);
        expect(battle.standing[0].wall!.cells.length).toBeGreaterThan(0);
        expect([fighterIn(battle, 'a'), fighterIn(battle, 'b')].some(isHurt)).toBe(false);
      }
    });
  }

  it.each(['wall-of-fire', 'wall-of-thorns', 'blade-barrier', 'wall-of-ice', 'wind-wall'] as const)(
    'runs %s through as many of its foes as it can',
    (spell) => {
      const battle = fight(spell, WALLS[spell]);
      castBy(battle);
      expect(battle.fighters.filter(isHurt).length).toBeGreaterThanOrEqual(2);
    }
  );

  it('has a ring of fire burn inward on those it closes about', () => {
    const plan = bestPlan(...planning(fight('wall-of-fire', 4)));
    expect([plan?.use.cast?.way, plan?.aim.wall?.side]).toEqual(['ring', 'inside']);
  });

  it('turns a straight wall of fire to burn on the side its foes are on and not its friend', () => {
    const battle = fight('wall-of-fire', 4, { ground: hall(), friend: [13, 7] });
    for (const id of ['foe-y', 'foe-z']) fighterIn(battle, id).dead = true;
    castBy(battle);
    const { cells, side = [] } = battle.standing[0].wall!;
    expect([...cells, ...side]).toContain(fighterIn(battle, 'foe-x').at);
    expect([...cells, ...side]).not.toContain(fighterIn(battle, 'b').at);
  });

  it('keeps blades off its friend in among its foes, or casts none', () => {
    const battle = fight('blade-barrier', 6, { friend: [15, 7] });
    castBy(battle);
    expect(isHurt(fighterIn(battle, 'b'))).toBe(false);
    expect(battle.standing[0]?.wall?.cells ?? []).not.toContain(cell(15, 7));
  });

  it('raises none on ground it has nobody to raise it against, and never opens a gate as a wall', () => {
    const alone = fight('wall-of-fire', 4);
    alone.fighters = alone.fighters.filter(({ side }) => side === 'party');
    expect(bestPlan(...planning(alone))?.use.cast?.spell.id).not.toBe('wall-of-fire');
    expect(bestPlan(...planning(fight('gate', 9)))?.use.cast?.spell.id).not.toBe('gate');
  });

  it('steps out of a corner it sees none of its foes from to raise one', () => {
    const ground = hall();
    for (const row of [2, 3, 4, 5]) ground.cells[cell(3, row)] = 0;
    const battle = fight('wall-of-ice', 6, { ground });
    const a = fighterIn(battle, 'a');
    a.at = cell(3, 2);
    const plan = bestPlan(...planning(battle));
    expect(plan?.aim.wall).toBeDefined();
    expect(plan?.cell).not.toBe(a.at);
  });

  it('winds a wall of wind from one of its foes to the next', () => {
    const battle = fight('wind-wall', 3);
    const plan = bestPlan(...planning(battle));
    const on = fighterCells(battle, plan?.aim.wall?.points ?? []);
    expect(on).toEqual(expect.arrayContaining(['foe-y', 'foe-z']));
  });

  it('shuts foes in a dome of force with none of its own side, the one the dome cuts put out of it', () => {
    const battle = fight('wall-of-force', 5, { friend: [12, 7] });
    castBy(battle);
    const { cells } = battle.standing[0].wall!;
    const cols = cells.map((at) => at % COLS);
    const rows = cells.map((at) => Math.floor(at / COLS));
    const isIn = (id: string) => {
      const { at } = fighterIn(battle, id);
      const [col, row] = [at % COLS, Math.floor(at / COLS)];
      return col > Math.min(...cols) && col < Math.max(...cols) && row > Math.min(...rows) && row < Math.max(...rows);
    };
    expect(battle.standing[0].wall!.form).toBe('dome');
    expect(['foe-x', 'foe-y', 'foe-z', 'a', 'b'].map(isIn)).toEqual([true, true, true, false, false]);
  });

  it('closes a globe under foes that go through the ground, and a dome over those it is too hard for', () => {
    const ways = (['snowy', undefined] as const).map((land) => {
      const battle = fight('wall-of-force', 5, { ground: { ...openGround(COLS, ROWS), land }, friend: [12, 7] });
      for (const one of battle.fighters.filter(({ side }) => side === 'foes'))
        one.creature = { ...one.creature, speed: { walk: 30, burrow: 30 } };
      return bestPlan(...planning(battle))?.use.cast?.way;
    });
    expect(ways).toEqual(['globe', 'dome']);
  });
});

describe('where a wall that harms is best laid', () => {
  /** Foes and friends about, each on a cell of its own, with the ground open but for what a way in shuts. */
  function met(
    foes: readonly (readonly [number, number])[],
    friends: readonly (readonly [number, number])[] = [],
    isShut: (col: number, row: number) => boolean = () => false
  ): Battle {
    const ground = openGround(COLS, ROWS);
    for (let at = 0; at < COLS * ROWS; at++)
      if (isShut(at % COLS, Math.floor(at / COLS))) ground.cells[at] = GROUND.solid;
    return battleOf(
      [
        ['a', dummy(), 2, 2],
        ...friends.map(([col, row], nth) => [`b${nth}`, dummy(), col, row] as const),
        ...foes.map(([col, row], nth) => [`foe-${nth}`, dummy(), col, row] as const),
      ],
      { ground }
    );
  }

  /** The cells a spell goes over one way as a caster best lays it, and those beside it that burn. */
  function laidBy(battle: Battle, id: string, form: WallForm): { cells: number[]; side: number[] } {
    const known = rulesShelf('5.2.1').spellOf(id)!;
    const { wall } = known.ways?.find((way) => way.wall?.form === form) ?? known;
    const spell = { ...known, wall };
    const caster = fighterIn(battle, 'a');
    const isFoe = ({ side }: Fighter) => side === 'foes';
    const aim = bestWall(battle, caster, spell, {
      foes: battle.fighters.filter(isFoe),
      weightOf: () => 10,
      caught: (one) => (isFoe(one) ? 10 : -30),
      later: (one) => (isFoe(one) ? 10 : -30),
      blinded: () => 0,
      breaksIn: () => Infinity,
    })!;
    const lay = layWall(battle, caster, spell, aim.laid);
    return { cells: lay.cells, side: sideOf(battle, caster, wall!, lay, aim.laid) ?? [] };
  }

  it('is run short between friends where it would go on through them', () => {
    const { cells } = laidBy(
      met(
        [
          [10, 7],
          [11, 7],
        ],
        [
          [8, 7],
          [13, 7],
        ]
      ),
      'wall-of-thorns',
      'straight'
    );
    expect(cells).toEqual(expect.arrayContaining([cell(10, 7), cell(11, 7)]));
    expect(cells.some((at) => [cell(8, 7), cell(13, 7)].includes(at))).toBe(false);
  });

  it.each([
    [10, 12],
    [12, 10],
  ])('burns whoever is beside it as well as whom it goes through, from one in column %i to one in %i', (one, other) => {
    const battle = met(
      [
        [one, 7],
        [other, 8],
      ],
      [],
      (col) => col > 5 && (col < 10 || col > 12)
    );
    const { cells, side } = laidBy(battle, 'wall-of-fire', 'straight');
    const over = [cell(one, 7), cell(other, 8)];
    expect(over.every((at) => cells.includes(at) || side.includes(at))).toBe(true);
    expect(over.some((at) => cells.includes(at))).toBe(true);
  });
});

/** What {@link bestPlan} is asked with, for the action of the caster of a fight. */
function planning(battle: Battle): Parameters<typeof bestPlan> {
  const a = fighterIn(battle, 'a');
  return [battle, a, 'action', 30, temperOf(a)];
}

/** Whom some cells are the first cell of, by their ids. */
function fighterCells(battle: Battle, cells: readonly number[]): string[] {
  return battle.fighters.filter(({ at }) => cells.includes(at)).map(({ id }) => id);
}
