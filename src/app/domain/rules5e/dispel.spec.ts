import type { Battle, Beat, EffectOn, StandingSpell } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import type { Use } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { leftIdOf, leftNamed, spellsOn } from '@axe/domain/rules5e/dispel';
import type { RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { layersLeft } from '@axe/domain/rules5e/wall-layers';
import { sectionIdOf } from '@axe/domain/rules5e/wall-sections';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row: number) => row * COLS + col;

/** A fight of a caster who dispels magic at the third level and the fifth, a friend of its, and two foes. */
function fight(edition: RulesEdition = '5.2.1'): Battle {
  const spells: SpellsAction['spells'] = [{ spell: 'dispel-magic', slot: 3 }];
  const caster = dummy({
    hp: 60,
    scores: [10, 10, 10, 18, 10, 10],
    actions: [
      {
        kind: 'spells',
        name: 'Spellcasting',
        text: '',
        ability: 'int',
        dc: 15,
        bonus: 7,
        spells,
        slots: { 3: 1, 5: 1 },
      },
    ],
  });
  return battleOf(
    [
      ['a', caster, 2, 10],
      ['b', dummy({ hp: 60 }), 4, 10],
      ['foe', dummy({ hp: 60 }), 8, 10],
      ['foe2', dummy({ hp: 60 }), 9, 12],
    ],
    { edition }
  );
}

/** The caster's dispel at a level. */
function dispelAt(battle: Battle, level: number): Use {
  const use = usesOf(battle, fighterIn(battle, 'a'), 'action').find(
    (one) => one.cast?.spell.id === 'dispel-magic' && one.cast.level === level
  );
  if (!use) throw new Error(`no dispel at ${level}`);
  return use;
}

/** Has the caster dispel magic at a level on what a name is of. */
function dispel(battle: Battle, level: number, id: string, face = 1): Beat[] {
  return perform(battle, fighterIn(battle, 'a'), dispelAt(battle, level), { targets: [id] }, rolls([face, 20]));
}

/** Lays what a spell does on somebody, as the foe cast it, at a level. */
function lay(battle: Battle, who: string, one: Partial<EffectOn> & Pick<EffectOn, 'name'>): void {
  fighterIn(battle, who).effects.push({ from: 'foe', until: 'spell', turns: 10, ...one });
}

/** The checks the caster made, each by its number to reach and whether it reached it. */
const checksOf = (beats: readonly Beat[]) =>
  beats.flatMap((beat) => (beat.is === 'save' && beat.check ? [{ dc: beat.dc, made: beat.made }] : []));

/** The names of the spells left on somebody. */
const spellsLeftOn = (battle: Battle, who: string) => fighterIn(battle, who).effects.map((one) => one.name);

