import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { kindOfThing, thingsByKind } from '@axe/domain/map-editor/thing-kinds';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';

const { placement: _placement, altitude: _altitude, ...plain } = DEFAULT_FUNCTION_SPEC.terrain;

function thing(id: string, look: Partial<SceneThing['look']>): SceneThing {
  return { id, x: 0, y: 0, width: 1, depth: 1, turn: 0, lift: 0, look: { ...plain, ...look } };
}

describe('the list of the things of a map', () => {
  it.each([
    ['wall', { model: 'wall_crypt' }],
    ['wall', { model: '', height: 2, blocksClimb: true }],
    ['door', { model: 'wall_crypt', doorStyle: 'swing' }],
    ['furnishing', { model: 'aged_crate' }],
    ['nature', { model: 'tree_oak' }],
    ['light', { model: 'light_torch' }],
    ['light', { model: '', light: { ...plain.light, enabled: true } }],
    ['other', { model: 'held-in-the-room' }],
  ] as const)('lists as %s what is %o', (kind, look) => {
    expect(kindOfThing(thing('a', look))).toBe(kind);
  });

  it('gathers things by kind and by name, walls first', () => {
    const things = [
      thing('a', { model: 'tree_oak', name: 'オーク' }),
      thing('b', { model: 'prop_crate', name: '樽' }),
      thing('c', { model: 'prop_crate', name: '木箱' }),
      thing('d', { model: 'wall_crypt', name: '壁' }),
      thing('e', { model: 'prop_crate', name: '樽' }),
    ];
    const listed = thingsByKind(things, (a, b) => (a < b ? -1 : 1));
    expect(listed.map(({ kind, count }) => [kind, count])).toEqual([
      ['wall', 1],
      ['furnishing', 3],
      ['nature', 1],
    ]);
    expect(listed[1].names.map(({ name, things: held }) => [name, held.map(({ id }) => id)])).toEqual([
      ['木箱', ['c']],
      ['樽', ['b', 'e']],
    ]);
  });
});
