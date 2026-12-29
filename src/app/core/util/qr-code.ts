/**
 * Writes words as a QR code: the squares of it, dark or light, for whoever draws them.
 *
 * Bytes only, at the level of correction that stands a sixth of it being lost (M), in the smallest of the sizes that
 * holds them, up to {@link LARGEST_SIZE}: an address of some 600 letters. The mask is the one of the eight that leaves
 * the fewest shapes a reader could stumble over, as the standard (ISO/IEC 18004) has them weighed.
 */
const LARGEST_SIZE = 20;

/** For each size from 1, at level M: the words of correction to a block, and how many blocks there are. */
const CORRECTION = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];

/** What tells the level M beside the mask in the squares that say how it is written. */
const LEVEL_M = 0;

const EXP: number[] = [];
const LOG: number[] = [];
for (let power = 0, value = 1; power < 255; power++) {
  EXP[power] = value;
  LOG[value] = power;
  value = value << 1;
  if (value & 0x100) value ^= 0x11d;
}

/** The rows of squares of a QR code, true where dark, or null for words too long to be written as one. */
export function qrCodeOf(words: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(words);
  const size = sizeFor(bytes.length);
  if (size === null) return null;
  const stream = woven(dataWords(bytes, size), size);
  let best: { squares: boolean[][]; blame: number } | null = null;
  for (let mask = 0; mask < 8; mask++) {
    const squares = laidOut(stream, size, mask);
    const blame = blameOf(squares);
    if (!best || blame < best.blame) best = { squares, blame };
  }
  return best!.squares;
}

function sizeFor(length: number): number | null {
  for (let size = 1; size <= LARGEST_SIZE; size++) {
    if (length * 8 + 4 + countBits(size) <= dataCapacity(size) * 8) return size;
  }
  return null;
}

function countBits(size: number): number {
  return size < 10 ? 8 : 16;
}

/** How many squares of a size are left for the words, once all that is laid in every code of that size is. */
function rawSquares(size: number): number {
  let squares = (16 * size + 128) * size + 64;
  if (size >= 2) {
    const marks = Math.floor(size / 7) + 2;
    squares -= (25 * marks - 10) * marks - 55;
    if (size >= 7) squares -= 36;
  }
  return squares;
}

function dataCapacity(size: number): number {
  return Math.floor(rawSquares(size) / 8) - CORRECTION[size - 1] * BLOCKS[size - 1];
}

/** The bytes with what they are and how many before them, filled up to what the size holds. */
function dataWords(bytes: Uint8Array, size: number): number[] {
  const bits: number[] = [];
  const write = (value: number, length: number): void => {
    for (let at = length - 1; at >= 0; at--) bits.push((value >>> at) & 1);
  };
  write(0b0100, 4);
  write(bytes.length, countBits(size));
  for (const byte of bytes) write(byte, 8);
  const capacity = dataCapacity(size) * 8;
  write(0, Math.min(4, capacity - bits.length));
  write(0, (8 - (bits.length % 8)) % 8);
  for (let filler = 0xec; bits.length < capacity; filler ^= 0xec ^ 0x11) write(filler, 8);
  return Array.from({ length: bits.length / 8 }, (_, at) =>
    bits.slice(at * 8, at * 8 + 8).reduce((value, bit) => (value << 1) | bit, 0)
  );
}

/** The words cut into blocks, each with its own of correction, and all of them taken in turn from each. */
function woven(data: readonly number[], size: number): number[] {
  const count = BLOCKS[size - 1];
  const correction = CORRECTION[size - 1];
  const whole = Math.floor(rawSquares(size) / 8);
  const shortOnes = count - (whole % count);
  const shortLength = Math.floor(whole / count) - correction;
  const generator = generatorOf(correction);
  const blocks: { data: number[]; correction: number[] }[] = [];
  for (let block = 0, at = 0; block < count; block++) {
    const length = shortLength + (block < shortOnes ? 0 : 1);
    const words = data.slice(at, at + length);
    at += length;
    blocks.push({ data: words, correction: remainderOf(words, generator) });
  }
  const stream: number[] = [];
  for (let at = 0; at <= shortLength; at++) {
    for (const block of blocks) if (at < block.data.length) stream.push(block.data[at]);
  }
  for (let at = 0; at < correction; at++) for (const block of blocks) stream.push(block.correction[at]);
  return stream;
}

function times(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : EXP[(LOG[a] + LOG[b]) % 255];
}

/** The polynomial whose remainder corrects, without its first term, which is always 1. */
function generatorOf(degree: number): number[] {
  const terms = Array.from({ length: degree }, (_, at): number => (at === degree - 1 ? 1 : 0));
  for (let root = 0; root < degree; root++) {
    for (let at = 0; at < degree; at++) {
      terms[at] = times(terms[at], EXP[root]) ^ (terms[at + 1] ?? 0);
    }
  }
  return terms;
}

function remainderOf(words: readonly number[], generator: readonly number[]): number[] {
  const left = generator.map(() => 0);
  for (const word of words) {
    const factor = word ^ left.shift()!;
    left.push(0);
    generator.forEach((term, at) => (left[at] ^= times(term, factor)));
  }
  return left;
}