describe('dispelling magic on a creature', () => {
  it('ends a spell of the level it is cast at or lower outright, and a higher one by a check against 10 and its level', () => {
    for (const [face, left] of [
      [5, ['hold-monster']],
      [11, []],
    ] as const) {
      const battle = fight();
      lay(battle, 'b', { name: 'hold-person', condition: 'paralyzed', held: true, level: 2 });
      lay(battle, 'b', { name: 'hold-monster', condition: 'paralyzed', held: true, level: 5 });
      const beats = dispel(battle, 3, 'b', face);
      expect(checksOf(beats)).toEqual([{ dc: 15, made: face === 11 }]);
      expect(beats.find((beat) => beat.is === 'save')).toMatchObject({ who: 'a', ability: 'int' });
      expect(spellsLeftOn(battle, 'b')).toEqual(left);
    }
  });

  it('has a caster who is poisoned make its check at a disadvantage', () => {
    const battle = fight();
    lay(battle, 'b', { name: 'hold-monster', condition: 'paralyzed', held: true, level: 5 });
    const caster = fighterIn(battle, 'a');
    caster.effects.push({ name: 'venom', from: 'foe', condition: 'poisoned' });
    const beats = perform(battle, caster, dispelAt(battle, 3), { targets: ['b'] }, rolls([18, 20], [2, 20]));
    expect(beats.find((beat) => beat.is === 'save')).toMatchObject({
      check: true,
      made: false,
      roll: { faces: [18, 2], mode: 'disadvantage' },
    });
    expect(spellsLeftOn(battle, 'b')).toEqual(['hold-monster']);
  });

  it('counts a spell at the level it was cast at, or its own where that is not known, and ends it outright from a slot as high', () => {
    const battle = fight();
    lay(battle, 'b', { name: 'hold-person', condition: 'paralyzed', held: true, level: 4 });
    lay(battle, 'foe2', { name: 'hold-monster', condition: 'paralyzed', from: 'a' });
    expect(checksOf(dispel(battle, 3, 'b'))).toEqual([{ dc: 14, made: false }]);
    expect(spellsLeftOn(battle, 'b')).toEqual(['hold-person']);
    const again = fight();
    lay(again, 'b', { name: 'hold-person', condition: 'paralyzed', held: true, level: 4 });
    expect(checksOf(dispel(again, 5, 'b'))).toEqual([]);
    expect(spellsLeftOn(again, 'b')).toEqual([]);
    const own = fight();
    lay(own, 'b', { name: 'hold-monster', condition: 'paralyzed' });
    expect(checksOf(dispel(own, 3, 'b'))).toEqual([{ dc: 15, made: false }]);
  });

  it("ends each caster's casting of a spell on its own", () => {
    const battle = fight();
    lay(battle, 'b', { name: 'bane', boon: { rolls: '-1d4' }, level: 1 });
    lay(battle, 'b', { name: 'bane', boon: { rolls: '-1d4' }, from: 'foe2', level: 5 });
    dispel(battle, 3, 'b');
    expect(fighterIn(battle, 'b').effects.map((one) => one.from)).toEqual(['foe2']);
  });

  it('leaves what a spell of no time laid, and a spell that cannot be dispelled', () => {
    const battle = fight();
    lay(battle, 'b', { name: 'acid-arrow', until: 'targetEnd', later: [{ dice: '2d4', type: 'acid' }], level: 2 });
    lay(battle, 'b', { name: 'forcecage', level: 7 });
    lay(battle, 'b', { name: 'bless', boon: { rolls: '1d4' }, level: 1 });
    expect(spellsOn(battle, fighterIn(battle, 'b')).map((one) => one.name)).toEqual(['bless']);
    dispel(battle, 3, 'b');
    expect(spellsLeftOn(battle, 'b')).toEqual(['acid-arrow', 'forcecage']);
  });

  it('leaves what is no spell: the shape a calling takes, the smite of the older book, and what a thing calls', () => {
    const battle = fight('5.1');
    lay(battle, 'b', { name: 'wild-shape-1', level: 0 });
    lay(battle, 'b', { name: 'divine-smite', boon: { once: true }, level: 2 });
    lay(battle, 'b', { name: 'figurine-of-the-onyx-dog', level: 0 });
    lay(battle, 'b', { name: 'bless', boon: { rolls: '1d4' }, level: 1 });
    expect(spellsOn(battle, fighterIn(battle, 'b')).map((one) => one.name)).toEqual(['bless']);
    dispel(battle, 3, 'b');
    expect(spellsLeftOn(battle, 'b')).toEqual(['wild-shape-1', 'divine-smite', 'figurine-of-the-onyx-dog']);
  });

  it('gives back a creature a spell turned to fight for the other side', () => {
    const battle = fight();
    const b = fighterIn(battle, 'b');
    lay(battle, 'b', { name: 'dominate-person', condition: 'charmed', sways: true, held: true, level: 5 });
    [b.home, b.side] = ['party', 'foes'];
    const beats = dispel(battle, 5, 'b');
    expect(b.side).toBe('party');
    expect(beats).toContainEqual({ is: 'sway', who: 'b', by: 'foe', on: false });
  });
});

describe('the level a spell lies on a creature at', () => {
  it('is the level it was cast at', () => {
    const spells: SpellsAction['spells'] = [{ spell: 'hold-person', slot: 2 }];
    const caster = dummy({
      actions: [{ kind: 'spells', name: 'Spellcasting', text: '', ability: 'wis', dc: 30, spells, slots: { 3: 1 } }],
    });
    const battle = battleOf([
      ['foe', caster, 2, 10],
      ['b', dummy({ hp: 60, type: 'humanoid' }), 4, 10],
    ]);
    const use = usesOf(battle, fighterIn(battle, 'foe'), 'action').find((one) => one.cast?.spell.id === 'hold-person');
    if (!use) throw new Error('no hold person');
    perform(battle, fighterIn(battle, 'foe'), use, { targets: ['b'] }, rolls([1, 20]));
    expect(fighterIn(battle, 'b').effects).toMatchObject([{ name: 'hold-person', condition: 'paralyzed', level: 3 }]);
  });
});

