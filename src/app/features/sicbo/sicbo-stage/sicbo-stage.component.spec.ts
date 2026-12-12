import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SICBO_SCENE_LOADER } from '@axe/application/sicbo/sicbo-scene-loader';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { SICBO_TABLE_IDENTIFIER, SicboTable } from '@axe/domain/sicbo/sicbo-table';
import { SicboSoundService } from '@axe/features/sicbo/sicbo-sound.service';
import { SicboStageComponent } from '@axe/features/sicbo/sicbo-stage/sicbo-stage.component';
import type {
  SicboCue,
  SicboScene,
  SicboSceneModule,
  SicboSceneOptions,
  SicboScenePoint,
  SicboSceneState,
} from '@axe/infrastructure/sicbo-3d/sicbo-scene-port';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { waitFor } from '@axe/testing/wait-for';

/**
 * A scene that keeps what it was shown and how it was made, and draws nothing: its left part is the
 * spot of big, the right the dish.
 */
class FakeScene implements SicboScene {
  readonly shown: SicboSceneState[] = [];
  disposed = false;
  constructor(readonly options: SicboSceneOptions) {}
  show(state: SicboSceneState): void {
    this.shown.push(state);
  }
  resize(): void {}
  pointAt(x: number): SicboScenePoint | null {
    return x < 100 ? { kind: 'spot', spot: 'big' } : { kind: 'dish' };
  }
  dispose(): void {
    this.disposed = true;
  }
}

