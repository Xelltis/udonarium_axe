import type { CutInClockSpan } from '@axe/domain/media/cut-in-words';
import type { ReplayCutInLayer, ReplayCutInScene } from '@axe/domain/replay/replay-cut-in-scene';
import { paintReplayCutInScene } from '@axe/infrastructure/replay/replay-cut-in-painter';
import { recorder } from '@axe/testing/canvas-recorder';
import { fingerprint } from '@axe/testing/fingerprint';

const AREA = { x: 24, y: 96, width: 1872, height: 600 };
const SHOWN: CutInClockSpan = { shownAtMs: 0, playbackMs: 3_000, countsFromMs: 0 };

function textLayer(fields: Partial<ReplayCutInLayer>): ReplayCutInLayer {
  return {
    kind: 'text',
    hidden: false,
    x: 0,
    y: 0,
    width: 900,
    height: 300,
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
    startMs: 200,
    endMs: 0,
    imageIdentifier: '',
    objectFit: 'contain',
    objectPosX: 50,
    objectPosY: 50,
    text: 'いくぞ！\nAB',
    fontSizePx: 40,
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
    ...fields,
  };
}

/** Every letter drawn over a run of moments: what it was, where it was drawn and how clearly. */
function drawnOver(layer: ReplayCutInLayer): unknown[] {
  const scene: ReplayCutInScene = { durationMs: 2400, sceneLoop: false, backgroundColor: '', layers: [layer] };
  const drawn: unknown[] = [];
  for (let at = 0; at <= 2400; at += 77) {
    const { ctx } = recorder();
    const fillText = ctx.fillText.bind(ctx);
    ctx.fillText = (text: string, x: number, y: number) => {
      const { a, b, c, d, e, f } = ctx.getTransform();
      drawn.push([at, text, x, y, a, b, c, d, e, f, ctx.globalAlpha]);
      fillText(text, x, y);
    };
    paintReplayCutInScene(ctx, AREA, scene, { imageOf: () => null }, at, SHOWN);
  }
  return drawn;
}

describe('a replay video of the six letter motions as they stood before the letters had detail of their own', () => {
  it('draws every letter in the same place, as clearly, at every moment', () => {
    const found: Record<string, string> = {};
    for (const motion of ['', 'type', 'fade', 'pop', 'slide', 'wave', 'shake']) {
      for (const [stagger, duration] of [
        [0, 0],
        [130, 700],
      ]) {
        const layer = textLayer({ letterMotion: motion, letterStaggerMs: stagger, letterDurationMs: duration });
        found[`${motion || 'none'} ${stagger}/${duration}`] = fingerprint(JSON.stringify(drawnOver(layer)));
      }
    }
    expect(found).toMatchInlineSnapshot(`
      {
        "fade 0/0": "5619:b733cd4b",
        "fade 130/700": "5817:80d80dd7",
        "none 0/0": "2098:769bd9ed",
        "none 130/700": "2098:769bd9ed",
        "pop 0/0": "6352:614b6194",
        "pop 130/700": "7828:f5da7378",
        "shake 0/0": "23079:d0485611",
        "shake 130/700": "23079:d0485611",
        "slide 0/0": "6195:b1e49b99",
        "slide 130/700": "6600:e628886d",
        "type 0/0": "5203:88303a7c",
        "type 130/700": "4851:8b2d59c3",
        "wave 0/0": "8160:19c8b53b",
        "wave 130/700": "8185:e911cdf5",
      }
    `);
  });
});
