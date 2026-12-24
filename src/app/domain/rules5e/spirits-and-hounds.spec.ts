import { PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { feetBetween, openGround } from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { hasCondition, stopHolding } from '@axe/domain/rules5e/conditions';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { isBarkedAt, takenBySurprise } from '@axe/domain/rules5e/surprise';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 80;
const at = (col: number, row: number): number => row * COLS + col;
const FAIL = [1, 20] as const;
const MADE = [20, 20] as const;

/** So many dice of eight sides that come up five, thrown for the harm before anybody saves against it or is struck at. */
const fives = (count: number) => Array.from({ length: count }, () => [5, 8] as const);

/** One who leaves something beside a foe in open ground, with another foe further off. */
function fight(edition: RulesEdition, spell: string, slot: number, foe: Partial<Creature> = {}): Battle {
  const battle = battleOf(
    [
      ['a', casterOf({ [spell]: slot }, { hp: 60 }), 5, 10],
      ['b', dummy({ hp: 60 }), 4, 10],
      ['foe', dummy({ hp: 90, ...foe }), 10, 10],
      ['foe2', dummy({ hp: 90 }), 20, 10],
    ],
    { edition, ground: openGround(COLS, 20) }
  );
  battle.turn = 'a';
  return battle;
}

const spellIn = (battle: Battle, spell: string, way?: string): Use =>
  usesOf(battle, fighterIn(battle, 'a'), 'action').find(({ cast }) => cast?.spell.id === spell && cast.way === way)!;

/** Has somebody walk on a turn of its own. */
function step(battle: Battle, id: string, way: number[], draw: Draw): Beat[] {
  battle.turn = id;
  fighterIn(battle, id).spent = freshTurn();
  return walk(battle, fighterIn(battle, id), way, 100, draw);
}

/** Has the turn of somebody begin, whatever is left lying about asking of nobody but on that turn. */
function starts(battle: Battle, id: string, draw: Draw): Beat[] {
  return beginTurn(battle, fighterIn(battle, id), draw);
}

const isHeld = (battle: Battle, id: string): boolean => hasCondition(fighterIn(battle, id), 'restrained');

describe('a spirit of an element that holds one creature at a time', () => {
  /** A spirit two spaces wide, the first of them at 13, 10, as one of the four ways of it. */
  function spirit(way = 'of-air', slot = 5): Battle {
    const battle = fight('5.2.1', 'conjure-elemental', slot);
    perform(battle, fighterIn(battle, 'a'), spellIn(battle, 'conjure-elemental', way), { at: at(13, 10) }, rolls());
    return battle;
  }

  it('may be of any of four elements, each harming in its own way', () => {
    const before = fight('5.2.1', 'conjure-elemental', 5);
    const ways = usesOf(before, fighterIn(before, 'a'), 'action');
    expect(ways.flatMap(({ cast }) => (cast?.slot === 5 && cast.way) || [])).toEqual([
      'of-air',
      'of-earth',
      'of-fire',
      'of-water',
    ]);
    const kinds = { 'of-air': 'lightning', 'of-earth': 'thunder', 'of-fire': 'fire', 'of-water': 'cold' };
    for (const [way, kind] of Object.entries(kinds)) {
      const battle = spirit(way);
      expect(dealtTo(starts(battle, 'foe', rolls()), 'foe')).toEqual({});
      expect(
        dealtTo(
          step(
            battle,
            'foe',
            [10, 11, 12, 13].map((col) => at(col, 10)),
            rolls(...fives(8), FAIL)
          ),
          'foe'
        )
      ).toEqual({
        [kind]: 40,
      });
      expect(isHeld(battle, 'foe')).toBe(true);
      expect(dealtTo(starts(battle, 'foe', rolls(FAIL)), 'foe')).toEqual({ [kind]: 20 });
    }
  });

  it('asks a save of whoever goes into its space, and not of one that only goes by beside it', () => {
    const battle = spirit();
    expect(
      step(
        battle,
        'foe',
        [10, 11, 12].map((col) => at(col, 10)),
        rolls()
      ).some(({ is }) => is === 'save')
    ).toBe(false);
    const beats = step(battle, 'foe', [at(12, 10), at(13, 10)], rolls(...fives(8), MADE));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'save', who: 'foe', ability: 'dex', made: true }));
    expect([dealtTo(beats, 'foe'), isHeld(battle, 'foe')]).toEqual([{}, false]);
  });

  it('asks one of whoever starts a turn within 5 feet of it, but of none of the side it was called up by', () => {
    const battle = spirit();
    fighterIn(battle, 'foe').at = at(12, 9);
    fighterIn(battle, 'b').at = at(12, 11);
    expect(dealtTo(starts(battle, 'b', rolls(FAIL)), 'b')).toEqual({});
    expect(dealtTo(starts(battle, 'foe', rolls(...fives(8), FAIL)), 'foe')).toEqual({ lightning: 40 });
  });

  it('has a foe save only as its caster has it do so, who may wait for another', () => {
    const make = (): Battle => {
      const battle = spirit();
      fighterIn(battle, 'foe').at = at(12, 9);
      fighterIn(battle, 'b').at = at(12, 11);
      return battle;
    };
    const begin = (id: string, picks: string[]) =>
      askedThrough(make, (on) => starts(on, id, rolls(...fives(8), FAIL)), rolls(...fives(8), FAIL), picks);
    const about = { is: 'forces', who: 'foe', name: 'conjure-elemental' };
    const [had, spared] = [begin('foe', ['forces']), begin('foe', [PASS])];
    expect(had.asked).toEqual([expect.objectContaining({ who: 'a', about })]);
    expect([isHeld(had.battle, 'foe'), isHeld(spared.battle, 'foe')]).toEqual([true, false]);
    expect(begin('b', []).asked).toEqual([]);
  });

  it('asks nothing of a second while it holds one, and does again once it holds nobody', () => {
    const battle = spirit();
    fighterIn(battle, 'foe').at = at(12, 9);
    fighterIn(battle, 'foe2').at = at(15, 10);
    starts(battle, 'foe', rolls(...fives(8), FAIL));
    expect(dealtTo(starts(battle, 'foe2', rolls(FAIL)), 'foe2')).toEqual({});
    expect(dealtTo(starts(battle, 'foe', rolls(MADE, MADE)), 'foe')).toEqual({});
    expect(isHeld(battle, 'foe')).toBe(false);
    expect(dealtTo(starts(battle, 'foe2', rolls(...fives(8), FAIL)), 'foe2')).toEqual({ lightning: 40 });
  });

  it('asks one save at a start of a turn: that to be held, or that to be free of it', () => {
    const battle = spirit();
    fighterIn(battle, 'foe').at = at(12, 9);
    const saves = (beats: readonly Beat[]): number => beats.filter(({ is }) => is === 'save').length;
    expect(saves(starts(battle, 'foe', rolls(...fives(8), FAIL)))).toBe(1);
    expect(saves(starts(battle, 'foe', rolls(FAIL)))).toBe(1);
    expect(isHeld(battle, 'foe')).toBe(true);
    expect(saves(starts(battle, 'foe', rolls(MADE, MADE)))).toBe(1);
    expect(isHeld(battle, 'foe')).toBe(false);
  });

  it('deals a die more of both harms for each level over the fifth', () => {
    const battle = spirit('of-fire', 6);
    fighterIn(battle, 'foe').at = at(12, 9);
    expect(dealtTo(starts(battle, 'foe', rolls(...fives(9), FAIL)), 'foe')).toEqual({ fire: 45 });
    expect(dealtTo(starts(battle, 'foe', rolls(FAIL)), 'foe')).toEqual({ fire: 25 });
  });

  it('lets go of whom it holds as the spell ends', () => {
    const battle = spirit();
    fighterIn(battle, 'foe').at = at(12, 9);
    starts(battle, 'foe', rolls(...fives(8), FAIL));
    stopHolding(battle, fighterIn(battle, 'a'));
    expect([isHeld(battle, 'foe'), battle.standing]).toEqual([false, []]);
  });

  it('is put beside a foe by one that plays itself, one at a time, and as what harms that foe the most', () => {
    const battle = fight('5.2.1', 'conjure-elemental', 5, { immune: ['lightning'], resists: ['thunder', 'fire'] });
    battle.fighters = battle.fighters.filter(({ id }) => id !== 'foe2');
    const a = fighterIn(battle, 'a');
    const looks = (way: string) => bestAim(battle, a, spellIn(battle, 'conjure-elemental', way), temperOf(a));
    const [air, fire, water] = ['of-air', 'of-fire', 'of-water'].map((way) => looks(way).worth);
    expect(water).toBeGreaterThan(fire);
    expect(fire).toBeGreaterThan(air);
    const spot = looks('of-water').aim.at!;
    expect(feetBetween(battle.ground.grid, { at: spot, span: 2 }, fighterIn(battle, 'foe'))).toBeLessThanOrEqual(5);
  });
});

