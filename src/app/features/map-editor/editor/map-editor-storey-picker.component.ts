import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { STOREY_CELLS } from '@axe/domain/map-editor/storeys';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorStoreys } from '@axe/features/map-editor/editor/map-editor-storeys';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The storeys of the map, the topmost first, over a corner of it: which is worked on, how high it is over the one under
 * it, and another laid on top. A map of one shows only the button that lays the second.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-storey-picker',
  templateUrl: './map-editor-storey-picker.component.html',
  host: { class: 'relative block' },
  imports: [TranslocoModule],
})
export class MapEditorStoreyPickerComponent {
  protected readonly state = inject(MapEditorState);
  protected readonly storeys = inject(MapEditorStoreys);

  private readonly adds = viewChild<ElementRef<HTMLButtonElement>>('adds');
  protected readonly riseCells = STOREY_CELLS;
  /** Whether what a storey may be begun with is asked. */
  protected readonly asking = signal(false);
  protected readonly topFirst = computed(() => [...this.storeys.laid()].reverse().map(({ storey }) => storey));

  protected ask(): void {
    if (!this.storeys.canCopy()) return this.add(false);
    this.asking.update((asked) => !asked);
  }

  protected add(copies: boolean): void {
    this.asking.set(false);
    this.storeys.add(copies);
    // The button that was pressed is gone, and the keys of the editor go by what is in focus within it.
    this.adds()?.nativeElement.focus();
  }

  protected setRise(typed: number): void {
    if (Number.isFinite(typed)) this.state.setStoreyRise(typed);
  }
}
