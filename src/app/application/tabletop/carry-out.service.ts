import { inject, Injectable } from '@angular/core';
import { CardGameService } from '@axe/application/card/card-game.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { DiceRollService } from '@axe/application/dice/dice-roll.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import type { GameObject } from '@axe/core/sync/game-object';
import { Card } from '@axe/domain/card/card';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { isWithheldHere } from '@axe/domain/tabletop/withheld';

/**
 * Why a thing may not be taken out of the room by this seat: some of it never came, being withheld by a room
 * server; it is a card or a die whose face this seat may not read; it is a die sealed, whose face is in this
 * browser alone and would not go along; or what it says is kept from this seat.
 */
export type CarryOutRefusal = 'withheld' | 'faceHidden' | 'sealed' | 'undisclosed';

/** What the reader is told of a thing that may not be saved, by why. */
export const SAVE_REFUSED: Readonly<Record<CarryOutRefusal, string>> = {
  withheld: 'feature.inventory.sheet.saveWithheld',
  faceHidden: 'feature.inventory.sheet.saveFaceHidden',
  sealed: 'feature.inventory.sheet.saveSealed',
  undisclosed: 'feature.inventory.sheet.saveUndisclosed',
};

/**
 * Whether a thing may be taken out of the room as this seat holds it, saved to a file or put on the shelf,
 * where it would tell all it is to whoever opens it.
 */
@Injectable({ providedIn: 'root' })
export class CarryOutService {
  private readonly cardGame = inject(CardGameService);
  private readonly diceRoll = inject(DiceRollService);
  private readonly disclosure = inject(DisclosureService);
  private readonly names = inject(PieceNameService);

  /** Why this seat may not take a thing out, the parts that go with a piece included, or null where it may. */
  refusalOf(object: GameObject): CarryOutRefusal | null {
    const whole = object instanceof GameCharacter ? [object, ...object.partsAlong()] : [object];
    if (whole.some((one) => isWithheldHere(one))) return 'withheld';
    if (object instanceof Card && !this.cardGame.canReadFront(object)) return 'faceHidden';
    if (object instanceof DiceSymbol && !this.diceRoll.readsFace(object)) return 'faceHidden';
    if (object instanceof DiceSymbol && object.isSealed) return 'sealed';
    return whole.some((one) => this.isKept(one)) ? 'undisclosed' : null;
  }

  private isKept(object: GameObject): boolean {
    if (object instanceof GameCharacter) return !this.disclosure.canView(object) || this.names.isKept(object);
    return object instanceof TextNote && !this.disclosure.canView(object);
  }
}
