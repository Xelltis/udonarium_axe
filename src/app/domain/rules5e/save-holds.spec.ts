import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { dropStanding } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { castsOf } from '@axe/domain/rules5e/blows';
import { hasCondition, stopHolding } from '@axe/domain/rules5e/conditions';
import type { Creature, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row: number) => row * COLS + col;

/** A d20 that comes up twenty, and one that comes up one. */
const made = () => rolls([20, 20]);
const failed = () => rolls([1, 20]);

/** The saves one was asked, by ability. */
const savesOf = (beats: readonly Beat[], who: string): string[] =>
  beats.flatMap((beat) => (beat.is === 'save' && beat.who === who ? [beat.ability] : []));

const conditionOf = (fighter: Fighter, condition: string): EffectOn | undefined =>
  fighter.effects.find((one) => one.condition === condition);

/** One who cast a prismatic wall down the eighth column, and a foe who walked into it failing every layer. */
function throughWall(edition: RulesEdition): { battle: Battle; foe: Fighter } {
  const spells: SpellsAction['spells'] = [{ spell: 'prismatic-wall', slot: 9 }];
  const caster = dummy({
    hp: 200,
    actions: [{ kind: 'spells', name: 'Spellcasting', text: '', dc: 13, bonus: 5, spells, slots: { 9: 1 } }],
  });
  const battle = battleOf(
    [
      ['a', caster, 2, 10],
      ['foe', dummy({ hp: 5000 }), 9, 10],
    ],
    { edition, ground: openGround(COLS, COLS) }
  );
  const use = usesOf(battle, fighterIn(battle, 'a'), 'action').find(
    (one) => one.cast?.spell.id === 'prismatic-wall' && one.cast.way === 'straight'
  );
  if (!use) throw new Error('no prismatic wall');
  perform(battle, fighterIn(battle, 'a'), use, { wall: { points: [cell(8, 4), cell(8, 16)] } }, rolls());
  const foe = fighterIn(battle, 'foe');
  walk(battle, foe, [cell(9, 10), cell(8, 10)], 30, rolls());
  return { battle, foe };
}

/** One who casts flesh to stone at a foe, by an edition; the foe fails its save unless it is told otherwise. */
function stoned(edition: RulesEdition, foe: Partial<Creature> = {}): { battle: Battle; foe: Fighter; beats: Beat[] } {
  const spells: SpellsAction['spells'] = [{ spell: 'flesh-to-stone', slot: 6 }];
  const caster = dummy({
    hp: 200,
    actions: [{ kind: 'spells', name: 'Spellcasting', text: '', dc: 13, bonus: 5, spells, slots: { 6: 1 } }],
  });
  const battle = battleOf(
    [
      ['a', caster, 2, 2],
      ['foe', dummy({ hp: 200, ...foe }), 6, 2],
    ],
    { edition }
  );
  const use = castsOf(battle, fighterIn(battle, 'a'), 'action').find((one) => one.cast?.spell.id === 'flesh-to-stone');
  if (!use) throw new Error('no flesh to stone');
  const beats = perform(battle, fighterIn(battle, 'a'), use, { targets: ['foe'] }, rolls());
  return { battle, foe: fighterIn(battle, 'foe'), beats };
}

describe('the indigo layer of a prismatic wall', () => {
  it('has one it holds make a constitution save at the end of each of its turns, and turns it to stone for good at the third failed', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, foe } = throughWall(edition);
      expect(hasCondition(foe, 'restrained')).toBe(true);
      expect(conditionOf(foe, 'restrained')?.level).toBe(9);
      expect(savesOf(endTurn(battle, foe, failed()), 'foe')).toEqual(['con']);
      endTurn(battle, foe, failed());
      expect([hasCondition(foe, 'restrained'), hasCondition(foe, 'petrified')]).toEqual([true, false]);
      endTurn(battle, foe, failed());
      expect([hasCondition(foe, 'restrained'), hasCondition(foe, 'petrified')]).toEqual([false, true]);
      expect(conditionOf(foe, 'petrified')).toMatchObject({ name: 'prismatic-wall', from: 'a' });
      expect(conditionOf(foe, 'petrified')?.until).toBeUndefined();
      dropStanding(battle, () => false);
      for (let turn = 0; turn < 12; turn++) endTurn(battle, fighterIn(battle, 'a'), rolls());
      expect(hasCondition(foe, 'petrified')).toBe(true);
      expect(savesOf(endTurn(battle, foe, failed()), 'foe')).toEqual([]);
    }
  });

  it('counts the saves made and failed apart, not in a row, and frees one that makes three in the newer book', () => {
    const { battle, foe } = throughWall('5.2.1');
    for (const draw of [made, failed, made, failed]) endTurn(battle, foe, draw());
    expect(hasCondition(foe, 'restrained')).toBe(true);
    expect(conditionOf(foe, 'restrained')?.hold).toMatchObject({ made: 2, failed: 2 });
    endTurn(battle, foe, made());
    expect([hasCondition(foe, 'restrained'), hasCondition(foe, 'petrified')]).toEqual([false, false]);
    expect(battle.standing.some((one) => one.spell === 'prismatic-wall')).toBe(true);
    expect(hasCondition(foe, 'blinded')).toBe(true);
  });

  it('ends the whole spell for one that makes three in the older book, and what else it laid for its time', () => {
    const { battle, foe } = throughWall('5.1');
    for (const draw of [made, made]) endTurn(battle, foe, draw());
    expect(hasCondition(foe, 'restrained')).toBe(true);
    endTurn(battle, foe, made());
    expect(battle.standing.some((one) => one.spell === 'prismatic-wall')).toBe(false);
    expect([hasCondition(foe, 'restrained'), hasCondition(foe, 'blinded')]).toEqual([false, false]);
  });
});

