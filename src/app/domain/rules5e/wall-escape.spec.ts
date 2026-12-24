import { type Asked, AskedNow, askingWith, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND, groundIs, openGround } from '@axe/domain/rules5e/battle-ground';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { groundAfter } from '@axe/domain/rules5e/snares';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row: number) => row * COLS + col;

/** One who raises a wall of stone, or another wall named. */
const mason = (spell = 'wall-of-stone'): Creature =>
  dummy({
    hp: 200,
    actions: [
      {
        kind: 'spells',
        name: 'Spellcasting',
        text: '',
        dc: 13,
        bonus: 5,
        spells: [{ spell, slot: 5 }],
        slots: { 5: 1 },
      },
    ],
  });

/**
 * A fight of a caster in the middle and those given, in which the caster shuts off the corner of the board at the
 * top left with a wall of stone: along the fifth row from the edge, and down the fourth column to the edge.
 */
function shutCorner(
  others: readonly (readonly [string, Creature, number, number])[],
  draw: Draw,
  over: {
    edition?: RulesEdition;
    set?: (battle: Battle) => void;
    spell?: string;
    points?: number[];
    flat?: true;
    from?: readonly [number, number];
  } = {}
): { battle: Battle; beats: Beat[] } {
  const [col, row] = over.from ?? [10, 10];
  const battle = battleOf([['a', mason(over.spell), col, row], ...others], {
    edition: over.edition ?? '5.2.1',
    ground: openGround(COLS, COLS),
  });
  over.set?.(battle);
  const caster = fighterIn(battle, 'a');
  const use = usesOf(battle, caster, 'action').find((one) => one.cast?.way === 'thick' || one.cast?.way === 'panels');
  if (!use) throw new Error('no wall');
  const points = over.points ?? [cell(0, 4), cell(3, 4), cell(3, 0)];
  const beats = perform(battle, caster, use, { wall: { points, flat: over.flat } }, draw);
  return { battle, beats };
}

/** The wall itself and the corner it shuts in. */
const groundCut = new Set([0, 1, 2, 3, 4].flatMap((row) => [0, 1, 2, 3].map((col) => cell(col, row))));
const savesOf = (beats: readonly Beat[]): string[] => beats.flatMap((beat) => (beat.is === 'save' ? [beat.who] : []));

