import {
  pictureEffectAt,
  type PictureRgb,
  readPictureEffects,
  shadePicture,
} from '@axe/domain/character/picture-effect';
import {
  changesStillPicture,
  type EffectSurface,
  type EffectSurfaceFactory,
  PictureEffectPainter,
  shadePixels,
  stillEffectPicture,
  stillPictureCode,
} from '@axe/infrastructure/replay/picture-effect-painter';
import type { ReplayFrameCanvas } from '@axe/infrastructure/replay/replay-canvas';
import { image, recorder } from '@axe/testing/canvas-recorder';

/** What a stand-in surface was asked to do, each as a line, in order. */
interface FakeSurface {
  readonly canvas: { width: number; height: number };
  readonly calls: string[];
  pixels: Uint8ClampedArray | null;
}

/** Surfaces that write down what is done on them, every point of the pictures drawn onto them the colour given. */
function surfaces(point: readonly [number, number, number, number] = [200, 100, 50, 255]) {
  const made: FakeSurface[] = [];
  const factory: EffectSurfaceFactory = (width, height) => {
    const calls: string[] = [];
    const surface = {
      canvas: { width, height },
      calls,
      pixels: null as Uint8ClampedArray | null,
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      shadowColor: '',
      shadowBlur: 0,
      shadowOffsetX: 0,
      fillStyle: '',
      filter: 'none',
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      clearRect: () => calls.push('clear'),
      drawImage(_source: unknown, x: number, y: number, w: number, h: number) {
        calls.push(
          `draw ${this.globalCompositeOperation} blur=${this.shadowBlur} at=${round(x)},${round(y)} ${round(w)}x${round(h)}`
        );
      },
      fillRect(x: number, y: number, w: number, h: number) {
        calls.push(
          `fill ${this.globalCompositeOperation} ${this.fillStyle} alpha=${round(this.globalAlpha)} ${round(w)}x${round(h)} at=${round(x)},${round(y)}`
        );
      },
      getImageData(_x: number, _y: number, w: number, h: number) {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let at = 0; at < data.length; at += 4) data.set(point, at);
        return { data };
      },
      putImageData(pixels: { data: Uint8ClampedArray }) {
        surface.pixels = pixels.data;
        calls.push('put');
      },
    };
    made.push(surface);
    return surface as unknown as EffectSurface;
  };
  return { factory, made };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * A frame that writes down how opaque it was as each picture was drawn on it, besides where it landed:
 * for a part of a picture drawn, where that part landed.
 */
function frame() {
  const canvas = recorder();
  const alphas: number[] = [];
  const draw = canvas.ctx.drawImage.bind(canvas.ctx) as (...args: unknown[]) => void;
  (canvas.ctx as unknown as { drawImage: (...args: unknown[]) => void }).drawImage = (...args: unknown[]) => {
    alphas.push((canvas.ctx as ReplayFrameCanvas).globalAlpha);
    draw(...(args.length === 9 ? [args[0], ...args.slice(5)] : args));
  };
  return { ...canvas, alphas };
}

const figure = image(100, 200);
const rect = { x: 0, y: 0, width: 100, height: 200 };

describe('shadePixels()', () => {
  it('changes every point a picture shows as the table and the page change it, and leaves those it does not show', () => {
    const sample = pictureEffectAt(readPictureEffects('color:tint/green blink:flash/red'), 250);
    const pixels = new Uint8ClampedArray([200, 100, 50, 255, 10, 20, 30, 0, 0, 255, 255, 128]);

    shadePixels(pixels, sample);

    const expected = (rgb: PictureRgb) => shadePicture(sample, rgb).map((channel) => Math.round(channel * 255));
    expect([...pixels.slice(0, 3)]).toEqual(expected([200 / 255, 100 / 255, 50 / 255]));
    expect([...pixels.slice(4, 8)]).toEqual([10, 20, 30, 0]);
    expect([...pixels.slice(8, 11)]).toEqual(expected([0, 1, 1]));
    expect(pixels[11]).toBe(128);
  });

  it('thins every point as far as asked', () => {
    const pixels = new Uint8ClampedArray([200, 100, 50, 200]);

    shadePixels(pixels, pictureEffectAt([], 0), 0.45);

    expect(pixels[3]).toBe(90);
  });
});

