import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OwnHeroesService } from '@axe/application/adventure/own-heroes.service';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ADVENTURE_PROVIDERS, guestOf } from '@axe/testing/adventure-room';

describe('OwnHeroesService', () => {
  let heroes: OwnHeroesService;
  let store: ObjectStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    store = TestBed.inject(ObjectStore);
    heroes = TestBed.inject(OwnHeroesService);
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** Lets the changes just made be told of, which is at the end of the turn. */
  const told = () => new Promise((done) => setTimeout(done));
  const names = () => heroes.all().map(({ name }) => name);

  it('names those of the room this seat may bring, its own first and the rest by their names', async () => {
    const [ten, , mine] = ['Knight 10', 'Knight 2', 'Zed'].map((name) => guestOf(name));
    mine.owner = 'me';
    expect(names()).toEqual(['Zed', 'Knight 2', 'Knight 10']);

    mine.setLocation('common');
    ten.setLocation('graveyard');
    await told();
    expect(names()).toEqual(['Zed', 'Knight 2']);
    expect([heroes.find(mine.identifier), heroes.find(ten.identifier), heroes.find('gone')]).toEqual([
      mine,
      null,
      null,
    ]);
  });

  it('keeps from a player what the master hides, and what another seat holds from everybody', async () => {
    const [hidden, veiled, held] = ['隠し子', '影', '預かり'].map((name) => guestOf(name));
    hidden.hideInventory = true;
    veiled.hideName = true;
    const other = new PeerCursor('other');
    other.peerId = 'other-peer';
    other.userId = 'other';
    other.initialize();
    held.setLocation('other-peer');
    expect(names()).toEqual([]);

    PeerCursor.myCursor.role = PeerRole.GameMaster;
    await told();
    expect(new Set(names())).toEqual(new Set(['影', '隠し子']));
  });

  it('finds one who has come since it was first asked for', async () => {
    const isFound = computed(() => heroes.find('late') !== null);
    expect(isFound()).toBe(false);
    const late = new GameCharacter('late');
    late.initialize();
    await told();
    expect(isFound()).toBe(true);
    late.destroy();
    await told();
    expect(isFound()).toBe(false);
  });

  it('follows the sheet of one as it changes, what it goes by guessed at until it is on an adventure', async () => {
    const guest = guestOf('勇者');
    const standing = computed(() => heroes.standing(guest));
    expect(standing()).toMatchObject({ hp: 17, isReady: true });
    expect(standing().sheet.numbers).toMatchObject({ hp: 20, ac: 16, initiative: 4 });

    const [hp, ac] = ['HP', 'AC'].map((name) => guest.detailDataElement!.getFirstElementByName(name)!);
    hp.currentValue = -5;
    ac.value = 19;
    await told();
    expect([standing().hp, standing().sheet.numbers.ac]).toEqual([0, 19]);

    guest.rulesKey = '5.2.1/@own';
    await told();
    expect([standing().isReady, standing().sheet.numbers.ac, standing().sheet.arms]).toEqual([false, 10, []]);
    guest.rulesKey = '';
    hp.destroy();
    await told();
    expect(standing()).toMatchObject({ hp: 0, isReady: false });
  });

  it('changes what one goes by as no step to take back, and nothing of one this seat may not handle', () => {
    const unwatched = vi.spyOn(GameObject, 'unwatched');
    const guest = guestOf('勇者');
    const write = (piece: GameCharacter) => heroes.change(piece, () => (piece.rulesOwn = '{"blows":2}'));
    write(guest);
    expect([guest.rulesOwn, unwatched.mock.calls.length]).toEqual(['{"blows":2}', 1]);

    PeerCursor.myCursor.role = PeerRole.Guest;
    const other = guestOf('他人');
    write(other);
    expect(other.rulesOwn).toBe('');
    unwatched.mockRestore();
  });
});
