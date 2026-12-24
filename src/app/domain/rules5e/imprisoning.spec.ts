import { type Battle, type Beat, type Fighter, freshTurn, isImprisoned } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import { goBreathless } from '@axe/domain/rules5e/breath';
import { isOnAnotherPlane, mayComeBack } from '@axe/domain/rules5e/casting-aside';
import { isUnfound, isUnwatched, knowsAbout } from '@axe/domain/rules5e/closed-minds';
import { hasCondition, isUnteleported, speedOf } from '@axe/domain/rules5e/conditions';
import { dispelAt } from '@axe/domain/rules5e/dispel';
import { broughtBy } from '@axe/domain/rules5e/grappling';
import { handUsesOf, mayDo } from '@axe/domain/rules5e/hand';
import { thingsToAimAt } from '@axe/domain/rules5e/hand-things';
import { bring, pushTo, shove, wayShoved } from '@axe/domain/rules5e/harm';
import { imprisonmentOn, placesOfPrison, prisonIdOf, release } from '@axe/domain/rules5e/imprisoning';
import { restLong } from '@axe/domain/rules5e/resting';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Asked } from '@axe/domain/rules5e/telling';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { mayRouse, perform, usesOf } from '@axe/domain/rules5e/uses';
import { mayStepTo, walk } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const at = (col: number, row: number): number => row * 20 + col;
const HARDY = { hp: 200 };
const WAYS = ['burial', 'chaining', 'hedged-prison', 'minimus-containment', 'slumber'];

/** Somebody that has imprisoned a foe, by a way, with the face the foe saves with. */
function imprison(edition: RulesEdition, way: string, face = 2) {
  const battle = battleOf(
    [
      ['me', casterOf({ imprisonment: 9 }, HARDY), 5, 5],
      ['foe', dummy(HARDY), 7, 5],
      ['foe2', dummy(HARDY), 8, 5],
    ],
    { edition }
  );
  battle.leisure = true;
  const me = fighterIn(battle, 'me');
  const foe = fighterIn(battle, 'foe');
  return { battle, me, foe, beats: cast(battle, me, way, face) };
}

function cast(battle: Battle, me: Fighter, way: string, face: number, asked?: Asked, at = 'foe'): Beat[] {
  me.spent = freshTurn();
  me.used = {};
  const use = usesOf(battle, me, 'action').find((one) => one.cast?.spell.id === 'imprisonment' && one.cast.way === way);
  if (!use) throw new Error(`no ${way}`);
  return perform(battle, me, use, { targets: [at], ...(asked ? { asked } : {}) }, rolls([face, 20]));
}

/** Passes some turns of a creature. */
function passes(battle: Battle, one: Fighter, turns: number): void {
  for (let turn = 0; turn < turns; turn++) {
    beginTurn(battle, one, rolls());
    endTurn(battle, one, rolls());
  }
}

const by = (level: number) => ({ name: 'dispel-magic', level, plus: 5, dc: 15 });

