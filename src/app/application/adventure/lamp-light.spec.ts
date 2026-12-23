import { shineBy, type Shining, skinOfLamp } from '@axe/application/adventure/lamp-light';
import { LAMPS } from '@axe/domain/rules5e/lamps';
import { LightPreset } from '@axe/domain/tabletop/vision-types';

/** Something on the table that sheds no light yet, and tells how often it was written to. */
function dark(rotate = 0): { target: Shining; writes: () => number } {
  let writes = 0;
  const own = {
    lightEnabled: false,
    lightDirection: 0,
    rotate,
    lightPreset: LightPreset.CUSTOM,
    lightBrightRadius: 0,
    lightDimRadius: 0,
    lightAngle: 360,
  } as Shining;
  const target = new Proxy(own, {
    set: (at, key, value) => {
      writes++;
      return Reflect.set(at, key, value);
    },
  });
  return { target, writes: () => writes };
}

describe('the light of a flame on the table', () => {
  it('goes as far as the rules have it, in cells, the dim light counted from its middle', () => {
    const { target } = dark();
    shineBy(target, { id: 'torch', left: 1 });
    expect(target).toMatchObject({ lightEnabled: true, lightBrightRadius: 4, lightDimRadius: 8, lightAngle: 360 });
    shineBy(target, { id: 'hooded-lantern', left: 1, low: true });
    expect(target).toMatchObject({ lightEnabled: true, lightBrightRadius: 0, lightDimRadius: 1 });
  });

  it('is a cone the way it is thrown, told from the way its piece faces', () => {
    const { target } = dark();
    shineBy(target, { id: 'bullseye-lantern', left: 1, way: { x: 0, y: 1 } }, 30);
    expect(target).toMatchObject({ lightAngle: 53, lightDirection: 60, lightBrightRadius: 12, lightDimRadius: 24 });
    shineBy(target, { id: 'torch', left: 1 }, 30);
    expect(target).toMatchObject({ lightAngle: 360, lightDirection: 0 });
  });

  it('is written once, and not again as long as it burns the same', () => {
    const { target, writes } = dark();
    shineBy(target, { id: 'lamp', left: 9 });
    const before = writes();
    expect(before).toBeGreaterThan(0);
    shineBy(target, { id: 'lamp', left: 8 });
    expect(writes()).toBe(before);
  });

  it('has a picture for whatever may lie on the floor', () => {
    for (const id of LAMPS) expect(skinOfLamp(id)).toMatch(/^light_/);
  });
});
