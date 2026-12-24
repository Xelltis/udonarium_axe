import {
  gatheredSpots,
  INSIDE_EDGE_PX,
  keptInside,
  steppedOut,
  type ZoneToken,
} from '@axe/domain/tabletop/zone/zone-arrange';
import { distanceBetween, gatheredAbout, zoneCovers, type ZoneShape } from '@axe/domain/tabletop/zone/zone-geometry';

const CELL = 50;
const centre = { x: 500, y: 500 };
const circle: ZoneShape = { centre, square: false, reach: 150 };
const square: ZoneShape = { centre, square: true, reach: 125 };

function token(id: string, x: number, y: number, more: Partial<ZoneToken> = {}): ZoneToken {
  return { id, point: { x: 500 + x, y: 500 + y }, widthPx: CELL, side: 'pc', ...more };
}

/** Where the tokens end up, from the zone's centre, by piece. */
function columns(shape: ZoneShape, tokens: readonly ZoneToken[]): Map<string, { x: number; y: number }> {
  return new Map(
    [...gatheredSpots('columns', shape, tokens, CELL)].map(([id, spot]) => [
      id,
      { x: Math.round((spot.x - centre.x) * 100) / 100, y: Math.round((spot.y - centre.y) * 100) / 100 },
    ])
  );
}

describe('gatheredSpots', () => {
  describe('in a ring', () => {
    it('stands the tokens evenly round the centre, a piece bound to another on the one it is bound to', () => {
      const tokens = [token('a', 10, 0), token('b', 0, 0), token('rider', 0, 0, { ridingOn: 'b' }), token('c', 0, 5)];

      const spots = gatheredSpots('ring', circle, tokens, CELL);

      const ring = gatheredAbout(centre, 3, CELL * 0.75);
      expect([spots.get('a'), spots.get('b'), spots.get('c')]).toEqual(ring);
      expect(spots.get('rider')).toEqual(spots.get('b'));
    });
  });

  describe('in columns', () => {
    it('stands two sides half the reach to either side of the centre, tokens edge to edge about its height', () => {
      const spots = columns(circle, [token('a', -20, -10), token('b', -20, 30), token('x', 20, 0, { side: 'npc' })]);

      expect(spots.get('a')).toEqual({ x: -75, y: -25 });
      expect(spots.get('b')).toEqual({ x: -75, y: 25 });
      expect(spots.get('x')).toEqual({ x: 75, y: 0 });
    });

    it('puts the side standing further to the left on the whole to the left, whichever it is', () => {
      const spots = columns(circle, [
        token('a', 60, 0),
        token('b', -30, 0),
        token('x', 10, 0, { side: 'npc' }),
        token('y', -20, 0, { side: 'npc' }),
      ]);

      expect([spots.get('x')!.x, spots.get('a')!.x]).toEqual([-75, 75]);
    });

    it('goes by the lowest identifier where the sides stand level', () => {
      const spots = columns(circle, [token('m', 0, 0), token('b', 0, 0, { side: 'npc' })]);

      expect([spots.get('b')!.x, spots.get('m')!.x]).toEqual([-75, 75]);
    });

    it('keeps the order the tokens of a side stood in from the top', () => {
      const spots = columns(circle, [
        token('a', 0, 40),
        token('b', 0, -40),
        token('c', 0, 10),
        token('x', 90, 0, { side: 'npc' }),
      ]);

      const down = ['a', 'b', 'c'].sort((one, other) => spots.get(one)!.y - spots.get(other)!.y);
      expect(down).toEqual(['b', 'c', 'a']);
    });

    it('stands three sides evenly across the zone', () => {
      const spots = columns(circle, [
        token('a', -50, 0),
        token('b', 0, 0, { side: 'npc' }),
        token('c', 50, 0, { side: 'other' }),
      ]);

      expect([...spots.values()]).toEqual([
        { x: -100, y: 0 },
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ]);
    });

    it('adds a column outward of a side too many for one, every token within the zone and apart', () => {
      const big: ZoneShape = { ...circle, reach: 300 };
      const many = Array.from({ length: 12 }, (_, index) => token(`p${index}`, -50, index));

      const spots = columns(big, [...many, token('x', 50, 0, { side: 'npc' })]);
      const own = many.map(({ id }) => spots.get(id)!);

      const across = [...new Set(own.map(({ x }) => x))].sort((a, b) => b - a);
      expect(across).toEqual([-150, -200]);
      expect(own.filter(({ x }) => x === -150)).toHaveLength(11);
      expect(spots.get('x')).toEqual({ x: 150, y: 0 });
      expect(new Set(own.map(({ x, y }) => `${x}:${y}`)).size).toBe(12);
    });

    it('keeps every token inside a circle and a square alike, however many there are, no two on one spot', () => {
      for (const shape of [circle, square]) {
        for (const count of [1, 2, 5, 6, 9, 14, 20, 40]) {
          const tokens = Array.from({ length: count }, (_, index) =>
            token(`p${`${index}`.padStart(2, '0')}`, -30 + (index % 3), index * 3)
          );
          const spots = [
            ...gatheredSpots('columns', shape, [...tokens, token('x', 60, 0, { side: 'npc' })], CELL).values(),
          ];

          expect(
            spots.every((spot) => zoneCovers(shape, spot)),
            `${count}`
          ).toBe(true);
          expect(new Set(spots.map(({ x, y }) => `${x.toFixed(3)}:${y.toFixed(3)}`)).size, `${count}`).toBe(count + 1);
        }
      }
    });

    it('leaves tokens it has stood where they are when it stands them again, in one column or in more', () => {
      for (const count of [3, 9, 14]) {
        const tokens = [
          ...Array.from({ length: count }, (_, index) => token(`p${index}`, (index * 37) % 50, (index * 53) % 90)),
          ...Array.from({ length: count }, (_, index) => token(`n${index}`, 60, (index * 31) % 70, { side: 'npc' })),
        ];
        const once = gatheredSpots('columns', circle, tokens, CELL);

        const again = gatheredSpots(
          'columns',
          circle,
          tokens.map((one) => ({ ...one, point: once.get(one.id)! })),
          CELL
        );

        const shifts = tokens.map(({ id }) => distanceBetween(once.get(id)!, again.get(id)!));
        expect(Math.max(...shifts), `${count}`).toBeLessThan(0.01);
      }
    });

    it('stands a piece bound to another on that one, taking no place of its own', () => {
      const spots = columns(circle, [
        token('mount', -40, 0),
        token('rider', -40, 0, { ridingOn: 'mount' }),
        token('x', 40, 0, { side: 'npc' }),
        token('captive', 90, 0, { grabbedBy: 'x' }),
      ]);

      expect(spots.get('mount')).toEqual({ x: -75, y: 0 });
      expect(spots.get('rider')).toEqual({ x: -75, y: 0 });
      expect(spots.get('captive')).toEqual({ x: 75, y: 0 });
    });

    it('stands tokens of more than one size edge to edge', () => {
      const spots = columns(circle, [
        token('big', -40, -10, { widthPx: 100 }),
        token('small', -40, 10),
        token('x', 40, 0, { side: 'npc' }),
      ]);

      expect(spots.get('small')!.y - spots.get('big')!.y).toBe(75);
    });
  });

  describe('left where they are', () => {
    it('moves nothing inside the zone, and brings what is outside in to just within the edge', () => {
      const tokens = [token('in', 80, 60), token('on', 80, 60), token('out', 300, 400)];

      const spots = gatheredSpots('none', circle, tokens, CELL);

      expect(spots.get('in')).toEqual(tokens[0].point);
      expect(spots.get('on')).toEqual(tokens[1].point);
      const brought = spots.get('out')!;
      expect(distanceBetween(brought, centre)).toBeCloseTo(150 - INSIDE_EDGE_PX);
      expect((brought.y - centre.y) / (brought.x - centre.x)).toBeCloseTo(4 / 3);
    });
  });
});

