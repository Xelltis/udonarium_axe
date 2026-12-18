import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventurePartyService } from '@axe/application/adventure/adventure-party.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { PieceWordEvent } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readRunThings } from '@axe/domain/adventure/run-things';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('AdventureLeverService', () => {
  let store: ObjectStore;
  let said: string[];
  let words: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    store = TestBed.inject(ObjectStore);
    [said, words] = [[], []];
    const read = (text: string): string => decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN));
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(read(text));
      return null;
    });
    vi.spyOn(Network.instance, 'send').mockImplementation((message) => {
      const { eventName, data } = message as { eventName: string; data: PieceWordEvent };
      if (eventName === 'PIECE_WORD') words.push(read(data.word));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function pullOn(floor: LittleFloor, who: string): Promise<LittleFloor> {
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const order = { doing: 'open' as const, who: floor.piece(who).sceneKey, what: 't0' };
    TestBed.inject(AdventurePartyService).obey(floor.run, order, PeerCursor.myCursor);
    return floor;
  }
  const pulled = (who: string, ...rows: string[]): Promise<LittleFloor> => pullOn(littleFloor(rows), who);
  const standing = ({ doors }: LittleFloor) => doors.map(({ isDoorOpen, isDoorLocked }) => [isDoorOpen, isDoorLocked]);

  it('unlocks every door it holds shut and throws it open, and no other, and tells the room', async () => {
    const play = vi.spyOn(SoundEffect, 'play');
    const floor = await pulled('a', '!a#..', '..=..', '..=..', '..+..');
    expect(standing(floor)).toEqual([
      [true, false],
      [true, false],
      [false, false],
    ]);
    expect(floor.doors.map(({ name }) => name)).toEqual(['扉', '扉', '壁']);
    expect(readRunThings(floor.run.things).map(({ done }) => done)).toEqual([true]);
    expect([said, words]).toEqual([
      ['aがレバーを引きました。どこかで重い扉の開く音がしました'],
      ['どこかの扉が開いた！'],
    ]);
    expect(play.mock.calls.every(([sound]) => sound === PresetSound.unlock)).toBe(true);
    expect(play).toHaveBeenCalled();
  });

  it('leaves the name the master gave a door as it is', async () => {
    const floor = littleFloor(['!a#=']);
    floor.doors[0].name = '宝物庫の扉';
    await pullOn(floor, 'a');
    expect([standing(floor), floor.doors[0].name]).toEqual([[[true, false]], '宝物庫の扉']);
  });

  it('is pulled by nobody who does not stand beside it', async () => {
    const far = await pulled('b', '!a.b=');
    expect([standing(far), said]).toEqual([[[false, true]], []]);
  });

  it('is pulled once', async () => {
    const near = await pulled('a', '!a.b=');
    near.doors[0].isDoorOpen = false;
    const order = { doing: 'open' as const, who: near.piece('a').sceneKey, what: 't0' };
    TestBed.inject(AdventurePartyService).obey(near.run, order, PeerCursor.myCursor);
    expect([near.doors[0].isDoorOpen, said.length]).toEqual([false, 1]);
  });
});