describe.each(EDITIONS)('one imprisoned by %s', (edition) => {
  it.each(['burial', 'hedged-prison', 'minimus-containment'])('is out of the fight for good by %s', (way) => {
    const { battle, foe } = imprison(edition, way);
    passes(battle, foe, 20);
    expect(foe.gone).toBe(true);
  });

  it('is held in chains nothing moves it from', () => {
    const { battle, me, foe } = imprison(edition, 'chaining');
    passes(battle, foe, 20);
    expect([foe.gone, hasCondition(foe, 'restrained'), speedOf(battle, foe)]).toEqual([undefined, true, 0]);
    expect(shove(battle, me, foe, 10, { name: 'x' }, rolls())).toEqual([]);
    expect(mayStepTo(battle, foe, at(7, 8), 60)).toBe(false);
    bring(battle, foe, { is: 'grappled' }, { name: 'x', by: 'me' });
    me.at = at(6, 5);
    me.spent = freshTurn();
    fighterIn(battle, 'foe2').reacted = foe.reacted = true;
    walk(battle, me, [at(6, 5), at(6, 5 + 1), at(6, 5 + 2)], FEET_A_CELL * 2, rolls());
    expect(foe.at).toBe(at(7, 5));
  });

  it('is moved in chains by nobody, whether pushed, carried off or teleporting', () => {
    const { battle, me, foe } = imprison(edition, 'chaining');
    expect(wayShoved(battle, me, foe, 10).way).toEqual([foe.at]);
    expect(pushTo(battle, foe, [foe.at, at(7, 6)])).toEqual([]);
    bring(battle, foe, { is: 'grappled' }, { name: 'x', by: 'me' });
    expect(broughtBy(battle, me)).toEqual([]);
    foe.creature = casterOf({ 'misty-step': 2 }, HARDY);
    foe.spent = freshTurn();
    const steps = () => usesOf(battle, foe, 'bonus').some(({ cast }) => cast?.spell.id === 'misty-step');
    expect(steps()).toBe(false);
    foe.effects = [];
    expect(steps()).toBe(true);
  });

  it('sleeps, and nobody wakes it', () => {
    const { battle, foe } = imprison(edition, 'slumber');
    passes(battle, foe, 20);
    expect(hasCondition(foe, 'unconscious')).toBe(true);
    expect(mayRouse(battle, fighterIn(battle, 'foe2'), foe)).toBe(false);
  });

  it('is freed by magic of the ninth level alone', () => {
    const { battle, foe } = imprison(edition, 'chaining');
    const friend = fighterIn(battle, 'foe2');
    expect(dispelAt(battle, friend, by(8), 'foe', rolls([20, 20]))).toEqual([]);
    expect(hasCondition(foe, 'restrained')).toBe(true);
    dispelAt(battle, friend, by(9), 'foe', rolls());
    expect([foe.effects, mayStepTo(battle, foe, at(7, 8), 60)]).toEqual([[], true]);
  });

  it.each(WAYS)('is freed out of %s by magic of the ninth level turned on what holds it', (way) => {
    const { battle, foe } = imprison(edition, way);
    const [friend, id] = [fighterIn(battle, 'foe2'), prisonIdOf('foe')];
    expect(dispelAt(battle, friend, by(8), id, rolls([20, 20]))).toEqual([]);
    expect(dispelAt(battle, friend, { ...by(9), one: true }, id, rolls())).toEqual([]);
    expect(isImprisoned(foe)).toBe(true);
    dispelAt(battle, friend, by(9), id, rolls());
    expect([foe.gone, foe.effects.filter(({ condition }) => condition !== 'prone')]).toEqual([undefined, []]);
    expect(dispelAt(battle, friend, by(9), id, rolls())).toEqual([]);
  });

  it('is got at where it was shut in or by who shut it in, and only by the latter out of a prison elsewhere', () => {
    const placesIn = (way: string): number[] => {
      const { battle, foe } = imprison(edition, way);
      return placesOfPrison(battle, foe).map((one) => one.at);
    };
    expect(placesIn('burial')).toEqual([at(7, 5), at(5, 5)]);
    expect(placesIn('hedged-prison')).toEqual([at(5, 5)]);
    const { battle, me, foe } = imprison(edition, 'hedged-prison');
    me.gone = true;
    expect(placesOfPrison(battle, foe).map((one) => one.at)).toEqual([at(7, 5)]);
    expect(placesOfPrison(battle, me)).toEqual([]);
  });

  it('is what a hand turns dispelling at the ninth level on, and nothing lower nor any blow', () => {
    const { battle } = imprison(edition, 'burial');
    const friend = fighterIn(battle, 'foe2');
    friend.creature = casterOf({ 'dispel-magic': 3, disintegrate: 6 }, HARDY);
    friend.spent = freshTurn();
    const id = prisonIdOf('foe');
    const uses = usesOf(battle, friend, 'action');
    const levels = uses.flatMap((use) =>
      thingsToAimAt(battle, use).some((thing) => thing.id === id) ? [use.cast?.level] : []
    );
    expect(levels).toEqual([9]);
    const lowest = uses.find(({ cast }) => cast?.spell.id === 'dispel-magic' && cast.level === 3);
    expect(lowest).toBeDefined();
    const high = uses.find(({ cast }) => cast?.spell.id === 'dispel-magic' && cast.level === 9);
    if (!high) throw new Error('no dispel magic');
    perform(battle, friend, high, { targets: [id] }, rolls());
    expect(fighterIn(battle, 'foe').gone).toBeUndefined();
  });

  it('keeps in words what is to end it, and is told of', () => {
    const { battle, me, foe } = imprison(edition, 'burial', 20);
    foe.effects = [];
    foe.inured = undefined;
    const asked = { of: [], words: ['  the bell rings  '] };
    const beats = cast(battle, me, 'burial', 2, asked);
    expect(beats).toContainEqual({
      is: 'said',
      who: 'me',
      to: 'foe',
      name: 'imprisonment',
      words: 'the bell rings',
      ends: true,
    });
    expect(imprisonmentOn(foe)?.bound).toEqual({ spell: 'imprisonment', way: 'burial', words: 'the bell rings' });
    expect(release(battle, foe).map(({ is }) => is)).toContain('back');
    expect([foe.gone, foe.effects, release(battle, foe)]).toEqual([undefined, [], []]);
  });

  it('comes back by no spell that goes from plane to plane', () => {
    const { battle, foe, me } = imprison(edition, 'hedged-prison');
    foe.creature = casterOf({ 'plane-shift': 7 }, HARDY);
    expect([isOnAnotherPlane(foe), mayComeBack(battle, foe)]).toEqual([false, false]);
    foe.effects = [{ name: 'gone', from: me.id }];
    expect(isOnAnotherPlane(foe)).toBe(true);
  });

  it('needs no breath, and no divination finds or watches it', () => {
    const { battle, me, foe } = imprison(edition, 'slumber');
    const chokes = (): boolean => {
      foe.effects.push({ name: 'x', from: 'me', boon: { airless: true } });
      goBreathless(battle, foe, edition === '5.1' ? 'start' : 'end', rolls());
      return foe.effects.some(({ stifled, condition }) => stifled !== undefined || condition === 'exhaustion');
    };
    expect(chokes()).toBe(false);
    expect([isUnfound(battle, foe, { by: 'me', divines: true }), isUnwatched(battle, foe, me)]).toEqual([true, true]);
    me.effects.push({ name: 'detect-evil-and-good', from: 'me', boon: { knows: { feet: 60, through: true } } });
    expect(knowsAbout(battle, me, foe)).toEqual([]);
    release(battle, foe);
    foe.effects = [];
    expect([chokes(), isUnfound(battle, foe, { by: 'me', divines: true }), knowsAbout(battle, me, foe).length]).toEqual(
      [true, false, 1]
    );
  });
});

