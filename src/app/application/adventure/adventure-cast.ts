import { addOrderItem, makeCreaturePiece } from '@axe/application/adventure/adventure-sheet';
import { type CreatureLook, foeLookOf, lookOf } from '@axe/application/adventure/creature-look';
import type { RulesShelf } from '@axe/application/adventure/rules-library.service';
import type { RulesWords } from '@axe/application/adventure/rules-words';
import type { TranslateFn } from '@axe/application/i18n/translate.token';
import { BUNDLED_PIECE_MODELS } from '@axe/core/storage/bundled-models';
import type { ImageStorage } from '@axe/core/storage/image-storage';
import { seedOf } from '@axe/core/util/seeded-random';
import type { PlannedBand } from '@axe/domain/adventure/adventure-bands';
import { settleOwnSheet } from '@axe/domain/adventure/own-hero';
import { type RulesKey, writeRulesKey } from '@axe/domain/adventure/rules-key';
import type { ReadyHero } from '@axe/domain/adventure/run-began';
import type { FoeLook } from '@axe/domain/adventure/run-records';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { fileUntaggedImage } from '@axe/domain/media/image-tagging';
import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { applyLightPreset, LightPreset, VisionType } from '@axe/domain/tabletop/vision-types';

/** What the pieces of an adventure are made with. */
export interface CastTools {
  readonly shelf: RulesShelf;
  readonly words: RulesWords;
  readonly t: TranslateFn;
  readonly images: ImageStorage;
  /** What the foes are drawn as, each as the creature it is where nothing is said. */
  readonly foeLook?: FoeLook;
}

/** How far one of the party makes out the ground about it with no light to see by, in cells, at the least. */
const HERO_SIGHT_CELLS = 1;

/** Who of the party carries the light: one with a hand free for it, who stands by the others. */
const LIGHT_BEARER: AdventurerRole = 'cleric';

/**
 * Makes the party by the rules, each with eyes to open the map by, and a light for those who carry one.
 * Where more than one goes by the name of their role, they are numbered, so that a line of chat names one
 * of them and no other.
 */
export function makeHeroes(heroes: readonly ReadyHero[], party: string, tools: CastTools): GameCharacter[] {
  const nameless = heroes.filter(({ name }) => !name?.trim());
  return heroes.map((hero) => {
    const alike = nameless.filter(({ role }) => role === hero.role);
    const number = alike.length > 1 ? alike.indexOf(hero) + 1 : 0;
    return makeHero(hero, number, party, tools);
  });
}

/**
 * Has a character somebody brings of their own be one of the party: played by its sheet, with an item for
 * what it rolls for who acts first, and eyes to open the map by. Whoever asks has taken down before how it
 * stood (see `takeDownPiece`).
 */
export function bringHero(piece: GameCharacter, party: string, { shelf, t }: CastTools): void {
  settleOwnSheet(piece);
  addOrderItem(piece, t);
  piece.rulesKey = writeRulesKey({ edition: shelf.edition, own: true });
  piece.partyIdentifier = party;
  piece.visionRange = Math.max(Number(piece.visionRange) || 0, HERO_SIGHT_CELLS);
}

/** Has the last of a party carry a torch, where none of them has a light. */
export function lightTheWay(party: readonly GameCharacter[]): void {
  if (party.length > 0 && !party.some(({ lightEnabled }) => lightEnabled)) giveTorch(party[party.length - 1]);
}

function giveTorch(piece: GameCharacter): void {
  applyLightPreset(piece, LightPreset.TORCH);
  piece.lightEnabled = true;
}

function makeHero({ role, level, name }: ReadyHero, number: number, party: string, tools: CastTools): GameCharacter {
  const seed = (seedOf(`${party}/${role}/${number}`) >>> 0).toString(36);
  const key: RulesKey = { edition: tools.shelf.edition, role, level, seed };
  const creature = tools.shelf.creatureOf(key)!;
  const called = tools.words.creature(creature);
  const hero = make(creature, key, name?.trim() || (number > 0 ? `${called} ${number}` : called), tools);
  hero.partyIdentifier = party;
  hero.visionRange = HERO_SIGHT_CELLS;
  if (role === LIGHT_BEARER) giveTorch(hero);
  return hero;
}

