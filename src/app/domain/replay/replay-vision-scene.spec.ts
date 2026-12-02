import { PeerRole } from '@axe/domain/peer/peer-role';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';
import { buildReplayVisionScene, replaySeatOf, replaySightOf } from '@axe/domain/replay/replay-vision-scene';
import { CellBits, encodeCellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { isPointVisible } from '@axe/domain/tabletop/vision-scene';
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
});
