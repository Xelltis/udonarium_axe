import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { PiecePartsService } from '@axe/application/tabletop/piece-parts.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { type ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { lifeElementOf } from '@axe/domain/character/part-sheet';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { PartSetupPanelComponent } from '@axe/features/character/part-setup/part-setup-panel.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('PartSetupPanelComponent', () => {
  let fixture: ComponentFixture<PartSetupPanelComponent>;
  let body: GameCharacter;
  let parts: PiecePartsService;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [PartSetupPanelComponent], providers: [...TEST_PROVIDERS] });
    const table = new GameTable();
    table.gridSize = 50;
    table.initialize();
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    parts = TestBed.inject(PiecePartsService);
    body = GameCharacter.create('竜', 3, 'dragon.webp');
    Object.assign(body, { owner: 'keeper', partyIdentifier: 'foes', isNpc: true, disclosureMode: 'gm' });
    body.location = { name: 'table', x: 300, y: 200 };
    fixture = TestBed.createComponent(PartSetupPanelComponent);
    fixture.componentInstance.bodyIdentifier.set(body.identifier);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  const all = <E extends HTMLElement>(testId: string) => [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll<E>(`[data-testid="${testId}"]`),
  ];
  const type = (testId: string, value: string, at = 0) => {
    const box = all<HTMLInputElement>(testId)[at];
    box.value = value;
    box.dispatchEvent(new Event(testId === 'part-setup-line' ? 'input' : 'change'));
    fixture.detectChanges();
  };
  const press = (testId: string, at = 0) => {
    all(testId)[at].click();
    fixture.detectChanges();
  };
  const names = () => parts.partsOf(body).map((part) => part.name);
  const livesOf = (part: GameCharacter) => {
    const life = lifeElementOf(part);
    return life && [life.name, Number(life.currentValue), Number(life.value)];
  };
  const settled = async (ready: () => void) =>
    vi.waitFor(() => {
      fixture.detectChanges();
      ready();
    });

  it('makes every part a line names, on the body and like it, and clears the line for more', async () => {
    type('part-setup-line', '頭30 右腕15/20 尾');
    press('part-setup-add');

    expect(names()).toEqual(['頭', '右腕', '尾']);
    const made = parts.partsOf(body);
    expect(made.map(livesOf)).toEqual([['HP', 30, 30], ['HP', 15, 20], null]);
    for (const part of made) {
      expect(part).toMatchObject({ owner: 'keeper', partyIdentifier: 'foes', isNpc: true, disclosureMode: 'gm' });
      expect([part.size, part.shownImageIdentifier]).toEqual([3, 'dragon.webp']);
      expect(part.location).toMatchObject({ name: 'table', x: 300, y: 200 });
    }
    expect(all<HTMLInputElement>('part-setup-line')[0].value).toBe('');
    await settled(() => expect(all('part-setup-row')).toHaveLength(3));

    type('part-setup-line', '翼10');
    press('part-setup-add');
    expect(names()).toEqual(['頭', '右腕', '尾', '翼']);
  });

  it('writes the names pressed after what is in the line, one at a time or a whole creature at once', () => {
    type('part-setup-line', '頭30');
    press('part-setup-word-tail');
    const line = all<HTMLInputElement>('part-setup-line')[0];
    expect(line.value).toBe('頭30 尾');

    type('part-setup-line', '');
    press('part-setup-set-humanoid');
    expect(line.value).toBe('頭 胴 右腕 左腕 脚');
    expect(names()).toEqual([]);
  });

  it('renames a part and writes what it lives by where it stands listed, putting back what cannot be read', async () => {
    type('part-setup-line', '頭30 尾');
    press('part-setup-add');
    await settled(() => expect(all('part-setup-row')).toHaveLength(2));
    const [head, tail] = parts.partsOf(body);

    type('part-setup-name', ' 右の頭 ');
    type('part-setup-now', '12');
    type('part-setup-max', '40');
    type('part-setup-max', '8', 1);
    expect([head.name, livesOf(head), livesOf(tail)]).toEqual(['右の頭', ['HP', 12, 40], ['HP', 8, 8]]);

    await settled(() => expect(all<HTMLInputElement>('part-setup-now')[0].value).toBe('12'));
    type('part-setup-now', '');
    type('part-setup-name', '  ');
    expect(all<HTMLInputElement>('part-setup-now')[0].value).toBe('12');
    expect(head.name).toBe('右の頭');
  });

  it('takes a part off, moves one, and deletes one once asked, from its row', async () => {
    vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);
    const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
    const choose = (at: number, entry: string) => {
      press('part-setup-more', at);
      const actions = open.mock.lastCall![1] as ContextMenuAction[];
      return actions.find((one) => one.name === entry)!;
    };
    type('part-setup-line', '頭 腕 尾');
    press('part-setup-add');
    await settled(() => expect(all('part-setup-row')).toHaveLength(3));

    expect(choose(0, '1つ上へ').enabled).toBe(false);
    choose(2, '1つ上へ').action!();
    expect(names()).toEqual(['頭', '尾', '腕']);
    await settled(() => expect(all<HTMLInputElement>('part-setup-name')[1].value).toBe('尾'));

    press('part-setup-take-off', 1);
    expect(names()).toEqual(['頭', '腕']);
    await settled(() => expect(all('part-setup-row')).toHaveLength(2));

    choose(1, '消す').action!();
    await vi.waitFor(() => expect(names()).toEqual(['頭']));
    expect(ObjectStore.instance.getObjects(GameCharacter).map((piece) => piece.name)).toEqual(['竜', '頭', '尾']);
  });

  it('makes parts of the pieces ticked among those on the table, wherever they stand', async () => {
    const [cat, dog] = ['猫', '犬'].map((name) => GameCharacter.create(name, 1, ''));
    cat.location = { name: 'table', x: 900, y: 900 };
    dog.location = { name: 'table', x: 100, y: 900 };
    press('part-setup-pick');
    await settled(() => expect(all('part-setup-joiner')).toHaveLength(2));

    expect(all<HTMLButtonElement>('part-setup-join')[0].disabled).toBe(true);
    all('part-setup-joiner')[1].querySelector('input')!.click();
    fixture.detectChanges();
    press('part-setup-join');

    expect(names()).toEqual(['犬']);
    expect(all('part-setup-joiner')).toHaveLength(0);
  });

  it('has the parts take turns of their own, or with the body', async () => {
    type('part-setup-line', '頭');
    press('part-setup-add');
    await settled(() => expect(all('part-setup-row')).toHaveLength(1));

    press('part-setup-turns-own');
    expect(body.partTurns).toBe('own');
    press('part-setup-turns-together');
    expect(body.partTurns).toBe('');
  });

  it('lets nobody set the parts of a piece they may not handle', async () => {
    PeerCursor.myCursor.role = PeerRole.Guest;
    PeerCursor.myCursor.update();

    await settled(() => expect(all('part-setup-line')).toHaveLength(0));
  });
});
