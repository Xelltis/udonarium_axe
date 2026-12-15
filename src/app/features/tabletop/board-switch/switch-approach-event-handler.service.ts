import { DestroyRef, inject, Injectable } from '@angular/core';
import { pieceStepped$, type PieceSteppedEvent } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import {
  answersApproach,
  approachMomentsOf,
  goesOffAt,
  gridCellsHolding,
} from '@axe/domain/tabletop/board-switch/switch-approach';
import type { SwitchMoment } from '@axe/domain/tabletop/board-switch/switch-definition';
import { WHOLE_SWITCH_FACE } from '@axe/domain/tabletop/board-switch/switch-face';
import { hostStandsOn } from '@axe/domain/tabletop/board-switch/switch-host';
import { stepsToReach } from '@axe/domain/tabletop/board-switch/switch-reach';
import { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { moveGridOf } from '@axe/domain/tabletop/move/move-grid';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { SwitchNoticeService } from '@axe/features/tabletop/board-switch/switch-notice.service';
import { SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';

/**
 * Sets off the switches a piece comes near as a hand on this device moves it: those that go off as a
 * walk ends on what they hang over, as it is stepped onto, or as a walk ends beside it, on the table on
 * view, the piece pressing them. Only the whole of a thing goes off so, never a face of a block, and
 * never the piece's own. What a switch asks for is asked as for a press, and its words shown where it
 * is not met; any other refusal passes without a word, as a piece walking past a used switch is told
 * nothing.
 */
@Injectable({ providedIn: 'root' })
export class SwitchApproachEventHandlerService {
  private readonly objectStore = inject(ObjectStore);
  private readonly presses = inject(SwitchPressService);
  private readonly notices = inject(SwitchNoticeService);

  constructor() {
    pieceStepped$.subscribe((event) => this.stepped(event), inject(DestroyRef));
  }

  private stepped(event: PieceSteppedEvent): void {
    const table = TableSelecter.instance.viewTable;
    const piece = this.objectStore.get(event.piece);
    if (!table || table.gridSize <= 0 || table.width <= 0 || table.height <= 0) return;
    if (!(piece instanceof GameCharacter) || piece.location.name !== 'table') return;
    const grid = moveGridOf(table);
    for (const target of this.listening(table)) {
      if (target.parent === piece || !goesOffAt(target.def.when, this.reached(target, grid, event))) continue;
      void this.press(target, piece);
    }
  }

  /** The switches on the table that go off as a piece comes near, on the whole of what they hang under. */
  private listening(table: GameTable): BoardSwitch[] {
    return this.objectStore.getObjects<BoardSwitch>(BoardSwitch.aliasName).filter((held) => {
      const host = held.parent;
      if (!host || held.retired || held.faceName !== WHOLE_SWITCH_FACE || !answersApproach(held.def.when)) return false;
      if (host instanceof TableTrigger) return host.parent === table && host.pressSwitch === held;
      return hostStandsOn(host, table);
    });
  }

  /** The moments a step reached for a switch, by how near its two ends lie to what the switch hangs over. */
  private reached(target: BoardSwitch, grid: CellGrid, event: PieceSteppedEvent): SwitchMoment[] {
    const cells = gridCellsHolding(grid, this.presses.hostOf(target).cells);
    return approachMomentsOf(
      stepsToReach(grid, event.from, cells, 1),
      stepsToReach(grid, event.cell, cells, 1),
      event.ending
    );
  }

  private async press(target: BoardSwitch, piece: GameCharacter): Promise<void> {
    const outcome = await this.presses.press(target, { presser: piece, approach: true });
    if (outcome === 'unmet') this.notices.showAtPointer(this.presses.refusalWords(outcome, target));
  }
}
