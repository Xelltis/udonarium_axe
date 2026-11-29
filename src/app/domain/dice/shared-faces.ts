/** One die thrown: how many sides it had and the face it showed. */
interface ThrownDie {
  readonly sides: number;
  readonly face: number;
}

/**
 * The faces the dice of one roll showed, for rolls made after it to show again: a line aimed at
 * several pieces at once is worked out with each piece's own numbers, and its dice are thrown once
 * for them all.
 *
 * Each roll takes its turn through the dice thrown, from the first. A die of the same sides as the
 * one thrown at that turn shows that one's face. A die of other sides is thrown afresh. A die thrown
 * past the end of what has been thrown is thrown afresh and kept, for the rolls after it to show.
 */
export class SharedFaces {
  private readonly thrown: ThrownDie[] = [];

  /** The faces for one roll, from the start of what has been thrown; `fresh` throws a die anew. */
  forRoll(fresh: (sides: number) => number): (sides: number) => number {
    let turn = 0;
    return (sides) => {
      const kept = this.thrown[turn];
      turn++;
      if (kept && kept.sides === sides) return kept.face;
      const face = fresh(sides);
      if (!kept) this.thrown.push({ sides, face });
      return face;
    };
  }
}
