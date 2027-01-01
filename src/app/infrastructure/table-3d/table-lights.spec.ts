import type { Table3dShadowLight } from '@axe/infrastructure/table-3d/table-3d-port';
import { TableLights } from '@axe/infrastructure/table-3d/table-lights';
import type { SceneVeil } from '@axe/infrastructure/table-3d/veil';

/** A lamp of a scene standing so far to the east, as the table hands it over. */
function lampAt(x: number): Table3dShadowLight {
  return { x, y: 100, z: 50, dimPx: 200, color: '#ffaa55', angle: 360, direction: 0, pitch: 0, animation: 'torch' };
}

describe('TableLights', () => {
  let lights: TableLights;

  beforeEach(() => {
    const veil = { ambient: 0, setLamps: vi.fn(), setSkyMirror: vi.fn() } as unknown as SceneVeil;
    lights = new TableLights(veil, { redraw: vi.fn() });
    lights.setSlots(4, true);
    lights.setShadowLights([100, 200, 300, 400].map(lampAt));
    drawn();
  });

  /** Has the shadows asked for drawn, and answers where the lamps stand whose shadows were. */
  function drawn(): number[] {
    const asked = lights.lamps.filter(({ shadow }) => shadow.needsUpdate);
    for (const { shadow } of lights.lamps) shadow.needsUpdate = false;
    return asked.map(({ position }) => position.x).sort((a, b) => a - b);
  }

  const lit = () => lights.lamps.filter(({ intensity }) => intensity > 0).map(({ position }) => position.x);

  it('draws the shadows of the one lamp that took the place of another, and of none that stayed', () => {
    const before = lit();
    expect(lights.setShadowLights([300, 500, 100, 200].map(lampAt))).toBe(true);

    expect(drawn()).toEqual([500]);
    expect(lit().filter((x) => x !== 500)).toEqual(before.filter((x) => x !== 400));
  });

  it('draws none again as the lamps are only lit anew, by the dark changing or by flickering', () => {
    lights.relight();
    lights.flicker(1234);

    expect(drawn()).toEqual([]);
    expect(lit()).toHaveLength(4);
  });

  it('draws those of a lamp that moved or reaches further', () => {
    lights.setShadowLights([lampAt(100), { ...lampAt(200), y: 150 }, { ...lampAt(300), dimPx: 400 }, lampAt(400)]);

    expect(drawn()).toEqual([200, 300]);
  });

  it('draws them all again as what throws them has moved, a lamp left dark meanwhile as it is next lit', () => {
    lights.setShadowLights([100, 200, 300].map(lampAt));
    lights.shadowsMoved();
    expect(drawn()).toEqual([100, 200, 300]);

    lights.setShadowLights([100, 200, 300, 400].map(lampAt));
    expect(drawn()).toEqual([400]);
  });

  it('draws nothing for a lamp that went dark and came back with nothing moved meanwhile', () => {
    lights.setShadowLights([100, 200, 300].map(lampAt));
    lights.setShadowLights([100, 200, 300, 400].map(lampAt));

    expect(drawn()).toEqual([]);
    expect([...lit()].sort((a, b) => a - b)).toEqual([100, 200, 300, 400]);
  });
});
