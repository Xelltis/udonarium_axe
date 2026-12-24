import {
  isLeftOpen,
  type Settled,
  settledByDraw,
  settledOf,
  withSettled,
  wordsOfSettled,
} from '@axe/domain/rules5e/left-open';
import type {
  Creature,
  CreatureAction,
  DamageKind,
  DamageRoll,
  HitEffect,
  RulesEdition,
  Spell,
} from '@axe/domain/rules5e/rules-data';

/** An effect with the harm of it that may be of any of several kinds be of the one told. */
function ofKind<Effect extends HitEffect | undefined>(effect: Effect, kind: DamageKind): Effect {
  if (!effect?.damage) return effect;
  const settled = (one: DamageRoll): DamageRoll => (Array.isArray(one.type) ? { ...one, type: kind } : one);
  return { ...effect, damage: effect.damage.map(settled) };
}

/** What a creature does as one of a draconic origin does it. */
function doneByOrigin(action: CreatureAction, kind: DamageKind): CreatureAction {
  if (action.kind === 'attack') return { ...action, hit: ofKind(action.hit, kind) };
  return action.kind === 'save' ? { ...action, fail: ofKind(action.fail, kind) } : action;
}

/** What stands between the words of what is settled of a creature, which is in none of them. */
const AND = '+';
/** What is written where nothing is settled of a creature its book leaves something open of: none of the words there are. */
const NOTHING = 'none';

/** The words of what is settled of a creature, as written of it (see `Creature.variant`). */
export function settledWords(written = ''): string[] {
  return written.split(AND).filter((one) => one !== '');
}

/** Writes what is settled of a creature, which is never blank, so as to tell that something is open of it. */
export function writeSettled(settled: Settled): string {
  return wordsOfSettled(settled).join(AND) || NOTHING;
}

/** The creatures of a book with nothing told of what is left open of them, each made once. */
const UNTOLD = new WeakMap<Creature, Creature>();

/**
 * A creature with all its book leaves the game master to settle settled as written: which of its kinds it is (see
 * `Creature.variants`), and what else is left open of it (see `LeftOpen`), each the first there is to pick where nothing
 * is told or nothing it could be. One of which nothing is left open is as it was, and so is one settled already. The
 * spells it may know of besides are out of the book given.
 */
export function inVariant(creature: Creature, written?: string, book: readonly Spell[] = []): Creature {
  if (!isLeftOpen(creature)) return creature;
  const known = written === undefined ? UNTOLD.get(creature) : undefined;
  if (known) return known;
  const settled = settledOf(creature, settledWords(written));
  const made = { ...withSettled(ofVariant(creature, settled.kind), settled, book), variant: writeSettled(settled) };
  if (written === undefined) UNTOLD.set(creature, made);
  return made;
}

/** A creature as the one of its kinds of an id. */
function ofVariant(creature: Creature, id: string | undefined): Creature {
  const { variants } = creature;
  if (!variants || variants.length < 1) return creature;
  const { variants: _variants, ...plain } = creature;
  const { origin, speed, traits = [], actions = [] } = variants.find((one) => one.id === id) ?? variants[0];
  const instead = new Map(actions.map((one) => [one.name, one]));
  const done = creature.actions?.map((one) => instead.get(one.name) ?? one);
  return {
    ...plain,
    ...(speed ? { speed } : {}),
    ...(traits.length > 0 ? { traits: [...(creature.traits ?? []), ...traits] } : {}),
    ...(done ? { actions: origin ? done.map((one) => doneByOrigin(one, origin)) : done } : {}),
    ...(origin ? { resists: [...(creature.resists ?? []), origin] } : {}),
  };
}

/**
 * What is settled of one of a creature by a draw from nought up to one, as written (see `settledByDraw`); nothing for one
 * of which nothing is left open.
 */
export function variantDrawn(creature: Creature, drawn: number, edition: RulesEdition): string | undefined {
  return isLeftOpen(creature) ? writeSettled(settledByDraw(creature, drawn, edition)) : undefined;
}
