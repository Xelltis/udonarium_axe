import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PaletteLookService } from '@axe/application/chat/palette-look.service';
import type { PaletteLayout } from '@axe/domain/chat/palette-look';
import { AnchoredPopover, type PopoverFit } from '@axe/ui/anchored-popover';
import { TranslocoModule } from '@jsverse/transloco';

/** Over the button that opens it where there is room, for the lines under it to be seen as they change. */
const LOOK_FIT: PopoverFit = { width: 236, minHeight: 60, align: 'end', prefer: 'up' };

/**
 * How this reader has the lines of palettes drawn, set in a small box over the button that opens it. It is
 * drawn in the window the palette stands in, so a palette in a window of its own has it as well.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'palette-look-panel',
  templateUrl: './palette-look-panel.component.html',
  host: { class: 'contents' },
  imports: [FormsModule, TranslocoModule],
})
export class PaletteLookPanelComponent {
  protected readonly look = inject(PaletteLookService);
  /** Whether the palette it is opened from has tabs, for how they stand to be set. */
  readonly hasTabs = input(false);

  protected readonly layouts: readonly PaletteLayout[] = ['named', 'dense'];

  private readonly injector = inject(Injector);
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  private anchor: HTMLElement | null = null;
  private readonly popover = new AnchoredPopover(
    () => this.anchor ?? this.panel().nativeElement,
    () => this.panel().nativeElement,
    LOOK_FIT
  );

  /** Whether it stands open. */
  readonly isOpen = this.popover.isOpen;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.popover.close();
      this.popover.destroy();
    });
  }

  /** Opens it over the button pressed, or closes it. */
  toggle(anchor: HTMLElement): void {
    this.anchor = anchor;
    // Put in its place again once what is in it is drawn, as it is as high as that is.
    if (this.popover.toggle()) afterNextRender(() => this.popover.place(), { injector: this.injector });
  }
}
