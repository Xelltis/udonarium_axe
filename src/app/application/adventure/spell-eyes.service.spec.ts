import { TestBed } from '@angular/core/testing';
import { SpellEyesService } from '@axe/application/adventure/spell-eyes.service';
import { StrayEyesService } from '@axe/application/tabletop/stray-eyes.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { StandingSpell } from '@axe/domain/rules5e/battle';
import type { StrayEye } from '@axe/domain/tabletop/vision-scene/stray-eyes';
import { ADVENTURE_PROVIDERS, littleFloor } from '@axe/testing/adventure-room';

describe('SpellEyesService', () => {
  let store: ObjectStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  it('has the table seen by the eyes the spells of the party left, and by none a foe did, till the spell is over', async () => {
    const put = vi.spyOn(TestBed.inject(StrayEyesService), 'put');
    const floor = littleFloor(['a...G', '.....']);
    const eyeOf = (letter: string, centre: number, spell: string): StandingSpell =>
      ({ spell, from: floor.piece(letter).sceneKey, centre, eye: { dark: 30 } }) as unknown as StandingSpell;
    floor.run.standing = JSON.stringify([eyeOf('a', 7, 'arcane-eye'), eyeOf('G', 3, 'arcane-eye')]);
    TestBed.inject(SpellEyesService);
    TestBed.tick();
    const seen = (): readonly StrayEye[] => put.mock.calls.at(-1)![0];
    expect(seen()).toEqual([
      { id: 'arcane-eye', of: floor.piece('a').identifier, x: 2.5 * 50, y: 1.5 * 50, darkPx: 300 },
    ]);
    floor.run.standing = '';
    await vi.waitFor(() => {
      TestBed.tick();
      expect(seen()).toEqual([]);
    });
  });
});
