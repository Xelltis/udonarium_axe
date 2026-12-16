import { NgStyle } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { Matrix3D } from '@axe/core/transform/matrix-3d';
import { LightBeam, LightGlow } from '@axe/domain/tabletop/vision-scene';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';

/** How long a light's glow takes to go out as something comes before it, and to come back. */
const FADE = 'opacity 160ms linear';

/** A beam laid on the screen over the table's canvas: its colour, and the style that lays each of its fins there. */
export interface BeamOnScreen {
  readonly beam: LightBeam;
  readonly background: string;
  readonly fins: readonly Record<string, string>[];
}

/** A glow laid on the screen over the table's canvas: its colour, and the style that lays it there. */
export interface GlowOnScreen {
  readonly glow: LightGlow;
  readonly background: string;
  readonly style: Record<string, string>;
}

/**
 * The beams and the glows of the lights, each laid on the screen where the table's canvas draws the
 * place it hangs.
 *
 * They lie over the canvas, so nothing drawn on it comes before them: one whose light a block stands before
 * is put out, or a lamp in the next room would shine on the near side of the wall between.
 */
@Component({
  selector: 'table-beam-overlay',
  templateUrl: './table-beam-overlay.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  imports: [NgStyle, SafePipe],
})
export class TableBeamOverlayComponent {
  private readonly visionService = inject(VisionService);
  private readonly camera = inject(TableCameraService);
  private readonly pick = inject(TablePickService);

  readonly beams = computed<LightBeam[]>(() => this.visionService.lightBeams());
  readonly glows = computed<LightGlow[]>(() => this.visionService.lightGlows());

  /** The fins of each beam, as the transforms that place them on the board. */
  private readonly placedFins = computed(() =>
    this.beams().map((beam) => beam.fins.map((fin) => new Matrix3D().setCSS(fin)))
  );

  /**
   * Which way the eye looks along the table, as words: told as the view turns and not as it is slid or
   * brought nearer, which without perspective brings nothing before a light that was not there.
   */
  private readonly sight = computed(() => {
    this.camera.version();
    const laidOut = this.camera.layoutVersion();
    const view = this.camera.view;
    if (!view) return '';
    const { positionX, positionY, positionZ, rotateX, rotateY, rotateZ, orthographic } = view;
    return [laidOut, rotateX, rotateY, rotateZ, ...(orthographic ? [] : [positionX, positionY, positionZ])].join();
  });

  /** Whether a block stands before the light of each beam, and then of each glow, in the order they come in. */
  private readonly hidden = computed(() => {
    this.sight();
    return this.pick.hiddenByBlocks([...this.beams().map((beam) => beam.origin), ...this.glows()]);
  });

  /** The beams laid on the screen. Follows the camera; none before it is set. */
  protected readonly beamsOnScreen = computed<BeamOnScreen[]>(() => {
    const laid = this.camera.screenMatrixOf();
    if (!laid) return [];
    const placed = this.placedFins();
    const hidden = this.hidden();
    return this.beams().map((beam, index) => ({
      beam,
      background: beamBackground(beam),
      fins: placed[index].map((fin) => finStyle(beam, laid(fin), hidden[index])),
    }));
  });

  /**
   * The glows laid on the screen: one on a wall flat against it, any other facing the screen where
   * the canvas draws the light. Follows the camera; none before it is set.
   */
  protected readonly glowsOnScreen = computed<GlowOnScreen[]>(() => {
    const laid = this.camera.screenMatrixOf();
    const screen = this.camera.screenOf();
    if (!laid || !screen) return [];
    const hidden = this.hidden().slice(this.beams().length);
    return this.glows().map((glow, index) => {
      let transform: string;
      if (glow.transform) {
        transform = laid(new Matrix3D().setCSS(glow.transform));
      } else {
        const at = screen(glow.x, glow.y, glow.z);
        transform = `translate(${at.x}px, ${at.y}px) scale(${at.scale}) translate(-50%, -50%)`;
      }
      return { glow, background: glowBackground(glow), style: glowStyle(glow, transform, hidden[index]) };
    });
  });
}

function beamBackground(beam: LightBeam): string {
  return 'linear-gradient(to bottom, ' + beam.color + ' 0%, transparent 88%)';
}

function finStyle(beam: LightBeam, transform: string, hidden: boolean): Record<string, string> {
  return {
    position: 'absolute',
    left: '0px',
    top: '0px',
    width: beam.width + 'px',
    height: beam.height + 'px',
    'transform-origin': '0 0',
    transform,
    'clip-path': beam.clip,
    opacity: hidden ? '0' : '0.16',
    transition: FADE,
    'pointer-events': 'none',
  };
}

function glowBackground(glow: LightGlow): string {
  return 'radial-gradient(circle, ' + glow.color + ' 0%, transparent 72%)';
}

function glowStyle(glow: LightGlow, transform: string, hidden: boolean): Record<string, string> {
  return {
    position: 'absolute',
    left: '0px',
    top: '0px',
    width: glow.size + 'px',
    height: glow.size + 'px',
    'border-radius': '50%',
    'transform-origin': '0 0',
    transform,
    opacity: hidden ? '0' : '0.55',
    transition: FADE,
    'pointer-events': 'none',
  };
}
