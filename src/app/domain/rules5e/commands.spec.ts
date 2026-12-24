import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { conditionsOf } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import type { Creature, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;
const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

/** A caster of the spells named, each at a level there are slots for. */
function caster(spells: Readonly<Record<string, number>>): Partial<Creature> {
  const casting: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'wis',
    dc: 13,
    bonus: 5,
    spells: Object.entries(spells).map(([spell, slot]) => ({ spell, slot })),
    slots: { 1: 4, 2: 3, 3: 3, 4: 3 },
  };
  return { actions: [casting], scores: [10, 10, 10, 10, 16, 10] };
}

/** One that casts, and a foe five cells off unless put elsewhere, the foe having failed its save against a word. */
function commanded(edition: RulesEdition, word: string, foe: Partial<Creature> = {}, col = 10) {
  const battle = battleOf(
    [
      ['me', dummy(caster({ command: 1 })), 5, 10],
      ['foe', dummy({ hp: 200, ...foe }), col, 10],
    ],
    { edition }
  );
  const [me, one] = ['me', 'foe'].map((id) => fighterIn(battle, id));
  beginTurn(battle, me, rolls());
  const cast = doByHand(battle, me, { key: `action/spell/command/1/${word}`, targets: ['foe'] }, rolls([1, 20]));
  endTurn(battle, me, rolls());
  return { battle, me, foe: one, cast };
}

const beatsOf = <K extends Beat['is']>(beats: readonly Beat[], is: K): Extract<Beat, { is: K }>[] =>
  beats.filter((one): one is Extract<Beat, { is: K }> => one.is === is);
const isOver = ({ spent }: Fighter): boolean => spent.action === true && spent.bonus === true;
const isCommanded = (one: Fighter): boolean => one.effects.some((effect) => effect.boon?.obeys);
const mayAct = (battle: Battle, one: Fighter): boolean => usesOf(battle, one, 'action').length > 0;

