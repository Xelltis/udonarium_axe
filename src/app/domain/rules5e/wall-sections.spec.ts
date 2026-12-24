import type { Battle, Beat, StandingSpell } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND, groundIs, openGround } from '@axe/domain/rules5e/battle-ground';
import { strikeThing } from '@axe/domain/rules5e/blows';
import type { AttackAction, Creature, DamageKind, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { letDown } from '@axe/domain/rules5e/standing-settle';
import { harmThings, ofSection } from '@axe/domain/rules5e/struck-things';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import {
  harmSection,
  sectionIdOf,
  sectionIn,
  sectionKindOf,
  sectionNamed,
  sectionOfId,
  sectionTakes,
} from '@axe/domain/rules5e/wall-sections';
import type { WallLaid } from '@axe/domain/rules5e/walls';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row: number) => row * COLS + col;

/** One who casts the spells given, each from a slot of its own level. */
function casterOf(spells: SpellsAction['spells'], over: Partial<Creature> = {}): Creature {
  const slots: Record<number, number> = {};
  for (const { slot } of spells) if (slot) slots[slot] = (slots[slot] ?? 0) + 1;
  return dummy({
    hp: 200,
    ...over,
    actions: [{ kind: 'spells', name: 'Spellcasting', text: '', dc: 13, bonus: 5, spells, slots }],
  });
}

/** A fight of those given on open ground, by an edition. */
function fight(edition: RulesEdition, fighters: readonly (readonly [string, Creature, number, number])[]): Battle {
  return battleOf(fighters, { edition, ground: openGround(COLS, COLS) });
}

/** Has one cast a spell, the way given where it has several, aimed as given. */
function cast(
  battle: Battle,
  who: string,
  spell: string,
  aim: { targets?: string[]; at?: number; wall?: WallLaid },
  way?: string,
  draw: Draw = rolls()
): Beat[] {
  const caster = fighterIn(battle, who);
  const use = usesOf(battle, caster, 'action').find(
    (one) => one.cast?.spell.id === spell && (way === undefined || one.cast.way === way)
  );
  if (!use) throw new Error(`no ${spell} ${way ?? ''}`);
  return perform(battle, caster, use, aim, draw);
}

/** Has one strike at a target with a blow of its, its club unless another is named. */
function blow(battle: Battle, who: string, target: string, draw: Draw, name = 'Club'): Beat[] {
  const striker = fighterIn(battle, who);
  const use = usesOf(battle, striker, 'action').find((one) => one.action.name === name);
  if (!use) throw new Error(`no ${name}`);
  return perform(battle, striker, use, { targets: [target] }, draw);
}

/** The wall a spell left. */
function wallOf(battle: Battle, spell: string): StandingSpell {
  const found = battle.standing.find((one) => one.spell === spell);
  if (!found?.wall) throw new Error(`no wall of ${spell}`);
  return found;
}

/** What the sections of walls were dealt, by their names. */
const struckOf = (beats: readonly Beat[]): Extract<Beat, { is: 'struck' }>[] =>
  beats.flatMap((beat) => (beat.is === 'struck' ? [beat] : []));

/** A wall of ice cast by `a` along the fifth row, from the sixth column to the fifteenth: five sections of two cells. */
function iceFight(edition: RulesEdition, others: readonly (readonly [string, Creature, number, number])[] = []) {
  const battle = fight(edition, [['a', casterOf([{ spell: 'wall-of-ice', slot: 6 }]), 2, 10], ...others]);
  cast(battle, 'a', 'wall-of-ice', { wall: { points: [cell(6, 5), cell(15, 5)] } }, 'panels');
  return battle;
}

const ICE = (at: number) => sectionIdOf('wall-of-ice', 1, at);

/** An attack of a weapon, of the kind and reach given, dealing what is given. */
function weapon(name: string, over: Partial<AttackAction>, damage: AttackAction['hit']): AttackAction {
  return { kind: 'attack', name, text: '', to: 'melee', bonus: 4, ...over, hit: damage };
}

