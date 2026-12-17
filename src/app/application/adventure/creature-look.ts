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
  knight: 'knight',
  fighter: 'knight',
  cleric: 'warrior',
  rogue: 'thief',
  wizard: 'wizard',
};

/** The creatures that are drawn as another is: the same one by its name in the other edition, or one of its kin. */
const DRAWN_AS: Readonly<Record<string, string>> = {
  androsphinx: 'sphinx-male',
  'animated-flying-sword': 'flying-sword',
  'animated-rug-of-smothering': 'rug-of-smothering',
  'azer-sentinel': 'azer',
  'bugbear-stalker': 'bugbear',
  'bugbear-warrior': 'bugbear',
  'centaur-trooper': 'centaur',
  'cult-fanatic': 'cultist-fanatic',
  'giant-poisonous-snake': 'giant-venomous-snake',
  'giant-sea-horse': 'giant-seahorse',
  'gnoll-warrior': 'gnoll',
  gynosphinx: 'sphinx-female',
  'half-red-dragon-veteran': 'half-dragon',
  'hobgoblin-warrior': 'hobgoblin',
  'kobold-warrior': 'kobold',
  'merfolk-skirmisher': 'merfolk',
  'minotaur-of-baphomet': 'minotaur',
  'poisonous-snake': 'venomous-snake',
  'priest-acolyte': 'acolyte',
  quipper: 'piranha',
  'sahuagin-warrior': 'sahuagin',
  'sea-horse': 'seahorse',
  'shrieker-fungus': 'shrieker',
  'sphinx-of-lore': 'sphinx-female',
  'sphinx-of-valor': 'sphinx-male',
  'succubus-incubus': 'succubus',
  'swarm-of-poisonous-snakes': 'swarm-of-venomous-snakes',
  'swarm-of-quippers': 'swarm-of-piranhas',
  tough: 'thug',
  'warrior-veteran': 'veteran',
};

/**
 * What a creature is drawn as: the bundled figure of its kind where there is one, and a picture of it
 * where there is none, rather than the figure of something it is not.
 */
export function lookOf({ id }: Pick<Creature, 'id'>): CreatureLook {
  const word = id.split('-').find((part) => part in FIGURES);
  if (!word) return { url: `./assets/images/foes/${DRAWN_AS[id] ?? id}.webp` };
  const model = FIGURES[word];
  return { url: `./assets/images/piece_${model}_3d.webp`, model };
}
