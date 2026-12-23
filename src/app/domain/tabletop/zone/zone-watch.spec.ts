import { resolveZoneRules } from '@axe/domain/tabletop/zone/zone-rules';
import { ZonePieceInput, zoneStateOf } from '@axe/domain/tabletop/zone/zone-state';
import { ZoneWatch } from '@axe/domain/tabletop/zone/zone-watch';

const rules = resolveZoneRules({ enabled: true, sizes: '2:2:3,10:4:7' });

function piece(id: string, x: number, more: Partial<ZonePieceInput> = {}): ZonePieceInput {
  return { id, point: { x, y: 0 }, zone: 'z1', offField: false, count: 1, side: 'pc', ...more };
}

describe('ZoneWatch', () => {
  let watch: ZoneWatch;

  beforeEach(() => {
    watch = new ZoneWatch();
  });

  /** Has the watch see the pieces with one zone, its centre at `centre`, at a time. */
  function see(pieces: ZonePieceInput[], now: number, centre = 0): void {
    const zone = { id: 'z1', centre: { x: centre, y: 0 }, limit: null, square: false, forming: false };
    watch.note(pieces, zoneStateOf({ zones: [zone], pieces, rules, pxPerMetre: 1 }), now);
  }

  const foe = piece('b', 0, { side: 'npc' });

  it('says a token has stayed while it stands where it was last seen in the zone it names', () => {
    see([piece('a', 1), foe], 0);

    expect(watch.stayed('a', 'z1', { x: 1, y: 0 })).toBe(true);
    expect(watch.stayed('a', 'z1', { x: 1.5, y: 0 })).toBe(false);
    expect(watch.stayed('a', 'z2', { x: 1, y: 0 })).toBe(false);
    expect(watch.stayed('unseen', 'z1', { x: 1, y: 0 })).toBe(false);
  });

  it('says none has of a piece seen in no zone there, as one carried out of it is', () => {
    see([piece('a', 30), piece('c', 1), foe], 0);

    expect(watch.stayed('a', 'z1', { x: 30, y: 0 })).toBe(false);
    expect(watch.stayed('a', '', { x: 30, y: 0 })).toBe(false);
  });

  it('tells a token that moved from one first seen, and forgets one that has gone', () => {
    see([piece('a', 1), foe], 100);
    expect(watch.movedSince('a', 0)).toBe(false);

    see([piece('a', 2), foe], 200);
    see([piece('a', 2), foe], 300);
    expect(watch.movedSince('a', 200)).toBe(true);
    expect(watch.movedSince('a', 201)).toBe(false);

    see([foe], 400);
    expect(watch.movedSince('a', 0)).toBe(false);
  });

  it('keeps which zones drew back or moved off until asked for them, and none that grew', () => {
    see([piece('a', 1), foe], 0);
    see([piece('a', 1), piece('c', 1), foe], 0);
    expect(watch.hasDrawnBack).toBe(false);

    see([piece('a', 1), foe], 0);
    expect(watch.hasDrawnBack).toBe(true);
    expect(watch.takeDrawnBack()).toEqual(['z1']);
    expect(watch.hasDrawnBack).toBe(false);

    see([piece('a', 1), foe], 0, 0.5);
    expect(watch.takeDrawnBack()).toEqual(['z1']);
    expect(watch.takeDrawnBack()).toEqual([]);
  });
});
