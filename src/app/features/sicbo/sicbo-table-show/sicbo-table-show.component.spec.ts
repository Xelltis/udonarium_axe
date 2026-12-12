import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MinigameTableShowService } from '@axe/application/minigame/minigame-table-show.service';
import { SICBO_SCENE_LOADER } from '@axe/application/sicbo/sicbo-scene-loader';
import { ObjectStore } from '@axe/core/sync/object-store';
import { SicboTableShowComponent } from '@axe/features/sicbo/sicbo-table-show/sicbo-table-show.component';
import type { SicboSceneModule, SicboSceneOptions } from '@axe/infrastructure/sicbo-3d/sicbo-scene-port';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { waitFor } from '@axe/testing/wait-for';
import { MINIGAME_TABLE_SHOW_MS } from '@axe/ui/minigame/minigame-table-fade';

describe('SicboTableShowComponent', () => {
  let fixture: ComponentFixture<SicboTableShowComponent>;
  let made: SicboSceneOptions[];

  const sceneModule: SicboSceneModule = {
    createSicboScene: (_canvas, options) => {
      made.push(options);
      return Promise.resolve({
        show: () => undefined,
        resize: () => undefined,
        pointAt: () => null,
        dispose: () => undefined,
      });
    },
  };

  function box(): HTMLElement {
    return (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-testid="sicbo-table-show"]')!;
  }

  beforeEach(() => {
    made = [];
    TestBed.configureTestingModule({
      imports: [SicboTableShowComponent],
      providers: [...TEST_PROVIDERS, { provide: SICBO_SCENE_LOADER, useValue: () => Promise.resolve(sceneModule) }],
    });
    TestBed.inject(MinigameTableShowService).show('sicbo', 'r1');
    fixture = TestBed.createComponent(SicboTableShowComponent);
  });

  afterEach(() => {
    vi.useRealTimers();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('floats the scene with nothing about the cloth, faded in once it has drawn', async () => {
    fixture.detectChanges();
    await waitFor(() => made.length > 0);

    expect(made[0].overlay).toBe(true);
    expect(box().classList.contains('opacity-0')).toBe(true);
    made[0].drawn?.();
    fixture.detectChanges();
    expect(box().classList.contains('opacity-0')).toBe(false);
  });

  it('fades four seconds after it drew, and is taken down once faded', async () => {
    fixture.detectChanges();
    await waitFor(() => made.length > 0);
    vi.useFakeTimers();
    made[0].drawn?.();
    fixture.detectChanges();

    vi.advanceTimersByTime(MINIGAME_TABLE_SHOW_MS - 1);
    fixture.detectChanges();
    expect(box().classList.contains('opacity-0')).toBe(false);
    vi.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(box().classList.contains('opacity-0')).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(TestBed.inject(MinigameTableShowService).shown()).toBeNull();
  });
});