/**
 * Makes the foes of a floor, band by band, where they are set out. Those of one kind are numbered through
 * the whole floor, so that a line of chat names one of them and no other: on from those there before, where
 * some come later, whose kinds are told one by one.
 *
 * Nobody is told of them until they are met: they are in no list of pieces and take no turns, and their
 * eyes open nobody's map.
 */
export function makeFoes(
  bands: readonly Pick<PlannedBand, 'foes'>[],
  columns: number,
  cellPx: number,
  party: string,
  tools: CastTools,
  before: readonly string[] = []
): GameCharacter[][] {
  const told = countsOf(before);
  const many = countsOf([...before, ...bands.flatMap(({ foes }) => foes.map(({ creature }) => creature.id))]);
  return bands.map(({ foes }) =>
    foes.map(({ creature, at }) => {
      const number = (told.get(creature.id) ?? 0) + 1;
      told.set(creature.id, number);
      const called = tools.words.creature(creature);
      const name = many.get(creature.id)! > 1 ? `${called} ${number}` : called;
      const key = { edition: tools.shelf.edition, monster: creature.id };
      const foe = make(creature, key, name, tools, foeLookOf(creature, tools.foeLook ?? 'pictures'));
      foe.isNpc = true;
      foe.hideInventory = true;
      foe.partyIdentifier = party;
      foe.visionType = VisionType.BLIND;
      foe.location = { name: 'table', x: (at % columns) * cellPx, y: Math.floor(at / columns) * cellPx };
      return foe;
    })
  );
}

/** Where and as whose one a spell calls up is made. */
export interface CalledAsked {
  readonly name: string;
  /** The cell it comes to stand on, of a floor so many cells wide, each so many pixels across. */
  readonly at: number;
  readonly columns: number;
  readonly cellPx: number;
  /** The side it is of, and whether that is the foes'. */
  readonly party: string;
  readonly isFoe: boolean;
}

/**
 * Makes one a spell calls up where it comes to stand: drawn as the creature it is, or as the foes are drawn
 * where it is one of theirs, and with eyes to open the map by where it goes with the party.
 */
export function makeCalled(
  creature: Creature,
  { name, at, columns, cellPx, party, isFoe }: CalledAsked,
  tools: CastTools
): GameCharacter {
  const key = { edition: tools.shelf.edition, monster: creature.id };
  const look = isFoe ? foeLookOf(creature, tools.foeLook ?? 'pictures') : lookOf(creature);
  const piece = make(creature, key, name, tools, look);
  piece.partyIdentifier = party;
  piece.location = { name: 'table', x: (at % columns) * cellPx, y: Math.floor(at / columns) * cellPx };
  if (isFoe) {
    piece.isNpc = true;
    piece.visionType = VisionType.BLIND;
  } else {
    piece.visionRange = HERO_SIGHT_CELLS;
  }
  return piece;
}

function make(
  creature: Creature,
  key: RulesKey,
  name: string,
  tools: CastTools,
  { url, model }: CreatureLook = lookOf(creature)
): GameCharacter {
  const imageIdentifier = registerPicture(url, tools.images);
  const piece = makeCreaturePiece(creature, { key, name, imageIdentifier, t: tools.t, words: tools.words });
  if (model) piece.modelIdentifier = BUNDLED_PIECE_MODELS[model];
  return piece;
}

/** Has the library hold a picture of the tool's own, kept at a path, and gives back what it is known by. */
export function registerPicture(url: string, images: ImageStorage): string {
  const image = images.get(url) ?? images.add(url);
  fileUntaggedImage(image.identifier, '');
  return image.identifier;
}

function countsOf(kinds: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const kind of kinds) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  return counts;
}
