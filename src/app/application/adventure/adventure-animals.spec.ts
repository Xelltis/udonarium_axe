import { TestBed } from '@angular/core/testing';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureGearService } from '@axe/application/adventure/adventure-gear.service';
import { AdventurePartyService } from '@axe/application/adventure/adventure-party.service';
import { AdventureShopService } from '@axe/application/adventure/adventure-shop.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { PartyDoing } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { cladBy, readRunPouch, type RunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { readMarks } from '@axe/domain/adventure/run-records';
import { readRunTime, ROUND_S } from '@axe/domain/adventure/run-time';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { speedOf } from '@axe/domain/rules5e/conditions';
import { ADVENTURE_PROVIDERS, asAnimal, type LittleFloor, littleFloor, piecesOf } from '@axe/testing/adventure-room';

const YARD = ['a.....', '.b....', '......', '......'];
const HORSE = 'mount/riding-horse';

describe('the animals of a party', () => {
  let store: ObjectStore;
  let said: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    store = TestBed.inject(ObjectStore);
    TestBed.inject(AdventureFightService).draw = () => 0.5;
    said = [];
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
      return null;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function floorWith(
    pouch: Partial<RunPouch>,
    rows: readonly string[] = YARD,
    animals: Readonly<Record<string, string>> = {}
  ): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    for (const [letter, kind] of Object.entries(animals)) asAnimal(floor, letter, kind);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    floor.run.pouch = writeRunPouch({ gold: 0, items: {}, worn: {}, goods: {}, ...pouch });
    return floor;
  }

  const boardOf = ({ run }: LittleFloor): AdventureBoard => TestBed.inject(AdventureBoardService).read(run)!;
  const animalsOf = (floor: LittleFloor): RunCast[] => boardOf(floor).cast.filter(({ ally }) => ally);
  const pouchOf = ({ run }: LittleFloor): RunPouch => readRunPouch(run.pouch);
  const copperOf = (floor: LittleFloor): number => pouchOf(floor).gold * 100 + (pouchOf(floor).change ?? 0);

  function have({ run }: LittleFloor, who: string, doing: PartyDoing, what: string): void {
    TestBed.inject(AdventurePartyService).obey(run, { doing, who, what }, PeerCursor.myCursor);
  }

  const trade = (floor: LittleFloor, what: string) => have(floor, floor.piece('a').sceneKey, 'trade', what);

  function seat(floor: LittleFloor, rider: string, mount: string): void {
    const [on] = piecesOf([mount]);
    on.mountable = '1';
    floor.piece(rider).ridingOn = on.identifier;
  }

  describe('in the shop', () => {
    it('are bought one by one, each a piece of its own that goes with the party from then on', async () => {
      const floor = await floorWith({ gold: 200 });
      trade(floor, `buy 2 ${HORSE}`);
      expect(copperOf(floor)).toBe(5000);
      expect(animalsOf(floor).map(({ fighter }) => [fighter.creature.id, fighter.side])).toEqual([
        ['riding-horse', 'party'],
        ['riding-horse', 'party'],
      ]);
      const cells = animalsOf(floor).map(({ fighter }) => fighter.at);
      expect(new Set(cells).size).toBe(2);
      expect(piecesOf(readMarks(floor.run.allies)).map(({ size }) => size)).toEqual([2, 2]);
      expect(said).toHaveLength(1);
      expect(said[0]).toContain('乗用馬');
      expect(pouchOf(floor).goods).toEqual({});
    });

    it('do not come where there is no room for them about the buyer, and then cost nothing', async () => {
      const floor = await floorWith({ gold: 200 }, ['ab.']);
      trade(floor, `buy 1 ${HORSE}`);
      expect(copperOf(floor)).toBe(20000);
      expect(animalsOf(floor)).toEqual([]);
      expect(said).toEqual(['近くに場所がないので、動物を連れてこられません']);
    });

    it('come all of them or none', async () => {
      const floor = await floorWith({ gold: 200 }, ['a..', 'b..']);
      trade(floor, `buy 2 ${HORSE}`);
      expect([copperOf(floor), animalsOf(floor)]).toEqual([20000, []]);
      trade(floor, `buy 1 ${HORSE}`);
      expect(animalsOf(floor)).toHaveLength(1);
    });

    it('are not bought with less than they cost, and are handed over by whoever leads for nothing', async () => {
      const floor = await floorWith({ gold: 74 });
      trade(floor, `buy 1 ${HORSE}`);
      expect(animalsOf(floor)).toEqual([]);
      trade(floor, `give 1 ${HORSE}`);
      expect(animalsOf(floor)).toHaveLength(1);
      expect(copperOf(floor)).toBe(7400);
    });

    it('go for half of what they cost as they are sold, what they had on back with the party', async () => {
      const floor = await floorWith({ gold: 75, goods: { 'saddle-riding': 1 } });
      trade(floor, `buy 1 ${HORSE}`);
      const [{ mark }] = animalsOf(floor);
      have(floor, mark, 'putOn', 'saddle-riding');
      expect(pouchOf(floor).goods).toEqual({});
      trade(floor, `sell 1 ${HORSE}`);
      expect(copperOf(floor)).toBe(3750);
      expect(animalsOf(floor)).toEqual([]);
      expect(readMarks(floor.run.allies)).toEqual([]);
      expect(piecesOf([mark])).toEqual([undefined]);
      expect(pouchOf(floor)).toMatchObject({ goods: { 'saddle-riding': 1 } });
      expect(cladBy(pouchOf(floor), mark)).toEqual([]);
    });

    it('are guarded by armour made for them, which takes its time to be put on and is told of on their sheet', async () => {
      const floor = await floorWith({ gold: 75, goods: { 'barding/chain-mail': 1, 'barding/leather': 1 } });
      trade(floor, `buy 1 ${HORSE}`);
      const [{ mark }] = animalsOf(floor);
      const acOf = () => {
        const [{ fighter, piece }] = animalsOf(floor);
        expect(Number(rulesFieldOf(piece, 'ac')!.value)).toBe(fighter.creature.ac);
        return fighter.creature.ac;
      };
      const own = acOf();
      const timed = (doing: PartyDoing, what: string): number => {
        const { now } = readRunTime(floor.run.storyTime);
        have(floor, mark, doing, what);
        return readRunTime(floor.run.storyTime).now - now;
      };
      expect([timed('putOn', 'barding/chain-mail'), acOf()]).toEqual([600, 16]);
      expect(timed('putOn', 'barding/leather')).toBe(300 + 60);
      expect(pouchOf(floor).goods).toEqual({ 'barding/chain-mail': 1 });
      expect([timed('takeOff', 'barding/leather'), acOf()]).toEqual([60, own]);
    });

    it('are sold from those nobody sits on, the ones with nothing on them first', async () => {
      const floor = await floorWith({ gold: 225, goods: { 'saddle-riding': 1 } });
      trade(floor, `buy 3 ${HORSE}`);
      const [ridden, saddled, bare] = animalsOf(floor).map(({ mark }) => mark);
      have(floor, saddled, 'putOn', 'saddle-riding');
      seat(floor, 'b', ridden);
      const left = () => animalsOf(floor).map(({ mark }) => mark);
      trade(floor, `sell 1 ${HORSE}`);
      expect(left()).toEqual([ridden, saddled]);
      expect(left()).not.toContain(bare);
      trade(floor, `sell 2 ${HORSE}`);
      expect(left()).toEqual([ridden, saddled]);
      trade(floor, `sell 1 ${HORSE}`);
      expect(left()).toEqual([ridden]);
    });

    it('are sold by the kind asked for, and those of the other side are none of them', async () => {
      const floor = await floorWith({}, ['a.m..d', '......', '......', '.....W'], { d: 'mastiff', m: 'riding-horse' });
      floor.piece('W').rulesKey = writeRulesKey({ edition: '5.2.1', monster: 'riding-horse' });
      const board = boardOf(floor);
      const buyer = board.cast.find(({ piece }) => piece === floor.piece('a'))!;
      const { animals } = TestBed.inject(AdventureShopService).traderOf(board, buyer);
      expect(animals).toEqual({ [HORSE]: 1, 'mount/mastiff': 1 });
      trade(floor, `sell 1 ${HORSE}`);
      expect(animalsOf(floor).map(({ fighter }) => fighter.creature.id)).toEqual(['mastiff']);
    });

    it('are not counted among its own where a spell called them up, nor once they are dead', async () => {
      const floor = await floorWith({}, ['a.m..', '.....'], { m: 'riding-horse' });
      const shop = TestBed.inject(AdventureShopService);
      const board = boardOf(floor);
      const buyer = board.cast.find(({ piece }) => piece === floor.piece('a'))!;
      expect(shop.traderOf(board, buyer).animals).toEqual({ [HORSE]: 1 });
      const { fighter } = board.cast.find(({ ally }) => ally)!;
      fighter.called = { id: 'riding-horse' };
      expect(shop.traderOf(board, buyer).animals).toEqual({});
      fighter.called = undefined;
      fighter.dead = true;
      expect(shop.traderOf(board, buyer).animals).toEqual({});
    });
  });

  describe('and what they have on', () => {
    const secondsGone = ({ run }: LittleFloor) => readRunTime(run.storyTime).now;

    it('is taken from the goods, one thing to each place, in no time', async () => {
      const floor = await floorWith(
        { goods: { 'saddle-riding': 1, 'saddle-pack': 1, 'bit-and-bridle': 1 } },
        ['a.m..', '.....'],
        {
          m: 'riding-horse',
        }
      );
      const mark = floor.piece('m').sceneKey;
      const was = secondsGone(floor);
      have(floor, mark, 'putOn', 'saddle-riding');
      have(floor, mark, 'putOn', 'bit-and-bridle');
      expect(pouchOf(floor)).toMatchObject({
        goods: { 'saddle-pack': 1 },
        clad: { [mark]: ['saddle-riding', 'bit-and-bridle'] },
      });
      have(floor, mark, 'putOn', 'saddle-pack');
      expect(pouchOf(floor)).toMatchObject({
        goods: { 'saddle-riding': 1 },
        clad: { [mark]: ['bit-and-bridle', 'saddle-pack'] },
      });
      have(floor, mark, 'takeOff', 'bit-and-bridle');
      expect(pouchOf(floor)).toMatchObject({ goods: { 'bit-and-bridle': 1 }, clad: { [mark]: ['saddle-pack'] } });
      expect(secondsGone(floor)).toBe(was);
      expect(said.at(-1)).toContain('くつわ');
      expect(boardOf(floor).cast.find(({ ally }) => ally)!.fighter.clad).toEqual(['saddle-pack']);
    });

    it('is neither put on nor taken off with somebody in the saddle', async () => {
      const goods = { 'saddle-riding': 1, 'bit-and-bridle': 1 };
      const floor = await floorWith({ goods }, ['a.m..', '.....'], { m: 'riding-horse' });
      const mark = floor.piece('m').sceneKey;
      have(floor, mark, 'putOn', 'bit-and-bridle');
      seat(floor, 'a', mark);
      have(floor, mark, 'putOn', 'saddle-riding');
      have(floor, mark, 'takeOff', 'bit-and-bridle');
      expect(pouchOf(floor)).toMatchObject({ goods: { 'saddle-riding': 1 }, clad: { [mark]: ['bit-and-bridle'] } });
    });

    it('may be horseshoes, an action’s time for each of the four, but nothing else that is magic', async () => {
      const items = { 'horseshoes-of-speed': 1, 'boots-of-striding-and-springing': 1 };
      const floor = await floorWith({ items }, ['a.m..', '.....'], { m: 'riding-horse' });
      const mark = floor.piece('m').sceneKey;
      const speed = () => {
        const { battle } = boardOf(floor);
        return speedOf(
          battle,
          battle.fighters.find(({ id }) => id === mark)!
        );
      };
      const [was, slow] = [secondsGone(floor), speed()];
      have(floor, mark, 'putOn', 'horseshoes-of-speed');
      expect([secondsGone(floor) - was, speed()]).toEqual([4 * ROUND_S, slow + 30]);
      have(floor, mark, 'putOn', 'boots-of-striding-and-springing');
      expect(pouchOf(floor).worn).toEqual({ [mark]: ['horseshoes-of-speed'] });
      have(floor, mark, 'takeOff', 'horseshoes-of-speed');
      expect([secondsGone(floor) - was, speed()]).toEqual([8 * ROUND_S, slow]);
      expect(pouchOf(floor)).toMatchObject({ items, worn: {} });
    });

    it('goes back to the party once they are with it no more', async () => {
      const pouch = { goods: { 'bit-and-bridle': 1 }, items: { 'horseshoes-of-speed': 1 } };
      const floor = await floorWith(pouch, ['a.m..', '.....'], { m: 'riding-horse' });
      const mark = floor.piece('m').sceneKey;
      have(floor, mark, 'putOn', 'bit-and-bridle');
      have(floor, mark, 'putOn', 'horseshoes-of-speed');
      floor.run.allies = '[]';
      TestBed.inject(AdventureGearService).settle(boardOf(floor));
      expect(pouchOf(floor)).toMatchObject({
        goods: { 'bit-and-bridle': 1 },
        items: { 'horseshoes-of-speed': 1 },
        worn: {},
      });
    });
  });
});
