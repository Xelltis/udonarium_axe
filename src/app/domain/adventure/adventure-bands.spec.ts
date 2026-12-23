import { type BandsWanted, planBands, type PlannedBand, SIGHT_FEET } from '@axe/domain/adventure/adventure-bands';
import { ADVENTURE_ZONE_IDS, adventureZoneOf, LAST_FLOOR, zoneOfFloor } from '@axe/domain/adventure/adventure-zone';
import { NOTICED_FEET } from '@axe/domain/adventure/lookout';
import { planRound } from '@axe/domain/adventure/patrol';
import { MOST_LEVEL } from '@axe/domain/rules5e/adventurers';
import { feetBetween, footprintOf, GROUND, groundIs, hasLine, reachOf } from '@axe/domain/rules5e/battle-ground';
import { budgetOf, pickEncounter } from '@axe/domain/rules5e/encounter';
import { RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { DungeonRoomRole, roomCells } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { type AdventureFloor, adventureFloor } from '@axe/testing/adventure-floors';
import { rulesShelf, seededDraw } from '@axe/testing/rules5e-fights';

/** The last of them have the room that keeps the floor beside the one the party comes in on, seen into through its wall. */
const SEEDS = [...Array.from({ length: 24 }, (_, at) => at + 1), 77, 87, 123, 158];

/** The floors laid out so far, which the bands are put on by turns rather than on one laid out anew each time. */
const floors = new Map<string, AdventureFloor>();

afterAll(() => floors.clear());

function floorFrom(seed: number, rooms?: number): AdventureFloor {
  const key = `${seed}/${rooms ?? ''}`;
  const floor = floors.get(key) ?? adventureFloor(seed, 'cathedral', rooms);
  floors.set(key, floor);
  return floor;
}

function floorOf(
  seed: number,
  over: Partial<BandsWanted> = {},
  rooms?: number
): { wanted: BandsWanted; bands: PlannedBand[] } {
  const { layout, ground, start } = floorFrom(seed, rooms);
  const wanted: BandsWanted = {
    layout,
    ground,
    start,
    zone: adventureZoneOf('cathedral'),
    monsters: rulesShelf('5.2.1').monsters,
    levels: [2, 2, 2, 2],
    grade: 'moderate',
    draw: seededDraw(seed),
    ...over,
  };
  return { wanted, bands: planBands(wanted) };
}

describe('the zones of an adventure', () => {
  it('names the place each floor lies in, the deepest for one deeper still', () => {
    expect(zoneOfFloor(1).id).toBe('cathedral');
    expect(zoneOfFloor(4).id).toBe('cathedral');
    expect(zoneOfFloor(LAST_FLOOR + 5)).toBe(zoneOfFloor(LAST_FLOOR));
    expect(adventureZoneOf('nowhere')).toBe(adventureZoneOf('cathedral'));
  });

  it('lets in by every word it names something the party can meet at the head of a band, by the one book or the other', () => {
    const shelves = RULES_EDITIONS.map((edition) => rulesShelf(edition).monsters);
    const metBy = (word: string): boolean =>
      shelves.some(
        (monsters) =>
          pickEncounter(
            monsters,
            { budget: Number.MAX_SAFE_INTEGER, levels: [MOST_LEVEL], types: [], also: [word], span: 4, boss: true },
            seededDraw(1)
          ).length > 0
      );
    for (const zone of ADVENTURE_ZONE_IDS.map(adventureZoneOf)) {
      expect(
        zone.also.filter((word) => !metBy(word)),
        zone.id
      ).toEqual([]);
    }
  });
});

describe('the bands of a floor', () => {
  it('meets the party in four rooms of ten or a little fewer, the last among them, and never where it comes in', () => {
    for (const seed of SEEDS) {
      const { wanted, bands } = floorOf(seed);
      const roles = bands.map((band) => wanted.layout.rooms[band.room].role);
      expect(bands.length, `seed ${seed}`).toBeGreaterThanOrEqual(2);
      expect(bands.length, `seed ${seed}`).toBeLessThanOrEqual(3);
      expect(roles).toContain(DungeonRoomRole.Boss);
      expect(roles).not.toContain(DungeonRoomRole.Entrance);
      expect(new Set(bands.map((band) => band.room)).size).toBe(bands.length);
      expect(bands.filter((band) => band.boss).map((band) => wanted.layout.rooms[band.room].role)).toEqual([
        DungeonRoomRole.Boss,
      ]);
    }
  });

  it('meets the party in a third of the rooms of a large floor, the treasure guarded or locked off', () => {
    let met = 0;
    let rooms = 0;
    let kept = 0;
    for (const seed of SEEDS) {
      const { wanted, bands } = floorOf(seed, {}, 16);
      const { ground, layout, start } = wanted;
      met += bands.length;
      rooms += layout.rooms.length;
      const treasure = layout.rooms.find(({ role }) => role === DungeonRoomRole.Treasure);
      const party = reachOf(ground, { at: start[0], span: 1, opens: true }, Infinity);
      const isLocked = treasure && roomCells(layout, treasure).every((cell) => party.feet[cell] === Infinity);
      if (isLocked || bands.some(({ room }) => room === treasure?.index)) kept++;
      expect(bands.flatMap(({ foes }) => foes).filter(({ at }) => party.feet[at] === Infinity)).toEqual([]);
    }
    expect(met / rooms).toBeGreaterThan(0.33);
    expect(kept).toBeGreaterThan(SEEDS.length / 2);
  });

  it.each(SEEDS)('keeps the bands of a floor out of hearing and out of sight of one another, by seed %i', (seed) => {
    const { wanted, bands } = floorOf(seed, {}, 16);
    const { ground } = wanted;
    const heard: string[] = [];
    bands.forEach(({ foes }, nth) => {
      const others = bands.slice(nth + 1).flatMap((other) => other.foes);
      for (const foe of foes) {
        const here = { at: foe.at, span: 1 };
        const { feet } = reachOf(ground, { ...here, opens: true }, Infinity);
        for (const other of others) {
          const there = { at: other.at, span: 1 };
          const isApart = feetBetween(ground.grid, here, there) > 50 || !hasLine(ground, here, there);
          if (feet[other.at] < 60 || !isApart) heard.push(`${foe.at} ${other.at}`);
        }
      }
    });
    expect(heard).toEqual([]);
  });

  it('stands each on free floor of its own room, two never on one cell, off the doors and the stairs', () => {
    for (const seed of SEEDS) {
      const { wanted, bands } = floorOf(seed, { levels: [5, 5, 5, 5], grade: 'high' });
      const { layout, ground } = wanted;
      const taken = new Set<number>();
      for (const band of bands) {
        const within = new Set(roomCells(layout, layout.rooms[band.room]));
        for (const foe of band.foes) {
          for (const cell of footprintOf(ground.grid, foe)) {
            expect(within.has(cell)).toBe(true);
            expect(taken.has(cell)).toBe(false);
            expect(groundIs(ground, cell, GROUND.solid | GROUND.door)).toBe(false);
            expect(cell).not.toBe(layout.exit.y * layout.width + layout.exit.x);
            taken.add(cell);
          }
        }
      }
    }
  });

  it('keeps every one of them out of sight of where the party comes in, but for one asleep in a room seen into', () => {
    let asleep = 0;
    for (const seed of SEEDS) {
      const { wanted, bands } = floorOf(seed);
      for (const band of bands) {
        const seen = band.foes.some((foe) =>
          wanted.start.some(
            (at) =>
              feetBetween(wanted.ground.grid, { at, span: 1 }, foe) <= SIGHT_FEET &&
              hasLine(wanted.ground, { at, span: 1 }, { at: foe.at, span: 1 })
          )
        );
        if (!seen) continue;
        asleep++;
        expect([band.mood, band.boss], `seed ${seed}`).toEqual(['asleep', true]);
      }
    }
    expect(asleep).toBeGreaterThan(0);
  });

  it('has some on a round of a large floor', () => {
    const moods = SEEDS.flatMap((seed) => floorOf(seed, {}, 16).bands.map(({ mood }) => mood));
    expect(moods.filter((mood) => mood === 'patrol').length).toBeGreaterThan(10);
  });

  it.each(SEEDS)(
    'has nobody on a round that would come upon the party before they have taken a step, by seed %i',
    (seed) => {
      const { wanted, bands } = floorOf(seed, {}, 16);
      const { ground, start } = wanted;
      const draw = seededDraw(seed);
      const met: number[] = [];
      for (const { mood, foes } of bands) {
        if (mood !== 'patrol') continue;
        let members = foes.map(({ at, span }) => ({ at, span }));
        for (let go = 0; go < 12; go++) {
          const ways = planRound(ground, members, new Set(start), foes[0].at, draw);
          for (const at of ways.flat()) {
            const meets = start.some(
              (hero) =>
                feetBetween(ground.grid, { at, span: 1 }, { at: hero, span: 1 }) <= NOTICED_FEET &&
                hasLine(ground, { at, span: 1 }, { at: hero, span: 1 })
            );
            if (meets) met.push(at);
          }
          members = members.map(({ at, span }, index) => ({ at: ways[index].at(-1) ?? at, span }));
        }
      }
      expect(met).toEqual([]);
    }
  );

  it('puts a big one only where it could have come in', () => {
    let big = 0;
    for (const seed of SEEDS) {
      const { wanted, bands } = floorOf(
        seed,
        {
          levels: [5, 5, 5, 5],
          grade: 'high',
          zone: { ...adventureZoneOf('cathedral'), types: ['giant', 'monstrosity'], also: [] },
        },
        16
      );
      for (const foe of bands.flatMap((band) => band.foes).filter(({ span }) => span > 1)) {
        big++;
        const { feet } = reachOf(wanted.ground, { at: foe.at, span: foe.span, opens: true }, Infinity);
        const { layout } = wanted;
        const room = layout.rooms.find((one) => roomCells(layout, one).includes(foe.at))!;
        const within = new Set(roomCells(layout, room));
        expect([...feet.keys()].some((cell) => feet[cell] < Infinity && !within.has(cell))).toBe(true);
      }
    }
    expect(big).toBeGreaterThan(0);
  });

  it.each(RULES_EDITIONS)(
    'spends what a fight is meant to be worth and no more, the one that keeps the floor standing out, %s',
    (edition) => {
      for (const seed of SEEDS) {
        const { wanted, bands } = floorOf(seed, { monsters: rulesShelf(edition).monsters });
        const worth = (band: PlannedBand) => band.foes.reduce((sum, { creature }) => sum + creature.xp, 0);
        const usual = budgetOf(wanted.levels, 'moderate');
        const high = budgetOf(wanted.levels, 'high');
        expect(bands.every((band) => worth(band) > 0 && worth(band) <= high)).toBe(true);
        expect(bands.filter((band) => worth(band) > usual).length).toBeLessThanOrEqual(2);
      }
    }
  );

  it('peoples the cathedral with the dead and those who pray to worse, not with every beast of the land', () => {
    const met = new Set(
      SEEDS.flatMap((seed) => floorOf(seed).bands.flatMap((band) => band.foes.map((foe) => foe.creature.id)))
    );
    expect([...met].some((id) => id.includes('skeleton') || id === 'zombie')).toBe(true);
    for (const id of ['triceratops', 'pirate', 'lion', 'elephant']) expect(met.has(id)).toBe(false);
  });

  it('sets out the same foes for the same draws, and nobody for a party of none', () => {
    expect(floorOf(7).bands).toEqual(floorOf(7).bands);
    expect(floorOf(7, { levels: [] }).bands).toEqual([]);
  });

  it('has some asleep, some keeping to their room and some on their round, the last never on one', () => {
    const bands = SEEDS.flatMap((seed) => floorOf(seed).bands);
    expect(new Set(bands.map((band) => band.mood))).toEqual(new Set(['asleep', 'guard', 'patrol']));
    expect(bands.filter((band) => band.boss).map((band) => band.mood)).not.toContain('patrol');
  });
});
