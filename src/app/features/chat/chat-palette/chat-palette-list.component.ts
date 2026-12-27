import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output, viewChild } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import type { PaletteLineFace } from '@axe/domain/chat/palette-line-face';
import { PaletteRow } from '@axe/domain/chat/palette-rows';
import { PaletteLineMenuService } from '@axe/features/chat/chat-palette/palette-line-menu.service';
import { PaletteListView } from '@axe/features/chat/chat-palette/palette-list-view';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The lines of a piece's chat palette, as the palette lists them: its tabs, the headings and
 * sub-headings that fold the lines under them shut, the variables, and the lines to say, one of
 * which may be picked out.
 *
 * The palette's own panel lists them with it, and the chat window under its input, each with a
 * {@link PaletteListView} of its own; what a pressed line does is the lister's to say.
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

  /**
   * Whether the list takes the room left in the column it stands in, as the palette's panel has it,
   * rather than being as tall as its lines up to the room it is given.
   */
  readonly fills = input(true);

  /**
   * Whether each line shows its name first, and its command with its references filled in after it, for
   * a list too narrow for lines as they are written: a line opens with its command, so the name that
   * tells it from the others is what would be cut off. The name has what room it needs, and the command
   * the rest. The line as written is told as the pointer rests on it, and is what is pressed.
   */
  readonly namesFirst = input(false);

  /** A line to say, pressed. */
  readonly picked = output<PaletteRow>();

  /** How far down the list is scrolled, as it is scrolled. */
  readonly scrolled = output<number>();

  private readonly list = viewChild.required<ElementRef<HTMLDivElement>>('list');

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

  /** The name and command a line is shown by, or null where it is shown as it is written. */
  protected faceOf(row: PaletteRow): PaletteLineFace | null {
    return this.namesFirst() ? (this.view().faces().get(row.lineIndex) ?? null) : null;
  }

  protected tellScroll(): void {
    this.scrolled.emit(this.list().nativeElement.scrollTop);
  }

  /** The menu of a line to say; see {@link PaletteLineMenuService.open}. */
  onRowMenu(row: PaletteRow, event: MouseEvent): void {
    this.lineMenu.open(row, this.view().character(), event);
  }

  /** Scrolls a line drawn in the list into view, as little as it takes. */
  scrollToLine(lineIndex: number): void {
    this.list().nativeElement.querySelector<HTMLElement>(`[data-line="${lineIndex}"]`)?.scrollIntoView({
      block: 'nearest',
    });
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
