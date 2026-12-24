import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { CarriedWeapon, Pack } from '@axe/domain/rules5e/arming';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import type { ClassPicks } from '@axe/domain/rules5e/class-choices';
import { packed } from '@axe/domain/rules5e/kits';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn, rulesShelf } from '@axe/testing/rules5e-fights';

/** What one who carries some weapons is made with besides. */
export interface ArmedHow {
  readonly level?: number;
  readonly picks?: ClassPicks;
  readonly shield?: boolean;
  /** What is told of its pack in place of what goes with its weapons. */
  readonly pack?: Partial<Pack>;
}

/** An adventurer of a calling that carries some weapons, each with a case of what it shoots, and nothing else. */
export function armedHero(
  role: AdventurerRole,
  edition: RulesEdition,
  weapons: readonly CarriedWeapon[],
  { level = 1, picks = {}, shield = false, pack = {} }: ArmedHow = {}
): Creature {
  return adventurerOf(role, level, edition, {
    spells: rulesShelf(edition).spells,
    picks,
    pack: { ...packed(weapons, shield), ...pack },
  });
}

/** A fight of `me`, whose turn it is, against a `foe` hard to bring down so many cells off. */
export interface Dueled {
  readonly battle: Battle;
  readonly me: Fighter;
  readonly foe: Fighter;
}

/** Somebody in a fight against one foe, that so many cells off and with the numbers given. */
export function dueling(me: Creature, edition: RulesEdition, cells = 1, foe: Partial<Creature> = {}): Dueled {
  const battle = battleOf(
    [
      ['me', me, 5, 5],
      ['foe', dummy({ hp: 500, ac: 1, ...foe }), 5 + cells, 5],
    ],
    { edition }
  );
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
}

/** The blow of a creature's that goes by a name, with its action or its bonus action. */
export function blowOf({ actions = [], bonus = [] }: Creature, name: string): AttackAction {
  const found = [...actions, ...bonus].find((one) => one.kind === 'attack' && one.name === name);
  if (found?.kind !== 'attack') throw new Error(`no blow ${name}`);
  return found;
}
