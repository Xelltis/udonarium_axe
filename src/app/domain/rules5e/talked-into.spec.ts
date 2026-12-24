import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canAct, winnerOf } from '@axe/domain/rules5e/battle';
import { feetBetween, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { conditionsOf, stopHolding } from '@axe/domain/rules5e/conditions';
import { doByHand, DONE_AS_SAID, handUsesOf } from '@axe/domain/rules5e/hand';
import { hurt } from '@axe/domain/rules5e/harm';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { leaveWithFight, say } from '@axe/domain/rules5e/talked-into';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { watchersOf } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const SPELLS = ['suggestion', 'mass-suggestion'] as const;

/** A wide floor with a wall across it that has one way through at its end. */
function walledGround() {
  const ground = openGround(20, 12);
  for (let row = 0; row < 11; row++) ground.cells[row * 20 + 8] = GROUND.solid | GROUND.opaque;
  return ground;
}

/** A mage beside a foe of its, who hears it, by a wall. */
function facing(edition: RulesEdition, spell: string): Battle {
  const battle = battleOf(
    [
      ['mage', casterOf({ [spell]: 6 }, { hp: 200 }), 2, 9],
      ['foe', dummy({ hp: 200 }), 6, 9],
    ],
    { edition, ground: walledGround() }
  );
  battle.turn = 'mage';
  return battle;
}

/** Has the mage talk its foe into something one way, its save failed. */
function talked(edition: RulesEdition, spell: string, way: string, words?: string): Battle & { told: Beat[] } {
  const battle = facing(edition, spell);
  const mage = fighterIn(battle, 'mage');
  const use = usesOf(battle, mage, 'action').find(({ cast }) => cast?.spell.id === spell && cast.way === way)!;
  const asked = words === undefined ? {} : { asked: { of: [], words: [words] } };
  const told = perform(battle, mage, use, { targets: ['foe'], ...asked }, rolls([1, 20]));
  return Object.assign(battle, { told });
}

/** Has a turn of somebody go by from its start to its end, and tells what it did and of it. */
function turnOf(battle: Battle, id: string): Beat[] {
  const who = fighterIn(battle, id);
  const beats = beginTurn(battle, who, rolls());
  for (let step = takeStep(battle, who, rolls()); step; step = takeStep(battle, who, rolls())) beats.push(...step);
  return [...beats, ...endTurn(battle, who, rolls())];
}

const cases = EDITIONS.flatMap((edition) => SPELLS.map((spell) => [spell, edition] as const));

describe('one talked into leaving', () => {
  it.each(cases)(
    'is there still, and goes off on its own feet till it is out of sight, by %s of %s',
    (spell, edition) => {
      const battle = talked(edition, spell, 'leave');
      const [mage, foe] = [fighterIn(battle, 'mage'), fighterIn(battle, 'foe')];
      expect([foe.gone, conditionsOf(foe)]).toEqual([undefined, edition === '5.1' ? [] : ['charmed']]);
      const before = feetBetween(battle.ground.grid, foe, mage);
      const beats = turnOf(battle, 'foe');
      expect(beats).toContainEqual({ is: 'obey', who: 'foe', from: 'mage', name: spell, word: 'leave' });
      expect(beats.some(({ is }) => is === 'attack')).toBe(false);
      expect(feetBetween(battle.ground.grid, foe, mage)).toBeGreaterThan(before);
      for (let turn = 0; turn < 5 && !foe.gone; turn++) turnOf(battle, 'foe');
      expect([foe.gone, winnerOf(battle)]).toEqual([true, 'party']);
      expect(foe.effects.find(({ name }) => name === 'gone')?.turns).toBeGreaterThan(1000);
    }
  );

  it('is there for as long as anybody it is against has it in sight', () => {
    const battle = Object.assign(talked('5.1', 'suggestion', 'leave'), { ground: openGround(20, 12) });
    for (let turn = 0; turn < 4; turn++) turnOf(battle, 'foe');
    expect(fighterIn(battle, 'foe').gone).toBeUndefined();
  });

  it('comes back as the caster of the one that takes concentration lets go of it', () => {
    const battle = talked('5.2.1', 'suggestion', 'leave');
    const [mage, foe] = [fighterIn(battle, 'mage'), fighterIn(battle, 'foe')];
    for (let turn = 0; turn < 6 && !foe.gone; turn++) turnOf(battle, 'foe');
    expect(foe.gone).toBe(true);
    stopHolding(battle, mage);
    expect(foe.gone).toBeUndefined();
  });

  it('does as it likes again once the side of the caster hurts it, and goes on where another does', () => {
    for (const [spell, edition] of cases) {
      const battle = talked(edition, spell, 'leave');
      const foe = fighterIn(battle, 'foe');
      hurt(battle, foe, [{ type: 'fire', amount: 1 }], { by: 'foe', name: 'x' }, rolls());
      expect(foe.effects.some(({ boon }) => boon?.obeys)).toBe(true);
      hurt(battle, foe, [{ type: 'fire', amount: 1 }], { by: 'mage', name: 'x' }, rolls());
      expect([foe.effects.some(({ boon }) => boon?.obeys), conditionsOf(foe)]).toEqual([false, []]);
    }
  });

  it('is gone as the fight it is on its way out of is over, for as long as it keeps to that', () => {
    const battle = talked('5.2.1', 'suggestion', 'leave');
    const foe = fighterIn(battle, 'foe');
    expect(leaveWithFight(battle).map(({ id }) => id)).toEqual(['foe']);
    expect([foe.gone, foe.effects.find(({ name }) => name === 'gone')?.turns]).toEqual([true, 4800]);
    expect(leaveWithFight(battle)).toEqual([]);
  });

  it('stays there after a fight where it was talked out of fighting only, is dead, or is of the party', () => {
    const only = talked('5.2.1', 'suggestion', 'stop');
    expect([leaveWithFight(only), fighterIn(only, 'foe').gone]).toEqual([[], undefined]);
    const dead = talked('5.2.1', 'suggestion', 'leave');
    fighterIn(dead, 'foe').dead = true;
    expect(leaveWithFight(dead)).toEqual([]);
    const ours = talked('5.2.1', 'suggestion', 'leave');
    fighterIn(ours, 'foe').side = 'party';
    expect(leaveWithFight(ours)).toEqual([]);
  });
});

describe('one talked out of fighting', () => {
  it.each(cases)('is on its guard and strikes nobody, though it is able to, by %s of %s', (spell, edition) => {
    const battle = talked(edition, spell, 'stop');
    const [mage, foe] = [fighterIn(battle, 'mage'), fighterIn(battle, 'foe')];
    mage.at = foe.at - 1;
    const beats = turnOf(battle, 'foe');
    expect(beats.some(({ is }) => is === 'attack')).toBe(false);
    expect([canAct(foe), foe.dodging, foe.at]).toEqual([true, true, 9 * 20 + 6]);
    expect(watchersOf(battle, mage)).toEqual([]);
    expect(winnerOf(battle)).toBe('party');
  });
});

describe('one told what to do in words', () => {
  const WORDS = 'Fetch the key and bring it to me.';

  it.each(cases)('is told of, and does it by hand, till it is done with it, by %s of %s', (spell, edition) => {
    const battle = talked(edition, spell, 'words', `  ${WORDS} `);
    const foe: Fighter = fighterIn(battle, 'foe');
    expect(battle.told).toContainEqual({ is: 'said', who: 'mage', to: 'foe', name: spell, words: WORDS });
    expect(foe.effects.find(({ boon }) => boon?.worded)?.words).toBe(WORDS);
    beginTurn(battle, foe, rolls());
    const done = handUsesOf(battle, foe).find(({ name }) => name === DONE_AS_SAID)!;
    expect(doByHand(battle, foe, { key: done.key }, rolls())).not.toBeNull();
    expect([foe.effects, handUsesOf(battle, foe).some(({ name }) => name === DONE_AS_SAID)]).toEqual([[], false]);
  });

  it('keeps to what it was told first, and takes no words of one for those of another', () => {
    const battle = talked('5.1', 'mass-suggestion', 'words', WORDS);
    const [mage, foe] = [fighterIn(battle, 'mage'), fighterIn(battle, 'foe')];
    foe.effects.push({ name: 'mass-suggestion', from: 'other', boon: { worded: true } });
    expect(say(battle, mage, battle.spellOf('mass-suggestion')!, 'Go home.')).toEqual([]);
    expect(foe.effects.map(({ words }) => words)).toEqual([WORDS, undefined]);
  });

  it('is told so by a hand alone, and never without the words', () => {
    const battle = facing('5.2.1', 'suggestion');
    const mage = fighterIn(battle, 'mage');
    const { key, asking } = handUsesOf(battle, mage).find(({ way, isReady }) => way === 'words' && isReady)!;
    expect(asking).toEqual({ of: [], most: 1, words: true, says: 'deed' });
    expect(doByHand(battle, mage, { key, targets: ['foe'] }, rolls([1, 20]))).toBeNull();
    const asked = { of: [], words: [WORDS] };
    expect(doByHand(battle, mage, { key, targets: ['foe'], asked }, rolls([1, 20]))).not.toBeNull();
    const by = facing('5.2.1', 'suggestion');
    const beats = turnOf(by, 'mage');
    expect(beats).toContainEqual(expect.objectContaining({ is: 'use', spell: 'suggestion' }));
    expect(fighterIn(by, 'foe').effects.some(({ boon }) => boon?.worded)).toBe(false);
  });
});
