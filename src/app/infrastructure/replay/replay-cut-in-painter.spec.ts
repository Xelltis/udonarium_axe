import { writeLetterDetail } from '@axe/domain/media/cut-in-letter-detail';
import { letterFrames, type LetterRun, letterSpecOf } from '@axe/domain/media/cut-in-letter-motion';
import { layerSpanOf } from '@axe/domain/media/cut-in-scene-timeline';
import type { CutInClockSpan } from '@axe/domain/media/cut-in-words';
import type { ReplayCutInLayer, ReplayCutInScene } from '@axe/domain/replay/replay-cut-in-scene';
import type { ReplayFrameAssets, ReplayFrameCanvas } from '@axe/infrastructure/replay/replay-canvas';
import { paintReplayCutInScene } from '@axe/infrastructure/replay/replay-cut-in-painter';
import { image, recorder } from '@axe/testing/canvas-recorder';

/** The part of a 1080p frame a cut-in is played into. */
const area = { x: 24, y: 96, width: 1872, height: 600 };

/** When the cut-in was played on the day where the test runs, a few seconds before a quarter to ten. */
const PLAYED_AT = new Date(2026, 11, 2, 21, 44, 58).getTime();

/** The span the cut-in was played over in the video: from when it was played, for 3.5 seconds. */
const shown: CutInClockSpan = { shownAtMs: PLAYED_AT, playbackMs: 3_500, countsFromMs: PLAYED_AT };

