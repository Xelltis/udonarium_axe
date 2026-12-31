import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { lightOfPreset } from '@axe/domain/map-editor/thing-light';
import { alikeIn, isKitWall, wallDressed } from '@axe/domain/map-editor/thing-look';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { LIGHT_PRESETS, LightPreset } from '@axe/domain/tabletop/vision-types';

const { placement: _placement, altitude: _altitude, ...plain } = DEFAULT_FUNCTION_SPEC.terrain;
const WALL = { ...plain, model: 'wall_crypt', blocksSight: true, blocksLight: true };

function thing(look: Partial<SceneThing['look']>, over: Partial<SceneThing> = {}): SceneThing {
  return { id: 'a', x: 0, y: 0, width: 1, depth: 1, turn: 0, lift: 0, look: { ...plain, ...look }, ...over };
}

describe('alikeIn()', () => {
  it('answers what things are alike in, and null where they differ or there is none', () => {
    const [crate, barrel] = [thing({ name: '木箱', height: 1 }), thing({ name: '樽', height: 1 })];
    expect(alikeIn([crate, barrel], ({ look }) => look.height)).toBe(1);
    expect(alikeIn([crate, barrel], ({ look }) => look.name)).toBeNull();
    expect(alikeIn([], ({ look }) => look.name)).toBeNull();
  });
});

describe('wallDressed()', () => {
  it('lets sight and light through a window, and stops them again once the wall is plain', () => {
    const window = wallDressed(WALL, 'window');
    expect(window).toMatchObject({ wallLook: 'window', blocksSight: false, blocksLight: false });
    expect(wallDressed(window, '')).toMatchObject({ wallLook: '', blocksSight: true, blocksLight: true });
  });

  it('has an arch walked under, and what was an arch stand in the way as its walls say', () => {
    const arch = wallDressed(WALL, 'arch');
    expect(arch.passage).toBe('open');
    expect(wallDressed(arch, 'grate').passage).toBe('auto');
  });

  it('leaves what was set by hand alone where the look does not ask for it to change', () => {
    const dim = { ...WALL, blocksLight: false };
    expect(wallDressed(dim, 'pier')).toMatchObject({ blocksSight: true, blocksLight: false });
  });

  it('knows a wall of a kit by its name', () => {
    expect(isKitWall(thing({ model: 'wall_crypt' }))).toBe(true);
    expect(isKitWall(thing({ model: 'prop_crate' }))).toBe(false);
  });
});

describe('lightOfPreset()', () => {
  it('lights a lamp as its kind burns, and leaves one of its own as it was, lit', () => {
    const torch = lightOfPreset(LightPreset.TORCH, plain.light);
    expect(torch).toMatchObject({ enabled: true, preset: 'torch', dimRadius: LIGHT_PRESETS.torch.dimRadius });
    const own = { ...torch, dimRadius: 3, enabled: false };
    expect(lightOfPreset(LightPreset.CUSTOM, own)).toEqual({ ...own, enabled: true, preset: 'custom' });
  });
});
