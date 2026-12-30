import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { clamp } from '@axe/core/util/clamp';
import { GROUND_SHAPES } from '@axe/domain/map-editor/ground-shapes';
import { GROUND_FACE_PICTURES } from '@axe/domain/tabletop/ground/ground-face-pictures';
import { GROUND_FACES, type GroundFace } from '@axe/domain/tabletop/ground/ground-treads';
import { SPAN_FACES, spanFaceOf } from '@axe/domain/tabletop/span-models';
import {
  FLIGHT_CELLS,
  MapEditorSteps,
  RISE_CELLS,
  STEP_BRUSH_CELLS,
  STEP_WAYS,
} from '@axe/features/map-editor/editor/map-editor-steps';
import { TranslocoModule } from '@jsverse/transloco';

/** The heights offered at a press, in cells. */
const RISES = [0.5, 1, 1.5, 2, 3];

/** What the ground is to be raised, dug or climbed by in steps: the shape in hand, how high, how wide, and what its drops are made of. */
@Component({
  selector: 'map-editor-step-tool',
  templateUrl: './map-editor-step-tool.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TranslocoModule],
  host: { class: 'flex min-h-0 flex-col gap-2' },
})
export class MapEditorStepToolComponent {
  protected readonly steps = inject(MapEditorSteps);
  protected readonly shapes = GROUND_SHAPES;
  protected readonly ways = STEP_WAYS;
  /** What the shape in hand may be made of. */
  protected readonly faces = computed<readonly GroundFace[]>(() =>
    this.steps.shape() === 'bridge' ? SPAN_FACES : GROUND_FACES
  );
  protected readonly madeOf = computed<GroundFace>(() =>
    this.steps.shape() === 'bridge' ? spanFaceOf(this.steps.face()) : this.steps.face()
  );
  protected readonly pictures = GROUND_FACE_PICTURES;
  protected readonly rises = RISES;
  protected readonly riseCells = RISE_CELLS;
  protected readonly flightCells = FLIGHT_CELLS;
  protected readonly brushCells = STEP_BRUSH_CELLS;

  protected setRise(rise: number): void {
    if (Number.isFinite(rise)) this.steps.rise.set(clamp(rise, RISE_CELLS.least, RISE_CELLS.most));
  }
}
