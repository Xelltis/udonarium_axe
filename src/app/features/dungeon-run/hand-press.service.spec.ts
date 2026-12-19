import { TestBed } from '@angular/core/testing';
import { AdventureWardenService } from '@axe/application/adventure/adventure-warden.service';
import { HandTurnService, NOWHERE } from '@axe/application/adventure/hand-turn.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';
import { TableAimService } from '@axe/application/tabletop/table-aim.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { handOrder$, type HandOrderEvent } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { HandPressService } from '@axe/features/dungeon-run/hand-press.service';
import { ADVENTURE_PROVIDERS, floorInFight, type LittleFloor } from '@axe/testing/adventure-room';

const CELL = 50;

describe('HandPressService', () => {
  let store: ObjectStore;
  let floor: LittleFloor;
  let hand: HandTurnService;
  let press: HandPressService;
  let table: HTMLElement;
  let leftToTable: string[];
  let frames: FrameRequestCallback[];
  let asked: HandOrderEvent[];
  let unsub: () => void;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...ADVENTURE_PROVIDERS, HandPressService] });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    table = document.createElement('div');
    table.id = 'app-table-layer';
    document.body.appendChild(table);
    leftToTable = [];
    for (const type of ['click', 'contextmenu']) table.addEventListener(type, () => leftToTable.push(type));
    frames = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((run) => frames.push(run));
    asked = [];
    unsub = handOrder$.subscribe((order) => asked.push(order));
  });

  afterEach(() => {
    unsub();
    TestBed.resetTestingModule();
    table.remove();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** Begins the turn of one on a floor, seen from straight above with a pixel of the page to a pixel of the floor. */
  async function begun(...given: Parameters<typeof floorInFight>): Promise<void> {
    floor = await floorInFight(...given);
    const pick = TestBed.inject(TablePickService);
    const cellOf = (x: number, y: number) => [Math.floor(x / CELL), Math.floor(y / CELL)].join();
    vi.spyOn(pick, 'faceAt').mockReturnValue('floor');
    vi.spyOn(pick, 'landingAt').mockImplementation((x, y) => ({ x, y, z: 0 }));
    vi.spyOn(pick, 'pressedAt').mockImplementation((x, y) => {
      const under = [...floor.doors, ...[...'aGH'].flatMap((letter) => floor.piece(letter) ?? [])].find(
        (one) => [one.location.x / CELL, one.location.y / CELL].join() === cellOf(x, y)
      );
      if (!under) return null;
      const layer = floor.doors.includes(under as never) ? 'terrain' : 'character';
      return { target: { id: under.identifier, layer } } as unknown as ReturnType<TablePickService['pressedAt']>;
    });
    hand = TestBed.inject(HandTurnService);
    press = TestBed.inject(HandPressService);
    TestBed.tick();
  }

  const middle = (across: number, down: number) => ({ clientX: across * CELL + 25, clientY: down * CELL + 25 });
  const sent = (type: string, init: PointerEventInit, on: Element = table) => {
    on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, ...init }));
    for (const run of frames.splice(0)) run(0);
    TestBed.tick();
  };
  const passOver = (across: number, down: number) => sent('pointermove', { ...middle(across, down) });
  /** Presses the middle of a cell, let go of and told of as a click so far from there. */
  function pressAt(
    [across, down]: readonly [number, number],
    { by = 'mouse', movedPx = 0, toldPx = 0, on = table as Element } = {}
  ): void {
    const { clientX, clientY } = middle(across, down);
    sent('pointerdown', { clientX, clientY, pointerType: by }, on);
    sent('pointerup', { clientX: clientX + movedPx, clientY, pointerType: by }, on);
    sent('click', { clientX: clientX + movedPx + toldPx, clientY, detail: 1 }, on);
  }
  const take = (key: string) => {
    hand.choose(hand.turn()!.uses.find((use) => use.key === key)!);
    TestBed.tick();
  };

  it('points at the ground it passes over that can be walked to, and at nothing anywhere else', async () => {
    await begun(['a..#.G']);
    passOver(2, 0);
    expect(hand.pointed()).toEqual({ who: null, cell: 2 });
    expect(press.spot()).toEqual({ x: 125, y: 25, isFinger: false, isPressed: false });
    passOver(4, 0);
    expect([hand.pointed(), press.spot()]).toEqual([NOWHERE, null]);
  });

  it('walks at one press of a mouse, which the table hears nothing of', async () => {
    await begun(['a.....#G']);
    pressAt([2, 0]);
    expect(asked).toMatchObject([{ key: 'walk', to: 2 }]);
    expect(leftToTable).toEqual([]);
  });

  it('shows a finger what its press would come to, and does it at the second on the same place', async () => {
    await begun(['a.....#G']);
    pressAt([2, 0], { by: 'touch' });
    expect(asked).toEqual([]);
    expect(press.spot()).toEqual({ x: 125, y: 25, isFinger: true, isPressed: true });
    pressAt([3, 0], { by: 'touch' });
    expect([asked, hand.pointed().cell]).toEqual([[], 3]);
    pressAt([3, 0], { by: 'touch' });
    expect(asked).toMatchObject([{ key: 'walk', to: 3 }]);
  });

  it('takes a press to be where it went down, wherever the browser tells of it', async () => {
    await begun(['a.....#G']);
    pressAt([2, 0], { by: 'touch', toldPx: 40 });
    expect(hand.pointed().cell).toBe(2);
  });

  it('leaves to the table what ends its being turned, and what a key presses', async () => {
    await begun(['a.....#G']);
    pressAt([2, 0], { movedPx: 9 });
    sent('click', { ...middle(3, 0), detail: 1 });
    sent('pointerdown', middle(3, 0));
    sent('click', { ...middle(3, 0), detail: 0 });
    expect([asked, leftToTable]).toEqual([[], ['click', 'click', 'click']]);
    pressAt([2, 0], { movedPx: 8 });
    expect(asked).toHaveLength(1);
  });

  it('asks twice, of a mouse too, where a walk would draw a blow', async () => {
    await begun(['a....', 'G....']);
    pressAt([3, 0]);
    expect([asked, press.spot()?.isPressed]).toEqual([[], true]);
    passOver(3, 0);
    expect(press.spot()?.isPressed).toBe(true);
    pressAt([3, 0]);
    expect(asked).toMatchObject([{ key: 'walk', to: 3 }]);
  });

  it('forgets the first press once it has passed over something else', async () => {
    await begun(['a....', 'G....']);
    pressAt([3, 0]);
    passOver(2, 0);
    expect(press.pressed()).toEqual(NOWHERE);
    pressAt([3, 0]);
    expect(asked).toEqual([]);
  });

  it('leaves to the table a piece, a door, what stands over the table and what lies beside it', async () => {
    await begun(['a.+.G']);
    pressAt([4, 0]);
    pressAt([2, 0]);
    const control = document.createElement('button');
    control.setAttribute('data-hud-control', '');
    table.appendChild(control);
    pressAt([1, 0], { on: control });
    pressAt([1, 0], { on: document.body });
    vi.mocked(TestBed.inject(TablePickService).faceAt).mockReturnValue(null);
    pressAt([1, 0]);
    expect([asked, leftToTable]).toEqual([[], ['click', 'click', 'click', 'click']]);
  });

  it('turns what has been taken up on whoever is pressed, and on nobody it is not for', async () => {
    await begun(['a..G..']);
    take('action/blow/Longsword');
    pressAt([1, 0]);
    expect([asked, leftToTable]).toEqual([[], ['click']]);
    passOver(3, 0);
    expect(hand.pointed().who).toBe(floor.piece('G').sceneKey);
    pressAt([3, 0]);
    expect(asked).toMatchObject([{ key: 'action/blow/Longsword', targets: [floor.piece('G').sceneKey] }]);
  });

  it('puts down what has been taken up at Escape and at a right click, and leaves them be with nothing up', async () => {
    await begun(['a..G..']);
    const key = () => {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      document.body.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(key()).toBe(false);
    take('action/blow/Longsword');
    expect([key(), hand.armed()]).toEqual([true, null]);
    sent('contextmenu', middle(1, 0));
    expect(leftToTable).toEqual(['contextmenu']);
    take('action/blow/Longsword');
    sent('contextmenu', middle(1, 0));
    expect([hand.armed(), leftToTable]).toEqual([null, ['contextmenu']]);
  });

  it('keeps pointing where something is to be put as the pointer goes to the band', async () => {
    await begun(['a......', '......G'], 'a', { role: 'wizard' });
    take('action/spell/sleep/1');
    passOver(4, 1);
    const { cell } = hand.pointed();
    sent('pointermove', middle(4, 1), document.body);
    expect([hand.pointed().cell, press.spot()]).toEqual([cell, null]);
  });

  it('asks twice where a friend would be caught in it', async () => {
    await begun(['a......', 'b.....G'], 'a', { role: 'wizard' });
    take('action/spell/sleep/1');
    pressAt([1, 1]);
    expect([asked, hand.taken()!.caught.some(({ isFriend }) => isFriend)]).toEqual([[], true]);
    pressAt([6, 1]);
    expect(asked).toMatchObject([{ key: 'action/spell/sleep/1', at: 13 }]);
  });

  it('has nothing on the table tell of itself while something is being aimed, and no longer', async () => {
    await begun(['a..G..']);
    const aim = TestBed.inject(TableAimService);
    expect(aim.isAiming()).toBe(false);
    take('action/blow/Longsword');
    expect(aim.isAiming()).toBe(true);
    hand.putDown();
    TestBed.tick();
    expect(aim.isAiming()).toBe(false);
    take('action/blow/Longsword');
    TestBed.resetTestingModule();
    expect(aim.isAiming()).toBe(false);
  });

  it('leaves the table, its keys and the pointer to a tool taken up, and has them back as it is put away', async () => {
    await begun(['a..G..']);
    const ruler = TestBed.inject(RulerService);
    const { isAiming } = TestBed.inject(TableAimService);
    take('action/blow/Longsword');
    expect(isAiming()).toBe(true);

    ruler.inHand.set(true);
    TestBed.tick();
    expect(isAiming()).toBe(false);
    passOver(3, 0);
    pressAt([3, 0]);
    sent('contextmenu', middle(3, 0));
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    table.dispatchEvent(escape);
    expect([escape.defaultPrevented, press.spot(), asked, leftToTable]).toEqual([
      false,
      null,
      [],
      ['click', 'contextmenu'],
    ]);
    expect(hand.armed()?.key).toBe('action/blow/Longsword');

    ruler.inHand.set(false);
    TestBed.tick();
    expect(isAiming()).toBe(true);
    sent('contextmenu', middle(2, 0));
    expect(hand.armed()).toBeNull();
  });

  describe('with the piece whose turn it is carried', () => {
    const lift = () => {
      TestBed.inject(AdventureWardenService).lifted(floor.piece('a'));
      TestBed.tick();
    };
    /** Carries it over a cell, the pointer over its middle. */
    const carryOver = async (across: number, down: number, pointerType = 'mouse') => {
      const piece = floor.piece('a');
      piece.location = { ...piece.location, x: across * CELL, y: down * CELL };
      await new Promise<void>((done) => queueMicrotask(done));
      sent('pointermove', { ...middle(across, down), buttons: 1, pointerType });
    };
    const letGo = () => {
      const warden = TestBed.inject(AdventureWardenService);
      warden.setDown([floor.piece('a')]);
      warden.released();
      TestBed.tick();
    };

    it('points at where it would be put down beside the pointer, and at nothing once it is let go', async () => {
      await begun(['a.....#G']);
      lift();
      await carryOver(2, 0);
      expect([hand.pointed(), press.isCarrying()]).toEqual([{ who: null, cell: 2 }, true]);
      expect(press.spot()).toEqual({ x: 125, y: 25, isFinger: false, isPressed: false });
      await carryOver(6, 0, 'touch');
      expect([hand.pointed().cell, press.spot()?.isFinger]).toEqual([6, true]);
      letGo();
      expect([hand.pointed(), press.spot(), press.isCarrying(), asked]).toEqual([NOWHERE, null, false, []]);
    });

    it('asks about a walk put down where it would draw a blow, told where it was let go, and drops it at Esc', async () => {
      await begun(['a....', 'G....']);
      lift();
      await carryOver(2, 0);
      letGo();
      expect([hand.offered(), hand.pointed(), press.pressed()]).toEqual([
        2,
        { who: null, cell: 2 },
        { who: null, cell: 2 },
      ]);
      expect(press.spot()).toEqual({ x: 125, y: 25, isFinger: false, isPressed: true });
      passOver(3, 0);
      expect(hand.pointed().cell).toBe(2);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      TestBed.tick();
      expect([hand.offered(), hand.pointed(), press.spot(), asked]).toEqual([null, NOWHERE, null, []]);
    });

    it('walks the way asked about at a press on the same place, and drops it for a press elsewhere', async () => {
      await begun(['a....', 'G....']);
      lift();
      await carryOver(2, 0);
      letGo();
      pressAt([3, 0]);
      expect([hand.offered(), asked, hand.pointed().cell]).toEqual([null, [], 3]);

      lift();
      await carryOver(2, 0);
      letGo();
      pressAt([2, 0]);
      expect(asked).toMatchObject([{ key: 'walk', to: 2 }]);
      expect(leftToTable).toEqual([]);
    });
  });
});
