import type { Battle, Beat, StandingSpell } from '@axe/domain/rules5e/battle';
import { GROUND, groundIs, openGround } from '@axe/domain/rules5e/battle-ground';
import { strike, strikeThing } from '@axe/domain/rules5e/blows';
import { canSee, hasCondition } from '@axe/domain/rules5e/conditions';
import type { AttackAction, Creature, DamageKind, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { enterWhereMoved, standIn } from '@axe/domain/rules5e/standing-spells';
import { ofSection } from '@axe/domain/rules5e/struck-things';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { breakLayer, layersLeft } from '@axe/domain/rules5e/wall-layers';
import { harmSection, sectionIdOf, sectionIn, sectionsIn } from '@axe/domain/rules5e/wall-sections';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row: number) => row * COLS + col;

/** A fight of one who casts a prismatic wall at the left, and those about it given, by an edition, on so many rows. */
function fight(
  edition: RulesEdition,
  others: readonly (readonly [string, Creature, number, number])[],
  rows = COLS
): Battle {
  const spells: SpellsAction['spells'] = [{ spell: 'prismatic-wall', slot: 9 }];
  const caster = dummy({
    hp: 200,
    actions: [{ kind: 'spells', name: 'Spellcasting', text: '', dc: 13, bonus: 5, spells, slots: { 9: 1 } }],
  });
  return battleOf([['a', caster, 2, 10], ...others], { edition, ground: openGround(COLS, rows) });
}

/** Has the caster raise a prismatic wall down the eighth column, or between other cells, and answers what it left. */
function raise(battle: Battle, points: number[] = [cell(8, 4), cell(8, 16)], by = 'a'): StandingSpell {
  const caster = fighterIn(battle, by);
  const use = usesOf(battle, caster, 'action').find(
    (one) => one.cast?.spell.id === 'prismatic-wall' && one.cast.way === 'straight'
  );
  if (!use) throw new Error('no prismatic wall');
  perform(battle, caster, use, { wall: { points } }, rolls());
  const left = battle.standing.find((one) => one.spell === 'prismatic-wall');
  if (!left) throw new Error('no wall raised');
  return left;
}

/** The saves one was asked, by ability. */
const savesOf = (beats: readonly Beat[], who: string): string[] =>
  beats.flatMap((beat) => (beat.is === 'save' && beat.who === who ? [beat.ability] : []));

/** The kinds of harm one was dealt, in turn. */
const harmTo = (beats: readonly Beat[], who: string): string[] =>
  beats.flatMap((beat) => (beat.is === 'hurt' && beat.who === who ? beat.parts.map((part) => part.type) : []));

const tough = () => dummy({ hp: 2000 });

/** One that makes every dexterity save it is asked. */
const nimble = (over: Partial<Creature> = {}) => dummy({ hp: 5000, saves: [0, 30, 0, 0, 0, 0], ...over });

