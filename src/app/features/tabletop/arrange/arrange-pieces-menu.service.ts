import { inject, Injectable, Injector } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerCoordinate } from '@axe/application/input/pointer-device.service';
import { ArrangeablePiecesService } from '@axe/application/tabletop/arrangeable-pieces.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import type { ArrangeOutcome, PieceArrangeService } from '@axe/application/tabletop/piece-arrange.service';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { LOAD_FAILURE_NOTICE } from '@axe/application/ui/overlay-components';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import { buildArrangePiecesMenu } from '@axe/features/tabletop/arrange/arrange-pieces-context-menu';

/** How long the notice offering to put the pieces back stays. */
export const ARRANGE_NOTICE_MS = 8000;

/**
 * The table menu's entries for lining pieces up and shifting them apart, and the notice each leaves
 * at the foot of the screen: how many moved, how many found no room, and a way to put them back. What
 * does either is fetched the first time one is chosen.
 */
@Injectable({ providedIn: 'root' })
export class ArrangePiecesMenuService {
  private readonly arrangeable = inject(ArrangeablePiecesService);
  private readonly history = inject(TableHistoryService);
  private readonly injector = inject(Injector);
  private readonly loadFailureNotice = inject(LOAD_FAILURE_NOTICE);
  private readonly selection = inject(SelectionSignalService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * The entries for a press at a point of the table. The pieces chosen are read now, so the entry
   * lines up those it named whatever happens to the choice before it is picked.
   */
  menuAt(position: PointerCoordinate): ContextMenuAction[] {
    if (!this.arrangeable.canArrange()) return [];
    const chosen = this.arrangeable.among(this.selection.selectedObjects());
    return buildArrangePiecesMenu(
      {
        canArrange: true,
        selected: chosen.length,
        canArrangeAll: this.arrangeable.canArrangeAll(),
        overlapping: this.arrangeable.overlapping().length,
      },
      {
        arrangeSelected: () => void this.run((arrange) => arrange.arrangeAt(position, chosen), 'arranged'),
        arrangeAll: () => void this.run((arrange) => arrange.arrangeAllAt(position), 'arranged'),
        shiftApart: () => void this.run((arrange) => arrange.shiftApart(), 'shifted'),
      },
      this.t
    );
  }

  /** Fetches what lines pieces up, where it has not been, and tells what came of what was asked of it. */
  private async run(
    act: (arrange: PieceArrangeService) => ArrangeOutcome,
    done: 'arranged' | 'shifted'
  ): Promise<void> {
    let arrange: PieceArrangeService;
    try {
      const loaded = await trackLazyLoad(import('@axe/application/tabletop/piece-arrange.service'));
      arrange = this.injector.get(loaded.PieceArrangeService);
    } catch {
      return this.loadFailureNotice();
    }
    this.history.record(() => this.tell(act(arrange), done));
  }

  private tell(outcome: ArrangeOutcome, done: 'arranged' | 'shifted'): void {
    const lines: string[] = [];
    if (outcome.moved > 0) lines.push(this.t(`feature.tabletop.arrange.${done}`, { count: outcome.moved }));
    if (outcome.left > 0) lines.push(this.t('feature.tabletop.arrange.noRoom', { count: outcome.left }));
    if (lines.length === 0) return;
    const takeBack = outcome.moved > 0 ? this.history.takingBack() : null;
    const action = takeBack ? { label: this.t('feature.tabletop.arrange.undo'), run: takeBack } : undefined;
    this.snackbar.show(lines.join(this.t('feature.tabletop.arrange.separator')), { action, ms: ARRANGE_NOTICE_MS });
  }
}
