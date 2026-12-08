import { TestBed } from '@angular/core/testing';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { Network } from '@axe/core/network/network';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { keepPlayersToOwnPieces, pieceHeldBy, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';

function setMe(userId: string, role: PeerRole) {
  PeerCursor.myCursor = { userId, role, isGameMaster: role === PeerRole.GameMaster } as PeerCursor;
}

describe('DisclosureService', () => {
  let service: DisclosureService;
  const original = PeerCursor.myCursor;

  beforeEach(() => {
    service = TestBed.inject(DisclosureService);
  });

  afterEach(() => {
    PeerCursor.myCursor = original;
    vi.restoreAllMocks();
  });

  it('lets the GM view and edit anything', () => {
    setMe('gm', PeerRole.GameMaster);
    expect(service.canView({ disclosureMode: 'gm', disclosureUserIds: [] })).toBe(true);
    expect(service.canEdit({})).toBe(true);
  });

  it('hides gm-only objects from players but shows public ones', () => {
    setMe('p1', PeerRole.Player);
    expect(service.canView({ disclosureMode: 'gm', disclosureUserIds: [] })).toBe(false);
    expect(service.canView({ disclosureMode: '', disclosureUserIds: [] })).toBe(true);
    expect(service.canView({ disclosureMode: 'selected', disclosureUserIds: ['p1'] })).toBe(true);
    expect(service.canView({ disclosureMode: 'selected', disclosureUserIds: ['p2'] })).toBe(false);
  });

  it('lets the owner view and edit their own object', () => {
    setMe('p1', PeerRole.Player);
    expect(service.canView({ disclosureMode: 'gm', disclosureUserIds: [], owner: 'p1' })).toBe(true);
    expect(service.canEdit({ owner: 'p1' })).toBe(true);
    expect(service.canEdit({ owner: 'p2' })).toBe(false);
    expect(service.canEdit({})).toBe(false);
  });

  const shown = { disclosureMode: 'all', disclosureUserIds: [] };

  it('lets nobody, the GM included, set the owner of a die a seat sealed, but a die only kept', () => {
    setMe('gm', PeerRole.GameMaster);
    const die = new DiceSymbol();
    die.owner = 'p1';
    expect(service.canSetOwner(die)).toBe(true);

    die.sealed = true;
    expect(service.canSetOwner(die)).toBe(false);
  });

  it('lets a player set the owner of an unowned object but not an owned one', () => {
    setMe('p1', PeerRole.Player);
    expect(service.canSetOwner(shown)).toBe(true);
    expect(service.canSetOwner({ ...shown, owner: '' })).toBe(true);
    expect(service.canSetOwner({ ...shown, owner: 'p1' })).toBe(true);
    expect(service.canSetOwner({ ...shown, owner: 'p2' })).toBe(false);
  });

  it('does not let a player take an unowned note a room server keeps for the game master, but anything else', () => {
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
    setMe('p1', PeerRole.Player);
    const note = TextNote.create('メモ', '本文');
    note.disclosureMode = 'gm';
    try {
      expect(service.canSetOwner(note)).toBe(false);
      expect(service.canSetOwner({ disclosureMode: 'gm', disclosureUserIds: [], owner: '' })).toBe(true);
    } finally {
      note.destroy();
    }
  });

  it('keeps a card in a deck from a player on a room server, its owner seeing the face, and leaves it to the game master', () => {
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
    const stack = CardStack.create('デッキ');
    const card = Card.create('剣の2', 'front.png', 'back.png');
    stack.putOnBottom(card);
    try {
      setMe('p1', PeerRole.Player);
      expect(service.canSetOwner(card)).toBe(false);

      setMe('gm', PeerRole.GameMaster);
      expect(service.canSetOwner(card)).toBe(true);

      vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue(null);
      setMe('p1', PeerRole.Player);
      expect(service.canSetOwner(card)).toBe(true);
    } finally {
      stack.destroy();
    }
  });

  it('lets a player among peers take an unowned object kept for the game master, as before', () => {
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue(null);
    setMe('p1', PeerRole.Player);
    expect(service.canSetOwner({ disclosureMode: 'gm', disclosureUserIds: [], owner: '' })).toBe(true);
  });

  it('lets a guest left owning an object change neither who sees it nor who owns it', () => {
    setMe('g1', PeerRole.Guest);
    const owned = { disclosureMode: 'all', disclosureUserIds: [], owner: 'g1' };
    expect(service.canEdit(owned)).toBe(false);
    expect(service.canSetOwner(owned)).toBe(false);
  });

  it('does not let a guest set the owner of an unowned object', () => {
    setMe('g1', PeerRole.Guest);
    expect(service.canSetOwner(shown)).toBe(false);
  });

  it('requires an identity to claim an unowned object', () => {
    setMe('', PeerRole.Player);
    expect(service.canSetOwner(shown)).toBe(false);
  });

  it('lets the GM set the owner of any object', () => {
    setMe('gm', PeerRole.GameMaster);
    expect(service.canSetOwner({ ...shown, disclosureMode: 'gm' })).toBe(true);
    expect(service.canSetOwner({ ...shown, owner: 'p2' })).toBe(true);
  });

  describe('a piece, where the room may keep a player to their own pieces', () => {
    const made: { destroy(): void }[] = [];

    afterEach(() => {
      keepPlayersToOwnPieces(false);
      for (const object of made.splice(0)) object.destroy();
    });

    /** One piece of each standing to a player going by `p1`: own, everyone's, the game master's and another's. */
    function pieces(): GameCharacter[] {
      const held = [pieceHeldBy('p1'), pieceHeldBy(''), pieceHeldBy(''), pieceHeldBy('p2')];
      held[2].isNpc = true;
      made.push(...held);
      return held;
    }

    it('lets a player kept to them take only one everyone may use, for themselves alone, and hand on their own', () => {
      made.push(sitAsPlayerInRoom('p1'));
      keepPlayersToOwnPieces(true);
      const [own, everyones, masters, theirs] = pieces();

      expect([own, everyones, masters, theirs].map((piece) => service.canSetOwner(piece))).toEqual([
        true,
        true,
        false,
        false,
      ]);
      expect(['p1', 'p2', ''].map((to) => service.canSetOwnerTo(own, to))).toEqual([true, true, true]);
      expect(['p1', 'p2', ''].map((to) => service.canSetOwnerTo(everyones, to))).toEqual([true, false, false]);
      expect(['p1', ''].map((to) => service.canSetOwnerTo(masters, to))).toEqual([false, false]);
    });

    it('lets a player take any piece nobody holds and hand it to anybody, as before, where the room keeps nobody back', () => {
      made.push(sitAsPlayerInRoom('p1'));
      const [own, everyones, masters, theirs] = pieces();

      expect([own, everyones, masters, theirs].map((piece) => service.canSetOwner(piece))).toEqual([
        true,
        true,
        true,
        false,
      ]);
      expect(['p1', 'p2', ''].map((to) => service.canSetOwnerTo(masters, to))).toEqual([true, true, true]);
    });
  });
});
