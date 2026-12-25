import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { ScenarioPackImportService } from '@axe/application/scenario-pack/scenario-pack-import.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { emitScenarioPackDropped } from '@axe/core/event/domain-events';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { ScenarioPackEventHandlerService } from '@axe/features/scenario-pack/scenario-pack-event-handler.service';
import { ScenarioPackPanelComponent } from '@axe/features/scenario-pack/scenario-pack-panel/scenario-pack-panel.component';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ScenarioPackPanelComponent', () => {
  let fixture: ComponentFixture<ScenarioPackPanelComponent>;
  const root = () => fixture.nativeElement as HTMLElement;
  const find = <T extends HTMLElement>(testId: string) => root().querySelector<T>(`[data-testid="${testId}"]`);
  const row = (name: string) =>
    Array.from(root().querySelectorAll<HTMLElement>('[data-testid="pack-row"]')).find((one) =>
      one.textContent?.includes(name)
    )!;
  const box = (name: string) => row(name).querySelector('input')!;

  async function tick(input: HTMLInputElement, on: boolean): Promise<void> {
    input.checked = on;
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }

  async function open(role: PeerRole = PeerRole.GameMaster): Promise<void> {
    PeerCursor.myCursor.role = role;
    fixture = TestBed.createComponent(ScenarioPackPanelComponent);
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ScenarioPackPanelComponent], providers: [...TEST_PROVIDERS] });
    beMyself('master');
    PeerCursor.createMyCursor();
    const table = new GameTable();
    table.name = '地下水路';
    table.initialize();
    const scene = new BoardScene();
    scene.name = '入口';
    scene.folderName = '第2話';
    scene.tableIdentifier = table.identifier;
    scene.initialize();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('brings the table of a scene ticked along, and says on it what uses it, ticked or taken off', async () => {
    await open();
    await tick(box('入口'), true);

    expect(box('地下水路').checked).toBe(true);
    expect(row('地下水路').textContent).toContain('「入口」で使用');
    expect(find('scenario-pack-total')?.textContent).toContain('2点');

    await tick(box('地下水路'), false);
    expect(box('入口').checked).toBe(true);
    expect(row('地下水路').textContent).toContain('「入口」で使っています');
    expect(find('scenario-pack-total')?.textContent).toContain('1点');
  });

  it('writes the parts ticked, once there are any', async () => {
    const save = vi.spyOn(TestBed.inject(SaveDataService), 'saveScenarioPackAsync').mockResolvedValue();
    await open();
    expect(find<HTMLButtonElement>('scenario-pack-save')!.disabled).toBe(true);

    await tick(box('入口'), true);
    find<HTMLButtonElement>('scenario-pack-save')!.click();
    await fixture.whenStable();

    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0]).toContain('<scenario-pack');
    expect(save.mock.calls[0][3]).toBe('シナリオ');
  });

  it('opens on a zip dropped, with everything in it ticked, and adds what is left ticked', async () => {
    vi.spyOn(TestBed.inject(RoomPanelService), 'show').mockImplementation(() => undefined);
    const add = vi.spyOn(TestBed.inject(ScenarioPackImportService), 'add').mockResolvedValue(new Map([['cutIn', 1]]));
    TestBed.inject(ScenarioPackEventHandlerService);
    await open();
    const xml =
      '<scenario-pack><cut-in carried-id="a" name="登場"></cut-in><game-table carried-id="b" name="地下水路"></game-table></scenario-pack>';
    const entries = [{ name: 'scenario.xml', type: 'text/xml', blob: new Blob([xml]) }] as ZipEntry[];

    emitScenarioPackDropped({ entries, fileName: '第2話.zip' });
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(find('scenario-pack-add')).not.toBeNull();
    });

    expect(root().textContent).toContain('「第2話.zip」の中身');
    expect(row('地下水路').textContent).toContain('同じ名前があります');
    expect([box('登場').checked, box('地下水路').checked]).toEqual([true, true]);

    await tick(box('地下水路'), false);
    find<HTMLButtonElement>('scenario-pack-add')!.click();
    await fixture.whenStable();

    expect([...add.mock.calls[0][1]]).toEqual(['a']);
    expect(TestBed.inject(SnackbarService).current()?.message).toContain('1点を足しました');
    expect(find('scenario-pack-add')).toBeNull();
    TestBed.inject(SnackbarService).dismiss();
  });

  it('offers a player to add alone', async () => {
    await open(PeerRole.Player);

    expect(find('scenario-pack-tab-export')).toBeNull();
    expect(find('scenario-pack-file-input')).not.toBeNull();
  });
});
