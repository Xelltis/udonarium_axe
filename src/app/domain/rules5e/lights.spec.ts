import { type Battle, type Beat, freshTurn, type StandingSpell } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { modeOfBlow, saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { strike } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { canSee, checkModeOf, isLightWorse, lookModeOf, stopHolding, canSeeAt } from '@axe/domain/rules5e/conditions';
import { leftIdOf, leftNamed } from '@axe/domain/rules5e/dispel';
import { handUsesOf, takenBy } from '@axe/domain/rules5e/hand';
import {
  darkenedBy,
  type Glow,
  glowOf,
  glowsOf,
  glowsStill,
  isLitBySpell,
  litBy,
  shinesOn,
  sunOn,
} from '@axe/domain/rules5e/light-sources';
import { quenchOverlaps } from '@axe/domain/rules5e/lights';
import { placesFit } from '@axe/domain/rules5e/places';
import type { Creature, RulesEdition, SpellsAction, TraitName } from '@axe/domain/rules5e/rules-data';
import { shiftReachOf } from '@axe/domain/rules5e/standing-spells';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 24;
const cell = (col: number, row: number) => row * COLS + col;

/** One who casts light and darkness, and the spells those end. */
function wizard(): Creature {
  const spells: SpellsAction['spells'] = [
    { spell: 'light' },
    { spell: 'dancing-lights' },
    { spell: 'starry-wisp' },
    { spell: 'faerie-fire', slot: 1 },
    { spell: 'guiding-bolt', slot: 1 },
    { spell: 'continual-flame', slot: 2 },
    { spell: 'darkness', slot: 2 },
    { spell: 'moonbeam', slot: 2 },
    { spell: 'flaming-sphere', slot: 2 },
    { spell: 'daylight', slot: 3 },
    { spell: 'dispel-magic', slot: 3 },
    { spell: 'sunbeam', slot: 6 },
    { spell: 'sunburst', slot: 8 },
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
        slots: { 1: 4, 2: 4, 3: 3, 4: 2, 6: 2, 8: 1, 9: 1 },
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
  return battleOf([['a', wizard(), at[0], at[1]], ['c', wizard(), 22, 22], ...others], {
    edition,
    ground: openGround(COLS, COLS),
  });
}

/** Has a caster cast a spell a way, at a level, afresh this turn, and answers what came of it. */
function cast(
  battle: Battle,
  spell: string,
  aim: Parameters<typeof perform>[3],
  {
    who = 'a',
    way,
    level,
    draw = rolls(),
    fresh = true,
  }: { who?: string; way?: string; level?: number; draw?: ReturnType<typeof rolls>; fresh?: boolean } = {}
): Beat[] {
  const caster = fighterIn(battle, who);
  if (fresh) caster.spent = freshTurn();
  battle.turn = who;
  const use = [...usesOf(battle, caster, 'action'), ...usesOf(battle, caster, 'bonus')].find(
    (one) =>
      one.cast?.spell.id === spell &&
      (way === undefined || one.cast.way === way) &&
      (level === undefined || one.cast.level === level)
  );
  if (!use) throw new Error(`no ${spell}`);
  return perform(battle, caster, use, aim, draw);
}

const left = (battle: Battle, spell: string): StandingSpell[] => battle.standing.filter((one) => one.spell === spell);
const glow = (battle: Battle, standing: StandingSpell): Glow => {
  const found = glowOf(battle, standing);
  if (!found) throw new Error(`no light of ${standing.spell}`);
  return found;
};
const darken = (battle: Battle): void => void battle.ground.cells.fill(GROUND.dark);
const quenched = (beats: readonly Beat[]) => beats.filter((beat) => beat.is === 'quench');

describe('spells of light', () => {
  it('light what their caster carries, going about with them, and end the one before as light is cast again', () => {
    const battle = fight('5.2.1', [5, 10], [['foe', dummy(), 12, 10]]);
    darken(battle);
    const caster = fighterIn(battle, 'a');
    const foe = fighterIn(battle, 'foe');
    const asked = handUsesOf(battle, caster).filter((one) => one.name === 'light');
    expect(asked.map(({ way, asks }) => [way, asks])).toEqual([
      ['held', 'nothing'],
      ['laid', 'place'],
    ]);
    expect(canSee(battle, foe, caster)).toBe(false);
    cast(battle, 'light', {}, { way: 'held' });
    expect(left(battle, 'light').map(({ carried, centre }) => [carried, centre])).toEqual([['a', undefined]]);
    expect(canSee(battle, foe, caster)).toBe(true);
    expect(isLitBySpell(battle, cell(13, 10))).toBe(true);
    expect(isLitBySpell(battle, cell(14, 10))).toBe(false);
    caster.at = cell(15, 10);
    expect(isLitBySpell(battle, cell(14, 10))).toBe(true);
    const again = cast(battle, 'light', { at: cell(16, 10) }, { way: 'laid' });
    expect(again).toContainEqual({ is: 'fade', who: 'a', spell: 'light' });
    expect(left(battle, 'light').map(({ carried, centre }) => [carried, centre])).toEqual([[undefined, cell(16, 10)]]);
  });

  it('light what another holds, a hostile one making a dexterity save first in the older book', () => {
    const others = [
      ['foe', dummy(), 6, 10],
      ['b', dummy(), 5, 11],
    ] as const;
    const made = fight('5.1', [5, 10], others);
    const saved = cast(made, 'light', { targets: ['foe'] }, { way: 'held', draw: rolls([20, 20]) });
    expect(saved.filter((beat) => beat.is === 'save')).toHaveLength(1);
    expect(left(made, 'light')).toEqual([]);
    const failed = fight('5.1', [5, 10], others);
    cast(failed, 'light', { targets: ['foe'] }, { way: 'held' });
    expect(left(failed, 'light')[0]?.carried).toBe('foe');
    const friendly = fight('5.1', [5, 10], others);
    const beats = cast(friendly, 'light', { targets: ['b'] }, { way: 'held' });
    expect(beats.filter((beat) => beat.is === 'save')).toEqual([]);
    expect(left(friendly, 'light')[0]?.carried).toBe('b');
    const flame = fight('5.2.1', [5, 10], others);
    const lit = cast(flame, 'continual-flame', { targets: ['foe'] }, { way: 'held' });
    expect(lit.filter((beat) => beat.is === 'save')).toEqual([]);
    expect(left(flame, 'continual-flame')[0]?.carried).toBe('foe');
  });

  it('shine from every side of a large creature carrying them, and from nobody who is gone off the board', () => {
    const battle = fight('5.2.1', [4, 10], [['b', dummy({ size: 'large' }), 5, 10]]);
    cast(battle, 'continual-flame', { targets: ['b'] }, { way: 'held' });
    const flame = left(battle, 'continual-flame')[0];
    expect([isLitBySpell(battle, cell(14, 11)), isLitBySpell(battle, cell(15, 11))]).toEqual([true, false]);
    expect(litBy(battle, glow(battle, flame))).toContain(cell(14, 19));
    expect(darkenedBy(battle, flame)).toEqual([]);
    fighterIn(battle, 'b').gone = true;
    expect(isLitBySpell(battle, cell(6, 10))).toBe(false);
  });

  it('light what lies where they are put within reach, as far as their light goes and walls let it', () => {
    const battle = fight('5.1', [5, 10], [['b', dummy(), 7, 10]]);
    for (let col = 4; col <= 9; col++) battle.ground.cells[cell(col, 12)] = GROUND.solid | GROUND.opaque;
    const caster = fighterIn(battle, 'a');
    const key = handUsesOf(battle, caster).find((one) => one.name === 'light' && one.way === 'laid')!.key;
    expect(takenBy(battle, caster, key, cell(8, 10))).toBeNull();
    expect(takenBy(battle, caster, key, cell(6, 10))?.caught).toEqual([]);
    cast(battle, 'light', { at: cell(6, 10) }, { way: 'laid' });
    expect(darkenedBy(battle, left(battle, 'light')[0])).toEqual([]);
    const lit = new Set(litBy(battle, glow(battle, left(battle, 'light')[0])));
    expect([lit.has(cell(14, 10)), lit.has(cell(15, 10)), lit.has(cell(7, 13))]).toEqual([true, false, false]);
    expect(lit.has(cell(6, 11))).toBe(true);
  });
});

describe('magical darkness', () => {
  it('hides those in it from darkvision, and from all sight through it, but not from truesight or blindsight', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const others = [
        ['foe', dummy(), 10, 10],
        ['eyes', dummy({ senses: { darkvision: 120 } }), 4, 10],
        ['sees', dummy({ senses: { truesight: 60 } }), 4, 11],
        ['feels', dummy({ senses: { blindsight: 30 } }), 6, 10],
        ['past', dummy(), 16, 10],
        ['edge', dummy(), 13, 10],
        ['beyond', dummy(), 14, 10],
      ] as const;
      const battle = fight(edition, [5, 9], others);
      cast(battle, 'darkness', { at: cell(10, 10) });
      const [foe, eyes, sees, feels, past] = ['foe', 'eyes', 'sees', 'feels', 'past'].map((id) =>
        fighterIn(battle, id)
      );
      expect(canSee(battle, eyes, foe)).toBe(false);
      expect(canSee(battle, sees, foe)).toBe(true);
      expect(canSee(battle, feels, foe)).toBe(true);
      expect(canSee(battle, eyes, past)).toBe(false);
      expect(canSee(battle, foe, eyes)).toBe(false);
      expect(canSee(battle, eyes, feels)).toBe(true);
      eyes.at = cell(10, 11);
      expect([canSeeAt(battle, eyes, eyes), canSeeAt(battle, past, past)]).toEqual([false, true]);
      const [edge, beyond] = ['edge', 'beyond'].map((id) => fighterIn(battle, id));
      expect([canSee(battle, edge, beyond), canSee(battle, beyond, edge)]).toEqual([false, false]);
    }
  });

  it('hides one any of whose space is in it, and keeps it from seeing out', () => {
    const battle = fight(
      '5.2.1',
      [5, 9],
      [
        ['big', dummy({ size: 'large' }), 13, 10],
        ['right', dummy(), 17, 10],
      ]
    );
    cast(battle, 'darkness', { at: cell(10, 10) });
    const [big, right] = ['big', 'right'].map((id) => fighterIn(battle, id));
    expect([canSee(battle, big, right), canSee(battle, right, big)]).toEqual([false, false]);
  });

  it('spreads around corners in the older book alone', () => {
    const behind = cell(10, 14);
    const spread = (edition: RulesEdition): boolean => {
      const battle = fight(edition, [3, 3]);
      battle.ground.cells[cell(10, 12)] = GROUND.solid | GROUND.opaque;
      cast(battle, 'darkness', { at: cell(10, 11) });
      return darkenedBy(battle, left(battle, 'darkness')[0]).includes(behind);
    };
    expect(spread('5.1')).toBe(true);
    expect(spread('5.2.1')).toBe(false);
  });

  it('goes about with its caster where it is cast on what they carry, in the older book', () => {
    const battle = fight('5.1', [5, 10]);
    const caster = fighterIn(battle, 'a');
    expect(handUsesOf(battle, caster).find((one) => one.name === 'darkness' && one.way === 'held')?.asks).toBe(
      'nothing'
    );
    cast(battle, 'darkness', {}, { way: 'held' });
    const darkness = left(battle, 'darkness')[0];
    expect(darkness.carried).toBe('a');
    expect(darkenedBy(battle, darkness)).toContain(cell(8, 10));
    caster.at = cell(15, 10);
    expect(darkenedBy(battle, darkness)).not.toContain(cell(8, 10));
    expect(darkenedBy(battle, darkness)).toContain(cell(18, 10));
    expect(darkenedBy(battle, darkness)).toContain(cell(18, 13));
  });

  it('is lit where the light of a spell it does not end shines into it, and ends with its caster holding it', () => {
    const battle = fight(
      '5.2.1',
      [5, 9],
      [
        ['foe', dummy(), 10, 10],
        ['eyes', dummy(), 4, 10],
      ]
    );
    cast(battle, 'darkness', { at: cell(10, 10) });
    const [foe, eyes] = ['foe', 'eyes'].map((id) => fighterIn(battle, id));
    expect(canSee(battle, eyes, foe)).toBe(false);
    fighterIn(battle, 'a').at = cell(9, 9);
    const beats = cast(battle, 'continual-flame', { at: cell(9, 10) }, { way: 'laid', level: 3 });
    expect(quenched(beats)).toEqual([]);
    expect(canSee(battle, eyes, foe)).toBe(true);
    cast(battle, 'moonbeam', { at: cell(20, 20) });
    expect(left(battle, 'darkness')).toEqual([]);
  });
});

