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
import { CHOHAN_SCENE_LOADER } from '@axe/application/chohan/chohan-scene-loader';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { MotionService } from '@axe/application/ui/motion.service';
import { RenderLiteService } from '@axe/application/ui/render-lite.service';
import { observeSize } from '@axe/core/util/observe-size';
import { type ChohanDice, type ChohanSide, sideOfDice } from '@axe/domain/chohan/chohan-rules';
import { DEFAULT_MINIGAME_LOOK, type MinigameLook } from '@axe/domain/minigame/minigame-look';
import type { MinigamePhase } from '@axe/domain/minigame/minigame-table';
import { ChohanSoundService } from '@axe/features/chohan/chohan-sound.service';
import type { ChohanSideTotals } from '@axe/features/chohan/chohan-view';
import type {
  ChohanScene,
  ChohanSceneDraft,
  ChohanScenePoint,
  ChohanSceneStake,
  ChohanSceneState,
} from '@axe/infrastructure/chohan-3d/chohan-scene-port';
import { DIE_PIPS, MINIGAME_LOOK_PALETTES } from '@axe/ui/minigame/minigame-look-palette';
import { formatPoints } from '@axe/ui/minigame/minigame-points';
import { type MinigameSceneHint, MinigameScenePointer } from '@axe/ui/minigame/minigame-scene-pointer';
import { MinigameSceneTipComponent } from '@axe/ui/minigame/minigame-scene-tip/minigame-scene-tip.component';
import { TranslocoModule } from '@jsverse/transloco';

/** No bets on either side. */
const NO_TOTALS: ChohanSideTotals = { cho: { amount: 0, seats: 0 }, han: { amount: 0, seats: 0 } };

/** The most chips drawn in one stack, however many seats bet on a side. */
const MOST_CHIPS = 6;

/** Whether two points of the scene are on the same side, or both on the cup. */
function samePoint(a: ChohanScenePoint, b: ChohanScenePoint): boolean {
  return a.kind === 'side' && b.kind === 'side' ? a.side === b.side : a.kind === b.kind;
}

/**
 * The chō-han table as the panel shows it, drawn in 3D in the dressing chosen: the room and the table,
 * the cup shaken and slammed down for a new round, each bet slid onto its side of the cloth with a tag
 * of who put it down, and the cup lifted off the throw with the side it fell on stamped over it.
 *
 * Until the scene has drawn, and where the browser cannot draw it, a flat picture of the same stands
 * in: the cloth with both sides, the bets stacked on each, the cup and the dice in the dressing's colours.
 *
 * The scene may be played on directly: the sides and the cup that may be pressed light under the
 * pointer with words of what a press does, and a press or a taking back is told to the panel, which
 * holds what may be pressed and what a press does.
 */
