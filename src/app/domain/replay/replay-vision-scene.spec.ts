import { TestBed } from '@angular/core/testing';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { replayBoardOf } from '@axe/domain/replay/replay-board-index';
import { type ReplayObjectSnapshot, replayObjectSnapshotsOf } from '@axe/domain/replay/replay-keyframe';
import {
  buildReplayVisionScene,
  readReplayFogAhead,
  replaySeatOf,
  replaySightIn,
  replaySightOf,
  type ReplayVision,
  ReplayVisionCache,
  replayVisionOf,
} from '@axe/domain/replay/replay-vision-scene';
import { CellBits, encodeCellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCount, cellGridOf, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { computeVisibleCellsFor } from '@axe/domain/tabletop/fog/visible-cells';
import { GameTable } from '@axe/domain/tabletop/game-table';
import {
  encodeGroundHeights,
  GROUND_CHUNK_SAMPLE_COUNT,
  GROUND_CHUNK_SAMPLES,
  GROUND_HEIGHT_STEP,
} from '@axe/domain/tabletop/ground/ground-chunk-data';
import { groundSightSegments } from '@axe/domain/tabletop/ground/ground-sight';
import { groundHeightPxAt, groundLiftOfBlock, groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { SegmentIndexes } from '@axe/domain/tabletop/los/segment-index';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { DoorStyle, Terrain } from '@axe/domain/tabletop/terrain';
import {
  eyeHeightPx,
  isPartyEye,
  isPointVisible,
  partyEyeOwners,
  type SceneLight,
  type VisionScene,
} from '@axe/domain/tabletop/vision-scene';
import { assembleScene, collectSegments } from '@axe/domain/tabletop/vision-scene-assembly';
import { collectBlockingCells } from '@axe/domain/tabletop/vision-scene-standing';
import { VisionType } from '@axe/domain/tabletop/vision-types';

function snapshot(identifier: string, aliasName: string, syncData: Record<string, unknown> = {}): ReplayObjectSnapshot {
  return { identifier, aliasName, syncData };
}

function table(overrides: Record<string, unknown> = {}): ReplayObjectSnapshot {
  return snapshot('table-1', 'game-table', {
    width: 20,
    height: 20,
    gridSize: 50,
    darknessEnabled: true,
    darknessLevel: 1,
    ambientColor: '#000000',
    globalIllumination: 0,
    ...overrides,
  });
}

function character(identifier: string, overrides: Record<string, unknown> = {}): ReplayObjectSnapshot {
  return snapshot(identifier, 'character', {
    location: { name: 'table', x: 500, y: 500, surface: 'floor' },
    ...overrides,
  });
}

describe('buildReplayVisionScene()', () => {
  it('builds nothing without a table', () => {
    expect(buildReplayVisionScene([])).toBeNull();
  });

  it('takes the darkness settings of the table as they are', () => {
    const scene = buildReplayVisionScene([table({ ambientColor: '#101020', globalIllumination: 0.25 })]);

    expect(scene).toMatchObject({
      darknessEnabled: true,
      ambientColor: '#101020',
      globalIllumination: 0.25,
      gridSize: 50,
      widthPx: 1000,
      heightPx: 1000,
    });
  });

  it('uses the table being watched', () => {
    const snapshots = [
      table(),
      snapshot('table-2', 'game-table', { width: 5, height: 5, gridSize: 100 }),
      snapshot('selecter', 'TableSelecter', { viewTableIdentifier: 'table-2' }),
    ];

    expect(buildReplayVisionScene(snapshots)?.widthPx).toBe(500);
  });

  it('takes sight from every piece standing on the floor, as the table does, and none put away', () => {
    const snapshots = [
      table(),
      character('c1', { owner: 'alice', visionType: VisionType.DARKVISION, visionRange: 6 }),
      character('c2', { visionType: VisionType.DARKVISION, visionRange: 6 }),
      character('c3', { isNpc: true }),
      character('c4', { owner: 'bob', location: { name: 'inventory', x: 0, y: 0 } }),
    ];

    const sources = buildReplayVisionScene(snapshots)!.visionSources;
    expect(sources.map((source) => [source.sourceId, source.owner, source.isNpc])).toEqual([
      ['c1', 'alice', false],
      ['c2', '', false],
      ['c3', '', true],
    ]);
    expect(sources[0]).toMatchObject({ rangePx: 300 });
  });

  it('counts a piece carrying a light, and a light source, as light', () => {
    const snapshots = [
      table(),
      character('c1', { lightEnabled: true, lightBrightRadius: 2, lightDimRadius: 4, lightColor: '#ffddaa' }),
      snapshot('l1', 'light-source', {
        location: { name: 'table', x: 100, y: 100, surface: 'floor' },
        lightEnabled: true,
        lightBrightRadius: 1,
        lightDimRadius: 3,
      }),
      // An unlit one does not count.
      snapshot('l2', 'light-source', {
        location: { name: 'table', x: 0, y: 0 },
        lightEnabled: false,
      }),
    ];

    const lights = buildReplayVisionScene(snapshots)!.lights;
    expect(lights).toHaveLength(2);
    expect(lights.map((light) => light.dimPx).sort((a, b) => a - b)).toEqual([150, 200]);
  });

  it('shines only the lights of the table in view', () => {
    const snapshots = [
      table(),
      { identifier: 't2', aliasName: 'game-table', syncData: { attributes: { width: 10, height: 10, gridSize: 50 } } },
      snapshot('l1', 'light-source', { location: { name: 'table', x: 0, y: 0 }, lightEnabled: true }),
      {
        ...snapshot('l2', 'light-source', { location: { name: 'table', x: 0, y: 0 }, lightEnabled: true }),
        syncData: {
          ...snapshot('l2', 'light-source', { location: { name: 'table', x: 0, y: 0 }, lightEnabled: true }).syncData,
          parentIdentifier: 't2',
        },
      },
    ];

    expect(buildReplayVisionScene(snapshots)!.lights).toHaveLength(1);
  });

  it('lights a following light where its piece stands', () => {
    const snapshots = [
      table(),
      character('c1', { location: { name: 'table', x: 700, y: 300, surface: 'floor' } }),
      snapshot('l1', 'light-source', {
        location: { name: 'table', x: 0, y: 0, surface: 'floor' },
        lightEnabled: true,
        lightDimRadius: 2,
        followingCharacterIdentifier: 'c1',
      }),
    ];

    const light = buildReplayVisionScene(snapshots)!.lights[0];
    expect(light.x).toBe(725);
    expect(light.y).toBe(325);
  });

  it.each(['concealed', 'graveyard'])(
    'puts out a following light while its piece is off the table, %s, where the piece last stood',
    (place) => {
      const light = snapshot('l1', 'light-source', {
        location: { name: 'table', x: 700, y: 300, surface: 'floor' },
        lightEnabled: true,
        lightDimRadius: 2,
        followingCharacterIdentifier: 'c1',
      });
      const away = character('c1', { location: { name: place, x: 700, y: 300, surface: 'floor' } });

      expect(buildReplayVisionScene([table(), away, light])!.lights).toEqual([]);
      expect(buildReplayVisionScene([table(), light])!.lights).toHaveLength(1);
    }
  );

  it('blocks sight with terrain that stands as a wall', () => {
    const wall = snapshot('t1', 'terrain', {
      location: { name: 'table', x: 600, y: 0, surface: 'floor' },
      parentIdentifier: 'table-1',
      width: 1,
      depth: 20,
      hasWall: true,
      blocksSight: true,
    });
    const scene = buildReplayVisionScene([table(), wall])!;

    // The edge of the table and the four sides of the terrain are added.
    expect(scene.sightSegments.length).toBeGreaterThan(4);
    expect(isPointVisible(scene, 100, 500, { userId: 'gm', isGameMaster: true })).toBe(true);
  });

  it('stops sight only at a block hanging under the table in view, as the table draws no other', () => {
    const wall = (parentIdentifier: string) =>
      snapshot('t1', 'terrain', {
        location: { name: 'table', x: 600, y: 0, surface: 'floor' },
        parentIdentifier,
        width: 1,
        depth: 20,
        hasWall: true,
        blocksSight: true,
      });
    const edgesOf = (parentIdentifier: string) =>
      buildReplayVisionScene([table(), wall(parentIdentifier)])!.sightSegments.length;
    const bare = buildReplayVisionScene([table()])!.sightSegments.length;

    expect(edgesOf('table-1')).toBeGreaterThan(bare);
    expect(edgesOf('elsewhere')).toBe(bare);
    expect(edgesOf('')).toBe(bare);
  });

  it('reads a block that came to rest on something at its real height, and to the floor beneath', () => {
    const shelf = snapshot('t1', 'terrain', {
      location: { name: 'table', x: 600, y: 0, surface: 'floor' },
      parentIdentifier: 'table-1',
      width: 1,
      depth: 20,
      height: 1,
      posZ: 150,
      hasWall: true,
      blocksSight: true,
    });
    const scene = buildReplayVisionScene([table(), shelf])!;
    const stood = scene.sightSegments.filter((segment) => segment.heightPx === 200);

    expect(stood.length).toBeGreaterThan(0);
    // Whatever it came to rest on is under it, so the way beneath is not a way through.
    expect(stood[0].basePx).toBe(0);
  });

  it('hangs a block built to stand clear of the floor at the height it was built at', () => {
    const arch = snapshot('t1', 'terrain', {
      location: { name: 'table', x: 600, y: 0, surface: 'floor' },
      parentIdentifier: 'table-1',
      width: 1,
      depth: 20,
      height: 1,
      altitude: 3,
      hasWall: true,
      blocksSight: true,
    });
    const scene = buildReplayVisionScene([table(), arch])!;
    const hung = scene.sightSegments.filter((segment) => segment.basePx !== undefined && segment.basePx > 0);

    expect(hung.length).toBeGreaterThan(0);
    expect(hung[0]).toMatchObject({ basePx: 150, heightPx: 200 });
  });
});

describe('the raised ground of a recorded table', () => {
  /** A ridge two cells high running down the table across columns 8 to 10, as one chunk keeps it. */
  const RIDGE = (() => {
    const heights = new Int16Array(GROUND_CHUNK_SAMPLE_COUNT);
    for (let j = 0; j < GROUND_CHUNK_SAMPLES; j++) {
      for (let i = 16; i <= 20; i++) heights[j * GROUND_CHUNK_SAMPLES + i] = 2 / GROUND_HEIGHT_STEP;
    }
    return heights;
  })();
  const ridge = [
    snapshot('ground', 'ground-field', { parentIdentifier: 'table-1' }),
    snapshot('ground_0_0', 'ground-chunk', {
      parentIdentifier: 'ground',
      cx: '0',
      cy: '0',
      heights: encodeGroundHeights(RIDGE),
      paint: '',
    }),
  ];
  const surface = groundSurfaceOf([{ cx: 0, cy: 0, heights: RIDGE, paint: null }]);
  const scout = character('scout', {
    owner: 'alice',
    visionType: VisionType.DARKVISION,
    visionRange: 15,
    location: { name: 'table', x: 100, y: 500, surface: 'floor' },
  });
  const ALICE = { userId: 'alice', role: PeerRole.Player };

  it('stops sight and light at its rises, by the very walls the table reads the same ground as', () => {
    const scene = buildReplayVisionScene([table(), ...ridge])!;
    const rises = groundSightSegments(surface, 1000, 1000, 50);

    expect(rises.length).toBeGreaterThan(0);
    expect(scene.sightSegments).toEqual(expect.arrayContaining(rises));
    expect(scene.lightSegments).toEqual(expect.arrayContaining(rises));
  });

  it('keeps from a seat in the dark what stands behind a rise, as the table does, and not without it', () => {
    const behind = (snapshots: ReplayObjectSnapshot[]) => replaySightOf(snapshots, ALICE).sees(725, 525, 25);

    expect(behind([table(), scout, ...ridge])).toBe(false);
    expect(behind([table(), scout])).toBe(true);
  });

  it('keeps under the fog the ground behind a rise, as the table does, and not without it', () => {
    const fogged = (snapshots: ReplayObjectSnapshot[]) => {
      const fog = replaySightOf(snapshots, ALICE).fog!;
      return fog.visible.get(cellIndexAt(fog.grid, 725, 525));
    };
    const foggy = table({ darknessEnabled: false, fogEnabled: true, fogMode: 'soft' });
    const room = [snapshot('cursor-alice', 'PeerCursor', { userId: 'alice', role: PeerRole.Player })];

    expect(fogged([foggy, scout, ...room, ...ridge])).toBe(false);
    expect(fogged([foggy, scout, ...room])).toBe(true);
  });

  it('clears the top of a rise the eyes look up onto, asked about where a piece standing there would be met', () => {
    const foggy = table({ darknessEnabled: false, fogEnabled: true, fogMode: 'soft' });
    const room = [snapshot('cursor-alice', 'PeerCursor', { userId: 'alice', role: PeerRole.Player })];
    const fog = replaySightOf([foggy, scout, ...room, ...ridge], ALICE).fog!;

    expect(fog.visible.get(cellIndexAt(fog.grid, 475, 525))).toBe(true);
  });

  it('lifts the eyes and the lights standing on it, as the table lifts them', () => {
    const onTop = character('lookout', {
      owner: 'alice',
      lightEnabled: true,
      lightBrightRadius: 2,
      location: { name: 'table', x: 425, y: 500, surface: 'floor' },
    });
    const scene = buildReplayVisionScene([table(), onTop, ...ridge])!;
    const lift = groundHeightPxAt(surface, 50, 450, 525);

    expect(lift).toBeCloseTo(100, 5);
    expect(scene.visionSources[0].z).toBeCloseTo(eyeHeightPx(0, 0, 50) + lift, 5);
    expect(scene.lights[0].z).toBeCloseTo(eyeHeightPx(0, 0, 50) + lift, 5);
  });

  it('lifts a wall standing on it as far as the table lets it down onto it', () => {
    const wall = snapshot('w1', 'terrain', {
      location: { name: 'table', x: 400, y: 0, surface: 'floor' },
      parentIdentifier: 'table-1',
      width: 2,
      depth: 1,
      height: 1,
      hasWall: true,
      blocksSight: true,
    });
    const lift = groundLiftOfBlock(surface, 50, { location: { x: 400, y: 0 }, width: 2, depth: 1, rotate: 0 });
    const tops = buildReplayVisionScene([table(), wall, ...ridge])!.sightSegments.filter(
      (segment) => segment.basePx !== undefined
    );

    expect(lift).toBeGreaterThan(0);
    expect(tops[0]).toMatchObject({ basePx: lift, heightPx: lift + 50 });
  });
});

describe('replaySeatOf()', () => {
  const cursor = (userId: string, role: string) => snapshot(`cursor-${userId}`, 'PeerCursor', { userId, role });
  const snapshots = [
    table(),
    character('c1', { owner: 'alice', partyIdentifier: 'party-1' }),
    character('c2', { owner: 'gm' }),
    character('c3', { owner: 'alice', partyIdentifier: 'party-3', location: { name: 'graveyard', x: 0, y: 0 } }),
    snapshot('party-2', 'party', { players: 'alice' }),
    cursor('gm', PeerRole.GameMaster),
    cursor('alice', PeerRole.Player),
    cursor('carol', PeerRole.Player),
    cursor('watcher', PeerRole.Guest),
  ];

  it('lets the game master see everything', () => {
    expect(replaySeatOf(snapshots, { userId: 'gm', role: PeerRole.GameMaster })).toEqual({
      userId: 'gm',
      isGameMaster: true,
    });
  });

  it('seats a player in the parties of their characters wherever they are, and in those that name them', () => {
    const seat = replaySeatOf(snapshots, { userId: 'alice', role: PeerRole.Player });

    expect(seat).toMatchObject({ userId: 'alice', isGameMaster: false });
    expect([...(seat.partyIds ?? [])].sort()).toEqual(['party-1', 'party-2', 'party-3']);
  });

  it('seats a spectator with the players in the room, and not with whatever the game master owns', () => {
    expect(replaySeatOf(snapshots, { userId: '', role: PeerRole.Guest })).toEqual({
      userId: '',
      isGameMaster: false,
      visionOwnerIds: ['alice', 'carol'],
    });
  });

  it("lends a spectator's darkness the sight of the players in the room alone", () => {
    const dark = [
      table(),
      cursor('gm', PeerRole.GameMaster),
      cursor('alice', PeerRole.Player),
      character('watchman', {
        owner: 'gm',
        visionType: VisionType.DARKVISION,
        visionRange: 6,
        location: { name: 'table', x: 200, y: 200, surface: 'floor' },
      }),
    ];

    const guest = replaySightOf(dark, { userId: '', role: PeerRole.Guest });

    expect(guest.plan!.reveals).toEqual([]);
    expect(guest.sees(225, 225, 0)).toBe(false);
  });
});

describe('replaySightOf()', () => {
  const gm = { userId: 'gm', role: PeerRole.GameMaster };

  it('draws no darkness for a table that uses none', () => {
    expect(replaySightOf([table({ darknessEnabled: false })], gm).plan).toBeNull();
  });

  it('returns the darkness and the lights for one that does', () => {
    const plan = replaySightOf(
      [table(), character('c1', { lightEnabled: true, lightBrightRadius: 2, lightDimRadius: 4 })],
      gm
    ).plan!;

    expect(plan.darknessAlpha).toBeGreaterThan(0);
    expect(plan.reveals.length).toBeGreaterThan(0);
    expect(plan.glows.length).toBeGreaterThan(0);
  });

  it('shows a different reach to each viewer', () => {
    const snapshots = [
      table(),
      character('c1', {
        owner: 'alice',
        visionType: VisionType.DARKVISION,
        visionRange: 6,
        location: { name: 'table', x: 200, y: 200, surface: 'floor' },
      }),
    ];

    const alice = replaySightOf(snapshots, { userId: 'alice', role: PeerRole.Player }).plan!;
    const bob = replaySightOf(snapshots, { userId: 'bob', role: PeerRole.Player }).plan!;

    expect(alice.reveals.length).toBeGreaterThan(bob.reveals.length);
  });

  describe('a light the seat does not see', () => {
    const lamp = (x: number) =>
      snapshot('lamp', 'light-source', {
        location: { name: 'table', x, y: 500, surface: 'floor' },
        parentIdentifier: 'table-1',
        lightEnabled: true,
        lightBrightRadius: 1,
        lightDimRadius: 2,
      });
    const wall = snapshot('wall', 'terrain', {
      location: { name: 'table', x: 600, y: 0, surface: 'floor' },
      parentIdentifier: 'table-1',
      width: 1,
      depth: 20,
      height: 5,
      hasWall: true,
      blocksSight: true,
    });
    const scout = character('scout', {
      owner: 'alice',
      visionType: VisionType.NORMAL,
      location: { name: 'table', x: 100, y: 500, surface: 'floor' },
    });
    const alice = { userId: 'alice', role: PeerRole.Player };

    it('casts no pool and no glow for the seat, behind a wall from its eyes', () => {
      const sight = replaySightOf([table(), wall, scout, lamp(900)], alice);

      expect(sight.plan!.glows).toEqual([]);
      expect(sight.shines('lamp')).toBe(false);
    });

    it('shines for the seat where its eyes reach it, and always for the game master', () => {
      expect(replaySightOf([table(), wall, scout, lamp(300)], alice).shines('lamp')).toBe(true);
      expect(replaySightOf([table(), wall, scout, lamp(900)], gm).shines('lamp')).toBe(true);
      expect(replaySightOf([table(), wall, scout, lamp(900)], gm).plan!.glows).toHaveLength(1);
    });

    it('shines for everyone where the table is not dark', () => {
      expect(replaySightOf([table({ darknessEnabled: false }), wall, scout, lamp(900)], alice).shines('lamp')).toBe(
        true
      );
    });
  });
});

describe('the fog over a recorded board', () => {
  const cursor = (userId: string, role: string) => snapshot(`cursor-${userId}`, 'PeerCursor', { userId, role });
  const foggy = (overrides: Record<string, unknown> = {}) =>
    table({ darknessEnabled: false, fogEnabled: true, fogMode: 'hard', fogColor: '#778899', ...overrides });
  const scout = character('scout', {
    owner: 'alice',
    visionRange: 2,
    location: { name: 'table', x: 100, y: 100, surface: 'floor' },
  });
  const room = [cursor('gm', PeerRole.GameMaster), cursor('alice', PeerRole.Player)];

  it('keeps nothing from the game master', () => {
    expect(replaySightOf([foggy(), scout, ...room], { userId: 'gm', role: PeerRole.GameMaster }).fog).toBeNull();
  });

  it('keeps nothing where the fog is off', () => {
    expect(replaySightOf([table(), scout, ...room], { userId: '', role: PeerRole.Guest }).fog).toBeNull();
  });

  it("clears the ground the party's eyes reach now, and leaves the rest under the fog", () => {
    const fog = replaySightOf([foggy(), scout, ...room], { userId: '', role: PeerRole.Guest }).fog!;

    expect(fog.color).toBe('#778899');
    expect(fog.explored.get(fog.grid.cols * 2 + 2)).toBe(true);
    expect(fog.explored.get(fog.grid.cols * 15 + 15)).toBe(false);
  });

  it("does not clear the ground the game master's own pieces see", () => {
    const watchman = character('watchman', {
      owner: 'gm',
      visionRange: 2,
      location: { name: 'table', x: 800, y: 800, surface: 'floor' },
    });
    const fog = replaySightOf([foggy(), scout, watchman, ...room], { userId: '', role: PeerRole.Guest }).fog!;

    expect(fog.explored.get(fog.grid.cols * 16 + 16)).toBe(false);
  });

  it('clears the ground the record of where the party has been holds, on a table that keeps it', () => {
    const far = 20 * 15 + 15;
    const walked = new CellBits(400);
    walked.set(far);
    const memory = snapshot('fog-memory_table-1', 'fog-memory', {
      parentIdentifier: 'table-1',
      cols: 20,
      rows: 20,
      gridType: 0,
      bits: encodeCellBits(walked),
      found: 'monster',
    });
    const guest = { userId: '', role: PeerRole.Guest };

    const remembered = replaySightOf([foggy({ fogMode: 'easy' }), scout, memory, ...room], guest).fog!;
    const forgotten = replaySightOf([foggy({ fogMode: 'hard' }), scout, memory, ...room], guest).fog!;

    expect(remembered.explored.get(far)).toBe(true);
    expect(remembered.found.has('monster')).toBe(true);
    expect(forgotten.explored.get(far)).toBe(false);
    expect(forgotten.found.size).toBe(0);
  });

  describe('worked out ahead, a pair of eyes at a time', () => {
    const eye = (identifier: string, x: number, overrides: Record<string, unknown> = {}) =>
      character(identifier, { visionRange: 2, location: { name: 'table', x, y: 500, surface: 'floor' }, ...overrides });
    const eyes = [
      scout,
      eye('stray', 300),
      eye('lantern-bearer', 500, { isNpc: true }),
      eye('watchman', 700, { owner: 'gm' }),
    ];
    const seats = [
      { userId: '', role: PeerRole.Guest },
      { userId: 'alice', role: PeerRole.Player },
    ];

    /** How many pairs of eyes reading each seat's fog and the pieces it has found works out. */
    function workedOutReading(vision: ReplayVision, cache: ReplayVisionCache): number {
      let worked = 0;
      const recall = cache.memo.recall.bind(cache.memo);
      const spy = vi.spyOn(cache.memo, 'recall').mockImplementation((id, key, around, work) =>
        recall(id, key, around, () => {
          worked++;
          return work();
        })
      );
      for (const seat of seats) {
        const sight = replaySightIn(vision, seat);
        void sight.fog;
        void sight.found;
      }
      spy.mockRestore();
      return worked;
    }

    it('works out ahead every pair a seat reads the fog from, the party’s and those nobody claimed, one a call', () => {
      const cache = new ReplayVisionCache();
      const vision = replayVisionOf(replayBoardOf([foggy(), ...eyes, ...room]), true, cache);

      let pairs = 0;
      while (readReplayFogAhead(vision)) pairs++;

      expect(pairs).toBe(3);
      expect(workedOutReading(vision, cache)).toBe(0);
    });

    it('works out no pair again for the board after, while neither the eyes nor what they look through change', () => {
      const cache = new ReplayVisionCache();
      const board = replayBoardOf([foggy(), ...eyes, ...room]);
      while (readReplayFogAhead(replayVisionOf(board, true, cache)));

      expect(readReplayFogAhead(replayVisionOf(board, true, cache))).toBe(false);
    });

    it('reads each seat the same fog worked out ahead as worked out as it is read', () => {
      const snapshots = [foggy(), ...eyes, ...room];
      const ahead = replayVisionOf(replayBoardOf(snapshots), true, new ReplayVisionCache());
      while (readReplayFogAhead(ahead));
      const asRead = replayVisionOf(replayBoardOf(snapshots), true, new ReplayVisionCache());

      for (const seat of seats) {
        const [one, other] = [replaySightIn(ahead, seat).fog!, replaySightIn(asRead, seat).fog!];
        expect(encodeCellBits(one.visible)).toBe(encodeCellBits(other.visible));
        expect(encodeCellBits(one.explored)).toBe(encodeCellBits(other.explored));
      }
    });

    it('works out nothing ahead where the board keeps no fog', () => {
      expect(readReplayFogAhead(replayVisionOf(replayBoardOf([table(), ...eyes, ...room])))).toBe(false);
    });
  });
});

describe('a recorded table, read as the table reads itself', () => {
  beforeEach(() => TestBed.configureTestingModule({}));

  /**
   * A room the table's own assembly reads: walls, a block turned and raised, a door standing open, a
   * block that gives off light, a bank nobody sees through, a pool of dark and a shaft of daylight, a
   * torch on a wall, a lamp following a piece, a lit piece on a wall, a lit piece of no size, and the
   * eyes of a player's piece beside a wall.
   */
  function room(): GameTable {
    const table = new GameTable('t-live');
    table.width = 12;
    table.height = 10;
    table.gridSize = 50;
    table.wallHeight = 4;
    table.initialize();
    table.darknessEnabled = true;
    table.fogEnabled = true;
    table.fogMode = 'normal';
    table.showNorthWall = true;
    table.showWestWall = true;
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const block = (name: string, x: number, y: number, set: (terrain: Terrain) => void = () => {}): Terrain => {
      const terrain = Terrain.create(name, 2, 1, 2, '', '');
      terrain.location.x = x;
      terrain.location.y = y;
      set(terrain);
      table.appendChild(terrain);
      return terrain;
    };
    block('壁', 100, 150);
    block('柱', 300, 250, (terrain) => {
      terrain.rotate = 30;
      terrain.altitude = 0.5;
    });
    block('扉', 450, 100, (terrain) => terrain.setDoor(DoorStyle.SWING, true));
    block('灯籠', 500, 350, (terrain) => {
      terrain.lightEnabled = true;
      terrain.lightBrightRadius = 2;
    });
    const air = (name: string, x: number, set: (ambience: TableAmbience) => void): void => {
      const ambience = TableAmbience.create(name, 'fog', 2, 2);
      ambience.location = { name: 'table', x, y: 300 };
      set(ambience);
      table.appendChild(ambience);
    };
    air('霧の帯', 150, (bank) => (bank.blocksSight = true));
    air('闇', 350, (pool) => (pool.brightness = 'dark'));
    air('陽だまり', 450, (shaft) => (shaft.brightness = 'bright'));
    const torch = LightSource.create('壁の松明');
    torch.location = { name: 'table', x: 200, y: 50, surface: 'north-wall' };
    table.appendChild(torch);
    const hero = GameCharacter.create('勇者', 1, '');
    hero.location = { name: 'table', x: 150, y: 200 };
    hero.owner = 'alice';
    hero.visionType = VisionType.DARKVISION;
    hero.visionRange = 4;
    const lantern = LightSource.create('ランタン');
    lantern.followingCharacterIdentifier = hero.identifier;
    table.appendChild(lantern);
    const sconce = GameCharacter.create('燭台の精', 1, '');
    sconce.location = { name: 'table', x: 300, y: 80, surface: 'west-wall' };
    sconce.lightEnabled = true;
    sconce.lightBrightRadius = 1;
    const mote = GameCharacter.create('光の粒', 0, '');
    mote.location = { name: 'table', x: 400, y: 400 };
    mote.lightEnabled = true;
    mote.castsShadow = true;
    return table;
  }

  function scenes(): { live: VisionScene; recorded: VisionScene } {
    const table = room();
    const characters = ObjectStore.instance.getObjects<GameCharacter>(GameCharacter);
    const standing = collectSegments(table, 50, 600, 500);
    const live = assembleScene(table, characters, standing, (identifier) =>
      ObjectStore.instance.get<GameCharacter>(identifier)
    );
    const cursor = snapshot('cursor-alice', 'PeerCursor', { userId: 'alice', role: PeerRole.Player });
    const recorded = buildReplayVisionScene([...replayObjectSnapshotsOf(ObjectStore.instance.getObjects()), cursor])!;
    return { live, recorded };
  }

  const byId = (lights: readonly SceneLight[]) => [...lights].sort((a, b) => a.sourceId.localeCompare(b.sourceId));

  it('stops sight and light at the very edges the table does, the banks nobody sees through among them', () => {
    const { live, recorded } = scenes();

    expect(recorded.sightSegments).toEqual(live.sightSegments);
    expect(recorded.lightSegments).toEqual(live.lightSegments);
  });

  it('holds the ground under a pool of dark or of light at the brightness the table does', () => {
    const { live, recorded } = scenes();

    expect(recorded.brightAreas).toEqual(live.brightAreas);
    expect(recorded.brightAreas).toHaveLength(2);
  });

  it('hangs every light where the table hangs it, one on a wall on the wall', () => {
    const { live, recorded } = scenes();

    expect(byId(recorded.lights)).toEqual(byId(live.lights));
    expect(recorded.lights.filter((light) => light.surface !== 'floor')).toHaveLength(2);
  });

  it('looks out from the eyes the table looks from, and throws the shadows it throws', () => {
    const { live, recorded } = scenes();
    const eyes = (scene: VisionScene) => scene.visionSources.map(({ lobes: _, ...eye }) => eye);
    const shadows = (scene: VisionScene) => scene.shadowCasters.map(({ imageUrl: _, ...caster }) => caster);

    expect(eyes(recorded)).toEqual(eyes(live));
    expect(shadows(recorded)).toEqual(shadows(live));
  });

  it('clears under the fog the very cells the table clears, a wall asked about at its face', () => {
    const table = room();
    const characters = ObjectStore.instance.getObjects<GameCharacter>(GameCharacter);
    const live = assembleScene(table, characters, collectSegments(table, 50, 600, 500), (identifier) =>
      ObjectStore.instance.get<GameCharacter>(identifier)
    );
    const grid = cellGridOf(table.width, table.height, table.gridSize, table.gridType);
    const walls = collectBlockingCells(table.terrains, grid);
    const indexes = new SegmentIndexes(live.sightSegments, 100);
    const cleared = new CellBits(cellCount(grid));
    const party = partyEyeOwners(['alice'], live.visionSources);
    for (const eye of live.visionSources) {
      if (!isPartyEye(eye, party)) continue;
      cleared.or(
        computeVisibleCellsFor(eye, {
          scene: live,
          grid,
          indexes,
          blocking: walls.cells,
          blockingTops: walls.tops,
          blockingBases: walls.bases,
        })
      );
    }
    const cursor = snapshot('cursor-alice', 'PeerCursor', { userId: 'alice', role: PeerRole.Player });
    const recorded = [...replayObjectSnapshotsOf(ObjectStore.instance.getObjects()), cursor];

    const fog = replaySightOf(recorded, { userId: '', role: PeerRole.Guest }).fog!;

    const wallsCleared = walls.cells.copy();
    wallsCleared.and(fog.explored);
    expect(wallsCleared.isEmpty).toBe(false);
    expect(fog.explored.equals(cleared)).toBe(true);
  });
});
