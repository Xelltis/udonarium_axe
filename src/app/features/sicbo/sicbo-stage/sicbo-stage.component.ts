import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { SICBO_SCENE_LOADER } from '@axe/application/sicbo/sicbo-scene-loader';
import { MotionService } from '@axe/application/ui/motion.service';
import { RenderLiteService } from '@axe/application/ui/render-lite.service';
import { observeSize } from '@axe/core/util/observe-size';
import { DEFAULT_MINIGAME_LOOK, type MinigameLook } from '@axe/domain/minigame/minigame-look';
import type { MinigamePhase } from '@axe/domain/minigame/minigame-table';
import { SicboSceneFeedService } from '@axe/features/sicbo/sicbo-scene-feed.service';
import { SicboSoundService } from '@axe/features/sicbo/sicbo-sound.service';
import { callOf } from '@axe/features/sicbo/sicbo-view';
import type {
  SicboScene,
  SicboSceneDraft,
  SicboScenePoint,
  SicboSceneState,
} from '@axe/infrastructure/sicbo-3d/sicbo-scene-port';
import { MinigameDieComponent } from '@axe/ui/minigame/minigame-die/minigame-die.component';
import { MINIGAME_LOOK_PALETTES } from '@axe/ui/minigame/minigame-look-palette';
import { type MinigameSceneHint, MinigameScenePointer } from '@axe/ui/minigame/minigame-scene-pointer';
import { MinigameSceneTipComponent } from '@axe/ui/minigame/minigame-scene-tip/minigame-scene-tip.component';
import { TranslocoModule } from '@jsverse/transloco';

/** Whether two points of the scene are on the same spot, or both on the dish. */
function samePoint(a: SicboScenePoint, b: SicboScenePoint): boolean {
  return a.kind === 'spot' && b.kind === 'spot' ? a.spot === b.spot : a.kind === b.kind;
}

/**
 * The sic bo table as the panel shows it, drawn in 3D in the dressing chosen: the room and the table
 * with the layout on its cloth, the cover put over the dice and the dish shaken and slammed for a new
 * round, each bet slid onto its spot with a tag of who put it down, and the cover lifted off the throw,
 * its total and big, small or the triple stamped over it and the spots it won lit.
 *
 * Until the scene has drawn, and where the browser cannot draw it, a flat picture stands in: the cloth,
 * the bowl turned down over the dice while bets are taken, and once it is lifted the three dice with
 * their total and big, small or the triple stamped over them.
 *
 * The scene may be played on directly: the spots and the dish that may be pressed light under the
 * pointer with words of what a press does, and a press or a taking back is told to the panel, which
 * holds what may be pressed and what a press does.
 */
