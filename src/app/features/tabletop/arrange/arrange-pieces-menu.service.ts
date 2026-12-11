import { inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerCoordinate } from '@axe/application/input/pointer-device.service';
import { ArrangeOutcome, PieceArrangeService } from '@axe/application/tabletop/piece-arrange.service';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { buildArrangePiecesMenu } from '@axe/features/tabletop/arrange/arrange-pieces-context-menu';

/** How long the notice offering to put the pieces back stays. */
export const ARRANGE_NOTICE_MS = 8000;

/**
 * The table menu's entries for lining pieces up and shifting them apart, and the notice each leaves
 * at the foot of the screen: how many moved, how many found no room, and a way to put them back.
 */
@Injectable({ providedIn: 'root' })
export class ArrangePiecesMenuService {
  private readonly arrange = inject(PieceArrangeService);
  private readonly selection = inject(SelectionSignalService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * The entries for a press at a point of the table. The pieces chosen are read now, so the entry
   * lines up those it named whatever happens to the choice before it is picked.
   */
  menuAt(position: PointerCoordinate): ContextMenuAction[] {
    if (!this.arrange.canArrange()) return [];
    const chosen = this.arrange.arrangeableAmong(this.selection.selectedObjects());
    return buildArrangePiecesMenu(
      {
        canArrange: true,
        selected: chosen.length,
        canArrangeAll: this.arrange.canArrangeAll(),
        overlapping: this.arrange.shiftCount(),
      },
      {
        arrangeSelected: () => this.tell(this.arrange.arrangeAt(position, chosen), 'arranged'),
        arrangeAll: () => this.tell(this.arrange.arrangeAllAt(position), 'arranged'),
        shiftApart: () => this.tell(this.arrange.shiftApart(), 'shifted'),
      },
      this.t
    );
  }

  private tell(outcome: ArrangeOutcome, done: 'arranged' | 'shifted'): void {
    const lines: string[] = [];
    if (outcome.moved > 0) lines.push(this.t(`feature.tabletop.arrange.${done}`, { count: outcome.moved }));
    if (outcome.left > 0) lines.push(this.t('feature.tabletop.arrange.noRoom', { count: outcome.left }));
    if (lines.length === 0) return;
    const action =
      outcome.moved > 0
        ? { label: this.t('feature.tabletop.arrange.undo'), run: () => this.arrange.putBack() }
        : undefined;
    this.snackbar.show(lines.join(this.t('feature.tabletop.arrange.separator')), { action, ms: ARRANGE_NOTICE_MS });
  }
}