describe('paintReplayCutInScene()', () => {
  function sceneOf(layers: Partial<ReplayCutInScene['layers'][number]>[]): ReplayCutInScene {
    return {
      durationMs: 1000,
      sceneLoop: false,
      backgroundColor: '',
      layers: layers.map((layer) => ({
        kind: 'image',
        hidden: false,
        x: 0,
        y: 0,
        width: 400,
        height: 200,
        anchorX: 0.5,
        anchorY: 0.5,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        skewXDeg: 0,
        skewYDeg: 0,
        clip: 'none',
        wipeShape: 'none',
        wipe: 1,
        crumbleShape: 'none',
        crumble: 1,
        opacity: 1,
        blur: 0,
        startMs: 0,
        endMs: 0,
        imageIdentifier: '',
        objectFit: 'contain',
        objectPosX: 50,
        objectPosY: 50,
        text: '',
        fontSizePx: 32,
        fontWeight: 700,
        color: '#ffffff',
        textAlign: 'center',
        strokeColor: '',
        strokeWidthPx: 0,
        letterSpacingPx: 0,
        lineHeight: 1.15,
        vertical: false,
        letterMotion: '',
        letterStaggerMs: 0,
        letterDurationMs: 0,
        letterDetail: '',
        fillShape: 'linear',
        fillFrom: '#000000',
        fillMid: '',
        fillTo: '',
        fillAngleDeg: 90,
        fillScalePx: 24,
        effect: 'none',
        effectStrength: 1,
        effectColor: '#ffffff',
        tracks: {},
        ...layer,
      })),
    };
  }

  const assets: ReplayFrameAssets = { imageOf: (identifier) => (identifier === 'pic' ? image(400, 200) : null) };

  it('types a layer\u2019s letters on one at a time, as the stage does, and draws them all once they are on', () => {
    const scene = sceneOf([
      { kind: 'text', text: 'いくぞ', letterMotion: 'type', letterStaggerMs: 100, startMs: 200, fontSizePx: 40 },
    ]);

    const early = recorder();
    paintReplayCutInScene(early.ctx, area, scene, assets, 350, shown);
    expect(early.texts.map((text) => text.text)).toEqual(['い', 'く']);

    const late = recorder();
    paintReplayCutInScene(late.ctx, area, scene, assets, 900, shown);
    expect(late.texts.map((text) => text.text)).toEqual(['い', 'く', 'ぞ']);
    const xs = late.texts.map((text) => text.x);
    expect(xs[0]).toBeLessThan(xs[1]);
    expect(xs[1]).toBeLessThan(xs[2]);
  });

  it('sets a decoding glyph over its own letter as the stage does: centred where it fits, from the start where wider', () => {
    const scene = sceneOf([
      { kind: 'text', text: 'iMi', letterMotion: 'decode', letterStaggerMs: 90, startMs: 0, fontSizePx: 40 },
    ]);
    const widthOf = (text: string) => [...text].reduce((sum, letter) => sum + (letter === 'i' ? 10 : 40), 0);
    const drawnAt = (atMs: number) => {
      const { ctx } = recorder();
      const drawn: { text: string; x: number }[] = [];
      Object.assign(ctx, {
        measureText: (text: string) => ({ width: widthOf(text) }),
        fillText: (text: string, x: number) => drawn.push({ text, x }),
      });
      paintReplayCutInScene(ctx, area, scene, assets, atMs, shown);
      return drawn;
    };

    const scrambled = drawnAt(60).map((one, rank) => ({ ...one, letter: 'iMi'[rank] }));
    const shifted = scrambled.filter((one) => one.text !== one.letter);

    expect(shifted.length).toBeGreaterThan(0);
    for (const one of shifted) {
      expect(one.x).toBe(Math.max(0, (widthOf(one.text) - widthOf(one.letter)) / 2));
    }
    expect(shifted.some((one) => one.letter === 'i' && one.x === 15)).toBe(true);
    expect(drawnAt(5_000).map((one) => one.x)).toEqual([0, 0, 0]);
  });

  it('draws a layer whose letters come on all at once as whole lines, as before', () => {
    const plain = recorder();
    paintReplayCutInScene(plain.ctx, area, sceneOf([{ kind: 'text', text: 'いくぞ' }]), assets, 0, shown);

    expect(plain.texts.map((text) => text.text)).toEqual(['いくぞ']);
  });

  it('leaves a name a text layer asks for unknown, since a video does not know who played the cut-in', () => {
    const plain = recorder();
    paintReplayCutInScene(plain.ctx, area, sceneOf([{ kind: 'text', text: '{character}、参戦！' }]), assets, 0, shown);

    expect(plain.texts.map((text) => text.text)).toEqual(['？？？、参戦！']);
  });

  it('moves the words telling the time on with each frame, from when the cut-in was played', () => {
    const scene = sceneOf([{ kind: 'text', text: '{time} {elapsed} {remaining}' }]);
    const wordsAt = (elapsedMs: number) => {
      const frame = recorder();
      paintReplayCutInScene(frame.ctx, area, scene, assets, elapsedMs, shown);
      return frame.texts.map((text) => text.text);
    };

    expect(wordsAt(0)).toEqual(['21:44 0:00 0:04']);
    expect(wordsAt(1_000)).toEqual(['21:44 0:01 0:03']);
    expect(wordsAt(2_600)).toEqual(['21:45 0:02 0:01']);
    expect(wordsAt(3_500)).toEqual(['21:45 0:03 0:00']);
  });

  it('moves the words telling the time on letter by letter too, for a layer whose letters come on one at a time', () => {
    const scene = sceneOf([{ kind: 'text', text: '{elapsed}', letterMotion: 'type', letterStaggerMs: 10 }]);

    const early = recorder();
    paintReplayCutInScene(early.ctx, area, scene, assets, 100, shown);
    const late = recorder();
    paintReplayCutInScene(late.ctx, area, scene, assets, 2_100, shown);

    expect(early.texts.map((text) => text.text).join('')).toBe('0:00');
    expect(late.texts.map((text) => text.text).join('')).toBe('0:02');
  });

  it('leaves a word it does not know as it was typed', () => {
    const plain = recorder();
    paintReplayCutInScene(plain.ctx, area, sceneOf([{ kind: 'text', text: '{date} {{time}}' }]), assets, 0, shown);

    expect(plain.texts.map((text) => text.text)).toEqual(['{date} {time}']);
  });

  it('draws the picture of every layer that has one', () => {
    const { ctx, images } = recorder();
    const scene = sceneOf([{ imageIdentifier: 'pic' }, { imageIdentifier: 'pic', y: 200 }]);

    paintReplayCutInScene(ctx, area, scene, assets, 0, shown);

    expect(images).toHaveLength(2);
  });

  it('follows the track as the shot goes on', () => {
    const scene = sceneOf([
      {
        imageIdentifier: 'pic',
        tracks: {
          x: [
            { t: 0, v: 0, e: 'linear' },
            { t: 1000, v: 400 },
          ],
        },
      },
    ]);

    const early = recorder();
    paintReplayCutInScene(early.ctx, area, scene, assets, 0, shown);
    const late = recorder();
    paintReplayCutInScene(late.ctx, area, scene, assets, 1000, shown);

    expect(late.images[0].x).toBeGreaterThan(early.images[0].x);
  });

  it('leaves out a layer that is not on screen yet', () => {
    const { ctx, images } = recorder();
    const scene = sceneOf([{ imageIdentifier: 'pic', startMs: 800 }]);

    paintReplayCutInScene(ctx, area, scene, assets, 0, shown);

    expect(images).toHaveLength(0);
  });

  it('leaves out a layer that is turned off', () => {
    const { ctx, images } = recorder();

    paintReplayCutInScene(ctx, area, sceneOf([{ imageIdentifier: 'pic', hidden: true }]), assets, 0, shown);

    expect(images).toHaveLength(0);
  });

  it('writes the words of a text layer, outline first', () => {
    const { ctx, texts, strokes } = recorder();
    const scene = sceneOf([{ kind: 'text', text: '見せ場だ', strokeColor: '#000000', strokeWidthPx: 2 }]);

    paintReplayCutInScene(ctx, area, scene, assets, 0, shown);

    expect(strokes.map((stroke) => stroke.text)).toContain('見せ場だ');
    expect(texts.map((text) => text.text)).toContain('見せ場だ');
  });

  it('paints a band in the colour it was given', () => {
    const { ctx, fills } = recorder();
    const scene = sceneOf([{ kind: 'fill', fillFrom: '#123456' }]);

    paintReplayCutInScene(ctx, area, scene, assets, 0, shown);

    expect(fills.map((fill) => fill.color)).toContain('#123456');
  });

  it('paints a striped band as bands rather than as one wash', () => {
    const { ctx, fills } = recorder();
    const scene = sceneOf([{ kind: 'fill', fillShape: 'stripes', fillFrom: '#111111', fillTo: '#eeeeee' }]);

    paintReplayCutInScene(ctx, area, scene, assets, 0, shown);

    const colours = new Set(fills.map((fill) => fill.color));
    expect(colours.has('#111111')).toBe(true);
    expect(colours.has('#eeeeee')).toBe(true);
    expect(fills.length).toBeGreaterThan(4);
  });

  it('lays speed lines down as wedges rather than as one wash', () => {
    const { ctx, fills } = recorder();
    const wedges = vi.spyOn(ctx, 'moveTo');
    const filledIn: string[] = [];
    vi.spyOn(ctx, 'fill').mockImplementation(() => {
      filledIn.push(String(ctx.fillStyle));
    });
    // A ray of 7 degrees, three rays apart: eighteen wedges go round, the last of them past the full turn.
    const scene = sceneOf([{ kind: 'fill', fillShape: 'speedlines', fillFrom: '#222222', fillScalePx: 84 }]);

    paintReplayCutInScene(ctx, area, scene, assets, 0, shown);

    expect(wedges).toHaveBeenCalledTimes(18);
    expect(filledIn).toEqual(Array(18).fill('#222222'));
    expect(fills).toHaveLength(0);
  });

  it('lays halftone down as a grid of dots', () => {
    const dots: number[] = [];
    const { ctx } = recorder();
    (ctx as unknown as { arc: (x: number, y: number) => void }).arc = (x) => dots.push(x);
    const scene = sceneOf([{ kind: 'fill', fillShape: 'halftone', fillFrom: '#000000', fillScalePx: 40 }]);

    paintReplayCutInScene(ctx, area, scene, assets, 0, shown);

    expect(dots.length).toBeGreaterThan(4);
  });

  it('repeats a striped band at the pitch it was given', () => {
    const wide = recorder();
    const tight = recorder();
    const band = { kind: 'fill' as const, fillShape: 'stripes' as const, fillFrom: '#111111', fillTo: '#eeeeee' };

    paintReplayCutInScene(wide.ctx, area, sceneOf([{ ...band, fillScalePx: 80 }]), assets, 0, shown);
    paintReplayCutInScene(tight.ctx, area, sceneOf([{ ...band, fillScalePx: 8 }]), assets, 0, shown);

    expect(tight.fills.length).toBeGreaterThan(wide.fills.length);
  });

  it('cuts a layer down to the outline it was given', () => {
    const clipped: string[] = [];
    const { ctx } = recorder();
    (ctx as unknown as { clip: () => void }).clip = () => clipped.push('clip');
    const scene = sceneOf([{ imageIdentifier: 'pic', clip: 'slant' }]);

    paintReplayCutInScene(ctx, area, scene, assets, 0, shown);

    expect(clipped.length).toBeGreaterThan(0);
  });

  it('leans a layer the way the browser leans it', () => {
    const upright = recorder();
    const leaned = recorder();

    paintReplayCutInScene(upright.ctx, area, sceneOf([{ imageIdentifier: 'pic' }]), assets, 0, shown);
    paintReplayCutInScene(leaned.ctx, area, sceneOf([{ imageIdentifier: 'pic', skewXDeg: 30 }]), assets, 0, shown);

    expect(leaned.images[0].x).not.toBe(upright.images[0].x);
  });

  it('keeps the part of a cropped picture it was told to keep', () => {
    const high = recorder();
    const low = recorder();
    const cropped = { imageIdentifier: 'pic', objectFit: 'cover' as const, width: 400, height: 100 };

    paintReplayCutInScene(high.ctx, area, sceneOf([{ ...cropped, objectPosY: 0 }]), assets, 0, shown);
    paintReplayCutInScene(low.ctx, area, sceneOf([{ ...cropped, objectPosY: 100 }]), assets, 0, shown);

    expect(low.images[0].y).toBeLessThan(high.images[0].y);
  });

  it('blows a small picture up to fill the box it was fitted into', () => {
    const small: ReplayFrameAssets = { imageOf: () => image(100, 50) };
    const { ctx, images } = recorder();
    const scene = sceneOf([{ imageIdentifier: 'pic', objectFit: 'contain', width: 400, height: 200 }]);

    paintReplayCutInScene(ctx, area, scene, small, 0, shown);

    // Fitted rather than left at its own size, which is what object-fit: contain does.
    expect(images[0].width).toBeGreaterThan(100);
  });

  it('draws a picture that has no size to it over its whole box, rather than at no size at all', () => {
    const nothing: ReplayFrameAssets = { imageOf: () => image(0, 0) };
    const { ctx, images } = recorder();
    const scene = sceneOf([{ imageIdentifier: 'pic', objectFit: 'cover', width: 400, height: 200 }]);

    paintReplayCutInScene(ctx, area, scene, nothing, 0, shown);

    expect(images.map((drawn) => [drawn.width, drawn.height])).toEqual([[400, 200]]);
  });

  it('runs a band across the way the browser runs it', () => {
    const { ctx, gradients } = recorder();
    // Ninety degrees is left to right, the way CSS reads a linear-gradient.
    const scene = sceneOf([{ kind: 'fill', fillFrom: '#000000', fillTo: '#ffffff', fillAngleDeg: 90 }]);

    paintReplayCutInScene(ctx, area, scene, assets, 0, shown);

    expect(gradients[0].x1).toBeGreaterThan(gradients[0].x0);
    expect(gradients[0].y1).toBeCloseTo(gradients[0].y0, 6);
  });

  it('runs a band down the screen where the angle says down', () => {
    const { ctx, gradients } = recorder();
    const scene = sceneOf([{ kind: 'fill', fillFrom: '#000000', fillTo: '#ffffff', fillAngleDeg: 180 }]);

    paintReplayCutInScene(ctx, area, scene, assets, 0, shown);

    expect(gradients[0].y1).toBeGreaterThan(gradients[0].y0);
    expect(gradients[0].x1).toBeCloseTo(gradients[0].x0, 6);
  });

  it('blows a cropped picture up until it covers the box', () => {
    const { ctx, images } = recorder();
    const scene = sceneOf([{ imageIdentifier: 'pic', objectFit: 'cover', width: 400, height: 100 }]);

    paintReplayCutInScene(ctx, area, scene, assets, 0, shown);

    expect(images[0].width).toBeGreaterThanOrEqual(400);
    expect(images[0].height).toBeGreaterThanOrEqual(100);
  });

  it('lets a layer in a part at a time in the video too', () => {
    const clipped: string[] = [];
    const { ctx } = recorder();
    (ctx as unknown as { clip: () => void }).clip = () => clipped.push('clip');
    const scene = sceneOf([{ imageIdentifier: 'pic', wipeShape: 'chevronRight', wipe: 0.5 }]);

    paintReplayCutInScene(ctx, area, scene, assets, 0, shown);

    expect(clipped.length).toBeGreaterThan(0);
  });

  it('breaks a text layer where the lines were written', () => {
    const { ctx, texts } = recorder();
    const scene = sceneOf([{ kind: 'text', text: '一\n二\n三', fontSizePx: 20 }]);

    paintReplayCutInScene(ctx, area, scene, assets, 0, shown);

    const drawn = texts.filter((entry) => ['一', '二', '三'].includes(entry.text));
    expect(drawn).toHaveLength(3);
    expect(drawn[0].y).toBeLessThan(drawn[2].y);
  });

  it('sets a downward text layer a letter at a time, right column first', () => {
    const { ctx, texts } = recorder();
    const scene = sceneOf([{ kind: 'text', text: 'ブチッ', vertical: true, fontSizePx: 20 }]);

    paintReplayCutInScene(ctx, area, scene, assets, 0, shown);

    const drawn = texts.filter((entry) => ['ブ', 'チ', 'ッ'].includes(entry.text));
    expect(drawn).toHaveLength(3);
    expect(drawn[0].y).toBeLessThan(drawn[2].y);
    expect(drawn[0].x).toBe(drawn[2].x);
  });

  it('cuts what it draws off at the edge of the scene before it draws anything, as the playing window does', () => {
    const { ctx } = recorder();
    const calls: string[] = [];
    let frame: number[] = [];
    vi.spyOn(ctx, 'rect').mockImplementation((...box: number[]) => {
      calls.push('rect');
      frame = box;
    });
    vi.spyOn(ctx, 'clip').mockImplementation(() => calls.push('clip'));
    vi.spyOn(ctx, 'fillText').mockImplementation(() => calls.push('text'));
    const scene = sceneOf([{ kind: 'text', text: 'ドン', x: -300, letterMotion: 'pop' }]);

    paintReplayCutInScene(ctx, area, scene, assets, 1000, shown);

    // The layers take up 100 by 200 of the frame, fitted into the middle of the area unscaled.
    expect(frame).toEqual([24 + (1872 - 100) / 2, 96 + (600 - 200) / 2, 100, 200]);
    expect(calls.slice(0, 2)).toEqual(['rect', 'clip']);
    expect(calls).toContain('text');
  });

  it('breaks a long text layer where the layer ends, as the stage breaks it', () => {
    const { ctx, texts } = recorder();
    // Letters 20 wide across a layer 400 wide: twenty to a line.
    const scene = sceneOf([{ kind: 'text', text: 'あ'.repeat(30), letterMotion: 'type', letterStaggerMs: 1 }]);

    paintReplayCutInScene(ctx, area, scene, assets, 1000, shown);

    expect(texts).toHaveLength(30);
    expect(new Set(texts.slice(0, 20).map((text) => text.y)).size).toBe(1);
    expect(texts[20].y).toBeGreaterThan(texts[19].y);
  });

  it('draws words holding letters written right to left whole, however their letters were told to move', () => {
    const { ctx, texts } = recorder();

    paintReplayCutInScene(
      ctx,
      area,
      sceneOf([{ kind: 'text', text: 'שלום', letterMotion: 'pop' }]),
      assets,
      1000,
      shown
    );

    expect(texts.map((text) => text.text)).toEqual(['שלום']);
  });

  it('draws a soft letter softer still where the layer itself is soft', () => {
    const { ctx } = recorder();
    const filters: string[] = [];
    vi.spyOn(ctx, 'fillText').mockImplementation(() => filters.push(String(ctx.filter)));
    const scene = sceneOf([
      {
        kind: 'text',
        text: 'A',
        letterMotion: 'custom',
        letterDetail: writeLetterDetail('', { fromOpacity: 100 }),
        blur: 3,
      },
    ]);

    paintReplayCutInScene(ctx, area, scene, assets, 0, shown);

    // The letter starts shown, 6 soft at three times its size: 18 on the frame, under the layer's own 3.
    expect(filters).toEqual([`blur(${Math.hypot(3, 18)}px)`]);
  });

  describe('letters as the stage’s keyframes have them', () => {
    const SCENE_MS = 3000;
    const WORDS = 'ABCDE';

    function layerOf(fields: Partial<ReplayCutInLayer>): ReplayCutInLayer {
      return sceneOf([
        { kind: 'text', text: WORDS, width: 900, height: 300, startMs: 400, endMs: 2600, fontSizePx: 40, ...fields },
      ]).layers[0];
    }

    /** Each letter drawn at a moment, by its place in the words: the matrix it was drawn through, and how clearly. */
    function drawnAt(layer: ReplayCutInLayer, ms: number) {
      const scene: ReplayCutInScene = { durationMs: SCENE_MS, sceneLoop: false, backgroundColor: '', layers: [layer] };
      const { ctx } = recorder();
      keepStateOn(ctx);
      const drawn = new Map<number, { a: number; b: number; e: number; f: number; alpha: number; filter: string }>();
      vi.spyOn(ctx, 'fillText').mockImplementation((text: string) => {
        const { a, b, e, f } = ctx.getTransform();
        drawn.set(WORDS.indexOf(text), { a, b, e, f, alpha: ctx.globalAlpha, filter: String(ctx.filter) });
      });
      paintReplayCutInScene(ctx, area, scene, assets, ms, shown);
      return drawn;
    }

    /** Has the stand-in canvas put back how clearly and how softly it draws on a restore, as a canvas does. */
    function keepStateOn(ctx: ReplayFrameCanvas): void {
      const kept: [number, string][] = [];
      const save = ctx.save.bind(ctx);
      const restore = ctx.restore.bind(ctx);
      ctx.save = () => {
        kept.push([ctx.globalAlpha, String(ctx.filter)]);
        save();
      };
      ctx.restore = () => {
        const [alpha, filter] = kept.pop() ?? [1, 'none'];
        ctx.globalAlpha = alpha;
        ctx.filter = filter;
        restore();
      };
    }

    const TRANSFORM = /^translate\((\S+)px, (\S+)px\) rotate\((\S+)deg\) scale\((\S+)\)$/;
    const SETTINGS: [string, Partial<ReplayCutInLayer>][] = [
      ['coming on freely, as it does where nothing is set', { letterMotion: 'custom' }],
      [
        'coming on freely from where it is told, going back the way it came',
        {
          letterMotion: 'custom',
          letterDetail: writeLetterDetail('', {
            fromX: -6,
            fromY: 2,
            fromRotate: 400,
            fromScale: 0.2,
            fromOpacity: 40,
            curve: 'inOutCubic',
            exit: 'back',
            order: 'center',
          }),
        },
      ],
      [
        'popping in from the right, going back the way it came',
        { letterMotion: 'pop', letterDetail: writeLetterDetail('', { dir: 'left', dist: 300, exit: 'back' }) },
      ],
      [
        'sliding in from the last, leaning, rising off',
        { letterMotion: 'slide', letterDetail: writeLetterDetail('', { order: 'reverse', tilt: 15, exit: 'rise' }) },
      ],
      [
        'waving from the middle, fading off',
        { letterMotion: 'wave', letterDetail: writeLetterDetail('', { order: 'center', exit: 'fade' }) },
      ],
      [
        'typed, leaning one way, shrinking off',
        {
          letterMotion: 'type',
          letterDetail: writeLetterDetail('', { tilt: -8, tiltMode: 'uniform', exit: 'shrink', exitMs: 500 }),
        },
      ],
      ['standing still, leaning, going off', { letterDetail: writeLetterDetail('', { tilt: 20, exit: 'back' }) }],
    ];

    for (const [said, fields] of SETTINGS) {
      it(`draws each letter where the stage stands it, at each of its keyframes: ${said}`, () => {
        const layer = layerOf(fields);
        const rest = drawnAt(layerOf({ letterMotion: 'type' }), 2000);
        const window = layerSpanOf(layer.startMs, layer.endMs, SCENE_MS);
        const run: LetterRun = {
          spec: letterSpecOf(layer),
          count: WORDS.length,
          sizePx: layer.fontSizePx,
          onScreenMs: window.endMs - window.startMs,
        };

        let compared = 0;
        for (let index = 0; index < WORDS.length; index++) {
          for (const frame of letterFrames(run, index, window, SCENE_MS)) {
            const ms = Math.round(frame.offset * SCENE_MS * 1000) / 1000;
            if (ms < window.startMs || ms >= window.endMs) continue;
            const drawn = drawnAt(layer, ms).get(index);
            if (frame.opacity <= 0) {
              expect(drawn, `${index} at ${ms}`).toBeUndefined();
              continue;
            }
            const [, dx, dy, rotate, scale] = TRANSFORM.exec(frame.transform)!.map(Number);
            const at = `${index} at ${ms}`;
            expect(drawn, at).toBeDefined();
            expect(drawn!.e - rest.get(index)!.e, at).toBeCloseTo(dx, 1);
            expect(drawn!.f - rest.get(index)!.f, at).toBeCloseTo(dy, 1);
            expect(Math.hypot(drawn!.a, drawn!.b), at).toBeCloseTo(scale, 1);
            if (scale > 0.01) {
              const turned = (Math.atan2(drawn!.b, drawn!.a) * 180) / Math.PI;
              expect(((((turned - rotate) % 360) + 540) % 360) - 180, at).toBeCloseTo(0, 1);
            }
            expect(drawn!.alpha, at).toBeCloseTo(frame.opacity, 3);
            const soft = Number(/blur\((\S+)px\)/.exec(frame.filter ?? '')?.[1] ?? 0);
            if (soft > 0) expect(Number(/blur\((\S+)px\)/.exec(drawn!.filter)![1]), at).toBeCloseTo(soft * scale, 1);
            compared++;
          }
        }
        expect(compared).toBeGreaterThan(20);
      });
    }
  });
});
