import { isPieceSetting } from '@axe/domain/character/piece-setting';
import { DataElement, DataElementFieldType } from '@axe/domain/data/data-element';

/**
 * What a bet at any of the room's games of chance is staked out of: the points this browser keeps, or
 * a number on a character's sheet.
 */
export type MinigameStake =
  { readonly kind: 'points' } | { readonly kind: 'item'; readonly character: string; readonly item: string };

/** A stake of the points this browser keeps. */
export const POINTS_STAKE: MinigameStake = { kind: 'points' };

/**
 * Reads what a bet was staked out of from the record it was written in, as {@link stakeFields} writes
 * it there: a character's number where both the character and the item are named, the points
 * otherwise.
 */
export function readStakeFields(held: Readonly<Record<string, unknown>>): MinigameStake {
  const character = typeof held['c'] === 'string' ? held['c'] : '';
  const item = typeof held['e'] === 'string' ? held['e'] : '';
  return character && item ? { kind: 'item', character, item } : POINTS_STAKE;
}

/** What a bet's record carries of what it was staked out of: nothing for the points. */
export function stakeFields(stake: MinigameStake): { readonly c?: string; readonly e?: string } {
  return stake.kind === 'item' ? { c: stake.character, e: stake.item } : {};
}

/**
 * The value a character's item comes to once a bet on it is settled: raised by the payout, never
 * below nothing and never past the item's upper bound where it has one.
 */
export function stakeAfter(value: number, payout: number, upperBound: number | null = null): number {
  const raised = Math.max(0, value + payout);
  return upperBound === null ? raised : Math.min(raised, Math.max(upperBound, value));
}

/**
 * How much may be staked out of what is held: a whole number from 1 up to all of it, or nothing where
 * nothing is held or the amount is no amount.
 */
export function clampStake(amount: number, held: number): number {
  if (!Number.isFinite(amount) || !Number.isFinite(held) || held < 1) return 0;
  return Math.max(0, Math.min(Math.floor(amount), Math.floor(held)));
}

/** One number on a character's sheet that a bet may be staked out of. */
export interface StakeableItem {
  readonly element: DataElement;
  /** What the item holds now: the amount left of a resource, the number of a plain field. */
  readonly value: number;
  /** The most the item may hold, for a resource with a maximum; null where there is none. */
  readonly upperBound: number | null;
}

const WHOLE_NUMBER = /^\s*-?\d+\s*$/;

/** A whole number written as one, or null for anything else. */
function wholeNumberOf(held: unknown): number | null {
  if (typeof held === 'number') return Number.isInteger(held) ? held : null;
  if (typeof held !== 'string' || !WHOLE_NUMBER.test(held)) return null;
  return Number(held);
}

/**
 * What an item may be staked as, or null where it holds no whole number of its own: a resource by the
 * amount it has left, under its maximum, and a plain field by its number. A field worked out from
 * others, a tick box and a choice are no stake, being no amount anyone holds, and nor are the numbers
 * a sheet keeps of the piece itself, as where its portrait stands.
 */
export function stakeableItemOf(element: DataElement): StakeableItem | null {
  if (element.children.length > 0 || isPieceSetting(element)) return null;
  if (element.isNumberResource) {
    const value = wholeNumberOf(element.currentValue);
    if (value === null) return null;
    const max = element.effectiveMax ?? wholeNumberOf(element.value);
    return { element, value, upperBound: max };
  }
  const type = element.fieldType;
  if (type !== DataElementFieldType.NUMBER && type !== DataElementFieldType.TEXT) return null;
  const value = wholeNumberOf(element.value);
  return value === null ? null : { element, value, upperBound: null };
}

/** The items on a sheet that may be staked, in the order the sheet shows them. */
export function stakeableItemsOf(sheet: DataElement | null): StakeableItem[] {
  if (!sheet) return [];
  const found: StakeableItem[] = [];
  const walk = (node: DataElement) => {
    for (const child of node.children) {
      if (child.children.length > 0) walk(child);
      else {
        const item = stakeableItemOf(child);
        if (item) found.push(item);
      }
    }
  };
  walk(sheet);
  return found;
}
