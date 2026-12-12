import type { ChohanSide } from '@axe/domain/chohan/chohan-rules';

/**
 * A bet stacked up by pressing a side of the scene: the side, the amount one press adds, and how many
 * presses it has had. Stacked, the amount to bet is the step times the presses.
 */
export interface ChohanStack {
  readonly side: ChohanSide;
  readonly step: number;
  readonly count: number;
}

/** The amount a stack comes to. */
export function stackedAmount(stack: ChohanStack): number {
  return stack.step * stack.count;
}

/**
 * Whether the amount to bet is still what the stack came to, untouched since: an amount changed by hand
 * starts the stacking over.
 */
function stillStacked(stack: ChohanStack | null, amount: number): stack is ChohanStack {
  return stack !== null && stackedAmount(stack) === amount;
}

/**
 * The stack after a press of a side, with the amount to bet as it stands: one more step on the side
 * stacked, else a first step on the side pressed. The step is the amount to bet at the first press, and
 * stays as the side changes until the amount is changed by hand; none is stacked from an amount below 1.
 */
export function stackOn(stack: ChohanStack | null, side: ChohanSide, amount: number): ChohanStack | null {
  if (stillStacked(stack, amount)) {
    return stack.side === side ? { ...stack, count: stack.count + 1 } : { side, step: stack.step, count: 1 };
  }
  return amount >= 1 ? { side, step: amount, count: 1 } : null;
}

/**
 * The stack after taking one step back off a side, with the amount to bet as it stands: one step fewer,
 * none at all below one step or where the amount was changed by hand, and the stack as it was where it
 * is on the other side.
 */
export function stackOff(stack: ChohanStack | null, side: ChohanSide, amount: number): ChohanStack | null {
  if (!stack || stack.side !== side) return stack;
  if (!stillStacked(stack, amount) || stack.count <= 1) return null;
  return { ...stack, count: stack.count - 1 };
}
