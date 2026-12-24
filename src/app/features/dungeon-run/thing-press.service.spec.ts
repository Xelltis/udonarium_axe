import { TestBed } from '@angular/core/testing';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AtHandService, SIGHT_MS } from '@axe/application/adventure/at-hand.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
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
    vi.spyOn(pick, 'landingAt').mockImplementation((x, y) => ({ x, y, z: 0 }));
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

  it('drinks of a spring at a press on it, and says to come nearer for a shrine as for a spring', async () => {
    await about('~a...&..~');
    press(0, 0);
    expect([ask.mock.calls, show.mock.calls]).toEqual([[['open', floor.piece('a').sceneKey, 't0']], []]);
    press(5, 0);
    press(8, 0);
    expect(show.mock.calls).toEqual([['近づくと祈れます'], ['近づくと水を飲めます']]);
  });

  it('pulls a lever at a press on it, and says of a door it holds shut that a lever opens it', async () => {
    await about('!a..=.+..!');
    press(0, 0);
    expect([ask.mock.calls, show.mock.calls]).toEqual([[['open', floor.piece('a').sceneKey, 't0']], []]);
    press(9, 0);
    press(4, 0);
    const barred = '鍵がかかっています。この階のどこかにあるレバーで開きます';
    expect(show.mock.calls).toEqual([['近づくと引けます'], [barred]]);
    expect(leftToTable).toEqual([]);

    press(6, 0);
    expect([show.mock.calls.length, leftToTable.length]).toEqual([2, 1]);
    floor.run.things = floor.run.things.replaceAll('"done":false', '"done":true');
    await vi.advanceTimersByTimeAsync(SIGHT_MS);
    press(4, 0);
    expect([show.mock.calls.length, leftToTable.length]).toEqual([2, 2]);
  });

  it('leaves a door its lever holds shut to the table once the master unlocks it by hand', async () => {
    await about('!a..=.');
    floor.doors[0].isDoorLocked = false;
    press(4, 0);
    expect([show.mock.calls.length, leftToTable.length]).toEqual([0, 1]);
  });

  it('sees to a trap at a press on its mark by whoever is by it, or says to come nearer', async () => {
    await about('a.....', '......');
    const trap = (id: string, cells: number[], over = {}) => ({
      id,
      kind: 'net',
      tier: 0,
      cells,
      known: true,
      ...over,
    });
    floor.run.snares = JSON.stringify([trap('t0', [1, 2, 7, 8]), trap('t1', [4]), trap('t2', [5], { known: false })]);
    await vi.advanceTimersByTimeAsync(SIGHT_MS);
    press(2, 1);
    expect([ask.mock.calls, show.mock.calls]).toEqual([[['disarm', floor.piece('a').sceneKey, 't0/cut']], []]);
    press(4, 0);
    expect([ask.mock.calls.length, show.mock.calls]).toEqual([1, [['近づくと罠を外せます']]]);
    press(5, 0);
    press(3, 0);
    expect([ask.mock.calls.length, show.mock.calls.length, leftToTable.length]).toEqual([1, 1, 2]);
  });

  it('never brings down a ceiling on purpose', async () => {
    await about('a.....', '......');
    const roof = { id: 't0', kind: 'roof', tier: 0, cells: [1], known: true };
    floor.run.edition = '5.1';
    floor.run.snares = JSON.stringify([roof]);
    await vi.advanceTimersByTimeAsync(SIGHT_MS);
    press(1, 0);
    expect(ask.mock.calls.every(([, , what]) => what === 't0/cut')).toBe(true);
  });

  it('lights a keg foes stand by, but says whom of the party it would catch where it would', async () => {
    await about('a....G*...', '..........');
    press(6, 0);
    expect([ask.mock.calls, show.mock.calls]).toEqual([[['light', floor.piece('a').sceneKey, 'k0']], []]);
    floor.piece('a').location = { ...floor.piece('a').location, x: 4 * CELL };
    await vi.advanceTimersByTimeAsync(SIGHT_MS);
    press(6, 0);
    expect([ask.mock.calls.length, show.mock.calls]).toEqual([
      1,
      [['aも爆発に巻き込まれます。それでもつけるときは「火薬の樽に火をつける」を押してください']],
    ]);
  });

  it('leaves to the table a press on a keg with no foe by it', async () => {
    await about('a....*....G');
    press(5, 0);
    expect([ask.mock.calls, show.mock.calls, leftToTable]).toEqual([[], [], ['click']]);
  });

  it('leaves to the table a press on somebody who stands on a trap', async () => {
    await about('ab');
    floor.run.snares = JSON.stringify([{ id: 't0', kind: 'statue', tier: 0, cells: [1], known: true }]);
    await vi.advanceTimersByTimeAsync(SIGHT_MS);
    const piece = { target: { id: floor.piece('b').identifier, layer: 'character' } };
    vi.spyOn(TestBed.inject(TablePickService), 'pressedAt').mockReturnValue(piece as never);
    press(1, 0);
    expect([ask.mock.calls, leftToTable]).toEqual([[], ['click']]);
  });

  it('leaves to the table a press on filth, which nothing is done about', async () => {
    await about('a.....');
    floor.run.snares = JSON.stringify([{ id: 'filth', kind: 'filth', tier: 0, cells: [1], known: true }]);
    await vi.advanceTimersByTimeAsync(SIGHT_MS);
    press(1, 0);
    expect([ask.mock.calls, show.mock.calls, leftToTable]).toEqual([[], [], ['click']]);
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

  it('opens a shut door somebody stands by at a press on it, and points it out with a hand as the mouse is over it', async () => {
    await about('a+..+');
    const [near, far] = floor.doors;
    const presses = TestBed.inject(ThingPressService);
    const over = (across: number) => {
      sent('pointermove', { ...middle(across, 0), pointerType: 'mouse' });
      return [presses.pointedDoor(), table.style.cursor];
    };
    expect([over(1), over(4)]).toEqual([
      [near, 'pointer'],
      [null, ''],
    ]);
    over(1);
    sent('pointermove', { ...middle(1, 0), pointerType: 'mouse', buttons: 1 });
    expect(presses.pointedDoor()).toBeNull();
    press(1, 0);
    expect([near.isDoorOpen, far.isDoorOpen, leftToTable, ask.mock.calls]).toEqual([true, false, [], []]);
    press(4, 0);
    expect(leftToTable).toEqual(['click']);
  });

  it('says a shut door somebody stands by is locked, and of one a lever holds that a lever opens it', async () => {
    await about('a+..!', '=....');
    const [locked, barred] = floor.doors;
    locked.isDoorLocked = true;
    await vi.advanceTimersByTimeAsync(SIGHT_MS);
    press(1, 0);
    press(0, 1);
    const lever = '鍵がかかっています。この階のどこかにあるレバーで開きます';
    expect([locked.isDoorOpen, barred.isDoorOpen, show.mock.calls]).toEqual([
      false,
      false,
      [['鍵がかかっていて開かない'], [lever]],
    ]);
  });

  it('has a rogue pick the lock of a door it stands by at a press on it, whether or not a lever would open it', async () => {
    await about('b=a+..!', '.......');
    const [barred, locked] = floor.doors;
    locked.isDoorLocked = true;
    const rogue = floor.piece('a');
    rogue.rulesKey = writeRulesKey({ edition: '5.2.1', role: 'rogue', level: 1 });
    await vi.advanceTimersByTimeAsync(SIGHT_MS);
    press(1, 0);
    press(3, 0);
    TestBed.inject(ThingPressService).openDoor(locked);
    expect(ask.mock.calls).toEqual([
      ['unlock', rogue.sceneKey, '1'],
      ['unlock', rogue.sceneKey, '3'],
      ['unlock', rogue.sceneKey, '3'],
    ]);
    expect([barred.isDoorOpen, locked.isDoorOpen, show.mock.calls, leftToTable]).toEqual([false, false, [], []]);
  });

  it('frames on the floor what is in reach', async () => {
    await about('$a..%');
    const [{ marks }, ...others] = TestBed.inject(ThingPressService)['frames']();
    expect([marks, others]).toMatchObject([
      [{ kind: 'line', points: [{ x: -5, y: -5 }, {}, { x: 55, y: 55 }, {}] }],
      [],
    ]);
  });

  it('frames on the floor a keg that foes stand by', async () => {
    await about('a....G*..*', '..........');
    const [{ marks }] = TestBed.inject(ThingPressService)['frames']();
    expect(marks).toMatchObject([{ kind: 'line', points: [{ x: 295, y: -5 }, {}, { x: 355, y: 55 }, {}] }]);
  });
});
