import type { Battle, Beat, StandingSpell } from '@axe/domain/rules5e/battle';
import { cellsOfArea, feetBetween, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { areaOfSpell, castsOf, mayPutAreaAt } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { canSee, stopHolding } from '@axe/domain/rules5e/conditions';
import { actAddled } from '@axe/domain/rules5e/confusion';
import { cellsToPutAt, handUsesOf, takenBy } from '@axe/domain/rules5e/hand';
import type { AttackAction, Creature, RulesEdition, SmallAction, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { formFor, shapeInto } from '@axe/domain/rules5e/shapes';
import { kegAt } from '@axe/domain/rules5e/snares';
import {
  cellsOfStanding,
  driftStanding,
  enterStanding,
  shiftReachOf,
  standIn,
  whereShifted,
} from '@axe/domain/rules5e/standing-spells';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { reachFor, walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row: number) => row * COLS + col;

/** Who was asked a save, in turn. */
function asked(beats: readonly Beat[]): string[] {
  return beats.flatMap((beat) => (beat.is === 'save' ? [beat.who] : []));
}

/** A fight of a caster and two others, by an edition, on open ground or the ground given. */
function fight(edition: RulesEdition, ground = openGround(COLS, COLS)): Battle {
  return battleOf(
    [
      ['a', dummy({ hp: 200 }), 2, 10],
      ['foe', dummy({ hp: 200 }), 10, 10],
      ['foe2', dummy({ hp: 200 }), 16, 16],
    ],
    { edition, ground }
  );
}

/** One who casts some spells, from some slots. */
const casting = (spells: SpellsAction['spells'], slots?: SpellsAction['slots']): Creature =>
  dummy({
    hp: 200,
    actions: [
      { kind: 'spells', name: 'Spellcasting', text: '', dc: 13, bonus: 5, spells, ...(slots ? { slots } : {}) },
    ],
  });

/** Lays a spell the caster left, its middle at a cell. */
function lay(battle: Battle, spell: string, centre: number): StandingSpell {
  const known = battle.spellOf(spell)!;
  const standing: StandingSpell = {
    spell,
    from: 'a',
    cells: cellsOfArea(battle.ground, areaOfSpell(known)!, fighterIn(battle, 'a'), centre),
    centre,
    level: known.level,
    dc: 13,
    bonus: 5,
    plus: 0,
    turns: 10,
    held: true,
  };
  battle.standing.push(standing);
  return standing;
}

describe('a spell that stays where it was cast', () => {
  it('asks its save at the times each book gives, and not at the others', () => {
    const older = fight('5.1');
    lay(older, 'moonbeam', cell(10, 10));
    expect(asked(standIn(older, fighterIn(older, 'foe'), 'end', rolls()))).toEqual([]);
    expect(asked(standIn(older, fighterIn(older, 'foe'), 'start', rolls()))).toEqual(['foe']);

    const newer = fight('5.2.1');
    lay(newer, 'moonbeam', cell(10, 10));
    expect(asked(standIn(newer, fighterIn(newer, 'foe'), 'start', rolls()))).toEqual([]);
    expect(asked(standIn(newer, fighterIn(newer, 'foe'), 'end', rolls()))).toEqual(['foe']);
  });

  it('asks a creature entering it but the first time on a turn, and not one stepping about inside it', () => {
    const battle = fight('5.1');
    lay(battle, 'moonbeam', cell(10, 10));
    const foe = fighterIn(battle, 'foe');

    expect(asked(enterStanding(battle, foe, { at: cell(12, 10) }, rolls()))).toEqual(['foe']);
    expect(asked(enterStanding(battle, foe, { at: cell(12, 10) }, rolls()))).toEqual([]);
    expect(asked(standIn(battle, foe, 'start', rolls()))).toEqual(['foe']);

    beginTurn(battle, fighterIn(battle, 'foe2'), rolls());
    expect(asked(enterStanding(battle, foe, { at: cell(11, 10) }, rolls()))).toEqual([]);
  });

  it('asks but once a turn whatever brings it on, where it asks once', () => {
    const battle = fight('5.2.1');
    lay(battle, 'moonbeam', cell(10, 10));
    const foe = fighterIn(battle, 'foe');

    expect(asked(enterStanding(battle, foe, { at: cell(12, 10) }, rolls()))).toEqual(['foe']);
    expect(asked(standIn(battle, foe, 'end', rolls()))).toEqual([]);

    beginTurn(battle, fighterIn(battle, 'foe2'), rolls());
    expect(asked(standIn(battle, foe, 'end', rolls()))).toEqual(['foe']);
  });

  it('asks one entering a web at any time by the newer rules, and in its own turn alone by the older', () => {
    const entering = (edition: RulesEdition, turn: string): string[] => {
      const battle = fight(edition);
      battle.turn = turn;
      lay(battle, 'web', cell(10, 10));
      return asked(enterStanding(battle, fighterIn(battle, 'foe'), { at: cell(13, 10) }, rolls()));
    };
    expect([entering('5.1', 'foe'), entering('5.1', 'a')]).toEqual([['foe'], []]);
    expect([entering('5.2.1', 'foe'), entering('5.2.1', 'a')]).toEqual([['foe'], ['foe']]);
  });

  it('asks at each entry where it does, and at the end of a turn begun in it all the same', () => {
    const battle = fight('5.1');
    lay(battle, 'grease', cell(10, 10));
    const foe = fighterIn(battle, 'foe');
    const twice = [
      enterStanding(battle, foe, { at: cell(13, 10) }, rolls()),
      enterStanding(battle, foe, { at: cell(13, 10) }, rolls()),
    ];

    expect(twice.map(asked)).toEqual([['foe'], ['foe']]);
    expect(asked(standIn(battle, foe, 'end', rolls()))).toEqual(['foe']);
  });

  it('asks only those wholly in it, where it does', () => {
    const battle = battleOf(
      [
        ['a', dummy(), 2, 10],
        ['foe', dummy({ size: 'large' }), 14, 10],
      ],
      { edition: '5.1' }
    );
    lay(battle, 'stinking-cloud', cell(10, 10));
    const foe = fighterIn(battle, 'foe');
    expect(asked(standIn(battle, foe, 'start', rolls()))).toEqual([]);

    foe.at = cell(12, 10);
    expect(asked(standIn(battle, foe, 'start', rolls()))).toEqual(['foe']);
  });

  it('asks nothing after it appears, where it asks only then', () => {
    const battle = fight('5.2.1');
    lay(battle, 'entangle', cell(10, 10));
    const foe = fighterIn(battle, 'foe');

    expect(asked(enterStanding(battle, foe, { at: cell(15, 10) }, rolls()))).toEqual([]);
    expect(asked([...standIn(battle, foe, 'start', rolls()), ...standIn(battle, foe, 'end', rolls())])).toEqual([]);
  });

  it('has one holding a spell in it roll to keep hold of it, where it asks that', () => {
    const battle = fight('5.1');
    lay(battle, 'sleet-storm', cell(10, 10));
    const foe = fighterIn(battle, 'foe');
    foe.holding = 'bless';

    const beats = standIn(battle, foe, 'start', rolls([1, 20], [1, 20]));

    expect(beats.flatMap((beat) => (beat.is === 'save' ? [beat.ability] : []))).toEqual(['con', 'dex']);
    expect(foe.holding).toBeUndefined();
  });

  it('has one failing its save let go of the spell it holds, where failing it does', () => {
    const battle = fight('5.2.1');
    lay(battle, 'sleet-storm', cell(10, 10));
    const foe = fighterIn(battle, 'foe');
    foe.holding = 'bless';
    expect(asked(standIn(battle, foe, 'start', rolls([20, 20])))).toEqual(['foe']);
    expect(foe.holding).toBe('bless');

    standIn(battle, foe, 'start', rolls([1, 20]));
    expect(foe.holding).toBeUndefined();
  });
});

describe('one moved into a spell otherwise than by walking', () => {
  const shoving: AttackAction = {
    kind: 'attack',
    name: 'Shoving Slam',
    text: '',
    to: 'melee',
    bonus: 4,
    reach: 5,
    hit: { damage: [{ dice: '1', type: 'bludgeoning' }], push: 10 },
  };
  /** The caster of a moonbeam, who shoves with every blow, beside one it is about to shove into the beam. */
  function shoved(): Battle {
    const battle = battleOf(
      [
        ['a', dummy({ hp: 200, actions: [shoving] }), 13, 10],
        ['foe', dummy({ hp: 200 }), 12, 10],
      ],
      { edition: '5.1' }
    );
    lay(battle, 'moonbeam', cell(10, 10));
    return battle;
  }
  const order = (beats: readonly Beat[]) =>
    beats.flatMap((beat) => (beat.is === 'walk' || beat.is === 'save' ? [`${beat.is}:${beat.who}`] : []));

  it('is asked as one walking in when pushed in by a blow, once it is moved, and not again past the edge', () => {
    const battle = shoved();
    const beats = perform(
      battle,
      fighterIn(battle, 'a'),
      { as: 'action', action: shoving },
      { targets: ['foe'] },
      rolls([20, 20])
    );

    expect(fighterIn(battle, 'foe').at).toBe(cell(10, 10));
    expect(order(beats)).toEqual(['walk:foe', 'save:foe']);
  });

  it('is asked when it steps into one by magic', () => {
    const battle = fight('5.1');
    lay(battle, 'moonbeam', cell(10, 10));
    const foe = fighterIn(battle, 'foe2');
    const step: SmallAction = { kind: 'step', name: 'Misty Step', text: '' };

    expect(asked(perform(battle, foe, { as: 'bonus', action: step }, { at: cell(11, 10) }, rolls()))).toEqual(['foe2']);
    expect(foe.at).toBe(cell(11, 10));
  });

  it('is asked when pushed in by a blow struck as it walks off, or by one whose wits are scattered', () => {
    const passing = shoved();
    const walker = fighterIn(passing, 'foe');
    const passed = walk(passing, walker, [cell(12, 10), cell(11, 9)], 30, rolls([20, 20]));
    expect(order(passed).slice(0, 2)).toEqual(['walk:foe', 'save:foe']);

    const addled = shoved();
    const lasher = fighterIn(addled, 'a');
    lasher.effects.push({ name: 'confusion', from: 'foe', boon: { addled: true } });
    expect(asked(actAddled(addled, lasher, rolls([7, 10], [20, 20])))).toEqual(['foe']);
  });
});

describe('a cloud that drifts', () => {
  it('rolls straight away from its caster as the caster’s turn starts, and stops at a wall', () => {
    const battle = fight('5.1');
    const standing = lay(battle, 'cloudkill', cell(8, 10));

    expect(driftStanding(battle, fighterIn(battle, 'foe'), rolls())).toEqual([]);
    const beats = driftStanding(battle, fighterIn(battle, 'a'), rolls());

    expect(beats).toEqual([{ is: 'drift', who: 'a', spell: 'cloudkill', feet: 10 }]);
    expect(standing.centre).toBe(cell(10, 10));
    expect(standing.cells).toEqual(
      cellsOfArea(battle.ground, areaOfSpell(battle.spellOf('cloudkill')!)!, fighterIn(battle, 'a'), cell(10, 10))
    );

    const walled = openGround(COLS, COLS);
    for (let row = 0; row < COLS; row++) walled.cells[cell(12, row)] = GROUND.solid | GROUND.opaque;
    const shut = fight('5.1', walled);
    const stopped = lay(shut, 'cloudkill', cell(10, 10));
    expect(driftStanding(shut, fighterIn(shut, 'a'), rolls())).toEqual([
      { is: 'drift', who: 'a', spell: 'cloudkill', feet: 5 },
    ]);
    expect(stopped.centre).toBe(cell(11, 10));
  });

  it('rolls the way its caster chooses, where it is steered, to come over the most foes', () => {
    const battle = fight('5.1');
    fighterIn(battle, 'foe').at = cell(13, 14);
    const steered = lay(battle, 'incendiary-cloud', cell(8, 10));
    const straight = lay(battle, 'cloudkill', cell(8, 10));

    driftStanding(battle, fighterIn(battle, 'a'), rolls());

    expect([steered.centre, straight.centre]).toEqual([cell(10, 12), cell(10, 10)]);
  });

  it('is steered toward no foe higher up than it reaches', () => {
    const battle = fight('5.1');
    const foe = fighterIn(battle, 'foe');
    foe.at = cell(13, 14);
    foe.up = 25;
    foe.effects.push({ name: 'telekinesis', from: 'a', holdsUp: true });
    const steered = lay(battle, 'incendiary-cloud', cell(8, 10));

    driftStanding(battle, fighterIn(battle, 'a'), rolls());

    expect(steered.centre).toBe(cell(10, 10));
  });

  it('is never steered back toward its caster, whoever it would come over there', () => {
    const battle = fight('5.1');
    fighterIn(battle, 'foe').at = cell(4, 10);
    const steered = lay(battle, 'incendiary-cloud', cell(10, 10));

    driftStanding(battle, fighterIn(battle, 'a'), rolls());

    expect((steered.centre ?? 0) % COLS).toBe(12);
  });

  it('asks those it comes over, where it meets them, and not those it was over already', () => {
    const asks = (edition: RulesEdition) => {
      const battle = fight(edition);
      fighterIn(battle, 'foe').at = cell(13, 10);
      fighterIn(battle, 'foe2').at = cell(9, 10);
      lay(battle, 'cloudkill', cell(8, 10));
      return asked(driftStanding(battle, fighterIn(battle, 'a'), rolls()));
    };

    expect(asks('5.2.1')).toEqual(['foe']);
    expect(asks('5.1')).toEqual([]);
  });
});

describe('a spell that heavily obscures where it lies', () => {
  it('hides whoever is in it, anybody looking out of it and whatever is past it, but from what is felt for', () => {
    const sees = (centre: number | null, blindsight = 0) => {
      const battle = fight('5.1');
      const a = fighterIn(battle, 'a');
      a.at = cell(0, 10);
      a.creature = { ...a.creature, senses: { blindsight } };
      if (centre !== null) lay(battle, 'cloudkill', centre);
      return canSee(battle, a, fighterIn(battle, 'foe'));
    };

    expect(sees(null)).toBe(true);
    expect(sees(cell(13, 10))).toBe(false);
    expect(sees(cell(1, 10))).toBe(false);
    expect(sees(cell(5, 10))).toBe(false);
    expect(sees(cell(5, 16))).toBe(true);
    expect(sees(cell(13, 10), 60)).toBe(true);
  });
});

describe('an area that spreads around corners', () => {
  it('reaches behind a wall by going round it, but not through a shut door', () => {
    const ground = openGround(COLS, COLS);
    for (let row = 0; row < 7; row++) ground.cells[cell(7, row)] = GROUND.solid | GROUND.opaque;
    const from = { at: cell(1, 1), span: 1 };
    const sphere = { shape: 'sphere' as const, size: 20 };

    expect(cellsOfArea(ground, sphere, from, cell(5, 5))).not.toContain(cell(8, 5));
    expect(cellsOfArea(ground, { ...sphere, spreads: true }, from, cell(5, 5))).toContain(cell(8, 5));

    ground.cells[cell(7, 7)] = GROUND.door | GROUND.opaque;
    ground.cells[cell(7, 8)] = GROUND.solid | GROUND.opaque;
    expect(cellsOfArea(ground, { ...sphere, spreads: true }, from, cell(5, 5))).not.toContain(cell(8, 5));
  });
});

describe('a spell that comes again', () => {
  /**
   * A caster out of doors of a storm that may be cast once a day, foes about the point it is first called down at,
   * and one who would counter it, its reaction spent as it is cast.
   */
  function storm(edition: RulesEdition): Battle {
    const battle = battleOf(
      [
        ['a', casting([{ spell: 'call-lightning', perDay: 1 }]), 2, 10],
        ['foe', dummy({ hp: 200 }), 10, 10],
        ['foe2', dummy({ hp: 200 }), 11, 11],
        ['foe3', dummy({ hp: 200 }), 12, 10],
        ['foeWary', casting([{ spell: 'counterspell', slot: 3 }], { '3': 1 }), 5, 15],
      ],
      { edition, ground: { ...openGround(COLS, COLS), outdoors: true } }
    );
    fighterIn(battle, 'foeWary').reacted = true;
    return battle;
  }
  const calling = (battle: Battle) =>
    usesOf(battle, fighterIn(battle, 'a'), 'action').find((use) => use.standing?.spell === 'call-lightning');

  it('calls lightning down on all within five feet of the point, a step across a corner counting as one', () => {
    const battle = storm('5.1');
    const [cast] = castsOf(battle, fighterIn(battle, 'a'), 'action');
    const beats = perform(battle, fighterIn(battle, 'a'), cast, { at: cell(10, 10) }, rolls());

    expect(asked(beats)).toEqual(['foe', 'foe2']);
    expect(battle.standing).toEqual([expect.objectContaining({ spell: 'call-lightning', centre: cell(2, 10) })]);
    expect(battle.standing[0].cells).toBeUndefined();
    expect(cellsOfStanding(battle, battle.standing[0]).size).toBe(0);
  });

  it('is put by a hand within its reach, which reaches but sixty feet under the storm in the newer book', () => {
    const older = storm('5.1');
    const newer = storm('5.2.1');

    expect(cellsToPutAt(older, fighterIn(older, 'a'), 'action/spell/call-lightning/0')).toContain(cell(15, 10));
    expect(cellsToPutAt(newer, fighterIn(newer, 'a'), 'action/spell/call-lightning/0')).toContain(cell(14, 10));
    expect(cellsToPutAt(newer, fighterIn(newer, 'a'), 'action/spell/call-lightning/0')).not.toContain(cell(15, 10));
  });

  it('is called down again with the action of a later turn at no slot, while its caster holds the spell', () => {
    const battle = storm('5.1');
    const a = fighterIn(battle, 'a');
    perform(battle, a, castsOf(battle, a, 'action')[0], { at: cell(10, 10) }, rolls());
    expect(calling(battle)).toBeUndefined();

    beginTurn(battle, a, rolls());
    lay(battle, 'moonbeam', cell(16, 16));
    const fromStanding = usesOf(battle, a, 'action').flatMap(({ action, standing }) =>
      standing ? [`${action.kind}:${standing.spell}`] : []
    );
    expect(fromStanding).toEqual(['save:call-lightning', 'shift:moonbeam']);
    fighterIn(battle, 'foeWary').reacted = false;
    const again = calling(battle)!;
    const beats = perform(battle, a, again, { at: cell(13, 10) }, rolls());

    expect(asked(beats)).toEqual(['foe3']);
    expect(beats.flatMap((beat) => (beat.is === 'use' ? [beat.spell] : []))).toEqual(['call-lightning']);
    expect(a.used['spell:call-lightning']).toBe(1);
    expect(a.holding).toBe('call-lightning');
    expect(battle.standing.map(({ spell }) => spell)).toEqual(['call-lightning', 'moonbeam']);
  });

  it('is called down under the storm in the newer book, and anywhere its caster reaches in the older', () => {
    const put = (edition: RulesEdition, at: number) => {
      const battle = storm(edition);
      const a = fighterIn(battle, 'a');
      perform(battle, a, castsOf(battle, a, 'action')[0], { at: cell(10, 10) }, rolls());
      beginTurn(battle, a, rolls());
      a.at = cell(16, 10);
      const { action, standing } = calling(battle)!;
      return action.kind === 'save' && mayPutAreaAt(battle, a, action.area!, at, standing);
    };

    expect(put('5.2.1', cell(14, 10))).toBe(true);
    expect(put('5.2.1', cell(15, 10))).toBe(false);
    expect(put('5.2.1', cell(19, 0))).toBe(false);
    expect(put('5.1', cell(15, 10))).toBe(true);
    expect(put('5.1', cell(19, 0))).toBe(true);

    const newer = storm('5.2.1');
    const a = fighterIn(newer, 'a');
    perform(newer, a, castsOf(newer, a, 'action')[0], { at: cell(10, 10) }, rolls());
    beginTurn(newer, a, rolls());
    a.at = cell(16, 10);
    const pressed = cellsToPutAt(newer, a, 'action/standing/call-lightning');
    expect(pressed).toContain(cell(14, 10));
    expect(pressed).not.toContain(cell(15, 10));
  });

  it('is called down by the caster where it catches the most foes', () => {
    const battle = storm('5.1');
    const a = fighterIn(battle, 'a');
    perform(battle, a, castsOf(battle, a, 'action')[0], { at: cell(2, 2) }, rolls());
    beginTurn(battle, a, rolls());
    const { aim, worth } = bestAim(battle, a, calling(battle)!, temperOf(a));

    expect(aim.targets?.sort()).toEqual(['foe', 'foe2', 'foe3']);
    battle.standing[0].level = 5;
    expect(bestAim(battle, a, calling(battle)!, temperOf(a)).worth).toBeGreaterThan(worth);
  });

  it('is called down under the storm in the newer book though its caster has gone far from it', () => {
    const battle = storm('5.2.1');
    const a = fighterIn(battle, 'a');
    for (const [id, col, row] of [
      ['foe', 3, 3],
      ['foe2', 4, 4],
      ['foe3', 4, 3],
    ] as const) {
      fighterIn(battle, id).at = cell(col, row);
    }
    perform(battle, a, castsOf(battle, a, 'action')[0], { at: cell(4, 4) }, rolls());
    beginTurn(battle, a, rolls());
    a.at = cell(19, 19);

    expect(bestAim(battle, a, calling(battle)!, temperOf(a)).aim.targets?.sort()).toEqual(['foe', 'foe2', 'foe3']);
  });
});

describe('a spell its caster moves', () => {
  const shifting = (battle: Battle, as: 'action' | 'bonus') =>
    usesOf(battle, fighterIn(battle, 'a'), as).find(({ action }) => action.kind === 'shift');
  /** Ground with a row of cells made something from a column to another. */
  const withRow = (row: number, from: number, to: number, kind: number, ground = openGround(COLS, COLS)) => {
    for (let col = from; col <= to; col++) ground.cells[cell(col, row)] = kind;
    return ground;
  };
  /** Ground with whole columns made something. */
  const withColumns = (cols: readonly number[], kind: number, ground = openGround(COLS, COLS)) => {
    for (const col of cols) for (let row = 0; row < COLS; row++) ground.cells[cell(col, row)] = kind;
    return ground;
  };
  /** A corridor along the tenth row, walled from the third column on. */
  const corridor = () =>
    withRow(11, 3, COLS - 1, GROUND.solid | GROUND.opaque, withRow(9, 3, COLS - 1, GROUND.solid | GROUND.opaque));

  it('moves a beam with the action of each turn after the one it was cast in, up to sixty feet', () => {
    const battle = battleOf(
      [
        ['a', casting([{ spell: 'moonbeam', slot: 2 }], { '2': 1 }), 2, 2],
        ['foe', dummy({ hp: 200 }), 19, 19],
      ],
      { edition: '5.1', ground: withRow(4, 5, 5, GROUND.solid | GROUND.opaque) }
    );
    const a = fighterIn(battle, 'a');
    perform(battle, a, castsOf(battle, a, 'action')[0], { at: cell(2, 4) }, rolls());
    beginTurn(battle, a, rolls());
    expect(shifting(battle, 'action')).toBeUndefined();

    battle.round = 2;
    const reach = cellsToPutAt(battle, a, 'action/standing/moonbeam');

    expect(shifting(battle, 'bonus')).toBeUndefined();
    expect(reach).toContain(cell(14, 4));
    expect(reach).toContain(cell(8, 4));
    expect(reach).not.toContain(cell(15, 4));
    expect(reach).not.toContain(cell(5, 4));
    expect(reach).not.toContain(cell(2, 4));
  });

  it('asks those a beam is moved onto in the newer book, and not in the older', () => {
    const moved = (edition: RulesEdition) => {
      const battle = fight(edition);
      const standing = lay(battle, 'moonbeam', cell(4, 10));
      const beats = perform(battle, fighterIn(battle, 'a'), shifting(battle, 'action')!, { at: cell(10, 10) }, rolls());
      return { battle, beats, standing };
    };
    const { battle, beats, standing } = moved('5.2.1');

    expect(beats[0]).toEqual({ is: 'shift', who: 'a', spell: 'moonbeam', feet: 30 });
    expect(asked(beats)).toEqual(['foe']);
    expect(standing.centre).toBe(cell(10, 10));
    expect(standing.cells).toEqual(
      cellsOfArea(battle.ground, areaOfSpell(battle.spellOf('moonbeam')!)!, fighterIn(battle, 'a'), cell(10, 10))
    );
    expect(asked(moved('5.1').beats)).toEqual([]);
  });

  it('sets a sphere of fire only on open ground where nobody stands, and lights but what is in its cell', () => {
    const ground = openGround(COLS, COLS);
    ground.cells[cell(6, 10)] = GROUND.gap;
    ground.cells[cell(6, 11)] = GROUND.solid;
    ground.cells[cell(6, 12)] = GROUND.door;
    const battle = battleOf(
      [
        ['a', casting([{ spell: 'flaming-sphere', slot: 2 }], { '2': 2 }), 2, 10],
        ['foe', dummy({ hp: 200 }), 10, 10],
      ],
      { edition: '5.2.1', ground }
    );
    const a = fighterIn(battle, 'a');
    const area = areaOfSpell(battle.spellOf('flaming-sphere')!)!;
    const put = [cell(10, 10), cell(6, 10), cell(6, 11), cell(6, 12), cell(6, 9)];
    expect(put.map((at) => mayPutAreaAt(battle, a, area, at))).toEqual([false, false, false, false, true]);
    fighterIn(battle, 'foe').dead = true;
    expect(mayPutAreaAt(battle, a, area, cell(10, 10))).toBe(true);

    battle.snares = [kegAt('beside', cell(9, 4), 0)];
    const beside = perform(battle, a, castsOf(battle, a, 'action')[0], { at: cell(8, 4) }, rolls());
    expect(beside.filter(({ is }) => is === 'sprung')).toEqual([]);

    beginTurn(battle, a, rolls());
    battle.snares = [kegAt('under', cell(8, 16), 0)];
    const under = perform(battle, a, castsOf(battle, a, 'action')[0], { at: cell(8, 16) }, rolls());
    expect(under.filter(({ is }) => is === 'sprung')).toEqual([expect.objectContaining({ at: cell(8, 16) })]);
  });

  it('burns those within five feet of the sphere as their turns end, a step across a corner counting as one', () => {
    const battle = fight('5.1');
    lay(battle, 'flaming-sphere', cell(9, 9));
    const foe = fighterIn(battle, 'foe');

    expect(asked(standIn(battle, foe, 'start', rolls()))).toEqual([]);
    expect(asked(standIn(battle, foe, 'end', rolls()))).toEqual(['foe']);
    foe.at = cell(11, 9);
    expect(asked(standIn(battle, foe, 'end', rolls()))).toEqual([]);
  });

  it('rolls the sphere up to thirty feet with a bonus action, jumping a drop ten feet across but stopping over none', () => {
    const reachOver = (gaps: readonly number[]) => {
      const battle = fight('5.1', withColumns(gaps, GROUND.gap));
      lay(battle, 'flaming-sphere', cell(5, 3));
      expect(shifting(battle, 'action')).toBeUndefined();
      return cellsToPutAt(battle, fighterIn(battle, 'a'), 'bonus/standing/flaming-sphere');
    };
    const open = reachOver([]);
    expect(open).not.toContain(cell(5, 3));
    expect(open).toContain(cell(11, 3));
    expect(open).not.toContain(cell(12, 3));

    const narrow = reachOver([6, 7]);
    expect(narrow).toContain(cell(8, 3));
    expect(narrow).not.toContain(cell(6, 3));
    expect(narrow).not.toContain(cell(7, 3));

    const wide = reachOver([6, 7, 8]);
    expect(wide).not.toContain(cell(9, 3));
    expect(wide).not.toContain(cell(8, 3));
  });

  it('keeps the sphere out of walls, shut doors and those who are no part of the fight, and round a wall’s corner', () => {
    const ground = withColumns([7], GROUND.solid | GROUND.opaque);
    ground.cells[cell(7, 3)] = GROUND.door | GROUND.opaque;
    ground.cells[cell(4, 3)] = GROUND.solid;
    const battle = fight('5.1', ground);
    battle.about = battleOf([['foe3', dummy(), 4, 2]]).fighters;
    const standing = lay(battle, 'flaming-sphere', cell(5, 3));
    const reach = shiftReachOf(battle, standing);

    expect(reach.cells).toContain(cell(6, 3));
    expect(reach.cells).not.toContain(cell(7, 3));
    expect(reach.cells).not.toContain(cell(8, 3));
    expect(reach.cells).not.toContain(cell(4, 2));
    expect(reach.wayTo(cell(4, 4))).toEqual([cell(5, 3), cell(5, 4), cell(4, 4)]);
    const beats = perform(battle, fighterIn(battle, 'a'), shifting(battle, 'bonus')!, { at: cell(4, 4) }, rolls());
    expect(beats[0]).toEqual({ is: 'shift', who: 'a', spell: 'flaming-sphere', feet: 10 });
  });

  it('rolls the sphere into the first creature in its way, stopping before it, and that one makes its save', () => {
    const battle = fight('5.1', corridor());
    const standing = lay(battle, 'flaming-sphere', cell(6, 10));
    const reach = shiftReachOf(battle, standing);
    expect(reach.cells).toContain(cell(10, 10));
    expect(reach.cells).not.toContain(cell(11, 10));

    const beats = perform(battle, fighterIn(battle, 'a'), shifting(battle, 'bonus')!, { at: cell(10, 10) }, rolls());

    expect(beats[0]).toEqual({ is: 'shift', who: 'a', spell: 'flaming-sphere', feet: 15 });
    expect(asked(beats)).toEqual(['foe']);
    expect(standing.centre).toBe(cell(9, 10));

    fighterIn(battle, 'foe').dead = true;
    expect(shiftReachOf(battle, standing).cells).toContain(cell(12, 10));
    expect(whereShifted(battle, standing, cell(10, 10))).toEqual(
      expect.not.objectContaining({ rammed: expect.anything() })
    );
  });

  it('rolls the sphere into none from over a drop, but into one beside it without moving', () => {
    const ground = corridor();
    ground.cells[cell(9, 10)] = GROUND.gap;
    const battle = fight('5.1', ground);
    const standing = lay(battle, 'flaming-sphere', cell(8, 10));
    expect(shiftReachOf(battle, standing).cells).not.toContain(cell(10, 10));

    const beside = fight('5.1', corridor());
    const stays = lay(beside, 'flaming-sphere', cell(9, 10));
    const beats = perform(beside, fighterIn(beside, 'a'), shifting(beside, 'bonus')!, { at: cell(10, 10) }, rolls());
    expect(beats[0]).toEqual({ is: 'shift', who: 'a', spell: 'flaming-sphere', feet: 0 });
    expect(asked(beats)).toEqual(['foe']);
    expect(stays.centre).toBe(cell(9, 10));
  });

  it('lights what burns in the cells the sphere rolls through, and not what lies beside its way', () => {
    const lit = (keg: number) => {
      const battle = fight('5.1', corridor());
      battle.snares = [kegAt('k', keg, 0)];
      lay(battle, 'flaming-sphere', cell(4, 10));
      const beats = perform(battle, fighterIn(battle, 'a'), shifting(battle, 'bonus')!, { at: cell(8, 10) }, rolls());
      return beats.filter(({ is }) => is === 'sprung').length;
    };

    expect(lit(cell(6, 10))).toBe(1);
    expect(lit(cell(9, 10))).toBe(0);
  });

  it('is moved by a hand to where it rolls, taking in those about where it comes to rest and whom it rolls into', () => {
    const battle = fight('5.1');
    const standing = lay(battle, 'flaming-sphere', cell(6, 10));
    const a = fighterIn(battle, 'a');
    const key = 'bonus/standing/flaming-sphere';
    const taken = takenBy(battle, a, key, cell(10, 10));
    const end = whereShifted(battle, standing, cell(10, 10))!.end;

    expect(handUsesOf(battle, a).find((use) => use.key === key)).toEqual(expect.objectContaining({ asks: 'place' }));
    expect(cellsToPutAt(battle, a, key)).toEqual(shiftReachOf(battle, standing).cells);
    expect(taken?.caught).toEqual([{ who: 'foe', isFriend: false }]);
    expect(taken?.cells).toEqual(cellsOfArea(battle.ground, areaOfSpell(battle.spellOf('flaming-sphere')!)!, a, end));
    expect(takenBy(battle, a, key, cell(14, 10))).toBeNull();
  });

  it('is rolled by its caster to burn foes, and left where it lies when no foe is within its reach', () => {
    const battle = fight('5.1');
    const standing = lay(battle, 'flaming-sphere', cell(5, 10));
    const a = fighterIn(battle, 'a');
    const { aim, worth } = bestAim(battle, a, shifting(battle, 'bonus')!, temperOf(a));
    const end = whereShifted(battle, standing, aim.at!)!.end;

    expect(worth).toBeGreaterThan(0);
    expect(feetBetween(battle.ground.grid, { at: end, span: 1 }, fighterIn(battle, 'foe'))).toBeLessThanOrEqual(5);

    standing.centre = cell(2, 2);
    expect(bestAim(battle, a, shifting(battle, 'bonus')!, temperOf(a)).aim.at).toBeUndefined();
  });

  it('is rolled by its caster into a foe beside it, for the save that asks over the one it asks there anyway', () => {
    const battle = fight('5.1', corridor());
    const standing = lay(battle, 'flaming-sphere', cell(9, 10));
    const a = fighterIn(battle, 'a');
    const beside = bestAim(battle, a, shifting(battle, 'bonus')!, temperOf(a));

    expect(beside.aim.at).toBe(cell(10, 10));
    expect(beside.worth).toBeGreaterThan(0);
    standing.centre = cell(5, 10);
    expect(bestAim(battle, a, shifting(battle, 'bonus')!, temperOf(a)).worth).toBeCloseTo(2 * beside.worth);
  });
});

describe('an area that goes about with its caster', () => {
  /** A caster of spirit guardians that has just called them up, a friend, and foes some way off. */
  function guarded(edition: RulesEdition): Battle {
    const battle = battleOf(
      [
        ['a', casting([{ spell: 'spirit-guardians', slot: 3 }], { '3': 1 }), 2, 10],
        ['friend', dummy({ hp: 200 }), 9, 9],
        ['foe', dummy({ hp: 200 }), 10, 10],
        ['foe2', dummy({ hp: 200 }), 16, 16],
      ],
      { edition }
    );
    const a = fighterIn(battle, 'a');
    perform(battle, a, castsOf(battle, a, 'action')[0], {}, rolls());
    beginTurn(battle, a, rolls());
    return battle;
  }
  const row = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, nth) => cell(from + nth, 10));

  it('asks the foes it comes over as its caster walks, where the newer book has it, but once a turn', () => {
    const newer = guarded('5.2.1');
    const a = fighterIn(newer, 'a');
    fighterIn(newer, 'foe2').at = cell(4, 12);

    expect(asked(walk(newer, a, row(2, 7), 30, rolls()))).toEqual(['foe']);
    expect(asked(walk(newer, a, row(7, 8), 30, rolls()))).toEqual([]);

    const older = guarded('5.1');
    expect(asked(walk(older, fighterIn(older, 'a'), row(2, 7), 30, rolls()))).toEqual([]);
  });

  it('asks a foe it passes over on the way, though the walk ends past it', () => {
    const battle = guarded('5.2.1');
    const a = fighterIn(battle, 'a');
    a.at = cell(1, 10);
    fighterIn(battle, 'foe').at = cell(5, 13);

    expect(asked(walk(battle, a, row(1, 9), 60, rolls()))).toEqual(['foe']);
    expect(feetBetween(battle.ground.grid, a, fighterIn(battle, 'foe'))).toBeGreaterThan(15);
  });

  it('asks the foes it comes over as its caster steps by magic or is pushed', () => {
    const battle = guarded('5.2.1');
    const step: SmallAction = { kind: 'step', name: 'Misty Step', text: '' };

    const beats = perform(battle, fighterIn(battle, 'a'), { as: 'bonus', action: step }, { at: cell(7, 10) }, rolls());

    expect(asked(beats)).toEqual(['foe']);
  });
});