describe('the sections of a wall', () => {
  it('names each by the spell of its wall, the number of the wall and its place, and finds it while it stands', () => {
    const battle = iceFight('5.2.1', [['b', casterOf([{ spell: 'wall-of-stone', slot: 5 }]), 2, 12]]);
    cast(battle, 'b', 'wall-of-stone', { wall: { points: [cell(6, 8), cell(15, 8)] } }, 'thick');
    expect(wallOf(battle, 'wall-of-ice').wall?.key).toBe(1);
    expect(wallOf(battle, 'wall-of-stone').wall?.key).toBe(2);
    expect(sectionOfId(ICE(2))).toEqual({ spell: 'wall-of-ice', key: 1, at: 2 });
    expect(sectionOfId('foe')).toBeUndefined();
    expect(sectionIn(battle, ICE(2))?.section.cells).toEqual([cell(10, 5), cell(11, 5)]);
    expect(sectionIn(battle, sectionIdOf('wall-of-stone', 2, 2))?.section.cells).toEqual([cell(10, 8), cell(11, 8)]);
    expect(sectionIn(battle, sectionIdOf('wall-of-stone', 1, 2))).toBeUndefined();
    expect(sectionIn(battle, sectionIdOf('wall-of-ice', 2, 2))).toBeUndefined();
    expect(sectionIn(battle, ICE(5))).toBeUndefined();
    wallOf(battle, 'wall-of-ice').wall!.sections![2].hp = 0;
    expect(sectionIn(battle, ICE(2))).toBeUndefined();
    expect(sectionNamed(battle, ICE(2))?.section.hp).toBe(0);
  });

  it('takes no poison or psychic, nothing its wall is immune to, and twice what it is weak to', () => {
    const kinds: DamageKind[] = ['fire', 'cold', 'poison', 'psychic', 'force'];
    const wallIn = (edition: RulesEdition, spell: string) => rulesShelf(edition).spellOf(spell)!.wall!;
    expect(kinds.map((kind) => sectionTakes(wallIn('5.1', 'wall-of-ice'), kind))).toEqual([2, 1, 0, 0, 1]);
    expect(kinds.map((kind) => sectionTakes(wallIn('5.2.1', 'wall-of-ice'), kind))).toEqual([2, 0, 0, 0, 1]);
    expect(kinds.map((kind) => sectionTakes(wallIn('5.1', 'wall-of-stone'), kind))).toEqual([1, 1, 0, 0, 1]);
  });

  it('is dealt of the kinds a roll may deal the one it takes worst', () => {
    const kindOf = sectionKindOf(rulesShelf('5.2.1').spellOf('wall-of-ice')!.wall!);
    expect(kindOf(['cold', 'fire', 'acid'], 'acid')).toBe('fire');
    expect(kindOf(['cold', 'acid'], 'fire')).toBe('acid');
    expect(kindOf('same', 'lightning')).toBe('lightning');
    expect(kindOf('cold', 'fire')).toBe('cold');
  });

  it('breaks with no hit points left, opening its cells and leaving frigid air where ice stood', () => {
    const battle = iceFight('5.2.1');
    const harmed = harmSection(battle, sectionIn(battle, ICE(0))!, [{ type: 'poison', amount: 9 }], { name: 'x' });
    expect(harmed).toEqual([
      {
        is: 'struck',
        who: ICE(0),
        name: 'x',
        amount: 0,
        parts: [{ type: 'poison', amount: 0, as: 'none' }],
        hp: 30,
        broken: false,
      },
    ]);
    const broke = harmSection(battle, sectionIn(battle, ICE(0))!, [{ type: 'fire', amount: 15 }], {
      by: 'a',
      name: 'x',
    });
    expect(broke).toEqual([
      {
        is: 'struck',
        who: ICE(0),
        by: 'a',
        name: 'x',
        amount: 30,
        parts: [{ type: 'fire', amount: 30, as: 'twice' }],
        hp: 0,
        broken: true,
      },
    ]);
    expect(groundIs(battle.ground, cell(6, 5), GROUND.solid)).toBe(false);
    expect(groundIs(battle.ground, cell(7, 5), GROUND.solid)).toBe(false);
    expect(groundIs(battle.ground, cell(8, 5), GROUND.solid | GROUND.sealed | GROUND.opaque)).toBe(true);
    expect(wallOf(battle, 'wall-of-ice').cells).toEqual([cell(6, 5), cell(7, 5)]);
    expect(harmSection(battle, sectionNamed(battle, ICE(0))!, [{ type: 'fire', amount: 15 }], { name: 'x' })).toEqual(
      []
    );
    const part = harmSection(battle, sectionIn(battle, ICE(1))!, [{ type: 'slashing', amount: 29 }], { name: 'x' });
    expect(part).toMatchObject([{ amount: 29, hp: 1, broken: false }]);
    expect(groundIs(battle.ground, cell(8, 5), GROUND.solid)).toBe(true);
  });

  it('is not found on a wall whose spell raises no sections, and is dealt nothing by what deals no damage', () => {
    const battle = iceFight('5.2.1');
    const struck = sectionIn(battle, ICE(0))!;
    expect(
      harmThings(battle, fighterIn(battle, 'a'), [ofSection(struck)], { conditions: [] }, { name: 'x' }, {}, rolls())
    ).toEqual([]);
    const ice = wallOf(battle, 'wall-of-ice');
    ice.spell = 'wall-of-fire';
    delete ice.way;
    expect(ice.wall?.sections?.[0].hp).toBe(30);
    expect(sectionIn(battle, sectionIdOf('wall-of-fire', 1, 0))).toBeUndefined();
  });

  it('leaves nothing where stone broke', () => {
    const battle = fight('5.1', [['b', casterOf([{ spell: 'wall-of-stone', slot: 5 }]), 2, 12]]);
    cast(battle, 'b', 'wall-of-stone', { wall: { points: [cell(6, 8), cell(15, 8)] } }, 'thick');
    const stone = sectionIdOf('wall-of-stone', 1, 0);
    harmSection(battle, sectionIn(battle, stone)!, [{ type: 'bludgeoning', amount: 180 }], { name: 'x' });
    expect(groundIs(battle.ground, cell(6, 8), GROUND.solid)).toBe(false);
    expect(wallOf(battle, 'wall-of-stone').cells).toEqual([]);
  });
});

