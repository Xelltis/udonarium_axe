import {
  canvasOfPicture,
  fitReadPicture,
  retakeCanvasPicture,
  wearFittedFrame,
} from '@axe/infrastructure/table-3d/canvas-picture';
import { LONGEST_PICTURE_PX } from '@axe/infrastructure/table-3d/table-3d-port';
import { CanvasTexture, Texture } from 'three/webgpu';

function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

describe('a picture taken again from a canvas', () => {
  it('is taken again in place while the canvas keeps its size', () => {
    const picture = new CanvasTexture(canvasOf(1600, 1000));
    const letGo = vi.spyOn(picture, 'dispose');
    retakeCanvasPicture(picture);
    const taken = picture.version;

    retakeCanvasPicture(picture);

    expect(letGo).not.toHaveBeenCalled();
    expect(picture.version).toBeGreaterThan(taken);
  });

  it('is let go of on the graphics card first where the canvas has been made another size', () => {
    const canvas = canvasOf(1600, 1000);
    const picture = new CanvasTexture(canvas);
    const letGo = vi.spyOn(picture, 'dispose');
    retakeCanvasPicture(picture);

    canvas.width = 2000;
    retakeCanvasPicture(picture);
    expect(letGo).toHaveBeenCalledTimes(1);

    retakeCanvasPicture(picture);
    expect(letGo).toHaveBeenCalledTimes(1);
  });

  it('is sent as a copy brought down to the longest side the card takes, still drawn from its canvas', () => {
    const canvas = canvasOf(11000, 2000);
    const picture = new CanvasTexture(canvas);

    retakeCanvasPicture(picture, canvas);

    const sent = picture.image as HTMLCanvasElement;
    expect(sent).not.toBe(canvas);
    expect([sent.width, sent.height]).toEqual([LONGEST_PICTURE_PX, Math.round((2000 * LONGEST_PICTURE_PX) / 11000)]);
    expect(canvasOfPicture(picture)).toBe(canvas);
  });

  it('is sent whole again, as the canvas itself, once the canvas is short enough', () => {
    const canvas = canvasOf(11000, 2000);
    const picture = new CanvasTexture(canvas);
    retakeCanvasPicture(picture, canvas);

    canvas.width = 3200;
    retakeCanvasPicture(picture, canvas);

    expect(picture.image).toBe(canvas);
  });
});

describe('a picture read from a file', () => {
  it('is brought down to the longest side the card takes where it was read longer', () => {
    const picture = new Texture(canvasOf(16384, 7680));
    const sent = picture.version;

    fitReadPicture(picture);

    const image = picture.image as HTMLCanvasElement;
    expect([image.width, image.height]).toEqual([LONGEST_PICTURE_PX, LONGEST_PICTURE_PX * (7680 / 16384)]);
    expect(picture.version).toBeGreaterThan(sent);
  });

  it('closes the bitmap it was read into once the copy stands in for it', () => {
    const bitmap = { width: 16384, height: 7680, close: vi.fn() };
    const picture = new Texture(bitmap as unknown as ImageBitmap);

    fitReadPicture(picture);

    expect(picture.image).not.toBe(bitmap);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('is brought down to a shorter side where one is given', () => {
    const picture = new Texture(canvasOf(5000, 2500));

    fitReadPicture(picture, 2048);

    const image = picture.image as HTMLCanvasElement;
    expect([image.width, image.height]).toEqual([2048, 1024]);
  });

  it('is left as it is where it was read whole, or not read at all', () => {
    const whole = canvasOf(1600, 1000);
    const picture = new Texture(whole);
    fitReadPicture(picture);
    expect(picture.image).toBe(whole);

    const unread = new Texture();
    expect(() => fitReadPicture(unread)).not.toThrow();
  });
});

describe('a frame of a moving picture worn no longer than a side', () => {
  it('is worn as it is where it is no longer than the side', () => {
    const picture = new Texture();
    const frame = canvasOf(800, 600);

    wearFittedFrame(picture, frame, 2048);

    expect(picture.image).toBe(frame);
  });

  it('is brought down to the side on a canvas of the picture’s own, kept for every frame after', () => {
    const picture = new Texture();

    wearFittedFrame(picture, canvasOf(6000, 3000), 4096);
    const first = picture.image as HTMLCanvasElement;
    wearFittedFrame(picture, canvasOf(6000, 3000), 4096);

    expect([first.width, first.height]).toEqual([4096, 2048]);
    expect(picture.image).toBe(first);
  });
});