describe('PictureEffectPainter', () => {
  it('draws a picture with no effects where it goes, and works nothing out for it', () => {
    const { factory, made } = surfaces();
    const canvas = frame();

    new PictureEffectPainter(factory).paint(canvas.ctx, figure, rect, 'aura:spin', 0);

    expect(canvas.images).toEqual([expect.objectContaining({ image: figure, x: 0, y: 0, width: 100, height: 200 })]);
    expect(made).toHaveLength(0);
  });

  it('draws the copy with its colours worked out by the table’s rule, and works each out once', () => {
    const { factory, made } = surfaces();
    const painter = new PictureEffectPainter(factory);

    painter.paint(frame().ctx, figure, rect, 'color:silhouette/black', 0);
    const canvas = frame();
    painter.paint(canvas.ctx, figure, rect, 'color:silhouette/black motion:hop', 0);

    expect(made).toHaveLength(1);
    expect(canvas.images[0].image).toBe(made[0].canvas);
    expect([...made[0].pixels!.slice(0, 4)]).toEqual([0, 0, 0, 255]);
  });

  it('lets go of the copies worked from a picture once it is closed, as the next copy is worked out', () => {
    const { factory, made } = surfaces();
    const painter = new PictureEffectPainter(factory);
    const closing = image(100, 200);
    const open = image(100, 200);
    painter.paint(frame().ctx, closing, rect, 'color:silhouette/black', 0);
    painter.paint(frame().ctx, closing, rect, 'color:mono', 0);
    painter.paint(frame().ctx, open, rect, 'color:silhouette/black', 0);
    const sizes = () => made.map((surface) => `${surface.canvas.width}x${surface.canvas.height}`);
    expect(sizes()).toEqual(['100x200', '100x200', '100x200']);

    Object.assign(closing, { width: 0, height: 0 });
    painter.paint(frame().ctx, image(100, 200), rect, 'color:silhouette/black', 0);
    painter.paint(frame().ctx, open, rect, 'color:silhouette/black', 0);

    expect(sizes()).toEqual(['0x0', '0x0', '100x200', '100x200']);
  });

  it('lets go of every copy as it is done with', () => {
    const { factory, made } = surfaces();
    const painter = new PictureEffectPainter(factory);
    painter.paint(frame().ctx, figure, rect, 'color:silhouette/black', 0);

    painter.dispose();

    expect(made.map((surface) => surface.canvas.width)).toEqual([0]);
  });

  it('moves a standing picture about its foot, as far as the effects move it at that moment', () => {
    const canvas = frame();

    new PictureEffectPainter(surfaces().factory).paint(canvas.ctx, figure, rect, 'motion:float', 0, { still: true });

    expect(canvas.images[0]).toMatchObject({ x: 0, width: 100, height: 200 });
    expect(canvas.images[0].y).toBeCloseTo(-0.06 * 200);
  });

  it('grows a picture about its foot, so its foot stays where it stands', () => {
    const canvas = frame();
    const sample = pictureEffectAt(readPictureEffects('motion:pulse'), 140);

    new PictureEffectPainter(surfaces().factory).paint(canvas.ctx, figure, rect, 'motion:pulse', 140);

    const drawn = canvas.images[0];
    expect(drawn.width).toBeCloseTo(100 * sample.scale);
    expect(drawn.y + drawn.height).toBeCloseTo(200);
  });

  it('fades a picture as its effects fade it, never thinner than the floor', () => {
    const canvas = frame();

    new PictureEffectPainter(surfaces().factory).paint(canvas.ctx, figure, rect, 'fade:ghost', 0);

    expect(canvas.alphas).toEqual([0.45]);
  });

  it('thins a picture together with what else thins it, as stealth does, no thinner than the floor', () => {
    const alphaOf = (code: string, ms: number) => {
      const canvas = frame();
      new PictureEffectPainter(surfaces().factory).paint(canvas.ctx, figure, rect, code, ms, {}, 0.5);
      return canvas.alphas[0];
    };

    expect(alphaOf('', 0)).toBe(0.5);
    expect(alphaOf('fade:ghost', 0)).toBeCloseTo(0.225);
    expect(alphaOf('blink:blink', 400)).toBeCloseTo(0.2);
  });

  it('lays a flash over the picture cut to its shape, and a glow behind it, then draws them together where the picture goes', () => {
    const { factory, made } = surfaces();
    const canvas = frame();

    new PictureEffectPainter(factory).paint(canvas.ctx, figure, rect, 'glow:yellow blink:flash/red', 0, {
      still: true,
    });

    const [scratch] = made;
    const reach = 0.06 * 100;
    expect(scratch.calls).toEqual([
      'save',
      'clear',
      `draw source-over blur=0 at=${reach * 1.5},${reach * 1.5} 100x200`,
      `fill source-atop rgba(${[...redOf('red')].join(', ')}, 1) alpha=0.4 100x200 at=9,9`,
      expect.stringMatching(new RegExp(`^draw destination-over blur=${reach / 2} `)),
      expect.stringMatching(new RegExp(`^draw destination-over blur=${reach} `)),
      'restore',
    ]);
    expect(canvas.images[0]).toMatchObject({ image: scratch.canvas, x: -9, y: -9, width: 118, height: 218 });
  });

  it('draws the picture as its colours are where no surface can be made to lay the rest on', () => {
    const canvas = frame();

    new PictureEffectPainter(() => null).paint(canvas.ctx, figure, rect, 'glow:yellow', 0);

    expect(canvas.images).toEqual([expect.objectContaining({ image: figure, width: 100, height: 200 })]);
  });
});

