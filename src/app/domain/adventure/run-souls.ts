import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { gearAtWork } from '@axe/domain/adventure/run-gear';
import type { RunPouch } from '@axe/domain/adventure/run-pouch';
import { type FighterKept, readFightersKept } from '@axe/domain/adventure/run-records';
import type { Battle, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { asChosen } from '@axe/domain/rules5e/choosing-afresh';
import { housedAs, soulOf } from '@axe/domain/rules5e/jar-bodies';
import { isInJar } from '@axe/domain/rules5e/magic-jar';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { asTheyGo } from '@axe/domain/rules5e/worn-in-shape';

/** What tells what those of an adventure are while a soul of theirs is out of its body. */
export interface SoulsKept {
  readonly kept: Readonly<Record<string, FighterKept>>;
  /** What one is of itself, by its mark. */
  readonly ownOf: (mark: string) => Creature | undefined;
  readonly edition: RulesEdition;
  readonly standing: readonly StandingSpell[];
  readonly spellOf: Battle['spellOf'];
  readonly pouch: RunPouch;
}

/** Where the soul of each of those of an adventure is, by their marks. */
type Souls = Readonly<Record<string, Pick<Fighter, 'outside'>>>;

/** Whoever has on them what was worn by another as that one's soul or their own left its body, each with that other. */
function wearersOf(souls: Souls): [who: string, whose: string][] {
  return Object.entries(souls).flatMap(([mark, { outside }]): [string, string][] => {
    if (!outside) return [];
    return [[outside.left, mark], ...(outside.host === undefined ? [] : [[mark, outside.host] as [string, string]])];
  });
}

/** The pouch with what some wear taken from them and had by others instead. */
function handedOver(pouch: RunPouch, pairs: readonly (readonly [from: string, to: string])[]): RunPouch {
  const from = new Set(pairs.map(([one]) => one));
  const left = Object.entries(pouch.worn).filter(([mark]) => !from.has(mark));
  const had = pairs.flatMap(([one, to]) => (Object.hasOwn(pouch.worn, one) ? [[to, pouch.worn[one]] as const] : []));
  return { ...pouch, worn: Object.fromEntries([...left, ...had]) };
}

/**
 * The pouch with what is worn told of whoever has it on them as things stand, and not of whoever's body it is on, as it
 * is kept: of the one in the body of another, of the body one has left, and of nobody in a container.
 */
export function pouchAsWorn(pouch: RunPouch, souls: Souls): RunPouch {
  const pairs = wearersOf(souls);
  return pairs.length > 0
    ? handedOver(
        pouch,
        pairs.map(([who, whose]) => [whose, who])
      )
    : pouch;
}

/** The pouch as it is kept, out of what {@link pouchAsWorn} tells. */
export function pouchAsKept(pouch: RunPouch, souls: Souls): RunPouch {
  const pairs = wearersOf(souls);
  return pairs.length > 0 ? handedOver(pouch, pairs) : pouch;
}

/**
 * What each of those of an adventure is as it stands, by its mark and what it is of itself: a soul in a container, what
 * the body of another makes of the one in it, and everybody else what they are.
 */
export function housingOf(souls: SoulsKept): (mark: string, own: Creature) => Creature {
  const { kept, ownOf, edition, standing, spellOf, pouch } = souls;
  return (mark, own) => {
    const { outside } = kept[mark] ?? {};
    if (!outside) return asTheyGo(own, kept[mark] ?? {}, edition);
    const mind = asChosen(own, kept[mark], spellOf);
    const host = outside.host === undefined ? undefined : ownOf(outside.host);
    if (host && outside.host !== undefined) {
      const gear = gearAtWork(pouchAsWorn(pouch, kept), mark, edition);
      const body = asTheyGo(asChosen(host, kept[outside.host], spellOf), kept[mark], edition);
      return housedAs(body, mind, { edition, isDoffed: outside.doffed, gear });
    }
    return soulOf(mind, standing.find(({ jar, from }) => jar !== undefined && from === mark)?.dc ?? 0);
  };
}

/** Has a fighter read again know what it is of itself, where a soul is out of its body for it. */
export function beOutside(fighter: Fighter, own: Creature, spellOf: Battle['spellOf']): void {
  if (fighter.outside || isInJar(fighter)) fighter.unhoused = asChosen(own, fighter, spellOf);
  if (isInJar(fighter)) fighter.span = 1;
}

/** The marks of those foes of an adventure whose souls are in a container, their bodies up and about for another. */
export function jarredOf(run: DungeonRun): Set<string> {
  const kept = readFightersKept(run.fighters);
  return new Set(Object.keys(kept).filter((mark) => isInJar({ effects: kept[mark].effects ?? [] })));
}
