import { TestBed } from '@angular/core/testing';
import { PieceGlideService } from '@axe/application/tabletop/piece-glide.service';
import { TransientPlacementService } from '@axe/application/tabletop/transient-placement.service';
import { MotionService } from '@axe/application/ui/motion.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const CELL = 50;

describe('PieceGlideService', () => {
  let glides: PieceGlideService;
  let piece: GameCharacter;
  let frames: FrameRequestCallback[];
  let now: number;

  beforeEach(async () => {
    [frames, now] = [[], 1000];
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run));
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    const table = new GameTable();
    table.gridSize = CELL;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    vi.spyOn(TestBed.inject(MotionService), 'enabled').mockReturnValue(true);
    piece = GameCharacter.create('コマ', 1, '');
    piece.location = { name: 'table', x: 100, y: 100 };
    glides = TestBed.inject(PieceGlideService);
    await told();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function moveTo(x: number, y: number, over: Partial<GameCharacter['location']> = {}): Promise<void> {
    piece.location = { ...piece.location, x, y, ...over };
    await told();
  }

  /** Waits until what changed has been told of, which objects do together a moment later. */
  async function told(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
  }

  function pictures(count: number): (number | null)[] {
    return Array.from({ length: count }, () => {
      now += 1000 / 60;
      for (const run of frames.splice(0)) run(now);
      return glides.placed().get(piece.identifier)?.x ?? null;
    });
  }

  it('shows a piece moved to the next cell going there, from where it stood, and then where it stands', async () => {
    await moveTo(150, 100);
    expect(glides.placed().get(piece.identifier)).toMatchObject({ x: 100, y: 100, surface: 'floor' });

    const way = pictures(60);
    const shown = way.filter((x) => x !== null);
    expect(shown.length).toBeGreaterThan(6);
    for (const [index, x] of shown.entries()) expect(x).toBeGreaterThanOrEqual(shown[index - 1] ?? 100);
    expect(way.at(-1)).toBeNull();
    expect(frames).toHaveLength(0);
    expect(piece.location.x).toBe(150);
  });

  it('puts a piece at once where it goes further than the next cell, or to another place altogether', async () => {
    await moveTo(400, 100);
    expect(glides.placed().size).toBe(0);
    await moveTo(450, 100, { name: 'common' });
    expect(glides.placed().size).toBe(0);

    await moveTo(450, 100, { name: 'table' });
    await moveTo(500, 100);
    pictures(2);
    expect(glides.placed().size).toBe(1);
    await moveTo(100, 100);
    expect(glides.placed().size).toBe(0);
  });

  it('leaves a piece in a hand to the hand, and everything at once to a reader who asks for less motion', async () => {
    const transient = TestBed.inject(TransientPlacementService);
    transient.place(piece.identifier, { surface: 'floor', x: 120, y: 100, z: 0 });
    await moveTo(150, 100);
    expect(glides.placed().size).toBe(0);
    transient.release(piece.identifier);

    vi.mocked(TestBed.inject(MotionService).enabled).mockReturnValue(false);
    await moveTo(200, 100);
    expect(glides.placed().size).toBe(0);
  });

  it('leaves a piece where a hand puts it down, its object telling of that only once the hand has let go', async () => {
    const transient = TestBed.inject(TransientPlacementService);
    transient.place(piece.identifier, { surface: 'floor', x: 130, y: 100, z: 0 });
    await moveTo(130, 100);
    transient.place(piece.identifier, { surface: 'floor', x: 200, y: 100, z: 0 });
    TestBed.tick();
    piece.location = { ...piece.location, x: 200 };
    transient.release(piece.identifier);
    await told();
    expect(glides.placed().size).toBe(0);

    await moveTo(250, 100);
    expect(glides.placed().get(piece.identifier)).toMatchObject({ x: 200, y: 100 });
  });

  it('goes on to where it is taken up in a hand no more, and tells of nothing for a change but of where it stands', async () => {
    await moveTo(150, 100);
    pictures(3);
    TestBed.inject(TransientPlacementService).place(piece.identifier, { surface: 'floor', x: 130, y: 90, z: 0 });
    pictures(1);
    expect(glides.placed().size).toBe(0);

    TestBed.inject(TransientPlacementService).release(piece.identifier);
    piece.rotate = 90;
    await told();
    expect(glides.placed().size).toBe(0);
  });

  it('forgets a piece that is no more', async () => {
    await moveTo(150, 100);
    piece.destroy();
    await told();
    pictures(2);
    expect(glides.placed().size).toBe(0);
  });
});
