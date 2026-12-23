import type { Battle, StandingSpell, StandingWall } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import type { RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import {
  BAND_OF,
  colourOfSpell,
  type SpellSeen,
  spellSeen,
  spellsSeen,
  stuffOfWall,
} from '@axe/domain/rules5e/standing-looks';
import { battleOf, dummy, fighterIn, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 24;
const cell = (col: number, row: number): number => row * COLS + col;
const LINE = [cell(3, 5), cell(4, 5), cell(5, 5), cell(6, 5)];
const PATCH = [cell(9, 9), cell(10, 9), cell(9, 10), cell(10, 10)];

const spellOf = (id: string, edition: RulesEdition = '5.2.1'): Spell => rulesShelf(edition).spellOf(id)!;

/** What a spell left, cast by `from`, with whatever of it is told. */
const left = (spell: string, over: Partial<StandingSpell> = {}): StandingSpell => ({
  spell,
  from: 'a',
  level: 5,
  dc: 15,
  bonus: 7,
  plus: 4,
  turns: 9,
  ...over,
});

/** The wall of a spell run over some cells. */
const raised = (spell: Spell, cells = LINE, over: Partial<StandingWall> = {}): StandingWall => ({
  key: 1,
  cells,
  form: spell.wall!.form,
  high: spell.wall!.high,
  ...over,
});

/** A board with somebody of the party, a friend of theirs, and a foe, and what spells left on it. */
function boardOf(standing: StandingSpell[], edition: RulesEdition = '5.2.1'): Battle {
  const battle = battleOf(
    [
      ['a', dummy(), 1, 1],
      ['c', dummy(), 1, 3],
      ['foe-b', dummy(), 20, 20],
    ],
    { edition, ground: openGround(COLS, COLS) }
  );
  battle.standing = standing;
  return battle;
}
const seenOf = (standing: StandingSpell, edition?: RulesEdition): SpellSeen | null =>
  spellSeen(boardOf([standing], edition), standing);

describe('stuffOfWall', () => {
  it.each([
    ['wall-of-fire', 'flame'],
    ['wall-of-ice', 'ice'],
    ['wall-of-stone', 'stone'],
    ['wall-of-thorns', 'thorns'],
    ['blade-barrier', 'blades'],
    ['wall-of-force', 'force'],
    ['wind-wall', 'wind'],
    ['prismatic-wall', 'prism'],
    ['gate', 'gate'],
  ])('makes %s of %s in either edition', (id, stuff) => {
    expect(stuffOfWall(spellOf(id))).toBe(stuff);
    expect(stuffOfWall(spellOf(id, '5.1'))).toBe(stuff);
  });

  it('makes a wall no spell raises of what it harms by', () => {
    expect(stuffOfWall(spellOf('ice-devil-wall', '5.1'))).toBe('ice');
  });
});

describe('colourOfSpell', () => {
  it('tells a spell by its own stuff, by its harm, and otherwise by its school', () => {
    expect(colourOfSpell(spellOf('moonbeam'))).toBe('#dfe7f7');
    expect(colourOfSpell(spellOf('flaming-sphere'))).toBe('#ff8a2b');
    expect(colourOfSpell(spellOf('cloudkill'))).toBe('#74b84c');
    expect(colourOfSpell(spellOf('globe-of-invulnerability'))).toBe('#6db3ff');
  });

  it('tells fog, darkness, light, webs and ice for what they are', () => {
    const [fog, dark, light, webs, ice] = ['fog-cloud', 'darkness', 'daylight', 'web', 'sleet-storm'].map((id) =>
      colourOfSpell(spellOf(id))
    );
    expect(fog).toBe('#b7bdc6');
    expect(dark).toBe('#15121f');
    expect(light).toBe('#fff0bd');
    expect(webs).toBe('#ebebe2');
    expect(ice).toBe('#9ed7ff');
  });
});

describe('spellSeen', () => {
  it('sees a wall standing on what is not broken of it, with its burning side beside it', () => {
    const fire = spellOf('wall-of-fire');
    const side = LINE.map((at) => at + COLS);
    const seen = seenOf(left('wall-of-fire', { cells: LINE, wall: raised(fire, LINE, { side }) }))!;
    expect(seen.walls).toEqual([{ stuff: 'flame', as: 'sheet', run: LINE, on: LINE, feet: 20 }]);
    const band = seen.floors.find(({ edge }) => edge === 'broken')!;
    expect([...band.cells].sort()).toEqual([...side].sort());
    expect(band.opacity).toBeLessThan(seen.floors[0].opacity);
    expect(seen.cells).toEqual(expect.arrayContaining([...LINE, ...side]));
  });

  it('leaves out of a wall what is broken of it, and tells what is left to break of the rest', () => {
    const ice = spellOf('wall-of-ice');
    const sections = [
      { cells: LINE.slice(0, 2), hp: 0 },
      { cells: LINE.slice(2), hp: 11 },
    ];
    const seen = seenOf(left('wall-of-ice', { cells: LINE.slice(0, 2), wall: raised(ice, LINE, { sections }) }))!;
    expect(seen.walls[0].on).toEqual(LINE.slice(2));
    expect(seen.breaks).toEqual([{ cells: LINE.slice(2), hp: 11, most: 30 }]);
    expect(seen.floors.find(({ edge }) => edge === 'whole')?.cells).toEqual(LINE.slice(0, 2));
  });

  it('closes a dome over, and lays a wall that lies flat as a slab', () => {
    const force = spellOf('wall-of-force');
    const dome = seenOf(left('wall-of-force', { cells: [], wall: raised(force, LINE, { form: 'dome' }) }))!;
    expect(dome.walls[0]).toMatchObject({ as: 'dome', stuff: 'force' });
    const globe = seenOf(left('wall-of-force', { cells: [], wall: raised(force, LINE, { form: 'globe' }) }))!;
    expect(globe.walls[0]).toMatchObject({ as: 'dome', stuff: 'force' });
    const flat = seenOf(left('wall-of-force', { cells: [], wall: raised(force, LINE, { flat: true }) }))!;
    expect(flat.walls[0].as).toBe('slab');
    expect(flat.walls[0].feet).toBeLessThan(1);
  });

  it.each(['5.1', '5.2.1'] as const)('closes a hut by %s over all it is on', (edition) => {
    const { walls, floors } = seenOf(left('tiny-hut', { cells: PATCH, centre: PATCH[0] }), edition)!;
    expect(walls).toEqual([{ stuff: 'force', as: 'dome', run: PATCH, on: PATCH, feet: 10 }]);
    expect(floors.map(({ cells }) => cells)).toEqual([PATCH]);
  });

  it('draws the layers a prismatic wall has left, the outermost gone first', () => {
    const prism = spellOf('prismatic-wall');
    const seen = seenOf(left('prismatic-wall', { cells: LINE, wall: raised(prism, LINE, { broken: 2 }) }))!;
    expect(seen.walls[0].bands).toEqual(
      (['yellow', 'green', 'blue', 'indigo', 'violet'] as const).map((colour) => BAND_OF[colour])
    );
  });

  it('draws no wall higher than hides the board behind it', () => {
    const prism = spellOf('prismatic-wall');
    expect(prism.wall!.high).toBe(30);
    expect(seenOf(left('prismatic-wall', { cells: LINE, wall: raised(prism) }))!.walls[0].feet).toBe(20);
  });

  it('shuts a square in with force on every side but where that is gone', () => {
    const seen = seenOf(left('forcecage', { shell: { at: PATCH[0], span: 2, gaps: [PATCH[3]] } }))!;
    expect(seen.walls).toEqual([{ stuff: 'force', as: 'block', run: PATCH, on: PATCH.slice(0, 3), feet: 10 }]);
    const about = seenOf(left('resilient-sphere', { shell: { at: PATCH[0], span: 1, whom: 'c', up: 10 } }))!;
    expect(about.walls[0]).toMatchObject({ as: 'dome', up: 10 });
  });

  it('hangs a globe of force all round what it shuts in, up in the air', () => {
    const seen = seenOf(left('wall-of-force', { way: 'globe', shell: { at: PATCH[0], span: 2, up: 15 } }))!;
    expect(seen.walls).toEqual([{ stuff: 'force', as: 'globe', run: PATCH, on: PATCH, feet: 10, up: 15 }]);
  });

  it('frames the space of what fills it, under its picture', () => {
    const seen = seenOf(
      left('guardian-of-faith', { cells: PATCH, centre: PATCH[0], fills: { at: PATCH[0], span: 2 } })
    )!;
    expect(seen.signs).toEqual([{ sign: 'shield', at: PATCH[0], span: 2, colour: '#f2c14e', framed: true }]);
  });

  it('pictures a weapon where it hovers, a hand over its space and each light put up', () => {
    expect(seenOf(left('spiritual-weapon', { at: PATCH[0] }))!.signs).toMatchObject([{ sign: 'sword', at: PATCH[0] }]);
    const hand = seenOf(left('arcane-hand', { at: PATCH[0], hand: { hp: 7 } }))!;
    expect(hand.signs).toMatchObject([{ sign: 'hand', at: PATCH[0], span: 2 }]);
    expect(hand.breaks).toEqual([{ cells: PATCH, hp: 7, most: dummy().hp }]);
    const lights = seenOf(left('dancing-lights', { cells: PATCH, centre: PATCH[0], points: PATCH.slice(0, 3) }))!;
    expect(lights.signs.map(({ sign, at }) => [sign, at])).toEqual(PATCH.slice(0, 3).map((at) => ['spark', at]));
  });

  it('pictures what hangs somewhere to go off later as a spark, over the ground that would be come over', () => {
    const bead = seenOf(left('delayed-blast-fireball', { cells: [], centre: PATCH[0], charge: {} }))!;
    expect(bead.signs).toMatchObject([{ sign: 'spark', at: PATCH[0] }]);
    expect(bead.floors).toMatchObject([{ edge: 'broken', opacity: 0.12 }]);
    expect(bead.floors[0].cells).toContain(cell(9, 6));
    expect(bead.floors[0].cells).not.toContain(cell(9, 15));
    expect(bead.walls).toEqual([]);
  });

  it('pictures a globe set down alone, as nobody knows yet where it is to be thrown', () => {
    const globe = seenOf(left('freezing-sphere', { way: 'globe-kept', cells: [], centre: PATCH[0], charge: {} }))!;
    expect([globe.signs.map(({ sign, at }) => [sign, at]), globe.floors]).toEqual([[['spark', PATCH[0]]], []]);
  });

  it('pictures a globe in somebody’s hand where that one is', () => {
    const globe = left('freezing-sphere', { way: 'globe-kept', cells: [], charge: {}, carried: 'c' });
    const battle = boardOf([globe]);
    const { at } = battle.fighters.find(({ id }) => id === 'c')!;
    expect(spellSeen(battle, globe)?.signs).toMatchObject([{ sign: 'spark', at }]);
  });

  it('tells how high up a wall hangs, and whether it stands as blocks of the table', () => {
    const force = seenOf(left('wall-of-force', { wall: raised(spellOf('wall-of-force'), LINE, { up: 15 }) }))!;
    expect(force.walls).toMatchObject([{ stuff: 'force', up: 15 }]);
    const stone = (over: Partial<StandingWall>) =>
      seenOf(left('wall-of-stone', { wall: raised(spellOf('wall-of-stone'), LINE, over) }))!.walls;
    expect(stone({ built: [0] })).toMatchObject([{ stuff: 'stone', on: LINE, built: true }]);
    expect('built' in stone({})[0]).toBe(false);
  });

  it('lays the water a spell froze over with a sheet of ice, and pictures nothing else of that spell', () => {
    const ice = seenOf(left('freezing-sphere', { cells: PATCH, centre: PATCH[0], ice: true }))!;
    expect(ice.walls).toEqual([{ stuff: 'ice', as: 'slab', run: PATCH, on: PATCH, feet: expect.any(Number) }]);
    expect([ice.signs, ice.floors]).toEqual([[], []]);
  });

  it('sets webs that are on fire alight', () => {
    const alight = [{ cells: PATCH.slice(0, 1), round: 2, turn: 'a' }];
    const seen = seenOf(left('web', { cells: PATCH, centre: PATCH[0], alight }))!;
    expect(seen.floors.map(({ cells, colour }) => [cells, colour])).toEqual([
      [PATCH, '#ebebe2'],
      [PATCH.slice(0, 1), '#ff8a2b'],
    ]);
  });

  it('goes about with whoever it is about', () => {
    const seen = seenOf(left('spirit-guardians'))!;
    expect(seen.floors[0].cells).toContain(cell(2, 1));
    expect(seen.floors[0].cells).not.toContain(cell(15, 15));
  });

  it('shows what hides itself to a side one of whom knows of it, and to that of whoever cast it', () => {
    const thorny = (over: Partial<StandingSpell>) =>
      seenOf(left('spike-growth', { cells: PATCH, centre: PATCH[0], ...over }));
    expect(thorny({ from: 'foe-b' })).toBeNull();
    expect(thorny({ from: 'foe-b', knownTo: ['c'] })?.floors[0].edge).toBe('broken');
    expect(thorny({ from: 'a' })).not.toBeNull();
  });

  it('shows a hound nobody but its caster sees to the side of that one alone', () => {
    const hound = (from: string) => seenOf(left('faithful-hound', { from, cells: PATCH, centre: PATCH[0] }));
    expect(hound('foe-b')).toBeNull();
    expect(hound('a')!.signs[0].sign).toBe('hound');
  });

  it('does not tell the image of something for one to those none of whom has made that out', () => {
    const image = (over: Partial<StandingSpell>) =>
      seenOf(left('major-image', { cells: PATCH, centre: PATCH[0], ...over }));
    const taken = image({ from: 'foe-b' })!;
    const known = image({ from: 'foe-b', madeOut: ['c'] })!;
    expect([taken.passes, known.passes, image({})!.passes]).toEqual([true, undefined, undefined]);
    expect(taken.floors[0].colour).not.toBe(known.floors[0].colour);
  });

  it('shows nothing of what lies nowhere', () => {
    expect(seenOf(left('heat-metal'))).toBeNull();
    expect(seenOf(left('no-such-spell', { cells: PATCH }))).toBeNull();
  });

  it.each(['5.1', '5.2.1'] as const)(
    'gives every spell of %s that leaves an area, a wall or a light something to see',
    (edition) => {
      const { spells } = rulesShelf(edition);
      const lying = spells.filter(
        ({ stays, wall, shell, dark, places, area }) =>
          wall || shell || dark || places || (stays?.as === 'zone' && area)
      );
      expect(lying.length).toBeGreaterThan(35);
      const unseen = lying.filter((spell) => {
        const { wall, shell, places, area, wave, stays } = spell;
        const isAbout = area?.shape === 'emanation' && !stays?.put;
        return !seenOf(
          left(spell.id, {
            level: Math.max(5, spell.level),
            ...(isAbout ? {} : { cells: PATCH, centre: PATCH[0] }),
            ...(wall ? { wall: raised(spell) } : {}),
            ...(shell ? { shell: { at: PATCH[0], span: 2 } } : {}),
            ...(places ? { points: PATCH } : {}),
            ...(wave ? { middle: { x: 9, y: 9 }, toward: { x: 1, y: 0 } } : {}),
          }),
          edition
        );
      });
      expect(unseen.map(({ id }) => id)).toEqual([]);
    }
  );
});

describe('spellsSeen', () => {
  it('tells two of one name apart', () => {
    const fog = left('fog-cloud', { cells: PATCH, centre: PATCH[0] });
    const ids = spellsSeen(boardOf([fog, { ...fog }])).map(({ id }) => id);
    expect(new Set(ids).size).toBe(2);
  });

  it('leaves out what a side sees nothing of', () => {
    const battle = boardOf([left('spike-growth', { from: 'foe-b', cells: PATCH, centre: PATCH[0] })]);
    expect(spellsSeen(battle)).toEqual([]);
    expect(spellsSeen(battle, 'foes')).toHaveLength(1);
    expect(fighterIn(battle, 'foe-b').side).toBe('foes');
  });
});