describe('going through the layers of a prismatic wall', () => {
  it('has one stepping into it make a dexterity save against each layer from red to violet, as each book deals', () => {
    for (const [edition, dice] of [
      ['5.1', 10],
      ['5.2.1', 12],
    ] as const) {
      const battle = fight(edition, [['foe', tough(), 9, 10]]);
      raise(battle);
      const foe = fighterIn(battle, 'foe');
      const beats = walk(battle, foe, [cell(9, 10), cell(8, 10)], 30, rolls());
      expect(savesOf(beats, 'foe')).toEqual(['dex', 'dex', 'dex', 'dex', 'dex', 'dex', 'dex']);
      expect(harmTo(beats, 'foe')).toEqual(['fire', 'acid', 'lightning', 'poison', 'cold']);
      expect(hasCondition(foe, 'restrained')).toBe(true);
      expect(hasCondition(foe, 'blinded')).toBe(true);
      const hurt = beats.flatMap((beat) => (beat.is === 'hurt' && beat.who === 'foe' ? [beat.amount] : []));
      expect(hurt.every((amount) => amount >= dice && amount <= dice * 6)).toBe(true);
    }
  });

  it('deals half of what a layer deals to one that makes its save, and lays nothing on it', () => {
    const battle = fight('5.2.1', [['foe', nimble(), 9, 10]]);
    raise(battle);
    const foe = fighterIn(battle, 'foe');
    const beats = walk(battle, foe, [cell(9, 10), cell(8, 10)], 30, rolls());
    expect(savesOf(beats, 'foe')).toHaveLength(7);
    const hurt = beats.flatMap((beat) => (beat.is === 'hurt' && beat.who === 'foe' ? [beat.amount] : []));
    expect(hurt.every((amount) => amount <= 36)).toBe(true);
    expect(harmTo(beats, 'foe')).toEqual(['fire', 'acid', 'lightning', 'poison', 'cold']);
    expect(hasCondition(foe, 'restrained') || hasCondition(foe, 'blinded')).toBe(false);
  });

  it('asks only of the layers left unbroken', () => {
    const battle = fight('5.2.1', [['foe', tough(), 9, 10]]);
    const left = raise(battle);
    left.wall!.broken = 5;
    expect(layersLeft(battle, left).map(({ colour }) => colour)).toEqual(['indigo', 'violet']);
    const beats = walk(battle, fighterIn(battle, 'foe'), [cell(9, 10), cell(8, 10)], 30, rolls());
    expect(savesOf(beats, 'foe')).toHaveLength(2);
    expect(harmTo(beats, 'foe')).toEqual([]);
  });

  it('lets the caster and its side through unharmed, and a flier over it', () => {
    const battle = fight('5.2.1', [
      ['friend', tough(), 9, 9],
      ['foe', dummy({ hp: 2000, speed: { walk: 30, fly: 30 } }), 9, 11],
    ]);
    raise(battle);
    const friend = walk(battle, fighterIn(battle, 'friend'), [cell(9, 9), cell(8, 9)], 30, rolls());
    expect(savesOf(friend, 'friend')).toEqual([]);
    const flier = walk(battle, fighterIn(battle, 'foe'), [cell(9, 11), cell(8, 11)], 30, rolls());
    expect(savesOf(flier, 'foe')).toEqual([]);
  });

  it('asks again of one that goes in again, and not of one moving on inside it', () => {
    const battle = fight('5.2.1', [['foe', nimble({ speed: { walk: 60 } }), 9, 10]]);
    raise(battle);
    const foe = fighterIn(battle, 'foe');
    const way = [cell(9, 10), cell(8, 10), cell(8, 11), cell(9, 11), cell(8, 11)];
    expect(savesOf(walk(battle, foe, way, 60, rolls()), 'foe')).toHaveLength(14);
  });

  it('has one stepping across a corner of it go through it, though it stops on neither side in it', () => {
    const battle = fight('5.2.1', [['foe', tough(), 9, 10]]);
    raise(battle, [cell(5, 7), cell(11, 13)]);
    const beats = walk(battle, fighterIn(battle, 'foe'), [cell(9, 10), cell(8, 11)], 30, rolls());
    expect(savesOf(beats, 'foe')).toHaveLength(7);
  });

  it('takes one brought down by a layer no further in', () => {
    const spells: SpellsAction['spells'] = [{ spell: 'prismatic-wall', slot: 9 }];
    const casting: SpellsAction = {
      kind: 'spells',
      name: 'Spellcasting',
      text: '',
      dc: 13,
      bonus: 5,
      spells,
      slots: { 9: 1 },
    };
    const battle = battleOf(
      [
        ['foe', dummy({ hp: 200, actions: [casting] }), 2, 10],
        ['b', dummy({ hp: 40 }), 9, 10],
      ],
      { ground: openGround(COLS, COLS) }
    );
    raise(battle, undefined, 'foe');
    const b = fighterIn(battle, 'b');
    const beats = walk(battle, b, [cell(9, 10), cell(8, 10)], 30, rolls());
    expect([b.dead === true, b.hp]).toEqual([false, 0]);
    expect(savesOf(beats, 'b')).toEqual(['dex']);
  });

  it('asks of one pushed into it as of one walking in', () => {
    const battle = fight('5.2.1', [['foe', tough(), 9, 10]]);
    raise(battle);
    const foe = fighterIn(battle, 'foe');
    foe.at = cell(8, 10);
    const pushed: Beat = { is: 'walk', who: 'foe', way: [cell(9, 10), cell(8, 10)], feet: 5, how: 'pushed' };
    expect(savesOf(enterWhereMoved(battle, [pushed], rolls()), 'foe')).toHaveLength(7);
  });
});

