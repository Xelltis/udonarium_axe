import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HeldPlacesService } from '@axe/application/tabletop/held-places.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('HeldPlacesService', () => {
  let held: HeldPlacesService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: TEST_PROVIDERS });
    held = TestBed.inject(HeldPlacesService);
  });

  afterEach(() => {
    const store = ObjectStore.instance;
    store.getObjects().forEach((object) => store.delete(object, false));
    store.clearDeleteHistory();
  });

  function pieceAt(x: number, y: number): GameCharacter {
    const piece = GameCharacter.create('PC', 1, '');
    piece.location = { ...piece.location, x, y };
    return piece;
  }

  function moveTo(piece: GameCharacter, x: number, y: number): void {
    piece.location = { ...piece.location, x, y };
  }

  it('reads a piece nobody holds where it stands', () => {
    const piece = pieceAt(100, 100);

    expect(held.asSeen(piece)).toBe(piece);
  });

  it('reads a held piece where it stood as it was taken up, until it is let go', () => {
    const piece = pieceAt(100, 100);
    held.hold(piece);
    moveTo(piece, 300, 200);

    expect(held.asSeen(piece).location).toEqual(expect.objectContaining({ x: 100, y: 100 }));

    held.letGo(piece.identifier);

    expect(held.asSeen(piece)).toBe(piece);
  });

  it('keeps the first place a piece is held to, however often it is held again', () => {
    const piece = pieceAt(100, 100);
    held.hold(piece);
    moveTo(piece, 300, 200);
    held.hold(piece);

    expect(held.asSeen(piece).location).toEqual(expect.objectContaining({ x: 100, y: 100 }));
  });

  it('hands back the same stand-in for as long as a piece is held', () => {
    const piece = pieceAt(100, 100);
    held.hold(piece);
    const first = held.asSeen(piece);
    moveTo(piece, 300, 200);

    expect(held.asSeen(piece)).toBe(first);
  });

  it('holds just the pieces it is given, each where it was first held, and lets the others go', () => {
    const kept = pieceAt(100, 100);
    const dropped = pieceAt(200, 200);
    const taken = pieceAt(300, 300);
    held.holdOnly([kept, dropped]);
    moveTo(kept, 150, 150);
    moveTo(taken, 350, 350);

    held.holdOnly([kept, taken]);

    expect(held.asSeen(kept).location).toEqual(expect.objectContaining({ x: 100, y: 100 }));
    expect(held.asSeen(taken).location).toEqual(expect.objectContaining({ x: 350, y: 350 }));
    expect(held.asSeen(dropped)).toBe(dropped);
  });

  it('has what reads a piece through it read again as the piece is let go of, and not as it is taken up', () => {
    const piece = pieceAt(100, 100);
    let reads = 0;
    const seenAt = computed(() => {
      reads++;
      return held.asSeen(piece).location.x;
    });
    seenAt();

    held.hold(piece);
    moveTo(piece, 300, 200);
    expect(seenAt()).toBe(100);
    expect(reads).toBe(1);

    held.letGo(piece.identifier);
    expect(seenAt()).toBe(300);
    expect(reads).toBe(2);
  });

  it('has what reads a piece through it read again as one held by another hand is let go of', () => {
    const piece = pieceAt(100, 100);
    held.holdOnly([piece]);
    let reads = 0;
    const seenAt = computed(() => {
      reads++;
      return held.asSeen(piece).location.x;
    });
    seenAt();
    moveTo(piece, 300, 200);

    held.holdOnly([piece]);
    expect(seenAt()).toBe(100);

    held.holdOnly([]);
    expect(seenAt()).toBe(300);
    expect(reads).toBe(2);
  });

  it('tells whoever follows it only when what is held changes', () => {
    const piece = pieceAt(100, 100);
    held.hold(piece);
    const before = held.held();

    held.hold(piece);
    held.holdOnly([piece]);
    held.letGo('nobody');

    expect(held.held()).toBe(before);
  });
});
