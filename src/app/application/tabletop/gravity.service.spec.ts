import { TestBed } from '@angular/core/testing';
import { GravityService } from '@axe/application/tabletop/gravity.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TabletopOverlapRegistryEntry, TabletopOverlapService } from '@axe/application/ui/tabletop-overlap.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GROUND_CHUNK_SAMPLE_COUNT } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { ensureGroundFieldOn } from '@axe/domain/tabletop/ground/ground-field';
import { TableSurface, TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { DoorStyle, Terrain } from '@axe/domain/tabletop/terrain';
import { SPIRAL_STAIR } from '@axe/domain/tabletop/winding-stair';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** A registered piece drawn in an element of its own. */
type DrawnEntry = TabletopOverlapRegistryEntry & { readonly element: HTMLElement };

beforeEach(() => {
  TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
});

function makeTerrain(opts: {
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  altitude?: number;
  posZ?: number;
  identifier?: string;
  surface?: TableSurface;
  rotate?: number;
}): DrawnEntry {
  const terrain = Terrain.create('t', opts.w, opts.d, opts.h, '', '', opts.identifier ?? `terrain_${opts.x}_${opts.y}`);
  terrain.location.x = opts.x;
  terrain.location.y = opts.y;
  terrain.rotate = opts.rotate ?? 0;
  if (opts.surface) terrain.location.surface = opts.surface;
  terrain.posZ = opts.posZ ?? 0;
  void terrain.altitude;
  terrain.altitude = opts.altitude ?? 0;
  const element = document.createElement('div');
  Object.defineProperty(element, 'offsetWidth', { value: opts.w * 50, configurable: true });
  Object.defineProperty(element, 'offsetHeight', { value: opts.d * 50, configurable: true });
  return { object: terrain, element };
}

function makeCharacter(opts: {
  x: number;
  y: number;
  size?: number;
  altitude?: number;
  posZ?: number;
  identifier?: string;
}): DrawnEntry {
  const character = GameCharacter.create('c', opts.size ?? 1, '');
  if (opts.identifier) {
    (character as unknown as { identifier: string }).identifier = opts.identifier;
  }
  character.location.x = opts.x;
  character.location.y = opts.y;
  character.posZ = opts.posZ ?? 0;
  void character.altitude;
  character.altitude = opts.altitude ?? 0;
  const size = (opts.size ?? 1) * 50;
  const element = document.createElement('div');
  Object.defineProperty(element, 'offsetWidth', { value: size, configurable: true });
  Object.defineProperty(element, 'offsetHeight', { value: size, configurable: true });
  return { object: character, element };
}

describe('GravityService.topZ', () => {
  it('the top of terrain is (altitude + height) * gridSize + posZ', () => {
    const entry = makeTerrain({ x: 0, y: 0, w: 1, d: 1, h: 2, altitude: 1, posZ: 25 });
    expect(GravityService.topZ(entry.object, 50)).toBe((1 + 2) * 50 + 25);
  });

  it('the top of a character is altitude * gridSize + posZ, with no height of its own', () => {
    const entry = makeCharacter({ x: 0, y: 0, altitude: 1, posZ: 10 });
    expect(GravityService.topZ(entry.object, 50)).toBe(1 * 50 + 10);
  });
});

describe('GravityService.contactTopZ', () => {
  it('on the floor it matches the top, altitude included', () => {
    const entry = makeTerrain({ x: 0, y: 0, w: 1, d: 1, h: 2, altitude: 1, posZ: 25 });
    expect(GravityService.contactTopZ(entry.object, 'floor', 50)).toBe(GravityService.topZ(entry.object, 50));
  });

  it('on a wall it is the offset plus the terrain height, with no altitude', () => {
    const entry = makeTerrain({ x: 0, y: 0, w: 1, d: 1, h: 2, altitude: 1, posZ: 25 });
    expect(GravityService.contactTopZ(entry.object, 'north-wall', 50)).toBe(25 + 2 * 50);
  });

  it('on a wall anything but terrain is the offset alone, with no depth', () => {
    const entry = makeCharacter({ x: 0, y: 0, altitude: 1, posZ: 10 });
    expect(GravityService.contactTopZ(entry.object, 'east-wall', 50)).toBe(10);
  });
});

describe('GravityService.contactBottomZ', () => {
  it('on the floor it is the height the block was built at, plus what holds it up', () => {
    const entry = makeTerrain({ x: 0, y: 0, w: 1, d: 1, h: 2, altitude: 1, posZ: 25 });
    expect(GravityService.contactBottomZ(entry.object, 'floor', 50)).toBe(1 * 50 + 25);
  });

  it('on a wall it is the offset alone, with no altitude', () => {
    const entry = makeTerrain({ x: 0, y: 0, w: 1, d: 1, h: 2, altitude: 1, posZ: 25 });
    expect(GravityService.contactBottomZ(entry.object, 'north-wall', 50)).toBe(25);
  });

  it('is the top of anything with no depth of its own', () => {
    const entry = makeCharacter({ x: 0, y: 0, altitude: 1, posZ: 10 });
    expect(GravityService.contactBottomZ(entry.object, 'floor', 50)).toBe(
      GravityService.contactTopZ(entry.object, 'floor', 50)
    );
  });
});

describe('GravityService on a table with cells of its own size', () => {
  it('reads a block at the height its own table makes it', () => {
    const entry = makeTerrain({ x: 0, y: 0, w: 1, d: 1, h: 2, altitude: 1, posZ: 0 });

    expect(GravityService.topZ(entry.object, 50)).toBe(150);
    expect(GravityService.topZ(entry.object, 100)).toBe(300);
  });
});

describe('GravityService.findSupportZ', () => {
  it('supports an object whose centre falls within the footprint of another', () => {
    const base = makeTerrain({ x: 0, y: 0, w: 4, d: 4, h: 2, identifier: 'base' });
    const target = makeTerrain({ x: 50, y: 50, w: 1, d: 1, h: 1, identifier: 'target', posZ: 100 });
    const z = GravityService.findSupportZ(target, [base, target], 50);
    expect(z).toBe(2 * 50);
  });

  it('holds up nothing but a block on a block that lets everybody through', () => {
    const tree = makeTerrain({ x: 0, y: 0, w: 4, d: 4, h: 2, identifier: 'tree' });
    (tree.object as Terrain).passage = 'open';
    const piece = makeCharacter({ x: 50, y: 50, posZ: 300 });
    const box = makeTerrain({ x: 50, y: 50, w: 1, d: 1, h: 1, identifier: 'box', posZ: 300 });

    expect(GravityService.findSupportZ(piece, [tree, piece], 50)).toBe(0);
    expect(GravityService.findSupportZ(box, [tree, box], 50)).toBe(2 * 50);
  });

  it('takes the highest of several supports', () => {
    const low = makeTerrain({ x: 0, y: 0, w: 4, d: 4, h: 1, identifier: 'low' });
    const high = makeTerrain({ x: 0, y: 0, w: 4, d: 4, h: 3, identifier: 'high' });
    const target = makeTerrain({ x: 50, y: 50, w: 1, d: 1, h: 1, identifier: 'target', posZ: 200 });
    const z = GravityService.findSupportZ(target, [low, high, target], 50);
    expect(z).toBe(3 * 50);
  });

  it('reads a turned block where it is drawn', () => {
    const beam = makeTerrain({ x: 0, y: 0, w: 4, d: 1, h: 2, identifier: 'beam', rotate: 90 });

    expect(GravityService.findSupportZ(makeCharacter({ x: 75, y: 75, posZ: 300 }), [beam], 50)).toBe(100);
    expect(GravityService.findSupportZ(makeCharacter({ x: 0, y: 0, posZ: 300 }), [beam], 50)).toBe(0);
  });

  it('ignores a footprint the centre falls outside of', () => {
    const base = makeTerrain({ x: 0, y: 0, w: 1, d: 1, h: 2, identifier: 'base' });
    const target = makeTerrain({ x: 500, y: 500, w: 1, d: 1, h: 1, identifier: 'target', posZ: 100 });
    const z = GravityService.findSupportZ(target, [base, target], 50);
    expect(z).toBe(0);
  });

  it('never supports an object on itself', () => {
    const target = makeTerrain({ x: 0, y: 0, w: 1, d: 1, h: 2, identifier: 'target', posZ: 100 });
    const z = GravityService.findSupportZ(target, [target], 50);
    expect(z).toBe(0);
  });

  it('ignores anything above it, so two objects cannot lift each other', () => {
    // A rests on B: A sits at 50, on top of B, which is one cell tall
    const lower = makeTerrain({ x: 0, y: 0, w: 1, d: 1, h: 1, identifier: 'lower', posZ: 0 });
    const upper = makeTerrain({ x: 0, y: 0, w: 1, d: 1, h: 1, identifier: 'upper', posZ: 50 });
    // the upper is supported at 50, the top of the lower
    expect(GravityService.findSupportZ(upper, [lower, upper], 50)).toBe(50);
    // the lower is supported by the ground, since the upper is above it
    expect(GravityService.findSupportZ(lower, [lower, upper], 50)).toBe(0);
  });

  it('two objects side by side on the ground support neither', () => {
    const a = makeTerrain({ x: 0, y: 0, w: 1, d: 1, h: 1, identifier: 'a', posZ: 0 });
    const b = makeTerrain({ x: 0, y: 0, w: 1, d: 1, h: 1, identifier: 'b', posZ: 0 });
    expect(GravityService.findSupportZ(a, [a, b], 50)).toBe(0);
    expect(GravityService.findSupportZ(b, [a, b], 50)).toBe(0);
  });
});

describe('GravityService.isAffectedByGravity', () => {
  it('terrain counts', () => {
    const entry = makeTerrain({ x: 0, y: 0, w: 1, d: 1, h: 1 });
    expect(GravityService.isAffectedByGravity(entry.object)).toBe(true);
  });

  it('a character counts', () => {
    const entry = makeCharacter({ x: 0, y: 0 });
    expect(GravityService.isAffectedByGravity(entry.object)).toBe(true);
  });

  it('anything else on the table does not', () => {
    const obj = { identifier: 'x', altitude: 0, posZ: 0 } as unknown as TabletopObject;
    expect(GravityService.isAffectedByGravity(obj)).toBe(false);
  });
});

describe('applying gravity through the spatial index', () => {
  function setup(entries: DrawnEntry[]): GravityService {
    const overlap = TestBed.inject(TabletopOverlapService);
    for (const e of entries) overlap.register(e.object, e.element);
    return TestBed.inject(GravityService);
  }

  function applyNow(svc: GravityService): void {
    (svc as unknown as { apply(): void }).apply();
  }

  it('drops a character in the air onto the terrain below', () => {
    const base = makeTerrain({ x: 0, y: 0, w: 4, d: 4, h: 2, identifier: 'base' });
    const char = makeCharacter({ x: 50, y: 50, posZ: 300 });
    const svc = setup([base, char]);

    applyNow(svc);

    expect(char.object.posZ).toBe(2 * 50);
  });

  it('writes the height the blocks hold a piece at, whatever the raised ground under it, as an older build does', () => {
    const table = new GameTable();
    table.width = 10;
    table.height = 10;
    table.gridSize = 50;
    table.initialize();
    TestBed.inject(TabletopService).tableSelecter.viewTableIdentifier = table.identifier;
    const heights = new Int16Array(GROUND_CHUNK_SAMPLE_COUNT).fill(3 * 64);
    ensureGroundFieldOn(table).writeChunk({ cx: 0, cy: 0, heights, paint: null });
    const base = makeTerrain({ x: 0, y: 0, w: 4, d: 4, h: 2, identifier: 'base' });
    const onBlock = makeCharacter({ x: 50, y: 50, posZ: 300 });
    const onGround = makeCharacter({ x: 300, y: 300, posZ: 0 });
    const svc = setup([base, onBlock, onGround]);

    applyNow(svc);

    expect(onBlock.object.posZ).toBe(2 * 50);
    expect(onGround.object.posZ).toBe(0);
  });

  it('drops a character onto terrain drawn together with others, in no element of its own', () => {
    const base = makeTerrain({ x: 0, y: 0, w: 4, d: 4, h: 2, identifier: 'base' });
    const char = makeCharacter({ x: 50, y: 50, posZ: 300 });
    const svc = setup([char]);
    TestBed.inject(TabletopOverlapService).registerWithoutElement(base.object, () => undefined);

    applyNow(svc);

    expect(char.object.posZ).toBe(2 * 50);
  });

  it('rests a character on a ramp where it stands, not level with the high end', () => {
    const ramp = makeTerrain({ x: 0, y: 0, w: 4, d: 4, h: 2, identifier: 'ramp' });
    (ramp.object as Terrain).slopeSides = ['s'];
    // The middle of the ramp, half way up it: a piece one cell across stands at 75 + 25.
    const char = makeCharacter({ x: 75, y: 75, posZ: 300 });
    const svc = setup([ramp, char]);

    applyNow(svc);

    expect(char.object.posZ).toBeCloseTo(50);
  });

  it('leaves a character on the tread of a stair that winds it stands on, and lets one over the lowest down to that', () => {
    // Two cells high about a post in the middle of it, come onto from the south and going up by the west.
    const stair = makeTerrain({ x: 0, y: 0, w: 2, d: 2, h: 2, identifier: 'stair' });
    (stair.object as Terrain).modelIdentifier = SPIRAL_STAIR;
    const climbing = makeCharacter({ x: 50, y: 0, posZ: 62.5 });
    const dropped = makeCharacter({ x: 0, y: 50, posZ: 90 });
    const svc = setup([stair, climbing, dropped]);

    applyNow(svc);

    expect(climbing.object.posZ).toBe(62.5);
    expect(dropped.object.posZ).toBe(12.5);
  });

  it('rests a character at the foot of a ramp on the floor', () => {
    const ramp = makeTerrain({ x: 0, y: 0, w: 4, d: 4, h: 2, identifier: 'ramp' });
    (ramp.object as Terrain).slopeSides = ['s'];
    const char = makeCharacter({ x: 75, y: 175, posZ: 300 });
    const svc = setup([ramp, char]);

    applyNow(svc);

    expect(char.object.posZ).toBeCloseTo(0);
  });

  it('lifts a piece that came down inside a ramp back onto its surface', () => {
    const ramp = makeTerrain({ x: 0, y: 0, w: 4, d: 4, h: 2, identifier: 'ramp' });
    (ramp.object as Terrain).slopeSides = ['s'];
    // Let go a little under the surface, which is what snapping to the grid can leave behind
    // when the piece lands further up the slope than it was dragged to.
    const char = makeCharacter({ x: 75, y: 75, posZ: 40 });
    const svc = setup([ramp, char]);

    applyNow(svc);

    expect(char.object.posZ).toBeCloseTo(50);
  });

  it('drops a character through a block that lets everybody through, down to the floor', () => {
    const tree = makeTerrain({ x: 0, y: 0, w: 4, d: 4, h: 2, identifier: 'tree' });
    (tree.object as Terrain).passage = 'open';
    const char = makeCharacter({ x: 50, y: 50, posZ: 300 });
    const svc = setup([tree, char]);

    applyNow(svc);

    expect(char.object.posZ).toBe(0);
  });

  it('leaves a piece standing inside a block that lets everybody through on the floor', () => {
    const tree = makeTerrain({ x: 0, y: 0, w: 2, d: 2, h: 3, identifier: 'tree' });
    (tree.object as Terrain).passage = 'open';
    const char = makeCharacter({ x: 25, y: 25, posZ: 0 });
    const svc = setup([tree, char]);

    applyNow(svc);

    expect(char.object.posZ).toBe(0);
  });

  it('leaves a piece kept above the ground inside a doorway where it is', () => {
    const door = makeTerrain({ x: 0, y: 0, w: 2, d: 2, h: 3, identifier: 'door' });
    (door.object as Terrain).doorStyle = DoorStyle.SWING;
    (door.object as Terrain).isDoorOpen = true;
    const char = makeCharacter({ x: 25, y: 25, posZ: 0 });
    char.object.altitude = 1;
    const svc = setup([door, char]);

    applyNow(svc);

    expect(char.object.posZ).toBe(0);
  });

  it('leaves a piece kept above the ground inside a sheer face where it is', () => {
    const cliff = makeTerrain({ x: 0, y: 0, w: 2, d: 2, h: 6, identifier: 'cliff' });
    (cliff.object as Terrain).blocksClimb = true;
    (cliff.object as Terrain).slopeSides = ['s'];
    const char = makeCharacter({ x: 25, y: 25, posZ: 0 });
    char.object.altitude = 1;
    const svc = setup([cliff, char]);

    applyNow(svc);

    expect(char.object.posZ).toBe(0);
  });

  it('leaves a piece kept above the ground inside a block with a level top where it is', () => {
    const wall = makeTerrain({ x: 0, y: 0, w: 2, d: 2, h: 4, identifier: 'wall' });
    const char = makeCharacter({ x: 25, y: 25, posZ: 0 });
    char.object.altitude = 1;
    const svc = setup([wall, char]);

    applyNow(svc);

    expect(char.object.posZ).toBe(0);
  });

  it('drops a character onto a turned block where the block is drawn', () => {
    // Four cells by one, turned a quarter round about its middle at 100, 25.
    const beam = makeTerrain({ x: 0, y: 0, w: 4, d: 1, h: 2, identifier: 'beam', rotate: 90 });
    const char = makeCharacter({ x: 75, y: 75, posZ: 300 });
    const svc = setup([beam, char]);

    applyNow(svc);

    expect(char.object.posZ).toBe(2 * 50);
  });

  it('drops a character to the floor where a turned block lay before it was turned', () => {
    const beam = makeTerrain({ x: 0, y: 0, w: 4, d: 1, h: 2, identifier: 'beam', rotate: 90 });
    const char = makeCharacter({ x: 0, y: 0, posZ: 300 });
    const svc = setup([beam, char]);

    applyNow(svc);

    expect(char.object.posZ).toBe(0);
  });

  it('leaves distant terrain out, since the index never offers it', () => {
    const base = makeTerrain({ x: 0, y: 0, w: 1, d: 1, h: 2, identifier: 'base' });
    const char = makeCharacter({ x: 2000, y: 2000, posZ: 300 });
    const svc = setup([base, char]);

    applyNow(svc);

    expect(char.object.posZ).toBe(0);
  });

  it('settles a stack several deep', () => {
    // a floating terrain over a base one cell tall, and a floating character over that
    const base = makeTerrain({ x: 0, y: 0, w: 2, d: 2, h: 1, identifier: 'base' });
    const stack = makeTerrain({ x: 0, y: 0, w: 2, d: 2, h: 1, identifier: 'stack', posZ: 300 });
    const char = makeCharacter({ x: 25, y: 25, posZ: 500 });
    const svc = setup([base, stack, char]);

    applyNow(svc);

    // the stack lands at 50 and the character at 100
    expect(stack.object.posZ).toBe(50);
    expect(char.object.posZ).toBe(50 + 50);
  });

  it('leaves a canopy at the height it was built, rather than stacking it on its trunk again', () => {
    // what the field generator builds: a post in the middle of the square, layers of leaves
    // over it at an altitude counted from the ground
    const trunk = makeTerrain({ x: 100, y: 100, w: 0.4, d: 0.4, h: 3, identifier: 'trunk' });
    const lower = makeTerrain({ x: 25, y: 25, w: 3, d: 3, h: 1, altitude: 3, identifier: 'lower' });
    const upper = makeTerrain({ x: 50, y: 50, w: 2, d: 2, h: 1, altitude: 4, identifier: 'upper' });
    const svc = setup([trunk, lower, upper]);

    applyNow(svc);

    expect(lower.object.posZ).toBe(0);
    expect(upper.object.posZ).toBe(0);
  });

  it('still drops terrain that was lifted into the air, down to what is under it', () => {
    const base = makeTerrain({ x: 0, y: 0, w: 4, d: 4, h: 2, identifier: 'base' });
    const falling = makeTerrain({ x: 50, y: 50, w: 1, d: 1, h: 1, altitude: 1, posZ: 300, identifier: 'falling' });
    const svc = setup([base, falling]);

    applyNow(svc);

    // its altitude covers one cell of the two the base stands, so the offset makes up the rest
    expect(falling.object.posZ).toBe(50);
  });

  it('carries a character up with the support, its altitude kept as clearance', () => {
    const base = makeTerrain({ x: 0, y: 0, w: 4, d: 4, h: 2, identifier: 'base' });
    const flying = makeCharacter({ x: 50, y: 50, altitude: 2, posZ: 300 });
    const svc = setup([base, flying]);

    applyNow(svc);

    expect(flying.object.posZ).toBe(100);
  });

  it('stands a piece riding a mount on the mount, at the height its riders stand, wherever the mount is', () => {
    const base = makeTerrain({ x: 0, y: 0, w: 4, d: 4, h: 1, identifier: 'base' });
    const horse = makeCharacter({ x: 0, y: 0, size: 2, posZ: 300 });
    const rider = makeCharacter({ x: 25, y: 25 });
    const mount = horse.object as GameCharacter;
    mount.mountable = '1';
    (rider.object as GameCharacter).ridingOn = mount.identifier;
    const svc = setup([base, horse, rider]);

    applyNow(svc);
    expect(horse.object.posZ).toBe(50);
    expect(rider.object.posZ).toBe(50 + 50);

    mount.mountSeatHeight = '0.5';
    applyNow(svc);
    expect(rider.object.posZ).toBe(50 + 25);
  });

  it('stands a piece riding a mount whose picture has a height of its own on top of it, or at a part of it', () => {
    const robot = makeCharacter({ x: 0, y: 0, size: 2 });
    const pilot = makeCharacter({ x: 25, y: 25 });
    const mount = robot.object as GameCharacter;
    mount.mountable = '1';
    mount.specifyKomaImageFlag = true;
    mount.komaImageHeight = 500;
    (pilot.object as GameCharacter).ridingOn = mount.identifier;
    const svc = setup([robot, pilot]);

    applyNow(svc);
    expect(pilot.object.posZ).toBe(500);

    mount.mountSeatHeight = '75%';
    applyNow(svc);
    expect(pilot.object.posZ).toBe(375);

    mount.mountSeatHeight = '';
    mount.specifyKomaImageFlag = false;
    applyNow(svc);
    expect(pilot.object.posZ).toBe(50);
  });

  it('stands a part where its body stands, whether or not the body is a mount', () => {
    const base = makeTerrain({ x: 0, y: 0, w: 4, d: 4, h: 1, identifier: 'base' });
    const dragon = makeCharacter({ x: 0, y: 0, size: 2, posZ: 300 });
    const head = makeCharacter({ x: 25, y: 25, posZ: 400 });
    const body = dragon.object as GameCharacter;
    body.mountable = '1';
    (head.object as GameCharacter).ridingOn = body.identifier;
    (head.object as GameCharacter).rideSeat = 'part';
    const svc = setup([base, dragon, head]);

    applyNow(svc);
    expect(dragon.object.posZ).toBe(50);
    expect(head.object.posZ).toBe(50);

    body.mountable = '';
    applyNow(svc);
    expect(head.object.posZ).toBe(50);
  });

  it('lets a piece riding nothing it can stand on come down to what is under it', () => {
    const horse = makeCharacter({ x: 0, y: 0, size: 2 });
    const rider = makeCharacter({ x: 25, y: 25, posZ: 200 });
    (rider.object as GameCharacter).ridingOn = horse.object.identifier;
    const svc = setup([horse, rider]);

    applyNow(svc);

    expect(rider.object.posZ).toBe(0);
  });

  it('forces no reflow under a crowd of objects', () => {
    const entries: DrawnEntry[] = [];
    const ROWS = 10;
    const COLS = 10;
    for (let i = 0; i < ROWS; i++) {
      for (let j = 0; j < COLS; j++) {
        entries.push(makeTerrain({ x: i * 60, y: j * 60, w: 1, d: 1, h: 1, identifier: `t_${i}_${j}` }));
      }
    }
    // one floating object whose centre sits over the terrain
    const flying = makeCharacter({ x: 5, y: 5, posZ: 400 });
    entries.push(flying);

    const svc = setup(entries);

    // count the layout reads during one pass; the cache should mean no extra ones
    let postCacheReads = 0;
    const counted = new WeakSet<HTMLElement>();
    for (const e of entries) {
      const el = e.element;
      const fixed = el.offsetWidth;
      Object.defineProperty(el, 'offsetWidth', {
        configurable: true,
        get() {
          if (counted.has(el)) postCacheReads++;
          counted.add(el);
          return fixed;
        },
      });
    }

    applyNow(svc);

    // each element is measured once per pass, while the cache is built
    expect(postCacheReads).toBe(0);
    expect(flying.object.posZ).toBe(50);
  });

  it('measures terrain from its own footprint rather than from the page', () => {
    const base = makeTerrain({ x: 0, y: 0, w: 2, d: 2, h: 1, identifier: 'base' });
    Object.defineProperty(base.element, 'offsetWidth', { value: 0, configurable: true });
    Object.defineProperty(base.element, 'offsetHeight', { value: 0, configurable: true });
    const char = makeCharacter({ x: 25, y: 25, posZ: 200 });
    const svc = setup([base, char]);

    applyNow(svc);

    expect(char.object.posZ).toBe(50);
  });

  it('can be scheduled again once the microtasks from the last pass have drained', async () => {
    const base = makeTerrain({ x: 0, y: 0, w: 1, d: 1, h: 1, identifier: 'base' });
    const char = makeCharacter({ x: 25, y: 25, posZ: 200 });
    const svc = setup([base, char]);

    applyNow(svc);
    expect((svc as unknown as { applying: boolean }).applying).toBe(true);

    // wait for the drain, which is when a real message or pointer event would arrive
    await Promise.resolve();
    await Promise.resolve();

    expect((svc as unknown as { applying: boolean }).applying).toBe(false);
  });

  function selectTable(opts: { width: number; height: number; wallHeight: number }): void {
    const table = new GameTable();
    table.initialize();
    table.width = opts.width;
    table.height = opts.height;
    table.wallHeight = opts.wallHeight;
    table.gridSize = 50;
    TestBed.inject(TabletopService).tableSelecter.viewTableIdentifier = table.identifier;
  }

  it('lands a character on top of a beam reaching out from a wall', () => {
    selectTable({ width: 10, height: 10, wallHeight: 10 });
    // a beam on the north wall reaching four cells into the room
    // which occupies x[100,200] y[0,200] z[450,500], with its top at 500
    const beam = makeTerrain({ x: 100, y: 0, w: 2, d: 1, h: 4, identifier: 'beam', surface: 'north-wall' });
    // a floating character directly over the beam
    const char = makeCharacter({ x: 125, y: 75, posZ: 700 });
    const svc = setup([beam, char]);

    applyNow(svc);

    expect(char.object.posZ).toBe(500);
  });

  it('leaves a character beyond the reach of the beam off it', () => {
    selectTable({ width: 10, height: 10, wallHeight: 10 });
    const beam = makeTerrain({ x: 100, y: 0, w: 2, d: 1, h: 4, identifier: 'beam', surface: 'north-wall' });
    // the centre falls outside the beam's footprint
    const char = makeCharacter({ x: 125, y: 400, posZ: 700 });
    const svc = setup([beam, char]);

    applyNow(svc);

    expect(char.object.posZ).toBe(0);
  });

  it('leaves terrain on a wall where it is; only the floor pulls', () => {
    selectTable({ width: 10, height: 10, wallHeight: 10 });
    const beam = makeTerrain({ x: 100, y: 0, w: 2, d: 1, h: 4, identifier: 'beam', surface: 'north-wall', posZ: 120 });
    const svc = setup([beam]);

    applyNow(svc);

    expect(beam.object.posZ).toBe(120);
  });
});