describe('the violet layer of a prismatic wall', () => {
  it('has one it blinds make a wisdom save at the start of the caster’s next turn, not of its own, which made ends it', () => {
    const { battle, foe } = throughWall('5.2.1');
    expect(savesOf(beginTurn(battle, foe, failed()), 'foe')).toEqual([]);
    expect(hasCondition(foe, 'blinded')).toBe(true);
    expect(savesOf(beginTurn(battle, fighterIn(battle, 'a'), made()), 'foe')).toEqual(['wis']);
    expect([hasCondition(foe, 'blinded'), foe.gone === true]).toEqual([false, false]);
    expect(hasCondition(foe, 'restrained')).toBe(true);
  });

  it('sends one that fails it off to another plane for good, which no ending of the spell brings back', () => {
    const { battle, foe } = throughWall('5.1');
    const beats = beginTurn(battle, fighterIn(battle, 'a'), failed());
    expect(beats.some((beat) => beat.is === 'gone' && beat.who === 'foe')).toBe(true);
    expect([foe.gone, hasCondition(foe, 'blinded')]).toEqual([true, false]);
    for (const one of foe.effects.filter(({ turns }) => turns !== undefined))
      Object.assign(one, { turns: 1, fresh: undefined });
    dropStanding(battle, () => false);
    const after = endTurn(battle, fighterIn(battle, 'a'), rolls());
    expect(hasCondition(foe, 'restrained')).toBe(false);
    expect([foe.gone, after.some((beat) => beat.is === 'back')]).toEqual([true, false]);
  });
});

describe('flesh to stone', () => {
  it('restrains one that fails, which makes the save again at the end of each turn and turns to stone at the third failed', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, foe } = stoned(edition);
      expect(hasCondition(foe, 'restrained')).toBe(true);
      endTurn(battle, foe, made());
      expect(hasCondition(foe, 'restrained')).toBe(true);
      for (const draw of [failed, failed, failed]) endTurn(battle, foe, draw());
      expect([hasCondition(foe, 'restrained'), hasCondition(foe, 'petrified')]).toEqual([false, true]);
      expect(conditionOf(foe, 'petrified')).toMatchObject({ until: 'spell', held: true });
    }
  });

  it('ends at the third save made, the caster no longer holding it', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, foe } = stoned(edition);
      for (const draw of [made, failed, made]) endTurn(battle, foe, draw());
      expect(fighterIn(battle, 'a').holding).toBe('flesh-to-stone');
      endTurn(battle, foe, made());
      expect(fighterIn(battle, 'a').holding).toBeUndefined();
      expect(hasCondition(foe, 'restrained')).toBe(false);
    }
  });

  it('leaves one turned to stone so for good where the caster holds it its whole time, and not where the caster lets go first', () => {
    const held = stoned('5.2.1');
    for (const draw of [failed, failed, failed]) endTurn(held.battle, held.foe, draw());
    for (let turn = 0; turn < 12; turn++) endTurn(held.battle, fighterIn(held.battle, 'a'), rolls());
    expect(fighterIn(held.battle, 'a').holding).toBeUndefined();
    expect(conditionOf(held.foe, 'petrified')).toMatchObject({ name: 'flesh-to-stone' });
    expect(conditionOf(held.foe, 'petrified')?.until).toBeUndefined();
    expect(conditionOf(held.foe, 'petrified')?.held).toBeUndefined();

    const restrained = stoned('5.1');
    for (let turn = 0; turn < 12; turn++) endTurn(restrained.battle, fighterIn(restrained.battle, 'a'), rolls());
    expect(conditionOf(restrained.foe, 'petrified')?.until).toBeUndefined();

    const let_go = stoned('5.2.1');
    for (const draw of [failed, failed, failed]) endTurn(let_go.battle, let_go.foe, draw());
    stopHolding(let_go.battle, fighterIn(let_go.battle, 'a'));
    expect(hasCondition(let_go.foe, 'petrified')).toBe(false);
  });

  it('stops one that makes the save where it stands till the start of the caster’s next turn in the newer book, a construct making it unrolled', () => {
    const steady = stoned('5.2.1', { saves: [0, 0, 30, 0, 0, 0] });
    const still = (fighter: Fighter) => fighter.effects.some((one) => one.boon?.speedTimes === 0);
    expect([hasCondition(steady.foe, 'restrained'), still(steady.foe)]).toEqual([false, true]);
    beginTurn(steady.battle, fighterIn(steady.battle, 'a'), rolls());
    expect(still(steady.foe)).toBe(false);

    const construct = stoned('5.2.1', { type: 'construct' });
    expect(savesOf(construct.beats, 'foe')).toEqual([]);
    expect([hasCondition(construct.foe, 'restrained'), still(construct.foe)]).toEqual([false, true]);

    const older = stoned('5.1', { saves: [0, 0, 30, 0, 0, 0] });
    expect([hasCondition(older.foe, 'restrained'), still(older.foe)]).toEqual([false, false]);
  });
});
