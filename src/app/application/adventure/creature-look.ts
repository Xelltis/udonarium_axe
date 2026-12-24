import { BUNDLED_PIECE_MODELS, type BundledPieceModel } from '@axe/core/storage/bundled-models';
import { FOE_LOOKS, type FoeLook } from '@axe/domain/adventure/run-records';
import { creatureCoinUrl } from '@axe/domain/media/creature-coins';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { readTurnedThing, type ThingStuff } from '@axe/domain/rules5e/turned-things';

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
  barbarian: 'barbarian',
  bard: 'bard',
  druid: 'druid',
  monk: 'monk',
  paladin: 'paladin',
  ranger: 'ranger',
  sorcerer: 'sorcerer',
  warlock: 'warlock',
};

/** The creatures that are drawn as another is: the same one by its name in the other edition, or one of its kin. */
const DRAWN_AS: Readonly<Record<string, string>> = {
  androsphinx: 'sphinx-male',
  'animated-chain': 'flying-sword',
  'animated-flying-sword': 'flying-sword',
  'animated-object': 'flying-sword',
  'animated-rug-of-smothering': 'rug-of-smothering',
  'animated-tree': 'treant',
  'azer-sentinel': 'azer',
  'bugbear-stalker': 'bugbear',
  'bugbear-warrior': 'bugbear',
  'centaur-trooper': 'centaur',
  'cult-fanatic': 'cultist-fanatic',
  'draconic-spirit': 'young-red-dragon',
  'floating-disk': 'flying-sword',
  'giant-insect': 'giant-spider',
  'giant-poisonous-snake': 'giant-venomous-snake',
  'giant-sea-horse': 'giant-seahorse',
  'gnoll-warrior': 'gnoll',
  gynosphinx: 'sphinx-female',
  'half-red-dragon-veteran': 'half-dragon',
  'hobgoblin-warrior': 'hobgoblin',
  'kobold-warrior': 'kobold',
  'merfolk-skirmisher': 'merfolk',
  'minotaur-of-baphomet': 'minotaur',
  'otherworldly-steed': 'nightmare',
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
  'unseen-servant': 'invisible-stalker',
  'warrior-veteran': 'veteran',
};

/** What a thing somebody has been turned into is drawn as, by what it is made of: something of that there is a model of. */
const THINGS: Readonly<Record<ThingStuff, string>> = {
  cloth: 'prop_flourSacks',
  glass: 'prop_crystalPedestal',
  wood: 'prop_crate',
  stone: 'rock_boulder',
  iron: 'prop_anvil',
  mithral: 'prop_candelabra',
  adamantine: 'prop_safe',
};

/**
 * What a creature is drawn as: the bundled figure of its kind where there is one, and a picture of it
 * where there is none, rather than the figure of something it is not.
 */
export function lookOf({ id }: Pick<Creature, 'id'>): CreatureLook {
  const thing = readTurnedThing(id);
  if (thing) return { url: `./assets/images/model-pictures/${THINGS[thing.stuff]}.icon.webp` };
  const word = id.split('-').find((part) => part in FIGURES);
  if (!word) return { url: `./assets/images/foes/${DRAWN_AS[id] ?? id}.webp` };
  const model = FIGURES[word];
  return { url: `./assets/images/piece_${model}_3d.webp`, model };
}

/**
 * What a foe of an adventure is drawn as: as the creature it is (see `lookOf`), or as the coin of its kind, but for one
 * turned into a thing, which is no creature.
 */
export function foeLookOf(creature: Pick<Creature, 'id' | 'type'>, look: FoeLook): CreatureLook {
  return look === 'coins' && !readTurnedThing(creature.id) ? { url: creatureCoinUrl(creature.type) } : lookOf(creature);
}

/** What a piece is drawn as: its picture and its model, by their identifiers, the model's empty for none. */
export interface Worn {
  readonly picture: string;
  readonly model: string;
}

/**
 * What a foe the run made is to be drawn as now that the run draws its foes so, or null where it is to be
 * left as it is: drawn so already, or wearing a picture or a model somebody gave it by hand, which no choice
 * of the run's is to take from them. What the run gives a foe is the picture and the model of the creature
 * it is, or the coin of its kind, which has no model.
 */
export function rewornOf(worn: Worn, creature: Pick<Creature, 'id' | 'type'>, look: FoeLook): Worn | null {
  const given = FOE_LOOKS.map((one) => wornOf(foeLookOf(creature, one)));
  if (!given.some(({ picture }) => picture === worn.picture)) return null;
  if (worn.model !== '' && !given.some(({ model }) => model === worn.model)) return null;
  const wanted = wornOf(foeLookOf(creature, look));
  return wanted.picture === worn.picture && wanted.model === worn.model ? null : wanted;
}

function wornOf({ url, model }: CreatureLook): Worn {
  return { picture: url, model: model ? BUNDLED_PIECE_MODELS[model] : '' };
}
