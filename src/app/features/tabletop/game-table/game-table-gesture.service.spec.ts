import { TestBed } from '@angular/core/testing';
import { HudFrameService } from '@axe/application/tabletop/hud-frame.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { ThirdPersonService } from '@axe/application/tabletop/third-person.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { BackdropFrameService } from '@axe/application/ui/backdrop-frame.service';
import { type MarqueeRect, SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DiceSymbol, DiceType } from '@axe/domain/dice/dice-symbol';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { defaultSwitchDefinition } from '@axe/domain/tabletop/board-switch/switch-definition';
import { floorPointUnder } from '@axe/domain/tabletop/camera/camera-grip';
import { boardPointInMiddle } from '@axe/domain/tabletop/camera/isometric-view';
import { orthographicScale, pageOfTablePoint, tableSceneMatrix } from '@axe/domain/tabletop/camera/table-camera';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TABLE_PERSPECTIVE_PX } from '@axe/domain/tabletop/physical-scale';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import type { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { SwitchNoticeService } from '@axe/features/tabletop/board-switch/switch-notice.service';
import { SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';
import {
  GameTableGestureService,
  MOUSE_ZOOM_MAX_Z,
  mouseZoomInLimitZ,
  touchZoomInLimitZ,
  ZOOM_MIN_Z,
  zoomOutLimitZ,
  zoomReachFor,
  zoomStepFor,
} from '@axe/features/tabletop/game-table/game-table-gesture.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('GameTableGestureService', () => {
  let service: GameTableGestureService;
  let rootEl: HTMLElement;

  /** The view the table was last drawn with. */
  const shown = () => TestBed.inject(TableCameraService).view;

  const callSetTransform = (rX: number, rY: number, rZ: number): void => {
    service.setTransform(0, 0, 0, rX, rY, rZ);
  };

  /** The view is written out on the next frame, so a test that reads it waits for one. */
  const nextFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, GameTableGestureService],
    });
    service = TestBed.inject(GameTableGestureService);
    rootEl = document.createElement('div');
  });

  describe('how opaque the grid is shown', () => {
    const settle = () => new Promise<void>((resolve) => queueMicrotask(resolve));

    afterEach(() => {
      for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    });

    it('stays shown while a piece is pressed, however much moves on the table, and follows the table showing its grid', async () => {
      const table = new GameTable();
      table.gridShow = false;
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      const block = Terrain.create('壁', 1, 1, 1, '', '');
      table.appendChild(block);
      await settle();
      expect(service.gridOpacity()).toBe(0);

      service.gridOpacity.set(1);
      block.location = { name: 'table', x: 100, y: 0 };
      await settle();
      expect(service.gridOpacity()).toBe(1);

      table.gridShow = true;
      await settle();
      expect(service.gridOpacity()).toBe(1);
      table.gridShow = false;
      await settle();
      expect(service.gridOpacity()).toBe(0);
    });
  });

  describe('tiltLocked', () => {
    it('adds the tilt while it is unlocked', () => {
      service.viewRotateX = 50;
      service.tiltLocked = false;
      callSetTransform(10, 0, 0);
      expect(service.viewRotateX).toBe(60);
    });

    it('ignores the tilt and holds the view flat while it is locked', () => {
      service.viewRotateX = 50;
      service.tiltLocked = true;
      callSetTransform(10, 0, 0);
      expect(service.viewRotateX).toBe(0);
    });

    it('snaps the tilt back to nothing when the view is reset while locked', () => {
      service.viewRotateX = 35;
      service.viewRotateY = 12;
      service.tiltLocked = true;
      callSetTransform(0, 0, 0);
      expect(service.viewRotateX).toBe(0);
      expect(service.viewRotateY).toBe(0);
    });

    it('still turns about the vertical while locked', () => {
      service.viewRotateZ = 10;
      service.tiltLocked = true;
      callSetTransform(0, 0, 30);
      expect(service.viewRotateZ).toBe(40);
    });
  });

  describe('turnLocked', () => {
    /** A drag, a twist or a press of Shift and an arrow on the bare table, each asking for a turn. */
    const turnTable = (tX: number, rZ: number): void => {
      service.isTableTransformMode = true;
      const gesture = service as unknown as {
        onTableTouchTransform(...args: unknown[]): void;
        onTableMouseTransform(...args: unknown[]): void;
      };
      const srcEvent = { cancelable: false, preventDefault: () => undefined };
      gesture.onTableTouchTransform(tX, 0, 0, 0, 0, rZ, {}, srcEvent);
      gesture.onTableMouseTransform(tX, 0, 0, 0, 0, rZ, 'keyboard', srcEvent);
    };

    beforeEach(() => document.body.focus());

    it('puts a turned view straight back north up, at once, on the next change of view', () => {
      service.viewRotateZ = 27;
      service.turnLocked = true;

      callSetTransform(0, 0, 0);

      expect(service.viewRotateZ).toBe(0);
    });

    it('drops every turn asked of it, by a drag, a twist or the keys, and still moves the view', () => {
      service.turnLocked = true;
      callSetTransform(0, 0, 0);
      const x = service.viewPositionX;

      turnTable(40, 15);

      expect(service.viewRotateZ).toBe(0);
      expect(service.viewPositionX).not.toBe(x);
    });

    it('turns from where the view stands once let go', () => {
      service.viewRotateZ = 0;
      service.turnLocked = false;

      turnTable(0, 15);

      expect(service.viewRotateZ).toBe(30);
    });
  });

  describe('the isometric view', () => {
    const LAYOUT = { left: 0, top: 0, width: 1000, height: 600, boardWidth: 1000, boardHeight: 1000 };
    const gesture = () =>
      service as unknown as {
        onTableTouchTransform(...args: unknown[]): void;
        onTableMouseTransform(...args: unknown[]): void;
      };
    const srcEvent = { cancelable: false, preventDefault: () => undefined };
    const middle = () => boardPointInMiddle(service.tableView(), LAYOUT);

    beforeEach(() => {
      TestBed.inject(TableCameraService).setLayout(LAYOUT);
      service.setTransform(-260, 90, -300, 0, 0, 0);
      service.isTableTransformMode = true;
      document.body.focus();
    });

    it('starts out corner on, tilted and without perspective, over what was at the middle of the view', async () => {
      const before = middle();

      service.lookIsometrically();
      await nextFrame();

      expect(shown()).toMatchObject({ rotateX: 55, rotateZ: 45, orthographic: true, positionZ: -300 });
      expect(middle().x).toBeCloseTo(before.x, 3);
      expect(middle().y).toBeCloseTo(before.y, 3);
    });

    it('is turned and tilted by hand as any other view is, by a drag, a key and a twist of two fingers', async () => {
      service.lookIsometrically();

      gesture().onTableMouseTransform(0, 0, 0, -12, 0, 8, 'rotate', srcEvent);
      await vi.waitFor(() => {
        const { rotateX, rotateZ } = service.tableView();
        expect([rotateX, rotateZ]).toEqual([expect.closeTo(43, 6), expect.closeTo(53, 6)]);
      });

      gesture().onTableMouseTransform(0, 0, 0, 0, 0, 2, 'keyboard', srcEvent);
      gesture().onTableTouchTransform(0, 0, 0, 5, 0, -25, {}, srcEvent);
      const { rotateX, rotateZ, orthographic } = service.tableView();
      expect([rotateX, rotateZ, orthographic]).toEqual([expect.closeTo(48, 6), expect.closeTo(30, 6), true]);
    });

    it('goes after the right button a part of the way with each frame, however often that is heard in one', async () => {
      service.lookIsometrically();
      const before = service.tableView().rotateZ;
      for (let heard = 0; heard < 50; heard++) {
        gesture().onTableMouseTransform(0, 0, 0, 0, 0, 0.4, 'rotate', srcEvent);
      }
      expect(service.tableView().rotateZ).toBe(before);

      const shown = new Set<number>();
      await vi.waitFor(() => {
        shown.add(service.tableView().rotateZ);
        expect(service.tableView().rotateZ).toBeCloseTo(before + 20, 6);
      });
      expect(shown.size).toBeGreaterThan(2);
    });

    it('goes round a piece followed after the left button as after the right, once to a frame', async () => {
      const thirdPerson = TestBed.inject(ThirdPersonService);
      vi.spyOn(thirdPerson, 'following').mockReturnValue(true);
      const turned = vi.spyOn(thirdPerson, 'turnBy').mockReturnValue();
      const gone = () => turned.mock.calls.reduce(([a, b], [turn, down]) => [a + turn, b + down], [0, 0]);

      for (let heard = 0; heard < 20; heard++) {
        gesture().onTableMouseTransform(2, 1, 0, 0, 0, 0, 'drag', srcEvent);
      }
      expect(turned).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(gone()).toEqual([expect.closeTo(-10, 6), expect.closeTo(5, 6)]));
      const frames = turned.mock.calls.length;
      expect(frames).toBeGreaterThan(2);

      turned.mockClear();
      gesture().onTableMouseTransform(0, 0, 0, 5, 0, -10, 'rotate', srcEvent);
      expect(turned).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(gone()).toEqual([expect.closeTo(10, 6), expect.closeTo(-5, 6)]));
    });

    it('leaves the view of the table as it was where a piece is followed no longer before the view has come round', async () => {
      const thirdPerson = TestBed.inject(ThirdPersonService);
      const piece = vi.spyOn(thirdPerson, 'piece').mockReturnValue({ identifier: 'followed' } as GameCharacter);
      const following = vi.spyOn(thirdPerson, 'following').mockReturnValue(true);
      const turned = vi.spyOn(thirdPerson, 'turnBy').mockReturnValue();
      const before = service.tableView();
      gesture().onTableMouseTransform(120, 0, 0, 0, 0, 0, 'drag', srcEvent);
      await vi.waitFor(() => expect(turned).toHaveBeenCalled());
      piece.mockReturnValue(null);
      following.mockReturnValue(false);
      for (let frame = 0; frame < 12; frame++) await nextFrame();
      expect(service.tableView()).toEqual(before);

      gesture().onTableMouseTransform(0, 0, 0, 0, 0, 10, 'rotate', srcEvent);
      await vi.waitFor(() => expect(service.tableView().rotateZ).toBeCloseTo(before.rotateZ + 10, 6));
    });

    it('goes no further after the right button once the view is put somewhere outright', async () => {
      service.lookIsometrically();
      gesture().onTableMouseTransform(0, 0, 0, 0, 0, 20, 'rotate', srcEvent);
      service.standUp({ rotateX: 40, rotateZ: 10 });
      await new Promise((done) => setTimeout(done, 60));
      expect(service.tableView()).toMatchObject({ rotateX: 40, rotateZ: 10 });
    });

    it('is turned and tilted about what is at the middle of it, and moved by as much as it is asked to', () => {
      service.lookIsometrically();
      const before = middle();

      callSetTransform(-20, 0, 70);

      expect(middle().x).toBeCloseTo(before.x, 3);
      expect(middle().y).toBeCloseTo(before.y, 3);
      const stood = service.tableView();
      service.setTransform(30, -12, 5, 0, 0, 0);
      expect(service.tableView()).toEqual({
        ...stood,
        positionX: stood.positionX + 30,
        positionY: stood.positionY - 12,
        positionZ: stood.positionZ + 5,
      });
    });

    it('leaves any other view to turn about the middle of the board', () => {
      const { positionX, positionY } = service.tableView();

      callSetTransform(-20, 0, 70);

      expect(service.tableView()).toMatchObject({ positionX, positionY });
    });

    it('stays where a hand has turned it when it is asked for again', () => {
      service.lookIsometrically();
      callSetTransform(-5, 0, 12);

      service.lookIsometrically();

      expect(service.tableView()).toMatchObject({ rotateX: 50, rotateZ: 57 });
    });

    it('tilts though the view it came from lay flat', () => {
      service.tiltLocked = true;
      callSetTransform(0, 0, 0);

      service.lookIsometrically();
      callSetTransform(5, 0, 0);

      expect(service.viewRotateX).toBe(60);
    });

    it('is turned north up about the middle as it is laid flat, and left as it stands as it is seen in depth again', () => {
      service.lookIsometrically();
      const before = middle();
      service.leaveIsometric(true);
      expect(service.tableView()).toMatchObject({ rotateX: 0, rotateZ: 0 });
      expect(middle().x).toBeCloseTo(before.x, 3);

      service.lookIsometrically();
      callSetTransform(-5, 0, 3);
      service.leaveIsometric(false);

      expect(service.tableView()).toMatchObject({ rotateX: 50, rotateZ: 48 });
    });
  });

  describe('orthographicProjection', () => {
    it('draws the table in perspective by default', async () => {
      service.viewPositionZ = -3000;
      callSetTransform(0, 0, 0);
      await nextFrame();

      expect(shown()).toMatchObject({ positionZ: -3000, orthographic: false });
    });

    it('draws it without perspective once asked, the push back standing in as a scale', async () => {
      service.viewPositionZ = -3000;
      service.orthographicProjection = true;
      callSetTransform(0, 0, 0);
      await nextFrame();

      expect(shown()).toMatchObject({ positionZ: -3000, orthographic: true });
      expect(orthographicScale(shown()!.positionZ)).toBe(0.5);
    });
  });

  describe('showing the view', () => {
    it('writes it out once for a run of moves, on the frame after them', async () => {
      callSetTransform(0, 0, 10);
      callSetTransform(0, 0, 10);
      callSetTransform(0, 0, 10);
      expect(shown()).toBeNull();

      await nextFrame();

      expect(service.viewRotateZ).toBe(40);
      expect(shown()?.rotateZ).toBe(40);
    });

    it('tells the table which way it faces once for that run', async () => {
      const rotation = TestBed.inject(UiSignalService).tableViewRotation;
      callSetTransform(0, 0, 10);
      callSetTransform(0, 0, 10);
      await nextFrame();

      expect(rotation()).toEqual({ x: 50, y: 0, z: 30 });
    });

    it('writes where the camera stands to the table, in the frame the table moves in', async () => {
      service.initialize(rootEl, () => true);
      try {
        service.setTransform(40, 0, 0, 0, 0, 0);
        expect(rootEl.dataset['camera']).toBeUndefined();

        await nextFrame();

        expect(rootEl.dataset['camera']).toBe('140.0000,0.0000,0.0000,50.0000,0.0000,10.0000,0');
      } finally {
        service.destroy();
      }
    });

    it('says nothing about the way it faces when the view was only slid', async () => {
      const rotation = TestBed.inject(UiSignalService).tableViewRotation;
      service.setTransform(40, 0, 0, 0, 0, 0);
      await nextFrame();

      expect(shown()?.positionX).toBe(140);
      expect(rotation()).toBeNull();
    });

    it('moves the backdrops for a slide of the view alone, in the frame the table moves in', async () => {
      const backdrops = vi.spyOn(TestBed.inject(BackdropFrameService), 'apply');
      service.setTransform(40, 0, 0, 0, 0, 0);
      await nextFrame();

      expect(backdrops).toHaveBeenCalledWith({ rotateX: 50, rotateZ: 10, positionX: 140, positionY: 0 });
    });

    it('lets go of the gestures it listens with when the table goes', () => {
      const root = document.createElement('div');
      document.body.appendChild(root);
      service.initialize(root, () => true);
      service.isTableTransformMode = true;
      expect(root.style.touchAction).toBe('none');

      root.dispatchEvent(new WheelEvent('wheel', { deltaY: -10, cancelable: true }));
      const zoomed = service.viewPositionZ;
      expect(zoomed).not.toBe(0);

      service.destroy();
      root.dispatchEvent(new WheelEvent('wheel', { deltaY: -10, cancelable: true }));

      expect(service.viewPositionZ).toBe(zoomed);
      expect(root.style.touchAction).toBe('');
      root.remove();
    });

    it('forgets the piece a finger last pressed on a tap on the bare table, and not on one on a piece', () => {
      const root = document.createElement('div');
      const piece = document.createElement('div');
      root.appendChild(piece);
      document.body.appendChild(root);
      service.initialize(root, () => true);
      const selection = TestBed.inject(SelectionSignalService);
      const tap = (on: HTMLElement, pointerId: number) => {
        const at = { bubbles: true, pointerId, pointerType: 'touch', clientX: 10, clientY: 10 };
        on.dispatchEvent(new PointerEvent('pointerdown', at));
        on.dispatchEvent(new PointerEvent('pointerup', at));
      };

      try {
        selection.pressObject('touched', 'GameCharacter', true);
        tap(piece, 1);
        expect(selection.touchedObject()).toBe('touched');

        tap(root, 2);
        expect(selection.touchedObject()).toBeNull();

        const passthrough = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        passthrough.setAttribute('data-table-passthrough', '');
        piece.appendChild(passthrough);
        selection.pressObject('touched', 'GameCharacter', true);
        tap(passthrough as unknown as HTMLElement, 3);
        expect(selection.touchedObject()).toBeNull();
      } finally {
        service.destroy();
        root.remove();
      }
    });

    it('keeps the piece a finger last pressed once a marquee adding to the selection takes it in, whichever it meets first', () => {
      const selection = TestBed.inject(SelectionSignalService);
      const pieceAt = (name: string, x: number) =>
        ({
          identifier: name,
          aliasName: 'character',
          location: { name: 'table', x, y: 0 },
        }) as unknown as TabletopObject;
      vi.spyOn(
        service as unknown as { collectSelectableObjects(): TabletopObject[] },
        'collectSelectableObjects'
      ).mockReturnValue([pieceAt('other', 0), pieceAt('touched', 100)]);
      const end = (modifiers: { shift: boolean; ctrl: boolean; touch: boolean }) =>
        (service as unknown as { onMarqueeEnd(rect: MarqueeRect, modifiers: unknown): void }).onMarqueeEnd(
          { x1: -10, y1: -10, x2: 300, y2: 300 },
          modifiers
        );

      selection.pressObject('touched', 'character', true);
      end({ shift: true, ctrl: false, touch: false });
      expect([...selection.selectedObjects()]).toEqual(['other', 'touched']);
      expect(selection.touchedObject()).toBe('touched');

      end({ shift: false, ctrl: true, touch: false });
      expect(selection.selectedObjects().size).toBe(0);
      expect(selection.touchedObject()).toBeNull();
    });

    it('takes no piece kept from this reader’s sight into a drawn box, nor a part drawn as its body', () => {
      const seen = GameCharacter.create('勇者', 1, '');
      const hidden = GameCharacter.create('潜む魔物', 1, '');
      const head = GameCharacter.create('頭', 1, '');
      for (const piece of [seen, hidden, head]) piece.setLocation('table');
      head.ridingOn = seen.identifier;
      head.rideSeat = 'part';
      vi.spyOn(TestBed.inject(VisionService), 'isTokenVisible').mockImplementation((piece) => piece !== hidden);
      try {
        const taken = (
          service as unknown as { collectSelectableObjects(): TabletopObject[] }
        ).collectSelectableObjects();

        expect(taken).toContain(seen);
        expect(taken).not.toContain(hidden);
        expect(taken).not.toContain(head);
      } finally {
        for (const piece of [head, hidden, seen]) piece.destroy();
      }
    });

    it('takes into a drawn box no block of glass a player is not shown, nor what lies under the fog, and all of it for the master', () => {
      const glass = Terrain.create('見えない壁', 1, 1, 1, '', '');
      const wall = Terrain.create('壁', 1, 1, 1, 'wall.png', 'floor.png');
      const die = DiceSymbol.create('D6', DiceType.D6, 1);
      const note = TextNote.create('メモ', '', 1);
      const card = Card.create('card', 'front', 'back');
      const things: TabletopObject[] = [glass, wall, die, note, card];
      const viewed = TableSelecter.instance.viewTableIdentifier;
      const table = new GameTable();
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      for (const block of [glass, wall]) table.appendChild(block);
      for (const thing of [die, note, card]) thing.location = { name: 'table', x: 0, y: 0 };
      PeerCursor.createMyCursor().role = PeerRole.Player;
      const fogged = vi.spyOn(TestBed.inject(VisionService), 'isPieceHiddenByFog').mockReturnValue(true);
      const taken = () =>
        (service as unknown as { collectSelectableObjects(): TabletopObject[] }).collectSelectableObjects();
      try {
        expect(taken()).toContain(wall);
        for (const thing of [glass, die, note, card]) expect(taken()).not.toContain(thing);

        fogged.mockReturnValue(false);
        PeerCursor.myCursor.role = PeerRole.GameMaster;
        for (const thing of things) expect(taken()).toContain(thing);

        vi.spyOn(TestBed.inject(TablePiecesService), 'isShown').mockReturnValue(false);
        expect(taken()).toEqual([]);
      } finally {
        for (const thing of [...things, table]) thing.destroy();
        TableSelecter.instance.viewTableIdentifier = viewed;
        PeerCursor.myCursor = null!;
      }
    });

    it('takes into a drawn box the pictures laid on the floor this seat may take hold of, and no other', () => {
      const viewed = TableSelecter.instance.viewTableIdentifier;
      const table = new GameTable();
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      const loose = FloorPicture.create('地図', 'map', 2, 2);
      const locked = FloorPicture.create('床', 'floor', 2, 2);
      locked.isLock = true;
      for (const picture of [loose, locked]) table.appendChild(picture);
      PeerCursor.createMyCursor().role = PeerRole.Player;
      const taken = () =>
        (service as unknown as { collectSelectableObjects(): TabletopObject[] }).collectSelectableObjects();
      try {
        expect(taken()).toContain(loose);
        expect(taken()).not.toContain(locked);

        PeerCursor.myCursor.role = PeerRole.Guest;
        expect(taken()).not.toContain(loose);
      } finally {
        table.destroy();
        TableSelecter.instance.viewTableIdentifier = viewed;
        PeerCursor.myCursor = null!;
      }
    });

    it('hands a marquee waiting on a press where the pointer went, and stops once the table goes', () => {
      const root = document.createElement('div');
      document.body.appendChild(root);
      service.initialize(root, () => true);
      const follow = vi.fn();
      const marquee = (service as unknown as { marqueeGesture: { isArmed: boolean; follow: unknown } }).marqueeGesture;
      Object.defineProperty(marquee, 'isArmed', { get: () => true });
      marquee.follow = follow;

      document.dispatchEvent(new PointerEvent('pointermove', { clientX: 30, clientY: 40, pointerType: 'pen' }));
      expect(follow).toHaveBeenCalledTimes(1);
      expect(follow.mock.calls[0][0]).toHaveLength(1);
      expect(follow.mock.calls[0][1]).toEqual({ pointerType: 'pen', whole: false });

      service.destroy();
      document.dispatchEvent(new PointerEvent('pointermove', { clientX: 30, clientY: 40 }));
      expect(follow).toHaveBeenCalledTimes(1);
      root.remove();
    });

    it('drops a frame it was still waiting for when the table goes', async () => {
      callSetTransform(0, 0, 10);
      service.destroy();
      await nextFrame();

      expect(shown()).toBeNull();
    });
  });

  describe('viewLocked', () => {
    /** What a drag or a pinch on the board arrives as. */
    const dragTable = (tX: number, tY: number, tZ: number, rZ: number): void => {
      service.isTableTransformMode = true;
      const gesture = service as unknown as {
        onTableTouchTransform(
          tX: number,
          tY: number,
          tZ: number,
          rX: number,
          rY: number,
          rZ: number,
          event: unknown,
          srcEvent: unknown
        ): void;
        onTableMouseTransform(
          tX: number,
          tY: number,
          tZ: number,
          rX: number,
          rY: number,
          rZ: number,
          event: unknown,
          srcEvent: unknown
        ): void;
      };
      const srcEvent = { cancelable: false, preventDefault: () => undefined };
      gesture.onTableTouchTransform(tX, tY, tZ, 0, 0, rZ, {}, srcEvent);
      gesture.onTableMouseTransform(tX, tY, tZ, 0, 0, rZ, {}, srcEvent);
    };

    beforeEach(() => {
      // The gestures only answer to the board itself, never to a focused field.
      document.body.focus();
    });

    it('moves the view while it is unlocked', () => {
      dragTable(40, 30, -20, 15);

      expect(service.viewPositionX).not.toBe(100);
      expect(service.viewPositionY).not.toBe(0);
      expect(service.viewRotateZ).not.toBe(10);
    });

    it('holds the view still against panning, zooming and turning', () => {
      service.viewLocked = true;
      const before = {
        x: service.viewPositionX,
        y: service.viewPositionY,
        z: service.viewPositionZ,
        rotateZ: service.viewRotateZ,
      };

      dragTable(40, 30, -20, 15);

      expect(service.viewPositionX).toBe(before.x);
      expect(service.viewPositionY).toBe(before.y);
      expect(service.viewPositionZ).toBe(before.z);
      expect(service.viewRotateZ).toBe(before.rotateZ);
    });

    it('still lets the view be set outright, which is how real size is reached', () => {
      service.viewLocked = true;

      service.snapToViewPositionZ(1155);

      expect(service.viewPositionZ).toBe(1155);
    });
  });

  describe('zooming with the wheel and the keys', () => {
    /** One notch of the wheel on the table, which arrives as a step of at most 300 towards or away from the board. */
    const wheel = (tZ: number): void => {
      rootEl.dispatchEvent(new WheelEvent('wheel', { deltaY: -tZ / 1.5, cancelable: true }));
    };

    beforeEach(() => {
      document.body.appendChild(rootEl);
      service.initialize(rootEl, () => true);
      // A press let go leaves the table ready to be moved, which is how the wheel finds it.
      service.cancelInput();
      document.body.focus();
    });

    afterEach(() => {
      service.destroy();
      rootEl.remove();
    });

    it('comes in past life size and stops well short of the eye', () => {
      for (let notch = 0; notch < 40; notch++) wheel(180);

      expect(service.viewPositionZ).toBe(MOUSE_ZOOM_MAX_Z);
      expect(MOUSE_ZOOM_MAX_Z).toBeGreaterThan(0);
    });

    it('goes back no further than any other gesture does', () => {
      for (let notch = 0; notch < 40; notch++) wheel(-300);

      expect(service.viewPositionZ).toBe(ZOOM_MIN_Z);
    });

    it('goes back a little further over a table of larger cells', async () => {
      const table = new GameTable();
      table.gridSize = 200;
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      await new Promise((resolve) => setTimeout(resolve, 20));

      for (let notch = 0; notch < 60; notch++) wheel(-300);

      expect(service.viewPositionZ).toBe(zoomOutLimitZ(200));
      expect(zoomOutLimitZ(200)).toBeLessThan(ZOOM_MIN_Z);
      table.destroy();
    });

    it('leaves a view set nearer still where it is, coming in, and lets it back out', () => {
      service.snapToViewPositionZ(MOUSE_ZOOM_MAX_Z + 200);

      wheel(180);
      expect(service.viewPositionZ).toBe(MOUSE_ZOOM_MAX_Z + 200);

      wheel(-180);
      expect(service.viewPositionZ).toBeCloseTo(
        MOUSE_ZOOM_MAX_Z + 200 - 540 * ((TABLE_PERSPECTIVE_PX - MOUSE_ZOOM_MAX_Z - 200) / TABLE_PERSPECTIVE_PX),
        6
      );
    });

    it('comes from the view the table opens with to as near as it goes in nine to eleven notches of a mouse wheel', () => {
      let notches = 0;
      while (service.viewPositionZ < MOUSE_ZOOM_MAX_Z && notches < 40) {
        wheel(150);
        notches++;
      }

      expect(notches).toBeGreaterThanOrEqual(9);
      expect(notches).toBeLessThanOrEqual(11);
    });
  });

  describe('keeping the point of the floor under the pointer', () => {
    const LAYOUT = { left: 0, top: 0, width: 1280, height: 720, boardWidth: 2000, boardHeight: 1500 };
    const gesture = () =>
      service as unknown as {
        onTableTouchTransform(...args: unknown[]): void;
        onTableMouseTransform(...args: unknown[]): void;
      };
    /** A pointer event at a point of the page, as the gestures read one. */
    const at = (x: number, y: number) => ({
      clientX: x,
      clientY: y,
      button: 0,
      cancelable: false,
      preventDefault: () => undefined,
    });
    /** Where a point of the floor is drawn on the page in the view as it stands now. */
    const drawnAt = (point: { x: number; y: number }) =>
      pageOfTablePoint(tableSceneMatrix(service.tableView(), LAYOUT), point.x, point.y, 0);

    beforeEach(() => {
      TestBed.inject(TableCameraService).setLayout(LAYOUT);
      service.isTableTransformMode = true;
      document.body.focus();
    });

    it.each([
      ['as the table opens', 0],
      ['brought halfway in', 1500],
      ['as near as the wheel brings it', MOUSE_ZOOM_MAX_Z],
      ['far back', -4000],
    ])('drags the point taken hold of along under the pointer, with the camera %s', (_, depth) => {
      service.snapToViewPositionZ(depth);
      const held = floorPointUnder(service.tableView(), LAYOUT, 500, 450)!;

      gesture().onTableMouseTransform(70, -50, 0, 0, 0, 0, 'drag', at(570, 400));

      expect(drawnAt(held).x).toBeCloseTo(570, 1);
      expect(drawnAt(held).y).toBeCloseTo(400, 1);
    });

    it('drags the point a finger took hold of along under it as well', () => {
      service.snapToViewPositionZ(-1000);
      const held = floorPointUnder(service.tableView(), LAYOUT, 300, 500)!;

      gesture().onTableTouchTransform(-40, 30, 0, 0, 0, 0, 'pan', at(260, 530));

      expect(drawnAt(held).x).toBeCloseTo(260, 1);
      expect(drawnAt(held).y).toBeCloseTo(530, 1);
    });

    it('drags a view laid flat without perspective as closely', () => {
      service.setTransform(0, 0, 1200, -50, 0, 0);
      service.orthographicProjection = true;
      const held = floorPointUnder(service.tableView(), LAYOUT, 640, 360)!;

      gesture().onTableMouseTransform(-90, 20, 0, 0, 0, 0, 'drag', at(550, 380));

      expect(drawnAt(held).x).toBeCloseTo(550, 1);
      expect(drawnAt(held).y).toBeCloseTo(380, 1);
    });

    it('brings the camera in and takes it back about the point of the floor under the pointer', () => {
      const under = floorPointUnder(service.tableView(), LAYOUT, 300, 520)!;

      gesture().onTableMouseTransform(0, 0, 150, 0, 0, 0, 'zoom', at(300, 520));
      expect(service.viewPositionZ).toBeGreaterThan(0);
      expect(drawnAt(under).x).toBeCloseTo(300, 1);
      expect(drawnAt(under).y).toBeCloseTo(520, 1);

      gesture().onTableMouseTransform(0, 0, -300, 0, 0, 0, 'zoom', at(300, 520));
      expect(service.viewPositionZ).toBeLessThan(0);
      expect(drawnAt(under).x).toBeCloseTo(300, 1);
      expect(drawnAt(under).y).toBeCloseTo(520, 1);
    });

    it('brings the camera in about the middle where the pointer is over no floor, and from the keys', () => {
      const { positionX, positionY } = service.tableView();

      gesture().onTableMouseTransform(0, 0, 150, 0, 0, 0, 'zoom', at(640, -3000));
      gesture().onTableMouseTransform(0, 0, 150, 0, 0, 0, 'keyboard', {
        cancelable: false,
        preventDefault: () => undefined,
      });

      expect(service.tableView()).toMatchObject({ positionX, positionY });
      expect(service.viewPositionZ).toBeGreaterThan(0);
    });
  });

  it('moves a view the table is not laid out for by as much as the pointer, at the middle of the board', () => {
    const gesture = service as unknown as { onTableMouseTransform(...args: unknown[]): void };
    service.isTableTransformMode = true;
    document.body.focus();
    service.snapToViewPositionZ(1500);
    const { positionX } = service.tableView();

    gesture.onTableMouseTransform(100, 0, 0, 0, 0, 0, 'drag', {
      clientX: 600,
      clientY: 300,
      button: 0,
      cancelable: false,
      preventDefault: () => undefined,
    });

    expect(service.viewPositionX - positionX).toBeCloseTo(50, 6);
  });

  describe('how far the zoom limits follow the size of a cell', () => {
    it('goes back far enough to take in the whole of a board too large for the usual limit', () => {
      const layout = { width: 1280, height: 720, boardWidth: 100 * 256, boardHeight: 100 * 256 };
      const furthest = zoomOutLimitZ(256, layout);
      const depth = TABLE_PERSPECTIVE_PX - furthest;

      expect(furthest).toBeLessThan(zoomOutLimitZ(256));
      expect((720 * depth) / TABLE_PERSPECTIVE_PX).toBeGreaterThan(Math.hypot(25600, 25600));
    });

    it('keeps the usual limit over a board it takes in whole from there', () => {
      const layout = { width: 1920, height: 1080, boardWidth: 32 * 50, boardHeight: 20 * 50 };

      expect(zoomOutLimitZ(50, layout)).toBe(ZOOM_MIN_Z);
    });

    it('takes a step as much shorter as the camera stands nearer than the view the table opens with', () => {
      expect(zoomStepFor(50, TABLE_PERSPECTIVE_PX / 2)).toBeCloseTo(0.5, 6);
      expect(zoomStepFor(50, MOUSE_ZOOM_MAX_Z)).toBeCloseTo(0.2, 6);
    });

    it('takes the usual step nearer than the usual limit, and longer ones as far again back past it', () => {
      expect(zoomStepFor(50, 0)).toBe(1);
      expect(zoomStepFor(50, ZOOM_MIN_Z)).toBe(1);
      expect(zoomStepFor(50, ZOOM_MIN_Z * 3 - TABLE_PERSPECTIVE_PX * 2)).toBeCloseTo(3);
    });

    it('keeps the limits set for the usual cell', () => {
      expect(zoomReachFor(50)).toBe(1);
      expect(zoomOutLimitZ(50)).toBe(ZOOM_MIN_Z);
      expect(mouseZoomInLimitZ(50)).toBe(MOUSE_ZOOM_MAX_Z);
      expect(touchZoomInLimitZ(50)).toBe(0);
    });

    it('follows a little, by the square root, within bounds', () => {
      expect(zoomReachFor(72)).toBeCloseTo(1.2);
      expect(zoomReachFor(256)).toBe(1.5);
      expect(zoomReachFor(16)).toBe(0.75);
      expect(zoomReachFor(Number.NaN)).toBe(1);
    });

    it('lets smaller cells be looked at more closely, short of the plane the camera stands on', () => {
      expect(mouseZoomInLimitZ(25)).toBeGreaterThan(MOUSE_ZOOM_MAX_Z);
      expect(mouseZoomInLimitZ(25)).toBeLessThan(TABLE_PERSPECTIVE_PX);
      expect(touchZoomInLimitZ(25)).toBeGreaterThan(0);
      expect(mouseZoomInLimitZ(200)).toBeLessThan(MOUSE_ZOOM_MAX_Z);
    });
  });

  describe('suspended', () => {
    const srcEvent = { cancelable: true, preventDefault: vi.fn() };

    const moveTable = (tX: number, tY: number, tZ: number, rZ: number): void => {
      service.isTableTransformMode = true;
      const gesture = service as unknown as {
        onTableTouchTransform(...args: unknown[]): void;
        onTableMouseTransform(...args: unknown[]): void;
      };
      gesture.onTableTouchTransform(tX, tY, tZ, 0, 0, rZ, {}, srcEvent);
      gesture.onTableMouseTransform(tX, tY, tZ, 0, 0, rZ, {}, srcEvent);
    };

    beforeEach(() => {
      document.body.focus();
      srcEvent.preventDefault.mockClear();
    });

    it('holds the view still against panning, zooming and turning, from the keys as well', () => {
      service.suspended = true;
      const before = {
        x: service.viewPositionX,
        y: service.viewPositionY,
        z: service.viewPositionZ,
        rotateZ: service.viewRotateZ,
      };

      moveTable(40, 30, -20, 15);

      expect(service.viewPositionX).toBe(before.x);
      expect(service.viewPositionY).toBe(before.y);
      expect(service.viewPositionZ).toBe(before.z);
      expect(service.viewRotateZ).toBe(before.rotateZ);
    });

    it('leaves the key to whatever is showing in place of the table', () => {
      service.suspended = true;

      moveTable(40, 30, -20, 15);

      expect(srcEvent.preventDefault).not.toHaveBeenCalled();
    });

    it('moves the view again once it is let go', () => {
      service.suspended = true;
      service.suspended = false;

      moveTable(40, 30, -20, 15);

      expect(service.viewPositionX).not.toBe(100);
    });
  });

  describe('snapToViewPositionZ', () => {
    it('lands on the depth asked for, wherever the camera was', () => {
      service.viewPositionZ = -800;

      service.snapToViewPositionZ(1155);

      expect(service.viewPositionZ).toBe(1155);
    });

    it('goes past the zoom the gestures stop at, which real size needs', async () => {
      service.orthographicProjection = true;

      // 3000 * (1 - 1/1.626), the depth one inch per square asks for on a 4K panel.
      service.snapToViewPositionZ(1155.0);
      await nextFrame();

      expect(orthographicScale(shown()!.positionZ)).toBeCloseTo(1.626016, 6);
    });
  });

  describe('pressing painted ground', () => {
    let press: ReturnType<typeof vi.spyOn>;
    let floor: HTMLElement;

    beforeEach(() => {
      floor = document.createElement('div');
      document.body.appendChild(floor);
      service.initialize(floor, () => false);
      vi.spyOn(TestBed.inject(TablePickService), 'landingAt').mockReturnValue({ x: 125, y: 75, z: 0 });
      press = vi
        .spyOn(TestBed.inject(SwitchPressService), 'pressGroundAt')
        .mockResolvedValue({ outcome: 'pressed', target: new BoardSwitch() });
    });

    afterEach(() => {
      service.destroy();
      floor.remove();
      vi.restoreAllMocks();
    });

    /** A press on something on the table, or on the bare table, as the mouse makes one. */
    function pressOn(target: HTMLElement, button = 0): void {
      if (target !== floor && !floor.contains(target)) floor.appendChild(target);
      target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button, clientX: 10, clientY: 10 }));
    }

    function letGo(button = 0): void {
      document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button, clientX: 10, clientY: 10 }));
    }

    function click(target: HTMLElement, button = 0): void {
      pressOn(target, button);
      letGo(button);
    }

    it('presses the ground under a left click on the bare table', () => {
      click(floor);

      expect(press).toHaveBeenCalledWith(125, 75);
    });

    it('presses nothing after a click that turned the view', () => {
      pressOn(floor);
      service.isTableTransformed = true;
      letGo();

      expect(press).not.toHaveBeenCalled();
    });

    it('holds what lies over the table as a hand turns or slides it, and not as a piece is pressed, and lets go with the hand', () => {
      const hud = TestBed.inject(HudFrameService);
      const held = [vi.spyOn(hud, 'hold'), vi.spyOn(hud, 'letGo')];
      const times = (): number[] => held.map((one) => one.mock.calls.length);
      const moveBy = (x: number): void => {
        document.dispatchEvent(
          new MouseEvent('mousemove', { bubbles: true, cancelable: true, clientX: x, clientY: 10 })
        );
      };
      for (const button of [0, 2]) {
        pressOn(floor, button);
        moveBy(60);
        expect(times()[0]).toBeGreaterThan(0);
        expect(times()[1]).toBe(0);
        letGo(button);
        expect(times()[1]).toBe(1);
        for (const one of held) one.mockClear();
      }

      pressOn(document.createElement('div'));
      moveBy(60);
      expect(times()[0]).toBe(0);
      letGo();
    });

    it('keeps the pieces chosen through a right click on the bare table, which opens its menu, and lets them go on a left one', () => {
      const selection = TestBed.inject(SelectionSignalService);
      selection.replaceSelection(['one', 'two']);

      click(floor, 2);
      expect([...selection.selectedObjects()]).toEqual(['one', 'two']);

      click(floor);
      expect(selection.selectionSize()).toBe(0);
    });

    it('leaves a click on a block with a switch of its own to the block, and a right click to the menu', () => {
      const block = document.createElement('div');
      block.setAttribute('data-table-passthrough', '');
      block.setAttribute('data-switch-host', '');

      click(block);
      click(floor, 2);

      expect(press).not.toHaveBeenCalled();
    });

    it('holds no marquee ready on a press on the bare table while a piece is followed, as a drag then turns the camera round it', () => {
      const arm = vi.fn(() => true);
      (service as unknown as { marqueeGesture: unknown }).marqueeGesture = {
        arm,
        release: () => false,
        cancel: () => undefined,
        isActive: false,
        isArmed: false,
      };
      const following = vi.spyOn(TestBed.inject(ThirdPersonService), 'following').mockReturnValue(true);

      click(floor);
      expect(arm).not.toHaveBeenCalled();
      following.mockReturnValue(false);
      click(floor);
      expect(arm).toHaveBeenCalledTimes(1);
    });

    it('stretches an open marquee to where the move is, rather than where the pointer was last kept', () => {
      const updatePointer = vi.fn();
      (service as unknown as { marqueeGesture: unknown }).marqueeGesture = {
        updatePointer,
        cancel: () => undefined,
        isActive: true,
        isArmed: false,
      };
      const move = new MouseEvent('mousemove', { cancelable: true });
      Object.defineProperties(move, { pageX: { value: 140 }, pageY: { value: 90 } });

      (
        service as unknown as {
          onTableMouseTransform(...args: unknown[]): void;
        }
      ).onTableMouseTransform(0, 0, 0, 0, 0, 0, {}, move);

      expect(updatePointer).toHaveBeenCalledWith(140, 90);
    });

    it('says beside the pointer why a press on the ground came to nothing', async () => {
      press.mockResolvedValue({ outcome: 'tooFar', target: new BoardSwitch() });
      const show = vi.spyOn(TestBed.inject(SwitchNoticeService), 'show');

      click(floor);
      await Promise.resolve();
      await Promise.resolve();

      expect(show).toHaveBeenCalledWith('もっと近づかないと押せません', 10, 10);
    });

    it('says in the master’s own words why the ground turned a press away for what it asks', async () => {
      const held = new BoardSwitch();
      held.write({ ...defaultSwitchDefinition(), refusal: '扉は固く閉ざされている' });
      press.mockResolvedValue({ outcome: 'unmet', target: held });
      const show = vi.spyOn(TestBed.inject(SwitchNoticeService), 'show');

      click(floor);
      await Promise.resolve();
      await Promise.resolve();

      expect(show).toHaveBeenCalledWith('扉は固く閉ざされている', 10, 10);
    });
  });
});
