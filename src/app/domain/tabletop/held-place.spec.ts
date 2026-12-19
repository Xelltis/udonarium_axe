import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { heldPlaceOf, standingAt } from '@axe/domain/tabletop/held-place';

describe('held-place', () => {
  let piece: GameCharacter;

  beforeEach(() => {
    piece = GameCharacter.create('PC', 1, '');
    piece.location = { ...piece.location, x: 100, y: 150 };
    piece.posZ = 20;
  });

  afterEach(() => {
    const store = ObjectStore.instance;
    store.getObjects().forEach((object) => store.delete(object, false));
    store.clearDeleteHistory();
  });

  it('takes down where a piece stands and how high', () => {
    expect(heldPlaceOf(piece)).toEqual({ x: 100, y: 150, posZ: 20 });
  });

  it('reads a piece where it stood, whatever has become of it since', () => {
    const place = heldPlaceOf(piece);
    piece.location = { ...piece.location, x: 400, y: 300 };
    piece.posZ = 0;
    piece.name = 'Renamed';

    const seen = standingAt(piece, place);

    expect(seen.location).toEqual(expect.objectContaining({ name: piece.location.name, x: 100, y: 150 }));
    expect(seen.posZ).toBe(20);
    expect(seen.name).toBe('Renamed');
    expect(seen.identifier).toBe(piece.identifier);
    expect(seen).toBeInstanceOf(GameCharacter);
  });

  it('leaves the piece itself where it is', () => {
    const place = heldPlaceOf(piece);
    piece.location = { ...piece.location, x: 400, y: 300 };

    standingAt(piece, place);

    expect(piece.location).toEqual(expect.objectContaining({ x: 400, y: 300 }));
    expect(piece.posZ).toBe(20);
  });
});