describe('a picture held still with its effects', () => {
  it('is worth making only for effects that change its colours or how solid it is', () => {
    expect(changesStillPicture('color:silhouette/black')).toBe(true);
    expect(changesStillPicture('blink:flash/green')).toBe(true);
    expect(changesStillPicture('fade:ghost')).toBe(true);
    expect(changesStillPicture('blink:blink')).toBe(true);
    expect(changesStillPicture('glow:yellow motion:tremble')).toBe(false);
    expect(changesStillPicture('blink:shine')).toBe(false);
    expect(changesStillPicture('')).toBe(false);
    expect(changesStillPicture(undefined)).toBe(false);
  });

  it('is made of the effects that change it alone, so the same copy serves however the rest move or glow', () => {
    expect(stillPictureCode('motion:hop color:silhouette/black glow:yellow')).toBe('color:silhouette/black');
    expect(stillPictureCode('fade:ghost blink:flash/green motion:sway')).toBe('fade:ghost blink:flash/green');
    expect(stillPictureCode('glow:white blink:shine')).toBe('');
  });

  it('lays the colours and the fade of the still look into every point, the picture keeping its size', () => {
    const { factory } = surfaces([200, 100, 50, 200]);

    const made = stillEffectPicture(figure, 100, 200, 'color:mono fade:ghost', factory) as unknown as FakeSurface;

    const still = pictureEffectAt(readPictureEffects('color:mono fade:ghost'), 0, { still: true });
    const grey = shadePicture(still, [200 / 255, 100 / 255, 50 / 255]).map((channel) => Math.round(channel * 255));
    expect(made.canvas).toEqual({ width: 100, height: 200 });
    expect([...made.pixels!.slice(0, 4)]).toEqual([...grey, 90]);
  });

  it('is made of the still look of a flash, which holds it part of the way there', () => {
    const { factory } = surfaces();

    const made = stillEffectPicture(figure, 100, 200, 'blink:flash/red', factory) as unknown as FakeSurface;

    const still = pictureEffectAt(readPictureEffects('blink:flash/red'), 0, { still: true });
    expect(still.mix).toBe(0.4);
    expect([...made.pixels!.slice(0, 3)]).toEqual(
      shadePicture(still, [200 / 255, 100 / 255, 50 / 255]).map((channel) => Math.round(channel * 255))
    );
  });

  it('is not made for effects that change nothing it shows', () => {
    const { factory, made } = surfaces();

    expect(stillEffectPicture(figure, 100, 200, 'glow:yellow', factory)).toBeNull();
    expect(made).toHaveLength(0);
  });
});

function redOf(word: string): readonly number[] {
  return pictureEffectAt(readPictureEffects(`blink:flash/${word}`), 0, { still: true }).mixRgb.map((channel) =>
    Math.round(channel * 255)
  );
}