@Component({
  selector: 'chohan-stage',
  templateUrl: './chohan-stage.component.html',
  imports: [TranslocoModule, MinigameSceneTipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class ChohanStageComponent {
  private readonly loadScene = inject(CHOHAN_SCENE_LOADER);
  private readonly motion = inject(MotionService);
  private readonly renderLite = inject(RenderLiteService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly sounds = inject(ChohanSoundService);

  readonly look = input<MinigameLook>(DEFAULT_MINIGAME_LOOK);
  readonly phase = input<MinigamePhase>('idle');
  /** The round open or last shown, which tells a new round from the one already drawn. */
  readonly round = input('');
  /** The throw shown, or null while none is. */
  readonly dice = input<ChohanDice | null>(null);
  /** The throw before, shown beside the upright cup while no round is open. */
  readonly lastDice = input<ChohanDice | null>(null);
  readonly totals = input<ChohanSideTotals>(NO_TOTALS);
  /** The bets on the round, each stacked on its side with its tag. */
  readonly stakes = input<readonly ChohanSceneStake[]>([]);
  /** The throw shown called out, as 四・六の丁, under the stamp; null while none is shown. */
  readonly call = input<string | null>(null);
  /**
   * Whether the table is floated over the play table rather than shown in the panel: no room about it,
   * nothing behind it, and no flat picture standing in for it. Read once, as the scene is made.
   */
  readonly overlay = input(false);
  /**
   * Whether the scene is spread over the panel, looking down on the whole cloth: it fills the box it is
   * in, which then gives it its height, rather than keeping its own shape.
   */
  readonly enlarged = input(false);
  /** This reader's bet laid out but not yet made, or null. */
  readonly draft = input<ChohanSceneDraft | null>(null);
  /** What pressing a point of the scene would do for this reader, or null where it may not be pressed now. */
  readonly describe = input<(point: ChohanScenePoint, touch: boolean) => MinigameSceneHint | null>(() => null);
  /** Told once the scene has drawn its dressing. */
  readonly sceneDrawn = output<void>();
  /** Told of a press on a point of the scene that may be pressed: a click, or a tap. */
  readonly pressed = output<ChohanScenePoint>();
  /** Told of a taking back from a point of the scene that may be pressed: a right click, or a finger resting. */
  readonly lifted = output<ChohanScenePoint>();

  protected readonly palette = computed(() => MINIGAME_LOOK_PALETTES[this.look()]);
  protected readonly pips = DIE_PIPS;
  protected readonly sides: readonly ChohanSide[] = ['cho', 'han'];

  private readonly sceneCanvas = viewChild<ElementRef<HTMLCanvasElement>>('sceneCanvas');
  private readonly scene = signal<ChohanScene | null>(null);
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
    const round = this.round();
    return this.phase() !== 'shown' || this.revealed() !== round || this.settled() === round;
  });

  protected readonly pointer = new MinigameScenePointer<ChohanScenePoint>({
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

  /** The side the throw shown fell on, or null while none is shown. */
  protected readonly fellOn = computed<ChohanSide | null>(() => {
    const dice = this.dice();
    return dice ? sideOfDice(dice) : null;
  });

  /** The dice lying on the cloth: the throw shown, else the one before while no round is open. */
  protected readonly lying = computed<ChohanDice | null>(() => {
    if (this.phase() === 'shown') return this.dice();
    return this.phase() === 'idle' ? this.lastDice() : null;
  });

  /** The round as the scene draws it. */
  private readonly sceneState = computed<ChohanSceneState>(() => {
    const fellOn = this.fellOn();
    const call = this.call();
    return {
      look: this.look(),
      phase: this.phase(),
      round: this.round(),
      dice: this.dice(),
      lastDice: this.lastDice(),
      stakes: this.stakes(),
      draft: this.draft(),
      lit: this.lit(),
      enlarged: this.enlarged(),
      stamp: fellOn && call ? { glyph: this.t(`feature.chohan.${fellOn}`), call } : null,
      sideNames: [this.t('feature.chohan.cho'), this.t('feature.chohan.han')],
      moving: this.motion.enabled(),
      lite: this.renderLite.active(),
    };
  });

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
      const now = { round: this.round(), phase: this.phase() };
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

  /** As many chips as are drawn for a side. */
  protected chipsOf(side: ChohanSide): number[] {
    return Array.from({ length: Math.min(this.totals()[side].seats, MOST_CHIPS) }, (_, i) => i);
  }

  protected totalOf(side: ChohanSide): string {
    return formatPoints(this.totals()[side].amount);
  }

  /**
   * Sounds the slam of a new round and the stamp and settling of its throw where no scene could be
   * made to tell them as it draws them.
   */
  private soundWithoutScene(): void {
    let seen: { readonly round: string; readonly phase: MinigamePhase } | null = null;
    effect(() => {
      const now = { round: this.round(), phase: this.phase() };
      const before = seen;
      seen = now;
      if (!this.flat() || !before) return;
      untracked(() => {
        if (now.phase === 'open' && (before.phase !== 'open' || before.round !== now.round)) {
          this.sounds.cue({ kind: 'slam', key: now.round });
        } else if (now.phase === 'shown' && before.phase === 'open' && before.round === now.round) {
          this.sounds.cue({ kind: 'stamp', key: now.round });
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
    const scene = await module.createChohanScene(canvas, {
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