describe('keptInside', () => {
  it('takes the nearest point within a square', () => {
    expect(keptInside(square, { x: 900, y: 510 })).toEqual({ x: 500 + 125 - INSIDE_EDGE_PX, y: 510 });
    expect(keptInside(square, { x: 510, y: 480 })).toEqual({ x: 510, y: 480 });
  });
});

describe('steppedOut', () => {
  const asIs = (point: { x: number; y: number }) => point;

  it('goes straight out past the edge by half a token, the way the token stands from the centre', () => {
    const spot = steppedOut(circle, [circle], { x: 540, y: 500 }, CELL, asIs);

    expect(spot.x).toBeCloseTo(500 + 150 + 25 + INSIDE_EDGE_PX);
    expect(spot.y).toBeCloseTo(500);
  });

  it('goes round to ground no other zone covers', () => {
    const beside: ZoneShape = { ...circle, centre: { x: 780, y: 500 } };

    const spot = steppedOut(circle, [circle, beside], { x: 540, y: 500 }, CELL, asIs);

    expect([circle, beside].some((zone) => zoneCovers(zone, spot))).toBe(false);
  });

  it('passes over a point the table has nowhere to stand a piece at', () => {
    const spot = steppedOut(circle, [circle], { x: 540, y: 500 }, CELL, (point) => (point.x > 600 ? null : point));

    expect(spot.x).toBeLessThanOrEqual(600);
    expect(zoneCovers(circle, spot)).toBe(false);
  });

  it('leaves a square by its nearest side', () => {
    const spot = steppedOut(square, [square], { x: 500, y: 460 }, CELL, asIs);

    expect(spot.x).toBeCloseTo(500);
    expect(spot.y).toBeCloseTo(500 - 125 - 25 - INSIDE_EDGE_PX);
  });
});