describe('light and darkness overlapping', () => {
  it('has darkness end the spells of light of the second level or lower whose light it overlaps', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const battle = fight(
        edition,
        [5, 10],
        [
          ['b', dummy(), 5, 11],
          ['d', wizard(), 23, 0],
        ]
      );
      cast(battle, 'light', { at: cell(4, 11) }, { way: 'laid' });
      cast(battle, 'continual-flame', { at: cell(6, 10) }, { way: 'laid', level: 3 });
      cast(battle, 'moonbeam', { at: cell(12, 12) }, { who: 'c' });
      const [moon] = left(battle, 'moonbeam');
      expect([
        shinesOn(battle, glow(battle, moon), cell(12, 12)),
        shinesOn(battle, glow(battle, moon), cell(12, 12), true),
      ]).toEqual([true, false]);
      cast(battle, 'flaming-sphere', { at: cell(23, 2) }, { who: 'd' });
      const beats = cast(battle, 'darkness', { at: cell(12, 14) });
      expect(quenched(beats)).toEqual([
        { is: 'quench', who: 'a', spell: 'light', by: 'darkness' },
        { is: 'quench', who: 'c', spell: 'moonbeam', by: 'darkness' },
      ]);
      expect(battle.standing.map(({ spell }) => spell).sort()).toEqual([
        'continual-flame',
        'darkness',
        'flaming-sphere',
      ]);
    }
  });

  it('ends a light carried into darkness, and a darkness of the third level or lower daylight overlaps', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const battle = fight(
        edition,
        [4, 8],
        [
          ['b', dummy(), 5, 7],
          ['d', wizard(), 20, 2],
        ]
      );
      cast(battle, 'continual-flame', { targets: ['b'] }, { way: 'held' });
      cast(battle, 'darkness', { at: cell(5, 19) });
      expect(left(battle, 'continual-flame')).toHaveLength(1);
      const b = fighterIn(battle, 'b');
      const walked = walk(battle, b, [cell(5, 7), cell(5, 8)], 30, rolls());
      expect(quenched(walked)).toEqual([{ is: 'quench', who: 'a', spell: 'continual-flame', by: 'darkness' }]);
      expect(b.at).toBe(cell(5, 8));
      cast(battle, 'light', { at: cell(4, 7) }, { way: 'laid' });
      expect(quenched(cast(battle, 'darkness', { at: cell(10, 21) }, { who: 'c', level: 3 }))).toEqual([]);
      cast(battle, 'darkness', { at: cell(18, 4) }, { who: 'd', level: 4 });
      const beats = cast(battle, 'daylight', { at: cell(12, 12) }, { way: 'point' });
      expect(quenched(beats)).toEqual([
        { is: 'quench', who: 'a', spell: 'darkness', by: 'daylight' },
        { is: 'quench', who: 'c', spell: 'darkness', by: 'daylight' },
      ]);
      expect(left(battle, 'darkness').map(({ from }) => from)).toEqual(['d']);
      expect(left(battle, 'light')).toHaveLength(1);
    }
  });

  it('breaks the indigo layer of a prismatic wall where that is outermost and the bright light of daylight reaches it', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const battle = fight(edition, [3, 10]);
      cast(battle, 'prismatic-wall', { wall: { points: [cell(14, 4), cell(14, 16)] } }, { way: 'straight' });
      const wall = left(battle, 'prismatic-wall')[0];
      wall.wall!.broken = 5;
      cast(battle, 'daylight', { at: cell(1, 10) }, { way: 'point' });
      expect(wall.wall?.broken).toBe(5);
      const beats = cast(battle, 'daylight', { at: cell(4, 10) }, { way: 'point' });
      expect(beats).toContainEqual(expect.objectContaining({ is: 'peel', by: 'a', name: 'daylight', layer: 'indigo' }));
      expect(wall.wall?.broken).toBe(6);
      expect(quenchOverlaps(battle)).toEqual([]);
    }
  });

  it.each([
    ['5.1', 'sunburst', undefined, true],
    ['5.2.1', 'sunburst', undefined, false],
    ['5.1', 'continual-flame', 2, false],
    ['5.1', 'continual-flame', 3, true],
    ['5.2.1', 'continual-flame', 3, false],
    ['5.1', 'light', undefined, false],
  ] as const)(
    'has the older book alone have a spell like daylight do so (%s, %s, %s)',
    (edition, spell, level, breaks) => {
      const battle = fight(edition, [3, 10]);
      cast(battle, 'prismatic-wall', { wall: { points: [cell(14, 4), cell(14, 16)] } }, { way: 'straight' });
      const wall = left(battle, 'prismatic-wall')[0];
      wall.wall!.broken = 5;
      fighterIn(battle, 'a').at = cell(12, 10);
      const beats = cast(battle, spell, spell === 'sunburst' ? { at: cell(10, 10) } : { targets: ['a'] }, {
        level,
        ...(spell === 'sunburst' ? {} : { way: 'held' }),
      });
      const peeled = beats.flatMap((beat) => (beat.is === 'peel' ? [[beat.name, beat.layer]] : []));
      expect(peeled).toEqual(breaks ? [[spell, 'indigo']] : []);
      expect(wall.wall?.broken).toBe(breaks ? 6 : 5);
    }
  );
});

