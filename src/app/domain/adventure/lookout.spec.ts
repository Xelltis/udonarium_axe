import type { BandMood } from '@axe/domain/adventure/adventure-bands';
import {
  AT_HAND_FEET,
  type Comer,
  comingIn,
  hearsFight,
  makesOut,
  NOTICED_IN_FIGHT_FEET,
  stepsUnseen,
} from '@axe/domain/adventure/lookout';
import type { Battle } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn } from '@axe/testing/rules5e-fights';

describe('lookout', () => {
  const at = (col: number, row = 5) => row * 30 + col;

  /** A hero and a foe so many cells apart on one row of a board of 30 by 12, with what lies between them. */
  function apart(cells: number, over: Partial<Creature> = {}, put: (ground: Uint8Array) => void = () => {}): Battle {
    const ground = openGround(30, 12);
    put(ground.cells);
    return battleOf(
      [
        ['hero', dummy(), 2, 5],
        ['foe', dummy({ passivePerception: 12, ...over }), 2 + cells, 5],
      ],
      { ground }
    );
  }

  const seen = (battle: Battle, mood: BandMood = 'guard', within?: number) =>
    makesOut(battle, { fighter: fighterIn(battle, 'foe'), mood }, fighterIn(battle, 'hero'), within);

  const wall = (cells: Uint8Array) => {
    for (let row = 0; row < 12; row++) cells[row * 30 + 4] |= GROUND.solid | GROUND.opaque;
  };

  it('is seen some way off by one awake and no farther, and less far where that is asked for', () => {
    expect([seen(apart(8)), seen(apart(9)), seen(apart(8), 'patrol')]).toEqual([true, false, true]);
    const inFight = (cells: number) => seen(apart(cells), 'guard', NOTICED_IN_FIGHT_FEET);
    expect([inFight(5), inFight(6)]).toEqual([true, false]);
  });

  it('is seen through a grating and not through a wall or a shut door', () => {
    const across = (kind: number) =>
      seen(
        apart(6, {}, (cells) => {
          for (let row = 0; row < 12; row++) cells[row * 30 + 4] |= kind;
        })
      );
    expect([
      across(GROUND.solid | GROUND.barred),
      across(GROUND.solid | GROUND.opaque),
      across(GROUND.door | GROUND.opaque),
    ]).toEqual([true, false, false]);
  });

  it('is not seen in the dark but by one that sees there', () => {
    const dark = (cells: Uint8Array) => void (cells[at(2)] |= GROUND.dark);
    expect(seen(apart(6, {}, dark))).toBe(false);
    expect(seen(apart(6, { senses: { darkvision: 60 } }, dark))).toBe(true);
    expect(seen(apart(6, { senses: { darkvision: 20 } }, dark))).toBe(false);
  });

  it('wakes a sleeper only close by', () => {
    expect([seen(apart(3), 'asleep'), seen(apart(4), 'asleep')]).toEqual([true, false]);
    expect(seen(apart(3, {}, wall), 'asleep')).toBe(false);
  });

  it('goes by unseen where it goes more quietly than the other is sharp, a sleeper being less so', () => {
    const quiet = (total: number, mood: BandMood, cells = 3) => {
      const battle = apart(cells);
      fighterIn(battle, 'hero').hidden = total;
      return seen(battle, mood);
    };
    expect([quiet(11, 'guard'), quiet(12, 'guard')]).toEqual([true, false]);
    expect([quiet(6, 'asleep'), quiet(7, 'asleep')]).toEqual([true, false]);
  });

  it('is neither seen by the dead nor seen dead', () => {
    const battle = apart(3);
    fighterIn(battle, 'foe').hp = 0;
    expect(seen(battle)).toBe(false);
    const other = apart(3);
    fighterIn(other, 'hero').hp = 0;
    expect(seen(other)).toBe(false);
  });

  it('counts the steps of a way up to where it is first seen, where it stands left out', () => {
    const battle = apart(10);
    const watchers = [{ fighter: fighterIn(battle, 'foe'), mood: 'guard' as const }];
    const hero = fighterIn(battle, 'hero');
    expect(stepsUnseen(battle, watchers, hero, [at(2), at(3), at(4), at(5)])).toBe(2);
    expect(stepsUnseen(battle, watchers, hero, [at(2), at(3)])).toBeNull();
    expect(stepsUnseen(battle, watchers, hero, [at(5), at(3)])).toBeNull();
    expect(hero.at).toBe(at(2));
  });

  it('hears a fight by the way round to it, the farther the sharper it has to be', () => {
    const hears = (cells: number, passive: number, put?: (ground: Uint8Array) => void, mood: BandMood = 'guard') => {
      const battle = apart(cells, { passivePerception: passive }, put);
      return hearsFight(battle, { fighter: fighterIn(battle, 'foe'), mood }, [fighterIn(battle, 'hero')]);
    };
    expect([hears(4, 10), hears(5, 10), hears(12, 14), hears(13, 20)]).toEqual([true, false, true, false]);
    expect([hears(4, 10, undefined, 'asleep'), hears(4, 15, undefined, 'asleep')]).toEqual([false, true]);
    expect(hears(4, 10, wall)).toBe(false);
    const doorway = (cells: Uint8Array) => {
      wall(cells);
      cells[at(4)] = GROUND.door | GROUND.opaque;
    };
    expect(hears(4, 10, doorway)).toBe(true);
  });

  it('wakes a sleeper no farther off than is asked for', () => {
    expect([seen(apart(2), 'asleep', AT_HAND_FEET), seen(apart(3), 'asleep', AT_HAND_FEET)]).toEqual([true, false]);
  });

  describe('those who would come into a fight', () => {
    const comer = (id: string, worth: number, isAtHand = false): Comer => ({ id, worth, isAtHand });

    it('come as many as leave it no harder than it may be, each in its turn', () => {
      expect(comingIn([comer('a', 200), comer('b', 150), comer('c', 100)], 0, 300)).toEqual(['a', 'c']);
      expect(comingIn([comer('a', 200)], 100, 300)).toEqual(['a']);
      expect(comingIn([comer('a', 200)], 101, 300)).toEqual([]);
    });

    it('are never nobody where a fight is to begin, however much the first is worth', () => {
      expect(comingIn([comer('a', 900), comer('b', 10)], 0, 300)).toEqual(['a']);
    });

    it('do not hold back from somebody right before them', () => {
      expect(comingIn([comer('a', 200, true), comer('b', 10)], 250, 300)).toEqual(['a']);
    });
  });
});