describe('SicboStageComponent', () => {
  let fixture: ComponentFixture<SicboStageComponent>;
  let made: FakeScene[];
  let cues: SicboCue[];
  let table: SicboTable;

  function element(testId: string): HTMLElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  }

  function setUp(module: SicboSceneModule | null): void {
    made = [];
    cues = [];
    TestBed.configureTestingModule({
      imports: [SicboStageComponent],
      providers: [...TEST_PROVIDERS, { provide: SICBO_SCENE_LOADER, useValue: () => Promise.resolve(module) }],
    });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.peerId = 'me-peer';
    PeerCursor.myCursor.role = PeerRole.Player;
    table = new SicboTable(SICBO_TABLE_IDENTIFIER);
    table.initialize();
    vi.spyOn(TestBed.inject(SicboSoundService), 'cue').mockImplementation((cue) => void cues.push(cue));
    fixture = TestBed.createComponent(SicboStageComponent);
  }

  const sceneModule: SicboSceneModule = {
    createSicboScene: (_canvas, options) => {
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
    PeerCursor.myCursor = null!;
  });

  it('shows the round to the scene, with the stamp, the call and the spots won once the throw is shown', async () => {
    setUp(sceneModule);
    fixture.componentRef.setInput('look', 'casino');
    table.open('r1', 'dealer-peer', 1);
    table.show([3, 5, 6], 2);
    await settled();
    await waitFor(() => made[0]?.shown.some((state) => state.phase === 'shown'));

    const state = made[0].shown.at(-1)!;
    expect(state).toMatchObject({ look: 'casino', phase: 'shown', round: 'r1', dice: [3, 5, 6] });
    expect(state.stamp).toEqual({ glyph: '大', call: '3・5・6　合計14', triple: false });
    expect(state.wonSpots).toEqual(expect.arrayContaining(['big', 'even', 'total-14', 'combo-35', 'single-6']));
    expect(state.words).toMatchObject({ small: '小', big: '大', loseOnTriple: 'ゾロ目は負け' });
    expect(made[0].options.overlay).toBe(false);
  });

  it('keeps the flat picture until the scene has drawn, and hides it after', async () => {
    setUp(sceneModule);
    await settled();
    await waitFor(() => made.length > 0);

    expect(element('sicbo-stage-flat')?.classList.contains('invisible')).toBe(false);
    made[0].options.drawn?.();
    await settled();
    expect(element('sicbo-stage-flat')?.classList.contains('invisible')).toBe(true);
    expect(element('sicbo-stage')?.getAttribute('data-drawn')).toBe('true');
  });

  it('passes the moments the scene tells on to be sounded, and lets go of the scene with the stage', async () => {
    setUp(sceneModule);
    await settled();
    await waitFor(() => made.length > 0);

    made[0].options.cue?.({ kind: 'triple', key: 'r1' });
    expect(cues).toEqual([{ kind: 'triple', key: 'r1' }]);
    fixture.destroy();
    expect(made[0].disposed).toBe(true);
  });

  describe('played on directly', () => {
    let pressed: SicboScenePoint[];
    let lifted: SicboScenePoint[];

    function canvas(): HTMLCanvasElement {
      return element('sicbo-stage-scene') as HTMLCanvasElement;
    }

    function pointer(type: string, x: number, button = 0): void {
      canvas().dispatchEvent(new PointerEvent(type, { clientX: x, clientY: 40, button, pointerType: 'mouse' }));
    }

    async function ready(overlay = false): Promise<void> {
      setUp(sceneModule);
      pressed = [];
      lifted = [];
      fixture.componentRef.setInput('overlay', overlay);
      fixture.componentRef.setInput('describe', (point: SicboScenePoint) =>
        point.kind === 'spot' ? { title: '大', aside: '1:1', hint: 'press' } : null
      );
      fixture.componentInstance.pressed.subscribe((point) => pressed.push(point));
      fixture.componentInstance.lifted.subscribe((point) => lifted.push(point));
      await settled();
      await waitFor(() => made.length > 0);
      await settled();
      vi.spyOn(canvas(), 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 175));
    }

    it('lights what the pointer is on that may be pressed, with words of what a press does', async () => {
      await ready();
      pointer('pointermove', 40);
      await settled();

      expect(made[0].shown.at(-1)?.lit).toEqual({ kind: 'spot', spot: 'big' });
      expect(element('minigame-scene-tip')?.textContent?.trim()).toBe('大1:1press');
      expect(canvas().style.cursor).toBe('pointer');

      pointer('pointermove', 200);
      await settled();
      expect(made[0].shown.at(-1)?.lit).toBeNull();
      expect(element('minigame-scene-tip')).toBeNull();
    });

    it('puts the light out once what it is on may no longer be pressed', async () => {
      await ready();
      pointer('pointermove', 40);
      await settled();
      fixture.componentRef.setInput('describe', () => null);
      await settled();

      expect(made[0].shown.at(-1)?.lit).toBeNull();
      expect(element('minigame-scene-tip')).toBeNull();
    });

    it('tells the panel of a click and a right click on what may be pressed, and of nothing else', async () => {
      await ready();
      pointer('pointerdown', 40);
      pointer('pointerup', 42);
      pointer('pointerdown', 200);
      pointer('pointerup', 200);
      canvas().dispatchEvent(new MouseEvent('contextmenu', { clientX: 40, clientY: 40, cancelable: true }));

      expect(pressed).toEqual([{ kind: 'spot', spot: 'big' }]);
      expect(lifted).toEqual([{ kind: 'spot', spot: 'big' }]);
    });

    it('hands the scene the chips laid out and whether it is spread over the panel', async () => {
      await ready();
      const drafts = [{ spot: 'big', amount: 20, label: '下書き', change: '+20' }] as const;
      fixture.componentRef.setInput('drafts', drafts);
      fixture.componentRef.setInput('enlarged', true);
      await settled();

      expect(made[0].shown.at(-1)).toMatchObject({ drafts, enlarged: true });
      expect(element('sicbo-stage')?.getAttribute('data-enlarged')).toBe('true');
    });

    it('lets nothing be pressed while the cover is lifted off the throw, until the scene tells it has settled', async () => {
      await ready();
      fixture.componentRef.setInput('describe', () => ({ title: '次の勝負', hint: 'press' }));
      table.open('r1', 'dealer-peer', 1);
      await settled();
      table.show([3, 5, 6], 2);
      await settled();

      pointer('pointermove', 200);
      pointer('pointerdown', 200);
      pointer('pointerup', 200);
      await settled();
      expect(made[0].shown.at(-1)?.lit).toBeNull();
      expect(pressed).toEqual([]);

      made[0].options.cue?.({ kind: 'settle', key: 'r1' });
      pointer('pointermove', 200);
      pointer('pointerdown', 200);
      pointer('pointerup', 200);
      await settled();
      expect(made[0].shown.at(-1)?.lit).toEqual({ kind: 'dish' });
      expect(pressed).toEqual([{ kind: 'dish' }]);
    });

    it('words the pointer as what a press does now, as the round moves on under it', async () => {
      await ready();
      let words = 'lay';
      fixture.componentRef.setInput('describe', () => ({ title: words, hint: '' }));
      pointer('pointermove', 40);
      await settled();
      expect(element('minigame-scene-tip')?.textContent?.trim()).toBe('lay');

      words = 'call';
      fixture.componentRef.setInput('describe', () => ({ title: words, hint: '' }));
      await settled();
      expect(element('minigame-scene-tip')?.textContent?.trim()).toBe('call');
    });

    it('presses nothing on the table floated over the play table', async () => {
      await ready(true);
      pointer('pointermove', 40);
      pointer('pointerdown', 40);
      pointer('pointerup', 40);
      await settled();

      expect(pressed).toEqual([]);
      expect(made[0].shown.at(-1)?.lit).toBeNull();
    });
  });

  it('keeps the flat picture where no scene can be made, and sounds the slam, the stamp and a triple itself', async () => {
    setUp(null);
    await settled();
    await fixture.whenStable();

    table.open('r1', 'dealer-peer', 1);
    await settled();
    await waitFor(() => cues.length > 0);
    expect(cues).toEqual([{ kind: 'slam', key: 'r1' }]);

    table.show([4, 4, 4], 2);
    await settled();
    expect(cues.slice(1)).toEqual([
      { kind: 'stamp', key: 'r1' },
      { kind: 'triple', key: 'r1' },
      { kind: 'settle', key: 'r1' },
    ]);
    expect(element('sicbo-stage-flat')?.classList.contains('invisible')).toBe(false);
    expect(element('sicbo-stage-stamp')?.textContent).toContain('12');
  });
});