describe('reaching into the layers of a prismatic wall', () => {
  const glaive: AttackAction = {
    kind: 'attack',
    name: 'Glaive',
    text: '',
    to: 'melee',
    bonus: 4,
    reach: 10,
    hit: { damage: [{ dice: '1d10+2', type: 'slashing' }] },
  };

  it('has one striking through it from near go through its layers first, and one shooting not', () => {
    const battle = fight('5.2.1', [
      ['b', tough(), 7, 10],
      ['foe', tough(), 9, 10],
    ]);
    raise(battle);
    const [foe, b] = [fighterIn(battle, 'foe'), fighterIn(battle, 'b')];
    const beats = strike(battle, foe, glaive, b, rolls());
    expect(savesOf(beats, 'foe')).toHaveLength(7);
    expect(beats.some((beat) => beat.is === 'attack' && beat.who === 'foe')).toBe(true);
    const bow: AttackAction = { ...glaive, name: 'Shortbow', to: 'ranged', reach: undefined, range: [80, 320] };
    expect(savesOf(strike(battle, foe, bow, b, rolls()), 'foe')).toEqual([]);
  });

  it('has one striking somebody who stands in it go into its layers, and one striking out of it not', () => {
    const battle = fight('5.2.1', [
      ['b', tough(), 7, 10],
      ['foe', tough(), 9, 10],
    ]);
    raise(battle);
    const [foe, b] = [fighterIn(battle, 'foe'), fighterIn(battle, 'b')];
    b.at = cell(8, 10);
    expect(savesOf(strike(battle, foe, { ...glaive, reach: 5 }, b, rolls()), 'foe')).toHaveLength(7);
    const a = fighterIn(battle, 'a');
    [foe.at, a.at] = [cell(8, 12), cell(7, 12)];
    expect(savesOf(strike(battle, foe, { ...glaive, reach: 5 }, a, rolls()), 'foe')).toEqual([]);
  });

  it('lets one brought down in the layers strike no blow', () => {
    const battle = fight('5.2.1', [
      ['b', tough(), 7, 10],
      ['foe', dummy({ hp: 10 }), 9, 10],
    ]);
    raise(battle);
    const beats = strike(battle, fighterIn(battle, 'foe'), glaive, fighterIn(battle, 'b'), rolls());
    expect(savesOf(beats, 'foe')).toHaveLength(1);
    expect(beats.some((beat) => beat.is === 'attack')).toBe(false);
  });
});

