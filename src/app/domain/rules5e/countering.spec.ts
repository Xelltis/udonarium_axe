import { type Battle, type Beat, freshTurn } from '@axe/domain/rules5e/battle';
import { doByHand } from '@axe/domain/rules5e/hand';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const HARDY = { hp: 200 };
const FAILS = [1, 20] as const;
const MAKES = [20, 20] as const;

/** One that casts a fireball where three see it who may break it off, with no slot as high as it is cast at left. */
function meeting(edition: '5.1' | '5.2.1'): Battle {
  const counters = casterOf({ counterspell: 3 }, HARDY);
  const battle = battleOf(
    [
      ['me', casterOf({ fireball: 5 }, HARDY), 2, 2],
      ['foe', counters, 10, 2],
      ['foe2', counters, 10, 4],
      ['foe3', counters, 10, 6],
      ['foe4', dummy(HARDY), 17, 17],
    ],
    { edition }
  );
  for (const one of battle.fighters.slice(1)) for (const level of [5, 6, 7, 8, 9]) one.used[`slot:${level}`] = 2;
  return battle;
}

function casts(battle: Battle, ...dice: (readonly [number, number])[]): Beat[] {
  const me = fighterIn(battle, 'me');
  me.spent = freshTurn();
  return doByHand(battle, me, { key: 'action/spell/fireball/5', at: 17 * 20 + 17 }, rolls(...dice)) ?? [];
}

const triedBy = (beats: readonly Beat[]): string[] =>
  beats.flatMap((beat) => (beat.is === 'use' && beat.spell === 'counterspell' ? [beat.who] : []));
const isStopped = (beats: readonly Beat[]): boolean => !beats.some((beat) => beat.is === 'hurt');

describe('breaking a spell off as it is cast', () => {
  it('is tried by the next where the check of the one before failed, by the older rules', () => {
    const beats = casts(meeting('5.1'), FAILS, MAKES);
    expect([triedBy(beats), isStopped(beats)]).toEqual([['foe', 'foe2'], true]);
  });

  it('is tried by the next where its caster made the save of the one before, by the newer', () => {
    const beats = casts(meeting('5.2.1'), MAKES, MAKES, FAILS);
    expect([triedBy(beats), isStopped(beats)]).toEqual([['foe', 'foe2', 'foe3'], true]);
  });

  it('is tried by nobody more once somebody has done it', () => {
    for (const [edition, die] of [
      ['5.1', MAKES],
      ['5.2.1', FAILS],
    ] as const) {
      const battle = meeting(edition);
      const beats = casts(battle, die);
      expect([triedBy(beats), isStopped(beats)]).toEqual([['foe'], true]);
      expect(fighterIn(battle, 'foe2').reacted).toBeFalsy();
    }
  });

  it('comes to nothing where all of them fail', () => {
    expect(isStopped(casts(meeting('5.1'), FAILS, FAILS, FAILS))).toBe(false);
    expect(isStopped(casts(meeting('5.2.1'), MAKES, MAKES, MAKES))).toBe(false);
  });
});
