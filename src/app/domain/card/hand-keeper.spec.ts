import { ObjectStore } from '@axe/core/sync/object-store';
import { Card, CardState } from '@axe/domain/card/card';
import { characterHolding, isKeptBy, keeperOfHolder, keeperOfLocation } from '@axe/domain/card/hand-keeper';
import { characterHolderOf, handLocationOf } from '@axe/domain/card/hand-location';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

describe('who keeps a hand', () => {
  const made: { destroy(): void }[] = [];

  function piece(identifier: string, owner: string): GameCharacter {
    const character = new GameCharacter(identifier);
    character.initialize();
    character.owner = owner;
    made.push(character);
    return character;
  }

  afterEach(() => {
    for (const each of made.splice(0)) each.destroy();
    ObjectStore.instance.clearDeleteHistory();
  });

  it('is the seat itself for a seat’s hand, and nobody off the hands', () => {
    expect(keeperOfHolder('u1')).toBe('u1');
    expect(keeperOfLocation(handLocationOf('u1'))).toBe('u1');
    expect(keeperOfLocation('table')).toBe('');
  });

  it('is whoever owns the character for a character’s hand, and nobody for one nobody owns or one not here', () => {
    const owned = piece('piece-owned', 'u1');
    const npc = piece('piece-npc', '');

    expect(characterHolding(characterHolderOf(owned.identifier))).toBe(owned);
    expect(keeperOfHolder(characterHolderOf(owned.identifier))).toBe('u1');
    expect(keeperOfHolder(characterHolderOf(npc.identifier))).toBe('');
    expect(keeperOfHolder(characterHolderOf('piece-gone'))).toBe('');
    expect(characterHolding('u1')).toBeNull();
  });

  it('follows the character changing hands', () => {
    const owned = piece('piece-owned', 'u1');
    const location = handLocationOf(characterHolderOf(owned.identifier));
    expect(isKeptBy(location, 'u1')).toBe(true);

    owned.owner = 'u2';

    expect([isKeptBy(location, 'u1'), isKeptBy(location, 'u2')]).toEqual([false, true]);
  });

  it('is never a user going by the mark of a character’s hand, nor an empty user', () => {
    const owned = piece('piece-owned', 'u1');
    const holder = characterHolderOf(owned.identifier);

    expect(isKeptBy(handLocationOf(holder), holder)).toBe(false);
    expect(isKeptBy(handLocationOf(holder), '')).toBe(false);
    expect(isKeptBy(handLocationOf('u1'), '')).toBe(false);
  });

  describe('as a card shows it to this seat', () => {
    let saved: PeerCursor;

    beforeEach(() => {
      saved = PeerCursor.myCursor;
      PeerCursor.myCursor = null!;
      PeerCursor.createMyCursor();
      made.push(PeerCursor.myCursor);
    });

    afterEach(() => {
      PeerCursor.myCursor = saved;
    });

    function heldBy(holder: string): Card {
      const card = Card.create('切り札', 'front.png', 'back.png');
      card.toHand(holder);
      made.push(card);
      return card;
    }

    it('shows the front of a card face down in the hand of a piece this seat owns, and of none it does not', () => {
      PeerCursor.myCursor.userId = 'me';
      const mine = heldBy(characterHolderOf(piece('piece-mine', 'me').identifier));
      const theirs = heldBy(characterHolderOf(piece('piece-theirs', 'other').identifier));

      expect([mine.state, mine.isVisible, mine.isKeptByMe, mine.isInMyHand]).toEqual([
        CardState.BACK,
        true,
        true,
        false,
      ]);
      expect([theirs.isVisible, theirs.isKeptByMe]).toEqual([false, false]);
    });

    it('shows nothing of a character’s hand to a seat going by that character’s mark', () => {
      const npc = piece('piece-npc', '');
      PeerCursor.myCursor.userId = characterHolderOf(npc.identifier);
      const held = heldBy(characterHolderOf(npc.identifier));

      expect([held.isVisible, held.isKeptByMe, held.isInMyHand]).toEqual([false, false, false]);
    });
  });
});
