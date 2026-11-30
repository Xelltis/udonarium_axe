import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ToolbarSceneService } from '@axe/application/ui/toolbar-scene.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { UiToolbarScenesComponent } from '@axe/ui/components/toolbar-scenes/toolbar-scenes.component';

describe('UiToolbarScenesComponent', () => {
  let fixture: ComponentFixture<UiToolbarScenesComponent>;
  let scenes: ToolbarSceneService;

  const choice = (name: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[data-testid="toolbar-scene-${name}"]`)!;

  beforeEach(async () => {
    localStorage.removeItem(STORAGE_KEYS.toolbarScene);
    await TestBed.configureTestingModule({
      imports: [UiToolbarScenesComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    scenes = TestBed.inject(ToolbarSceneService);
    fixture = TestBed.createComponent(UiToolbarScenesComponent);
    fixture.detectChanges();
  });

  afterEach(() => localStorage.removeItem(STORAGE_KEYS.toolbarScene));

  it('offers the whole toolbar and each scene of play, by name, the one it is turned to pressed', () => {
    const names = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].map((button) =>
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
});
