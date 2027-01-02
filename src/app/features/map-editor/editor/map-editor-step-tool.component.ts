import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { clamp } from '@axe/core/util/clamp';
import { GROUND_FACE_PICTURES } from '@axe/domain/tabletop/ground/ground-face-pictures';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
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
  protected readonly state = inject(MapEditorState);
  protected readonly ways = STEP_WAYS;
  /** The storey the shape in hand climbs to unless told how high, for the reader to choose between; null for one that climbs to none. */
  protected readonly climbsTo = computed(() =>
    ['stairs', 'ramp'].includes(this.steps.shape()) ? this.steps.next() : null
  );
  protected readonly climbsByNumber = computed(() => this.climbsTo() === null || !this.steps.climbsToNext());
  protected readonly pictures = GROUND_FACE_PICTURES;
  protected readonly rises = RISES;
  protected readonly riseCells = RISE_CELLS;
  protected readonly flightCells = FLIGHT_CELLS;
  protected readonly brushCells = STEP_BRUSH_CELLS;

  protected setRise(rise: number): void {
    if (!Number.isFinite(rise)) return;
    this.steps.rise.set(clamp(rise, RISE_CELLS.least, RISE_CELLS.most));
    if (this.climbsTo() !== null) this.steps.climbsToNext.set(false);
  }
}
