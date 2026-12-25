import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureDescentService } from '@axe/application/adventure/adventure-descent.service';
import { AdventureFloorService, type BuiltFloor } from '@axe/application/adventure/adventure-floor.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { AdventureTurnService, HAND_END } from '@axe/application/adventure/adventure-turn.service';
import { AdventureWardenService } from '@axe/application/adventure/adventure-warden.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { handOrder$, type HandOrderEvent } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { changeRunOptions, readRunFight } from '@axe/domain/adventure/run-records';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { markProtocols } from '@axe/domain/peer/protocol-marks';
import { HAND_GET_OFF, HAND_LEAD, HAND_REINS, HAND_RIDE, HAND_WALK } from '@axe/domain/rules5e/hand';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { adventureFloor } from '@axe/testing/adventure-floors';
import { ADVENTURE_PROVIDERS, fightOn, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('riding in an adventure', () => {
  let boards: AdventureBoardService;
  let store: ObjectStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    markProtocols(PeerCursor.myCursor);
    store = TestBed.inject(ObjectStore);
    boards = TestBed.inject(AdventureBoardService);
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** Sets a floor out with the one lettered `m` a creature of the party of a kind, as big as those are. */
  async function stable(rows: readonly string[], kind = 'riding-horse', size = 2): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    const mount = floor.piece('m');
    mount.rulesKey = writeRulesKey({ edition: '5.2.1', monster: kind });
    mount.size = size;
    floor.run.options = changeRunOptions('', { pace: 'instant', marchesTogether: false });
    TestBed.inject(AdventureSeatService).claim(floor.run);
    TestBed.tick();
    await boards.prepare(floor.run);
    return floor;
  }

  const oneOf = ({ run, piece }: LittleFloor, letter: string): RunCast =>
    boards.read(run)!.cast.find((one) => one.piece === piece(letter))!;

  const obey = ({ run, piece }: LittleFloor, order: object, letter = 'a') =>
    TestBed.inject(AdventureTurnService).obey(
      run,
      { who: piece(letter).sceneKey, nth: readRunFight(run.fight)!.nth, ...order } as HandOrderEvent,
      PeerCursor.myCursor
    );

  const markOf = ({ piece }: LittleFloor, letter: string) => piece(letter).sceneKey;

  /** Gives a piece more hit points than a foe takes off it before its turn comes round. */
  function harden(piece: GameCharacter): void {
    const hp = rulesFieldOf(piece, 'hp')!;
    hp.value = hp.currentValue = 500;
  }

  /** Seats a piece on another by hand, as the menu of the table does. */
  function seatByHand(rider: GameCharacter, mount: GameCharacter): void {
    mount.mountable = '1';
    rider.ridingOn = mount.identifier;
  }

  describe('in a fight', () => {
    const whose = ({ piece }: LittleFloor) =>
      ['a', 'b', 'm', 'G'].find((one) => piece(one)?.identifier === TestBed.inject(TurnOrderService).currentIdentifier);

    async function mounted(key = HAND_LEAD): Promise<LittleFloor> {
      const floor = await stable(['am..........G', '.............', '.b...........']);
      await fightOn(floor, ['G'], 'a');
      await obey(floor, { key: `${key}/${markOf(floor, 'm')}` });
      return floor;
    }

    it('puts whoever gets on on the back of its mount, which goes where it is led with the one on it', async () => {
      const floor = await mounted();
      const [a, m] = ['a', 'm'].map(floor.piece);
      expect([a.ridingOn, a.rideSeat, m.mountable]).toEqual([m.identifier, '', '1']);
      expect(floor.standing(a)).toEqual([1.5, 0.5]);
      expect(oneOf(floor, 'a').fighter.riding).toMatchObject({ on: markOf(floor, 'm'), leads: true });

      await obey(floor, { key: HAND_WALK, to: 5 });
      expect([m, a].map(floor.standing)).toEqual([
        [5, 0],
        [5.5, 0.5],
      ]);
      expect(oneOf(floor, 'a').fighter.at).toBe(5);
    });

    it.each([
      ['gives a mount that is led no turn of its own', HAND_LEAD, '', false],
      ['has one left to itself take turns of its own', HAND_RIDE, 'cargo', true],
    ])('%s', async (_, key, seat, hasTurn) => {
      const turnsOf = async (floor: LittleFloor) => {
        const seen: (string | undefined)[] = [];
        for (let ends = 0; ends < 8; ends++) {
          const now = whose(floor);
          if (now === 'a' && ends > 0) break;
          if (now === 'G') await TestBed.inject(AdventureTurnService).play(floor.run);
          else await obey(floor, { key: HAND_END }, now);
          seen.push(now);
        }
        return seen;
      };
      const floor = await mounted(key);
      expect(floor.piece('a').rideSeat).toBe(seat);
      // A rider knocked down lets go of the reins, and a mount left to itself has its turn after all.
      for (const letter of ['m', 'a']) harden(floor.piece(letter));
      expect((await turnsOf(floor)).includes('m')).toBe(hasTurn);
    });

    it('has the piece sit in front once it takes the reins, and be borne along as it lets go of them', async () => {
      const floor = await mounted(HAND_RIDE);
      expect(oneOf(floor, 'a').fighter.riding?.leads).toBeUndefined();
      await obey(floor, { key: HAND_REINS });
      expect([floor.piece('a').rideSeat, oneOf(floor, 'a').fighter.riding?.leads]).toEqual(['', true]);
      await obey(floor, { key: HAND_REINS });
      expect([floor.piece('a').rideSeat, oneOf(floor, 'a').fighter.riding?.leads]).toEqual(['cargo', undefined]);
    });

    it('stands whoever gets down beside its mount, which nobody else can get on by hand then', async () => {
      const floor = await mounted();
      const [a, m] = ['a', 'm'].map(floor.piece);
      await obey(floor, { key: HAND_GET_OFF, at: 3 });
      expect([a.ridingOn, a.rideSeat, m.mountable]).toEqual(['', '', '']);
      expect([a, m].map(floor.standing)).toEqual([
        [3, 0],
        [1, 0],
      ]);
      expect(oneOf(floor, 'a').fighter.riding).toBeUndefined();
    });
  });

  describe('by hand', () => {
    it('has one put on a mount on the table lead it by the rules, and be off it once taken down', async () => {
      const floor = await stable(['am....']);
      const [a, m] = ['a', 'm'].map(floor.piece);
      expect(oneOf(floor, 'a').fighter.riding).toBeUndefined();
      seatByHand(a, m);
      expect(oneOf(floor, 'a').fighter).toMatchObject({ at: 1, riding: { on: markOf(floor, 'm'), leads: true } });
      a.ridingOn = '';
      expect(oneOf(floor, 'a').fighter.riding).toBeUndefined();
    });

    it('has nobody ride what would not bear it', async () => {
      const floor = await stable(['am....'], 'wolf', 1);
      seatByHand(floor.piece('a'), floor.piece('m'));
      expect(oneOf(floor, 'a').fighter.riding).toBeUndefined();
    });

    it('takes a rider dragged for its mount being so where it leads it, and puts it back where it does not', async () => {
      const told: string[] = [];
      vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation((text) => void told.push(`${text}`));
      const warden = TestBed.inject(AdventureWardenService);
      const floor = await stable([`am${'.'.repeat(14)}G`, '.'.repeat(17), '.'.repeat(17)]);
      const [a, m] = ['a', 'm'].map(floor.piece);
      seatByHand(a, m);
      const asked: HandOrderEvent[] = [];
      const unsub = handOrder$.subscribe((order) => asked.push(order));
      const drag = (cells: number) => {
        warden.lifted(a);
        a.location = { ...a.location, x: a.location.x + cells * 50 };
        warden.setDown([a]);
        warden.released();
      };
      boards.bringRiders(boards.read(floor.run)!, m);
      drag(3);
      expect([m, a].map(floor.standing)).toEqual([
        [4, 0],
        [4.5, 0.5],
      ]);

      a.rideSeat = 'cargo';
      drag(2);
      expect([m, a].map(floor.standing)).toEqual([
        [4, 0],
        [4.5, 0.5],
      ]);
      expect(told).toHaveLength(1);
      unsub();
    });
  });

  it('goes down the stairs on its mount, in the place of the two only once', async () => {
    const floor = await stable(['am......', '........']);
    const [a, m] = ['a', 'm'].map(floor.piece);
    seatByHand(a, m);
    floor.run.things = JSON.stringify([{ id: 'stairs', kind: 'stairs', x: 7, y: 0, w: 1, h: 1, done: false }]);
    vi.spyOn(TestBed.inject(AdventureFloorService), 'build').mockImplementation(() => Promise.resolve(laidOut()));
    await TestBed.inject(AdventureDescentService).descend(floor.run);
    expect(a.ridingOn).toBe(m.identifier);
    const [horse, rider] = [m, a].map(floor.standing);
    expect(rider).toEqual([horse[0] + 0.5, horse[1] + 0.5]);
    expect(a.location.name).toBe(m.location.name);
  });

  function laidOut(): BuiltFloor {
    const { layout } = adventureFloor(5);
    const table = new GameTable();
    Object.assign(table, { width: layout.width, height: layout.height, gridSize: 50 });
    table.initialize();
    return { map: { table, floorImage: '', summary: '' }, layout };
  }
});
