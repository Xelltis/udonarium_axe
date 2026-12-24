import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { ToolbarSceneService } from '@axe/application/ui/toolbar-scene.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { UiToolbarScenesComponent } from '@axe/ui/components/toolbar-scenes/toolbar-scenes.component';

describe('UiToolbarScenesComponent', () => {
  let fixture: ComponentFixture<UiToolbarScenesComponent>;
  let scenes: ToolbarSceneService;
  let opened: { at: { x: number; y: number }; actions: ContextMenuAction[] } | null;

  const element = () => fixture.nativeElement as HTMLElement;
  const choice = (name: string) => element().querySelector<HTMLButtonElement>(`[data-testid="toolbar-scene-${name}"]`)!;
  const more = () => element().querySelector<HTMLButtonElement>('[data-testid="toolbar-scenes-more"]');

  beforeEach(async () => {
    localStorage.removeItem(STORAGE_KEYS.toolbarScene);
    opened = null;
    await TestBed.configureTestingModule({
      imports: [UiToolbarScenesComponent],
      providers: [
        ...TEST_PROVIDERS,
        {
          provide: PointerDeviceService,
          useValue: { isAllowedToOpenContextMenu: true, pointers: [{ x: 12, y: 34, z: 0, identifier: -1 }] },
        },
      ],
    }).compileComponents();
    scenes = TestBed.inject(ToolbarSceneService);
    vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation((at, actions) => {
      opened = { at, actions };
    });
    fixture = TestBed.createComponent(UiToolbarScenesComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.removeItem(STORAGE_KEYS.toolbarScene);
    vi.restoreAllMocks();
  });

  it('offers the whole toolbar and each scene of play, by name, the one it is turned to pressed', () => {
    const names = [...element().querySelectorAll('[data-testid^="toolbar-scene-"]')].map((button) =>
      button.textContent?.trim()
    );

    expect(names).toEqual(['すべて', '準備', '進行', '戦闘', '演出']);
    expect(choice('all').getAttribute('aria-pressed')).toBe('true');
    expect(choice('battle').getAttribute('aria-pressed')).toBe('false');
  });

  it('turns the toolbar to the scene pressed, and shows where the turn order has turned it', () => {
    choice('prepare').click();
    fixture.detectChanges();
    expect(scenes.scene()).toBe('prepare');
    expect(choice('prepare').getAttribute('aria-pressed')).toBe('true');

    scenes.turnOrderBegan();
    fixture.detectChanges();
    expect(choice('battle').getAttribute('aria-pressed')).toBe('true');
  });

  it('opens the toolbar’s settings under its ⋯, and asks the toolbar for the arrangement from there', () => {
    const asked = vi.fn();
    fixture.componentInstance.arrange.subscribe(asked);
    const button = more()!;
    Object.defineProperty(button, 'getBoundingClientRect', { value: () => ({ left: 40, bottom: 70 }) });

    button.click();

    expect(opened!.at).toEqual({ x: 40, y: 70 });
    expect(opened!.actions.map((action) => action.name)).toContain('並びを編集…');
    opened!.actions.find((action) => action.name === '並びを編集…')!.action!();
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('puts the tabs away from its settings and keeps only the ⋯ to bring them back by', () => {
    more()!.click();
    opened!.actions.find((action) => action.name.endsWith('場面のタブを使う'))!.action!();
    fixture.detectChanges();

    expect(element().querySelector('[data-testid="toolbar-scenes"]')).toBeNull();
    expect(element().querySelector('[data-testid^="toolbar-scene-"]')).toBeNull();
    expect(more()).toBeTruthy();

    more()!.click();
    opened!.actions.find((action) => action.name.endsWith('場面のタブを使う'))!.action!();
    fixture.detectChanges();
    expect(choice('all')).toBeTruthy();
  });

  it('opens the same settings on a right click on the tabs', () => {
    const press = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });

    element().querySelector('[data-testid="toolbar-scenes"]')!.dispatchEvent(press);

    expect(press.defaultPrevented).toBe(true);
    expect(opened!.at).toMatchObject({ x: 12, y: 34 });
    expect(opened!.actions[0].name).toBe('☑ 場面のタブを使う');
  });
});
