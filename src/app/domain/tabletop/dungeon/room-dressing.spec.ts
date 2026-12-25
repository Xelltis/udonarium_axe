import { GROUND_AMBIENCE_KINDS } from '@axe/domain/effect/ambience/ambience-kind';
import { DUNGEON_ATMOSPHERE_IDS, DUNGEON_ATMOSPHERES } from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';
import { planDungeon } from '@axe/domain/tabletop/dungeon/dungeon-generator';
import { cellAt, DungeonCell } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { dressRooms } from '@axe/domain/tabletop/dungeon/room-dressing';
import { GridType } from '@axe/domain/tabletop/grid-type';

const { layout } = planDungeon({ atmosphere: 'crypt', roomCount: 12, seed: 7 });

describe('the effects laid in the rooms of a place', () => {
  it('lie over the floor of the rooms they are for, in no more areas than asked', () => {
    const chapels = layout.rooms.filter((room) => room.role === 'chamber' && room.set === 'chapel');
    const laid = dressRooms(
      layout,
      [{ kind: 'fog', roles: ['chamber'], set: 'chapel', share: 0.5, across: 3, density: 0.2, most: 4, color: '#fff' }],
      GridType.SQUARE
    );

    expect(chapels.length).toBeGreaterThan(0);
    expect(laid.length).toBeGreaterThan(0);
    expect(laid.length).toBeLessThanOrEqual(4);
    for (const { rect, color } of laid) {
      expect(color).toBe('#fff');
      expect(
        chapels.some(
          ({ x, y, w, h }) => rect.x >= x && rect.y >= y && rect.x + rect.w <= x + w && rect.y + rect.h <= y + h
        )
      ).toBe(true);
    }
  });

  it('lie once in the middle of a room where they are asked for as one, as wide as its floor has room for', () => {
    const laid = dressRooms(
      layout,
      [{ kind: 'holy', roles: ['boss'], size: 99, density: 0.4, most: 1 }],
      GridType.SQUARE
    );
    const boss = layout.rooms.find((room) => room.role === 'boss')!;

    expect(laid).toHaveLength(1);
    const { rect } = laid[0];
    expect(rect.w).toBe(rect.h);
    expect(rect.w).toBeLessThanOrEqual(Math.min(boss.w, boss.h));
    for (let y = rect.y; y < rect.y + rect.h; y++) {
      for (let x = rect.x; x < rect.x + rect.w; x++) expect(cellAt(layout, x, y)).toBe(DungeonCell.Room);
    }
  });

  it('are the same for the same place, are known to the table, and neither hurt nor slow anybody', () => {
    for (const atmosphere of DUNGEON_ATMOSPHERE_IDS) {
      const { dressings = [] } = DUNGEON_ATMOSPHERES[atmosphere];
      const plan = () => planDungeon({ atmosphere, roomCount: 8, seed: 11 });
      expect(dressings.length, atmosphere).toBeGreaterThan(0);
      for (const { kind } of dressings) expect(GROUND_AMBIENCE_KINDS, atmosphere).toContain(kind);
      expect(plan().blocks.ambiences).toEqual(plan().blocks.ambiences);
      if (DUNGEON_ATMOSPHERES[atmosphere].waterways) continue;
      expect(plan().blocks.slows, atmosphere).toBeUndefined();
      expect(plan().blocks.harms, atmosphere).toBeUndefined();
    }
  });
});
