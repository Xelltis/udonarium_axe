import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { CastPlaceMakingService } from '@axe/application/tabletop/cast-place/cast-place-making.service';
import { closeWhenOffTheTable } from '@axe/application/ui/close-when-off-the-table';
import { clamp } from '@axe/core/util/clamp';
import { BenchTakes, benchTakesOf, isBench, isMastersBench } from '@axe/domain/tabletop/cast-place/cast-place';
import { DEEPEST_PLACE, WIDEST_BENCH } from '@axe/domain/tabletop/cast-place/cast-place-rect';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The settings of a place for characters on the table: what it is called, how large it is and its
 * colour, and for a bench whom it takes in and who sees it. Each is written to the board as it is
 * changed.
 */
@Component({
  selector: 'cast-place-settings',
  templateUrl: './cast-place-settings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
})
export class CastPlaceSettingsComponent {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly making = inject(CastPlaceMakingService);

  private readonly target = signal<WhiteBoard | null>(null);

  protected readonly widest = WIDEST_BENCH;
  protected readonly deepest = DEEPEST_PLACE;
  protected readonly takers: readonly BenchTakes[] = ['any', 'pc', 'npc'];
  protected readonly sights = [
    { value: '', name: 'everyone' },
    { value: 'gm', name: 'master' },
  ] as const;

  constructor() {
    closeWhenOffTheTable(() => {
      const board = this.target();
      return board ? this.permission.canHandle(board) : this.permission.canEditTabletop();
    });
  }

  /** Points the settings at a place. */
  bindTo(board: WhiteBoard): void {
    this.target.set(board);
  }

  /** The place being set, read again as it changes here or at another seat. */
  protected readonly board = computed(
    () => {
      const board = this.target();
      if (board) this.objectChange.versionOf(board.identifier)();
      return board;
    },
    { equal: () => false }
  );

  protected readonly isBench = computed(() => {
    const board = this.board();
    return board !== null && isBench(board);
  });
  protected readonly takes = computed<BenchTakes>(() => {
    const board = this.board();
    return board ? benchTakesOf(board) : 'any';
  });
  protected readonly isMasters = computed(() => {
    const board = this.board();
    return board !== null && isMastersBench(board);
  });
  /** Whether this seat may say who sees a bench, which is the master's to say. */
  protected readonly setsSight = computed(() => this.permission.isGameMaster());
  /** Whether the place stands on every table of the room (`WhiteBoard.standsOnEveryTable`). */
  protected readonly everyTable = computed(() => this.board()?.standsOnEveryTable ?? false);
  /** Whether this seat may set the place on every table, which changes what every table shows. */
  protected readonly setsTables = computed(() => this.permission.canEditBoard());

  protected rename(name: string): void {
    const board = this.target();
    if (board) board.name = name;
  }

  protected takeIn(takes: BenchTakes): void {
    const board = this.target();
    if (board) board.benchTakes = takes === 'any' ? '' : takes;
  }

  protected showTo(seenBy: '' | 'gm'): void {
    const board = this.target();
    if (board && this.permission.isGameMaster()) board.benchSeenBy = seenBy;
  }

  protected standOnEveryTable(every: boolean): void {
    const board = this.target();
    if (board && this.permission.canEditBoard()) board.standsOnEveryTable = every;
  }

  protected paint(colour: string): void {
    const board = this.target();
    if (board) board.color = colour;
  }

  protected widen(value: number): void {
    const board = this.target();
    if (board && Number.isFinite(value)) board.width = clamp(Math.round(value), 1, WIDEST_BENCH);
  }

  /** Makes the place so many cells deep, as `CastPlaceMakingService.deepen` does. */
  protected deepen(value: number): void {
    const board = this.target();
    if (board && Number.isFinite(value)) this.making.deepen(board, value);
  }
}
