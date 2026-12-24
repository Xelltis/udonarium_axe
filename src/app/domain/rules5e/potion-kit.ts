import type { ItemBook } from '@axe/domain/rules5e/gear-kit';
import type {
  BoonGiven,
  CreatureAction,
  RulesEdition,
  SaveAsked,
  SmallAction,
  SpellKnown,
} from '@axe/domain/rules5e/rules-data';

/** What a potion does to whoever drinks it. */
export interface PotionBook extends ItemBook {
  readonly heals?: string;
  /** What it ends besides on whoever drinks it. */
  readonly cures?: Pick<SmallAction, 'conditions' | 'lifts' | 'liftsAll'>;
  readonly gives?: (of: string, edition: RulesEdition) => BoonGiven;
  /** How many rounds it lasts, and by which dice as many times over in an edition that throws for that. */
  readonly lasts?: number | Readonly<Record<RulesEdition, number>>;
  readonly lastsTimes?: Partial<Record<RulesEdition, string>>;
  /** The save it asks of whoever drinks it, for one that is no good to them. */
  readonly harms?: (edition: RulesEdition) => SaveAsked & { readonly dc: number };
  /** The spell it has whoever drinks it cast as it goes down in an edition, and how hard that is to resist. */
  readonly casts?: (edition: RulesEdition) => { readonly spell: SpellKnown; readonly dc?: number } | undefined;
  /** The spell pouring it out on the ground casts instead of drinking it. */
  readonly poured?: SpellKnown;
  /** The minutes it takes to rub it in all over, for an oil. */
  readonly minutes?: string;
  /** What throwing it does, or up to so many of them at once, for a thing that is thrown in a fight and never drunk. */
  readonly thrown?: (id: string, edition: RulesEdition, count: number) => CreatureAction;
  /** Whether it is ammunition, which is shot with a weapon, or an oil weapons and ammunition are coated with. */
  readonly arms?: 'shot' | 'coats';
}
