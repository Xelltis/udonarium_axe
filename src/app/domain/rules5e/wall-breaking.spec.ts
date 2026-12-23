import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import type { Creature, CreatureAction } from '@axe/domain/rules5e/rules-data';
import { type StruckThing, thingsOfWalls } from '@axe/domain/rules5e/struck-things';
import { turnsToBreak } from '@axe/domain/rules5e/thing-outlook';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { bestBlowAt, sectionInWay } from '@axe/domain/rules5e/wall-breaking';
import { cellsApart, type WallLaid } from '@axe/domain/rules5e/walls';
import { battleOf, casterOf, dummy, fighterIn, rulesShelf, seededDraw } from '@axe/testing/rules5e-fights';

const COLS = 24;
const ROWS = 14;
const cell = (col: number, row: number) => row * COLS + col;

/** Ground open in four rows alone. */
function hall(): BattleGround {
  const ground = openGround(COLS, ROWS);
  for (let at = 0; at < COLS * ROWS; at++) {
    const row = Math.floor(at / COLS);
    if (row < 5 || row > 8) ground.cells[at] = GROUND.solid;
  }
  return ground;
}

const ACROSS: WallLaid = { points: [cell(10, 5), cell(10, 8)] };

/** A caster who has raised a wall of a spell, and a foe beyond it whose turn has come. */
function walled(spell: string, wall: WallLaid, foe: Creature, ground = hall(), way?: string): Battle {
  const battle = battleOf(
    [
      ['a', casterOf({ [spell]: 6 }, { hp: 60 }), 3, 6],
      ['foe', foe, 14, 6],
    ],
    { ground }
  );
  battle.turn = 'a';
  const a = fighterIn(battle, 'a');
  const uses = usesOf(battle, a, 'action').filter(({ cast }) => cast?.spell.id === spell);
  perform(
    battle,
    a,
    uses.find(({ cast }) => way === undefined || cast?.way === way)!,
    { wall },
    () => 0.5
  );
  expect(battle.standing).toHaveLength(1);
  battle.turn = 'foe';
  return battle;
}

/** Has the foe go through its turn by itself. */
function play(battle: Battle, draw = seededDraw(5)): Beat[] {
  const foe = fighterIn(battle, 'foe');
  const beats: Beat[] = [];
  for (let step = 0; step < 12; step++) {
    const came = takeStep(battle, foe, draw);
    if (!came) break;
    beats.push(...came);
  }
  return beats;
}

const ogre = () => rulesShelf('5.2.1').monster('ogre');
const hpOfSections = (battle: Battle) => battle.standing[0].wall!.sections!.map(({ hp }) => hp);

