import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CHOHAN_SCENE_LOADER } from '@axe/application/chohan/chohan-scene-loader';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ChohanSoundService } from '@axe/features/chohan/chohan-sound.service';
import { ChohanStageComponent } from '@axe/features/chohan/chohan-stage/chohan-stage.component';
import type {
  ChohanCue,
  ChohanScene,
  ChohanSceneModule,
  ChohanSceneOptions,
  ChohanScenePoint,
  ChohanSceneState,
} from '@axe/infrastructure/chohan-3d/chohan-scene-port';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { waitFor } from '@axe/testing/wait-for';

/**
 * A scene that keeps what it was shown and how it was made, and draws nothing: its left part is the
 * side of chō, the right the cup.
 */
class FakeScene implements ChohanScene {
  readonly shown: ChohanSceneState[] = [];
  disposed = false;
  constructor(readonly options: ChohanSceneOptions) {}
  show(state: ChohanSceneState): void {
    this.shown.push(state);
  }
  resize(): void {}
  pointAt(x: number): ChohanScenePoint | null {
    return x < 100 ? { kind: 'side', side: 'cho' } : { kind: 'cup' };
  }
  dispose(): void {
    this.disposed = true;
  }
}

describe('ChohanStageComponent', () => {
  let fixture: ComponentFixture<ChohanStageComponent>;
  let made: FakeScene[];
  let cues: ChohanCue[];

  function element(testId: string): HTMLElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  }

  function setUp(module: ChohanSceneModule | null): void {
    made = [];
    cues = [];
    TestBed.configureTestingModule({
      imports: [ChohanStageComponent],
      providers: [...TEST_PROVIDERS, { provide: CHOHAN_SCENE_LOADER, useValue: () => Promise.resolve(module) }],
    });
    vi.spyOn(TestBed.inject(ChohanSoundService), 'cue').mockImplementation((cue) => void cues.push(cue));
    fixture = TestBed.createComponent(ChohanStageComponent);
  }

  const sceneModule: ChohanSceneModule = {
    createChohanScene: (_canvas, options) => {
      const scene = new FakeScene(options);
      made.push(scene);
      return Promise.resolve(scene);
    },
  };

  async function settled(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('shows the round to the scene, with the stamp of the side and the call once the throw is shown', async () => {
    setUp(sceneModule);
    fixture.componentRef.setInput('look', 'casino');
    fixture.componentRef.setInput('phase', 'shown');
    fixture.componentRef.setInput('round', 'r1');
    fixture.componentRef.setInput('dice', [4, 6]);
    fixture.componentRef.setInput('call', '四・六の丁');
    await settled();
    await waitFor(() => made[0]?.shown.length > 0);

    const state = made[0].shown.at(-1)!;
    expect(state).toMatchObject({ look: 'casino', phase: 'shown', round: 'r1', dice: [4, 6] });
    expect(state.stamp).toEqual({ glyph: '丁', call: '四・六の丁' });
    expect(state.sideNames).toEqual(['丁', '半']);
    expect(made[0].options.overlay).toBe(false);
  });

  it('keeps the flat picture until the scene has drawn, and hides it after', async () => {
    setUp(sceneModule);
    await settled();
    await waitFor(() => made.length > 0);

    expect(element('chohan-stage-flat')?.classList.contains('invisible')).toBe(false);
    made[0].options.drawn?.();
    await settled();
    expect(element('chohan-stage-flat')?.classList.contains('invisible')).toBe(true);
    expect(element('chohan-stage')?.getAttribute('data-drawn')).toBe('true');
  });

  it('passes the moments the scene tells on to be sounded', async () => {
    setUp(sceneModule);
    await settled();
    await waitFor(() => made.length > 0);

    made[0].options.cue?.({ kind: 'slam', key: 'r1' });
    expect(cues).toEqual([{ kind: 'slam', key: 'r1' }]);
  });

  it('lets go of the scene with the stage', async () => {
    setUp(sceneModule);
    await settled();
    await waitFor(() => made.length > 0);

    fixture.destroy();
    expect(made[0].disposed).toBe(true);
  });

  it('lights what may be pressed, tells the panel of presses on it, and hands the scene the bet being made', async () => {
    setUp(sceneModule);
    const pressed: ChohanScenePoint[] = [];
    const lifted: ChohanScenePoint[] = [];
    fixture.componentRef.setInput('describe', (point: ChohanScenePoint) =>
      point.kind === 'side' ? { title: '丁（偶数）', aside: '1:1', hint: 'press' } : null
    );
    fixture.componentRef.setInput('draft', { side: 'cho', amount: 200, label: '下書き', change: '200' });
    fixture.componentRef.setInput('enlarged', true);
    fixture.componentInstance.pressed.subscribe((point) => pressed.push(point));
    fixture.componentInstance.lifted.subscribe((point) => lifted.push(point));
    await settled();
    await waitFor(() => made.length > 0);
    await settled();
    const canvas = element('chohan-stage-scene')!;
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 300));
    const pointer = (type: string, x: number): boolean =>
      canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: 40, button: 0, pointerType: 'mouse' }));

    pointer('pointermove', 40);
    await settled();
    expect(made[0].shown.at(-1)).toMatchObject({
      lit: { kind: 'side', side: 'cho' },
      draft: { side: 'cho', amount: 200 },
      enlarged: true,
    });
    pointer('pointerdown', 40);
    pointer('pointerup', 40);
    pointer('pointerdown', 200);
    pointer('pointerup', 200);
    canvas.dispatchEvent(new MouseEvent('contextmenu', { clientX: 40, clientY: 40, cancelable: true }));
    expect(pressed).toEqual([{ kind: 'side', side: 'cho' }]);
    expect(lifted).toEqual([{ kind: 'side', side: 'cho' }]);
  });

  it('keeps the flat picture where no scene can be made, and sounds the slam and the stamp itself', async () => {
    setUp(null);
    fixture.componentRef.setInput('phase', 'idle');
    await settled();
    await fixture.whenStable();

    fixture.componentRef.setInput('phase', 'open');
    fixture.componentRef.setInput('round', 'r1');
    await settled();
    await waitFor(() => cues.length > 0);
    expect(cues).toEqual([{ kind: 'slam', key: 'r1' }]);

    fixture.componentRef.setInput('phase', 'shown');
    fixture.componentRef.setInput('dice', [1, 2]);
    await settled();
    expect(cues.slice(1)).toEqual([
      { kind: 'stamp', key: 'r1' },
      { kind: 'settle', key: 'r1' },
    ]);
    expect(element('chohan-stage-flat')?.classList.contains('invisible')).toBe(false);
  });
});
