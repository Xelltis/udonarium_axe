import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventurePartyService } from '@axe/application/adventure/adventure-party.service';
import { AdventureTurnService } from '@axe/application/adventure/adventure-turn.service';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { handOrder$, type HandOrderEvent } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { ADVENTURE_PROVIDERS, floorInFight, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('AdventureLockService', () => {
  let store: ObjectStore;
  let said: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    store = TestBed.inject(ObjectStore);
    said = [];
    const t = TestBed.inject(TRANSLATE_FN);
    const chat = TestBed.inject(ChatMessageService);
    vi.spyOn(chat, 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(decodeI18nMessage(text, t));
      return null;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  const standing = ({ doors }: LittleFloor) => doors.map(({ isDoorOpen, isDoorLocked }) => [isDoorOpen, isDoorLocked]);

  /**
   * Has `a`, of a role, put its hand to the lock on a cell of a floor with no fight going on, each die at its best or
   * worst.
   */
  async function picked(floor: LittleFloor, cell: number, role: AdventurerRole = 'rogue', luck = 0.99): Promise<void> {
    const piece = floor.piece('a');
    piece.rulesKey = writeRulesKey({ edition: '5.2.1', role, level: 1 });
    TestBed.inject(AdventureFightService).draw = () => luck;
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const order = { doing: 'unlock' as const, who: piece.sceneKey, what: String(cell) };
    TestBed.inject(AdventurePartyService).obey(floor.run, order, PeerCursor.myCursor);
  }

  it('has a rogue beside a locked door pick it, which leaves it shut for a hand to open', async () => {
    const play = vi.spyOn(SoundEffect, 'play');
    const floor = littleFloor(['a=..=']);
    await picked(floor, 1);
    expect(standing(floor)).toEqual([
      [false, false],
      [false, true],
    ]);
    expect(floor.doors.map(({ name }) => name)).toEqual(['扉', '扉（施錠）']);
    expect(play.mock.calls.filter(([sound]) => sound === PresetSound.unlock)).toHaveLength(1);
    expect(said.join('')).toMatch(/aが扉の錠を\d+で開けた（難易度15）/);
  });

  it('picks the lock of both leaves of a door at once', async () => {
    const floor = littleFloor(['a=.', '.=.']);
    await picked(floor, 1);
    expect(standing(floor)).toEqual([
      [false, false],
      [false, false],
    ]);
  });

  it('leaves the name the master gave a door as it is', async () => {
    const floor = littleFloor(['a=.']);
    floor.doors[0].name = '宝物庫の扉';
    await picked(floor, 1);
    expect([standing(floor), floor.doors[0].name]).toEqual([[[false, false]], '宝物庫の扉']);
  });

  it('leaves it locked where the roll falls short, to be tried again', async () => {
    const floor = littleFloor(['a=.']);
    await picked(floor, 1, 'rogue', 0);
    expect(standing(floor)).toEqual([[false, true]]);
    expect(said.join('')).toMatch(/aは扉の錠を\d+で開けそこねた/);
    await picked(floor, 1);
    expect(standing(floor)).toEqual([[false, false]]);
  });

  it.each([
    ['somebody with no thieves’ tools', ['a=.'], 1, 'fighter'],
    ['somebody who does not stand beside it', ['a..=.'], 3, 'rogue'],
    ['somebody after a cell with no lock on it', ['a=.'], 2, 'rogue'],
  ] as const)('is picked by nobody but one that may: not by %s', async (_, rows, cell, role) => {
    const floor = littleFloor(rows);
    await picked(floor, cell, role);
    expect([standing(floor), said]).toEqual([[[false, true]], []]);
  });

  it('has a lock picked in the midst of a fight be off the door on the table', async () => {
    const asked: HandOrderEvent[] = [];
    const unheard = handOrder$.subscribe((order) => asked.push(order));
    const floor = await floorInFight(['a=.', '...', '..G'], 'a', { role: 'rogue' });
    const hand = TestBed.inject(HandTurnService);
    TestBed.inject(AdventureFightService).draw = () => 0.99;
    const use = hand.turn()!.uses.find(({ key }) => key === 'action/plain/unlock')!;
    expect([use.isReady, standing(floor)]).toEqual([true, [[false, true]]]);
    hand.choose(use);
    unheard();
    const { run: _run, ...order } = asked.at(-1)!;
    await TestBed.inject(AdventureTurnService).obey(floor.run, order, PeerCursor.myCursor);
    expect([standing(floor), floor.doors[0].name]).toEqual([[[false, false]], '扉']);
  });
});
