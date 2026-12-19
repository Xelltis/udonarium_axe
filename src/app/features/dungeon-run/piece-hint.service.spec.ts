import { TestBed } from '@angular/core/testing';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { FloorCanvasesService } from '@axe/application/tabletop/floor-canvases.service';
import { type MoveWarden, MoveWardenService } from '@axe/application/tabletop/move-warden.service';
import { PointedPieceService } from '@axe/application/tabletop/pointed-piece.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TableToolInHandService } from '@axe/application/tabletop/table-tool-in-hand.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PieceHintService } from '@axe/features/dungeon-run/piece-hint.service';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

const CELL = 50;

describe('PieceHintService', () => {
  let store: ObjectStore;
  let floor: LittleFloor;
  let table: HTMLElement;
  let frames: FrameRequestCallback[];
  let wardens: MoveWardenService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    table = document.createElement('div');
    table.id = 'app-table-layer';
    document.body.appendChild(table);
    frames = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((run) => frames.push(run));
    floor = littleFloor(['a..', '.b.']);
    const pick = TestBed.inject(TablePickService);
    vi.spyOn(pick, 'faceAt').mockReturnValue('floor');
    vi.spyOn(pick, 'pressedAt').mockImplementation((x, y) => {
      const under = store
        .getObjects(GameCharacter)
        .find(
          ({ location }) => location.x === Math.floor(x / CELL) * CELL && location.y === Math.floor(y / CELL) * CELL
        );
      const pressed = under && { target: { id: under.identifier, layer: 'character' } };
      return (pressed ?? null) as ReturnType<TablePickService['pressedAt']>;
    });
    wardens = TestBed.inject(MoveWardenService);
    wardens.current = {} as MoveWarden;
    TestBed.inject(PieceHintService);
  });

  afterEach(() => {
    wardens.current = null;
    TestBed.inject(PointerDeviceService).isDragging = false;
    TestBed.resetTestingModule();
    table.remove();
    vi.restoreAllMocks();
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  const pointed = () => TestBed.inject(PointedPieceService).piece();
  const laid = () => {
    TestBed.tick();
    return TestBed.inject(FloorCanvasesService)
      .all()
      .filter(({ id }) => id.startsWith('pointed-piece'));
  };
  const moved = (across: number, down: number, init: PointerEventInit = {}, on: Element = table) => {
    const at = { clientX: across * CELL + 25, clientY: down * CELL + 25, pointerType: 'mouse' };
    on.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, ...at, ...init }));
    for (const run of frames.splice(0)) run(0);
  };

  it('points out the piece a press where the mouse rests would take up, with a ring round its feet', () => {
    moved(1, 1);
    expect(pointed()).toBe(floor.piece('b'));
    const [ring] = laid();
    expect([ring.heightPx, ring.box.x < CELL, ring.box.x + ring.box.width > 2 * CELL]).toEqual([4, true, true]);
    expect(ring.box.width).toBeLessThan(2 * CELL);
    moved(0, 0);
    expect(pointed()).toBe(floor.piece('a'));
    moved(2, 0);
    expect([pointed(), laid()]).toEqual([null, []]);
  });

  it('lays the ring where the piece stands, however high that is', () => {
    floor.piece('b').posZ = 100;
    moved(1, 1);
    expect(laid().map(({ heightPx }) => heightPx)).toEqual([104]);
  });

  it('looks where the mouse is once a frame, however often it is moved', () => {
    const at = (across: number) => ({ clientX: across * CELL + 25, clientY: 25, pointerType: 'mouse' });
    table.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, ...at(0) }));
    const asked = frames.length;
    table.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, ...at(2) }));
    expect(frames).toHaveLength(asked);
    for (const run of frames.splice(0)) run(0);
    expect(pointed()).toBeNull();
  });

  it('points out nothing off an adventure, for a finger, or for a piece locked in place', () => {
    wardens.current = null;
    moved(0, 0);
    expect(pointed()).toBeNull();
    wardens.current = {} as MoveWarden;
    moved(0, 0, { pointerType: 'touch' });
    expect(pointed()).toBeNull();
    floor.piece('a').isLock = true;
    moved(0, 0);
    expect(pointed()).toBeNull();
  });

  it('points out nothing with a button down, while a piece is carried, or while a tool or the turn has the presses', () => {
    const cases: [string, () => void][] = [
      ['button', () => moved(0, 0, { buttons: 1 })],
      [
        'carried',
        () => {
          TestBed.inject(PointerDeviceService).isDragging = true;
          moved(0, 0);
          TestBed.inject(PointerDeviceService).isDragging = false;
        },
      ],
      [
        'tool',
        () => {
          const inHand = vi.spyOn(TestBed.inject(TableToolInHandService), 'isInHand').mockReturnValue(true);
          moved(0, 0);
          inHand.mockRestore();
        },
      ],
      [
        'armed',
        () => {
          const armed = vi.spyOn(TestBed.inject(HandTurnService), 'armed').mockReturnValue({} as never);
          moved(0, 0);
          armed.mockRestore();
        },
      ],
      [
        'offered',
        () => {
          const offered = vi.spyOn(TestBed.inject(HandTurnService), 'offered').mockReturnValue(0);
          moved(0, 0);
          offered.mockRestore();
        },
      ],
    ];
    const seen = cases.map(([why, move]) => {
      moved(1, 1);
      move();
      return [why, pointed()];
    });
    expect(seen).toEqual(cases.map(([why]) => [why, null]));
  });

  it('points out nothing over a control on the table, off the table, or once the mouse has left the page', () => {
    const button = document.createElement('button');
    table.appendChild(button);
    moved(0, 0);
    moved(0, 0, {}, button);
    expect(pointed()).toBeNull();
    moved(0, 0);
    moved(0, 0, {}, document.body);
    expect(pointed()).toBeNull();
    moved(0, 0);
    document.dispatchEvent(new PointerEvent('pointerout', { relatedTarget: null }));
    expect(pointed()).toBeNull();
  });

  it('points out the piece whose handle the mouse is on, which a press there turns, but no other thing’s, nor one off the table', () => {
    const handleOf = (identifier: string, within: Element = table) => {
      const piece = document.createElement('div');
      piece.setAttribute('data-object-id', identifier);
      const handle = document.createElement('div');
      handle.className = 'rotate-grab';
      piece.appendChild(handle);
      within.appendChild(piece);
      return handle;
    };
    const b = floor.piece('b');

    moved(0, 0, {}, handleOf(b.identifier));
    expect(pointed()).toBe(b);
    moved(0, 0, {}, handleOf('not-a-piece'));
    expect(pointed()).toBeNull();
    moved(0, 0, {}, handleOf(b.identifier, document.body));
    expect(pointed()).toBeNull();
    b.isLock = true;
    moved(0, 0, {}, handleOf(b.identifier));
    expect(pointed()).toBeNull();
  });

  it('has the detail and the handles of the pieces follow the piece it points out, on an adventure', () => {
    const pointing = TestBed.inject(PointedPieceService);
    expect(pointing.followsPress()).toBe(true);
    wardens.current = null;
    expect(pointing.followsPress()).toBe(false);
  });

  it('hears the mouse no more once it is done with', () => {
    const pressedAt = vi.mocked(TestBed.inject(TablePickService).pressedAt);
    TestBed.resetTestingModule();
    moved(0, 0);
    expect(pressedAt).not.toHaveBeenCalled();
  });
});
