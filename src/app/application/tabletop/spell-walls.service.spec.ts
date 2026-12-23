import { TestBed } from '@angular/core/testing';
import { SpellWallsService } from '@axe/application/tabletop/spell-walls.service';
import type { TableWorldSpellWall } from '@axe/domain/tabletop/world/spell-walls';

const wallOf = (id: string): TableWorldSpellWall => ({
  id,
  stuff: 'ice',
  shape: { is: 'block', parts: [], footPx: 0 },
  highPx: 100,
  faint: false,
});

describe('SpellWallsService', () => {
  it('stands the walls of every teller, each in place of those it told of before', () => {
    const walls = TestBed.inject(SpellWallsService);
    const ids = () => walls.all().map(({ id }) => id);
    walls.stand('left', [wallOf('a'), wallOf('b')]);
    walls.stand('hand', [wallOf('c')]);
    expect(ids()).toEqual(['a', 'b', 'c']);
    walls.stand('left', [wallOf('d')]);
    expect(ids()).toEqual(['d', 'c']);
    walls.stand('left', []);
    walls.stand('hand', []);
    expect(ids()).toEqual([]);
  });

  it('answers the same nothing while none stands, for nothing to be drawn anew', () => {
    const walls = TestBed.inject(SpellWallsService);
    const before = walls.all();
    walls.stand('left', []);
    expect(walls.all()).toBe(before);
  });
});
