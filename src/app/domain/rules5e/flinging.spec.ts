import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { type BattleGround, feetBetween, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { spacesToThrowInto } from '@axe/domain/rules5e/flinging';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { carryChoiceOf } from '@axe/domain/rules5e/hand-carry';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { groundAfter, type Snare } from '@axe/domain/rules5e/snares';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 30;
const at = (col: number, row: number): number => row * COLS + col;
const FLING = 'action/deed/Fling';
const FAILS = [1, 20] as const;
const MAKES = [20, 20] as const;

/** A kraken of the newer rules that holds one foe, with another some way off it and whoever else is told. */
function gripping({
  ground = openGround(COLS, COLS),
  held = {},
  more = [],
}: { ground?: BattleGround; held?: Partial<Creature>; more?: Parameters<typeof battleOf>[0][number][] } = {}): Battle {
  const plain = (over: Partial<Creature> = {}): Creature => dummy({ hp: 500, ...over });
  const battle = battleOf(
    [
      ['me', rulesShelf('5.2.1').monster('kraken'), 12, 12],
      ['foe', plain(held), 11, 12],
      ['foe2', plain(), 6, 12],
      ...more,
    ],
    { ground }
  );
  for (const one of battle.fighters) one.stirred = true;
  const foe = fighterIn(battle, 'foe');
  foe.effects.push({ name: 'Tentacle', from: 'me', condition: 'grappled', escape: 20 });
  return battle;
}

const fling = (battle: Battle, cell?: number, ...dice: (readonly [number, number])[]): Beat[] | null =>
  doByHand(battle, fighterIn(battle, 'me'), { key: FLING, targets: ['foe'], at: cell }, rolls(...dice));
const saved = (beats: readonly Beat[] | null): string[] =>
  (beats ?? []).flatMap((beat) => (beat.is === 'save' ? [beat.who] : []));

describe('one a kraken flings, by the newer rules', () => {
  it('comes down in the space the kraken picks, out of its grip, hurt and prone where it does not save', () => {
    const battle = gripping();
    const foe = fighterIn(battle, 'foe');
    const beats = fling(battle, at(3, 20), FAILS);
    expect([foe.at, hasCondition(foe, 'grappled'), hasCondition(foe, 'prone')]).toEqual([at(3, 20), false, true]);
    expect([saved(beats), Object.keys(dealtTo(beats ?? [], 'foe'))]).toEqual([['foe'], ['bludgeoning']]);
  });

  it('asks a save of each of those in that space as well, and comes down beside them', () => {
    const battle = gripping({ more: [['foe3', dummy({ hp: 500 }), 5, 12]] });
    const [foe, foe2, foe3] = ['foe', 'foe2', 'foe3'].map((id) => fighterIn(battle, id));
    const beats = fling(battle, foe2.at, FAILS, FAILS);
    expect(saved(beats)).toEqual(['foe', 'foe2']);
    expect([foe2, foe3].map((one) => [hasCondition(one, 'prone'), one.hp < 500])).toEqual([
      [true, true],
      [false, false],
    ]);
    expect([foe.at === foe2.at, feetBetween(battle.ground.grid, foe, foe2)]).toEqual([false, 5]);
    expect(foe2.at).toBe(at(6, 12));
  });

  it('is out of the grip of the kraken even where it comes down within its reach', () => {
    const battle = gripping();
    fling(battle, at(10, 12), FAILS);
    const foe = fighterIn(battle, 'foe');
    expect([foe.at, hasCondition(foe, 'grappled')]).toEqual([at(10, 12), false]);
  });

  it('asks no save of one up in the air over that space, and may share it with that one', () => {
    const battle = gripping();
    const foe2 = fighterIn(battle, 'foe2');
    foe2.creature = { ...foe2.creature, speed: { walk: 30, fly: 60 } };
    foe2.up = 30;
    expect(saved(fling(battle, foe2.at, FAILS, FAILS))).toEqual(['foe']);
    expect(fighterIn(battle, 'foe').at).toBe(foe2.at);
  });

  it('is asked with those there each for itself, half of it for whoever makes the save', () => {
    const battle = gripping();
    const foe2 = fighterIn(battle, 'foe2');
    foe2.creature = { ...foe2.creature, saves: [0, 5, 0, 0, 0, 0] };
    const beats = fling(battle, foe2.at, [4, 8], [4, 8], [4, 8], [4, 8], FAILS, MAKES);
    const [thrown, under] = ['foe', 'foe2'].map((id) => dealtTo(beats ?? [], id)['bludgeoning']);
    expect([thrown, under]).toEqual([16, 8]);
    expect(hasCondition(foe2, 'prone')).toBe(false);
  });

  it('is of a large one asked of all of those in a space as wide as that one', () => {
    const more: Parameters<typeof battleOf>[0][number][] = [['foe3', dummy({ hp: 500 }), 7, 13]];
    const battle = gripping({ held: { size: 'large' }, more });
    fighterIn(battle, 'foe').at = at(10, 12);
    expect(saved(fling(battle, at(6, 12), FAILS, FAILS, FAILS)).sort()).toEqual(['foe', 'foe2', 'foe3']);
  });

  it.each([
    ['farther than sixty feet off', at(12, 28), {}],
    ['on top of the kraken', at(13, 13), {}],
    ['in a wall', at(3, 20), { [at(3, 20)]: GROUND.solid | GROUND.opaque | GROUND.barred }],
    ['where it is held already', at(11, 12), {}],
  ])('may not be thrown %s', (_, cell, walls) => {
    const ground = openGround(COLS, COLS);
    for (const [wall, bits] of Object.entries(walls)) ground.cells[Number(wall)] = bits;
    const battle = gripping({ ground });
    expect(fling(battle, cell, FAILS)).toBeNull();
    expect(spacesToThrowInto(battle, fighterIn(battle, 'me'), fighterIn(battle, 'foe'), 60)).not.toContain(cell);
  });

  it('may be thrown nowhere by a kraken that sees nothing', () => {
    const battle = gripping();
    const me = fighterIn(battle, 'me');
    me.creature = { ...me.creature, senses: {} };
    me.effects.push({ name: 'x', from: 'foe', condition: 'blinded' });
    expect(spacesToThrowInto(battle, me, fighterIn(battle, 'foe'), 60)).toEqual([]);
  });

  it('offers the hand of a kraken every space it may throw into, those somebody stands in among them', () => {
    const battle = gripping();
    const me = fighterIn(battle, 'me');
    const use = handUsesOf(battle, me).find(({ key }) => key === FLING)!;
    expect(use).toMatchObject({ isReady: true, carries: { feet: 60 } });
    const spots = carryChoiceOf(battle, me, use, 'foe')?.cells;
    expect(spots).toEqual(spacesToThrowInto(battle, me, fighterIn(battle, 'foe'), 60));
    expect(spots).toContain(fighterIn(battle, 'foe2').at);
  });

  it('falls down a pit it is thrown over', () => {
    const snares: Snare[] = [{ id: 'pit', kind: 'pit', cells: [at(6, 18)], tier: 0, sprung: 1, known: true }];
    const battle = gripping({ ground: groundAfter(openGround(COLS, COLS), snares) });
    battle.snares = snares;
    const beats = fling(battle, at(6, 18), MAKES);
    expect(fighterIn(battle, 'foe').up).toBe(-10);
    expect(beats?.some(({ is }) => is === 'fall')).toBe(true);
  });

  /** A fight as a kraken left to itself has it that does nothing else than fling. */
  function flung(battle: Battle): Battle {
    const me = fighterIn(battle, 'me');
    const actions = me.creature.actions?.filter(({ name }) => name === 'Fling');
    me.creature = { ...me.creature, actions, speed: { walk: 0 }, legendary: [] };
    takeStep(battle, me, rolls(...Array.from({ length: 8 }, () => FAILS)));
    return battle;
  }

  it('is thrown by one left to itself where the most of its foes are, and onto none of its own', () => {
    const more: Parameters<typeof battleOf>[0][number][] = [
      ['foe3', dummy({ hp: 500, size: 'large' }), 6, 4],
      ['friend', dummy({ hp: 500 }), 20, 4],
    ];
    const battle = flung(gripping({ held: { size: 'large' }, more }));
    const prone = battle.fighters.flatMap((one) => (hasCondition(one, 'prone') ? [one.id] : []));
    expect(prone.length).toBeGreaterThan(1);
    expect(prone).not.toContain('friend');
  });

  it('is thrown as far off as may be by one left to itself where that is all the same', () => {
    const battle = gripping();
    [fighterIn(battle, 'me').at, fighterIn(battle, 'foe').at] = [at(6, 6), at(5, 6)];
    battle.fighters = battle.fighters.filter(({ id }) => id !== 'foe2');
    const { ground } = flung(battle);
    expect(feetBetween(ground.grid, fighterIn(battle, 'me'), fighterIn(battle, 'foe'))).toBe(60);
  });

  it('is thrown down a pit by one left to itself where nobody else is about', () => {
    const snares: Snare[] = [{ id: 'pit', kind: 'pit', cells: [at(6, 18)], tier: 1, sprung: 1, known: true }];
    const battle = gripping({ ground: groundAfter(openGround(COLS, COLS), snares) });
    battle.snares = snares;
    battle.fighters = battle.fighters.filter(({ id }) => id !== 'foe2');
    expect(fighterIn(flung(battle), 'foe').up).toBe(-30);
  });
});
