/** A heap of cells of a board, or of ways to be at one, that hands out the one of least weight first. */
export class CellQueue {
  private readonly cells: number[] = [];
  private readonly weights: number[] = [];

  push(cell: number, weight: number): void {
    const { cells, weights } = this;
    let at = cells.length;
    cells.push(cell);
    weights.push(weight);
    while (at > 0) {
      const above = (at - 1) >> 1;
      if (weights[above] <= weight) break;
      cells[at] = cells[above];
      weights[at] = weights[above];
      at = above;
    }
    cells[at] = cell;
    weights[at] = weight;
  }

  pop(): number {
    const { cells, weights } = this;
    if (cells.length === 0) return -1;
    const first = cells[0];
    const cell = cells.pop() as number;
    const weight = weights.pop() as number;
    if (cells.length === 0) return first;
    let at = 0;
    for (;;) {
      let below = 2 * at + 1;
      if (below >= cells.length) break;
      if (below + 1 < cells.length && weights[below + 1] < weights[below]) below++;
      if (weights[below] >= weight) break;
      cells[at] = cells[below];
      weights[at] = weights[below];
      at = below;
    }
    cells[at] = cell;
    weights[at] = weight;
    return first;
  }
}
