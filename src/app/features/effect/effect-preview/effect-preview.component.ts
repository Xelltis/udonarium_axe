import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { EffectSceneLooksService } from '@axe/application/effect/effect-scene-looks.service';
import { EFFECT_STAGE_LOADER } from '@axe/application/effect/effect-stage-loader';
import { MotionService } from '@axe/application/ui/motion.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { observeSize } from '@axe/core/util/observe-size';
import { effectBlowsOf, heldEffectClock, heldMsOf } from '@axe/domain/effect/effect-blows';
import { EffectCast } from '@axe/domain/effect/effect-cast';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { Point3 } from '@axe/domain/effect/effect-timeline';
import { nothingStaged } from '@axe/domain/effect/scene/choreography';
import { type EffectFrame, EMPTY_EFFECT_FRAME } from '@axe/domain/effect/scene/effect-scene';
import { sceneLingerMsOf } from '@axe/domain/effect/scene/scene-kinds';
import type { EffectStage } from '@axe/infrastructure/table-3d/table-3d-port';

/** The size of a cell on the preview's board, the table's own default. */
const CELL_PX = 50;
/** How many cells the board shows across and down. */
const BOARD_CELLS = { across: 10, down: 7 };
/**
 * How much further off the camera stands than to fit the board, for an effect of the usual size; a
 * larger effect has it stand further off still, so that the effect stays in the box.
 */
const USUAL_ZOOM_OUT = 1.1;
/** The stand-in the effect plays on, at the middle of the board. */
const TARGET: Point3 & { identifier: string } = { identifier: 'effect-preview-target', x: 0, y: 0, z: 0 };
/** Where an aimed effect is fired from: a few cells off to the front left. */
const CASTER_POINT: Point3 = { x: -3 * CELL_PX, y: 1.5 * CELL_PX, z: 0 };
/** The pause between one playback and the next, in milliseconds. */
export const EFFECT_PREVIEW_REST_MS = 600;
/** How far through the effect the still is taken while motion is turned off. */
const STILL_AT = 0.5;

/** One moment of the preview: which round of the playback it is in, and how far into that round. */
export interface EffectPreviewFrame {
  round: number;
  elapsed: number;
}

/**
 * Where the preview stands some time after it began playing an effect over and over, each round
 * the effect's own length and a short rest after it.
 */
export function effectPreviewFrameAt(preset: EffectPreset, sinceStartMs: number): EffectPreviewFrame {
  const blows = effectBlowsOf(preset);
  // A look drawn in the scene lingers while what it leaves clears, and is let finish before the rest.
  const period = preset.totalDuration(1) + heldMsOf(blows) + sceneLingerMsOf(preset) + EFFECT_PREVIEW_REST_MS;
  const since = Math.max(0, sinceStartMs);
  return { round: Math.floor(since / period), elapsed: heldEffectClock(blows, since % period) };
}

/** Where the stand-in's foot is on the small stage, and where the caster's hands are. */
const TARGET_FOOTING = { x: 0, y: 0, z: 0, groundZ: 0 };
const CASTER_HANDS: Point3 = { ...CASTER_POINT, z: CELL_PX * 0.6 };

/**
 * Plays an effect over and over on a stand-in piece in the middle of a small board, seen as the
 * table is by default and drawn as the table's scene draws it, so that it can be seen before it is
 * put to use. An aimed effect is fired from a stand-in a few cells off. Nothing sounds. While motion
 * is turned off, it shows one still halfway through the effect.
 *
 * It is a strip of its own height unless told to fill the box it is put in. An effect that hands back
 * the same object after its values are changed is followed through {@link version}.
 */
