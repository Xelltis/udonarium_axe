import { ChangeDetectionStrategy, Component, computed, inject, input, output, type Signal } from '@angular/core';
import type { PaletteLinePicked, PaletteLineTaker } from '@axe/application/chat/chat-palette-registry.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { tableStripBox } from '@axe/domain/ui/panel-dock';
import { ChatPalettePaneComponent } from '@axe/features/chat/chat-palette/chat-palette-pane.component';
import type { PaletteDesk } from '@axe/features/chat/chat-palette/palette-desk';
import { Z_DOCKED_PANEL } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/** The palettes of a docked chat window, as the strip under the table draws them. */
export interface PalettesInStrip extends PaletteLineTaker {
  readonly desk: PaletteDesk;
  /** The line last pressed, picked out in the palette it stands in. */
  readonly pressed: Signal<PaletteLinePicked | null>;
  /** Takes the palettes out of view. */
  hide(): void;
  /** Lets the palettes out into a window of their own. */
  letOut(event: Event): void;
  /** Notes the chat window as the one used last. */
  use(): void;
}

/** How far an arrow key moves the edge of the strip, in px. */
const EDGE_STEP_PX = 24;

/**
 * The strip under the table with the palettes of a docked chat window, an island like those of the columns
 * beside it. Its top edge is drawn to make it higher or lower, which it takes from the table alone.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-palette-strip',
  templateUrl: './chat-palette-strip.component.html',
  host: {
    class:
      'rounded-ui-xl border-ui-border-panel/55 bg-ui-panel/90 shadow-ui-island text-ui-text fixed box-border flex flex-col border border-solid outline-none',
    'data-testid': 'chat-palette-strip',
    tabindex: '-1',
    '[style.left.px]': 'box().left',
    '[style.top.px]': 'box().top',
    '[style.width.px]': 'box().width',
    '[style.height.px]': 'box().height',
    '[style.display]': "box().height > 0 ? null : 'none'",
    '[style.z-index]': 'layer',
    '(pointerdown)': 'palettes().use()',
    '(keydown.escape)': 'palettes().putLineAwayByKey($event)',
    '(keydown.control.arrowleft)': 'palettes().switchTabByKey($event, -1)',
    '(keydown.control.arrowright)': 'palettes().switchTabByKey($event, 1)',
  },
  imports: [ChatPalettePaneComponent, TranslocoModule],
})
export class ChatPaletteStripComponent {
  private readonly dock = inject(PanelDockService);

  /** The palettes drawn, those of the chat window that asked for the strip last. */
  readonly palettes = input.required<PalettesInStrip>();

  /** The height the strip is asked to be, as its edge is moved. */
  readonly resized = output<number>();

  /** The height it is left at once the edge is let go of. */
  readonly released = output<number>();

  protected readonly layer = Z_DOCKED_PANEL;

  /** Where the strip stands on the screen. */
  protected readonly box = computed(() => tableStripBox(this.dock.screen(), this.dock.columns()));

  protected readonly toolClass =
    'text-ui-muted hover:bg-ui-hover hover:text-ui-text rounded-ui-sm m-0 flex size-6.5 shrink-0 cursor-pointer items-center justify-center border-none bg-transparent p-0 hover:shadow-none pointer-coarse:size-10 [&_.material-icons]:text-[17px]!';

  /** Moves the top edge with the pointer, for as long as it is held down. */
  protected dragEdge(event: PointerEvent): void {
    const edge = event.currentTarget as HTMLElement;
    event.preventDefault();
    edge.setPointerCapture(event.pointerId);
    const from = this.box().height;
    const start = event.clientY;
    let height = from;
    const move = (moved: PointerEvent) => {
      height = from + start - moved.clientY;
      this.resized.emit(height);
    };
    const done = () => {
      edge.removeEventListener('pointermove', move);
      this.released.emit(height);
    };
    edge.addEventListener('pointermove', move);
    edge.addEventListener('pointerup', done, { once: true });
    edge.addEventListener('pointercancel', done, { once: true });
  }

  /** Moves the top edge by a step, up or down. */
  protected stepEdge(event: Event, direction: number): void {
    event.preventDefault();
    this.released.emit(this.box().height + direction * EDGE_STEP_PX);
  }
}
