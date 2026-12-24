import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { StandingSeenService } from '@axe/application/adventure/standing-seen.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { StandingSpell } from '@axe/domain/rules5e/battle';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('StandingSeenService', () => {
  let floor: LittleFloor;
  let store: ObjectStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    floor = littleFloor(['a.......', '........', '......G.', '........']);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  const left = (spell: string, over: Partial<StandingSpell> = {}): StandingSpell => ({
    spell,
    from: floor.piece('a').sceneKey,
    level: 5,
    dc: 15,
    bonus: 7,
    plus: 4,
    turns: 9,
    ...over,
  });

  /** What is seen of what spells left on the floor, out of a fight or in one, once the rules of it are read. */
  async function seenOf(standing: readonly StandingSpell[], isFighting = false) {
    const seen = TestBed.inject(StandingSeenService);
    const [who, foe] = [floor.piece('a').sceneKey, floor.piece('G').sceneKey];
    if (isFighting) floor.run.fight = JSON.stringify({ bands: ['G'], order: [who, foe], standing, who, round: 1 });
    else floor.run.standing = JSON.stringify(standing);
    TestBed.tick();
    await vi.waitFor(() => expect(TestBed.inject(AdventureBoardService).wordsOf(floor.run)).not.toBeNull());
    await Promise.resolve();
    TestBed.tick();
    return seen;
  }

  it('sees what spells left in a fight and out of one', async () => {
    const fog = left('fog-cloud', { cells: [9, 10], centre: 9 });
    const out = await seenOf([fog]);
    expect(out.seen()?.spells.map(({ spell }) => spell)).toEqual(['fog-cloud']);
    const within = await seenOf([{ ...fog, spell: 'web' }], true);
    await vi.waitFor(() => expect(within.seen()?.spells.map(({ spell }) => spell)).toEqual(['web']));
    expect(within.seen()?.nameOf(floor.piece('a').sceneKey)).toBe('a');
  });

  it('sees nothing, and reads no board for it, where no spell is going on', async () => {
    const reads = vi.spyOn(TestBed.inject(AdventureBoardService), 'read');
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const { seen } = await seenOf([]);
    expect(seen()).toBeNull();
    expect(reads).not.toHaveBeenCalled();
  });

  it('leaves out the cells this seat is not shown, and a spell none of whose cells it is', async () => {
    vi.spyOn(TestBed.inject(VisionService), 'isCellShown').mockImplementation((_, cell) => cell !== 10 && cell !== 20);
    const seen = await seenOf([
      left('fog-cloud', { cells: [9, 10], centre: 9 }),
      left('web', { cells: [20], centre: 20 }),
    ]);
    const spells = seen.seen()!.spells;
    expect(spells.map(({ spell, cells }) => [spell, cells])).toEqual([['fog-cloud', [9]]]);
    expect(spells[0].floors[0].cells).toEqual([9]);
  });

  it('leaves out what stands of a wall, or hangs somewhere, where this seat is not shown it', async () => {
    vi.spyOn(TestBed.inject(VisionService), 'isCellShown').mockImplementation((_, cell) => cell !== 11 && cell !== 20);
    const wall = { key: 1, cells: [9, 10, 11], form: 'straight' as const, high: 20 };
    const seen = await seenOf([left('wall-of-fire', { wall }), left('moonbeam', { cells: [19, 20], centre: 20 })]);
    const [fire, beam] = seen.seen()!.spells;
    expect(fire.walls.map(({ run, on }) => [run, on])).toEqual([
      [
        [9, 10, 11],
        [9, 10],
      ],
    ]);
    expect([beam.floors.length, beam.signs]).toEqual([1, []]);
  });

  it('sees what one of the party puts before the mind of a foe, with nothing else left of any spell', async () => {
    const [a, foe] = [floor.piece('a').sceneKey, floor.piece('G').sceneKey];
    const place = { at: 12, span: 2 };
    const festers = { damage: [], stands: { feet: 10, within: 5 }, place };
    floor.run.fighters = JSON.stringify({ [foe]: { effects: [{ name: 'phantasmal-force', from: a, festers }] } });
    const seen = await seenOf([]);
    await vi.waitFor(() => expect(seen.seen()?.spells.map(({ spell }) => spell)).toEqual(['phantasmal-force']));
    expect(seen.seen()!.spells[0].cells).toEqual([12, 13, 20, 21]);
  });

  it('goes with whoever a spell is about, read anew only as somebody comes to another cell', async () => {
    const seen = await seenOf([left('spirit-guardians')]);
    const reads = vi.spyOn(TestBed.inject(AdventureBoardService), 'read');
    expect(seen.seen()!.spells[0].floors[0].cells).not.toContain(15);
    const before = reads.mock.calls.length;
    const piece = floor.piece('a');
    const version = TestBed.inject(ObjectChangeService).versionOf(piece.identifier);
    const was = version();
    piece.location = { ...piece.location, x: 4 };
    await vi.waitFor(() => expect(version()).toBeGreaterThan(was));
    seen.seen();
    expect(reads.mock.calls.length).toBe(before);
    piece.location = { ...piece.location, x: 200 };
    await vi.waitFor(() => expect(seen.seen()!.spells[0].floors[0].cells).toContain(15));
  });
});
