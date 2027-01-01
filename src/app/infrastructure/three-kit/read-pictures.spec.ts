import { bringDownReadPictures, picturesOf, releaseReadPictures } from '@axe/infrastructure/three-kit/read-pictures';
import { MeshStandardMaterial, Texture } from 'three';

/** Pixels decoded from a file, as a bitmap is, which can be closed. */
function bitmap(): { width: number; height: number; close: ReturnType<typeof vi.fn> } {
  return { width: 4, height: 4, close: vi.fn() };
}

/** What the card does once it has been sent a picture. */
function send(picture: Texture): void {
  picture.onUpdate?.(picture);
}

describe('picturesOf', () => {
  it('names every picture a material wears once, whatever it wears it as', () => {
    const colour = new Texture();
    const bumps = new Texture();
    const material = new MeshStandardMaterial({ map: colour, normalMap: bumps, emissiveMap: colour });

    expect(picturesOf(material)).toEqual([colour, bumps]);
  });
});

describe('bringDownReadPictures', () => {
  class Bitmap {
    readonly close = vi.fn();
    constructor(
      readonly width: number,
      readonly height: number
    ) {}
  }
  const made = vi.fn((_from: unknown, to: { resizeWidth: number; resizeHeight: number }) =>
    Promise.resolve(new Bitmap(to.resizeWidth, to.resizeHeight))
  );
  const pictureOf = (pixels: unknown) => new Texture(pixels as HTMLImageElement);

  beforeEach(() => {
    made.mockClear();
    vi.stubGlobal('ImageBitmap', Bitmap);
    vi.stubGlobal('createImageBitmap', made);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('brings a picture too long down keeping its shape, once for all that are drawn from it, and lets go of what was read', async () => {
    const read = new Bitmap(2048, 1024);
    const colour = pictureOf(read);
    const copy = colour.clone();

    await bringDownReadPictures([colour, copy], 1024);

    expect(made).toHaveBeenCalledTimes(1);
    expect(colour.image).toMatchObject({ width: 1024, height: 512 });
    expect(copy.image).toBe(colour.image);
    expect(read.close).toHaveBeenCalledTimes(1);
  });

  it('leaves one short enough as it is, and one that is no image read whole', async () => {
    const [small, packed] = [new Bitmap(1024, 1024), { width: 4096, height: 4096 }];
    const pictures = [pictureOf(small), pictureOf(packed)];

    await bringDownReadPictures(pictures, 1024);

    expect(made).not.toHaveBeenCalled();
    expect(pictures.map(({ image }) => image)).toEqual([small, packed]);
    expect(small.close).not.toHaveBeenCalled();
  });

  it('leaves one the browser cannot bring down, or hands back as large as it was', async () => {
    const pictures = [new Bitmap(2048, 2048), new Bitmap(2048, 2048)].map(pictureOf);
    const read = pictures.map(({ image }) => image as unknown as Bitmap);
    const whole = new Bitmap(2048, 2048);
    made.mockRejectedValueOnce(new Error('no')).mockResolvedValueOnce(whole);

    await bringDownReadPictures(pictures, 1024);

    expect(pictures.map(({ image }) => image)).toEqual(read);
    for (const one of read) expect(one.close).not.toHaveBeenCalled();
    expect(whole.close).toHaveBeenCalledTimes(1);
  });
});

describe('releaseReadPictures', () => {
  it('closes the pixels of a picture drawn once the card has been sent it, and not before', () => {
    const pixels = bitmap();
    const colour = new Texture(pixels as unknown as HTMLImageElement);

    releaseReadPictures([colour], []);
    expect(pixels.close).not.toHaveBeenCalled();

    send(colour);
    expect(pixels.close).toHaveBeenCalledTimes(1);
    expect(colour.onUpdate).toBeNull();
  });

  it('closes the pixels of a picture not drawn at once', () => {
    const pixels = bitmap();

    releaseReadPictures([], [new Texture(pixels as unknown as HTMLImageElement)]);

    expect(pixels.close).toHaveBeenCalledTimes(1);
  });

  it('keeps pixels shared by pictures drawn until every one of them has been sent', () => {
    const pixels = bitmap();
    const colour = new Texture(pixels as unknown as HTMLImageElement);
    const copy = colour.clone();
    const unused = colour.clone();

    releaseReadPictures([colour, copy], [unused]);
    send(colour);
    expect(pixels.close).not.toHaveBeenCalled();

    send(copy);
    expect(pixels.close).toHaveBeenCalledTimes(1);
  });

  it('still tells whatever else listened for the picture being sent', () => {
    const colour = new Texture(bitmap() as unknown as HTMLImageElement);
    const listener = vi.fn();
    colour.onUpdate = listener;

    releaseReadPictures([colour], []);
    send(colour);

    expect(listener).toHaveBeenCalledWith(colour);
    expect(colour.onUpdate).toBe(listener);
  });

  it('leaves pixels that cannot be closed as they are', () => {
    const canvas = { width: 4, height: 4 };
    const colour = new Texture(canvas as unknown as HTMLImageElement);

    releaseReadPictures([colour], [new Texture(canvas as unknown as HTMLImageElement)]);

    expect(() => send(colour)).not.toThrow();
  });
});
