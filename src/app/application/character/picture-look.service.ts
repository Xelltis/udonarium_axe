import { computed, inject, Injectable, type Signal } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { writePictureEffects } from '@axe/domain/character/picture-effect';
import { pictureLookBearerOf, pictureLookOf, statusAilmentLooksOn } from '@axe/domain/character/picture-look-of';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { type PictureLookFromState, pictureLooksFromStates } from '@axe/domain/character/status-ailment-looks';

/** What a piece's picture shows of its effects, as `pictureLookOf` works it out. */
interface PictureLookShown {
  /** The effects, as a code `readPictureEffects` reads; empty for none. */
  readonly code: string;
  /** The states whose looks show beneath the effects laid by hand, by name, in the order the room lists them. */
  readonly ailments: readonly string[];
  /** The effects those states show where nothing laid by hand covers their family, each with its state. */
  readonly fromStates: readonly PictureLookFromState[];
}

const NOTHING_SHOWN: PictureLookShown = { code: '', ailments: [], fromStates: [] };

/**
 * What a piece's picture shows of the effects laid on it and of the states it wears, as
 * `pictureLookOf` has it, for every surface that draws the piece as it is now: the table, its
 * models, the sheet and the panel the effects are chosen in.
 *
 * Read in a computation, each piece's answer follows whatever it is worked out from: the piece, the
 * body a part shows the effects of, and the room's list of states and whether the room asks for
 * their looks. A piece's version moves with its buffs too, however deep they lie under it. It is
 * worked out again only once one of them changes, not each time it is asked for, as it is every
 * frame a piece is dragged.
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

  /**
   * The effects the looks of the states a piece wears show on its picture where nothing laid by hand
   * covers their family, each with the state it comes from (`pictureLooksFromStates`); none where the
   * room does not ask for them.
   */
  looksFromStatesOn(piece: GameCharacter): readonly PictureLookFromState[] {
    return this.shownOn(piece)().fromStates;
  }

  private shownOn(piece: GameCharacter): Signal<PictureLookShown> {
    let shown = this.shown.get(piece);
    if (!shown) {
      shown = computed(() => this.workOut(piece), {
        equal: (a, b) =>
          a.code === b.code &&
          a.ailments.join('\n') === b.ailments.join('\n') &&
          fromStatesKey(a.fromStates) === fromStatesKey(b.fromStates),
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
    const worn = statusAilmentLooksOn(bearer);
    return {
      code: pictureLookOf(piece),
      ailments: worn.map((one) => one.name),
      fromStates: pictureLooksFromStates(`${bearer.pictureEffects ?? ''}`, worn),
    };
  }

  /**
   * Follows what the looks of the states a piece wears are worked out from: the room's list, and the
   * piece, whose version moves with every buff put on, changed or taken off anywhere beneath it.
   */
  private followLooksOf(bearer: GameCharacter): void {
    this.objectChange.versionOf(bearer.identifier)();
    const catalog = StatusAilmentCatalog.inRoom();
    if (!catalog) {
      this.objectChange.collectionOf(StatusAilmentCatalog.aliasName)();
      return;
    }
    this.objectChange.versionOf(catalog.identifier)();
  }
}

/** The effects from states as one text, the same for the same effects from the same states. */
function fromStatesKey(fromStates: readonly PictureLookFromState[]): string {
  return fromStates.map((one) => `${one.from}\t${writePictureEffects([one.effect])}`).join('\n');
}