describe('striking a section of a wall', () => {
  it('lands any blow by the armour of the section, which has no way to dodge', () => {
    const battle = iceFight('5.2.1', [['b', dummy(), 8, 6]]);
    const hit = blow(battle, 'b', ICE(1), rolls([15, 20], [4, 6]));
    expect(hit.filter((beat) => beat.is === 'attack')).toMatchObject([{ who: 'b', target: ICE(1), ac: 12, hit: true }]);
    expect(struckOf(hit)).toMatchObject([{ who: ICE(1), by: 'b', name: 'Club', amount: 6, hp: 24, broken: false }]);
    fighterIn(battle, 'b').spent = freshTurn();
    const miss = blow(battle, 'b', ICE(1), rolls([7, 20]));
    expect(miss.filter((beat) => beat.is === 'attack')).toMatchObject([{ hit: false }]);
    expect(struckOf(miss)).toEqual([]);
    fighterIn(battle, 'b').spent = freshTurn();
    expect(blow(battle, 'b', sectionIdOf('wall-of-ice', 1, 9), rolls([20, 20]))).toEqual([]);
  });

  it('counts the cover there is between the one striking and the section', () => {
    const sling = {
      kind: 'attack' as const,
      name: 'Sling',
      text: '',
      to: 'ranged' as const,
      bonus: 4,
      range: [30, 120] as [number, number],
      hit: { damage: [{ dice: '1d4+2', type: 'bludgeoning' as const }] },
    };
    const battle = iceFight('5.2.1', [['b', dummy({ actions: [sling] }), 8, 12]]);
    battle.ground.cells[cell(8, 9)] = GROUND.solid | GROUND.opaque;
    battle.ground.cells[cell(9, 9)] = GROUND.solid | GROUND.opaque;
    const hit = blow(battle, 'b', ICE(1), rolls([10, 20]), 'Sling');
    expect(hit.find((beat) => beat.is === 'attack')).toMatchObject({
      target: ICE(1),
      ac: 17,
      hit: false,
      roll: { mode: 'disadvantage' },
    });
  });

  it('strikes at the nearest cell of a section, and of two as near at the one with less cover', () => {
    const dart = weapon('Dart', { to: 'ranged', range: [20, 60] }, { damage: [{ dice: '1d4+2', type: 'piercing' }] });
    const at = (col: number, row: number, over: (battle: Battle) => void = () => undefined) => {
      const battle = iceFight('5.2.1', [['b', dummy({ actions: [dart] }), col, row]]);
      over(battle);
      const attack = blow(battle, 'b', ICE(0), rolls(), 'Dart').find((beat) => beat.is === 'attack');
      return attack?.is === 'attack' ? [attack.roll.mode, attack.ac] : [];
    };
    expect(at(2, 5)).toEqual(['plain', 12]);
    expect(at(1, 5)).toEqual(['disadvantage', 12]);
    expect(at(6, 2, (battle) => (battle.ground.cells[cell(6, 3)] = GROUND.solid | GROUND.opaque))).toEqual([
      'plain',
      14,
    ]);
  });

  it('deals of what a blow may deal what the section takes worst, and nothing dealt some creatures or any alone', () => {
    const slayer = weapon(
      'Slayer',
      {},
      {
        damage: [
          { dice: '1d6', type: ['acid', 'fire'] },
          { dice: '2d6', type: 'radiant', vs: ['dragon'] },
          { dice: '1d6', type: 'necrotic', creature: true },
        ],
      }
    );
    const battle = iceFight('5.2.1', [['b', dummy({ actions: [slayer] }), 8, 6]]);
    const hit = blow(battle, 'b', ICE(1), rolls([15, 20], [4, 6]), 'Slayer');
    expect(struckOf(hit)).toMatchObject([{ parts: [{ type: 'fire', amount: 8, as: 'twice' }], hp: 22 }]);
  });

  it('spends with the blow what was to make it better, and the run it took', () => {
    const battle = iceFight('5.2.1', [['b', dummy(), 8, 6]]);
    const striker = fighterIn(battle, 'b');
    striker.effects.push({ name: 'w', from: 'x', boon: { attacksWell: true, once: true } });
    striker.spent.run = 20;
    const hit = blow(battle, 'b', ICE(1), rolls([3, 20], [15, 20]));
    expect(hit.find((beat) => beat.is === 'attack')).toMatchObject({ hit: true, roll: { mode: 'advantage' } });
    expect(striker.effects).toEqual([]);
    expect(striker.spent.run).toBeUndefined();
  });

  it('strikes nothing at a section already broken', () => {
    const battle = iceFight('5.2.1', [['b', dummy(), 8, 6]]);
    wallOf(battle, 'wall-of-ice').wall!.sections![1].hp = 0;
    const club = fighterIn(battle, 'b').creature.actions?.find((one) => one.name === 'Club') as AttackAction;
    const struck = ofSection(sectionNamed(battle, ICE(1))!);
    expect(strikeThing(battle, fighterIn(battle, 'b'), club, struck, rolls([20, 20]))).toEqual([]);
  });

  it('strikes at a section no more in a turn than one may attack', () => {
    const battle = iceFight('5.1', [['b', dummy(), 8, 6]]);
    const striker = fighterIn(battle, 'b');
    battle.turn = 'b';
    striker.effects.push({ name: 'x', from: 'x', boon: { oneAttack: 'turn' } });
    const club = striker.creature.actions?.find((one) => one.name === 'Club') as AttackAction;
    const struck = ofSection(sectionNamed(battle, ICE(1))!);
    const strikeAt = (): Beat[] => strikeThing(battle, striker, club, struck, rolls([15, 20]));
    expect(strikeAt()).not.toEqual([]);
    expect(strikeAt()).toEqual([]);
  });

  it('deals a section but half with a blow struck by strength by one weakened', () => {
    const battle = iceFight('5.1', [['b', dummy(), 8, 6]]);
    fighterIn(battle, 'b').effects.push({ name: 'ray-of-enfeeblement', from: 'a', boon: { weak: true } });
    expect(struckOf(blow(battle, 'b', ICE(1), rolls([15, 20], [4, 6])))).toMatchObject([{ amount: 3 }]);
  });

  it('strikes worse or better at a section by what is on the one striking alone', () => {
    const modeOf = (over: (battle: Battle) => void): string | undefined => {
      const battle = iceFight('5.2.1', [['b', dummy(), 8, 6]]);
      over(battle);
      const attack = blow(battle, 'b', ICE(1), rolls()).find((beat) => beat.is === 'attack');
      return attack?.is === 'attack' ? attack.roll.mode : undefined;
    };
    expect(modeOf(() => undefined)).toBe('plain');
    expect(
      modeOf((battle) => fighterIn(battle, 'b').effects.push({ name: 'p', from: 'x', condition: 'poisoned' }))
    ).toBe('disadvantage');
    expect(
      modeOf((battle) => fighterIn(battle, 'b').effects.push({ name: 'p', from: 'x', condition: 'blinded' }))
    ).toBe('disadvantage');
    expect(
      modeOf((battle) => fighterIn(battle, 'b').effects.push({ name: 'w', from: 'x', boon: { attacksWell: true } }))
    ).toBe('advantage');
    expect(
      modeOf((battle) => fighterIn(battle, 'b').effects.push({ name: 'r', from: 'x', boon: { testsBadly: ['str'] } }))
    ).toBe('disadvantage');
    expect(
      modeOf((battle) => fighterIn(battle, 'b').effects.push({ name: 'r', from: 'x', boon: { testsBadly: ['dex'] } }))
    ).toBe('plain');
  });

  it('takes twice as much from one that is made to break things down', () => {
    const traits = [{ name: 'Siege Monster', text: '', does: 'siege' as const }];
    const dealt = (over: Partial<Creature>): number => {
      const battle = iceFight('5.2.1', [['b', dummy(over), 8, 6]]);
      battle.turn = 'b';
      return struckOf(blow(battle, 'b', ICE(1), rolls([15, 20])))[0].amount;
    };
    const plain = dealt({});
    expect(plain).toBeGreaterThan(0);
    expect(dealt({ traits })).toBe(plain * 2);
  });

  it('adds nothing the books give against a creature alone, and keeps a smite readied for one', () => {
    const traits = [
      {
        name: 'Improved Divine Smite',
        text: '',
        does: 'everyBlow' as const,
        hit: { damage: [{ dice: '1d8', type: 'radiant' as const, creature: true }] },
      },
      {
        name: 'Lifedrinker',
        text: '',
        does: 'oncePerTurnBlow' as const,
        hit: { damage: [{ dice: '1d6', type: 'necrotic' as const, creature: true }] },
      },
    ];
    const battle = iceFight('5.1', [
      ['b', dummy({ traits }), 8, 6],
      ['foe', dummy({ hp: 200 }), 9, 7],
    ]);
    battle.turn = 'b';
    const striker = fighterIn(battle, 'b');
    const smite = {
      name: 'divine-smite',
      from: 'b',
      boon: { hits: [{ dice: '2d8', type: 'radiant' as const, creature: true }], hitsBy: 'melee' as const, once: true },
    };
    const favor = { name: 'divine-favor', from: 'b', boon: { hits: [{ dice: '1d4', type: 'radiant' as const }] } };
    striker.effects.push(smite, favor);
    const hit = blow(battle, 'b', ICE(1), rolls([15, 20]));
    expect(struckOf(hit)[0].parts.map(({ type }) => type)).toEqual(['bludgeoning', 'radiant']);
    expect(struckOf(hit)[0].amount).toBe(4 + 2 + 3);
    expect(striker.effects.map(({ name }) => name)).toEqual(['divine-smite', 'divine-favor']);
    expect(striker.spent.preyed).toBeUndefined();
    striker.spent = { ...freshTurn(), preyed: striker.spent.preyed };
    const onFoe = blow(battle, 'b', 'foe', rolls([15, 20]));
    const hurt = onFoe.find((beat) => beat.is === 'hurt');
    expect(hurt?.is === 'hurt' && hurt.parts.map(({ type }) => type)).toEqual([
      'bludgeoning',
      'radiant',
      'radiant',
      'radiant',
      'necrotic',
    ]);
    expect(striker.effects.map(({ name }) => name)).toEqual(['divine-favor']);
  });
});

