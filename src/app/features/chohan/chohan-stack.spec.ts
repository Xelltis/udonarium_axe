import { type ChohanStack, stackedAmount, stackOff, stackOn } from '@axe/features/chohan/chohan-stack';

describe('chohan-stack', () => {
  function pressed(sides: readonly ('cho' | 'han')[], amount: number): ChohanStack | null {
    let stack: ChohanStack | null = null;
    let now = amount;
    for (const side of sides) {
      stack = stackOn(stack, side, now);
      if (stack) now = stackedAmount(stack);
    }
    return stack;
  }

  it('stacks the amount to bet once more with each press of the same side', () => {
    expect(pressed(['cho'], 100)).toEqual({ side: 'cho', step: 100, count: 1 });
    expect(pressed(['cho', 'cho', 'cho'], 100)).toEqual({ side: 'cho', step: 100, count: 3 });
    expect(stackedAmount(pressed(['cho', 'cho', 'cho'], 100)!)).toBe(300);
  });

  it('starts over from one step on the other side, keeping the step', () => {
    expect(pressed(['cho', 'cho', 'cho', 'han'], 100)).toEqual({ side: 'han', step: 100, count: 1 });
  });

  it('takes the amount changed by hand as the new step', () => {
    const stack = pressed(['cho', 'cho'], 100);
    expect(stackOn(stack, 'cho', 250)).toEqual({ side: 'cho', step: 250, count: 1 });
    expect(stackOn(stack, 'han', 250)).toEqual({ side: 'han', step: 250, count: 1 });
  });

  it('stacks nothing from an amount below 1', () => {
    expect(stackOn(null, 'cho', 0)).toBeNull();
  });

  it('takes one step back off the side stacked, and the whole stack below one step', () => {
    const stack = pressed(['han', 'han', 'han'], 50);
    expect(stackOff(stack, 'han', 150)).toEqual({ side: 'han', step: 50, count: 2 });
    expect(stackOff({ side: 'han', step: 50, count: 1 }, 'han', 50)).toBeNull();
  });

  it('leaves the stack as it is for the other side, and drops it where the amount was changed by hand', () => {
    const stack = pressed(['han', 'han'], 50);
    expect(stackOff(stack, 'cho', 100)).toBe(stack);
    expect(stackOff(stack, 'han', 120)).toBeNull();
    expect(stackOff(null, 'han', 100)).toBeNull();
  });
});