describe('getting out of a wall that shuts one in', () => {
  it('lets one the wall cuts off from the wide ground out by its reaction, on a save, as far as its speed', () => {
    const { battle, beats } = shutCorner([['foe', dummy(), 1, 1]], rolls([15, 20]));
    expect(groundIs(battle.ground, cell(3, 3), GROUND.solid)).toBe(true);
    expect(beats.filter((beat) => beat.is === 'save')).toMatchObject([
      { who: 'foe', name: 'wall-of-stone', ability: 'dex', dc: 13, made: true },
    ]);
    const foe = fighterIn(battle, 'foe');
    expect(foe.at).toBe(cell(4, 0));
    const walked = beats.find((beat) => beat.is === 'walk');
    expect(walked).toMatchObject({ who: 'foe', how: 'walk', feet: 15 });
    expect(walked?.is === 'walk' && walked.way.at(-1)).toBe(cell(4, 0));
    expect(foe.reacted).toBe(true);
    expect(foe.spent.feet).toBe(0);
    expect(foe.spent.run).toBeUndefined();
    expect(groundIs(battle.ground, cell(3, 0), GROUND.solid | GROUND.sealed | GROUND.opaque)).toBe(true);
  });

  it('takes the nearest room out there is, and out of the wall for one too big for a cell', () => {
    const taken = shutCorner(
      [
        ['foe', dummy(), 1, 1],
        ['b', dummy(), 4, 0],
      ],
      rolls([15, 20])
    );
    expect(fighterIn(taken.battle, 'foe').at).toBe(cell(4, 1));
    const friend = shutCorner(
      [
        ['foe', dummy(), 1, 1],
        ['foe2', dummy(), 4, 0],
      ],
      rolls([15, 20])
    );
    expect(fighterIn(friend.battle, 'foe').at).toBe(cell(4, 1));
    const big = shutCorner([['foe', dummy({ size: 'large' }), 0, 0]], rolls([15, 20]));
    expect(fighterIn(big.battle, 'foe').at).toBe(cell(4, 0));
  });

  it('shuts in by a wall run across corners, which none may slip through', () => {
    const { battle, beats } = shutCorner([['foe', dummy(), 1, 1]], rolls([5, 20]), {
      points: [cell(0, 5), cell(5, 0)],
    });
    expect(groundIs(battle.ground, cell(2, 3), GROUND.solid)).toBe(true);
    expect(savesOf(beats)).toEqual(['foe']);
  });

  it('lets nobody out of a wall that does not say so, nor further than its speed takes it', () => {
    const force = shutCorner([['foe', dummy(), 1, 1]], rolls([15, 20]), { spell: 'wall-of-force' });
    expect(groundIs(force.battle.ground, cell(3, 3), GROUND.solid)).toBe(true);
    expect(savesOf(force.beats)).toEqual([]);
    const slow = shutCorner([['foe', dummy({ speed: { walk: 5 } }), 1, 1]], rolls([15, 20]));
    expect(savesOf(slow.beats)).toEqual(['foe']);
    expect(fighterIn(slow.battle, 'foe').at).toBe(cell(1, 1));
    expect(fighterIn(slow.battle, 'foe').reacted).toBeUndefined();
    expect(groundIs(slow.battle.ground, cell(3, 0), GROUND.solid)).toBe(true);
  });

  it('leaves one that fails its save shut in', () => {
    const { battle, beats } = shutCorner([['foe', dummy(), 1, 1]], rolls([5, 20]));
    expect(savesOf(beats)).toEqual(['foe']);
    expect(fighterIn(battle, 'foe').at).toBe(cell(1, 1));
    expect(fighterIn(battle, 'foe').reacted).toBeUndefined();
  });

  it('lets out nobody whose reaction is spent or who can take none, though it makes its save', () => {
    const spent = shutCorner([['foe', dummy(), 1, 1]], rolls([15, 20]), {
      set: (battle) => (fighterIn(battle, 'foe').reacted = true),
    });
    expect(savesOf(spent.beats)).toEqual(['foe']);
    expect(fighterIn(spent.battle, 'foe').at).toBe(cell(1, 1));
    const dazed = shutCorner([['foe', dummy(), 1, 1]], rolls([15, 20]), {
      set: (battle) => fighterIn(battle, 'foe').effects.push({ name: 'x', from: 'x', condition: 'incapacitated' }),
    });
    expect(dazed.beats.filter((beat) => beat.is === 'save')).toMatchObject([{ who: 'foe', made: true }]);
    expect(fighterIn(dazed.battle, 'foe').at).toBe(cell(1, 1));
    expect(fighterIn(dazed.battle, 'foe').reacted).toBeUndefined();
  });

  it('lets one that resists magic make its save with advantage', () => {
    const resists = { name: 'Magic Resistance', text: '', does: 'magicResistance' as const };
    const { battle, beats } = shutCorner([['foe', dummy({ traits: [resists] }), 1, 1]], rolls([5, 20], [15, 20]));
    expect(beats.find((beat) => beat.is === 'save')).toMatchObject({ who: 'foe', made: true });
    expect(fighterIn(battle, 'foe').at).toBe(cell(4, 0));
    const plain = shutCorner([['foe', dummy(), 1, 1]], rolls([5, 20], [15, 20]));
    expect(plain.beats.find((beat) => beat.is === 'save')).toMatchObject({ who: 'foe', made: false });
  });

  it('finds the widest open ground on a board that is mostly rock', () => {
    const { battle } = shutCorner([['foe', dummy(), 18, 1]], rolls([15, 20]), {
      from: [10, 2],
      points: [cell(16, 0), cell(16, 3)],
      set: (battle) => {
        for (let at = 4 * COLS; at < battle.ground.cells.length; at++) battle.ground.cells[at] = GROUND.solid;
      },
    });
    expect(fighterIn(battle, 'foe').at).toBe(cell(15, 0));
  });

  it('asks nobody a wall shut in before, when somebody does something else', () => {
    const { battle } = shutCorner(
      [
        ['foe', dummy(), 1, 1],
        ['foe2', dummy({ hp: 200 }), 11, 10],
        ['b', dummy(), 12, 10],
      ],
      rolls([5, 20])
    );
    const friend = fighterIn(battle, 'b');
    friend.spent = freshTurn();
    const club = usesOf(battle, friend, 'action').find((one) => one.action.name === 'Club');
    if (!club) throw new Error('no club');
    const beats = perform(battle, friend, club, { targets: ['foe2'] }, rolls([15, 20], [15, 20]));
    expect(beats.some((beat) => beat.is === 'attack')).toBe(true);
    expect(savesOf(beats)).toEqual([]);
  });

  it('asks no friend of the caster, nor a flier, nor one out on the wide ground, nor one cut off before', () => {
    const { battle, beats } = shutCorner(
      [
        ['b', dummy(), 1, 1],
        ['foe1', dummy({ speed: { walk: 30, fly: 30 } }), 2, 1],
        ['foe2', dummy(), 8, 8],
        ['foe3', dummy(), 18, 18],
        ['foe4', dummy(), 0, 2],
        ['foe5', dummy(), 2, 3],
      ],
      rolls(),
      {
        set: (battle) => {
          fighterIn(battle, 'foe4').hp = 0;
          fighterIn(battle, 'foe5').gone = true;
          for (const at of [cell(17, 17), cell(18, 17), cell(19, 17), cell(17, 18), cell(17, 19)])
            battle.ground.cells[at] = GROUND.solid | GROUND.opaque;
        },
      }
    );
    expect(savesOf(beats)).toEqual([]);
    expect(fighterIn(battle, 'b').at).toBe(cell(1, 1));
  });

  it('asks one somebody plays where it gets out to, of all it could walk to, and lets it stay', () => {
    const told = (pick: string | null) => {
      let asked: Asked | undefined;
      const run = (battle: Battle): void => {
        const answers = pick === null ? [] : [{ key: `0/escapes/foe/a//wall-of-stone`, pick }];
        battle.asking = askingWith(({ id }) => id !== 'foe', answers);
      };
      try {
        return shutCorner([['foe', dummy(), 1, 1]], rolls([15, 20]), { set: run }).battle;
      } catch (thrown) {
        if (!(thrown instanceof AskedNow)) throw thrown;
        asked = thrown.asked;
      }
      return asked;
    };
    const asked = told(null) as Asked;
    expect([asked.who, asked.about]).toMatchObject(['foe', { is: 'escapes', who: 'a', name: 'wall-of-stone' }]);
    expect(asked.about.cells).toContain(cell(3, 3));
    expect(asked.options[0]).toMatchObject({ cell: cell(4, 0), reaction: true });
    expect(asked.options.map((one) => one.cell)).toContain(cell(2, 6));
    expect(asked.options.every((one) => !groundCut.has(one.cell!))).toBe(true);

    const gone = told(`${cell(2, 6)}`) as Battle;
    expect([fighterIn(gone, 'foe').at, fighterIn(gone, 'foe').reacted]).toEqual([cell(2, 6), true]);
    const stayed = told(PASS) as Battle;
    expect([fighterIn(stayed, 'foe').at, fighterIn(stayed, 'foe').reacted === true]).toEqual([cell(1, 1), false]);
  });

  it('asks a friend of the caster too where somebody plays it, who stays by itself', () => {
    const shut = () =>
      shutCorner([['b', dummy(), 1, 1]], rolls([15, 20]), {
        set: (battle) => {
          battle.asking = askingWith(({ id }) => id !== 'b', []);
        },
      });
    expect(shut).toThrow(AskedNow);
    const { battle, beats } = shutCorner([['b', dummy(), 1, 1]], rolls());
    expect([savesOf(beats), fighterIn(battle, 'b').at]).toEqual([[], cell(1, 1)]);
  });

  describe('laid flat over a pit', () => {
    const PIT = [cell(4, 4), cell(5, 4), cell(4, 5), cell(5, 5)];

    /** Somebody down in a pit that the caster lays a wall of stone over, or over a half of it alone. */
    function lidded(who: Creature, over: { half?: true; deep?: number; picks?: string[] } = {}) {
      const battle = battleOf(
        [
          ['a', mason(), 10, 10],
          ['foe', who, 4, 4],
        ],
        { edition: '5.2.1', ground: openGround(COLS, COLS) }
      );
      const deep = over.deep ?? 10;
      battle.snares = [{ id: 'p', kind: 'pit', cells: PIT, tier: 0, deep, sprung: 1, known: true }];
      battle.ground = groundAfter({ ...battle.ground, pits: undefined }, battle.snares);
      const foe = fighterIn(battle, 'foe');
      foe.up = -deep;
      const answers = (over.picks ?? []).map((pick) => ({ key: '0/escapes/foe/a//wall-of-stone', pick }));
      if (over.picks) battle.asking = askingWith(({ id }) => id !== 'foe', answers);
      const caster = fighterIn(battle, 'a');
      const use = usesOf(battle, caster, 'action').find((one) => one.cast?.way === 'thick')!;
      const points = over.half ? [cell(3, 5), cell(6, 5)] : [cell(3, 4), cell(6, 4)];
      const beats = perform(battle, caster, use, { wall: { points, flat: true } }, rolls([15, 20]));
      return { battle, beats, foe };
    }

    const climber = dummy({ speed: { walk: 30, climb: 30 } });
    const flier = dummy({ speed: { walk: 30, fly: 30 } });

    it.each([climber, flier])('lets whoever is down in it up out of it before it closes, on a save', (who) => {
      const { battle, beats, foe } = lidded(who);
      expect(PIT.every((at) => groundIs(battle.ground, at, GROUND.lidded))).toBe(true);
      expect(savesOf(beats)).toEqual(['foe']);
      expect([PIT.includes(foe.at), foe.up, foe.reacted]).toEqual([false, undefined, true]);
      expect(groundIs(battle.ground, foe.at, GROUND.gap | GROUND.solid)).toBe(false);
    });

    it('leaves one down there that cannot get up so far, with its reaction still to take', () => {
      for (const [who, deep] of [
        [dummy(), 10],
        [climber, 60],
      ] as const) {
        const { beats, foe } = lidded(who, { deep });
        expect(savesOf(beats)).toEqual(['foe']);
        expect([foe.at, foe.up, foe.reacted]).toEqual([cell(4, 4), -deep, undefined]);
      }
    });

    it('asks nobody a pit is left open over in part, nor one who stands on the ground under the stone', () => {
      expect(savesOf(lidded(climber, { half: true }).beats)).toEqual([]);
      const { beats } = shutCorner([['foe', dummy(), 1, 4]], rolls(), { points: [cell(0, 4), cell(3, 4)], flat: true });
      expect(savesOf(beats)).toEqual([]);
    });

    it('asks nobody down in a pit shut over before, as a wall rises elsewhere', () => {
      const { battle, beats } = shutCorner([['foe', climber, 12, 12]], rolls(), {
        set: (one) => {
          const cells = [cell(12, 12), cell(13, 12)];
          one.snares = [{ id: 'p', kind: 'pit', cells, tier: 0, deep: 10, sprung: 1, known: true }];
          one.ground = groundAfter({ ...one.ground, pits: undefined }, one.snares);
          for (const at of cells) one.ground.cells[at] = GROUND.lidded;
          fighterIn(one, 'foe').up = -10;
        },
      });
      expect([savesOf(beats), fighterIn(battle, 'foe').up]).toEqual([[], -10]);
    });

    it('lets one out onto the stone where that lies on the ground', () => {
      const { foe } = lidded(climber, { picks: [`${cell(3, 4)}`] });
      expect([foe.at, foe.up, foe.reacted]).toEqual([cell(3, 4), undefined, true]);
    });

    it('offers one somebody plays the places out of the pit alone', () => {
      try {
        lidded(climber, { picks: [] });
        expect.unreachable('nobody was asked');
      } catch (thrown) {
        if (!(thrown instanceof AskedNow)) throw thrown;
        const cells = thrown.asked.options.map((one) => one.cell!);
        expect(cells.length).toBeGreaterThan(3);
        expect(cells.some((at) => PIT.includes(at))).toBe(false);
      }
    });
  });

  it('puts one stopped on its way out back where it was last clear of the wall', () => {
    const { battle, beats } = shutCorner(
      [
        ['foe', dummy({ hp: 1 }), 2, 2],
        ['b', dummy(), 4, 2],
      ],
      rolls([15, 20], [15, 20])
    );
    expect(beats.filter((beat) => beat.is === 'attack')).toMatchObject([{ who: 'b', target: 'foe', hit: true }]);
    expect(fighterIn(battle, 'foe').hp).toBe(0);
    expect(fighterIn(battle, 'foe').at).toBe(cell(2, 2));
  });

  it('puts one too big for a cell back where the whole of it was last clear of the wall', () => {
    const { battle, beats } = shutCorner(
      [
        ['foe', dummy({ hp: 1, size: 'large' }), 0, 0],
        ['b', dummy(), 1, 2],
      ],
      rolls([15, 20], [15, 20])
    );
    expect(beats.filter((beat) => beat.is === 'attack')).toMatchObject([{ who: 'b', target: 'foe', hit: true }]);
    expect(fighterIn(battle, 'foe').hp).toBe(0);
    expect(fighterIn(battle, 'foe').at).toBe(cell(1, 0));
  });
});
