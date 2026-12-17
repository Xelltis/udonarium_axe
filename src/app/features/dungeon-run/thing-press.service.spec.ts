import { TestBed } from '@angular/core/testing';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AtHandService, SIGHT_MS } from '@axe/application/adventure/at-hand.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ThingPressService } from '@axe/features/dungeon-run/thing-press.service';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

const CELL = 50;

describe('ThingPressService', () => {
  let store: ObjectStore;
  let floor: LittleFloor;
  let table: HTMLElement;
  let leftToTable: string[];
  let frames: FrameRequestCallback[];
  const ask = vi.fn<AdventureRunService['ask']>();
  const show = vi.fn<SnackbarService['show']>();

  beforeEach(() => {
    vi.useFakeTimers();
    ask.mockReset();
    show.mockReset();
    TestBed.configureTestingModule({
      providers: [
        ...ADVENTURE_PROVIDERS,
        AtHandService,
        ThingPressService,
        { provide: SnackbarService, useValue: { show } },
      ],
    });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    table = document.createElement('div');
    table.id = 'app-table-layer';
    document.body.appendChild(table);
    leftToTable = [];
    table.addEventListener('click', () => leftToTable.push('click'));
    frames = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((run) => frames.push(run));
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    table.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** Sets out a floor seen from straight above, with a pixel of the page to a pixel of the floor. */
  async function about(...rows: string[]): Promise<void> {
    floor = littleFloor(rows);
    const pick = TestBed.inject(TablePickService);
    vi.spyOn(pick, 'faceAt').mockReturnValue('floor');
    vi.spyOn(pick, 'pressedAt').mockImplementation((x, y) => {
      const under = floor.table.terrains.find(
        ({ location }) => location.x === Math.floor(x / CELL) * CELL && location.y === Math.floor(y / CELL) * CELL
      );
      const pressed = under && { target: { id: under.identifier, layer: 'terrain' } };
      return (pressed ?? null) as ReturnType<TablePickService['pressedAt']>;
    });
    vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(ask);
    TestBed.inject(ThingPressService);
    await vi.advanceTimersByTimeAsync(SIGHT_MS);
    TestBed.tick();
  }

  const sent = (type: string, init: PointerEventInit, on: Element = table) => {
    on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, ...init }));
    for (const run of frames.splice(0)) run(0);
  };
  const middle = (across: number, down: number) => ({ clientX: across * CELL + 25, clientY: down * CELL + 25 });
  function press(across: number, down: number, { movedPx = 0, on = table as Element } = {}): void {
    const { clientX, clientY } = middle(across, down);
    sent('pointerdown', { clientX, clientY }, on);
    sent('pointerup', { clientX: clientX + movedPx, clientY }, on);
    sent('click', { clientX: clientX + movedPx, clientY, detail: 1 }, on);
  }

  it('opens what somebody is by at a press on it, which the table hears nothing of', async () => {
    await about('$a..%');
    press(0, 0);
    expect(ask.mock.calls).toEqual([['open', floor.piece('a').sceneKey, 't0']]);
    expect([leftToTable, show.mock.calls]).toEqual([[], []]);
  });

  it('says to come nearer for what nobody is by', async () => {
    await about('$a..%');
    press(4, 0);
    expect([ask.mock.calls, show.mock.calls]).toEqual([[], [['近づくと開けられます']]]);
  });

  it('leaves to the table a drag, a press on anything else, and one on what is open', async () => {
    await about('$a#.');
    press(0, 0, { movedPx: 40 });
    press(2, 0);
    press(3, 0);
    floor.run.things = floor.run.things.replace('"done":false', '"done":true');
    await vi.advanceTimersByTimeAsync(SIGHT_MS);
    press(0, 0);
    expect([ask.mock.calls, show.mock.calls, leftToTable.length]).toEqual([[], [], 4]);
  });

  it('hears nothing of a press on what lies over the table', async () => {
    await about('$a');
    const over = document.createElement('button');
    document.body.appendChild(over);
    press(0, 0, { on: over });
    over.remove();
    expect(ask).not.toHaveBeenCalled();
  });

  it('is a hand over what may be opened from where they stand, and over nothing else', async () => {
    await about('$a..%');
    const over = (across: number) => {
      sent('pointermove', { ...middle(across, 0), pointerType: 'mouse' });
      return table.style.cursor;
    };
    expect([over(0), over(3), over(4), over(0)]).toEqual(['pointer', '', '', 'pointer']);
    TestBed.resetTestingModule();
    expect(table.style.cursor).toBe('');
  });

  it('frames on the floor what is in reach', async () => {
    await about('$a..%');
    const [{ marks }, ...others] = TestBed.inject(ThingPressService)['frames']();
    expect([marks, others]).toMatchObject([
      [{ kind: 'line', points: [{ x: -5, y: -5 }, {}, { x: 55, y: 55 }, {}] }],
      [],
    ]);
  });
});
