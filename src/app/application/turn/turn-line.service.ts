import { computed, inject, Injectable } from '@angular/core';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { type TurnLineEntry, turnLineOf } from '@axe/domain/tabletop/turn-queue';

/**
 * The turns to come as this reader is shown them, and who takes their turn in another's, neither of them
 * naming what the dark or the fog is keeping back.
 */
@Injectable({ providedIn: 'root' })
export class TurnLineService {
  private readonly turnOrder = inject(TurnOrderService);
  private readonly inventory = inject(GameObjectInventoryService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly store = inject(ObjectStore);
  private readonly vision = inject(VisionService);

  /** The line from the turn being taken on, empty before the first round (see `turnLineOf`). */
  readonly entries = computed<readonly TurnLineEntry[]>(() => {
    const coming = this.turnOrder.coming();
    const { round, currentIdentifier: current } = this.turnOrder.progress();
    this.inventory.inventoryVersion();
    this.objectChange.trackMyCursor();
    return turnLineOf(coming, {
      current,
      round,
      isListed: (identifier) => {
        const piece = this.pieceOf(identifier);
        return piece !== null && this.vision.mayBeListed(piece);
      },
      sideOf: this.sideOf(),
    });
  });

  /**
   * The pieces this reader can see that take their turn in another's and are drawn on its face, under
   * the one whose turn it is: everyone who does but the parts listed along their body ({@link partsAlong}).
   */
  readonly companions = computed<ReadonlyMap<string, GameCharacter[]>>(() =>
    this.listed(this.turnOrder.aboardByCarrier())
  );

  /**
   * The parts this reader can see that are listed right after their body and act in its turn, under the
   * body (see `TurnOrderService.partsAlongByBody`).
   */
  readonly partsAlong = computed<ReadonlyMap<string, GameCharacter[]>>(() =>
    this.listed(this.turnOrder.partsAlongByBody())
  );

  /** The pieces under each key that this reader may be told of, leaving out a key with none. */
  private listed(groups: ReadonlyMap<string, readonly GameCharacter[]>): ReadonlyMap<string, GameCharacter[]> {
    this.inventory.inventoryVersion();
    this.objectChange.trackMyCursor();
    const shown = new Map<string, GameCharacter[]>();
    for (const [key, pieces] of groups) {
      const listed = pieces.filter((piece) => this.vision.mayBeListed(piece));
      if (listed.length > 0) shown.set(key, listed);
    }
    return shown;
  }

  /** The piece an identifier is of, or null for none. */
  pieceOf(identifier: string): GameCharacter | null {
    const piece = this.store.get(identifier);
    return piece instanceof GameCharacter ? piece : null;
  }

  /** The side each piece stands on as the round gathers them, or nothing where it does not go side by side. */
  private sideOf(): ((identifier: string) => string | null) | undefined {
    this.objectChange.versionOf('Config')();
    this.objectChange.collectionOf('party')();
    if (this.turnOrder.turnOrderMode !== 'faction') return undefined;
    const sides = new Map(
      this.turnOrder.orderedSides().flatMap(({ side, members }) => members.map(({ identifier }) => [identifier, side]))
    );
    return (identifier) => sides.get(identifier) ?? null;
  }
}
