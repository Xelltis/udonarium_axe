import { TestBed } from '@angular/core/testing';
import { SHELF_HANDS, type ShelfHands } from '@axe/application/shelf/shelf-hands';
import { ShelfMenuService } from '@axe/application/shelf/shelf-menu.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { TableRuler } from '@axe/domain/tabletop/table-ruler';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ShelfMenuService', () => {
  const keep = vi.fn<ShelfHands['keep']>();
  const hands = { keep } as unknown as ShelfHands;

  afterEach(() => {
    keep.mockReset();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function menuWith(provided: (() => Promise<ShelfHands>) | null): ShelfMenuService {
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: SHELF_HANDS, useValue: provided }],
    });
    return TestBed.inject(ShelfMenuService);
  }

  it('offers to put a thing on the shelf, marked with it so that only who may handle it is offered', async () => {
    const menu = menuWith(async () => hands);
    const mina = GameCharacter.create('ミナ', 1, '');
    const [entry] = menu.entriesFor([mina]);

    expect(entry).toMatchObject({ name: '棚に入れる', writes: mina });
    entry.action!();
    await vi.waitFor(() => expect(keep).toHaveBeenCalledWith([mina]));
  });

  it('offers to put several there at once, those of a kind it takes', () => {
    const menu = menuWith(async () => hands);
    const things = [GameCharacter.create('ミナ', 1, ''), new TableRuler(), TextNote.create('覚え', '', 5, 4, 3)];

    expect(menu.entriesFor(things).map(({ name }) => name)).toEqual(['2点を棚に入れる']);
    expect(menu.entriesFor([things[1]])).toEqual([]);
  });

  it('offers nothing where there is no shelf', () => {
    expect(menuWith(null).entriesFor([GameCharacter.create('ミナ', 1, '')])).toEqual([]);
  });
});
