import { TestBed } from '@angular/core/testing';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { forgetWithheldTable, markSeatWithheld } from '@axe/domain/peer/withheld-table';
import {
  CONCEALED_LOCATION,
  holdsOnlyShell,
  knowsOfOutOfSight,
  outOfSightHolderOf,
  type SightSeat,
} from '@axe/domain/tabletop/board-switch/concealed-place';
import { BoardStash } from '@axe/domain/tabletop/board-switch/concealment';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { Terrain } from '@axe/domain/tabletop/terrain';

const MASTER: SightSeat = { userId: 'master', isGameMaster: true };
const OWNER: SightSeat = { userId: 'owner', isGameMaster: false };
const PLAYER: SightSeat = { userId: 'player', isGameMaster: false };
const NOBODY: SightSeat = { userId: '', isGameMaster: false };

describe('what is out of sight and who knows of it', () => {
  beforeEach(() => TestBed.configureTestingModule({}));

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function goblin(owner = ''): GameCharacter {
    const piece = GameCharacter.create('ゴブリン', 1, '');
    piece.owner = owner;
    piece.setLocation('table');
    return piece;
  }

  function wallOn(table: GameTable): Terrain {
    const wall = Terrain.create('隠し扉', 1, 1, 2, '', '');
    table.appendChild(wall);
    return wall;
  }

  function newTable(): GameTable {
    const table = new GameTable();
    table.initialize();
    return table;
  }

  it('finds nothing keeping a thing out of sight while it stands on the table', () => {
    const piece = goblin();

    expect(outOfSightHolderOf(piece)).toBeNull();
    expect(knowsOfOutOfSight(piece, PLAYER)).toBe(true);
  });

  it('keeps a piece put in the concealed place from every seat but the master’s and its owner’s', () => {
    const piece = goblin('owner');
    piece.setLocation(CONCEALED_LOCATION);

    expect(outOfSightHolderOf(piece)).toBe(piece);
    expect(knowsOfOutOfSight(piece, MASTER)).toBe(true);
    expect(knowsOfOutOfSight(piece, OWNER)).toBe(true);
    expect(knowsOfOutOfSight(piece, PLAYER)).toBe(false);
    expect(knowsOfOutOfSight(piece, NOBODY)).toBe(false);
  });

  it('keeps a piece nobody owns from every seat but the master’s, a seat with no user of its own included', () => {
    const piece = goblin();
    piece.setLocation(CONCEALED_LOCATION);

    expect(knowsOfOutOfSight(piece, NOBODY)).toBe(false);
    expect(knowsOfOutOfSight(piece, MASTER)).toBe(true);
  });

  it('keeps a row of a hidden piece’s sheet out of sight with the piece', () => {
    const piece = goblin('owner');
    const row = piece.detailDataElement!;
    piece.setLocation(CONCEALED_LOCATION);

    expect(outOfSightHolderOf(row)).toBe(piece);
    expect(knowsOfOutOfSight(row, PLAYER)).toBe(false);
    expect(knowsOfOutOfSight(row, OWNER)).toBe(true);
  });

  it('keeps a block moved into its table’s stash out of sight, and lets it back once it hangs under the table', () => {
    const table = newTable();
    const wall = wallOn(table);
    const stash = new BoardStash();
    stash.initialize();
    table.appendChild(stash);

    stash.appendChild(wall);
    expect(outOfSightHolderOf(wall)).toBe(wall);
    expect(knowsOfOutOfSight(wall, PLAYER)).toBe(false);
    expect(knowsOfOutOfSight(wall, MASTER)).toBe(true);

    table.appendChild(wall);
    expect(knowsOfOutOfSight(wall, PLAYER)).toBe(true);
  });

  it('keeps a card out of sight with the deck it lies in, for every seat but the deck’s or the card’s owner’s', () => {
    const deck = CardStack.create('山札');
    deck.setLocation('table');
    const card = Card.create('剣の1', '', '');
    deck.putOnTop(card);
    deck.setLocation(CONCEALED_LOCATION);

    expect(outOfSightHolderOf(card)).not.toBeNull();
    expect(knowsOfOutOfSight(card, PLAYER)).toBe(false);

    deck.owner = 'owner';
    expect(knowsOfOutOfSight(card, OWNER)).toBe(true);
    deck.owner = '';
    card.owner = 'owner';
    expect(knowsOfOutOfSight(card, OWNER)).toBe(true);
  });

  it('gives up on things held in a ring of each other rather than following them for ever', () => {
    const first: { parent?: unknown } = {};
    const second = { parent: first };
    first.parent = second;

    expect(outOfSightHolderOf(first)).toBeNull();
  });
});

describe('holdsOnlyShell', () => {
  afterEach(() => {
    forgetWithheldTable();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  /** A piece as a room server hands its shell: the name of its place, and nothing of what it is. */
  function shellOf(piece: GameCharacter): GameCharacter {
    piece.apply({
      aliasName: piece.aliasName,
      identifier: piece.identifier,
      majorVersion: 3,
      minorVersion: 0.25,
      syncData: { value: '', attributes: { location: { name: CONCEALED_LOCATION, x: 0, y: 0 } } },
    });
    return piece;
  }

  function piece(): GameCharacter {
    const made = new GameCharacter();
    made.initialize();
    return made;
  }

  it('finds the shell a room server hands a seat it keeps a thing out of sight from', () => {
    markSeatWithheld(true, 'room');
    expect(holdsOnlyShell(shellOf(piece()))).toBe(true);
  });

  it('finds no shell in a thing held whole, as one made here or handed over once brought back', () => {
    markSeatWithheld(true, 'room');
    const whole = piece();
    whole.setLocation(CONCEALED_LOCATION);
    expect(holdsOnlyShell(whole)).toBe(false);
    const handedBack = shellOf(piece());
    handedBack.apply({ ...whole.toContext(), identifier: handedBack.identifier });
    expect(holdsOnlyShell(handedBack)).toBe(false);
  });

  it('finds none where the table held here takes no shape a room server withholds', () => {
    expect(holdsOnlyShell(shellOf(piece()))).toBe(false);
  });
});
