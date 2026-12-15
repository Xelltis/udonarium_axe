import { computed, inject, Injectable } from '@angular/core';
import { ReplayStateService } from '@axe/application/replay/replay-state.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { PieceOverlayPreferenceService } from '@axe/application/ui/piece-overlay-preference.service';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Coin } from '@axe/domain/coin/coin';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { BoardStash } from '@axe/domain/tabletop/board-switch/concealment';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { RangeArea } from '@axe/domain/tabletop/range';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';

/** A kind of thing, as its class names it. */
type KindOf<T> = abstract new (...args: never[]) => T;

/**
 * The things the master has put out of sight that this seat draws faint where they stood, for the
 * master to see and press what hangs on them: those of the table in view this seat knows of (the
 * master all of them, a player only its own; see `ConcealmentService.isKnownHere`). A block, a cover,
 * a picture laid on the floor, a light, a white board or an ambience is of a table while it is in
 * that table's stash; a piece, a note, a die, a coin, a deck, a card, a range, a ruler or an effect
 * stands on whatever table is in view, as it does on the table.
 *
 * None are drawn while this seat has them hidden from the display menu
 * (`PieceOverlayPreferenceService.faintConcealed`), while the master looks at the table as a player
 * would (`VisionService.previewAsUserId`), or while a recording's board is shown in place of the
 * table (`ReplayStateService.isBoardMode`).
 *
 * They are drawn and pressed alone: what goes on on the table, as where a piece may move, what a
 * light or the eye reaches and what a range takes in, is worked out from the table as it stands, which
 * holds nothing put out of sight.
 */
@Injectable({ providedIn: 'root' })
export class FaintConcealedService {
  private readonly concealment = inject(ConcealmentService);
  private readonly overlay = inject(PieceOverlayPreferenceService);
  private readonly vision = inject(VisionService);
  private readonly replay = inject(ReplayStateService);
  private readonly objectChange = inject(ObjectChangeService);

  /** Whether this seat draws what is out of sight faint just now, as it knows of any. */
  readonly drawn = computed(
    () => this.overlay.faintConcealed() && this.vision.previewAsUserId() === null && !this.replay.isBoardMode()
  );

  /** Every thing this seat draws faint now, in the order `ConcealmentService.concealed` lists them. */
  readonly things = computed<readonly TabletopObject[]>(
    () => {
      if (!this.drawn()) return [];
      this.objectChange.versionOf(TableSelecter.instance.identifier)();
      const table = TableSelecter.instance.viewTable;
      return this.concealment
        .concealed()
        .filter((thing) => standsOn(thing, table) && this.concealment.isKnownHere(thing));
    },
    { equal: sameThings }
  );

  readonly terrains = this.ofKind(Terrain);
  readonly floorPictures = this.ofKind(FloorPicture);
  readonly masks = this.ofKind(GameTableMask);
  readonly lights = this.ofKind(LightSource);
  readonly characters = this.ofKind(GameCharacter);
  readonly notes = this.ofKind(TextNote);
  readonly dice = this.ofKind(DiceSymbol);
  readonly coins = this.ofKind(Coin);
  readonly stacks = this.ofKind(CardStack);
  readonly cards = this.ofKind(Card);
  readonly ranges = this.ofKind(RangeArea);

  /** Whether a thing is one this seat draws faint now. */
  isFaint(identifier: string): boolean {
    return this.things().some((thing) => thing.identifier === identifier);
  }

  /** The things of a kind this seat draws faint now, read again only as those of the kind change. */
  private ofKind<T extends TabletopObject>(kind: KindOf<T>) {
    return computed<readonly T[]>(() => this.things().filter((thing): thing is T => thing instanceof kind), {
      equal: sameThings,
    });
  }
}

/**
 * Whether a thing put out of sight was put out of sight on a table: one in a stash, on the table that
 * holds the stash; one standing where it stands, on any table, as it stands on any table in view.
 */
function standsOn(thing: TabletopObject, table: GameTable | null): boolean {
  const stash = thing.parent;
  if (!(stash instanceof BoardStash)) return table !== null;
  return table !== null && stash.parent === table;
}

function sameThings(a: readonly TabletopObject[], b: readonly TabletopObject[]): boolean {
  return a.length === b.length && a.every((thing, index) => thing === b[index]);
}