describe('sunlight spells', () => {
  /** Has the caster begin its turn, and answers the use of the action that flashes the sunbeam it left once more. */
  const anew = (battle: Battle) => {
    const caster = fighterIn(battle, 'a');
    beginTurn(battle, caster, rolls());
    return usesOf(battle, caster, 'action').find((use) => use.standing?.spell === 'sunbeam');
  };
  const savers = (beats: readonly Beat[]) => beats.flatMap((beat) => (beat.is === 'save' ? [beat.who] : []));

  it('flash a sunbeam in a line all in it save against, again with the action of a later turn, its light carried', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const battle = fight(
        edition,
        [5, 10],
        [
          ['foe', dummy({ hp: 200 }), 8, 10],
          ['foe2', dummy({ hp: 200 }), 14, 10],
          ['foe3', dummy({ hp: 200 }), 5, 14],
        ]
      );
      const beats = cast(battle, 'sunbeam', { at: cell(15, 10) });
      expect(savers(beats)).toEqual(['foe', 'foe2']);
      const foe = fighterIn(battle, 'foe');
      expect(foe.effects).toContainEqual(expect.objectContaining({ condition: 'blinded', until: 'sourceStart' }));
      expect(left(battle, 'sunbeam').map(({ carried }) => carried)).toEqual(['a']);
      expect(isLitBySpell(battle, cell(17, 10))).toBe(true);
      expect(isLitBySpell(battle, cell(18, 10))).toBe(false);
      const again = anew(battle)!;
      expect(foe.effects.some((one) => one.condition === 'blinded')).toBe(false);
      const more = perform(battle, fighterIn(battle, 'a'), again, { at: cell(5, 20) }, rolls());
      expect(savers(more)).toEqual(['foe3']);
    }
  });

  it('are saved against at a disadvantage by undead and oozes in the older book alone', () => {
    const modes = (edition: RulesEdition, spell: string, aim: number) => {
      const battle = fight(
        edition,
        [5, 10],
        [
          ['foe', dummy({ type: 'undead' }), 8, 10],
          ['foe2', dummy({ type: 'ooze' }), 9, 10],
          ['foe3', dummy(), 10, 10],
        ]
      );
      return cast(battle, spell, { at: aim }).flatMap((beat) => (beat.is === 'save' ? [beat.roll.mode] : []));
    };
    expect(modes('5.1', 'sunbeam', cell(15, 10))).toEqual(['disadvantage', 'disadvantage', 'plain']);
    expect(modes('5.2.1', 'sunbeam', cell(15, 10))).toEqual(['plain', 'plain', 'plain']);
    expect(modes('5.1', 'sunburst', cell(9, 14))).toEqual(['plain', 'disadvantage', 'disadvantage', 'plain']);
    expect(modes('5.2.1', 'sunburst', cell(9, 14))).toEqual(['plain', 'plain', 'plain', 'plain']);
    const beam = fight('5.1', [5, 10], [['foe', dummy({ tags: ['shapechanger'] }), 12, 12]]);
    cast(beam, 'moonbeam', { at: cell(12, 12) });
    const started = beginTurn(beam, fighterIn(beam, 'foe'), rolls());
    expect(started.flatMap((beat) => (beat.is === 'save' ? [beat.roll.mode] : []))).toEqual(['disadvantage']);
  });

  it('burst at a point within reach, blinding those who fail until a save at the end of a turn, and ending any darkness', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const battle = fight(
        edition,
        [3, 3],
        [
          ['foe', dummy({ hp: 200 }), 20, 20],
          ['d', wizard(), 22, 2],
        ]
      );
      cast(battle, 'darkness', { at: cell(18, 4) }, { who: 'd', level: 9 });
      const beats = cast(battle, 'sunburst', { at: cell(16, 16) });
      expect(savers(beats)).toEqual(['c', 'foe']);
      expect(quenched(beats)).toEqual([{ is: 'quench', who: 'd', spell: 'darkness', by: 'sunburst' }]);
      expect(fighterIn(battle, 'foe').effects).toContainEqual(
        expect.objectContaining({ condition: 'blinded', until: 'minute', save: { ability: 'con', dc: 15 } })
      );
    }
  });
});

