import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventurePartyService } from '@axe/application/adventure/adventure-party.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { PieceWordEvent } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { readRunPouch } from '@axe/domain/adventure/run-pouch';
import { changeRunOptions } from '@axe/domain/adventure/run-records';
import { readRunThings } from '@axe/domain/adventure/run-things';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { ADVENTURE_PROVIDERS, floorInFight, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('AdventureLootService', () => {
  let party: AdventurePartyService;
  let store: ObjectStore;
  let said: string[];
  let words: string[];
  let lengths: number[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    store = TestBed.inject(ObjectStore);
    party = TestBed.inject(AdventurePartyService);
    [said, words, lengths] = [[], [], []];
    const read = (text: string): string => decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN));
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(read(text));
      return null;
    });
    vi.spyOn(Network.instance, 'send').mockImplementation((message) => {
      const { eventName, data } = message as { eventName: string; data: PieceWordEvent };
      if (eventName !== 'PIECE_WORD') return;
      words.push(read(data.word));
      lengths.push(data.word.length);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function laid(...rows: string[]): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    return floor;
  }

  const open = ({ run, piece }: LittleFloor, letter: string, what: string, seat = PeerCursor.myCursor) =>
    party.obey(run, { doing: 'open', who: piece(letter).sceneKey, what }, seat);
  const opened = ({ run }: LittleFloor) => readRunThings(run.things).map(({ done }) => done);

  it('has one beside a chest open it, the party have what is in it, and the room told of it', async () => {
    const floor = await laid('a$.');
    open(floor, 'a', 't0');

    const { gold, items } = readRunPouch(floor.run.pouch);
    expect(opened(floor)).toEqual([true]);
    expect(gold).toBeGreaterThan(0);
    expect(said).toHaveLength(1);
    expect(said[0].startsWith(`aが宝箱を開けました。見つけた物：金貨${gold}枚`)).toBe(true);
    expect(said[0].split('、').length).toBe(1 + Object.keys(items).length);
    expect(words).toEqual([said[0].split('枚、')[1]]);
  });

  it('says so of one with nothing in it', async () => {
    const floor = await laid('a%.');
    floor.run.seed = 1;
    open(floor, 'a', 't0');
    expect([floor.run.pouch, said, words]).toEqual(['', ['aが樽を壊しました。中には何もありませんでした'], ['空っぽ']]);
  });

  it('tells of what is in the fullest of chests in no more words than may be shown over a piece', async () => {
    const floor = await laid('a$b');
    floor.piece('b').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'wizard', level: 1 });
    floor.run.options = changeRunOptions('', { treasure: 'much' });
    for (let seed = 1; seed <= 300; seed++) {
      floor.run.seed = seed;
      floor.run.pouch = '';
      floor.run.things = floor.run.things.replace('"done":true', '"done":false');
      open(floor, 'a', 't0');
    }
    expect(words.filter((word) => word.split('、').length > 2)).not.toEqual([]);
    expect(Math.max(...lengths)).toBeLessThanOrEqual(400);
  });

  it('opens nothing twice, nor what nobody named is near enough to, up for or there to', async () => {
    const floor = await laid('a$.b.%', '......');
    open(floor, 'a', 't1');
    open(floor, 'b', 't0');
    open(floor, 'a', 'what');
    rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 0;
    open(floor, 'a', 't0');
    expect([opened(floor), said]).toEqual([[false, false], []]);

    rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 9;
    open(floor, 'a', 't0');
    const { pouch } = floor.run;
    open(floor, 'a', 't0');
    expect([opened(floor), floor.run.pouch === pouch, said.length]).toEqual([[true, false], true, 1]);
  });

  it('opens nothing through a wall, and nothing whose block is gone', async () => {
    const floor = await laid('a#.', '#$.', '...');
    for (const block of floor.table.terrains) if (block instanceof Terrain) block.blocksSight = block.name === '壁';
    open(floor, 'a', 't0');
    expect(opened(floor)).toEqual([false]);

    const other = await laid('a$.');
    other.table.terrains[0].destroy();
    open(other, 'a', 't0');
    expect(opened(other)).toEqual([false]);
  });

  it('opens nothing for a seat that may not play who is to, while the foes are held, and in a fight', async () => {
    const floor = await laid('a$.');
    const guest = new PeerCursor();
    guest.role = PeerRole.Guest;
    open(floor, 'a', 't0', guest);
    floor.run.paused = '1';
    open(floor, 'a', 't0');
    expect(opened(floor)).toEqual([false]);

    floor.run.destroy();
    const fight = await floorInFight(['a$G']);
    open(fight, 'a', 't0');
    expect(opened(fight)).toEqual([false]);
  });
});