describe('the glare and the light of a prismatic wall', () => {
  /** One that makes every constitution save it is asked. */
  const hardy = () => dummy({ hp: 5000, saves: [0, 0, 30, 0, 0, 0] });

  it('has one that sees it make a constitution save as it comes within 20 feet, blinded for a minute on a failed one', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const battle = fight(edition, [['foe', tough(), 14, 10]]);
      raise(battle);
      const foe = fighterIn(battle, 'foe');
      expect(savesOf(walk(battle, foe, [cell(14, 10), cell(13, 10)], 30, rolls()), 'foe')).toEqual([]);
      expect(savesOf(walk(battle, foe, [cell(13, 10), cell(12, 10)], 30, rolls()), 'foe')).toEqual(['con']);
      expect(foe.effects.find((one) => one.condition === 'blinded')).toMatchObject({ until: 'minute', from: 'a' });
    }
  });

  it('asks it once as one comes near, not as it moves on near, and again as it starts its turn there, but up', () => {
    const battle = fight('5.2.1', [['foe', hardy(), 13, 10]]);
    raise(battle);
    const foe = fighterIn(battle, 'foe');
    const way = [cell(13, 10), cell(12, 10), cell(11, 10), cell(11, 11)];
    expect(savesOf(walk(battle, foe, way, 30, rolls()), 'foe')).toEqual(['con']);
    expect(hasCondition(foe, 'blinded')).toBe(false);
    expect(savesOf(standIn(battle, foe, 'start', rolls()), 'foe')).toEqual(['con']);
    expect(savesOf(standIn(battle, foe, 'end', rolls()), 'foe')).toEqual([]);
    foe.hp = 0;
    expect(savesOf(standIn(battle, foe, 'start', rolls()), 'foe')).toEqual([]);
  });

  it('asks it of a flier coming near over the ground, and of none it spares, blinded already, or kept from seeing it', () => {
    const battle = fight('5.2.1', [
      ['friend', tough(), 13, 9],
      ['foe', dummy({ hp: 2000, speed: { walk: 30, fly: 30 } }), 13, 11],
      ['foe2', tough(), 13, 13],
      ['foe3', tough(), 16, 2],
    ]);
    raise(battle);
    expect(
      savesOf(walk(battle, fighterIn(battle, 'friend'), [cell(13, 9), cell(12, 9)], 30, rolls()), 'friend')
    ).toEqual([]);
    expect(savesOf(walk(battle, fighterIn(battle, 'foe'), [cell(13, 11), cell(12, 11)], 30, rolls()), 'foe')).toEqual([
      'con',
    ]);
    const blind = fighterIn(battle, 'foe2');
    blind.effects.push({ name: 'darkness', from: 'a', condition: 'blinded' });
    expect(savesOf(walk(battle, blind, [cell(13, 13), cell(12, 13)], 30, rolls()), 'foe2')).toEqual([]);
    const cells = battle.ground.cells.slice();
    for (let col = 9; col < COLS; col++) cells[cell(col, 3)] |= GROUND.solid | GROUND.opaque;
    battle.ground = { ...battle.ground, cells };
    const behind = fighterIn(battle, 'foe3');
    expect(savesOf(walk(battle, behind, [cell(16, 2), cell(12, 2)], 30, rolls()), 'foe3')).toEqual([]);
  });

  it('lights the dark around it, but past no wall', () => {
    const darkened = (barrier: boolean) => {
      const battle = fight('5.2.1', [['foe', tough(), 5, 10]]);
      const before = canSee(battle, fighterIn(battle, 'a'), fighterIn(battle, 'foe'));
      const cells = battle.ground.cells.map((kind) => kind | GROUND.dark);
      battle.ground = { ...battle.ground, cells };
      const unlit = canSee(battle, fighterIn(battle, 'a'), fighterIn(battle, 'foe'));
      raise(battle);
      const lit = battle.ground.cells.slice();
      if (barrier) for (let row = 4; row <= 16; row++) lit[cell(6, row)] |= GROUND.solid | GROUND.opaque;
      battle.ground = { ...battle.ground, cells: lit };
      return [before, unlit, canSee(battle, fighterIn(battle, 'a'), fighterIn(battle, 'foe'))];
    };
    expect(darkened(false)).toEqual([true, false, true]);
    expect(darkened(true)).toEqual([true, false, false]);
  });

  it('lights the dark 200 feet from it, and no farther', () => {
    const seenAt = (row: number) => {
      const battle = fight('5.2.1', [['foe', tough(), 5, row]], 60);
      battle.ground = { ...battle.ground, cells: battle.ground.cells.map((kind) => kind | GROUND.dark) };
      raise(battle);
      return canSee(battle, fighterIn(battle, 'a'), fighterIn(battle, 'foe'));
    };
    expect([seenAt(56), seenAt(57)]).toEqual([true, false]);
  });
});