const WIDE = 40;
const spot = (col: number, row: number) => row * WIDE + col;

/**
 * A fight on a long strip of open ground of a caster at a place, another beside it, and a foe far off, for lights put
 * up far away.
 */
function strip(edition: RulesEdition, at: readonly [number, number]): Battle {
  return battleOf(
    [
      ['a', wizard(), at[0], at[1]],
      ['c', wizard(), at[0], at[1] + 1],
      ['foe', dummy(), 39, 9],
    ],
    {
      edition,
      ground: openGround(WIDE, 10),
    }
  );
}

/** The bonus action a caster has to move the dancing lights it put up. */
function moveOf(battle: Battle): ReturnType<typeof usesOf>[number] {
  const use = usesOf(battle, fighterIn(battle, 'a'), 'bonus').find((one) => one.action.kind === 'shift');
  if (!use) throw new Error('no move');
  return use;
}

describe('dancing lights', () => {
  for (const edition of ['5.1', '5.2.1'] as const) {
    it(`puts up four lights within range, each near another, each shedding dim light alone (${edition})`, () => {
      const battle = strip(edition, [2, 5]);
      const four = [spot(6, 5), spot(10, 5), spot(14, 5), spot(18, 5)];
      cast(battle, 'dancing-lights', { points: four });
      const [lights] = left(battle, 'dancing-lights');
      expect([lights.points, lights.centre, lights.cells, lights.held]).toEqual([four, spot(6, 5), undefined, true]);
      const lit = [spot(20, 5), spot(21, 5), spot(18, 7), spot(18, 8)].map((at) => isLitBySpell(battle, at));
      expect(lit).toEqual([true, false, true, false]);
      expect(litBy(battle, glow(battle, lights), true)).toEqual([]);
      expect(shinesOn(battle, glow(battle, lights), spot(6, 5), true)).toBe(false);
      expect(usesOf(battle, fighterIn(battle, 'a'), 'action').some((one) => one.action.kind === 'shift')).toBe(false);
    });
  }

  it('puts up one light at the cell it is aimed at, and the lights only where each of them may be', () => {
    const battle = strip('5.2.1', [2, 5]);
    for (const row of [6, 7, 8, 9]) battle.ground.cells[spot(4, row)] = GROUND.solid | GROUND.opaque;
    battle.ground.cells[spot(20, 8)] = GROUND.solid | GROUND.opaque;
    const nowhere: number[][] = [
      [],
      [spot(6, 5), spot(11, 5)],
      [spot(6, 5), spot(10, 5), spot(20, 5)],
      [spot(6, 5), spot(10, 5), spot(14, 5), spot(18, 5), spot(22, 5)],
      [spot(27, 5)],
      [spot(20, 8)],
      [spot(6, 8)],
      [spot(6, 5), spot(6, 5)],
      [spot(-1, 0)],
      [WIDE * 10],
    ];
    const put = nowhere.map((points) => {
      cast(battle, 'dancing-lights', { points });
      return left(battle, 'dancing-lights').length;
    });
    expect(put).toEqual(nowhere.map(() => 0));
    const dancing = battle.spellOf('dancing-lights');
    if (!dancing) throw new Error('no dancing lights');
    const fits = [[spot(26, 5)], [spot(27, 5)]].map((points) =>
      placesFit(battle, fighterIn(battle, 'a'), dancing, 0, points)
    );
    expect(fits).toEqual([true, false]);
    for (const points of [[spot(26, 5)], [spot(6, 5), spot(10, 5), spot(14, 5), spot(14, 1)]]) {
      cast(battle, 'dancing-lights', { points });
      expect(left(battle, 'dancing-lights').map((one) => one.points)).toEqual([points]);
    }
    cast(battle, 'dancing-lights', { at: spot(26, 5) });
    expect(left(battle, 'dancing-lights').map(({ points }) => points)).toEqual([[spot(26, 5)]]);
    const pairs = [spot(6, 5), spot(10, 5), spot(20, 2), spot(24, 2)];
    cast(battle, 'dancing-lights', { points: pairs });
    expect(left(battle, 'dancing-lights').map(({ points }) => points)).toEqual([pairs]);
  });

  it('moves the lights together with a bonus action, up to sixty feet to a spot within range, keeping all on the board', () => {
    const battle = strip('5.1', [2, 5]);
    battle.ground.cells[spot(24, 9)] = GROUND.solid | GROUND.opaque;
    cast(battle, 'dancing-lights', { points: [spot(20, 5), spot(20, 9)] });
    const [lights] = left(battle, 'dancing-lights');
    const reach = shiftReachOf(battle, lights).cells;
    const tried = [
      spot(26, 5),
      spot(27, 5),
      spot(8, 5),
      spot(7, 5),
      spot(21, 5),
      spot(21, 6),
      spot(23, 5),
      spot(24, 5),
    ];
    expect(tried.map((at) => reach.includes(at))).toEqual([true, false, true, false, true, false, true, false]);
    const key = 'bonus/standing/dancing-lights/as-one';
    const taken = [spot(8, 1), spot(7, 1)].map((at) => takenBy(battle, fighterIn(battle, 'a'), key, at));
    expect(taken).toEqual([{ cells: [spot(8, 1), spot(8, 5)], caught: [] }, null]);
    expect(perform(battle, fighterIn(battle, 'a'), moveOf(battle), { at: spot(7, 1) }, rolls())).toEqual([]);
    expect(lights.points).toEqual([spot(20, 5), spot(20, 9)]);
    fighterIn(battle, 'a').spent = freshTurn();
    const moved = perform(battle, fighterIn(battle, 'a'), moveOf(battle), { at: spot(8, 1) }, rolls());
    expect(moved).toContainEqual({ is: 'shift', who: 'a', spell: 'dancing-lights', feet: 60 });
    expect([lights.points, lights.centre]).toEqual([[spot(8, 1), spot(8, 5)], spot(8, 1)]);
  });

  it('has the lights moved beyond range go out, and those left behind as their caster goes, the spell ending with the last', () => {
    const battle = strip('5.2.1', [2, 5]);
    cast(battle, 'dancing-lights', { points: [spot(20, 5), spot(24, 5)] });
    const caster = fighterIn(battle, 'a');
    const [lights] = left(battle, 'dancing-lights');
    const moved = perform(battle, caster, moveOf(battle), { at: spot(26, 5) }, rolls());
    expect(moved).toContainEqual({ is: 'shift', who: 'a', spell: 'dancing-lights', feet: 30 });
    expect(moved).toContainEqual({ is: 'wink', who: 'a', spell: 'dancing-lights', out: 1 });
    expect([lights.points, lights.centre]).toEqual([[spot(26, 5)], spot(26, 5)]);
    cast(battle, 'dancing-lights', { points: [spot(25, 5), spot(21, 5)] });
    const [again] = left(battle, 'dancing-lights');
    const near = walk(battle, caster, [spot(2, 5), spot(1, 5)], 30, rolls());
    expect(near.filter((beat) => beat.is === 'wink' || beat.is === 'fade')).toEqual([]);
    const far = walk(battle, caster, [spot(1, 5), spot(0, 5)], 30, rolls());
    expect(far).toContainEqual({ is: 'wink', who: 'a', spell: 'dancing-lights', out: 1 });
    expect([again.points, again.centre]).toEqual([[spot(21, 5)], spot(21, 5)]);
    caster.gone = true;
    expect(beginTurn(battle, fighterIn(battle, 'foe'), rolls())).toContainEqual({
      is: 'fade',
      who: 'a',
      spell: 'dancing-lights',
    });
    expect(left(battle, 'dancing-lights')).toEqual([]);
  });

  it('has the lights go out where their caster is no more in the fight', () => {
    const battle = strip('5.1', [2, 5]);
    cast(battle, 'dancing-lights', { points: [spot(6, 5)] });
    battle.fighters = battle.fighters.filter((one) => one.id !== 'a');
    expect(beginTurn(battle, fighterIn(battle, 'foe'), rolls())).toContainEqual({
      is: 'fade',
      who: 'a',
      spell: 'dancing-lights',
    });
    expect(left(battle, 'dancing-lights')).toEqual([]);
  });

  it('is ended where a darkness overlaps where one of its lights sheds light', () => {
    const battle = strip('5.1', [2, 5]);
    cast(battle, 'dancing-lights', { points: [spot(10, 5), spot(14, 5)] });
    const beats = cast(battle, 'darkness', { at: spot(14, 8) }, { who: 'c' });
    expect(quenched(beats)).toEqual([{ is: 'quench', who: 'a', spell: 'dancing-lights', by: 'darkness' }]);
    expect(left(battle, 'dancing-lights')).toEqual([]);
  });
});

