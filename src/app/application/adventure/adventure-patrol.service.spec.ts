import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventurePatrolService, ROUND_STEP_MS } from '@axe/application/adventure/adventure-patrol.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { changeRunOptions, readRunBands } from '@axe/domain/adventure/run-records';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('AdventurePatrolService', () => {
  let patrol: AdventurePatrolService;
  let store: ObjectStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    patrol = TestBed.inject(AdventurePatrolService);
    patrol.draw = () => 0.99;
    vi.spyOn(TestBed.inject(AdventureSeatService), 'runs').mockReturnValue(true);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function laid(...rows: string[]): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    floor.run.bands = JSON.stringify(readRunBands(floor.run.bands).map((band) => ({ ...band, mood: 'patrol' })));
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    vi.useFakeTimers();
    return floor;
  }

  const acrossOf = (floor: LittleFloor, letter: string) => floor.standing(floor.piece(letter))[0];

  it('walks a band a step at a time where the party sees it', async () => {
    const floor = await laid('aG......');
    void patrol.round(floor.run);
    await vi.advanceTimersByTimeAsync(0);
    expect(acrossOf(floor, 'G')).toBe(2);
    await vi.advanceTimersByTimeAsync(ROUND_STEP_MS);
    expect(acrossOf(floor, 'G')).toBe(3);
    await vi.advanceTimersByTimeAsync(ROUND_STEP_MS * 5);
    expect(acrossOf(floor, 'G')).toBe(6);
  });

  it('is where it was going at once out of sight, and where nothing is to take time', async () => {
    const floor = await laid('a#G.....');
    const stood = vi.spyOn(TestBed.inject(AdventureBoardService), 'stand');
    await patrol.round(floor.run);
    expect([acrossOf(floor, 'G'), stood.mock.calls.length]).toEqual([7, 1]);

    floor.run.destroy();
    const open = await laid('aG......');
    open.run.options = changeRunOptions('', { pace: 'instant' });
    await patrol.round(open.run);
    expect(acrossOf(open, 'G')).toBe(6);
  });

  it('stops where it has come to as a fight breaks out or the adventure is stopped', async () => {
    const floor = await laid('aG......');
    void patrol.round(floor.run);
    await vi.advanceTimersByTimeAsync(0);
    floor.run.paused = '1';
    await vi.advanceTimersByTimeAsync(ROUND_STEP_MS * 5);
    expect(acrossOf(floor, 'G')).toBe(2);

    const rolled = vi.spyOn(patrol, 'draw');
    await patrol.round(floor.run);
    expect(rolled).not.toHaveBeenCalled();
    expect(acrossOf(floor, 'G')).toBe(2);
  });

  it('goes no farther once the party has gone on to another floor, or has fallen', async () => {
    const floor = await laid('aG......');
    void patrol.round(floor.run);
    await vi.advanceTimersByTimeAsync(0);
    const other = new GameTable();
    other.initialize();
    floor.run.tableIdentifier = other.identifier;
    await vi.advanceTimersByTimeAsync(ROUND_STEP_MS * 5);
    expect(acrossOf(floor, 'G')).toBe(2);

    floor.run.tableIdentifier = floor.table.identifier;
    floor.run.over = 'lost';
    await patrol.round(floor.run);
    expect(acrossOf(floor, 'G')).toBe(2);
  });

  it('leaves alone those who keep no round, are roused or hurt, are held by a hand or are played by one', async () => {
    const floor = await laid('a.......', 'G.......', 'H.......', 'I.......', 'J.......', 'K.......');
    const bands = readRunBands(floor.run.bands);
    floor.run.bands = JSON.stringify(
      bands.map((band) => ({
        ...band,
        mood: band.id === 'G' ? 'guard' : band.mood,
        roused: band.id === 'H',
        stung: band.id === 'K',
      }))
    );
    floor.piece('I').autoPlay = '0';
    PeerCursor.myCursor.carrying = floor.piece('J').sceneKey;
    floor.run.options = changeRunOptions('', { pace: 'instant' });
    await patrol.round(floor.run);
    expect(['G', 'H', 'I', 'J', 'K'].map((letter) => acrossOf(floor, letter))).toEqual([0, 0, 0, 0, 0]);
  });

  it('keeps about the place a band was first seen at, round after round', async () => {
    const floor = await laid(`a#G${'.'.repeat(30)}`);
    floor.run.options = changeRunOptions('', { pace: 'instant' });
    for (let go = 0; go < 6; go++) await patrol.round(floor.run);
    expect(acrossOf(floor, 'G')).toBeLessThanOrEqual(10);
  });

  it('stops short of where it would be heard or seen by another band, as long as that one lives', async () => {
    const floor = await laid(`a#G${'.'.repeat(13)}H`);
    floor.run.options = changeRunOptions('', { pace: 'instant' });
    floor.run.bands = JSON.stringify(
      readRunBands(floor.run.bands).map((band) => ({ ...band, mood: band.id === 'H' ? 'guard' : band.mood }))
    );
    await patrol.round(floor.run);
    expect([acrossOf(floor, 'G'), acrossOf(floor, 'H')]).toEqual([4, 16]);

    rulesFieldOf(floor.piece('H'), 'hp')!.currentValue = '0';
    await patrol.round(floor.run);
    expect(acrossOf(floor, 'G')).toBeGreaterThan(4);
  });
});
