import { computed, inject, Injectable, type Signal } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { pictureLookBearerOf, pictureLookOf, statusAilmentLooksOn } from '@axe/domain/character/picture-look-of';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';

/** What a piece's picture shows of its effects, as `pictureLookOf` works it out. */
interface PictureLookShown {
  /** The effects, as a code `readPictureEffects` reads; empty for none. */
  readonly code: string;
  /** The states whose looks show beneath the effects laid by hand, by name, in the order the room lists them. */
  readonly ailments: readonly string[];
}

const NOTHING_SHOWN: PictureLookShown = { code: '', ailments: [] };

/**
 * What a piece's picture shows of the effects laid on it and of the states it wears, as
 * `pictureLookOf` has it, for every surface that draws the piece as it is now: the table, its
 * models, the sheet and the panel the effects are chosen in.
 *
 * Read in a computation, each piece's answer follows whatever it is worked out from: the piece, the
 * body a part shows the effects of, the room's list of states and whether the room asks for their
 * looks, and the buffs of the piece, down to each of them. It is worked out again only once one of
 * them changes, not each time it is asked for, as it is every frame a piece is dragged.
 */
@Injectable({ providedIn: 'root' })
export class PictureLookService {
  private readonly objectChange = inject(ObjectChangeService);
  /** Each piece's answer, kept for as long as the piece is. */
  private readonly shown = new WeakMap<GameCharacter, Signal<PictureLookShown>>();

  /** The effects a piece's picture shows, as a code `readPictureEffects` reads; empty for none. */
  lookOf(piece: GameCharacter): string {
    return this.shownOn(piece)().code;
  }

  /**
   * The states whose looks a piece's picture shows beneath the effects laid on it by hand, by name, in
   * the order the room lists them; none where the room does not ask for them.
   */
  ailmentsShownOn(piece: GameCharacter): readonly string[] {
    return this.shownOn(piece)().ailments;
  }

  private shownOn(piece: GameCharacter): Signal<PictureLookShown> {
    let shown = this.shown.get(piece);
    if (!shown) {
      shown = computed(() => this.workOut(piece), {
        equal: (a, b) => a.code === b.code && a.ailments.join('\n') === b.ailments.join('\n'),
      });
      this.shown.set(piece, shown);
    }
    return shown;
  }

  private workOut(piece: GameCharacter): PictureLookShown {
    this.objectChange.versionOf(piece.identifier)();
    if (piece.isWrittenAsPart) {
      this.objectChange.versionOf(piece.ridingOn)();
      this.objectChange.collectionOf(GameCharacter.aliasName)();
    }
    const bearer = pictureLookBearerOf(piece);
    if (!bearer) return NOTHING_SHOWN;
    this.followLooksOf(bearer);
    return {
      code: pictureLookOf(piece),
      ailments: statusAilmentLooksOn(bearer).map((worn) => worn.name),
    };
  }

  /**
   * Follows what the looks of the states a piece wears are worked out from: the room's list, and
   * where the room asks for them on a piece that shows its buffs, every buff of the piece, or the
   * data its buffs will be put under where it has none yet.
   */
  private followLooksOf(bearer: GameCharacter): void {
    const catalog = StatusAilmentCatalog.inRoom();
    if (!catalog) {
      this.objectChange.collectionOf(StatusAilmentCatalog.aliasName)();
      return;
    }
    this.objectChange.versionOf(catalog.identifier)();
    if (!catalog.showsLooksOnPictures || bearer.hideBuff) return;
    const buffs = bearer.buffDataElement;
    if (buffs) this.objectChange.followTree(buffs);
    else if (bearer.rootDataElement) this.objectChange.versionOf(bearer.rootDataElement.identifier)();
  }
}
