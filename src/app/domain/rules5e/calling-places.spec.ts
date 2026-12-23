import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { castsOf } from '@axe/domain/rules5e/blows';
import { callingPlaces } from '@axe/domain/rules5e/calling-places';
import { asideUsesOf, doAside, mayDoAside } from '@axe/domain/rules5e/casting-aside';
import { takeStep } from '@axe/domain/rules5e/choose';
import { cellsToPutAt, doByHand, type HandUse, handUsesOf, likeliestCell, takenBy } from '@axe/domain/rules5e/hand';
import { isClearOf, placeSpotsBy, placesPutBy, placeUnder } from '@axe/domain/rules5e/hand-places';
import { bring } from '@axe/domain/rules5e/harm';
import type { AttackAction, DamageKind, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { calledBy } from '@axe/domain/rules5e/summons';
import { perform } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 40;
const at = (col: number, row: number): number => row * COLS + col;
const FAR = at(38, 28);

/** Somebody who knows a spell in the middle of open ground, with a foe off in the corner or where that is put. */
function hall(edition: RulesEdition, spell: string, slot: number, foe = FAR): Battle {
  const battle = battleOf(
    [
      ['a', casterOf({ [spell]: slot }), 10, 10],
      ['foe', dummy({ hp: 200 }), foe % COLS, Math.floor(foe / COLS)],
    ],
    { edition, ground: openGround(COLS, 30) }
  );
  return battle;
}

const useOf = (battle: Battle, spell: string, way?: string): HandUse =>
  handUsesOf(battle, fighterIn(battle, 'a')).find(
    (use) => use.name === spell && use.sort === 'spell' && (way === undefined || use.way === way)
  )!;
const calledIn = (battle: Battle): Fighter[] => battle.fighters.filter(({ called }) => called);
const feetOff = (battle: Battle, one: Fighter, other = 'a'): number =>
  feetBetween(battle.ground.grid, fighterIn(battle, other), one);

describe('where one called up by hand appears', () => {
  it.each([
    ['5.2.1', 'summon-dragon', 5, 60],
    ['5.2.1', 'giant-insect', 4, 60],
    ['5.2.1', 'find-steed', 2, 30],
    ['5.1', 'unseen-servant', 1, 60],
    ['5.2.1', 'floating-disk', 1, 30],
  ] as const)('is a cell chosen for %s %s, no farther than it reaches', (edition, spell, slot, feet) => {
    const battle = hall(edition, spell, slot);
    const a = fighterIn(battle, 'a');
    const { key, asks } = useOf(battle, spell);
    expect(asks).toBe('place');
    const cells = cellsToPutAt(battle, a, key);
    const last = at(10 + feet / 5, 10);
    expect([cells.includes(last), cells.includes(last + 1), cells.includes(a.at)]).toEqual([true, false, false]);
    expect(doByHand(battle, a, { key, at: last + 1 }, rolls())).toBeNull();
    expect(doByHand(battle, a, { key }, rolls())).toBeNull();
    const beats = doByHand(battle, a, { key, at: last }, rolls())!;
    expect(beats.flatMap((beat) => (beat.is === 'summon' ? [beat.at] : []))).toEqual([last]);
  });

  it('is nowhere a caster that is blinded chooses, where the spell says one that it can see, and anywhere else', () => {
    for (const [spell, slot, isAny] of [
      ['summon-dragon', 5, false],
      ['unseen-servant', 1, true],
    ] as const) {
      const battle = hall('5.2.1', spell, slot);
      const a = fighterIn(battle, 'a');
      bring(battle, a, { is: 'blinded' }, { name: 'blow', by: 'foe' });
      expect([spell, cellsToPutAt(battle, a, useOf(battle, spell).key).length > 0]).toEqual([spell, isAny]);
    }
  });

  it('is as large as it is, and off everybody else', () => {
    const battle = hall('5.2.1', 'summon-dragon', 5, at(14, 10));
    const a = fighterIn(battle, 'a');
    const { key } = useOf(battle, 'summon-dragon');
    expect(takenBy(battle, a, key, at(20, 10))).toEqual({
      cells: [at(20, 10), at(21, 10), at(20, 11), at(21, 11)],
      caught: [],
      comes: true,
    });
    expect(takenBy(battle, a, key, at(13, 10))).toBeNull();
    expect(takenBy(battle, a, key, at(13, 9))).toBeNull();
    expect(takenBy(battle, a, key, at(14, 11))).not.toBeNull();
  });

  it('is behind no wall that shuts the caster off from it', () => {
    const battle = hall('5.1', 'unseen-servant', 1);
    for (let row = 0; row < 30; row++) battle.ground.cells[at(12, row)] |= GROUND.solid | GROUND.opaque;
    const cells = cellsToPutAt(battle, fighterIn(battle, 'a'), useOf(battle, 'unseen-servant').key);
    expect([cells.includes(at(11, 10)), cells.includes(at(13, 10))]).toEqual([true, false]);
  });

  it('is not asked for as a familiar turns into another, which does so where it is', () => {
    const battle = hall('5.1', 'find-familiar', 1);
    const a = fighterIn(battle, 'a');
    battle.fighters.pop();
    const first = asideUsesOf(battle, a).find(({ way }) => way === 'owl@fey')!;
    expect(first.asks).toBe('place');
    expect(mayDoAside(battle, a, { key: first.key, at: at(13, 10) })).toBe(false);
    expect(doAside(battle, a, { key: first.key, at: at(12, 10) }, rolls())).not.toBeNull();
    const [owl] = calledIn(battle);
    owl.at = at(20, 10);
    a.used = {};
    const next = asideUsesOf(battle, a).find(({ way }) => way === 'cat@fey')!;
    expect(next.asks).toBe('nothing');
    expect(doAside(battle, a, { key: next.key }, rolls())).not.toBeNull();
    expect(calledIn(battle).flatMap((one) => (one.dead ? [] : [[one.creature.id, one.at]]))).toEqual([
      ['cat', at(20, 10)],
    ]);
  });

  it('starts out from the nearest cell there is to the one who calls it, for a hand to choose from', () => {
    const battle = hall('5.1', 'unseen-servant', 1);
    const a = fighterIn(battle, 'a');
    const cell = likeliestCell(battle, a, useOf(battle, 'unseen-servant').key)!;
    expect(feetBetween(battle.ground.grid, a, { at: cell, span: 1 })).toBe(5);
  });
});

describe('where several called up at once by hand appear', () => {
  const SPELL = 'animate-objects';

  it('is at as many cells as are chosen, the rest of them about those', () => {
    const battle = hall('5.1', SPELL, 5);
    const a = fighterIn(battle, 'a');
    const { key, asks, most } = useOf(battle, SPELL);
    expect([asks, most]).toEqual(['places', 10]);
    const points = [at(14, 6), at(20, 14)];
    expect(doByHand(battle, a, { key, points }, rolls())).not.toBeNull();
    const all = calledIn(battle);
    expect(all.slice(0, 2).map((one) => one.at)).toEqual(points);
    expect(all.length).toBe(10);
    const near = (one: Fighter): number =>
      Math.min(...points.map((point) => feetBetween(battle.ground.grid, { at: point, span: 1 }, one)));
    expect(all.every((one) => near(one) <= 5)).toBe(true);
    expect(all.filter((one) => feetBetween(battle.ground.grid, { at: points[0], span: 1 }, one) <= 5).length).toBe(5);
  });

  it('is at no cell twice, no more cells than there are of them, none at all, nor any out of reach', () => {
    const battle = hall('5.1', SPELL, 5);
    const a = fighterIn(battle, 'a');
    const { key } = useOf(battle, SPELL);
    const row = (many: number): number[] => Array.from({ length: many }, (_, nth) => at(12 + nth, 10));
    for (const points of [[], [at(12, 10), at(12, 10)], row(11), [at(12, 10), at(35, 10)], [a.at]]) {
      expect(doByHand(battle, a, { key, points }, rolls())).toBeNull();
    }
    expect(doByHand(battle, a, { key, points: row(10) }, rolls())).not.toBeNull();
  });

  it('is put one by one, a cell in one of them being that one', () => {
    const battle = hall('5.1', SPELL, 5);
    const a = fighterIn(battle, 'a');
    const { key } = useOf(battle, SPELL);
    const spots = placeSpotsBy(battle, a, key);
    expect([spots.includes(at(30, 10)), spots.includes(at(35, 10)), spots.includes(a.at)]).toEqual([
      true,
      false,
      false,
    ]);
    const points = [at(14, 6), at(15, 6)];
    expect(placesPutBy(battle, a, key, points)).toMatchObject({
      what: 'creature',
      asked: { most: 10 },
      taken: { cells: points, caught: [], comes: true },
      missing: 0,
      stray: [],
      isFit: true,
    });
    expect(placesPutBy(battle, a, key, [])).toMatchObject({ missing: 1, isFit: false });
    expect(placeUnder(battle, a, key, points, at(15, 6))).toBe(at(15, 6));
    expect(placeUnder(battle, a, key, points, at(16, 6))).toBeNull();
    expect(isClearOf(battle, a, key, points, at(15, 6))).toBe(false);
    expect(isClearOf(battle, a, key, points, at(16, 6))).toBe(true);
  });
});

describe('where several beasts called up at once by hand appear', () => {
  it('is wherever each has room, none of them over another, and no more of them than come', () => {
    const battle = hall('5.1', 'conjure-animals', 3);
    const a = fighterIn(battle, 'a');
    const { key, calls } = handUsesOf(battle, a).find(({ way }) => way === 'cr-1@brown-bear')!;
    expect(calls).toBe(2);
    const put = (...points: number[]): Beat[] | null => doByHand(battle, a, { key, points }, rolls());
    expect(put(at(14, 6), at(15, 7))).toBeNull();
    expect(put(at(14, 6), at(16, 6), at(18, 6))).toBeNull();
    expect(put(at(14, 6), at(16, 6))).not.toBeNull();
    expect(calledIn(battle).map((one) => one.at)).toEqual([at(14, 6), at(16, 6)]);
  });
});

describe('where one who acts by itself has those come that it calls up', () => {
  const calledFor = (edition: RulesEdition, spell: string, slot: number, foe: number): Battle => {
    const battle = hall(edition, spell, slot, foe);
    const a = fighterIn(battle, 'a');
    for (let n = 0; n < 6 && calledIn(battle).length < 1; n++) takeStep(battle, a, rolls());
    return battle;
  };

  it('is beside a foe, as many of them as have room there, for those that strike from beside', () => {
    const battle = calledFor('5.1', 'animate-objects', 5, at(18, 10));
    const all = calledIn(battle);
    expect(all.length).toBeGreaterThanOrEqual(10);
    expect(all.filter((one) => feetOff(battle, one, 'foe') <= 5).length).toBe(8);
  });

  it('is no farther than the spell reaches, however far off the foe is', () => {
    const battle = hall('5.2.1', 'find-steed', 2, at(30, 10));
    const a = fighterIn(battle, 'a');
    const use = castsOf(battle, a, 'action').find((one) => one.cast?.spell.id === 'find-steed')!;
    perform(battle, a, use, { at: at(28, 10) }, rolls());
    expect(calledIn(battle).length).toBe(1);
    expect(feetOff(battle, calledIn(battle)[0])).toBeLessThanOrEqual(30);
  });

  it('is elsewhere once a foe, or whoever calls it, is elsewhere, and once somebody stands there', () => {
    const battle = hall('5.2.1', 'summon-dragon', 5, at(16, 10));
    const [a, foe] = [fighterIn(battle, 'a'), fighterIn(battle, 'foe')];
    const { cast } = castsOf(battle, a, 'action').find((one) => one.cast?.spell.id === 'summon-dragon')!;
    const beast = { called: { id: 'wolf' }, creature: rulesShelf('5.1').monster('wolf') };
    const place = (): number => callingPlaces(battle, a, cast!.spell, [beast])[0];
    expect(place()).toBe(at(15, 10));
    foe.at = at(10, 16);
    expect(place()).toBe(at(10, 15));
    a.at = at(10, 20);
    expect(place()).toBe(at(10, 17));
    battle.fighters.push({ ...foe, id: 'other', at: at(10, 17), side: 'party' });
    expect(place()).toBe(at(9, 17));
  });

  it('is as near a foe as the spell reaches, where that is out of its reach', () => {
    const wolf = { called: { id: 'wolf' }, creature: rulesShelf('5.1').monster('wolf') };
    for (const [foe, place] of [
      [at(38, 10), at(22, 10)],
      [at(10, 28), at(10, 22)],
    ]) {
      const battle = hall('5.2.1', 'summon-dragon', 5, foe);
      const a = fighterIn(battle, 'a');
      const { cast } = castsOf(battle, a, 'action').find((one) => one.cast?.spell.id === 'summon-dragon')!;
      const [one] = callingPlaces(battle, a, cast!.spell, [wolf]);
      expect([feetOff(battle, { ...a, id: 'x', at: one }), one]).toEqual([60, place]);
    }
  });

  it('is off its foes for one that strikes from afar, which has a shot at them there', () => {
    const battle = hall('5.1', 'conjure-animals', 3, at(14, 10));
    const { cast } = castsOf(battle, fighterIn(battle, 'a'), 'action')[0];
    const bow: AttackAction = {
      kind: 'attack',
      name: 'Bow',
      text: '',
      to: 'ranged',
      bonus: 5,
      range: [80, 320],
      hit: { damage: [{ dice: '2d6', type: 'piercing' }] },
    };
    const archer = { called: { id: 'archer' }, creature: dummy({ actions: [bow] }) };
    const [place] = callingPlaces(battle, fighterIn(battle, 'a'), cast!.spell, [archer]);
    expect(feetBetween(battle.ground.grid, fighterIn(battle, 'foe'), { at: place, span: 1 })).toBe(30);
  });

  it('is about whoever calls one that does nothing but serve', () => {
    const battle = hall('5.1', 'unseen-servant', 1, at(16, 10));
    const a = fighterIn(battle, 'a');
    const { cast } = castsOf(battle, a, 'action').find((one) => one.cast?.spell.id === 'unseen-servant')!;
    const [place] = callingPlaces(battle, a, cast!.spell, calledBy(battle, a, cast!));
    expect(feetBetween(battle.ground.grid, a, { at: place, span: 1 })).toBe(5);
    expect(feetBetween(battle.ground.grid, fighterIn(battle, 'foe'), { at: place, span: 1 })).toBeGreaterThan(5);
  });
});

describe('which dragon one who acts by itself has come', () => {
  it('is one whose breath its foes do not shrug off', () => {
    const forms = (immune: DamageKind[]): string[] => {
      const battle = battleOf([
        ['a', casterOf({ 'summon-dragon': 5 }, { hp: 200, scores: [10, 10, 10, 10, 18, 10] }), 5, 5],
        ['foe', dummy({ hp: 400, immune }), 14, 5],
      ]);
      const beats = takeStep(battle, fighterIn(battle, 'a'), rolls()) ?? [];
      return beats.flatMap((beat) => (beat.is === 'summon' ? [beat.called.block?.form ?? ''] : []));
    };
    expect([forms([]), forms(['fire']), forms(['fire', 'acid', 'lightning', 'poison'])]).toEqual([
      ['fire'],
      ['acid'],
      ['cold'],
    ]);
  });
});
