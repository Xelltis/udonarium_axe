import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PaletteLookService } from '@axe/application/chat/palette-look.service';
import { PALETTE_TAB_WIDTHS, type PaletteLayout, type PaletteTabWidth } from '@axe/domain/chat/palette-look';
import { PaletteFontSizeComponent } from '@axe/features/chat/chat-palette/palette-font-size.component';
import { AnchoredPopover, type PopoverFit } from '@axe/ui/anchored-popover';
import { TranslocoModule } from '@jsverse/transloco';

/** Over the button that opens it where there is room, for the lines under it to be seen as they change. */
const LOOK_FIT: PopoverFit = { width: 252, minHeight: 60, align: 'end', prefer: 'up' };

/**
 * How this reader has the lines of palettes drawn, set in a small box over the button that opens it. It is
 * drawn in the window the palette stands in, so a palette in a window of its own has it as well.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'palette-look-panel',
  templateUrl: './palette-look-panel.component.html',
  host: { class: 'contents' },
  imports: [FormsModule, PaletteFontSizeComponent, TranslocoModule],
})
export class PaletteLookPanelComponent {
  protected readonly look = inject(PaletteLookService);
  /** Whether the palette it is opened from has tabs, for how they stand to be set. */
  readonly hasTabs = input(false);

  protected readonly layouts: readonly PaletteLayout[] = ['named', 'dense'];

  /** What is drawn as wide as its name or alike, each set apart. */
  protected readonly widths = [
    { key: 'pieceWidth', now: this.look.pieceWidth, set: (width: PaletteTabWidth) => this.look.setPieceWidth(width) },
    { key: 'tabWidth', now: this.look.tabWidth, set: (width: PaletteTabWidth) => this.look.setTabWidth(width) },
  ] as const;
  protected readonly widthChoices = PALETTE_TAB_WIDTHS;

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
    let stoodOpen = false;
    effect(() => {
      const isOpen = this.isOpen();
      if (stoodOpen && !isOpen) this.giveFocusBack();
      stoodOpen = isOpen;
    });
    inject(DestroyRef).onDestroy(() => {
      this.popover.close();
      this.popover.destroy();
    });
  }

  /** Opens it over the button pressed, or closes it. */
  toggle(anchor: HTMLElement): void {
    this.anchor = anchor;
    if (!this.popover.toggle()) return;
    afterNextRender(
      () => {
        // Put in its place again once what is in it is drawn, as it is as high as that is.
        this.popover.place();
        this.panel().nativeElement.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
      },
      { injector: this.injector }
    );
  }

  /** Gives the keys back to the button that opened it, where closing it left them nowhere. */
  private giveFocusBack(): void {
    const panel = this.panel().nativeElement;
    const { activeElement, body } = panel.ownerDocument;
    if (activeElement === body || panel.contains(activeElement)) this.anchor?.focus({ preventScroll: true });
  }
}