const NEAR = { far: false, long: false };

/** One who smites with a club, and the spells it smites with. */
function smiter(): Creature {
  const spells: SpellsAction['spells'] = [
    { spell: 'branding-smite', slot: 2 },
    { spell: 'shining-smite', slot: 2 },
  ];
  const club = dummy().actions?.[0];
  if (club?.kind !== 'attack') throw new Error('no club');
  return dummy({
    hp: 100,
    actions: [
      { ...club, weapon: true },
      { kind: 'spells', name: 'Spellcasting', text: '', dc: 13, bonus: 5, spells, slots: { 2: 2 } },
    ],
  });
}

/** Has one strike another with its club, hitting it. */
function clubbed(battle: Battle, who: string, target: string): Beat[] {
  const striker = fighterIn(battle, who);
  const club = striker.creature.actions?.[0];
  if (club?.kind !== 'attack') throw new Error('no club');
  return strike(battle, striker, club, fighterIn(battle, target), rolls([18, 20], [3, 6]), {});
}

/** A foe with many hit points that sees in the dark, so that its sight makes no blow at it better. */
const SEEING = dummy({ hp: 200, senses: { darkvision: 60 } });

const invisible = (battle: Battle, who: string): void =>
  void fighterIn(battle, who).effects.push({ name: 'invisibility', from: who, condition: 'invisible' });

