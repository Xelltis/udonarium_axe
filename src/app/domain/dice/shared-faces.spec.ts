import { SharedFaces } from '@axe/domain/dice/shared-faces';

describe('SharedFaces', () => {
  /** A die thrower giving the faces listed, in turn, and counting how many it threw. */
  function thrower(faces: number[]) {
    const thrown: number[] = [];
    return {
      thrown,
      throw: (sides: number) => {
        const face = faces[thrown.length] ?? sides;
        thrown.push(sides);
        return face;
      },
    };
  }

  it('shows every roll after the first the faces the first threw, in turn, throwing none afresh', () => {
    const faces = new SharedFaces();
    const dice = thrower([3, 4]);

    const first = faces.forRoll(dice.throw);
    expect([first(6), first(6)]).toEqual([3, 4]);
    const second = faces.forRoll(dice.throw);
    expect([second(6), second(6)]).toEqual([3, 4]);
    expect(dice.thrown).toHaveLength(2);
  });

  it('throws afresh a die of other sides than the one thrown at its turn, and keeps the first’s face', () => {
    const faces = new SharedFaces();
    const dice = thrower([3, 17, 5]);
    const first = faces.forRoll(dice.throw);
    first(6);

    const second = faces.forRoll(dice.throw);
    expect(second(20)).toBe(17);
    const third = faces.forRoll(dice.throw);
    expect(third(6)).toBe(3);
  });

  it('carries a series of rolls on through the dice thrown, so another series meets them in the same turns', () => {
    const faces = new SharedFaces();
    const dice = thrower([3, 4, 5]);
    const first = faces.forSeries();
    expect([first.forRoll(dice.throw)(6), first.forRoll(dice.throw)(6), first.forRoll(dice.throw)(6)]).toEqual([
      3, 4, 5,
    ]);

    const second = faces.forSeries();
    expect([second.forRoll(dice.throw)(6), second.forRoll(dice.throw)(6), second.forRoll(dice.throw)(6)]).toEqual([
      3, 4, 5,
    ]);
    expect(faces.forRoll(dice.throw)(6)).toBe(3);
    expect(dice.thrown).toHaveLength(3);
  });

  it('keeps a die thrown past the end of what was thrown, for the rolls after to show', () => {
    const faces = new SharedFaces();
    const dice = thrower([2, 6, 1]);
    faces.forRoll(dice.throw)(6);

    const longer = faces.forRoll(dice.throw);
    expect([longer(6), longer(6)]).toEqual([2, 6]);
    const after = faces.forRoll(dice.throw);
    expect([after(6), after(6), after(6)]).toEqual([2, 6, 1]);
    expect(dice.thrown).toHaveLength(3);
  });
});
