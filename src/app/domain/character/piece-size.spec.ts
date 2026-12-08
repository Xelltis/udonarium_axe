import type { AgentNumberSchema } from '@axe/core/agent/agent-schema';
import { agentToolOf } from '@axe/core/agent/agent-tools';
import {
  clampPieceSize,
  PIECE_SIZE_MAX_CELLS,
  PIECE_SIZE_MIN_CELLS,
  PIECE_SIZE_STEP_CELLS,
} from '@axe/domain/character/piece-size';

describe('the size a piece may be', () => {
  it('runs from half a cell to twenty cells, in steps of half a cell', () => {
    expect([PIECE_SIZE_MIN_CELLS, PIECE_SIZE_MAX_CELLS, PIECE_SIZE_STEP_CELLS]).toEqual([0.5, 20, 0.5]);
  });

  it('holds a size within its bounds and keeps one in them as it is', () => {
    expect(clampPieceSize(0.1, 1)).toBe(0.5);
    expect(clampPieceSize(-3, 1)).toBe(0.5);
    expect(clampPieceSize(99, 1)).toBe(20);
    expect(clampPieceSize(2.5, 1)).toBe(2.5);
    expect(clampPieceSize(1.3, 1)).toBe(1.3);
  });

  it('keeps the fallback for a size that is not a number', () => {
    expect(clampPieceSize(Number.NaN, 3)).toBe(3);
    expect(clampPieceSize(Number.POSITIVE_INFINITY, 3)).toBe(3);
  });

  it('is the bound the AI is told when it puts a new piece down', () => {
    const size = agentToolOf('create_piece')?.input.properties['size'] as AgentNumberSchema | undefined;

    expect(size?.minimum).toBe(PIECE_SIZE_MIN_CELLS);
    expect(size?.maximum).toBe(PIECE_SIZE_MAX_CELLS);
  });
});
