import type { EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';

/** The sicknesses of the books: diseases by the older one, magical contagions by the newer. */
export const SICKNESSES = ['cackle-fever', 'sewer-plague', 'sight-rot'] as const;
export type SicknessId = (typeof SICKNESSES)[number];

/** What each of them is called in the books, which is what everything it does goes by. */
export const SICKNESS_NAMES: Readonly<Record<SicknessId, string>> = {
  'cackle-fever': 'Cackle Fever',
  'sewer-plague': 'Sewer Plague',
  'sight-rot': 'Sight Rot',
};

/** How far a sickness has come on somebody who has it. */
export interface Sick {
  readonly id: SicknessId;
  /** Whether it goes as the newer book has it. */
  readonly newer?: true;
  /** The rounds left till it shows; nothing once it does, and it does nothing before. */
  readonly due?: number;
  /** The difficulty the saves against it have come down to, where they do. */
  readonly dc?: number;
  /** How many of the saves to be over it were made, and failed. */
  readonly made?: number;
  readonly failed?: number;
  /** How much worse one with rotting eyes strikes and sees. */
  readonly worse?: number;
  /** How many doses of ointment its eyes have had, by the older book, and for how many rounds it was held off, by the newer. */
  readonly doses?: number;
  readonly eased?: number;
  /** For how many rounds ointment holds it off yet, or that it does so at the next long rest. */
  readonly soothed?: number | 'rest';
  /** For how many rounds in a row the one who has it has done nothing but rest, and been up and about since. */
  readonly quiet?: number;
  readonly stirred?: number;
  /** For how many rounds yet it saves the better against it, for having rested enough. */
  readonly helped?: number;
}

/** A sickness as it lies on somebody. */
export type SickOn = EffectOn & { sick: Sick };

/** The sicknesses somebody has, those that do not show yet with them. */
export function sicknessesOn({ effects }: Pick<Fighter, 'effects'>): SickOn[] {
  return effects.filter((one): one is SickOn => one.sick !== undefined);
}

/** One of the sicknesses as somebody has it, or nothing. */
export function sicknessOf(fighter: Pick<Fighter, 'effects'>, id: SicknessId): SickOn | undefined {
  return sicknessesOn(fighter).find(({ sick }) => sick.id === id);
}

/** A sickness as it shows on somebody, or nothing where it does not, or that one does not have it. */
export function showingOf(fighter: Pick<Fighter, 'effects'>, id: SicknessId): SickOn | undefined {
  const one = sicknessOf(fighter, id);
  return one?.sick.due === undefined ? one : undefined;
}

/** Whether a level of exhaustion comes of a fever that goes on, till the end of which nothing takes it off. */
export function isFevered(fighter: Pick<Fighter, 'effects'>, { condition, name }: EffectOn): boolean {
  return condition === 'exhaustion' && name === SICKNESS_NAMES['cackle-fever'] && !!sicknessOf(fighter, 'cackle-fever');
}

/**
 * Whether somebody has the plague of the sewers as it wears one out: from when it shows till it is over by the older
 * book, and by the newer as long as one is exhausted at all.
 */
function isPlagued(fighter: Fighter): boolean {
  const plague = showingOf(fighter, 'sewer-plague');
  return plague !== undefined && (!plague.sick.newer || exhaustionOf(fighter) > 0);
}

/** How many of the hit points a hit die gives somebody it does regain, half of them under the plague of the sewers. */
export function mendedByDie(fighter: Fighter, healed: number): number {
  return isPlagued(fighter) ? Math.floor(healed / 2) : healed;
}

/** What a long rest does not do for somebody for the plague it has: give hit points back, or ease its exhaustion too. */
export function restlessBy(fighter: Fighter): 'unhealed' | 'unrested' | undefined {
  if (!isPlagued(fighter)) return undefined;
  return showingOf(fighter, 'sewer-plague')?.sick.newer ? 'unrested' : 'unhealed';
}
