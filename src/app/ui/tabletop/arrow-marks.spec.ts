import { arrowMarksOf } from '@axe/ui/tabletop/arrow-marks';

describe('arrowMarksOf', () => {
  it('draws a shaft along the arrow and a head pointing at its end', () => {
    const [shaft, head] = arrowMarksOf({ x: 10, y: 20, z: 0, length: 100, angle: 0 }, 'red');

    expect(shaft).toMatchObject({
      kind: 'line',
      stroke: { colour: 'red' },
      points: [
        { x: 10, y: 20 },
        { x: 84, y: 20 },
      ],
    });
    expect(head).toMatchObject({
      kind: 'line',
      closed: true,
      fill: { colour: 'red' },
      points: [{}, { x: 110, y: 20 }, {}],
    });
  });
});
