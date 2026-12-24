import { answered } from '@axe/domain/rules5e/answering';
import { type Battle, type Beat, type Fighter, isTrapAtWork, winnerOf } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { feetLeft } from '@axe/domain/rules5e/conditions';
import { fixturesAbout, undoMagic } from '@axe/domain/rules5e/fixtures';
import { letTimePass } from '@axe/domain/rules5e/passing-time';
import { ROUNDS_A_DAY } from '@axe/domain/rules5e/rounds';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { calledSnare, isSet, setsOff, shutBySnares, type Snare } from '@axe/domain/rules5e/snares';
import { comeBeforeFaces, comeOutOfPull, FACE, goToFace, isPulled } from '@axe/domain/rules5e/stone-faces';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;
const MOUTH = cell(1, 5);
const HUMAN: Partial<Creature> = { type: 'humanoid', hp: 30 };

/** A hall with a face of stone in the wall on its left, and one of the party so many cells before it. */
function hall(away = 5, over: Partial<Creature> = {}, face: Partial<Snare> = {}): { battle: Battle; me: Fighter } {
  const ground = openGround(COLS, 20);
  for (let row = 0; row < 20; row++) ground.cells[cell(0, row)] = GROUND.solid | GROUND.opaque;
  const battle = battleOf(
    [
      ['me', dummy({ ...HUMAN, ...over }), 1 + away, 5],
      ['friend', dummy({ ...HUMAN, type: 'construct' }), 1 + away, 9],
    ],
    { edition: '5.1', ground }
  );
  battle.snares = [{ id: 'm', kind: 'maw', cells: [MOUTH], from: cell(0, 5), tier: 2, draws: true, ...face }];
  battle.turn = 'me';
  for (const one of battle.fighters) one.side = 'party';
  return { battle, me: fighterIn(battle, 'me') };
}
const kinds = (beats: readonly Beat[]): string[] => beats.map(({ is }) => is);

