import type { TargetArrowGeometry } from '@axe/domain/card/target-arrow';
import type { FloorMark, FloorPoint } from '@axe/ui/tabletop/floor-marks';

const SHAFT_THICKNESS = 6;
const HEAD_LENGTH = 26;
const HEAD_THICKNESS = 20;

/** The marks an arrow on the floor is drawn with: a shaft, and a head at the end it points to. */
export function arrowMarksOf(arrow: TargetArrowGeometry, colour: string): FloorMark[] {
  const turn = (arrow.angle * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const at = (along: number, across: number): FloorPoint => ({
    x: arrow.x + cos * along - sin * across,
    y: arrow.y + sin * along + cos * across,
  });
  const shaft = Math.max(arrow.length - HEAD_LENGTH, 1);
  return [
    {
      kind: 'line',
      points: [at(0, 0), at(shaft, 0)],
      stroke: { colour, widthPx: SHAFT_THICKNESS },
    },
    {
      kind: 'line',
      closed: true,
      points: [at(shaft, -HEAD_THICKNESS / 2), at(shaft + HEAD_LENGTH, 0), at(shaft, HEAD_THICKNESS / 2)],
      fill: { colour },
    },
  ];
}
