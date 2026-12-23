import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { RulesLibraryService } from '@axe/application/adventure/rules-library.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readRulesKey, writeRulesKey } from '@axe/domain/adventure/rules-key';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { FoeSettlingComponent } from '@axe/features/dungeon-run/foe-settling/foe-settling.component';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('FoeSettlingComponent', () => {
  let fixture: ComponentFixture<FoeSettlingComponent>;
  let floor: LittleFloor;

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [FoeSettlingComponent], providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    floor = littleFloor(['a...#G.H'], { G: 'mage', H: 'ogre' });
    settle('medium+elvish+orc+giant');
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    const store = TestBed.inject(ObjectStore);
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  function settle(variant: string): void {
    const piece = floor.piece('G');
    piece.rulesKey = writeRulesKey({ ...readRulesKey(piece.rulesKey)!, variant } as Parameters<
      typeof writeRulesKey
    >[0]);
  }
  /** Has the rules be read that the rows are out of, and what is picked in each be written in it. */
  async function settled(): Promise<void> {
    const library = TestBed.inject(RulesLibraryService);
    const { edition } = readRulesKey(floor.piece('G').rulesKey)!;
    fixture.detectChanges();
    await Promise.all([library.shelf(edition), library.words(edition)]);
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }
  async function shown(letter = 'G'): Promise<void> {
    fixture = TestBed.createComponent(FoeSettlingComponent);
    fixture.componentInstance.pieceIdentifier.set(floor.piece(letter).identifier);
    await settled();
  }
  const pickers = () => [...fixture.nativeElement.querySelectorAll('select')] as HTMLSelectElement[];
  const picked = () => pickers().map((one) => one.options[one.selectedIndex]?.textContent?.trim());

  it('shows what is so of the foe, and again as that is changed', async () => {
    await shown();
    expect(picked()).toEqual(['中型', 'エルフ語', 'オーク語', '巨人語']);
    settle('small+orc');
    await settled();
    expect(picked()).toEqual(['小型', 'オーク語', 'なし', 'なし']);
  });

  it('asks for what is picked, with all the rest as it was', async () => {
    await shown();
    const ask = vi.spyOn(TestBed.inject(AdventureRunService), 'settle').mockReturnValue(undefined);
    const [, first] = pickers();
    first.value = [...first.options].find((one) => one.textContent?.trim() === 'ドワーフ語')!.value;
    first.dispatchEvent(new Event('change'));
    expect(ask.mock.calls).toEqual([[floor.piece('G'), 'medium+dwarvish+orc+giant']]);
  });

  it('has nothing to pick of a foe whose book leaves nothing open', async () => {
    await shown('H');
    expect(pickers()).toHaveLength(0);
  });

  it('lets nothing be picked while a fight is on', async () => {
    floor.run.fight = JSON.stringify({ id: 'x', order: [], round: 1 });
    await shown();
    expect(pickers().map(({ disabled }) => disabled)).toEqual([true, true, true, true]);
  });
});