describe('dispelling what a spell left on the board', () => {
  /** What a spell the foe cast left on the board, at a level, on a cell and those about it. */
  const leave = (battle: Battle, spell: string, level: number, over: Partial<StandingSpell> = {}): StandingSpell => {
    const left: StandingSpell = {
      spell,
      from: 'foe',
      level,
      dc: 15,
      bonus: 7,
      plus: 4,
      turns: 10,
      held: true,
      centre: cell(10, 5),
      cells: [cell(10, 5), cell(11, 5)],
      ...over,
    };
    battle.standing.push(left);
    return left;
  };

  it('ends it, its caster no longer holding it, by its name, at once or by a check', () => {
    for (const [level, face, ended] of [
      [2, 1, true],
      [4, 1, false],
      [4, 20, true],
    ] as const) {
      const battle = fight();
      const left = leave(battle, 'moonbeam', level);
      fighterIn(battle, 'foe').holding = 'moonbeam';
      const beats = dispel(battle, 3, leftIdOf(left), face);
      expect(battle.standing.includes(left)).toBe(!ended);
      expect(fighterIn(battle, 'foe').holding).toBe(ended ? undefined : 'moonbeam');
      expect(beats.some((beat) => beat.is === 'fade')).toBe(ended);
    }
  });

  it('ends only the one aimed at of two the same caster left of a spell not held, and what it laid only with the last', () => {
    const battle = fight();
    const first = leave(battle, 'guardian-of-faith', 4, { held: false });
    const second = leave(battle, 'guardian-of-faith', 4, { held: false, centre: cell(14, 14), cells: [cell(14, 14)] });
    lay(battle, 'b', { name: 'guardian-of-faith', condition: 'frightened', level: 4 });
    expect(leftNamed(battle, leftIdOf(second))).toBe(second);
    dispel(battle, 5, leftIdOf(second));
    expect(battle.standing).toEqual([first]);
    expect(spellsLeftOn(battle, 'b')).toEqual(['guardian-of-faith']);
    fighterIn(battle, 'a').spent = freshTurn();
    dispel(battle, 3, leftIdOf(first), 20);
    expect(battle.standing).toEqual([]);
    expect(spellsLeftOn(battle, 'b')).toEqual([]);
  });

  it('ends with it what it keeps on those only while they are in its area', () => {
    const battle = fight();
    const left = leave(battle, 'moonbeam', 2);
    fighterIn(battle, 'foe').holding = 'moonbeam';
    lay(battle, 'b', { name: 'moonbeam', until: 'leaves', keepsShape: true });
    dispel(battle, 3, leftIdOf(left));
    expect(spellsLeftOn(battle, 'b')).toEqual([]);
  });

  it('leaves a wall of force standing, and breaks of a prismatic wall the violet layer alone, once it is the outermost', () => {
    const battle = fight();
    const wall = (key: number) => ({ key, cells: [cell(12, 4), cell(12, 5)], form: 'straight' as const, high: 30 });
    const force = leave(battle, 'wall-of-force', 5, { way: 'panels', wall: { ...wall(1), form: 'panels' } });
    const prism = leave(battle, 'prismatic-wall', 9, { held: false, way: 'straight', wall: wall(2) });
    expect(dispel(battle, 5, sectionIdOf('wall-of-force', 1, 0))).not.toContainEqual(
      expect.objectContaining({ is: 'fade' })
    );
    expect(battle.standing).toContain(force);
    const again = fight();
    again.standing.push({ ...prism, wall: wall(2) });
    expect(dispel(again, 5, sectionIdOf('prismatic-wall', 2))).toEqual([expect.objectContaining({ is: 'use' })]);
    const left = again.standing[0];
    expect(layersLeft(again, left)).toHaveLength(7);
    const last = fight();
    last.standing.push({ ...prism, wall: { ...wall(2), broken: 6 } });
    expect(dispel(last, 3, sectionIdOf('prismatic-wall', 2))).toContainEqual({
      is: 'peel',
      who: sectionIdOf('prismatic-wall', 2),
      by: 'a',
      name: 'dispel-magic',
      layer: 'violet',
    });
    expect(last.standing).toEqual([]);
  });
});

describe('choosing to dispel magic', () => {
  it('has a caster lift what the other side laid on one of its own, and leave what its own side laid', () => {
    const battle = fight();
    lay(battle, 'b', { name: 'hold-person', condition: 'paralyzed', held: true, level: 2 });
    lay(battle, 'foe2', { name: 'bless', boon: { rolls: '1d4' }, from: 'a', level: 1 });
    const a = fighterIn(battle, 'a');
    expect(bestAim(battle, a, dispelAt(battle, 3), temperOf(a)).aim).toEqual({ targets: ['b'] });
    fighterIn(battle, 'b').effects = [];
    const ownOnly = bestAim(battle, a, dispelAt(battle, 3), temperOf(a)).worth;
    fighterIn(battle, 'foe2').effects = [];
    expect(bestAim(battle, a, dispelAt(battle, 3), temperOf(a)).worth).toBe(ownOnly);
  });

  it('has a caster take the boons the other side gave its foes, by the chance it has to end them', () => {
    const battle = fight();
    lay(battle, 'foe2', { name: 'haste', boon: { ac: 2, extraAttack: true }, held: true, level: 3 });
    const a = fighterIn(battle, 'a');
    const low = bestAim(battle, a, dispelAt(battle, 3), temperOf(a));
    expect(low.aim).toEqual({ targets: ['foe2'] });
    fighterIn(battle, 'foe2').effects[0].level = 6;
    expect(bestAim(battle, a, dispelAt(battle, 3), temperOf(a)).worth).toBeLessThan(low.worth);
  });
});
