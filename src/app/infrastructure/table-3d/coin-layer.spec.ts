import { surfaceFrame } from '@axe/domain/tabletop/surface-space';
import { FAINT_OPACITY } from '@axe/domain/tabletop/world/faint-parts';
import type { TableWorldCoin } from '@axe/domain/tabletop/world/table-coins';
import { CoinLayer } from '@axe/infrastructure/table-3d/coin-layer';
import type { PictureWearer } from '@axe/infrastructure/table-3d/moving-pictures';
import type { Mesh, MeshBasicNodeMaterial } from 'three/webgpu';

/** A coin lying on the floor, its front showing the picture at a URL. */
function coin(pictureUrl: string): TableWorldCoin {
  return {
    id: 'coin-1',
    face: surfaceFrame('floor', { widthPx: 1000, depthPx: 1000, wallHeightPx: 500 }),
    x: 100,
    y: 100,
    base: 0,
    radiusPx: 25,
    thicknessPx: 4,
    rotateDeg: 0,
    outer: { side: 'front', pictureUrl },
    inner: { side: 'back', pictureUrl: '' },
    backUp: false,
  };
}

describe('CoinLayer', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => vi.restoreAllMocks());

  it('has the face showing a picture wear it as it moves, to be painted again from each frame, until the coin goes', () => {
    const calledOff = vi.fn();
    const worn: { url: string; wearer: PictureWearer }[] = [];
    const layer = new CoinLayer(
      () => undefined,
      () => undefined,
      (url, wearer) => {
        worn.push({ url, wearer });
        return calledOff;
      }
    );

    layer.set([coin('blob:apng')]);

    expect(worn.map(({ url }) => url)).toEqual(['blob:apng']);
    const drawnFrom: unknown[] = [];
    const painting: object = new Proxy(() => painting, {
      get: (_target, name) => (name === 'drawImage' ? (picture: unknown) => drawnFrom.push(picture) : painting),
      apply: () => painting,
    });
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(painting as CanvasRenderingContext2D);
    const frame = document.createElement('canvas');
    frame.width = frame.height = 8;
    worn[0].wearer.paint!(frame, frame);
    expect(drawnFrom).toContain(frame);

    layer.set([]);
    expect(calledOff).toHaveBeenCalledOnce();
  });

  it('has the frame a face stands on put back once its still picture has been painted over it', () => {
    const redressed: unknown[] = [];
    const layer = new CoinLayer(
      () => undefined,
      () => undefined,
      () => () => undefined,
      (texture) => redressed.push(texture)
    );
    const loading: HTMLImageElement[] = [];
    const making = vi.spyOn(window, 'Image').mockImplementation(function () {
      const picture = document.createElement('img');
      loading.push(picture);
      return picture;
    } as unknown as typeof Image);

    layer.set([coin('blob:apng')]);
    loading[0].onload?.(new Event('load'));

    expect(redressed).toHaveLength(1);
    making.mockRestore();
  });

  it('draws a coin put out of sight faint, sides and rim, sharing nothing with a coin drawn whole', () => {
    const layer = new CoinLayer(() => undefined);

    layer.set([coin(''), { ...coin(''), id: 'coin-2', faint: true }]);

    const [whole, faint] = layer.group.children.map((body) =>
      body.children.map((part) => (part as Mesh).material as MeshBasicNodeMaterial)
    );
    for (const material of faint) {
      expect(material.transparent).toBe(true);
      expect(material.opacity).toBeCloseTo(FAINT_OPACITY, 6);
      expect(material.depthWrite).toBe(false);
      expect(whole).not.toContain(material);
    }
    for (const material of whole) expect(material.opacity).toBe(1);
  });
});
