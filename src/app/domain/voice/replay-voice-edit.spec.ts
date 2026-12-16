import { type ReplayVoiceRow, replayVoicesKept } from '@axe/domain/voice/replay-voice-edit';

const DAY = 1_765_000_000_000;

function piece(id: number, startedAt: number, endedAt: number): { id: number; startedAt: number; endedAt: number } {
  return { id, startedAt: DAY + startedAt, endedAt: DAY + endedAt };
}

function row(seq: number, at: number): ReplayVoiceRow {
  return { seq, at: DAY + at };
}

const ROWS = [row(1, 1_000), row(2, 5_000), row(3, 9_000), row(4, 20_000)];

function keptIds(pieces: readonly { id: number; startedAt: number; endedAt: number }[], kept: number[]): number[] {
  return replayVoicesKept(pieces, ROWS, new Set(kept)).map((one) => one.id);
}

describe('replayVoicesKept', () => {
  it('keeps every piece while every row is kept', () => {
    const pieces = [piece(1, 0, 500), piece(2, 2_000, 3_000), piece(3, 30_000, 31_000)];

    expect(keptIds(pieces, [1, 2, 3, 4])).toEqual([1, 2, 3]);
  });

  it('leaves the voices heard under a row taken out, up to the next row', () => {
    const pieces = [piece(1, 2_000, 3_000), piece(2, 5_500, 8_500), piece(3, 9_500, 10_000)];

    expect(keptIds(pieces, [1, 3, 4])).toEqual([1, 3]);
  });

  it('gives the first row the voices before it, and the last row those after it', () => {
    const pieces = [piece(1, 0, 800), piece(2, 25_000, 26_000)];

    expect(keptIds(pieces, [2, 3])).toEqual([]);
    expect(keptIds(pieces, [1, 2, 3])).toEqual([1]);
    expect(keptIds(pieces, [2, 3, 4])).toEqual([2]);
  });

  it('goes by how much of a piece was heard under rows kept, keeping it at half', () => {
    const mostlyOut = piece(1, 4_000, 7_000);
    const half = piece(2, 3_000, 7_000);

    expect(keptIds([mostlyOut, half], [1, 3, 4])).toEqual([2]);
  });

  it('adds up the sound heard under every row a long piece crosses', () => {
    const pieces = [piece(1, 4_000, 21_000)];

    expect(keptIds(pieces, [1, 3])).toEqual([1]);
    expect(keptIds(pieces, [1, 2])).toEqual([]);
  });

  it('places a piece of no length by where it began', () => {
    expect(keptIds([piece(1, 6_000, 6_000)], [1, 3, 4])).toEqual([]);
    expect(keptIds([piece(1, 6_000, 6_000)], [2])).toEqual([1]);
  });

  it('reads rows out of time order as in time order', () => {
    const rows = [ROWS[2], ROWS[0], ROWS[3], ROWS[1]];
    const pieces = [piece(1, 5_500, 8_500), piece(2, 2_000, 3_000)];

    expect(replayVoicesKept(pieces, rows, new Set([1, 3, 4])).map((one) => one.id)).toEqual([2]);
  });

  it('keeps nothing for a recording with no rows', () => {
    expect(replayVoicesKept([piece(1, 0, 500)], [], new Set())).toEqual([]);
  });
});