describe('a guardian that keeps a space', () => {
  /** A caster of a guardian of faith, a friend and a foe, on the ground given. */
  function keeper(edition: RulesEdition, ground = openGround(COLS, COLS)): Battle {
    return battleOf(
      [
        ['a', casting([{ spell: 'guardian-of-faith', slot: 4 }], { '4': 1 }), 2, 10],
        ['friend', dummy({ hp: 200 }), 8, 9],
        ['foe', dummy({ hp: 200 }), 12, 10],
      ],
      { edition, ground }
    );
  }
  /** Has the caster set the guardian with its top left corner at a cell. */
  const raise = (battle: Battle, at: number) => {
    const a = fighterIn(battle, 'a');
    return perform(battle, a, castsOf(battle, a, 'action')[0], { at }, rolls());
  };
  const along = (row: number, from: number, to: number) =>
    Array.from({ length: Math.abs(to - from) + 1 }, (_, nth) => cell(from + nth * Math.sign(to - from), row));
  const FILLED = [cell(5, 9), cell(6, 9), cell(5, 10), cell(6, 10)];

  it('is set in an open space two cells across, within reach and sight, where nobody stands', () => {
    const ground = openGround(COLS, COLS);
    ground.cells[cell(7, 4)] = GROUND.solid | GROUND.opaque;
    const battle = keeper('5.1', ground);
    battle.about = battleOf([['foe3', dummy(), 5, 15]]).fighters;
    const area = areaOfSpell(battle.spellOf('guardian-of-faith')!)!;
    const may = (col: number, row: number) => mayPutAreaAt(battle, fighterIn(battle, 'a'), area, cell(col, row));

    expect([may(5, 9), may(8, 11), may(0, 3)]).toEqual([true, true, true]);
    expect([may(7, 8), may(6, 3), may(4, 14), may(9, 11), may(19, 8)]).toEqual([false, false, false, false, false]);
  });

  it('asks only foes moving to a space within ten feet of it, the first time on a turn, though they were near it', () => {
    const battle = keeper('5.1');
    raise(battle, cell(5, 9));
    const foe = fighterIn(battle, 'foe');
    const friend = fighterIn(battle, 'friend');

    expect(asked(walk(battle, foe, along(10, 12, 8), 30, rolls()))).toEqual(['foe']);
    expect(asked(walk(battle, foe, along(10, 8, 7), 30, rolls()))).toEqual([]);
    expect(asked(standIn(battle, foe, 'start', rolls()))).toEqual([]);

    beginTurn(battle, friend, rolls());
    expect(asked(walk(battle, foe, [cell(7, 10), cell(8, 11)], 30, rolls()))).toEqual(['foe']);
    expect(asked(walk(battle, friend, along(9, 8, 7), 30, rolls()))).toEqual([]);
  });

  it('asks a foe starting its turn near it in the newer book, and not in the older', () => {
    const asks = (edition: RulesEdition) => {
      const battle = keeper(edition);
      raise(battle, cell(5, 9));
      const foe = fighterIn(battle, 'foe');
      foe.at = cell(8, 10);
      return asked(standIn(battle, foe, 'start', rolls()));
    };

    expect(asks('5.2.1')).toEqual(['foe']);
    expect(asks('5.1')).toEqual([]);
  });

  it('reaches past a wall from any side of itself', () => {
    const ground = openGround(COLS, COLS);
    for (let row = 0; row <= 10; row++) ground.cells[cell(4, row)] = GROUND.solid | GROUND.opaque;
    const battle = keeper('5.1', ground);
    raise(battle, cell(5, 9));

    expect(cellsOfStanding(battle, battle.standing[0])).toContain(cell(3, 11));
  });

  it('fills its space, so that nobody passes through it or stops in it, till it is gone', () => {
    const battle = keeper('5.1');
    raise(battle, cell(5, 9));
    const reach = reachFor(battle, fighterIn(battle, 'a'), 30);

    expect(FILLED.map((one) => battle.ground.cells[one] & GROUND.solid)).toEqual([1, 1, 1, 1]);
    expect(battle.ground.cells[cell(4, 9)]).toBe(0);
    expect(FILLED.map((one) => reach.feet[one])).toEqual([Infinity, Infinity, Infinity, Infinity]);

    battle.standing[0].turns = 1;
    endTurn(battle, fighterIn(battle, 'a'), rolls());
    expect(battle.standing).toEqual([]);
    expect(FILLED.map((one) => battle.ground.cells[one])).toEqual([0, 0, 0, 0]);
  });

  it('is gone once it has dealt sixty damage in all, its space open again', () => {
    const battle = keeper('5.1');
    raise(battle, cell(5, 9));
    const standing = battle.standing[0];
    const foe = fighterIn(battle, 'foe');

    walk(battle, foe, along(10, 12, 8), 30, rolls([20, 20]));
    expect(standing.dealt).toBe(10);
    standing.dealt = 40;
    foe.at = cell(12, 10);
    beginTurn(battle, fighterIn(battle, 'friend'), rolls());
    const beats = walk(battle, foe, along(10, 12, 8), 30, rolls([1, 20]));

    expect(beats.at(-1)).toEqual({ is: 'fade', who: 'a', spell: 'guardian-of-faith' });
    expect(battle.standing).toEqual([]);
    expect(FILLED.map((one) => battle.ground.cells[one])).toEqual([0, 0, 0, 0]);
  });

  it('is set by a hand or by its caster to burn foes alone, with friends near it or not', () => {
    const battle = keeper('5.1');
    const a = fighterIn(battle, 'a');
    const foe = fighterIn(battle, 'foe');
    foe.at = cell(9, 12);
    foe.hp = 30;
    const cast = castsOf(battle, a, 'action')[0];

    expect(takenBy(battle, a, 'action/spell/guardian-of-faith/4', cell(6, 10))?.caught).toEqual([
      { who: 'foe', isFriend: false },
    ]);
    const { aim, worth } = bestAim(battle, a, cast, temperOf(a));
    expect(worth).toBeGreaterThan(0);
    expect(aim.targets).toEqual(['foe']);
  });
});