function laidOut(stream: readonly number[], size: number, mask: number): boolean[][] {
  const width = size * 4 + 17;
  const squares = Array.from({ length: width }, () => new Array<boolean>(width).fill(false));
  const isFixed = Array.from({ length: width }, () => new Array<boolean>(width).fill(false));
  const fix = (x: number, y: number, isDark: boolean): void => {
    if (x < 0 || y < 0 || x >= width || y >= width) return;
    squares[y][x] = isDark;
    isFixed[y][x] = true;
  };

  for (let at = 0; at < width; at++) {
    fix(6, at, at % 2 === 0);
    fix(at, 6, at % 2 === 0);
  }
  for (const [cx, cy] of [
    [3, 3],
    [width - 4, 3],
    [3, width - 4],
  ]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        fix(cx + dx, cy + dy, ring !== 2 && ring !== 4);
      }
    }
  }
  const marks = markPlaces(size);
  const last = marks.length - 1;
  marks.forEach((cx, i) =>
    marks.forEach((cy, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) fix(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    })
  );
  writeFormat(fix, width, mask);
  if (size >= 7) writeSize(fix, width, size);

  let at = 0;
  for (let right = width - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < width; step++) {
      const isUpward = ((right + 1) & 2) === 0;
      const y = isUpward ? width - 1 - step : step;
      for (const x of [right, right - 1]) {
        if (isFixed[y][x]) continue;
        const isDark = at < stream.length * 8 && ((stream[at >>> 3] >>> (7 - (at & 7))) & 1) === 1;
        squares[y][x] = isDark !== isMasked(mask, x, y);
        at++;
      }
    }
  }
  return squares;
}

/** Where the middles of the small marks stand, across and down alike. */
function markPlaces(size: number): number[] {
  if (size === 1) return [];
  const count = Math.floor(size / 7) + 2;
  const step = Math.floor((size * 8 + count * 3 + 5) / (count * 4 - 4)) * 2;
  const places = [6];
  for (let place = size * 4 + 10; places.length < count; place -= step) places.splice(1, 0, place);
  return places;
}

function writeFormat(fix: (x: number, y: number, isDark: boolean) => void, width: number, mask: number): void {
  const data = (LEVEL_M << 3) | mask;
  let left = data;
  for (let at = 0; at < 10; at++) left = (left << 1) ^ ((left >>> 9) * 0x537);
  const bits = ((data << 10) | left) ^ 0x5412;
  const bit = (at: number) => ((bits >>> at) & 1) === 1;
  for (let at = 0; at <= 5; at++) fix(8, at, bit(at));
  fix(8, 7, bit(6));
  fix(8, 8, bit(7));
  fix(7, 8, bit(8));
  for (let at = 9; at < 15; at++) fix(14 - at, 8, bit(at));
  for (let at = 0; at < 8; at++) fix(width - 1 - at, 8, bit(at));
  for (let at = 8; at < 15; at++) fix(8, width - 15 + at, bit(at));
  fix(8, width - 8, true);
}

function writeSize(fix: (x: number, y: number, isDark: boolean) => void, width: number, size: number): void {
  let left = size;
  for (let at = 0; at < 12; at++) left = (left << 1) ^ ((left >>> 11) * 0x1f25);
  const bits = (size << 12) | left;
  for (let at = 0; at < 18; at++) {
    const isDark = ((bits >>> at) & 1) === 1;
    const a = width - 11 + (at % 3);
    const b = Math.floor(at / 3);
    fix(a, b, isDark);
    fix(b, a, isDark);
  }
}

function isMasked(mask: number, x: number, y: number): boolean {
  switch (mask) {
    case 0:
      return (x + y) % 2 === 0;
    case 1:
      return y % 2 === 0;
    case 2:
      return x % 3 === 0;
    case 3:
      return (x + y) % 3 === 0;
    case 4:
      return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5:
      return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6:
      return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default:
      return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

/** How much there is in the squares for a reader to stumble over: runs, blocks, shapes like a corner, and an uneven share. */
function blameOf(squares: readonly (readonly boolean[])[]): number {
  const width = squares.length;
  const rows = squares.map((row) => row.map((isDark) => (isDark ? '1' : '0')).join(''));
  const columns = squares.map((_, x) => squares.map((row) => (row[x] ? '1' : '0')).join(''));
  let blame = 0;
  for (const line of [...rows, ...columns]) {
    for (const [run] of line.matchAll(/0{5,}|1{5,}/g)) blame += run.length - 2;
    for (const shape of ['00001011101', '10111010000']) {
      for (let at = line.indexOf(shape); at >= 0; at = line.indexOf(shape, at + 1)) blame += 40;
    }
  }
  for (let y = 1; y < width; y++) {
    for (let x = 1; x < width; x++) {
      const isDark = squares[y][x];
      if (isDark === squares[y - 1][x] && isDark === squares[y][x - 1] && isDark === squares[y - 1][x - 1]) blame += 3;
    }
  }
  const dark = rows.join('').replaceAll('0', '').length;
  return blame + Math.floor(Math.abs((dark * 20) / (width * width) - 10)) * 10;
}
