import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import type { CalledFoes, FightSides } from '@axe/application/adventure/fight-call.service';
import type { RunFight } from '@axe/domain/adventure/run-records';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';

/**
 * Who meets whom in a fight that has just begun, as a reader who sees what the party see is told of it.
 *
 * Foes of one kind are told of together, by what their kind is called. A foe the party do not see is left
 * out, and one whose name is kept back goes by the marks such a name is said as.
 *
 * @param isKnown whether the party know of the foe of a mark
 */
export function fightSidesOf(
  { cast, words }: Pick<AdventureBoard, 'cast' | 'words'>,
  { order }: Pick<RunFight, 'order'>,
  isKnown: (mark: string) => boolean
): FightSides {
  const met = cast.filter(({ mark }) => order.includes(mark));
  const foes = new Map<string, CalledFoes & { readonly might: number }>();
  for (const { mark, piece, band, fighter } of met) {
    if (!band || !isKnown(mark)) continue;
    const { creature } = fighter;
    const name = piece.hideName ? saidNameOf(piece) : words.creature(creature);
    const among = foes.get(name) ?? { picture: pictureOf(piece), name, count: 0, might: 0 };
    foes.set(name, { ...among, count: among.count + 1, might: Math.max(among.might, creature.xp) });
  }
  return {
    heroes: met.filter(({ band }) => !band).map(({ piece }) => pictureOf(piece)),
    foes: [...foes.values()]
      .sort((one, other) => other.might - one.might)
      .map(({ picture, name, count }) => ({ picture, name, count })),
  };
}

/** The address of the picture a piece shows, or an empty string where it has none at hand. */
function pictureOf({ imageFile }: GameCharacter): string {
  return imageFile.isEmpty ? '' : imageFile.url;
}
