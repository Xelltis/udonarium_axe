import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CHOHAN_SCENE_LOADER } from '@axe/application/chohan/chohan-scene-loader';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ChohanTableShowService } from '@axe/features/chohan/chohan-table-show.service';
import {
  CHOHAN_TABLE_SHOW_MS,
  ChohanTableShowComponent,
} from '@axe/features/chohan/chohan-table-show/chohan-table-show.component';
import type { ChohanSceneModule, ChohanSceneOptions } from '@axe/infrastructure/chohan-3d/chohan-scene-port';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { waitFor } from '@axe/testing/wait-for';

describe('ChohanTableShowComponent', () => {
  let fixture: ComponentFixture<ChohanTableShowComponent>;
  let made: ChohanSceneOptions[];

  const sceneModule: ChohanSceneModule = {
    createChohanScene: (_canvas, options) => {
      made.push(options);
      return Promise.resolve({ show: () => undefined, resize: () => undefined, dispose: () => undefined });
    },
  };

  function box(): HTMLElement {
    return (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-testid="chohan-table-show"]')!;
  }

  beforeEach(() => {
    made = [];
    TestBed.configureTestingModule({
      imports: [ChohanTableShowComponent],
      providers: [...TEST_PROVIDERS, { provide: CHOHAN_SCENE_LOADER, useValue: () => Promise.resolve(sceneModule) }],
    });
    TestBed.inject(ChohanTableShowService).show('r1');
    fixture = TestBed.createComponent(ChohanTableShowComponent);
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

    vi.advanceTimersByTime(CHOHAN_TABLE_SHOW_MS - 1);
    fixture.detectChanges();
    expect(box().classList.contains('opacity-0')).toBe(false);
    vi.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(box().classList.contains('opacity-0')).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(TestBed.inject(ChohanTableShowService).shown()).toBe(false);
  });
});
