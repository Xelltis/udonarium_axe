import { TestBed } from '@angular/core/testing';
import { PartyService } from '@axe/application/party/party.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Party } from '@axe/domain/party/party';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('the parties a room keeps, and who stands with whom', () => {
  let service: PartyService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(PartyService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function made(name: string): Party {
    return service.create(name);
  }

  it('stands nobody with anybody to begin with', () => {
    const heroes = made('英雄');
    const villagers = made('村人');

    expect(service.standsWith(heroes, villagers.identifier)).toBe(false);
  });

  it('stands two together from either side of it', () => {
    const heroes = made('英雄');
    const villagers = made('村人');

    service.stand(heroes, villagers.identifier, true);

    expect(service.standsWith(heroes, villagers.identifier)).toBe(true);
    expect(service.standsWith(villagers, heroes.identifier)).toBe(true);
  });

  it('breaks it from either side, leaving no half of it written', () => {
    const heroes = made('英雄');
    const villagers = made('村人');
    service.stand(heroes, villagers.identifier, true);

    service.stand(villagers, heroes.identifier, false);

    expect(service.standsWith(heroes, villagers.identifier)).toBe(false);
    expect(heroes.allies).toBe('');
    expect(villagers.allies).toBe('');
  });

  it('stands nobody with themselves', () => {
    const heroes = made('英雄');

    service.stand(heroes, heroes.identifier, true);

    expect(heroes.allies).toBe('');
    expect(service.standsWith(heroes, heroes.identifier)).toBe(false);
  });

  it('takes a deleted party out of the lists that named it', () => {
    const heroes = made('英雄');
    const villagers = made('村人');
    service.stand(heroes, villagers.identifier, true);

    service.remove(villagers);

    expect(heroes.allies).toBe('');
  });

  it('sets out every member but those the master has put out of sight, on the table or put away', () => {
    const heroes = made('英雄');
    const member = (name: string, place: string): GameCharacter => {
      const character = GameCharacter.create(name, 1, '');
      character.partyIdentifier = heroes.identifier;
      character.setLocation(place);
      return character;
    };
    const here = member('花子', 'table');
    const away = member('太郎', 'graveyard');
    member('次郎', CONCEALED_LOCATION);

    expect(service.membersToSetOut(heroes.identifier)).toEqual([here, away]);
  });

  it('puts a party on a side of the battle stage for the game master alone', () => {
    const heroes = made('英雄');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;

    expect(service.setBattleSide(heroes, 'left')).toBe(false);
    expect(heroes.battleSide).toBe('');

    PeerCursor.myCursor.role = PeerRole.GameMaster;
    expect(service.setBattleSide(heroes, 'left')).toBe(true);
    expect(heroes.battleSide).toBe('left');
    expect(service.setBattleSide(heroes, null)).toBe(true);
    expect(heroes.battleSide).toBe('');
    PeerCursor.myCursor = null!;
  });
});
