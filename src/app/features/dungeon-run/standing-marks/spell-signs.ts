import type { SpellSign } from '@axe/domain/rules5e/standing-looks';
import type { FloorMark, FloorPoint, FloorStroke } from '@axe/ui/tabletop/floor-marks';

/**
 * The lines each little picture is drawn in, each its points across and down in hundredths of half its width from its
 * middle, and a `z` after them where it goes round to where it began and is filled in.
 */
const LINES: Readonly<Record<SpellSign, readonly string[]>> = {
  shield: ['-72,-78 0,-100 72,-78 66,12 36,66 0,100 -36,66 -66,12 z', '0,-60 0,55', '-40,-20 40,-20'],
  sword: ['0,-100 16,-76 16,40 -16,40 -16,-76 z', '-46,44 46,44', '0,44 0,98'],
  hand: [
    '-42,95 -60,30 -94,-14 -74,-30 -46,-2 -50,-76 -28,-78 -20,-14 -12,-98 10,-98 12,-14 26,-86 46,-82 40,-6 62,-52 80,-44 62,34 42,95 z',
  ],
  hound: ['-86,-92 -38,-50 38,-50 86,-92 72,8 30,86 -30,86 -72,8 z', '-42,-8 -20,2', '42,-8 20,2', '-14,52 14,52'],
  flame: ['6,-100 30,-50 66,0 72,46 42,88 0,100 -42,88 -72,46 -60,0 -30,16 -22,-40 z'],
  bolt: ['20,-100 -52,14 -6,14 -24,100 54,-24 8,-24 50,-100 z'],
  spark: ['0,-100 20,-20 100,0 20,20 0,100 -20,20 -100,0 -20,-20 z'],
  spirit: [
    '69,-58 82,-36 89,-12 89,13 82,37 68,59 49,75 27,86 2,90 -23,87 -47,77 -66,61 -80,40 -88,16 -90,-9 -84,-33 -71,-55 -53,-73 -31,-85',
    '-22,44 -34,30 -39,13 -39,-5 -32,-21 -20,-34 -4,-42 14,-44 32,-39 46,-28 56,-13 60,4 57,22 49,38 35,49',
  ],
  moon: [
    '61,73 41,86 18,93 -6,95 -29,90 -51,80 -69,65 -83,46 -92,24 -95,0 -92,-24 -83,-46 -69,-65 -51,-80 -29,-90 -6,-95 18,-93 41,-86 61,-73 65,-72 45,-76 25,-74 6,-67 -11,-55 -23,-39 -31,-20 -34,0 -31,20 -23,39 -11,55 6,67 25,74 45,76 65,72 z',
  ],
  eye: [
    '-100,0 -70,-34 -36,-54 0,-60 36,-54 70,-34 100,0 70,34 36,54 0,60 -36,54 -70,34 z',
    '0,-34 24,-24 34,0 24,24 0,34 -24,24 -34,0 -24,-24 z',
  ],
  rise: ['0,-100 66,-22 24,-22 24,95 -24,95 -24,-22 -66,-22 z'],
};

/** What a little picture is drawn over, so that it tells on ground of any colour. */
const SHADE = 'rgba(8, 9, 14, 0.8)';

/** How much of the space it is over a little picture takes up. */
const SHARE = 0.34;

/** The least and the most a line of one is wide, in table pixels. */
const [LEAST_PX, MOST_PX] = [2, 5];

/** The little picture of something about a point of the board, for the space so wide it is over, in table pixels. */
export function signMarks(sign: SpellSign, middle: FloorPoint, widePx: number, colour: string): FloorMark[] {
  const half = widePx * SHARE;
  const widthPx = Math.min(MOST_PX, Math.max(LEAST_PX, half * 0.12));
  const stroke: FloorStroke = { colour, widthPx, round: true };
  const under: FloorStroke = { colour: SHADE, widthPx: widthPx + 3, round: true };
  const lines = LINES[sign].map((line) => ({
    points: line.split(' ').flatMap((one): FloorPoint[] => {
      const [across, down] = one.split(',').map((figure) => (Number(figure) / 100) * half);
      return one === 'z' ? [] : [{ x: middle.x + across, y: middle.y + down }];
    }),
    closed: line.endsWith('z'),
  }));
  return [
    ...lines.map(({ points, closed }): FloorMark => ({ kind: 'line', points, closed, stroke: under })),
    ...lines.map(({ points, closed }): FloorMark => ({
      kind: 'line',
      points,
      closed,
      stroke,
      ...(closed ? { fill: { colour, opacity: 0.3 } } : {}),
    })),
  ];
}
