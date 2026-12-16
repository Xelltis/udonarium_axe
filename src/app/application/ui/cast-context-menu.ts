import { TranslateFn } from '@axe/application/i18n/translate.token';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import type { GameCharacter } from '@axe/domain/character/game-character';

/** The way a piece's menu offers to move it: into the scene, or back to a bench. */
export type CastMove = 'enter' | 'leave';

/** What says which ways each piece may go, and takes them there. */
export interface CastMover {
  movesOf(piece: GameCharacter): readonly CastMove[];
  move(pieces: readonly GameCharacter[], way: CastMove): void;
}

/**
 * The entries that bring pieces into the scene and send them back to a bench: for one piece each way it
 * may go, and for several each way any of them may, with how many it takes. None on a table with no place for
 * characters.
 */
export function buildCastMenu(pieces: readonly GameCharacter[], mover: CastMover, t: TranslateFn): ContextMenuAction[] {
  return (['enter', 'leave'] as const).flatMap((way) => {
    const going = pieces.filter((piece) => mover.movesOf(piece).includes(way));
    if (going.length < 1) return [];
    const name =
      pieces.length > 1
        ? t(`feature.castPlace.menu.${way}All`, { count: going.length })
        : t(`feature.castPlace.menu.${way}`);
    return [{ name, action: () => mover.move(going, way) }];
  });
}
