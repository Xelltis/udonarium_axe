import type { Battle, Beat, StandingSpell } from '@axe/domain/rules5e/battle';
import { cellsOfArea, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { areaOfSpell, castsOf, mayPutAreaAt } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { canSee } from '@axe/domain/rules5e/conditions';
import { actAddled } from '@axe/domain/rules5e/confusion';
import { cellsToPutAt } from '@axe/domain/rules5e/hand';
import type { AttackAction, Creature, RulesEdition, SmallAction, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { cellsOfStanding, driftStanding, enterStanding, standIn } from '@axe/domain/rules5e/standing-spells';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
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

    expect(asked(enterStanding(battle, foe, cell(12, 10), rolls()))).toEqual(['foe']);
    expect(asked(enterStanding(battle, foe, cell(12, 10), rolls()))).toEqual([]);
    expect(asked(standIn(battle, foe, 'start', rolls()))).toEqual(['foe']);

    beginTurn(battle, fighterIn(battle, 'foe2'), rolls());
    expect(asked(enterStanding(battle, foe, cell(11, 10), rolls()))).toEqual([]);
  });

  it('asks but once a turn whatever brings it on, where it asks once', () => {
    const battle = fight('5.2.1');
    lay(battle, 'moonbeam', cell(10, 10));
    const foe = fighterIn(battle, 'foe');

    expect(asked(enterStanding(battle, foe, cell(12, 10), rolls()))).toEqual(['foe']);
    expect(asked(standIn(battle, foe, 'end', rolls()))).toEqual([]);

    beginTurn(battle, fighterIn(battle, 'foe2'), rolls());
    expect(asked(standIn(battle, foe, 'end', rolls()))).toEqual(['foe']);
  });

  it('asks at each entry where it does, and at the end of a turn begun in it all the same', () => {
    const battle = fight('5.1');
    lay(battle, 'grease', cell(10, 10));
    const foe = fighterIn(battle, 'foe');
    const twice = [
      enterStanding(battle, foe, cell(13, 10), rolls()),
      enterStanding(battle, foe, cell(13, 10), rolls()),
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

    expect(asked(enterStanding(battle, foe, cell(15, 10), rolls()))).toEqual([]);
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
  const casting = (spells: SpellsAction['spells'], slots?: SpellsAction['slots']): Creature =>
    dummy({
      hp: 200,
      actions: [
        { kind: 'spells', name: 'Spellcasting', text: '', dc: 13, bonus: 5, spells, ...(slots ? { slots } : {}) },
      ],
    });
  /**
   * A caster of a storm that may be cast once a day, foes about the point it is first called down at, and one
   * who would counter it, its reaction spent as it is cast.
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
      { edition }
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
    expect(usesOf(battle, a, 'action').flatMap(({ standing }) => (standing ? [standing.spell] : []))).toEqual([
      'call-lightning',
    ]);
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