describe('breaking the layers of a prismatic wall', () => {
  /** A blow of a kind of damage, dealing so much. */
  const blow = (type: DamageKind, amount: number): AttackAction => ({
    kind: 'attack',
    name: 'Blow',
    text: '',
    to: 'melee',
    bonus: 0,
    reach: 5,
    hit: { damage: [{ dice: `${amount}`, type }] },
  });

  /** A battle with a prismatic wall raised, and the name the wall is struck by whole. */
  const raised = (edition: RulesEdition = '5.2.1') => {
    const battle = fight(edition, [['foe', tough(), 9, 10]]);
    const standing = raise(battle);
    return { battle, standing, id: sectionIdOf('prismatic-wall', standing.wall?.key ?? 0) };
  };

  /** Has the foe strike the wall whole with a blow. */
  const hit = (battle: Battle, id: string, action: AttackAction): Beat[] => {
    const struck = sectionIn(battle, id);
    if (!struck) throw new Error('no wall to strike');
    return strikeThing(battle, fighterIn(battle, 'foe'), action, ofSection(struck), rolls([15, 20]));
  };

  it('is struck whole, at armour class 10, by its name with no place along it, in either book', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, standing, id } = raised(edition);
      expect(sectionIn(battle, id)?.section.hp).toBe(7);
      expect(sectionIn(battle, `${id}:0`)).toBeUndefined();
      expect(sectionsIn(battle, [cell(8, 10)], false).map((one) => one.id)).toEqual([id]);
      expect(sectionsIn(battle, [cell(8, 10)], true)).toEqual([]);
      const beats = hit(battle, id, blow('cold', 25));
      expect(beats.find((beat) => beat.is === 'attack')).toMatchObject({ ac: 10, hit: true });
      expect(beats.find((beat) => beat.is === 'struck')).toMatchObject({ hp: 6, broken: true, layer: 'red' });
      expect(layersLeft(battle, standing).map((one) => one.colour)[0]).toBe('orange');
    }
  });

  it('breaks the red layer only by so much cold at once, letting arrows through as it goes', () => {
    const { battle, standing, id } = raised();
    const at = cell(8, 10);
    expect(hit(battle, id, blow('cold', 24)).find((beat) => beat.is === 'struck')).toMatchObject({ broken: false });
    hit(battle, id, blow('fire', 40));
    expect(layersLeft(battle, standing)).toHaveLength(7);
    expect(groundIs(battle.ground, at, GROUND.noShots)).toBe(true);
    hit(battle, id, blow('cold', 25));
    expect(groundIs(battle.ground, at, GROUND.noShots)).toBe(false);
    expect(groundIs(battle.ground, at, GROUND.noMagicShots)).toBe(true);
  });

  it('breaks its layers from the outside in only, each by what breaks it', () => {
    const { battle, standing, id } = raised();
    hit(battle, id, blow('cold', 25));
    hit(battle, id, blow('cold', 25));
    expect(layersLeft(battle, standing)).toHaveLength(6);
    breakLayer(battle, standing);
    hit(battle, id, blow('force', 59));
    expect(layersLeft(battle, standing)).toHaveLength(5);
    hit(battle, id, blow('force', 60));
    expect(layersLeft(battle, standing).map((one) => one.colour)).toEqual(['green', 'blue', 'indigo', 'violet']);
    hit(battle, id, blow('fire', 25));
    expect(layersLeft(battle, standing)).toHaveLength(4);
    breakLayer(battle, standing);
    hit(battle, id, blow('fire', 25));
    expect(layersLeft(battle, standing).map((one) => one.colour)).toEqual(['indigo', 'violet']);
  });

  it('takes what a spell deals it all at once, as it does a blow', () => {
    const { battle, standing, id } = raised();
    const struck = sectionIn(battle, id);
    if (!struck) throw new Error('no wall');
    const parts = [
      { type: 'cold' as const, amount: 15 },
      { type: 'cold' as const, amount: 10 },
    ];
    expect(harmSection(battle, struck, parts, { by: 'foe', name: 'cone-of-cold' })).toMatchObject([
      { is: 'struck', amount: 25, broken: true, layer: 'red' },
    ]);
    expect(layersLeft(battle, standing)).toHaveLength(6);
  });

  it('is gone with its last layer, and the spell with it', () => {
    const { battle, standing, id } = raised();
    const at = cell(8, 10);
    for (let times = 0; times < 6; times++) breakLayer(battle, standing);
    expect(groundIs(battle.ground, at, GROUND.veiled)).toBe(true);
    breakLayer(battle, standing);
    expect(battle.standing).toEqual([]);
    expect(groundIs(battle.ground, at, GROUND.veiled | GROUND.noSpells)).toBe(false);
    expect(sectionIn(battle, id)).toBeUndefined();
  });
});
