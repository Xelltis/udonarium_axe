import { TestBed } from '@angular/core/testing';
import { AdventureWardenService } from '@axe/application/adventure/adventure-warden.service';
import { HandPlacesService } from '@axe/application/adventure/hand-places.service';
import { HandTurnService, NOWHERE } from '@axe/application/adventure/hand-turn.service';
import { HandWallService } from '@axe/application/adventure/hand-wall.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';
import { TableAimService } from '@axe/application/tabletop/table-aim.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { handOrder$, type HandOrderEvent } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { HandPressService } from '@axe/features/dungeon-run/hand-press.service';
import { ADVENTURE_PROVIDERS, floorInFight, type LittleFloor, webUp } from '@axe/testing/adventure-room';
import { seedKnowing } from '@axe/testing/wall-casters';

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
      const under = [...floor.doors, ...[...'abGH'].flatMap((letter) => floor.piece(letter) ?? [])].find(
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

  it('waits at the first press with a store of healing, for how much to be chosen, wherever the pointer goes', async () => {
    await begun(['ab...', 'G....'], 'a', { role: 'paladin', level: 3 });
    const b = floor.piece('b').sceneKey;
    rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 6;
    await new Promise<void>((done) => setTimeout(done));
    TestBed.tick();
    take('bonus/deed/Lay on Hands');
    pressAt([1, 0]);
    expect([asked, press.pressed().who]).toEqual([[], b]);
    passOver(0, 0);
    expect([press.pressed().who, press.spot()?.isPressed]).toEqual([b, false]);
    passOver(1, 0);
    expect(press.spot()?.isPressed).toBe(true);
    pressAt([1, 0]);
    expect(asked).toMatchObject([{ key: 'bonus/deed/Lay on Hands', targets: [b], amount: 6, cures: [] }]);
  });

  it('waits at the first press with what carries a weapon off, for where to put it, which a press there chooses', async () => {
    await begun(['a.G....', '.......', '.......'], 'a', { role: 'wizard', level: 9, seed: 't5' });
    const g = floor.piece('G').sceneKey;
    take('action/spell/telekinesis/5/object');
    pressAt([2, 0]);
    expect([asked, press.pressed().who]).toEqual([[], g]);
    passOver(5, 1);
    expect([press.pressed().who, hand.pointed().cell]).toEqual([g, 12]);
    pressAt([5, 1]);
    expect([asked, press.pressed().who, hand.carryOf(g)?.cell]).toEqual([[], g, 12]);
    pressAt([2, 0]);
    expect(asked).toMatchObject([{ key: 'action/spell/telekinesis/5/object', targets: [g], at: 12, item: 'Scimitar' }]);
  });

  it('puts one gripped of a larger space where a press anywhere in that space chooses, at a second press on them', async () => {
    await begun(['a.G.......', '..........', '..........'], 'a', { role: 'wizard', level: 9, seed: 't5' });
    floor.piece('G').rulesKey = writeRulesKey({ edition: '5.2.1', monster: 'ogre' });
    await new Promise<void>((done) => setTimeout(done));
    const g = floor.piece('G').sceneKey;
    take('action/spell/telekinesis/5/creature');
    pressAt([2, 0]);
    pressAt([9, 1]);
    expect([asked, press.pressed().who, hand.carryOf(g)?.cell]).toEqual([[], g, 8]);
    pressAt([2, 0]);
    expect(asked).toMatchObject([{ key: 'action/spell/telekinesis/5/creature', targets: [g], at: 8 }]);
    expect(asked[0].up).toBeUndefined();
  });

  it('picks out by a press those an area put down catches, and puts it again where ground is pressed', async () => {
    await begun(['a.....', '...GH.', '....b.'], 'a', { role: 'wizard', level: 9, seed: 't5' });
    const [g, h, b] = ['G', 'H', 'b'].map((letter) => floor.piece(letter).sceneKey);
    const onAt = (cell: number) =>
      hand
        .picksAt(cell)!
        .ones.filter(({ isOn }) => isOn)
        .map(({ who }) => who)
        .sort();
    take('action/spell/sleep/1');
    pressAt([4, 1]);
    expect([asked, press.pressed().cell]).toEqual([[], 10]);
    pressAt([4, 2]);
    pressAt([4, 1]);
    expect([asked, onAt(10)]).toEqual([[], [g, b].sort()]);
    passOver(0, 2);
    expect(hand.pointed().cell).toBe(10);
    pressAt([2, 2]);
    pressAt([4, 1]);
    expect([press.pressed().cell, onAt(10)]).toEqual([10, [g, h].sort()]);
    pressAt([5, 1]);
    pressAt([5, 1]);
    expect(asked).toMatchObject([{ key: 'action/spell/sleep/1', at: 11, targets: [h] }]);
  });

  it('picks out by a press one an area put down catches where the area could not be put', async () => {
    await begun(['a...........GH', '..............'], 'a', { role: 'wizard', level: 9, seed: 't5' });
    const h = floor.piece('H').sceneKey;
    take('action/spell/sleep/1');
    pressAt([12, 0]);
    pressAt([13, 0]);
    expect([press.pressed().cell, hand.picksAt(12)!.ones.find(({ who }) => who === h)?.isOn]).toEqual([12, false]);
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

  it('turns a blow on the webs that hold a friend at a press on the friend, pointing at them as it passes over', async () => {
    await begun(['ab.G']);
    const web = webUp(floor, 'b', 'G');
    await new Promise<void>((done) => queueMicrotask(done));
    take('action/blow/Longsword');
    passOver(1, 0);
    expect(hand.pointed()).toEqual({ who: web, cell: 1 });
    pressAt([1, 0]);
    expect(asked).toMatchObject([{ key: 'action/blow/Longsword', targets: [web] }]);
    expect(leftToTable).toEqual([]);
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

  it('walks nobody who is getting ready to do something, which Escape puts an end to', async () => {
    await begun(['a..G..']);
    take('poise');
    expect(hand.isPoising()).toBe(true);
    pressAt([1, 0]);
    pressAt([1, 0]);
    expect(asked).toEqual([]);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(hand.isPoising()).toBe(false);
    pressAt([1, 0]);
    expect(asked).toMatchObject([{ key: 'walk', to: 1 }]);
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
    await begun(['ab.....', '......G'], 'a', { role: 'wizard' });
    take('action/spell/burning-hands/1');
    pressAt([2, 0]);
    expect([asked, hand.taken()?.caught.some(({ isFriend }) => isFriend)]).toEqual([[], true]);
    pressAt([0, 1]);
    expect(asked).toMatchObject([{ key: 'action/spell/burning-hands/1', at: 7 }]);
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

  describe('with a wall taken up', () => {
    const HALL = ['..........', '..........', '.a.b......', '..........', '......G...'];
    const at = (across: number, down: number) => down * HALL[0].length + across;
    /** Has a druid take up the wind it knows how to raise, or a sorcerer the fire, by the way of it. */
    const takenUp = async (spell: 'wind-wall' | 'wall-of-fire', way?: string) => {
      const role = spell === 'wind-wall' ? 'druid' : 'sorcerer';
      await begun(HALL, 'a', { role, level: 9, seed: seedKnowing(spell, role, 9) });
      take(hand.turn()!.uses.find((one) => one.name === spell && one.way === way && one.isReady)!.key);
    };

    it('is begun and drawn on where the pointer goes, and laid by a mouse at its second press', async () => {
      await takenUp('wall-of-fire', 'straight');
      const walls = TestBed.inject(HandWallService);
      pressAt([8, 0]);
      expect([walls.pressed(), press.spot()]).toEqual([1, { x: 425, y: 25, isFinger: false, isPressed: false }]);
      passOver(8, 2);
      expect(walls.drawn()?.cells).toEqual([at(8, 0), at(8, 1), at(8, 2)]);
      pressAt([8, 2]);
      expect(asked).toMatchObject([{ wall: { points: [at(8, 0), at(8, 2)] } }]);
      expect(leftToTable).toEqual([]);
    });

    it('shows a finger the wall its press would lay, and lays it at the second on the same place', async () => {
      await takenUp('wall-of-fire', 'straight');
      const walls = TestBed.inject(HandWallService);
      pressAt([8, 0], { by: 'touch' });
      pressAt([8, 2], { by: 'touch' });
      expect([asked, walls.drawn()?.cells.length, press.pressed().cell]).toEqual([[], 3, at(8, 2)]);
      pressAt([8, 3], { by: 'touch' });
      expect([asked, walls.drawn()?.cells.length]).toEqual([[], 4]);
      pressAt([8, 3], { by: 'touch' });
      expect(asked).toMatchObject([{ wall: { points: [at(8, 0), at(8, 3)] } }]);
    });

    it('asks a mouse twice too where a friend would burn', async () => {
      await takenUp('wall-of-fire', 'straight');
      pressAt([3, 0]);
      pressAt([3, 3]);
      expect(asked).toEqual([]);
      pressAt([3, 3]);
      expect(asked).toMatchObject([{ wall: { points: [at(3, 0), at(3, 3)] } }]);
    });

    it('is pressed at the ground under a piece as well', async () => {
      await takenUp('wind-wall');
      const walls = TestBed.inject(HandWallService);
      pressAt([6, 4]);
      expect(walls.pressed()).toBe(1);
      expect(walls.drawn()?.cells).toEqual([at(6, 4)]);
    });

    it('goes back to what was pressed of it as the pointer leaves the floor, and is put down at Escape', async () => {
      await takenUp('wind-wall');
      const walls = TestBed.inject(HandWallService);
      pressAt([8, 0]);
      passOver(8, 2);
      sent('pointermove', { clientX: 5, clientY: 5 }, document.body);
      expect(walls.drawn()?.cells).toEqual([at(8, 0)]);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      TestBed.tick();
      expect([hand.armed(), walls.stage()]).toEqual([null, null]);
    });
  });

  describe('with lights to put up one by one', () => {
    const HALL = ['..........', '.a.b......', '..........'];
    const at = (across: number, down: number) => down * HALL[0].length + across;
    const takenUp = async () => {
      const seed = seedKnowing('dancing-lights', 'wizard', 5);
      await begun([...HALL, '#########.', '.........G'], 'a', { role: 'wizard', level: 5, seed });
      take(hand.turn()!.uses.find((one) => one.name === 'dancing-lights' && one.isReady)!.key);
      return TestBed.inject(HandPlacesService);
    };

    it('puts one at each cell pressed, at one press of a mouse or a finger, and takes it away at the next', async () => {
      const lights = await takenUp();
      pressAt([5, 0]);
      pressAt([7, 0], { by: 'touch' });
      expect([lights.points(), leftToTable]).toEqual([[at(5, 0), at(7, 0)], []]);
      expect(press.spot()).toEqual({ x: 375, y: 25, isFinger: true, isPressed: false });
      pressAt([5, 0]);
      expect([lights.points(), asked]).toEqual([[at(7, 0)], []]);
      pressAt([7, 0], { by: 'touch' });
      expect([lights.points(), lights.next()]).toEqual([[], null]);
    });

    it('puts one over somebody as well, and leaves a press in a wall to the table', async () => {
      const lights = await takenUp();
      pressAt([3, 1]);
      expect(lights.points()).toEqual([at(3, 1)]);
      pressAt([3, 3]);
      expect([lights.points(), leftToTable]).toEqual([[at(3, 1)], ['click']]);
    });

    it('puts one at the ground pressed under somebody who takes up more than a cell of it', async () => {
      const lights = await takenUp();
      const b = floor.piece('b');
      b.rulesKey = writeRulesKey({ edition: '5.2.1', monster: 'ogre' });
      await new Promise<void>((done) => setTimeout(done));
      const under = { target: { id: b.identifier, layer: 'character' } };
      vi.spyOn(TestBed.inject(TablePickService), 'pressedAt').mockReturnValue(under as never);
      pressAt([4, 1]);
      expect(lights.points()).toEqual([at(4, 1)]);
      pressAt([7, 0]);
      expect(lights.points()).toEqual([at(4, 1), at(3, 1)]);
    });

    it('points at where one more would be put, and at nothing once the pointer leaves the floor', async () => {
      const lights = await takenUp();
      passOver(5, 0);
      expect(lights.next()).toBe(at(5, 0));
      sent('pointermove', { clientX: 5, clientY: 5 }, document.body);
      expect([lights.next(), press.spot()]).toEqual([null, null]);
    });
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