describe('light shed by creatures', () => {
  for (const edition of ['5.1', '5.2.1'] as const) {
    it(`has faerie fire outline those who fail, seen though invisible, struck with advantage by who sees them (${edition})`, () => {
      const others = [
        ['foe', SEEING, 12, 10],
        ['foe2', SEEING, 13, 10],
        ['b', dummy(), 11, 10],
      ] as const;
      const battle = fight(edition, [5, 10], others);
      darken(battle);
      invisible(battle, 'foe');
      const foe = fighterIn(battle, 'foe');
      const b = fighterIn(battle, 'b');
      expect(canSee(battle, b, foe)).toBe(false);
      cast(battle, 'faerie-fire', { at: cell(12, 10) }, { draw: rolls([1, 20], [1, 20]) });
      expect(fighterIn(battle, 'foe2').effects.some((one) => one.name === 'faerie-fire')).toBe(true);
      expect(foe.effects).toContainEqual(
        expect.objectContaining({
          name: 'faerie-fire',
          boon: { easyToHit: 'seen', outlined: true, sheds: { bright: 0, dim: 10 } },
        })
      );
      const lit = [cell(12, 10), cell(14, 10), cell(16, 10)].map((at) => isLitBySpell(battle, at));
      expect(lit).toEqual([true, true, false]);
      expect([canSee(battle, b, foe), modeOfBlow(battle, b, foe, NEAR)]).toEqual([true, 'advantage']);
      b.effects.push({ name: 'blindness', from: 'c', condition: 'blinded' });
      expect(modeOfBlow(battle, b, foe, NEAR)).toBe('disadvantage');
      const beats = cast(battle, 'darkness', { at: cell(12, 13) }, { who: 'c' });
      expect(quenched(beats)).toEqual([{ is: 'quench', who: 'a', spell: 'faerie-fire', by: 'darkness' }]);
      expect([foe.effects.some((one) => one.name === 'faerie-fire'), fighterIn(battle, 'a').holding]).toEqual([
        false,
        undefined,
      ]);
    });
  }

  it('lights magical darkness with what a creature sheds that the darkness does not end, being of a higher level or no spell', () => {
    const others = [
      ['foe', SEEING, 12, 10],
      ['b', dummy(), 11, 10],
    ] as const;
    const battle = fight('5.2.1', [5, 10], others);
    const foe = fighterIn(battle, 'foe');
    const b = fighterIn(battle, 'b');
    cast(battle, 'faerie-fire', { at: cell(12, 10) }, { level: 3, draw: rolls([1, 20]) });
    const beats = cast(battle, 'darkness', { at: cell(12, 13) }, { who: 'c' });
    expect(quenched(beats)).toEqual([]);
    expect(canSee(battle, b, foe)).toBe(true);
    stopHolding(battle, fighterIn(battle, 'a'));
    expect(canSee(battle, b, foe)).toBe(false);
    foe.effects.push({ name: 'holy-nimbus', from: 'foe', boon: { sheds: { bright: 30, dim: 30 } } });
    expect(canSee(battle, b, foe)).toBe(true);
    cast(battle, 'darkness', { at: cell(12, 13) }, { who: 'c' });
    expect(foe.effects.some((one) => one.name === 'holy-nimbus')).toBe(true);
  });

  it('has a starry wisp light whom it hits till its caster’s next turn ends, put out with all it laid by darkness', () => {
    const battle = fight('5.2.1', [5, 10], [['foe', dummy({ hp: 200 }), 12, 10]]);
    darken(battle);
    invisible(battle, 'foe');
    cast(battle, 'starry-wisp', { targets: ['foe'] }, { draw: rolls([18, 20], [4, 8]) });
    const foe = fighterIn(battle, 'foe');
    expect(foe.effects).toContainEqual(
      expect.objectContaining({
        name: 'starry-wisp',
        until: 'sourceEnd',
        boon: { outlined: true, sheds: { bright: 0, dim: 10 }, until: 'sourceEnd' },
      })
    );
    expect([isLitBySpell(battle, cell(14, 10)), isLitBySpell(battle, cell(15, 10))]).toEqual([true, false]);
    foe.gone = true;
    expect(isLitBySpell(battle, cell(14, 10))).toBe(false);
    foe.gone = undefined;
    const beats = cast(battle, 'darkness', { at: cell(12, 13) }, { who: 'c' });
    expect(quenched(beats)).toEqual([{ is: 'quench', who: 'a', spell: 'starry-wisp', by: 'darkness' }]);
    expect(foe.effects.filter((one) => one.name === 'starry-wisp')).toEqual([]);
  });

  it('tells a light as still there only while what it was left as or laid on the creature stays', () => {
    const battle = fight('5.2.1', [5, 10], [['foe', dummy({ hp: 200 }), 12, 10]]);
    cast(battle, 'starry-wisp', { targets: ['foe'] }, { draw: rolls([18, 20], [4, 8]) });
    cast(battle, 'continual-flame', { targets: ['c'] }, { who: 'c', way: 'held' });
    const [flame, wisp] = glowsOf(battle);
    expect([flame?.spell, wisp?.spell]).toEqual(['continual-flame', 'starry-wisp']);
    if (!flame || !wisp) return;
    expect([glowsStill(battle, flame), glowsStill(battle, wisp)]).toEqual([true, true]);
    battle.standing = [];
    fighterIn(battle, 'foe').effects = [];
    expect([glowsStill(battle, flame), glowsStill(battle, wisp)]).toEqual([false, false]);
  });

  it('has the guiding bolt of the older book glitter on whom it hits, the light staying as the advantage is used', () => {
    const others = [
      ['foe', SEEING, 12, 10],
      ['b', { ...dummy(), senses: { darkvision: 60 } }, 11, 10],
    ] as const;
    for (const edition of ['5.1', '5.2.1'] as const) {
      const battle = fight(edition, [5, 10], others);
      darken(battle);
      cast(battle, 'guiding-bolt', { targets: ['foe'] }, { draw: rolls([18, 20]) });
      const foe = fighterIn(battle, 'foe');
      const b = fighterIn(battle, 'b');
      const glitters = [isLitBySpell(battle, cell(12, 10)), isLitBySpell(battle, cell(11, 10))];
      expect(glitters).toEqual(edition === '5.1' ? [true, false] : [false, false]);
      expect(modeOfBlow(battle, b, foe, NEAR)).toBe('advantage');
      clubbed(battle, 'b', 'foe');
      expect(modeOfBlow(battle, b, foe, NEAR)).toBe('plain');
      expect(isLitBySpell(battle, cell(12, 10))).toBe(edition === '5.1');
    }
  });

  it('has the smites light whom they hit for as long as the spell lasts', () => {
    for (const [edition, spell] of [
      ['5.1', 'branding-smite'],
      ['5.2.1', 'shining-smite'],
    ] as const) {
      const battle = battleOf(
        [
          ['p', smiter(), 5, 5],
          ['foe', SEEING, 6, 5],
          ['b', dummy(), 4, 5],
        ],
        { edition, ground: openGround(COLS, COLS) }
      );
      darken(battle);
      invisible(battle, 'foe');
      if (edition === '5.1') cast(battle, spell, {}, { who: 'p' });
      battle.turn = 'p';
      clubbed(battle, 'p', 'foe');
      if (edition === '5.2.1') cast(battle, spell, {}, { who: 'p', fresh: false });
      const foe = fighterIn(battle, 'foe');
      const b = fighterIn(battle, 'b');
      const brighter = edition === '5.2.1';
      expect(foe.effects).toContainEqual(
        expect.objectContaining({
          name: spell,
          held: true,
          boon: brighter
            ? { easyToHit: true, outlined: true, sheds: { bright: 5, dim: 0 } }
            : { outlined: true, sheds: { bright: 0, dim: 5 } },
        })
      );
      expect(canSee(battle, b, foe)).toBe(true);
      expect(modeOfBlow(battle, b, foe, NEAR)).toBe(brighter ? 'advantage' : 'plain');
      const smite = glowsOf(battle).find((one) => one.spell === spell);
      if (!smite) throw new Error('no light');
      expect([cell(7, 5), cell(8, 5)].map((at) => shinesOn(battle, smite, at, true))).toEqual([brighter, false]);
      expect([cell(7, 5), cell(8, 5)].map((at) => shinesOn(battle, smite, at))).toEqual([true, false]);
      stopHolding(battle, fighterIn(battle, 'p'));
      expect(foe.effects.some((one) => one.name === spell)).toBe(false);
    }
  });
});

