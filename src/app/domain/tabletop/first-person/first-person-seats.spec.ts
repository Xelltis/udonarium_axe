import { GRAVEYARD_LOCATION, isControllableByUser } from '@axe/domain/character/character-control';
import { GameCharacter } from '@axe/domain/character/game-character';
import { firstPersonSeats } from '@axe/domain/tabletop/first-person/first-person-seats';

describe('firstPersonSeats', () => {
  function pieceNamed(name: string, owner = ''): GameCharacter {
    const character = GameCharacter.create(name, 1, '');
    character.location = { name: 'table', x: 0, y: 0 };
    character.owner = owner;
    return character;
  }

  const anyPiece = () => true;
  /** The pieces a seat going by `me` takes up, where the room keeps it from none of them. */
  const takenUpByMe = (piece: GameCharacter) => isControllableByUser(piece, 'me');

  it('offers the pieces this seat may work', () => {
    const mine = pieceNamed('わたし', 'me');
    const theirs = pieceNamed('よそ', 'someone-else');

    expect(firstPersonSeats([mine, theirs], takenUpByMe, anyPiece)).toEqual([
      { identifier: mine.identifier, name: 'わたし' },
    ]);
  });

  it('offers a piece of somebody else in a party that names this seat among its players', () => {
    const theirs = pieceNamed('隊長', 'someone-else');
    theirs.partyIdentifier = 'explorers';
    const elsewhere = pieceNamed('よそ', 'someone-else');
    elsewhere.partyIdentifier = 'others';

    expect(firstPersonSeats([theirs, elsewhere], takenUpByMe, anyPiece, new Set(['explorers']))).toEqual([
      { identifier: theirs.identifier, name: '隊長' },
    ]);
    theirs.location = { name: GRAVEYARD_LOCATION, x: 0, y: 0 };
    expect(firstPersonSeats([theirs], takenUpByMe, anyPiece, new Set(['explorers']))).toEqual([]);
  });

  it('counts a piece nobody has claimed as one this seat may work', () => {
    const loose = pieceNamed('野良');

    expect(firstPersonSeats([loose], takenUpByMe, anyPiece)).toHaveLength(1);
  });

  it('leaves out a piece that cannot be looked out of', () => {
    const mine = pieceNamed('わたし', 'me');

    expect(firstPersonSeats([mine], takenUpByMe, () => false)).toEqual([]);
  });

  it('leaves out a piece that has gone to the graveyard', () => {
    const buried = pieceNamed('とむらい', 'me');
    buried.location.name = GRAVEYARD_LOCATION;

    expect(firstPersonSeats([buried], takenUpByMe, anyPiece)).toEqual([]);
  });
});
