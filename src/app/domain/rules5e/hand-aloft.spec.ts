import { freshTurn } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { doByHand, HAND_WALK, handHeights, handReach, handUsesOf, mayDo, prospectsOf } from '@axe/domain/rules5e/hand';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row = 5): number => row * COLS + col;
const FLIER = { walk: 30, fly: 60 } as const;

/** One on the wing whose turn a hand plays, and a foe a way off so many feet up. */
function aloft({
  up = 0,
  foeUp = 0,
  at = 10,
  me = {},
  high,
}: {
  up?: number;
  foeUp?: number;
  at?: number;
  me?: Partial<Creature>;
  high?: number;
} = {}) {
  const ground = { ...openGround(COLS, 11), ...(high ? { ceiling: { high, cells: { get: () => true } } } : {}) };
  const battle = battleOf(
    [
      ['me', dummy({ hp: 100, speed: FLIER, ...me }), 5, 5],
      ['foe', dummy({ hp: 100, speed: FLIER }), at, 5],
    ],
    { ground }
  );
  const [one, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe')];
  one.up = up || undefined;
  foe.up = foeUp || undefined;
  foe.reacted = true;
  one.spent = freshTurn();
  return { battle, me: one, foe };
}

const clubOf = ({ battle, me }: ReturnType<typeof aloft>): string =>
  handUsesOf(battle, me).find(({ name }) => name === 'Club')!.key;

describe('how high up a hand may have one go', () => {
  it('is as far up and down as the feet it has left take it, and no higher than the ceiling', () => {
    const { battle, me } = aloft({ up: 20 });
    expect(handHeights(battle, me)).toEqual({ now: 20, least: 0, most: 80 });
    me.spent.feet = 50;
    expect(handHeights(battle, me)).toEqual({ now: 20, least: 10, most: 30 });
    const low = aloft({ high: 25 });
    expect(handHeights(low.battle, low.me)).toEqual({ now: 0, least: 0, most: 20 });
  });

  it('is half as far on the ethereal plane, where anybody goes up', () => {
    const { battle, me } = aloft({ me: { speed: { walk: 30 } } });
    expect(handHeights(battle, me)).toBeNull();
    me.effects.push({ name: 'etherealness', from: 'me', boon: { ethereal: true } });
    me.within = 'ethereal';
    expect(handHeights(battle, me)?.most).toBe(15);
  });
});

describe('the ground come to at a height', () => {
  it('has the cell one is at among it as long as that is at another height', () => {
    const { battle, me } = aloft();
    expect(handReach(battle, me).cells).not.toContain(me.at);
    const up = handReach(battle, me, 30);
    expect([up.cells.includes(me.at), up.feetTo(me.at), up.upAt(me.at)]).toEqual([true, 30, 30]);
    expect([up.feetTo(cell(11)), up.upAt(cell(11))]).toEqual([30, 30]);
  });

  it('is told no height for one that goes on foot', () => {
    const { battle, me } = aloft({ me: { speed: { walk: 30 } } });
    const reach = handReach(battle, me, 30);
    expect([reach.cells.includes(me.at), reach.upAt(cell(6))]).toEqual([false, undefined]);
  });
});

describe('what a hand has one on the wing do', () => {
  it('has it go straight up where it is, and down again', () => {
    const { battle, me } = aloft();
    const beats = doByHand(battle, me, { key: HAND_WALK, to: me.at, aloft: 20 }, rolls());
    expect(beats?.map(({ is }) => is)).toEqual(['walk', 'rise']);
    expect([me.at, me.up, me.spent.feet]).toEqual([cell(5), 20, 20]);
    doByHand(battle, me, { key: HAND_WALK, to: me.at, aloft: 0 }, rolls());
    expect([me.up, me.spent.feet]).toEqual([undefined, 40]);
  });

  it('refuses it to stay where it is, or to go where its feet do not take it', () => {
    const { battle, me } = aloft();
    expect(doByHand(battle, me, { key: HAND_WALK, to: me.at, aloft: 0 }, rolls())).toBeNull();
    expect(doByHand(battle, me, { key: HAND_WALK, to: me.at, aloft: 65 }, rolls())).toBeNull();
    expect(me.up).toBeUndefined();
  });

  it('keeps it as high as it is where nothing is said of that', () => {
    const { battle, me } = aloft({ up: 15 });
    doByHand(battle, me, { key: HAND_WALK, to: cell(8) }, rolls());
    expect([me.at, me.up]).toEqual([cell(8), 15]);
  });

  it('has it strike one up in the air from beside that, going there first', () => {
    const at = aloft({ foeUp: 20 });
    const { battle, me, foe } = at;
    const key = clubOf(at);
    expect(prospectsOf(battle, me, key, handReach(battle, me))).toEqual([]);
    const [prospect] = prospectsOf(battle, me, key, handReach(battle, me, 20));
    expect(prospect).toMatchObject({ who: 'foe', feet: 20 });
    const order = { key, targets: ['foe'], to: prospect.from };
    expect([mayDo(battle, me, order), mayDo(battle, me, { ...order, aloft: 20 })]).toEqual([false, true]);
    const beats = doByHand(battle, me, { ...order, aloft: 20 }, rolls([15, 20]));
    expect(beats?.some(({ is }) => is === 'attack')).toBe(true);
    expect([me.at, me.up, foe.hp < 100]).toEqual([prospect.from, 20, true]);
  });

  it('has it go straight up beside one over it first, to strike at that', () => {
    const at = aloft({ foeUp: 20, at: 6 });
    const { battle, me } = at;
    doByHand(battle, me, { key: clubOf(at), targets: ['foe'], to: cell(5), aloft: 20 }, rolls([15, 20]));
    expect([me.up, me.spent.action]).toEqual([20, true]);
  });
});