describe('one commanded with a word', () => {
  it.each(EDITIONS)('is cast at in any of five ways, and does nothing of it before its own turn (%s)', (edition) => {
    const { battle, me, foe } = commanded(edition, 'grovel');
    beginTurn(battle, me, rolls());
    const ways = handUsesOf(battle, me).flatMap((use) => (use.name === 'command' && use.slot === 1 ? [use.way] : []));
    expect(ways).toEqual(['approach', 'drop', 'flee', 'grovel', 'halt']);
    expect([conditionsOf(foe), isCommanded(foe)]).toEqual([[], true]);
  });

  it.each(EDITIONS)('comes straight up to whoever told it to, its turn over beside them (%s)', (edition) => {
    const { battle, foe } = commanded(edition, 'approach', {}, 10);
    const beats = beginTurn(battle, foe, rolls());
    expect(beatsOf(beats, 'obey')).toEqual([{ is: 'obey', who: 'foe', from: 'me', name: 'command', word: 'approach' }]);
    expect(foe.at).toBe(at(6, 10));
    expect(isOver(foe)).toBe(true);
    endTurn(battle, foe, rolls());
    expect(isCommanded(foe)).toBe(false);
  });

  it.each(EDITIONS)('goes on with its turn where it cannot come all the way (%s)', (edition) => {
    const { battle, foe } = commanded(edition, 'approach', {}, 14);
    beginTurn(battle, foe, rolls());
    expect(foe.at).toBe(at(8, 10));
    expect([isOver(foe), mayAct(battle, foe)]).toEqual([false, true]);
  });

  it.each([
    ['5.1', true],
    ['5.2.1', false],
  ] as const)('has the spell end on it only by the older rules where it cannot move to come (%s)', (edition, ends) => {
    const { battle, foe } = commanded(edition, 'approach', { speed: { walk: 0 } });
    const beats = beginTurn(battle, foe, rolls());
    expect(beatsOf(beats, 'obey').map(({ lost }) => lost === true)).toEqual([ends]);
    expect([isCommanded(foe), isOver(foe)]).toEqual([!ends, false]);
  });

  it.each(EDITIONS)('drops the weapon it holds and does no more (%s)', (edition) => {
    const { battle, foe } = commanded(edition, 'drop', {
      actions: [{ ...dummy().actions![0], weapon: 'club' } as never],
    });
    const beats = beginTurn(battle, foe, rolls());
    expect(beatsOf(beats, 'disarmed')).toMatchObject([{ who: 'foe', name: 'Club' }]);
    expect(isOver(foe)).toBe(true);
  });

  it.each([
    ['5.1', false],
    ['5.2.1', true],
  ] as const)('with nothing to drop, has its turn to itself by the older rules alone (%s)', (edition, over) => {
    const { battle, foe } = commanded(edition, 'drop', { actions: [] });
    beginTurn(battle, foe, rolls());
    expect(isOver(foe)).toBe(over);
  });

  it.each(EDITIONS)('told to flee, dashes as far off as it can with all of its turn (%s)', (edition) => {
    const { battle, foe } = commanded(edition, 'flee', {}, 6);
    const beats = beginTurn(battle, foe, rolls());
    expect(beatsOf(beats, 'use').flatMap(({ who, name }) => (who === 'foe' ? [name] : []))).toEqual(['Dash']);
    expect(foe.at % COLS).toBe(18);
    expect(isOver(foe)).toBe(true);
  });

  it.each(EDITIONS)('falls prone and does no more (%s)', (edition) => {
    const { battle, foe } = commanded(edition, 'grovel');
    beginTurn(battle, foe, rolls());
    expect([conditionsOf(foe), isOver(foe)]).toEqual([['prone'], true]);
    endTurn(battle, foe, rolls());
    expect(conditionsOf(foe)).toEqual(['prone']);
  });

  it.each([
    ['5.1', false],
    ['5.2.1', true],
  ] as const)('that nothing knocks prone cannot grovel, its turn over by the newer rules (%s)', (edition, over) => {
    const { battle, foe } = commanded(edition, 'grovel', { conditionImmune: ['prone'] });
    beginTurn(battle, foe, rolls());
    expect([conditionsOf(foe), isOver(foe)]).toEqual([[], over]);
  });

  it.each(EDITIONS)('stays where it is and does nothing, told to halt (%s)', (edition) => {
    const { battle, foe } = commanded(edition, 'halt');
    const beats = beginTurn(battle, foe, rolls());
    expect([beatsOf(beats, 'obey')[0].word, isOver(foe), foe.at]).toEqual(['halt', true, at(10, 10)]);
    expect(beatsOf(beats, 'walk')).toEqual([]);
  });

  it.each(EDITIONS)('that made its save has its turn to itself (%s)', (edition) => {
    const { battle, me, foe } = commanded(edition, 'halt');
    foe.effects = [];
    beginTurn(battle, me, rolls());
    doByHand(battle, me, { key: 'action/spell/command/1/halt', targets: ['foe'] }, rolls([20, 20]));
    endTurn(battle, me, rolls());
    expect(beatsOf(beginTurn(battle, foe, rolls()), 'obey')).toEqual([]);
    expect(mayAct(battle, foe)).toBe(true);
  });

  it('is no undead, and understands a language of whoever speaks, by the older rules alone', () => {
    const takes = (edition: RulesEdition, foe: Partial<Creature>): boolean =>
      isCommanded(commanded(edition, 'halt', foe).foe);
    expect(EDITIONS.map((edition) => takes(edition, { type: 'undead' }))).toEqual([false, true]);
    expect(EDITIONS.map((edition) => takes(edition, { tongues: ['draconic'] }))).toEqual([false, true]);
    expect(EDITIONS.map((edition) => takes(edition, { tongues: undefined }))).toEqual([false, true]);
    expect(EDITIONS.map((edition) => takes(edition, { tongues: ['all'] }))).toEqual([true, true]);
  });

  /** What each word is worth to one choosing for itself, turned on a foe so far off. */
  function worths(edition: RulesEdition, foe: Partial<Creature> = {}, col = 10): Record<string, number> {
    const { battle, me, foe: one } = commanded(edition, 'halt', foe, col);
    one.effects = [];
    beginTurn(battle, me, rolls());
    const uses = usesOf(battle, me, 'action').filter(({ cast }) => cast?.spell.id === 'command' && cast.level === 1);
    return Object.fromEntries(uses.map((use) => [use.cast?.way, bestAim(battle, me, use, temperOf(me)).worth]));
  }

  it('is worth the turn it costs to one choosing for itself, and lying prone more than that', () => {
    const { approach, drop, flee, grovel, halt } = worths('5.2.1');
    expect(halt).toBeGreaterThan(0);
    expect([approach, drop, flee]).toEqual([halt, halt, halt]);
    expect(grovel).toBeGreaterThan(halt);
  });

  it('is worth nothing where the turn would be its own for all that', () => {
    expect([14, 6].map((col) => worths('5.2.1', {}, col).approach <= 0)).toEqual([true, true]);
    const bare = { actions: [], conditionImmune: ['prone' as const] };
    const [older, newer] = [worths('5.1', bare), worths('5.2.1', bare)];
    expect([older.drop <= 0, older.grovel <= 0, older.halt > 0]).toEqual([true, true, true]);
    expect([newer.drop, newer.grovel]).toEqual([newer.halt, newer.halt]);
    expect(worths('5.1', { speed: { walk: 0 } }).flee).toBeLessThanOrEqual(0);
  });

  it('is worth nothing to one choosing for itself where the foe is under a word already', () => {
    const { battle, me } = commanded('5.2.1', 'halt');
    beginTurn(battle, me, rolls());
    const uses = usesOf(battle, me, 'action').filter(({ cast }) => cast?.spell.id === 'command');
    expect(uses.map((use) => bestAim(battle, me, use, temperOf(me)).worth).every((worth) => worth <= 0)).toBe(true);
  });
});

