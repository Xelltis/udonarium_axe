import { restLostBy } from '@axe/domain/rules5e/ailing';
import type { Battle, Beat, Corrodible, Fighter, Readied } from '@axe/domain/rules5e/battle';
import { canAct, homeOf } from '@axe/domain/rules5e/battle';
import { followsAny } from '@axe/domain/rules5e/callings';
import { readyInstead } from '@axe/domain/rules5e/readying';
import type { Spell, SpellKnown } from '@axe/domain/rules5e/rules-data';
import { corrodedOf } from '@axe/domain/rules5e/wearing';

/** The spell that makes what has corroded as good as new, which takes a minute for each thing. */
const MENDING = 'mending';

/** The calling whose cantrips are its to change as it finishes a long rest. */
const CHANGES_CANTRIPS = 'wizard';

/** The kinds of cantrip that are of no use in a fight. */
const IDLE_IN_FIGHTS: readonly Spell['kind'][] = ['text', 'works'];

/** A thing of somebody's that has corroded and may be made as good as new. */
export interface Mendable extends Corrodible {
  readonly of: Fighter;
}

/**
 * Has one of a party who knows how to mend make as good as new all that has corroded of what the party wears and
 * holds, but for what is ruined, by the newer book; by the older what corrodes stays so for good. As a long rest is
 * `over`, a wizard readies the cantrip for it where nobody knows it, in place of one that is of no use in a fight.
 */
export function mendAtRest(battle: Battle, over = false): Beat[] {
  const party = battle.fighters.filter((one) => homeOf(one) === 'party' && !one.dead && !one.gone);
  const all = battle.edition === '5.1' ? [] : mendablesOf(party);
  if (all.length < 1) return [];
  const able = party.filter(canAct);
  const known = able.find((one) => knownBy(one).some(({ spell }) => spell === MENDING));
  if (known) return mendAll(known, all);
  const found = over ? cantripToChange(battle, able) : undefined;
  if (!found) return [];
  const { by, change } = found;
  readyInstead(by, change);
  const readied: Beat = { is: 'readied', who: by.id, spell: MENDING, instead: change.instead.spell };
  return [readied, ...mendAll(by, all)];
}

/** Has somebody mend each of some things. */
export function mendAll(by: Fighter, all: readonly Mendable[]): Beat[] {
  return all.map(({ of, ...one }): Beat => {
    mend(of, one);
    return { is: 'mend', who: by.id, whom: of.id, name: MENDING, ...one };
  });
}

/** The spells somebody casts, by whatever it does so. */
function knownBy({ creature }: Fighter): readonly SpellKnown[] {
  return (creature.actions ?? []).flatMap((one) => (one.kind === 'spells' ? one.spells : []));
}

/** What of what some fighters have has corroded and is not ruined, in the order they come. */
export function mendablesOf(fighters: readonly Fighter[]): Mendable[] {
  return fighters.flatMap((of) =>
    corrodedOf(of).flatMap(({ what, item, ruined }): Mendable[] =>
      ruined ? [] : [{ of, what, ...(item ? { item } : {}) }]
    )
  );
}

/** Has a thing of somebody's that corroded be as good as new. */
function mend(of: Fighter, { what, item }: Corrodible): void {
  const { armour, shield, weapons = {} } = of.corroded ?? {};
  const others = Object.entries(weapons).filter(([name]) => what !== 'weapon' || name !== item);
  const left = {
    ...(armour && what !== 'armour' ? { armour } : {}),
    ...(shield && what !== 'shield' ? { shield } : {}),
    ...(others.length > 0 ? { weapons: Object.fromEntries(others) } : {}),
  };
  of.corroded = Object.keys(left).length > 0 ? left : undefined;
}

/** Who may ready the cantrip that mends as it finishes a long rest, and in place of which that it can do without. */
function cantripToChange(
  { spellOf }: Battle,
  able: readonly Fighter[]
): { readonly by: Fighter; readonly change: Readied } | undefined {
  for (const by of able) {
    if (!followsAny(by.creature, [CHANGES_CANTRIPS]) || restLostBy(by, 'longRest') !== undefined) continue;
    const instead = knownBy(by).find(({ spell, of = CHANGES_CANTRIPS }) => {
      const book = spellOf(spell);
      return of === CHANGES_CANTRIPS && book?.level === 0 && IDLE_IN_FIGHTS.includes(book.kind);
    });
    if (instead) return { by, change: { spell: { ...instead, spell: MENDING }, instead } };
  }
  return undefined;
}
