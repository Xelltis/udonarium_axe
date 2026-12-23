import type { TranslateFn } from '@axe/application/i18n/translate.token';
import type { SmallAction, Spell } from '@axe/domain/rules5e/rules-data';

const RULES = 'feature.dungeonRun.rules';
const CASTING = `${RULES}.casting`;
/** How many rounds a minute is. */
const ROUNDS_A_MINUTE = 10;

/**
 * How what a spell puts down to go off later waits, in the way it does where it has several: that it goes off as the
 * spell ends, what its harm grows by, what comes of touching it, and what is done with one that comes in the hand.
 * `save` names the save whoever touches it makes.
 */
export function chargeWords(t: TranslateFn, spell: Spell, save: string): string[] {
  const { charge, lasts = spell.lasts } = [spell, ...(spell.ways ?? [])].find((one) => one.charge) ?? {};
  if (!charge) return [];
  const said = (key: string, params: Record<string, unknown> = {}): string => t(`${CASTING}.charge.${key}`, params);
  const feet = charge.throws;
  if (charge.inHand) return [said('inHand', { feet, minutes: (lasts ?? 0) / ROUNDS_A_MINUTE })];
  return [
    said(charge.dispelled ? 'waitsDispelled' : 'waits'),
    ...(charge.grows ? [said('grows', { dice: charge.grows })] : []),
    ...(charge.touched ? [said('touched', { save, feet })] : []),
  ];
}

/** What a spell makes of water where it strikes some, and by what check those get out who swam on top of that. */
export function freezingWords(t: TranslateFn, { freezes }: Spell, dc: number, check: string): string[] {
  if (!freezes) return [];
  const { across, rounds, traps } = freezes;
  const params = { feet: across, minutes: rounds / ROUNDS_A_MINUTE, dc, check };
  return [t(`${CASTING}.${traps.conditions ? 'freezesHeld' : 'freezes'}`, params)];
}

/** What a spell that brings on a storm has of the sky over it. */
export function skyWords(t: TranslateFn, { sky, stormed }: Spell): string[] {
  if (!sky) return [];
  return [
    ...(sky.needed ? [t(`${CASTING}.sky.needed`)] : []),
    ...(stormed ? [] : [t(`${CASTING}.sky.storm`, { dice: sky.storm })]),
  ];
}

/** What a fighter does with something that goes off later: touches it, throws it, hands it on, or sets it down. */
export function handlingWords(t: TranslateFn, { charge, distance, range }: SmallAction): string {
  return charge ? t(`${RULES}.small.charge.${charge.does}`, { feet: charge.does === 'give' ? range : distance }) : '';
}
