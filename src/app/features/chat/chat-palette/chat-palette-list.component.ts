import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output, viewChild } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import type { PaletteLineFace } from '@axe/domain/chat/palette-line-face';
import { PaletteRow } from '@axe/domain/chat/palette-rows';
import { PaletteLineMenuService } from '@axe/features/chat/chat-palette/palette-line-menu.service';
import { PaletteListView } from '@axe/features/chat/chat-palette/palette-list-view';
import { TranslocoModule } from '@jsverse/transloco';

/** A line pressed in the list, and whether a finger pressed it. */
export interface PaletteLinePress {
  readonly row: PaletteRow;
  readonly byTouch: boolean;
}

/**
 * The lines of a piece's chat palette, as the palette lists them: its tabs, the headings and
 * sub-headings that fold the lines under them shut, the variables, and the lines to say, one of
 * which may be picked out.
 *
 * A line shows its name first and whole, going on to a second row where it is long, and its command with
 * its references filled in at the right of it, as the name is what tells it from the others. Its mark at
 * the end says it at one press. What either does is the lister's to say.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-palette-list',
  templateUrl: './chat-palette-list.component.html',
  host: { class: 'contents' },
  imports: [TranslocoModule],
})
export class ChatPaletteListComponent {
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly lineMenu = inject(PaletteLineMenuService);
  private readonly t = inject(TRANSLATE_FN);

  /** The palette listed, with the tab open and the folds it is read with. */
  readonly view = input.required<PaletteListView>();

  /** The line picked out in the list, or -1 for none. */
  readonly selectedLine = input(-1);

  /** Whether the lines run on in as many columns as there is width for, as in a strip wider than it is high. */
  readonly flows = input(false);

  /** A line to say, pressed. */
  readonly picked = output<PaletteLinePress>();

  /** A line to say at one press, from the mark at its end. */
  readonly said = output<PaletteRow>();

  /** How far down the list is scrolled, as it is scrolled. */
  readonly scrolled = output<number>();

  private readonly list = viewChild.required<ElementRef<HTMLDivElement>>('list');

  /** Whether the pointer last put down on a line was a finger. */
  private finger = false;

  /** The menu of a heading: folding every heading of the palette, and opening them all. */
  onHeadingMenu(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const view = this.view();
    this.contextMenuService.open({ x: event.clientX, y: event.clientY }, [
      { name: this.t('feature.chat.palette.foldAll'), action: () => view.foldAll(true) },
      { name: this.t('feature.chat.palette.unfoldAll'), action: () => view.foldAll(false) },
    ]);
  }

  /** The name and command a line is shown by: the line whole as its name, where it has none apart from its command. */
  protected faceOf(row: PaletteRow): PaletteLineFace {
    return this.view().faces().get(row.lineIndex) ?? { name: row.text.trim(), formula: '' };
  }

  protected notePointer(event: PointerEvent): void {
    this.finger = event.pointerType === 'touch';
  }

  /** Tells of a line pressed; one pressed by key, which makes a click of no presses, is under no finger. */
  protected press(row: PaletteRow, event: MouseEvent): void {
    this.picked.emit({ row, byTouch: event.detail > 0 && this.finger });
  }

  protected tellScroll(): void {
    this.scrolled.emit(this.list().nativeElement.scrollTop);
  }

  /** The menu of a line to say; see {@link PaletteLineMenuService.open}. */
  onRowMenu(row: PaletteRow, event: MouseEvent): void {
    this.lineMenu.open(row, this.view().character(), event);
  }

  /** Scrolls a line drawn in the list into view, as little as it takes, or to the top of it. */
  scrollToLine(lineIndex: number, block: 'nearest' | 'start' = 'nearest'): void {
    this.list().nativeElement.querySelector<HTMLElement>(`[data-line="${lineIndex}"]`)?.scrollIntoView({ block });
  }

  /** Scrolls the list back to where it was told to be by {@link scrolled}. */
  scrollBackTo(top: number): void {
    this.list().nativeElement.scrollTop = top;
  }

  /** How far down the list is scrolled, as a share of all of it. */
  scrollShare(): number {
    const list = this.list().nativeElement;
    return list.scrollTop / Math.max(1, list.scrollHeight);
  }
}
