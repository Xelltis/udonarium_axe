import { chipsOf, type SicboChip } from '@axe/domain/sicbo/sicbo-bet';
import type { SicboSpot } from '@axe/domain/sicbo/sicbo-rules';

/**
 * The chips a seat is laying out on the board before it puts them down, in the order they were laid,
 * so that the last can be taken back.
 */
export type SicboDraft = readonly SicboChip[];

/** The chips laid out, as the bet would put them down: one to a spot, in the order of the layout. */
export function draftChipsOf(draft: SicboDraft): SicboChip[] {
  return chipsOf(draft.map((chip) => [chip.spot, chip.amount] as const));
}

/** The draft with one more chip laid on a spot. */
export function laid(draft: SicboDraft, spot: SicboSpot, amount: number): SicboDraft {
  return amount >= 1 ? [...draft, { spot, amount }] : draft;
}

/** The draft with as many points as a chip taken off a spot, the chips laid there last first. */
export function lifted(draft: SicboDraft, spot: SicboSpot, amount: number): SicboDraft {
  let left = amount;
  const kept = [...draft];
  for (let i = kept.length - 1; i >= 0 && left > 0; i--) {
    if (kept[i].spot !== spot) continue;
    const taken = Math.min(left, kept[i].amount);
    left -= taken;
    if (taken === kept[i].amount) kept.splice(i, 1);
    else kept[i] = { spot, amount: kept[i].amount - taken };
  }
  return kept;
}

/** The draft with the chip laid last taken back. */
export function undone(draft: SicboDraft): SicboDraft {
  return draft.slice(0, -1);
}

/** Whether two lots of chips put the same points on the same spots. */
export function sameChips(a: readonly SicboChip[], b: readonly SicboChip[]): boolean {
  const left = draftChipsOf(a);
  const right = draftChipsOf(b);
  return (
    left.length === right.length &&
    left.every((chip, i) => chip.spot === right[i].spot && chip.amount === right[i].amount)
  );
}