describe('what comes of making the save against being imprisoned', () => {
  it('keeps it off for good, but from others, by 5.1', () => {
    const { battle, me, foe } = imprison('5.1', 'burial', 20);
    expect(foe.gone).toBeUndefined();
    restLong(foe, '5.1');
    cast(battle, me, 'burial', 2);
    expect(foe.gone).toBeUndefined();
    foe.inured = [{ name: 'imprisonment', by: 'another', forGood: true }];
    cast(battle, me, 'burial', 2);
    expect(foe.gone).toBe(true);
  });

  it('keeps it off for a day, whoever casts it, by 5.2.1', () => {
    const { battle, foe } = imprison('5.2.1', 'burial', 20);
    expect(foe.inured).toBeUndefined();
    expect(foe.effects.map(({ boon, turns, bound }) => [boon?.proofToSpells, turns, bound])).toEqual([
      [['imprisonment'], 14400, undefined],
    ]);
    const other = fighterIn(battle, 'foe2');
    other.creature = casterOf({ imprisonment: 9 }, HARDY);
    cast(battle, other, 'burial', 2);
    expect(foe.gone).toBeUndefined();
    dispelAt(battle, other, by(9), 'foe', rolls());
    expect(foe.effects).toHaveLength(1);
    foe.effects = [];
    cast(battle, other, 'burial', 2);
    expect(foe.gone).toBe(true);
  });
});

describe('imprisoning another with the same component', () => {
  it.each([
    ['5.1', 'burial', false],
    ['5.1', 'chaining', true],
    ['5.2.1', 'burial', true],
  ] as const)('by %s as it is cast again for %s leaves the last one held: %s', (edition, way, isHeld) => {
    const { battle, me, foe } = imprison(edition, 'burial');
    cast(battle, me, way, 2, undefined, 'foe2');
    expect([isImprisoned(foe), isImprisoned(fighterIn(battle, 'foe2'))]).toEqual([isHeld, true]);
  });

  it('is of one caster’s alone, by 5.1', () => {
    const { battle, foe } = imprison('5.1', 'burial');
    const other = fighterIn(battle, 'foe2');
    other.creature = casterOf({ imprisonment: 9 }, HARDY);
    cast(battle, other, 'burial', 2, undefined, 'me');
    expect([isImprisoned(foe), isImprisoned(fighterIn(battle, 'me'))]).toEqual([true, true]);
  });
});

describe('teleporting one a spell imprisons', () => {
  it.each([
    ['5.1', false],
    ['5.2.1', true],
  ] as const)('by %s is barred of one asleep: %s', (edition, isBarred) => {
    const { battle, foe } = imprison(edition, 'slumber');
    expect(isUnteleported(battle, foe)).toBe(isBarred);
    expect(isUnteleported(battle, fighterIn(battle, 'foe2'))).toBe(false);
  });
});

describe('what is said of the end of an imprisonment as it is cast by hand', () => {
  it.each([
    ['5.1', true],
    ['5.2.1', false],
  ] as const)('by %s may be left out: %s', (edition, mayOmit) => {
    const { battle, me, foe } = imprison(edition, 'burial', 20);
    foe.inured = undefined;
    foe.effects = [];
    me.spent = freshTurn();
    me.used = {};
    const use = handUsesOf(battle, me).find(({ name, way }) => name === 'imprisonment' && way === 'burial');
    expect(use?.asking).toEqual({ of: [], most: 1, words: true, says: 'ending', ...(mayOmit ? { mayOmit } : {}) });
    const order = { key: use?.key ?? '', targets: ['foe'] };
    expect(mayDo(battle, me, order)).toBe(mayOmit);
    expect(mayDo(battle, me, { ...order, asked: { of: [], words: ['x'] } })).toBe(true);
  });
});
