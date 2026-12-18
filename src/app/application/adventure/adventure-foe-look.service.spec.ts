import { TestBed } from '@angular/core/testing';
import { AdventureBeginService } from '@axe/application/adventure/adventure-begin.service';
import { AdventureFoeLookService } from '@axe/application/adventure/adventure-foe-look.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { DEFAULT_RUN_OPTIONS } from '@axe/domain/adventure/run-records';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { A_WISH, ADVENTURE_PROVIDERS, foesIn } from '@axe/testing/adventure-room';

const COIN = /^assets\/images\/creatures\/[a-z]+\.webp$/;

describe('AdventureFoeLookService', () => {
  let store: ObjectStore;
  let begins: AdventureBeginService;
  let runs: boolean;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    store = TestBed.inject(ObjectStore);
    const home = new GameTable();
    home.initialize();
    TableSelecter.instance.viewTableIdentifier = home.identifier;
    begins = TestBed.inject(AdventureBeginService);
    runs = true;
    vi.spyOn(TestBed.inject(AdventureSeatService), 'runs').mockImplementation(() => runs);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** What each foe of an adventure is drawn as, its picture and its model. */
  function looksOf(run: DungeonRun): [string, string][] {
    return foesIn(run)
      .flat()
      .map((foe) => [pictureOf(foe), foe.modelIdentifier]);
  }

  function pictureOf(foe: GameCharacter): string {
    return `${foe.imageDataElement!.getFirstElementByName('imageIdentifier')!.value}`;
  }

  /** Changes what the foes are drawn as, and waits for the seat that runs the adventure to have them so. */
  async function choose(run: DungeonRun, foeLook: 'pictures' | 'coins'): Promise<void> {
    TestBed.inject(AdventureRunService).change(run, { foeLook });
    TestBed.tick();
    await new Promise((settled) => setTimeout(settled));
  }

  it('makes the foes of an adventure that draws them so as the coins of their kinds, with no models', async () => {
    const run = await begins.begin({ ...A_WISH, options: { ...DEFAULT_RUN_OPTIONS, foeLook: 'coins' } });

    const looks = looksOf(run);
    expect(looks.length).toBeGreaterThan(0);
    for (const [picture, model] of looks) expect([picture, model]).toEqual([expect.stringMatching(COIN), '']);
  });

  it('draws every foe as the coin of its kind once that is chosen, and as it was once it is chosen back', async () => {
    const run = await begins.begin(A_WISH);
    TestBed.inject(AdventureFoeLookService);
    TestBed.tick();
    const before = looksOf(run);
    expect(before.some(([picture]) => !COIN.test(picture))).toBe(true);

    await choose(run, 'coins');
    expect(looksOf(run).every(([picture, model]) => COIN.test(picture) && model === '')).toBe(true);

    await choose(run, 'pictures');
    expect(looksOf(run)).toEqual(before);
  });

  it('leaves a foe somebody gave a picture of their own as it is', async () => {
    const run = await begins.begin(A_WISH);
    TestBed.inject(AdventureFoeLookService);
    TestBed.tick();
    const [mine, ...others] = foesIn(run).flat();
    mine.imageDataElement!.getFirstElementByName('imageIdentifier')!.value = 'a picture of mine';

    await choose(run, 'coins');

    expect(pictureOf(mine)).toBe('a picture of mine');
    expect(others.every((foe) => COIN.test(pictureOf(foe)))).toBe(true);
  });

  it('leaves the foes to the seat that runs the adventure', async () => {
    const run = await begins.begin(A_WISH);
    runs = false;
    TestBed.inject(AdventureFoeLookService);
    TestBed.tick();
    const before = looksOf(run);

    await choose(run, 'coins');

    expect(looksOf(run)).toEqual(before);
  });
});
