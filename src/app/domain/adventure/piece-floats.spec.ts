import { feetAloft, floatAt } from '@axe/domain/adventure/piece-floats';

const PX = 50;

describe('how high a piece floats', () => {
  it('is told in feet off the floor, over whatever it floats above', () => {
    expect(feetAloft({ altitude: 0, posZ: 0 }, PX)).toBe(0);
    expect(feetAloft({ altitude: 6, posZ: 0 }, PX)).toBe(30);
    expect(feetAloft({ altitude: 4, posZ: 100 }, PX)).toBe(30);
  });

  it('is nothing for one that only looks as if it floated', () => {
    expect(feetAloft({ altitude: 0.4, posZ: 100 }, PX)).toBe(0);
  });

  it('is set by the feet off the floor, less by what it floats above', () => {
    const piece = { altitude: 0, posZ: 100 };
    floatAt(piece, 30, PX);
    expect([piece.altitude, feetAloft(piece, PX)]).toEqual([4, 30]);
    floatAt(piece, 5, PX);
    expect(piece.altitude).toBe(0);
  });

  it('is taken back on the ground, but for the look of floating somebody gave it', () => {
    const high = { altitude: 3, posZ: 0 };
    floatAt(high, 0, PX);
    expect(high.altitude).toBe(0);
    const hovering = { altitude: 0.4, posZ: 0 };
    floatAt(hovering, 0, PX);
    expect(hovering.altitude).toBe(0.4);
  });
});