describe('a smite at a section of a wall', () => {
  it('has none of the older rules, which takes a creature, cast after a hit on one', () => {
    const club = { ...(dummy().actions![0] as AttackAction), weapon: true };
    const casting: SpellsAction = {
      ...(casterOf([]).actions![0] as SpellsAction),
      spells: [{ spell: 'divine-smite', slot: 1 }],
    };
    const battle = iceFight('5.1', [['b', dummy({ hp: 200, actions: [club, { ...casting, slots: { 1: 1 } }] }), 8, 6]]);
    battle.turn = 'b';
    const striker = fighterIn(battle, 'b');
    expect(struckOf(blow(battle, 'b', ICE(1), rolls([15, 20])))).toHaveLength(1);
    expect([striker.spent.hit?.thing, usesOf(battle, striker, 'bonus')]).toEqual([true, []]);
  });

  it('deals what a smite of the newer books cast after a hit deals any target, and none that takes a creature', () => {
    const spells = [{ spell: 'fire-bolt' }, { spell: 'divine-smite', slot: 1 }, { spell: 'shining-smite', slot: 2 }];
    const club = { ...(dummy().actions![0] as AttackAction), weapon: true };
    const casting: SpellsAction = {
      kind: 'spells',
      name: 'Spellcasting',
      text: '',
      dc: 13,
      bonus: 5,
      spells,
      slots: { 1: 1, 2: 1 },
    };
    const slam = { ...(dummy().actions![0] as AttackAction), name: 'Slam' };
    const battle = iceFight('5.2.1', [['b', dummy({ hp: 200, actions: [club, slam, casting] }), 8, 6]]);
    battle.turn = 'b';
    const striker = fighterIn(battle, 'b');
    expect(usesOf(battle, striker, 'bonus')).toEqual([]);
    expect(struckOf(cast(battle, 'b', 'fire-bolt', { targets: [ICE(1)] }, undefined, rolls([15, 20])))).toHaveLength(1);
    expect(usesOf(battle, striker, 'bonus')).toEqual([]);
    striker.spent = freshTurn();
    expect(struckOf(blow(battle, 'b', ICE(2), rolls([15, 20]), 'Slam'))).toHaveLength(1);
    expect(usesOf(battle, striker, 'bonus')).toEqual([]);
    striker.spent.action = false;
    expect(struckOf(blow(battle, 'b', ICE(1), rolls([15, 20])))).toHaveLength(1);
    striker.spent.action = false;
    expect(struckOf(blow(battle, 'b', ICE(1), rolls([1, 20])))).toEqual([]);
    expect(usesOf(battle, striker, 'bonus')).toEqual([]);
    striker.spent.action = false;
    expect(struckOf(blow(battle, 'b', ICE(1), rolls([15, 20])))[0].parts).toMatchObject([
      { type: 'bludgeoning', amount: 6 },
    ]);
    const smites = usesOf(battle, striker, 'bonus');
    expect(smites.map((one) => [one.cast?.spell.id, one.cast?.level])).toEqual([
      ['divine-smite', 1],
      ['divine-smite', 2],
    ]);
    const smitten = perform(battle, striker, smites[0], { targets: ['b'] }, rolls());
    expect(struckOf(smitten).map(({ who, parts }) => [who, parts.map(({ type, amount }) => [type, amount])])).toEqual([
      [ICE(1), [['radiant', 10]]],
    ]);
    expect([striker.effects, striker.spent.hit?.done]).toEqual([[], ['divine-smite']]);
  });
});