describe('the darkness a darkmantle wraps itself in, and the sight of devils', () => {
  const mantled = (edition: RulesEdition, others: Parameters<typeof fight>[2] = []): Battle =>
    fight(edition, [5, 9], [['foe', rulesShelf(edition).monster('darkmantle'), 10, 10], ...others]);
  const auraOf = (battle: Battle) => {
    const mantle = fighterIn(battle, 'foe');
    return usesOf(battle, mantle, 'action').find((one) => one.cast?.spell.id === 'darkness-aura');
  };
  const wrap = (battle: Battle): Beat[] => {
    const mantle = fighterIn(battle, 'foe');
    mantle.spent = freshTurn();
    battle.turn = 'foe';
    const use = auraOf(battle);
    if (!use) throw new Error('no darkness aura');
    return perform(battle, mantle, use, {}, rolls());
  };

  it.each(['5.1', '5.2.1'] as const)(
    'has a darkmantle wrap itself in darkness once a day, going about with it, seen through by devils alone, %s',
    (edition) => {
      const battle = mantled(edition, [
        ['eyes', dummy({ senses: { darkvision: 120 } }), 4, 10],
        ['devil', rulesShelf(edition).monster('barbed-devil'), 4, 11],
      ]);
      const [mantle, eyes, devil] = ['foe', 'eyes', 'devil'].map((id) => fighterIn(battle, id));
      expect(devil.creature.senses).toEqual({ darkvision: 120, darkSight: 120 });
      wrap(battle);
      const [aura] = left(battle, 'darkness-aura');
      expect([aura.carried, mantle.holding, auraOf(battle)]).toEqual(['foe', 'darkness-aura', undefined]);
      expect([canSee(battle, eyes, mantle), canSee(battle, devil, mantle), canSee(battle, mantle, eyes)]).toEqual([
        false,
        true,
        true,
      ]);
      devil.at = cell(4, 0);
      expect(canSee(battle, devil, mantle)).toBe(true);
      devil.creature = { ...devil.creature, senses: { darkvision: 120, darkSight: 30 } };
      expect(canSee(battle, devil, mantle)).toBe(false);
      mantle.at = cell(15, 10);
      expect([darkenedBy(battle, aura).includes(cell(18, 10)), darkenedBy(battle, aura).includes(cell(8, 10))]).toEqual(
        [true, false]
      );
    }
  );

  it.each(['5.1', '5.2.1'] as const)(
    'puts out low lights and turns corners by the older book, lets no light in by the newer, and is ended by nothing that ends spells, %s',
    (edition) => {
      const older = edition === '5.1';
      const battle = mantled(edition, [['eyes', dummy(), 4, 10]]);
      battle.ground.cells[cell(10, 12)] = GROUND.solid | GROUND.opaque;
      cast(battle, 'light', { at: cell(4, 11) }, { way: 'laid' });
      const beats = wrap(battle);
      expect(quenched(beats)).toEqual(older ? [{ is: 'quench', who: 'a', spell: 'light', by: 'darkness-aura' }] : []);
      const [aura] = left(battle, 'darkness-aura');
      expect(darkenedBy(battle, aura).includes(cell(10, 13))).toBe(older);
      const [mantle, eyes] = ['foe', 'eyes'].map((id) => fighterIn(battle, id));
      expect(quenched(cast(battle, 'daylight', { at: cell(10, 10) }, { way: 'point' }))).toEqual([]);
      expect([left(battle, 'darkness-aura'), canSee(battle, eyes, mantle)]).toEqual([[aura], older]);
      cast(battle, 'dispel-magic', { targets: [leftIdOf(aura)] });
      expect(left(battle, 'darkness-aura')).toEqual([aura]);
    }
  );

  it('has one taught the sight of devils see in plain darkness as far as in magical', () => {
    const battle = fight(
      '5.2.1',
      [5, 9],
      [
        ['taught', dummy({ senses: { darkvision: 30, darkSight: 120 } }), 4, 10],
        ['plain', dummy({ senses: { darkvision: 30 } }), 4, 11],
        ['foe', dummy(), 14, 10],
      ]
    );
    darken(battle);
    const [taught, plain, foe] = ['taught', 'plain', 'foe'].map((id) => fighterIn(battle, id));
    expect([canSee(battle, taught, foe), canSee(battle, plain, foe)]).toEqual([true, false]);
  });

  it.each(['5.1', '5.2.1'] as const)(
    'has one who sees in magical darkness wrap itself in the darkness it casts, and not put it elsewhere, %s',
    (edition) => {
      const battle = fight(
        edition,
        [5, 9],
        [
          ['foe', dummy(), 10, 10],
          ['foe2', dummy(), 11, 10],
        ]
      );
      const mage = fighterIn(battle, 'a');
      mage.creature = { ...mage.creature, senses: { darkSight: 120 } };
      const worthOf = (way: string): number => {
        const use = usesOf(battle, mage, 'action').find(
          (one) => one.cast?.spell.id === 'darkness' && one.cast.way === way
        );
        return use ? bestAim(battle, mage, use, temperOf(mage)).worth : -1;
      };
      expect(edition === '5.1' ? [worthOf('held') > 0, worthOf('point')] : [worthOf('point'), worthOf('laid')]).toEqual(
        edition === '5.1' ? [true, 0] : [0, 0]
      );
    }
  );

  it('has a darkmantle wrap itself where foes near it cannot see in darkness, less those of its own side in it', () => {
    const battle = mantled('5.2.1', [
      ['foe2', dummy(), 11, 10],
      ['foe3', dummy(), 10, 17],
    ]);
    fighterIn(battle, 'c').at = cell(23, 23);
    const [mantle, mage, friend] = ['foe', 'a', 'foe2'].map((id) => fighterIn(battle, id));
    const looked = () => bestAim(battle, mantle, auraOf(battle)!, temperOf(mantle));
    expect(looked()).toEqual({ worth: 0, aim: {} });
    friend.creature = { ...friend.creature, senses: { blindsight: 10 } };
    expect(looked()).toEqual({ worth: 3, aim: {} });
    mage.creature = { ...mage.creature, senses: { truesight: 60 } };
    expect(looked().worth).toBe(0);
    friend.creature = { ...friend.creature, senses: {} };
    expect(looked().worth).toBe(0);
    mage.creature = { ...mage.creature, senses: {} };
    mantle.creature = { ...mantle.creature, senses: { darkvision: 60 } };
    expect(looked().worth).toBe(0);
  });
});

describe('dispelling light', () => {
  it('names a light by whoever carries it, and ends it', () => {
    const battle = fight(
      '5.2.1',
      [5, 10],
      [
        ['b', dummy(), 5, 11],
        ['e', dummy(), 6, 11],
      ]
    );
    cast(battle, 'continual-flame', { targets: ['b'] }, { way: 'held' });
    cast(battle, 'continual-flame', { targets: ['e'] }, { way: 'held' });
    const [flame, other] = left(battle, 'continual-flame');
    const id = leftIdOf(flame);
    fighterIn(battle, 'b').at = cell(9, 12);
    expect([leftNamed(battle, id), leftNamed(battle, leftIdOf(other))]).toEqual([flame, other]);
    cast(battle, 'dispel-magic', { targets: [id] });
    expect(left(battle, 'continual-flame')).toEqual([other]);
  });
});

