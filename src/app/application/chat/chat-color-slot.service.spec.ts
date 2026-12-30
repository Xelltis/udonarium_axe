import { TestBed } from '@angular/core/testing';
import { ChatColorSlotService } from '@axe/application/chat/chat-color-slot.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatColorSlotService', () => {
  let slots: ChatColorSlotService;
  let hero: GameCharacter;
  let goblin: GameCharacter;

  const all = () => [hero, goblin, PeerCursor.myCursor].map((speaker) => slots.of(speaker));

  beforeEach(() => {
    PeerCursor.createMyCursor();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    slots = TestBed.inject(ChatColorSlotService);
    [hero, goblin] = ['勇者', 'ゴブリン'].map((name) => GameCharacter.create(name, 1, ''));
  });

  afterEach(() => [hero, goblin].forEach((piece) => piece.destroy()));

  it('has each speaker speak in a colour of its own choosing, and the rest go on in theirs', () => {
    expect(all()).toEqual([0, 0, 0]);
    slots.choose(goblin, 1);
    expect(all()).toEqual([0, 1, 0]);
    slots.choose(hero, 2);
    slots.choose(PeerCursor.myCursor, 1);

    expect(all()).toEqual([2, 1, 1]);
  });

  it('keeps that of a piece on the piece, and that of this seat in this browser', () => {
    slots.choose(goblin, 2);
    slots.choose(PeerCursor.myCursor, 1);

    expect(goblin.chatColorSlot).toBe(2);
    TestBed.tick();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    expect(TestBed.inject(ChatColorSlotService).of(PeerCursor.myCursor)).toBe(1);
  });

  it('leaves a piece as it is for a guest, whose lines go in colours of their own whoever they are said as', () => {
    goblin.chatColorSlot = 2;
    PeerCursor.myCursor.role = PeerRole.Guest;

    slots.choose(goblin, 1);

    expect([goblin.chatColorSlot, slots.of(goblin), slots.of(hero)]).toEqual([2, 1, 1]);
  });

  it('takes a slot there is none of as one there is', () => {
    goblin.chatColorSlot = 7;
    expect(slots.of(goblin)).toBe(0);
    slots.choose(hero, 9);
    expect(hero.chatColorSlot).toBe(2);
  });
});