describe('spells at the sections of walls', () => {
  it('strikes a section with a spell that strikes things as well as creatures', () => {
    const battle = iceFight('5.2.1', [
      ['c', casterOf([{ spell: 'fire-bolt' }, { spell: 'magic-missile', slot: 1 }]), 8, 12],
    ]);
    const favor = { name: 'divine-favor', from: 'c', boon: { hits: [{ dice: '1d4', type: 'radiant' as const }] } };
    fighterIn(battle, 'c').effects.push(favor);
    const bolt = cast(battle, 'c', 'fire-bolt', { targets: [ICE(1)] }, undefined, rolls([15, 20]));
    expect(bolt[0]).toMatchObject({ is: 'use', targets: [ICE(1)], aim: cell(8, 5) });
    expect(bolt.find((beat) => beat.is === 'attack')).toMatchObject({ target: ICE(1), ac: 12, hit: true });
    expect(struckOf(bolt)).toMatchObject([
      { who: ICE(1), by: 'c', parts: [{ type: 'fire', amount: 12, as: 'twice' }], hp: 18 },
    ]);
    fighterIn(battle, 'c').spent = freshTurn();
    const darts = cast(battle, 'c', 'magic-missile', { targets: [ICE(1)] });
    expect(darts[0]).toMatchObject({ is: 'use', targets: [] });
    expect(struckOf(darts)).toEqual([]);
  });

  it('strikes a section with sorcerous energy of the kind chosen, its dice bursting as they come up eight', () => {
    const sorcerer = casterOf([{ spell: 'sorcerous-burst' }], { scores: [10, 10, 10, 10, 10, 16] });
    const battle = iceFight('5.2.1', [['c', sorcerer, 8, 12]]);
    const eights = Array.from({ length: 5 }, () => [8, 8] as const);
    const burst = cast(battle, 'c', 'sorcerous-burst', { targets: [ICE(1)] }, 'fire', rolls([15, 20], ...eights));
    expect(struckOf(burst)).toMatchObject([{ who: ICE(1), parts: [{ type: 'fire', amount: 64, as: 'twice' }] }]);
  });

  it('strikes a section with the weapon that reaches its nearest cell, by a spell that strikes with a weapon', () => {
    const sword = weapon('Longsword', { plus: 3 }, { damage: [{ dice: '1d8+3', type: 'slashing' }] });
    const bow = weapon(
      'Shortbow',
      { to: 'ranged', range: [80, 320], plus: 3 },
      { damage: [{ dice: '1d6+3', type: 'piercing' }] }
    );
    const spells: SpellsAction = {
      kind: 'spells',
      name: 'Spellcasting',
      text: '',
      dc: 13,
      bonus: 5,
      spells: [{ spell: 'true-strike' }],
    };
    const farOf = (col: number, row: number): boolean | undefined => {
      const battle = iceFight('5.2.1', [['c', dummy({ actions: [spells, sword, bow] }), col, row]]);
      const beats = cast(battle, 'c', 'true-strike', { targets: [ICE(0)] }, 'weapon', rolls([15, 20]));
      const attack = beats.find((beat) => beat.is === 'attack');
      return attack?.is === 'attack' ? attack.far : undefined;
    };
    expect(farOf(2, 5)).toBe(true);
    expect(farOf(5, 5)).toBe(false);
  });

  it('turns the rays left on a section broken to those aimed at that stand still', () => {
    const battle = iceFight('5.2.1', [
      ['c', casterOf([{ spell: 'scorching-ray', slot: 2 }]), 8, 12],
      ['foe', dummy({ hp: 200 }), 14, 12],
    ]);
    wallOf(battle, 'wall-of-ice').wall!.sections![0].hp = 1;
    const beats = cast(battle, 'c', 'scorching-ray', { targets: [ICE(0), 'foe'] });
    const targets = beats.flatMap((beat) => (beat.is === 'attack' ? [beat.target] : []));
    expect(targets).toEqual([ICE(0), 'foe', 'foe']);
    expect(struckOf(beats)).toMatchObject([{ who: ICE(0), broken: true }]);
  });

  it('adds to a blast at a section what the caster adds to the blasts it strikes creatures with', () => {
    const agonizing = { name: 'Agonizing Blast', text: '', does: 'agonizing' as const, cantrips: ['eldritch-blast'] };
    const battle = iceFight('5.2.1', [
      ['c', casterOf([{ spell: 'eldritch-blast' }], { scores: [10, 10, 10, 10, 10, 16], traits: [agonizing] }), 8, 12],
    ]);
    const blast = cast(battle, 'c', 'eldritch-blast', { targets: [ICE(1)] });
    expect(struckOf(blast)).toMatchObject([{ parts: [{ type: 'force', amount: 6 + 3 }], hp: 21 }]);
  });

  it('deals a section in a chain of targets what each creature failing its save is dealt, with the same roll', () => {
    const battle = iceFight('5.2.1', [
      ['c', casterOf([{ spell: 'chain-lightning', slot: 6 }]), 8, 12],
      ['foe', dummy({ hp: 200 }), 14, 11],
    ]);
    const eights = Array.from({ length: 10 }, () => [8, 8] as const);
    const beats = cast(
      battle,
      'c',
      'chain-lightning',
      { targets: ['foe', ICE(1)] },
      undefined,
      rolls(...eights, [1, 20])
    );
    expect(beats[0]).toMatchObject({ is: 'use', targets: ['foe', ICE(1)] });
    const hurt = beats.find((beat) => beat.is === 'hurt');
    expect(hurt).toMatchObject({ who: 'foe', amount: 80 });
    expect(struckOf(beats)).toMatchObject([{ who: ICE(1), amount: 80, hp: 0, broken: true }]);
    expect(beats.filter((beat) => beat.is === 'save').map(({ who }) => who)).toEqual(['foe']);
  });

  it('adds to what an area deals a section what the caster adds to the spell, and tells who dealt it', () => {
    const empowered = { name: 'Empowered Evocation', text: '', does: 'empoweredEvocation' as const };
    const battle = fight('5.1', [
      ['b', casterOf([{ spell: 'wall-of-stone', slot: 5 }]), 2, 12],
      [
        'c',
        casterOf([{ spell: 'shatter', slot: 2 }], { scores: [10, 10, 10, 16, 10, 10], traits: [empowered] }),
        2,
        14,
      ],
    ]);
    cast(battle, 'b', 'wall-of-stone', { wall: { points: [cell(8, 8), cell(8, 13)] } }, 'thick');
    const beats = cast(battle, 'c', 'shatter', { at: cell(9, 8) }, undefined, rolls([8, 8], [8, 8], [8, 8]));
    expect(struckOf(beats)).toMatchObject([
      { who: sectionIdOf('wall-of-stone', 1, 0), by: 'c', name: 'shatter', amount: 27 },
    ]);
  });

  it('harms every wall in an area that harms things, and only walls of no magic where it harms only those', () => {
    const spells = [
      { spell: 'shatter', slot: 2 },
      { spell: 'fireball', slot: 3 },
      { spell: 'delayed-blast-fireball', slot: 7 },
    ];
    const setUp = () => {
      const battle = fight('5.1', [
        ['a', casterOf([{ spell: 'wall-of-ice', slot: 6 }]), 2, 10],
        ['b', casterOf([{ spell: 'wall-of-stone', slot: 5 }]), 2, 12],
        ['c', casterOf(spells), 2, 14],
      ]);
      cast(battle, 'a', 'wall-of-ice', { wall: { points: [cell(10, 4), cell(10, 7)] } }, 'panels');
      cast(battle, 'b', 'wall-of-stone', { wall: { points: [cell(8, 8), cell(8, 13)] } }, 'thick');
      return battle;
    };
    const ice = (at: number) => sectionIdOf('wall-of-ice', 1, at);
    const stone = (at: number) => sectionIdOf('wall-of-stone', 2, at);
    const shatter = struckOf(
      cast(setUp(), 'c', 'shatter', { at: cell(9, 8) }, undefined, rolls([8, 8], [8, 8], [8, 8]))
    );
    expect(shatter.map(({ who }) => who)).toEqual([stone(0)]);
    expect(shatter[0]).toMatchObject({ amount: 24, parts: [{ type: 'thunder' }], hp: 156 });
    expect(struckOf(cast(setUp(), 'c', 'fireball', { at: cell(9, 8) }))).toEqual([]);
    const burst = setUp();
    cast(burst, 'c', 'delayed-blast-fireball', { at: cell(9, 8) });
    const blast = struckOf(letDown(burst, fighterIn(burst, 'c'), rolls()));
    expect(blast.find(({ who }) => who === stone(0))).toMatchObject({ amount: 48, hp: 132 });
    expect(blast.find(({ who }) => who === ice(1))).toMatchObject({ amount: 96, hp: 0, broken: true });
  });
});