describe('the light and the hold of a spell left', () => {
  const shifting = (battle: Battle) =>
    usesOf(battle, fighterIn(battle, 'a'), 'action').find(({ action }) => action.kind === 'shift');
  /** A fight on ground too dark to see into, or the ground given. */
  const dark = (edition: RulesEdition, ground = openGround(COLS, COLS)) => {
    ground.cells.forEach((kind, at) => (ground.cells[at] = kind | GROUND.dark));
    return fight(edition, ground);
  };
  const sees = (battle: Battle) => canSee(battle, fighterIn(battle, 'a'), fighterIn(battle, 'foe'));
  const saves = (beats: readonly Beat[]) => beats.flatMap((beat) => (beat.is === 'save' ? [beat.roll.mode] : []));
  const shapeAsked = (battle: Battle) => battle.spellOf('polymorph')!.shape!;
  /** Turns the foe into a wolf by the caster's polymorph. */
  const wolfed = (battle: Battle) =>
    shapeInto(
      fighterIn(battle, 'foe'),
      battle.bestiary!.all.find(({ id }) => id === 'wolf')!,
      {
        name: 'polymorph',
        by: 'a',
      },
      battle.edition
    );

  it('lights the dark over a beam and around a sphere of fire, but past no wall', () => {
    const lit = (spell: string, centre: number, ground?: ReturnType<typeof openGround>) => {
      const battle = dark('5.1', ground);
      lay(battle, spell, centre);
      return sees(battle);
    };
    const walled = openGround(COLS, COLS);
    for (let col = 8; col <= 12; col++) walled.cells[cell(col, 6)] = GROUND.solid | GROUND.opaque;

    expect(sees(dark('5.1'))).toBe(false);
    expect([lit('moonbeam', cell(10, 10)), lit('moonbeam', cell(13, 10))]).toEqual([true, false]);
    expect([lit('flaming-sphere', cell(2, 10)), lit('flaming-sphere', cell(1, 10))]).toEqual([true, false]);
    expect([lit('flaming-sphere', cell(10, 3)), lit('flaming-sphere', cell(10, 3), walled)]).toEqual([true, false]);
  });

  it('has a shapechanger save against the beam at a disadvantage in the older book, and nobody else', () => {
    const modes = (edition: RulesEdition, tags: string[], shifted = false) => {
      const battle = fight(edition);
      lay(battle, 'moonbeam', cell(10, 10));
      const foe = fighterIn(battle, 'foe');
      foe.creature = { ...foe.creature, tags };
      if (shifted) wolfed(battle);
      return saves(standIn(battle, foe, edition === '5.1' ? 'start' : 'end', rolls()));
    };

    expect(modes('5.1', ['shapechanger'])).toEqual(['disadvantage']);
    expect(modes('5.1', ['shapechanger'], true)).toEqual(['plain']);
    expect(modes('5.1', [])).toEqual(['plain']);
    expect(modes('5.2.1', ['shapechanger'])).toEqual(['plain']);
  });

  it('turns one in another shape back as it fails in the newer book, and keeps it in its own while it is in the beam', () => {
    const battle = fight('5.2.1');
    const standing = lay(battle, 'moonbeam', cell(10, 10));
    const foe = fighterIn(battle, 'foe');
    wolfed(battle);
    foe.at = cell(10, 10);

    const beats = standIn(battle, foe, 'end', rolls([1, 20]));

    expect(beats).toContainEqual(expect.objectContaining({ is: 'shape', who: 'foe', into: null }));
    expect(foe.form).toBeUndefined();
    expect(formFor(battle, fighterIn(battle, 'a'), shapeAsked(battle), foe)).toBeUndefined();
    walk(battle, foe, [cell(10, 10), cell(11, 10)], 30, rolls());
    expect(formFor(battle, fighterIn(battle, 'a'), shapeAsked(battle), foe)).toBeUndefined();

    walk(battle, foe, [cell(11, 10), cell(12, 10)], 30, rolls());
    expect(formFor(battle, fighterIn(battle, 'a'), shapeAsked(battle), foe)).toBeDefined();
    walk(battle, foe, [cell(12, 10), cell(11, 10)], 30, rolls());
    expect(formFor(battle, fighterIn(battle, 'a'), shapeAsked(battle), foe)).toBeDefined();
    expect(standing.caught).toContain('foe');
  });

  it('keeps no one in its own shape who was in it already in the newer book, and every shapechanger in the older', () => {
    const kept = (edition: RulesEdition, tags: string[], shifted: boolean) => {
      const battle = fight(edition);
      lay(battle, 'moonbeam', cell(10, 10));
      const foe = fighterIn(battle, 'foe');
      foe.creature = { ...foe.creature, tags };
      if (shifted) wolfed(battle);
      foe.at = cell(10, 10);
      standIn(battle, foe, edition === '5.1' ? 'start' : 'end', rolls([1, 20], [1, 20]));
      return { kept: foe.effects.some((one) => one.keepsShape), shifted: foe.form !== undefined };
    };

    expect(kept('5.2.1', [], false)).toEqual({ kept: false, shifted: false });
    expect(kept('5.1', ['shapechanger'], false)).toEqual({ kept: true, shifted: false });
    expect(kept('5.1', ['shapechanger'], true)).toEqual({ kept: false, shifted: true });
    expect(kept('5.1', [], true)).toEqual({ kept: false, shifted: true });
  });

  it('lets one go from its own shape as the beam is moved off it, or as its caster stops holding it', () => {
    const held = () => {
      const battle = fight('5.1');
      const foe = fighterIn(battle, 'foe');
      foe.creature = { ...foe.creature, tags: ['shapechanger'] };
      lay(battle, 'moonbeam', cell(10, 10));
      standIn(battle, foe, 'start', rolls([1, 20], [1, 20]));
      return battle;
    };
    const keptIn = (battle: Battle) => fighterIn(battle, 'foe').effects.some((one) => one.keepsShape);

    const moved = held();
    expect(keptIn(moved)).toBe(true);
    perform(moved, fighterIn(moved, 'a'), shifting(moved)!, { at: cell(16, 3) }, rolls());
    expect(keptIn(moved)).toBe(false);

    const dropped = held();
    fighterIn(dropped, 'a').holding = 'moonbeam';
    stopHolding(dropped, fighterIn(dropped, 'a'));
    expect(keptIn(dropped)).toBe(false);
  });

  it('keeps one in its own shape once, however often it fails in the beam', () => {
    const battle = fight('5.1');
    const foe = fighterIn(battle, 'foe');
    foe.creature = { ...foe.creature, tags: ['shapechanger'] };
    lay(battle, 'moonbeam', cell(10, 10));

    standIn(battle, foe, 'start', rolls([1, 20], [1, 20]));
    standIn(battle, foe, 'start', rolls([1, 20], [1, 20]));

    expect(foe.effects.filter((one) => one.keepsShape)).toHaveLength(1);
  });

  it('lets one go from its own shape as the beam is moved off it, though another beam or another spell of the caster lies on it', () => {
    const moved = (other: (beam: StandingSpell) => StandingSpell) => {
      const battle = fight('5.1');
      const foe = fighterIn(battle, 'foe');
      foe.creature = { ...foe.creature, tags: ['shapechanger'] };
      const beam = lay(battle, 'moonbeam', cell(10, 10));
      standIn(battle, foe, 'start', rolls([1, 20], [1, 20]));
      battle.standing.push(other(beam));
      perform(battle, fighterIn(battle, 'a'), shifting(battle)!, { at: cell(16, 3) }, rolls());
      return foe.effects.some((one) => one.keepsShape);
    };

    expect(moved((beam) => ({ ...beam, from: 'foe2' }))).toBe(false);
    expect(moved((beam) => ({ ...beam, spell: 'guardian-of-faith', held: false }))).toBe(false);
  });

  it('lets one go from what a spell keeps on it while it is in its area, as the spell is spent', () => {
    const battle = fight('5.2.1');
    const foe = fighterIn(battle, 'foe');
    const guardian = lay(battle, 'guardian-of-faith', foe.at);
    guardian.held = false;
    guardian.dealt = 59;
    foe.effects.push({ name: 'guardian-of-faith', from: 'a', until: 'leaves' });

    const beats = standIn(battle, foe, 'start', rolls([1, 20]));

    expect(beats).toContainEqual(expect.objectContaining({ is: 'fade', spell: 'guardian-of-faith' }));
    expect(foe.effects).toEqual([]);
  });

  it('lets one go from its own shape as the beam runs out, and its caster with it', () => {
    const battle = fight('5.1');
    const foe = fighterIn(battle, 'foe');
    foe.creature = { ...foe.creature, tags: ['shapechanger'] };
    const standing = lay(battle, 'moonbeam', cell(10, 10));
    fighterIn(battle, 'a').holding = 'moonbeam';
    standIn(battle, foe, 'start', rolls([1, 20], [1, 20]));
    expect(foe.effects.some((one) => one.keepsShape)).toBe(true);
    standing.turns = 1;

    endTurn(battle, fighterIn(battle, 'a'), rolls());

    expect(foe.effects.some((one) => one.keepsShape)).toBe(false);
    expect(fighterIn(battle, 'a').holding).toBeUndefined();
  });
});
