/** What the spell slots of a body are counted under apart from those of whoever is in it (see `housedAs`). */
export const HOSTS = 'host';

/** What the slots the pact of a warlock gives are counted under, for one who has others besides (see `mixed`). */
export const PACT_SLOTS = 'pact';

/**
 * What the spell slots of a level are counted under in what somebody has used: those something casts with that has slots
 * of its own `apart` from the others are counted by themselves.
 */
export function slotKeyOf(by: { readonly apart?: string | undefined } | undefined, level: number | string): string {
  return by?.apart === undefined ? `slot:${level}` : `slot:${by.apart}/${level}`;
}