describe('a face of stone that draws whoever comes before it', () => {
  it('has the people of the party that do not save in its pull, and nobody else', () => {
    const { battle, me } = hall();
    const foe = fighterIn(battle, 'friend');

    expect(kinds(comeBeforeFaces(battle, rolls([17, 20])))).toEqual(['save', 'lured']);
    expect([isPulled(me), isPulled(foe), isTrapAtWork(battle)]).toEqual([true, false, true]);
    expect(comeBeforeFaces(battle, rolls([1, 20]))).toEqual([]);

    const other = hall(5, {}, { draws: undefined });
    expect(comeBeforeFaces(other.battle, rolls([1, 20]))).toEqual([]);
    const theirs = hall();
    theirs.me.side = 'foes';
    expect(comeBeforeFaces(theirs.battle, rolls([1, 20]))).toEqual([]);
  });

  it('is withstood for a minute by a save, and felt anew after', () => {
    const { battle, me } = hall();

    expect(kinds(comeBeforeFaces(battle, rolls([18, 20])))).toEqual(['save']);
    expect([isPulled(me), comeBeforeFaces(battle, rolls([1, 20]))]).toEqual([false, []]);
    for (let turn = 0; turn < 11; turn++) endTurn(battle, me, rolls());
    comeBeforeFaces(battle, rolls([1, 20]));
    expect(isPulled(me)).toBe(true);
  });

  it('lets go of one held back from it for a day that saves then, and has one that does not for a day more', () => {
    const { battle, me } = hall();
    comeBeforeFaces(battle, rolls([1, 20]));
    const pass = (rounds: number, draw: Draw): Beat[] =>
      letTimePass(battle, me, rounds, draw, { isFighting: false, isResting: false });

    expect([kinds(pass(ROUNDS_A_DAY - 1, rolls())), isPulled(me)]).toEqual([[], true]);
    pass(1, rolls([17, 20]));
    expect(isPulled(me)).toBe(true);
    pass(ROUNDS_A_DAY, rolls([18, 20]));
    expect(isPulled(me)).toBe(false);
  });

  it('is felt sixty feet off with a wall between, and past that by whoever sees it', () => {
    const near = (away: number, isWalled: boolean): boolean => {
      const { battle, me } = hall(away);
      if (isWalled) for (let row = 0; row < 20; row++) battle.ground.cells[cell(4, row)] = GROUND.solid | GROUND.opaque;
      comeBeforeFaces(battle, rolls([1, 20]));
      return isPulled(me);
    };

    expect([near(12, true), near(13, true), near(13, false)]).toEqual([true, false, true]);
  });

  it('is come before as anything is done', () => {
    const { battle, me } = hall();
    answered(battle, [{ is: 'dodge', who: 'friend' } as unknown as Beat], rolls([1, 20]));
    expect(isPulled(me)).toBe(true);
  });

  it('has one go to it with all of its way as its turn begins, and crawl in where it has as much left', () => {
    const { battle, me } = hall(5);
    comeBeforeFaces(battle, rolls([1, 20]));

    expect(kinds(beginTurn(battle, me, rolls()))).toEqual(expect.arrayContaining(['lured', 'walk']));
    expect([me.at, me.dead === true, feetLeft(battle, me)]).toEqual([MOUTH, false, 0]);
    battle.round++;
    const beats = beginTurn(battle, me, rolls());
    expect(kinds(beats)).toEqual(expect.arrayContaining(['sprung', 'dusts']));
    expect([me.dead, me.dust]).toEqual([true, true]);
  });

  it('swallows one at once who is near enough to it, and none too large for its mouth', () => {
    const { battle, me } = hall(4);
    comeBeforeFaces(battle, rolls([1, 20]));
    beginTurn(battle, me, rolls());
    expect(me.dust).toBe(true);

    const big = hall(1, { size: 'large' });
    comeBeforeFaces(big.battle, rolls([1, 20]));
    beginTurn(big.battle, big.me, rolls());
    beginTurn(big.battle, big.me, rolls());
    expect([big.me.dead === true, feetLeft(big.battle, big.me)]).toEqual([false, 0]);
  });

  it('is gone up to as near as one gets where somebody stands before it', () => {
    const { battle, me } = hall(4);
    fighterIn(battle, 'friend').at = MOUTH;
    comeBeforeFaces(battle, rolls([1, 20]));
    goToFace(battle, me, rolls());
    expect([me.dead === true, me.at % COLS, feetLeft(battle, me)]).toEqual([false, 2, 0]);
  });

  it('is not gone to by one with nothing left to go this turn', () => {
    const { battle, me } = hall(4);
    comeBeforeFaces(battle, rolls([1, 20]));
    me.spent.feet = 30;
    expect([goToFace(battle, me, rolls()), isPulled(me)]).toEqual([[], true]);
  });

  it('lets go of one out of its sight and more than sixty feet off by a save at the end of its turn', () => {
    const { battle, me } = hall();
    comeBeforeFaces(battle, rolls([1, 20]));
    expect(comeOutOfPull(battle, me, rolls([20, 20]))).toEqual([]);
    for (let row = 0; row < 20; row++) battle.ground.cells[cell(4, row)] = GROUND.solid | GROUND.opaque;
    me.at = cell(15, 5);

    endTurn(battle, me, rolls([17, 20]));
    expect(isPulled(me)).toBe(true);
    endTurn(battle, me, rolls([18, 20]));
    expect(isPulled(me)).toBe(false);
    me.at = cell(6, 5);
    expect(comeBeforeFaces(battle, rolls([1, 20]))).toEqual([]);
  });

  it('draws nobody any more once its magic is undone', () => {
    const { battle, me } = hall();
    comeBeforeFaces(battle, rolls([1, 20]));
    const face = fixturesAbout(battle).find(({ sort }) => sort === 'face')!;
    const by = { name: 'dispel-magic', plus: 5 };

    undoMagic(battle, me, by, face, rolls([12, 20]));
    expect(isPulled(me)).toBe(true);
    expect(kinds(undoMagic(battle, me, by, face, rolls([13, 20])))).toContain('lured');
    expect([isPulled(me), isTrapAtWork(battle)]).toEqual([false, false]);
    expect(comeBeforeFaces(battle, rolls([1, 20]))).toEqual([]);
    expect(isSet('5.1', battle.snares![0])).toBe(true);
  });

  it('keeps those about it acting by turns as long as it has somebody in its pull', () => {
    const { battle } = hall();
    expect(winnerOf(battle)).toBe('party');
    comeBeforeFaces(battle, rolls([1, 20]));
    expect(winnerOf(battle)).toBeNull();
  });

  it('is nothing one comes upon for walking by, nor a cell to go round', () => {
    const { battle, me } = hall(0);
    battle.snares![0].known = true;
    expect(setsOff(battle, battle.snares![0], me, -1)).toBe(false);
    expect([...shutBySnares(battle, me)]).toEqual([]);
    expect(FACE).toBe(calledSnare('maw'));
  });
});
