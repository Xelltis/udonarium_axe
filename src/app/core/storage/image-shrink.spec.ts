import { shrinkFileToFit, shrinkImageToFit } from '@axe/core/storage/image-shrink';
import { movingPngBlob } from '@axe/testing/moving-picture-blob';
import { sizedBlob, standInPictures } from '@axe/testing/picture-stand-ins';
import { stubUnloadableImages } from '@axe/testing/unloadable-image';

describe('shrinkImageToFit', () => {
  const LIMIT = 1000;

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('takes the picture written out at its own size in the lighter format where that alone fits', async () => {
    const { written } = standInPictures({ width: 100, height: 50 }, (width, height) => width * height * 0.1);

    const fitted = await shrinkImageToFit(sizedBlob(5000, 'image/png'), LIMIT);

    expect(written).toEqual([{ width: 100, height: 50 }]);
    expect(fitted?.type).toBe('image/webp');
    expect(fitted?.size).toBe(500);
  });

  it('draws it smaller, its proportions kept and a little smaller each time, until it fits', async () => {
    const { written } = standInPictures({ width: 400, height: 200 }, (width, height) => width * height * 0.05 + 600);

    const fitted = await shrinkImageToFit(sizedBlob(5000, 'image/png'), LIMIT);

    expect(written).toEqual([
      { width: 400, height: 200 },
      { width: 176, height: 88 },
      { width: 149, height: 75 },
      { width: 126, height: 63 },
    ]);
    expect(fitted?.type).toBe('image/webp');
    expect(fitted!.size).toBeLessThanOrEqual(LIMIT);
  });

  it('gives up on a picture still over the limit at the smallest size tried', async () => {
    const { written } = standInPictures({ width: 400, height: 200 }, () => 2000);

    expect(await shrinkImageToFit(sizedBlob(5000, 'image/png'), LIMIT)).toBeNull();
    expect(written).toHaveLength(7);
  });

  it('leaves alone a picture that moves, and an SVG, which would lose their motion or their lines', async () => {
    const { written } = standInPictures({ width: 400, height: 200 }, () => 10);
    const moving = movingPngBlob();

    expect(await shrinkImageToFit(moving, moving.size - 1)).toBeNull();
    expect(await shrinkImageToFit(sizedBlob(5000, 'image/svg+xml'), LIMIT)).toBeNull();
    expect(written).toEqual([]);
  });

  it('gives up on a picture the browser cannot read', async () => {
    const { written } = standInPictures({ width: 400, height: 200 }, () => 10);
    stubUnloadableImages();

    expect(await shrinkImageToFit(sizedBlob(5000, 'image/png'), LIMIT)).toBeNull();
    expect(written).toEqual([]);
  });

  it('draws nothing more once it is no longer wanted', async () => {
    let wanted = true;
    const { written } = standInPictures({ width: 400, height: 200 }, (width, height) => {
      wanted = false;
      return width * height * 0.05 + 600;
    });

    const fitted = await shrinkImageToFit(sizedBlob(5000, 'image/png'), LIMIT, { stillWanted: () => wanted });

    expect(fitted).toBeNull();
    expect(written).toHaveLength(1);
  });

  it('hands back a picture within the limit as it is, drawing nothing', async () => {
    const { written } = standInPictures({ width: 400, height: 200 }, () => 10);
    const small = sizedBlob(LIMIT, 'image/png');

    expect(await shrinkImageToFit(small, LIMIT)).toBe(small);
    expect(written).toEqual([]);
  });
});

describe('shrinkFileToFit', () => {
  const LIMIT = 1000;

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function heavyFile(name: string): File {
    const file = new File(['w'], name, { type: 'image/png' });
    Object.defineProperty(file, 'size', { value: 5000 });
    return file;
  }

  it('names the file made to fit after the type it came out as, and never after the hash it came under', async () => {
    standInPictures({ width: 100, height: 50 }, (width, height) => width * height * 0.1);
    const hash = 'a'.repeat(64);

    expect((await shrinkFileToFit(heavyFile('scenery.png'), LIMIT))?.name).toBe('scenery.webp');
    expect((await shrinkFileToFit(heavyFile(`${hash}.png`), LIMIT))?.name).toBe(`${hash}-edited.webp`);
  });

  it('gives null for a file that cannot be made to fit, and a file that fits as it is', async () => {
    standInPictures({ width: 100, height: 50 }, () => 2000);
    const small = new File(['w'], 'small.png', { type: 'image/png' });

    expect(await shrinkFileToFit(heavyFile('scenery.png'), LIMIT)).toBeNull();
    expect(await shrinkFileToFit(small, LIMIT)).toBe(small);
  });
});