describe('one who wavers under a curse', () => {
  /** One laid under the curse that has it waver, and the save it makes as its turn starts. */
  function wavering(edition: RulesEdition, face: number) {
    const battle = battleOf(
      [
        ['me', dummy(caster({ 'bestow-curse': 3 })), 5, 10],
        ['foe', dummy({ hp: 200 }), 6, 10],
      ],
      { edition }
    );
    const [me, foe] = ['me', 'foe'].map((id) => fighterIn(battle, id));
    beginTurn(battle, me, rolls());
    doByHand(battle, me, { key: 'action/spell/bestow-curse/3/turns', targets: ['foe'] }, rolls([1, 20]));
    endTurn(battle, me, rolls());
    return { battle, foe, beats: beginTurn(battle, foe, rolls([face, 20])) };
  }

  it.each([
    ['5.1', 'nothing', false],
    ['5.2.1', 'dodge', true],
  ] as const)('loses its action to %s where it fails its save as its turn starts (%s)', (edition, does, dodges) => {
    const { battle, foe, beats } = wavering(edition, 1);
    expect(beatsOf(beats, 'waver')).toEqual([{ is: 'waver', who: 'foe', name: 'bestow-curse', does }]);
    expect([foe.spent.action, mayAct(battle, foe)]).toEqual([true, false]);
    expect(beatsOf(beats, 'use').some(({ name }) => name === 'Dodge')).toBe(dodges);
  });

  it.each(EDITIONS)('has its turn to itself where it makes that, and saves again the turn after (%s)', (edition) => {
    const { battle, foe, beats } = wavering(edition, 20);
    expect([beatsOf(beats, 'waver'), mayAct(battle, foe)]).toEqual([[], true]);
    endTurn(battle, foe, rolls());
    expect(beatsOf(beginTurn(battle, foe, rolls([1, 20])), 'waver')).toHaveLength(1);
  });
});