@Component({
  selector: 'effect-preview',
  templateUrl: './effect-preview.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class EffectPreviewComponent {
  private readonly motion = inject(MotionService);
  private readonly loadStage = inject(EFFECT_STAGE_LOADER);
  private readonly sceneLooks = inject(EffectSceneLooksService);
  private readonly images = inject(ImageStorage);

  /** The effect to play; nothing plays without one. */
  readonly preset = input<EffectPreset | null>(null);
  /**
   * How often the values of the effect have changed. An effect being edited stays the same object,
   * so whoever edits it counts its changes here: each one draws the effect anew and plays it from
   * the start.
   */
  readonly version = input(0);
  /** Whether the stage takes the whole height of the box the preview is put in rather than its own. */
  readonly fill = input(false, { transform: booleanAttribute });

  private readonly stageCanvas = viewChild<ElementRef<HTMLCanvasElement>>('stageCanvas');
  private readonly stage = signal<EffectStage | null>(null);
  /** Whether the small stage is still being made, before which nothing of the effect can be seen. */
  private stagePending = true;

  /** Whether the preview moves, as the room's effects do only while motion is on. */
  private readonly moving = computed(() => this.motion.enabled());

  /**
   * How long the playback has been going, in milliseconds, from nothing again for each new effect.
   * The time the effect cannot be seen is left out, while the stage is being made and while it readies
   * the graphics card for a frame it was asked to show, so the effect plays from its start once it
   * can be drawn. Where no stage can be made the time runs on, with nothing to wait for.
   */
  private readonly sinceStart = linkedSignal({
    source: () => ({ preset: this.preset(), version: this.version(), moving: this.moving() }),
    computation: () => 0,
  });

  /**
   * Whether the effect is seen playing: not until the stage is made and the graphics card readied
   * for what it was given, each time another effect is given, nor while motion is turned off.
   */
  readonly playing = computed(() => this.sinceStart() > 0);

  readonly frame = computed<EffectPreviewFrame>(() => {
    this.version();
    const preset = this.preset();
    if (!preset) return { round: 0, elapsed: 0 };
    if (!this.moving()) return { round: 0, elapsed: preset.duration * STILL_AT };
    return effectPreviewFrameAt(preset, this.sinceStart());
  });

  private readonly cast = computed<EffectCast | null>(() => {
    const preset = this.preset();
    if (!preset) return null;
    return {
      presetIdentifier: preset.identifier,
      casterIdentifier: '',
      origin: CASTER_HANDS,
      targets: [{ ...TARGET }],
      seed: this.frame().round + 1,
    };
  });

  /** What the effect draws on the small stage at this moment of the playback, as the table would draw it. */
  readonly sceneFrame = computed<EffectFrame>(() => {
    this.version();
    const preset = this.preset();
    const cast = this.cast();
    const looks = this.sceneLooks.looks();
    if (!preset || !cast || !looks) return EMPTY_EFFECT_FRAME;
    const drawn = nothingStaged();
    looks.stageEffect(
      preset,
      cast,
      this.frame().elapsed,
      {
        cellPx: CELL_PX,
        resolveFooting: (identifier) => (identifier === TARGET.identifier ? TARGET_FOOTING : null),
        resolvePicture: (identifier) => this.images.get(identifier)?.url ?? '',
      },
      drawn
    );
    return drawn;
  });

  /** How far off the camera stands, further for a larger effect so that it stays in the box. */
  readonly zoomOut = computed(() => {
    this.version();
    return USUAL_ZOOM_OUT * Math.max(1, this.preset()?.sizeScale ?? 1);
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => void this.startStage(destroyRef).finally(() => (this.stagePending = false)));
    effect(() => this.stage()?.zoom(this.zoomOut()));
    effect(() => this.stage()?.show(this.sceneFrame()));
    destroyRef.onDestroy(() => untracked(this.stage)?.dispose());
    effect((onCleanup) => {
      this.version();
      if (!this.preset() || !this.moving() || typeof requestAnimationFrame !== 'function') return;
      let startedAt = performance.now();
      let last = startedAt;
      let handle = 0;
      const tick = (now: number) => {
        if (this.stagePending || untracked(this.stage)?.waiting()) startedAt += now - last;
        else this.sinceStart.set(now - startedAt);
        last = now;
        handle = requestAnimationFrame(tick);
      };
      handle = requestAnimationFrame(tick);
      onCleanup(() => cancelAnimationFrame(handle));
    });
  }

  /** Loads what makes the small stage and makes it on the canvas, unless the preview is gone by then. */
  private async startStage(destroyRef: DestroyRef): Promise<void> {
    const module = await this.loadStage();
    const canvas = this.stageCanvas()?.nativeElement;
    if (destroyRef.destroyed || !canvas) return;
    const stage = module
      ? await module.createEffectStage(canvas, {
          cellPx: CELL_PX,
          across: BOARD_CELLS.across,
          down: BOARD_CELLS.down,
          figures: [
            { x: TARGET.x, y: TARGET.y, dim: false },
            { x: CASTER_POINT.x, y: CASTER_POINT.y, dim: true },
          ],
          zoomOut: untracked(this.zoomOut),
        })
      : null;
    if (destroyRef.destroyed) {
      stage?.dispose();
      return;
    }
    if (!stage) return;
    destroyRef.onDestroy(
      observeSize(canvas, () => {
        stage.resize();
        stage.show(untracked(this.sceneFrame));
      })
    );
    this.stage.set(stage);
  }
}