describe('those who cannot bear sunlight', () => {
  /** One with many hit points that has what a sunlight trait does. */
  const bearer = (does: TraitName, over: Partial<Creature> = {}): Creature =>
    dummy({ hp: 200, traits: [{ name: 'Sun', text: '', does }], ...over });
  /** A fight with the caster carrying the light of a sunbeam flashed away from all, and those given about it. */
  const sunlit = (edition: RulesEdition, others: Parameters<typeof fight>[2]): Battle => {
    const battle = fight(edition, [5, 10], others);
    cast(battle, 'sunbeam', { at: cell(5, 0) });
    return battle;
  };
  const KINDS = ['attack', 'check', 'save', 'sight'] as const;

  it.each(['5.1', '5.2.1'] as const)(
    'are in sunlight where it reaches any of their space, out of it beyond it or gone, %s',
    (edition) => {
      const battle = sunlit(edition, [
        ['near', dummy(), 8, 10],
        ['far', dummy(), 20, 10],
        ['big', dummy({ size: 'large' }), 17, 10],
      ]);
      const [near, far, big] = ['near', 'far', 'big'].map((id) => fighterIn(battle, id));
      expect(sunOn(battle, near)).toMatchObject({ spell: 'sunbeam', from: 'a' });
      expect([sunOn(battle, far), sunOn(battle, big)?.spell]).toEqual([undefined, 'sunbeam']);
      near.gone = true;
      expect(sunOn(battle, near)).toBeUndefined();
    }
  );

  it.each(['5.1', '5.2.1'] as const)(
    'are in the light of daylight as in sunlight by the newer book alone, and kept from it by darkness no light shines into, %s',
    (edition) => {
      const day = fight(edition, [5, 10], [['near', dummy(), 8, 10]]);
      cast(day, 'daylight', { at: cell(9, 10) }, { way: 'point' });
      expect(sunOn(day, fighterIn(day, 'near'))?.spell).toBe(edition === '5.1' ? undefined : 'daylight');
      const dark = sunlit(edition, [['mantle', rulesShelf(edition).monster('darkmantle'), 9, 10]]);
      const mantle = fighterIn(dark, 'mantle');
      [mantle.spent, dark.turn] = [freshTurn(), 'mantle'];
      const wrap = usesOf(dark, mantle, 'action').find((one) => one.cast?.spell.id === 'darkness-aura');
      perform(dark, mantle, wrap!, {}, rolls());
      expect(sunOn(dark, mantle)?.spell).toBe(edition === '5.1' ? 'sunbeam' : undefined);
    }
  );

  it.each([
    ['5.1', 'sunlightSensitivity', [true, false, false, true]],
    ['5.2.1', 'sunlightSensitivity', [true, true, false, true]],
    ['5.1', 'sunlightWeakness', [true, true, true, true]],
    ['5.2.1', 'sunlightWeakness', [true, true, true, true]],
    ['5.1', 'sunlightHypersensitivity', [true, true, false, true]],
    ['5.2.1', 'sunlightHypersensitivity', [true, true, false, true]],
  ] as const)('have the rolls %s %s makes worse made worse in sunlight alone', (edition, does, worse) => {
    const battle = sunlit(edition, [
      ['near', bearer(does), 8, 10],
      ['far', bearer(does), 20, 10],
    ]);
    const kinds = (id: string) => KINDS.map((kind) => isLightWorse(battle, fighterIn(battle, id), kind));
    expect(kinds('near')).toEqual(worse);
    expect(kinds('far')).toEqual([false, false, false, false]);
    expect(kinds('a')).toEqual([false, false, false, false]);
  });

  it('has the shadow strike, save, and check at a disadvantage in sunlight, and as it would out of it', () => {
    const battle = sunlit('5.2.1', [
      ['shade', bearer('sunlightWeakness'), 8, 10],
      ['foe', dummy({ hp: 200 }), 9, 10],
    ]);
    const [shade, foe] = ['shade', 'foe'].map((id) => fighterIn(battle, id));
    const modes = () => [
      modeOfBlow(battle, shade, foe, NEAR),
      saveOddsOf(battle, shade, 'dex', { name: 'test', by: undefined }).mode,
      checkModeOf(battle, shade, 'str'),
    ];
    expect(modes()).toEqual(['disadvantage', 'disadvantage', 'disadvantage']);
    [shade.at, foe.at] = [cell(20, 10), cell(21, 10)];
    expect(modes()).toEqual(['plain', 'plain', 'plain']);
  });

  it('has sunlight dull the eyes of one sensitive to it by the older book, and its checks too by the newer', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const battle = sunlit(edition, [
        ['drow', bearer('sunlightSensitivity', { passivePerception: 12 }), 8, 10],
        ['foe', dummy(), 9, 12],
      ]);
      const [drow, foe] = ['drow', 'foe'].map((id) => fighterIn(battle, id));
      foe.hidden = 9;
      expect([checkModeOf(battle, drow, 'str'), lookModeOf(battle, drow), canSee(battle, drow, foe)]).toEqual([
        edition === '5.1' ? 'plain' : 'disadvantage',
        'disadvantage',
        false,
      ]);
      [drow.at, foe.at] = [cell(20, 10), cell(21, 12)];
      expect([lookModeOf(battle, drow), canSee(battle, drow, foe)]).toEqual(['plain', true]);
    }
  });

  it.each(['5.1', '5.2.1'] as const)(
    'has a vampire burn as its turn begins in sunlight, regenerating by the older book neither then nor on its turn after, %s',
    (edition) => {
      const shelf = rulesShelf(edition);
      const burns = { does: 'sunlightHypersensitivity', hit: { damage: [{ dice: '20', type: 'radiant' }] } };
      for (const id of ['vampire', 'vampire-spawn']) {
        const { traits } = shelf.monster(id);
        expect(traits).toContainEqual(expect.objectContaining(burns));
        expect(traits?.filter((one) => one.does === 'regeneration').map(({ stoppedIn }) => stoppedIn)).toEqual(
          edition === '5.1' ? [['sunlight', 'runningWater']] : []
        );
      }
      expect(shelf.monster('shadow').traits).toContainEqual(expect.objectContaining({ does: 'sunlightWeakness' }));
      const battle = sunlit(edition, [['foe', shelf.monster('vampire'), 8, 10]]);
      const vampire = fighterIn(battle, 'foe');
      vampire.hp -= 50;
      const hp = vampire.hp;
      const burnt = beginTurn(battle, vampire, rolls());
      expect(burnt.filter((beat) => beat.is === 'hurt')).toEqual([
        expect.objectContaining({ who: 'foe', by: 'a', amount: 20 }),
      ]);
      expect(vampire.hp).toBe(hp - 20);
      vampire.at = cell(20, 10);
      beginTurn(battle, vampire, rolls());
      expect(vampire.hp).toBe(hp - 20);
      beginTurn(battle, vampire, rolls());
      expect(vampire.hp).toBe(edition === '5.1' ? hp : hp - 20);
    }
  );

  it('has a vampire of the older book close its wounds out of sunlight alone', () => {
    const battle = sunlit('5.1', [['foe', rulesShelf('5.1').monster('vampire'), 20, 10]]);
    const vampire = fighterIn(battle, 'foe');
    vampire.hp -= 50;
    const hp = vampire.hp;
    beginTurn(battle, vampire, rolls());
    expect(vampire.hp).toBe(hp + 20);
    vampire.at = cell(8, 10);
    vampire.hurtBy = undefined;
    beginTurn(battle, vampire, rolls());
    expect(vampire.hp).toBe(hp);
  });
});