describe('a hound nobody sees that keeps watch', () => {
  /** A hound beside the first foe, in the space at 11, 10. */
  function hound(edition: RulesEdition, foe: Partial<Creature> = {}): Battle {
    const battle = fight(edition, 'faithful-hound', 4, foe);
    perform(battle, fighterIn(battle, 'a'), spellIn(battle, 'faithful-hound'), { at: at(11, 10) }, rolls());
    return battle;
  }

  /** Has the turn of the caster come round again. */
  function next(battle: Battle, draw: Draw): Beat[] {
    const a = fighterIn(battle, 'a');
    endTurn(battle, a, rolls());
    battle.round++;
    return beginTurn(battle, a, draw);
  }

  it('bites one foe beside it as each turn of its caster’s begins: at an attack, or against a save by the newer', () => {
    const old = hound('5.1');
    expect(old.fighters.map(({ hp }) => hp)).toEqual([60, 60, 90, 90]);
    const beats = next(old, rolls(...fives(4), [10, 20], [10, 20]));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'attack', who: 'a', target: 'foe', hit: true }));
    expect(dealtTo(beats, 'foe')).toEqual({ piercing: 20 });
    expect(dealtTo(next(old, rolls(...fives(4), [2, 20], [2, 20])), 'foe')).toEqual({});
    const late = hound('5.2.1');
    const asked = next(late, rolls(...fives(4), FAIL));
    expect(asked).toContainEqual(expect.objectContaining({ is: 'save', who: 'foe', ability: 'dex', made: false }));
    expect(dealtTo(asked, 'foe')).toEqual({ force: 20 });
    expect(dealtTo(next(late, rolls(...fives(4), MADE)), 'foe')).toEqual({});
  });

  it('strikes from its own space unseen, whatever its caster could see or do from its own', () => {
    const battle = hound('5.1');
    const a = fighterIn(battle, 'a');
    a.effects.push({ name: 'Dust', from: 'foe', condition: 'blinded' });
    const attack = next(battle, rolls(...fives(4), [3, 20], [15, 20])).find((beat) => beat.is === 'attack');
    expect(attack).toEqual(
      expect.objectContaining({ hit: true, roll: expect.objectContaining({ mode: 'advantage' }) })
    );
  });

  it('bites nobody of its caster’s side, nor any foe further off', () => {
    for (const edition of EDITIONS) {
      const battle = hound(edition);
      fighterIn(battle, 'b').at = at(11, 11);
      fighterIn(battle, 'foe').at = at(9, 10);
      expect(next(battle, rolls(FAIL)).filter(({ is }) => is === 'hurt' || is === 'attack')).toEqual([]);
    }
  });

  it('goes once its caster is too far from it: over 100 feet by the older books, and over 300 by the newer', () => {
    for (const [edition, stays, leaves] of [
      ['5.1', 31, 32],
      ['5.2.1', 71, 72],
    ] as const) {
      const battle = hound(edition);
      const a = fighterIn(battle, 'a');
      a.at = at(stays, 10);
      next(battle, rolls());
      expect(battle.standing).toHaveLength(1);
      a.at = at(leaves, 10);
      next(battle, rolls());
      expect(battle.standing).toHaveLength(0);
    }
  });

  it('may be sent up to 30 feet on by an action of a later turn, by the newer books alone', () => {
    for (const edition of EDITIONS) {
      const battle = hound(edition);
      const a = fighterIn(battle, 'a');
      a.spent = freshTurn();
      next(battle, rolls());
      const shift = usesOf(battle, a, 'action').find(({ action }) => action.kind === 'shift');
      expect(shift !== undefined).toBe(edition === '5.2.1');
      if (!shift) continue;
      perform(battle, a, shift, { at: at(17, 10) }, rolls());
      expect([battle.standing[0].centre, a.spent.action]).toEqual([at(17, 10), true]);
    }
  });

  it('keeps its side from being taken by surprise by any but the tiny within 30 feet of it', () => {
    for (const edition of EDITIONS) {
      const battle = hound(edition);
      const party = battle.fighters.filter(({ side }) => side === 'party');
      const comers = battle.fighters.filter(({ side }) => side === 'foes');
      for (const one of comers) one.hidden = 25;
      const caught = (): string[] => takenBySurprise(battle, party, comers).map(({ id }) => id);
      expect(caught()).toEqual([]);
      const [foe, foe2] = comers;
      foe.at = at(18, 10);
      expect([isBarkedAt(battle, foe), isBarkedAt(battle, foe2), caught()]).toEqual([false, false, ['a', 'b']]);
      foe.at = at(17, 10);
      expect([isBarkedAt(battle, foe), caught()]).toEqual([true, []]);
      foe.creature = { ...foe.creature, size: 'tiny' };
      expect(caught()).toEqual(['a', 'b']);
    }
  });

  it('barks at none of the side it was left by', () => {
    const battle = hound('5.1');
    const [b, foe] = ['b', 'foe'].map((id) => fighterIn(battle, id));
    b.at = at(10, 11);
    expect([isBarkedAt(battle, b), isBarkedAt(battle, foe)]).toEqual([false, true]);
  });

  it('is put beside a foe by those who play themselves, and not where there is none to bite', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition, 'faithful-hound', 4);
      const a = fighterIn(battle, 'a');
      const worth = (who: Fighter): number =>
        bestAim(battle, who, spellIn(battle, 'faithful-hound'), temperOf(who)).worth;
      expect(worth(a)).toBeGreaterThan(0);
      fighterIn(battle, 'foe').at = at(60, 10);
      fighterIn(battle, 'foe2').at = at(61, 10);
      expect(worth(a)).toBeLessThanOrEqual(0);
    }
  });
});