@Component({
  selector: 'sicbo-stage',
  templateUrl: './sicbo-stage.component.html',
  imports: [TranslocoModule, MinigameDieComponent, MinigameSceneTipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class SicboStageComponent {
  private readonly loadScene = inject(SICBO_SCENE_LOADER);
  private readonly motion = inject(MotionService);
  private readonly renderLite = inject(RenderLiteService);
  private readonly sounds = inject(SicboSoundService);
  protected readonly feed = inject(SicboSceneFeedService);

  readonly look = input<MinigameLook>(DEFAULT_MINIGAME_LOOK);
  /**
   * Whether the table is floated over the play table rather than shown in the panel: no room about it,
   * nothing behind it, and no flat picture standing in for it. Read once, as the scene is made.
   */
  readonly overlay = input(false);
  /**
   * Whether the scene is spread over the panel, looking steeply down on the layout: it fills the box it is
   * in, which then gives it its height, rather than keeping its own shape.
   */
  readonly enlarged = input(false);
  /** This reader's chips laid out but not yet bet. */
  readonly drafts = input<readonly SicboSceneDraft[]>([]);
  /** What pressing a point of the scene would do for this reader, or null where it may not be pressed now. */
  readonly describe = input<(point: SicboScenePoint, touch: boolean) => MinigameSceneHint | null>(() => null);
  /** Told once the scene has drawn its dressing. */
  readonly sceneDrawn = output<void>();
  /** Told of a press on a point of the scene that may be pressed: a click, or a tap. */
  readonly pressed = output<SicboScenePoint>();
  /** Told of a taking back from a point of the scene that may be pressed: a right click, or a finger resting. */
  readonly lifted = output<SicboScenePoint>();

  protected readonly palette = computed(() => MINIGAME_LOOK_PALETTES[this.look()]);
  protected readonly phase = this.feed.phase;
  /** The dice lying in the dish: the throw shown, or the one before while no round is open. */
  protected readonly lying = computed(
    () => this.feed.dice() ?? (this.phase() === 'idle' ? this.feed.lastDice() : null)
  );
  protected readonly called = computed(() => {
    const dice = this.feed.dice();
    return dice ? callOf(dice) : null;
  });

  private readonly sceneCanvas = viewChild<ElementRef<HTMLCanvasElement>>('sceneCanvas');
  private readonly scene = signal<SicboScene | null>(null);
  /** Whether the scene has drawn its dressing, from when the flat picture standing in for it is hidden. */
  protected readonly drawn = signal(false);
  /** Whether no scene could be made, the flat picture all there is, which then sounds the round itself. */
  private readonly flat = signal(false);

  /** The round whose throw was seen to be shown here, which nothing may be pressed on until it has settled. */
  private readonly revealed = signal<string | null>(null);
  /** The round whose throw the scene last told it had settled. */
  private readonly settled = signal<string | null>(null);
  /** Whether the scene may be pressed: not while it lifts the cover off the throw and settles the bets. */
  private readonly pressable = computed(() => {
    const round = this.feed.round();
    return this.phase() !== 'shown' || this.revealed() !== round || this.settled() === round;
  });

  protected readonly pointer = new MinigameScenePointer<SicboScenePoint>({
    pointAt: (x, y) => untracked(this.scene)?.pointAt(x, y) ?? null,
    describe: (point, touch) => (untracked(this.pressable) ? untracked(this.describe)(point, touch) : null),
    same: samePoint,
    press: (point) => this.pressed.emit(point),
    lift: (point) => this.lifted.emit(point),
  });
  /** What the pointer is on that may still be pressed, lit in the scene. */
  protected readonly lit = computed(() => {
    const lit = this.pointer.lit();
    return lit && this.pressable() && this.describe()(lit, false) ? lit : null;
  });
  /** The words by the pointer, of what a press of what it is on does now. */
  protected readonly tip = computed(() => {
    const lit = this.lit();
    const at = this.pointer.tip();
    const hint = lit && at ? this.describe()(lit, at.touch) : null;
    return at && hint ? { ...at, ...hint } : null;
  });

  /** The round as the scene draws it. */
  private readonly sceneState = computed<SicboSceneState>(() => ({
    look: this.look(),
    phase: this.phase(),
    round: this.feed.round(),
    dice: this.feed.dice(),
    lastDice: this.feed.lastDice(),
    stakes: this.feed.stakes(),
    drafts: this.drafts(),
    lit: this.lit(),
    enlarged: this.enlarged(),
    words: this.feed.words(),
    stamp: this.feed.stamp(),
    houseTakes: this.feed.houseTakes(),
    wonSpots: this.feed.wonSpots(),
    moving: this.motion.enabled(),
    lite: this.renderLite.active(),
  }));

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => void this.startScene(destroyRef));
    effect(() => this.scene()?.show(this.sceneState()));
    destroyRef.onDestroy(() => {
      untracked(this.scene)?.dispose();
      this.pointer.dispose();
    });
    this.soundWithoutScene();
    this.watchReveal();
  }

  /** Marks the round whose throw is seen to be shown, from the cup on it to the throw. */
  private watchReveal(): void {
    let seen: { readonly round: string; readonly phase: MinigamePhase } | null = null;
    effect(() => {
      const now = { round: this.feed.round(), phase: this.phase() };
      const before = seen;
      seen = now;
      if (before?.phase === 'open' && now.phase === 'shown' && before.round === now.round) {
        untracked(() => this.revealed.set(now.round));
      }
    });
  }

  /** Hands a pointer's doings over the canvas to the pointer, unless the table floats over the play table. */
  protected point(kind: 'move' | 'down' | 'up' | 'menu', event: PointerEvent | MouseEvent, canvas: Element): void {
    if (this.overlay()) return;
    if (kind === 'menu') this.pointer.contextMenu(event, canvas);
    else this.pointer[kind](event as PointerEvent, canvas);
  }

  /**
   * Sounds the slam of a new round and the stamp and settling of its throw where no scene could be
   * made to tell them as it draws them.
   */
  private soundWithoutScene(): void {
    let seen: { readonly round: string; readonly phase: MinigamePhase } | null = null;
    effect(() => {
      const now = { round: this.feed.round(), phase: this.phase() };
      const before = seen;
      seen = now;
      if (!this.flat() || !before) return;
      untracked(() => {
        if (now.phase === 'open' && (before.phase !== 'open' || before.round !== now.round)) {
          this.sounds.cue({ kind: 'slam', key: now.round });
        } else if (now.phase === 'shown' && before.phase === 'open' && before.round === now.round) {
          this.sounds.cue({ kind: 'stamp', key: now.round });
          if (this.feed.stamp()?.triple) this.sounds.cue({ kind: 'triple', key: now.round });
          this.sounds.cue({ kind: 'settle', key: now.round });
        }
      });
    });
  }

  /** Loads what draws the scene and makes it on the canvas, unless the stage is gone by then. */
  private async startScene(destroyRef: DestroyRef): Promise<void> {
    const module = await this.loadScene();
    const canvas = this.sceneCanvas()?.nativeElement;
    if (destroyRef.destroyed || !canvas) return;
    if (!module) {
      this.flat.set(true);
      return;
    }
    const scene = await module.createSicboScene(canvas, {
      overlay: untracked(this.overlay),
      drawn: () => {
        this.drawn.set(true);
        this.sceneDrawn.emit();
      },
      cue: (cue) => {
        if (cue.kind === 'settle') this.settled.set(cue.key);
        this.sounds.cue(cue);
      },
    });
    if (destroyRef.destroyed) {
      scene?.dispose();
      return;
    }
    if (!scene) {
      this.flat.set(true);
      return;
    }
    destroyRef.onDestroy(observeSize(canvas, () => scene.resize()));
    this.scene.set(scene);
  }
}
