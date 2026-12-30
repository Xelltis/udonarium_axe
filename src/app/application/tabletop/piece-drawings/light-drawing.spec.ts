import { drawLight, drawLightModel } from '@axe/application/tabletop/piece-drawings/light-drawing';
import { floorPlace, stubPictures } from '@axe/application/tabletop/piece-drawings/piece-drawing-fixtures';
import { ObjectStore } from '@axe/core/sync/object-store';
import { LightSource } from '@axe/domain/tabletop/light-source';

describe('drawLight', () => {
  const made: LightSource[] = [];

  function light(): LightSource {
    const one = LightSource.create('L');
    made.push(one);
    return one;
  }

  afterEach(() => {
    for (const one of made.splice(0)) ObjectStore.instance.remove(one);
  });

  it('stands a light as its own picture, held in its cell keeping its shape', () => {
    const one = light();
    vi.spyOn(one, 'imageFile', 'get').mockReturnValue({ isEmpty: false, url: 'blob:lantern' } as never);
    const pictures = stubPictures();
    pictures.sizes.set('blob:lantern', { url: 'blob:lantern', width: 100, height: 120 });
    pictures.pages.set(one.identifier, { url: 'blob:bulb', widthPx: 36, heightPx: 36 });

    const drawn = drawLight(one, floorPlace(100, 200), 50, pictures);

    expect(drawn).toMatchObject([
      { id: `${one.identifier}#mark`, look: { url: 'blob:lantern' }, widthPx: 100 * (50 / 120), heightPx: 50 },
    ]);
  });

  it('stands a light with no picture of its own as the picture the page takes of its mark, clear while unlit', () => {
    const one = light();
    const pictures = stubPictures();
    pictures.pages.set(one.identifier, { url: 'blob:bulb', widthPx: 36, heightPx: 36 });

    const lit = drawLight(one, floorPlace(100, 200), 50, pictures);
    one.lightEnabled = false;
    const unlit = drawLight(one, floorPlace(100, 200), 50, pictures);

    expect(lit).toMatchObject([{ look: { url: 'blob:bulb' }, widthPx: 36, heightPx: 36 }]);
    expect(lit[0].opacity).toBeUndefined();
    expect(unlit[0].opacity).toBeLessThan(1);
  });

  it('leaves the picture of a light drawn as a model undrawn, standing where it is picked', () => {
    const one = light();
    const pictures = stubPictures();
    pictures.pages.set(one.identifier, { url: 'blob:bulb', widthPx: 36, heightPx: 36 });

    const [picture] = drawLight(one, floorPlace(100, 200), 50, pictures);

    expect(picture.hidden).toBeUndefined();
    expect(drawLight(one, floorPlace(100, 200), 50, pictures, true)).toEqual([{ ...picture, hidden: true }]);
  });

  it('turns the front of the model the way a light that shines one way does, and one that shines all round a little aside', () => {
    const one = light();
    const torch = { identifier: 'torch', heightCells: 0.7 };
    const turned = (direction: number, angle: number) => {
      one.lightDirection = direction;
      one.lightAngle = angle;
      return drawLightModel(one, floorPlace(100, 200), 50, torch, 'blob:torch').rotateDeg;
    };

    expect(turned(90, 200)).toBe(0);
    expect(turned(0, 200)).toBe(-90);
    expect(turned(0, 360)).toBe(turned(90, 360));
  });

  it('stands the model of a light on the middle of its cell as large as it is made, burning until it is put out', () => {
    const one = light();
    const torch = { identifier: 'torch', heightCells: 0.7 };

    const lit = drawLightModel(one, floorPlace(100, 200), 50, torch, 'blob:torch');
    one.lightEnabled = false;
    const out = drawLightModel(one, floorPlace(100, 200), 50, torch, 'blob:torch');

    expect(lit).toMatchObject({
      owner: one.identifier,
      kind: 'light-source',
      url: 'blob:torch',
      foot: { x: 125, y: 225, z: 0 },
      footprintPx: 50,
      heightPx: 35,
      throwsNoShadow: true,
    });
    expect(lit.putOut).toBeUndefined();
    expect(out.putOut).toBe(true);
  });

  it('draws nothing for a light with neither picture', () => {
    expect(drawLight(light(), floorPlace(0, 0), 50, stubPictures())).toEqual([]);
  });
});