describe('breaking through a wall a spell left', () => {
  it('has one with no way round walk up to it and strike at it', () => {
    const battle = walled('wall-of-ice', ACROSS, ogre());
    const before = hpOfSections(battle);
    play(battle);
    expect(fighterIn(battle, 'foe').at % COLS).toBeLessThan(14);
    expect(hpOfSections(battle).filter((hp, at) => hp < before[at])).toHaveLength(1);
  });

  it('has it go on at the same part of it till it is through', () => {
    const battle = walled('wall-of-ice', ACROSS, ogre());
    const draw = seededDraw(5);
    for (let round = 0; round < 12 && !hpOfSections(battle).some((hp) => hp <= 0); round++) {
      const foe = fighterIn(battle, 'foe');
      foe.spent = { ...foe.spent, action: false, bonus: false, feet: 0, walks: 0 };
      play(battle, draw);
    }
    expect(hpOfSections(battle).filter((hp) => hp <= 0)).toHaveLength(1);
    expect(hpOfSections(battle).filter((hp) => hp === 30)).toHaveLength(1);
  });

  it('has one that strikes several times a turn do so at it', () => {
    const often: CreatureAction = {
      kind: 'multi',
      name: 'Multiattack',
      text: '',
      steps: [{ of: ['Club'], times: 3 }],
    };
    const battle = walled('wall-of-stone', ACROSS, dummy({ hp: 60, actions: [often, ...(dummy().actions ?? [])] }));
    fighterIn(battle, 'foe').at = cell(11, 6);
    play(battle, () => 0.99);
    expect(180 - Math.min(...hpOfSections(battle))).toBe(3 * (12 + 2));
  });

  it('has it go round where it may, and leave the wall alone', () => {
    const battle = walled('wall-of-ice', { points: [cell(10, 4), cell(10, 7)] }, ogre(), openGround(COLS, ROWS));
    expect(sectionInWay(battle, fighterIn(battle, 'foe'), () => [1])).toBeUndefined();
    play(battle);
    expect(hpOfSections(battle).every((hp) => hp === 30)).toBe(true);
  });

  it('has it strike at no wall of its own side, nor at force nothing breaks', () => {
    const ice = walled('wall-of-ice', ACROSS, ogre());
    ice.standing[0].from = 'foe';
    expect(sectionInWay(ice, fighterIn(ice, 'foe'), () => [])).toBeUndefined();
    const force = walled('wall-of-force', ACROSS, ogre());
    expect(sectionInWay(force, fighterIn(force, 'foe'), () => [])).toBeUndefined();
  });

  it('breaks the part of it that it is through the soonest', () => {
    const battle = walled('wall-of-ice', ACROSS, dummy());
    const foe = fighterIn(battle, 'foe');
    const [near, far] = battle.standing[0].wall!.sections!;
    let looks = 0;
    const inWay = () => {
      looks = 0;
      return sectionInWay(battle, foe, () => (looks++ > 0 ? [1] : []))?.section?.section;
    };
    foe.at = cell(11, 8);
    expect(inWay()).toBe(far);
    foe.at = cell(11, 5);
    expect(inWay()).toBe(near);
    far.hp = 1;
    expect(inWay()).toBe(far);
  });

  it('leaves alone a wall of its own side, though that is nearer than the one of its foes', () => {
    const battle = walled('wall-of-ice', ACROSS, dummy());
    const [theirs] = battle.standing;
    const beyond = (cells: readonly number[]) => cells.map((at) => at + 6);
    const wall = structuredClone(theirs.wall!);
    battle.standing.push({
      ...theirs,
      from: 'foe',
      wall: {
        ...wall,
        key: wall.key + 1,
        cells: beyond(wall.cells),
        sections: wall.sections!.map((one) => ({ ...one, cells: beyond(one.cells) })),
      },
    });
    let looks = 0;
    const struck = sectionInWay(battle, fighterIn(battle, 'foe'), () => (looks++ > 0 ? [1] : []));
    expect(struck?.section?.standing).toBe(theirs);
  });

  it('strikes at it from where it stands, where it reaches it there', () => {
    const battle = walled('wall-of-ice', ACROSS, dummy());
    const foe = fighterIn(battle, 'foe');
    foe.at = cell(11, 7);
    battle.turn = 'foe';
    const [struck] = thingsOfWalls(battle);
    const uses = usesOf(battle, foe, 'action');
    expect(bestBlowAt(battle, foe, uses, struck, { feet: 30, dread: 0 })?.cell).toBe(foe.at);
  });

  it('has one shut in by a dome of force teleport out of it', () => {
    const steps = casterOf({ 'misty-step': 2 }, { hp: 60, id: 'steps' });
    const dome = { points: [cell(14, 6), cell(14, 4)] };
    const battle = walled('wall-of-force', dome, steps, openGround(COLS, ROWS), 'dome');
    const isIn = () => cellsApart(battle.ground.grid, cell(14, 6), fighterIn(battle, 'foe').at) < 2;
    expect(isIn()).toBe(true);
    play(battle);
    expect(isIn()).toBe(false);
  });
});

describe('how long it takes to break a part of a wall', () => {
  /** The first part of a wall somebody has raised, with that somebody’s foe beside it. */
  function partBeside(spell: string, foe: Creature): { battle: Battle; struck: StruckThing } {
    const battle = walled(spell, ACROSS, foe);
    fighterIn(battle, 'foe').at = cell(11, 6);
    return { battle, struck: thingsOfWalls(battle)[0] };
  }
  const turns = (spell: string, foe: Creature) => {
    const { battle, struck } = partBeside(spell, foe);
    return turnsToBreak(battle, fighterIn(battle, 'foe'), struck);
  };

  it('is longer the harder the wall, and shorter the harder the blow', () => {
    expect(turns('wall-of-ice', ogre())).toBeLessThan(turns('wall-of-stone', ogre()));
    expect(turns('wall-of-ice', ogre())).toBeLessThan(turns('wall-of-ice', dummy()));
    expect(turns('wall-of-ice', ogre())).toBeGreaterThan(1);
  });

  it('is a third as long for one that strikes three times a turn', () => {
    const [club] = dummy().actions!;
    const often = dummy({
      actions: [{ kind: 'multi', name: 'Multiattack', text: '', steps: [{ of: ['Club'], times: 3 }] }, club],
    });
    expect(turns('wall-of-ice', often)).toBeCloseTo(turns('wall-of-ice', dummy()) / 3);
  });

  it('never ends for one that deals nothing such a wall takes', () => {
    const stung = dummy().actions![0];
    const poisoner = dummy({
      actions: [{ ...stung, hit: { damage: [{ dice: '3d6', type: 'poison' }] } } as CreatureAction],
    });
    expect(turns('wall-of-stone', poisoner)).toBe(Infinity);
  });
});
