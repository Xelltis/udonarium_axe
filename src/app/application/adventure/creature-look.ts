import type { BundledPieceModel } from '@axe/core/storage/bundled-models';
import type { Creature } from '@axe/domain/rules5e/rules-data';

/** What a creature of the rules is drawn as. */
export interface CreatureLook {
  /** Where its picture is served from, beside the page. */
  readonly url: string;
  /** The bundled model it is drawn as on a table drawn on a canvas, where one is of its kind. */
  readonly model?: BundledPieceModel;
}

/** The kinds of creature the app bundles a figure of, by a word of their ids. */
const FIGURES: Readonly<Record<string, BundledPieceModel>> = {
  goblin: 'goblin',
  orc: 'orc',
  golem: 'golem',
  knight: 'knight',
  fighter: 'knight',
  cleric: 'warrior',
  rogue: 'thief',
  wizard: 'wizard',
};

/**
 * What a creature is drawn as: the bundled figure of its kind where there is one, and a round piece
 * with the crest of its type where there is none, rather than the figure of something it is not.
 */
export function lookOf({ id, type }: Pick<Creature, 'id' | 'type'>): CreatureLook {
  const word = id.split('-').find((part) => part in FIGURES);
  if (!word) return { url: `./assets/images/creatures/${type}.webp` };
  const model = FIGURES[word];
  return { url: `./assets/images/piece_${model}_3d.webp`, model };
}
