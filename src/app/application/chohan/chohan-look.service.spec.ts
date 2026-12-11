import { TestBed } from '@angular/core/testing';
import { ChohanLookService } from '@axe/application/chohan/chohan-look.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChohanLookService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
  });

  it("wears the room's dressing until this browser chooses its own, the Japanese gambling den before the room chooses", () => {
    const looks = TestBed.inject(ChohanLookService);

    expect([looks.look(), looks.chosen()]).toEqual(['wa', null]);
    Config.instance.chohanLook = 'casino';
    TestBed.inject(ObjectChangeService).notifyChanged('Config');
    expect(looks.look()).toBe('casino');
  });

  it('keeps the dressing this browser chose, over the room’s, until it goes back to following the room', () => {
    Config.instance.chohanLook = 'pirate';
    const looks = TestBed.inject(ChohanLookService);
    looks.choose('neon');

    expect([looks.look(), localStorage.getItem(STORAGE_KEYS.chohanLook)]).toEqual(['neon', 'neon']);
    looks.choose(null);
    expect([looks.look(), localStorage.getItem(STORAGE_KEYS.chohanLook)]).toEqual(['pirate', null]);
  });

  it('reads the dressing this browser chose before, and nothing it does not know', () => {
    localStorage.setItem(STORAGE_KEYS.chohanLook, 'starship');
    expect(TestBed.inject(ChohanLookService).look()).toBe('starship');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    localStorage.setItem(STORAGE_KEYS.chohanLook, 'moon-base');
    expect(TestBed.inject(ChohanLookService).chosen()).toBeNull();
  });

  it("lets only the game master choose the room's dressing", () => {
    const looks = TestBed.inject(ChohanLookService);

    expect(looks.chooseForRoom('court')).toBe(false);
    expect(Config.instance.chohanLook).toBe('wa');
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    expect(looks.chooseForRoom('court')).toBe(true);
    expect(Config.instance.chohanLook).toBe('court');
  });
});
