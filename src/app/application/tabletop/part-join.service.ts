import { inject, Injectable } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { hasPartLook, type PartLookWritten, PiecePartsService } from '@axe/application/tabletop/piece-parts.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { GameObject } from '@axe/core/sync/game-object';
import type { GameCharacter } from '@axe/domain/character/game-character';

/** A part whose look on a body before was let go of as it joined another, and that look. */
interface LetGo {
  readonly part: GameCharacter;
  readonly was: PartLookWritten;
}

/**
 * Makes pieces parts of a body wherever it is asked for: from the menu of a piece, of several chosen
 * together, from the panel of a body's parts, and at the foot of the screen as a piece is put down on a
 * body that has parts already.
 */
@Injectable({ providedIn: 'root' })
export class PartJoinService {
  private readonly parts = inject(PiecePartsService);
  private readonly names = inject(PieceNameService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * Makes each of the pieces that may be one a part of a body, and gives those that became one. Where
   * how one was drawn on a body before was let go of, says so, with a press that puts it back while it
   * is still a part of this body.
   */
  join(pieces: readonly GameCharacter[], body: GameCharacter): GameCharacter[] {
    const letGo: LetGo[] = [];
    const joined: GameCharacter[] = [];
    GameObject.batch(() => {
      for (const piece of pieces) {
        const was = this.parts.lookOf(piece);
        if (!this.parts.attach(piece, body)) continue;
        joined.push(piece);
        if (hasPartLook(was)) letGo.push({ part: piece, was });
      }
    });
    if (letGo.length > 0) this.tellLetGo(letGo, body);
    return joined;
  }

  /**
   * Offers, at the foot of the screen, to make a piece just put down a part of a body it stands on that
   * has parts already. Nothing over any other piece, as pieces come to stand on one another for much
   * else. Answers whether it offered.
   */
  offer(piece: GameCharacter): boolean {
    const body = this.parts.bodiesFor(piece).find((one) => this.parts.partsOf(one).length > 0);
    if (!body) return false;
    this.snackbar.show(
      this.t('feature.ride.part.offer', { name: this.names.shown(piece), body: this.names.shown(body) }),
      { action: { label: this.t('feature.ride.part.offerAction'), run: () => this.join([piece], body) } }
    );
    return true;
  }

  private tellLetGo(letGo: readonly LetGo[], body: GameCharacter): void {
    const said = (key: string) => this.t(`feature.ride.part.look.${key}`);
    const kinds = [
      letGo.some(({ was }) => was.layer) ? said('lookLayer') : '',
      letGo.some(({ was }) => was.mask) ? said('lookMask') : '',
      letGo.some(({ was }) => was.faces) ? said('lookFaces') : '',
    ].filter((kind) => kind.length > 0);
    const what =
      kinds.length > 1
        ? kinds.slice(0, -1).join(said('lookJoin')) + said('lookJoinLast') + kinds[kinds.length - 1]
        : (kinds[0] ?? '');
    const name = letGo.map(({ part }) => this.names.shown(part)).join(said('lookJoin'));
    this.snackbar.show(this.t('feature.ride.part.look.letGo', { name, what }), {
      action: {
        label: said('putBack'),
        run: () => letGo.forEach(({ part, was }) => this.parts.putBackLook(part, body, was)),
      },
    });
  }
}
