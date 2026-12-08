import {
  canvasOfPicture,
  fitReadPicture,
  fittedSize,
  retakeCanvasPicture,
  takeInReadPicture,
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

  it('tells, as it comes, of the pixels it was read into, not the frame of a moving picture put on it after', () => {
    const picture = new Texture(canvasOf(5000, 2500));
    const frame = canvasOf(2048, 1024);
    const order: string[] = [];
    let told: unknown = null;

    takeInReadPicture(
      picture,
      2048,
      (worn) => {
        order.push('redress');
        worn.image = frame;
      },
      (read) => {
        order.push('came');
        told = read;
      }
    );

    expect(order).toEqual(['redress', 'came']);
    expect(told).not.toBe(frame);
    expect([(told as HTMLCanvasElement).width, (told as HTMLCanvasElement).height]).toEqual([2048, 1024]);
    expect(picture.image).toBe(frame);
  });
});

describe('a frame of a moving picture worn no longer than a side', () => {
  it('is worn as it is where it is no longer than the side', () => {
    const picture = new Texture();
    const frame = canvasOf(800, 600);

    wearFittedFrame(picture, frame, 2048, frame);

    expect(picture.image).toBe(frame);
  });

  it('is brought down to the side on a canvas of the picture’s own, kept for every frame after', () => {
    const picture = new Texture();
    const source = { width: 6000, height: 3000 };

    wearFittedFrame(picture, canvasOf(6000, 3000), 4096, source);
    const first = picture.image as HTMLCanvasElement;
    wearFittedFrame(picture, canvasOf(6000, 3000), 4096, source);

    expect([first.width, first.height]).toEqual([4096, 2048]);
    expect(picture.image).toBe(first);
  });

  it('is as large as its still picture brought down to the side, from whatever size its frames were drawn at', () => {
    const source = { width: 8193, height: 3037 };
    const still = new Texture(canvasOf(source.width, source.height));
    fitReadPicture(still, 4096);
    const drawn = fittedSize(source, LONGEST_PICTURE_PX);
    const picture = new Texture();

    wearFittedFrame(picture, canvasOf(drawn.width, drawn.height), 4096, source);

    const [worn, kept] = [picture.image as HTMLCanvasElement, still.image as HTMLCanvasElement];
    expect([worn.width, worn.height]).toEqual([kept.width, kept.height]);
  });

  it('keeps its copy at its size from frame to frame rather than making it afresh for each', () => {
    const picture = new Texture();
    const source = { width: 6000, height: 3000 };
    wearFittedFrame(picture, canvasOf(6000, 3000), 4096, source);
    const copy = picture.image as HTMLCanvasElement;
    const resized = vi.fn();
    Object.defineProperty(copy, 'width', { get: () => 4096, set: resized });
    Object.defineProperty(copy, 'height', { get: () => 2048, set: resized });

    wearFittedFrame(picture, canvasOf(6000, 3000), 4096, source);

    expect(resized).not.toHaveBeenCalled();
    expect(picture.image).toBe(copy);
  });
});
