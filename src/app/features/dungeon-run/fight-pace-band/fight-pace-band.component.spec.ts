import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readRunOptions } from '@axe/domain/adventure/run-records';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { FightPaceBandComponent } from '@axe/features/dungeon-run/fight-pace-band/fight-pace-band.component';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('FightPaceBandComponent', () => {
  let fixture: ComponentFixture<FightPaceBandComponent>;
  let floor: LittleFloor;
  let store: ObjectStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [FightPaceBandComponent], providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([PeerCursor.myCursor]);
    floor = littleFloor(['a.G']);
    floor.run.fight = JSON.stringify({ bands: ['G'], order: [], standing: [], who: '', round: 1 });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function settled(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function atTurnOf(letter: string): Promise<void> {
    vi.spyOn(TestBed.inject(TurnOrderService), 'currentIdentifier', 'get').mockReturnValue(
      floor.piece(letter).identifier
    );
    fixture = TestBed.createComponent(FightPaceBandComponent);
    return settled();
  }

  const found = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const press = (id: string) => {
    found(id)!.click();
    return settled();
  };

  it('tells who moves by themselves, and stands back for a turn a hand plays', async () => {
    await atTurnOf('G');
    expect(found('fight-pace-mover')!.textContent!.trim()).toBe('Gの手番');
    floor.piece('G').autoPlay = '0';
    await settled();
    expect(found('fight-pace')).toBeNull();

    await atTurnOf('a');
    expect(found('fight-pace')).toBeNull();
  });

  it('names nobody this reader is not to know of', async () => {
    vi.spyOn(TestBed.inject(VisionService), 'mayBeNamed').mockReturnValue(false);
    await atTurnOf('G');
    expect(found('fight-pace-mover')!.textContent!.trim()).toBe('見えない敵の手番');
  });

  it('stops what moves by itself, and lets it go on', async () => {
    await atTurnOf('G');
    await press('fight-pace-pause');
    expect(floor.run.isPaused).toBe(true);
    expect(found('fight-pace-mover')!.textContent!.trim()).toBe('一時停止中');
    await press('fight-pace-pause');
    expect(floor.run.isPaused).toBe(false);
  });

  it('sets how fast it goes, and shows which is set', async () => {
    await atTurnOf('G');
    expect(found('fight-pace-plain')!.getAttribute('aria-pressed')).toBe('true');
    await press('fight-pace-quick');
    expect(readRunOptions(floor.run.options).pace).toBe('quick');
    expect(found('fight-pace-quick')!.getAttribute('aria-pressed')).toBe('true');
    expect(found('fight-pace-plain')!.getAttribute('aria-pressed')).toBe('false');
  });

  it('takes a turn that goes by itself in hand', async () => {
    floor.piece('a').autoPlay = '1';
    await atTurnOf('a');
    await press('fight-pace-take');
    expect(floor.piece('a').autoPlay).toBe('');
    expect(found('fight-pace')).toBeNull();
  });

  it('leaves how fast it goes to whoever leads, and is not there for a seat with nothing to say', async () => {
    const master = PeerCursor.myCursor;
    const player = new PeerCursor();
    player.role = PeerRole.Player;
    player.initialize();
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([player, master]);
    master.role = PeerRole.GameMaster;
    PeerCursor.myCursor = player;
    await atTurnOf('G');
    expect(found('fight-pace')).toBeNull();

    floor.piece('a').autoPlay = '1';
    await atTurnOf('a');
    expect(found('fight-pace-take')).not.toBeNull();
    expect([found('fight-pace-pause'), found('fight-pace-quick')]).toEqual([null, null]);
    floor.run.paused = '1';
    await settled();
    expect(found('fight-pace')).toBeNull();
  });

  it('goes on with a fight held at a turn a hand plays', async () => {
    floor.run.paused = '1';
    await atTurnOf('a');
    expect([found('fight-pace-take'), found('fight-pace-mover')!.textContent!.trim()]).toEqual([null, '一時停止中']);
    await press('fight-pace-pause');
    expect([floor.run.isPaused, found('fight-pace')]).toEqual([false, null]);
  });
});
