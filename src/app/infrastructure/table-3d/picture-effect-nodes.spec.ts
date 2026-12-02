import {
  PICTURE_EFFECT_PRESETS,
  PICTURE_OPACITY_FLOOR,
  pictureEffectAt,
  type PictureRgb,
  readPictureEffects,
  shadePicture,
} from '@axe/domain/character/picture-effect';
import { PictureEffectNodes, type WrittenPictureEffect } from '@axe/infrastructure/table-3d/picture-effect-nodes';

/** A colour of a picture as the shader works it out from what is written: changed by the rows, held, then mixed. */
function shaded(written: WrittenPictureEffect, rgb: PictureRgb): number[] {
  const held = written.rows.map((row) =>
    Math.min(1, Math.max(0, row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2] + row[3]))
  );
  const [r, g, b, amount] = written.towards;
  return held.map((channel, at) => channel * (1 - amount) + [r, g, b][at] * amount);
}

const COLOURS: readonly PictureRgb[] = [
  [0, 0, 0],
  [1, 1, 1],
  [0.8, 0.3, 0.1],
  [0.2, 0.6, 0.9],
];

describe('PictureEffectNodes', () => {
  it('writes the colours every state shows a picture in as the page and the video work them out', () => {
    for (const preset of PICTURE_EFFECT_PRESETS) {
      const nodes = new PictureEffectNodes(preset.code, false, 1);
      for (const ms of [0, 130, 470]) {
        const sample = nodes.sampleAt(ms, false);
        nodes.write(sample);
        for (const rgb of COLOURS) {
          const expected = shadePicture(sample, rgb);
          shaded(nodes.written, rgb).forEach((channel, at) => expect(channel).toBeCloseTo(expected[at], 5));
        }
      }
    }
  });

  it('writes how far a picture is moved and turned, the turn clockwise in radians', () => {
    const nodes = new PictureEffectNodes('motion:sway', false, 1);
    const sample = nodes.sampleAt(500, false);

    nodes.write(sample);

    expect(sample.turn).toBeCloseTo(7, 6);
    expect(nodes.written.shift).toEqual(
      [sample.dx, sample.dy, sample.scale, (sample.turn * Math.PI) / 180].map((value) => expect.closeTo(value, 6))
    );
  });

  it('fades a picture in stealth with its effects no further than the floor, and no more solid than stealth leaves it', () => {
    const ghost = new PictureEffectNodes('fade:ghost', false, 0.5);
    ghost.write(ghost.sampleAt(0, false));
    expect(ghost.written.opacity).toBeCloseTo(0.225, 6);

    const blinking = new PictureEffectNodes('fade:ghost blink:blink', false, 0.5);
    blinking.write(blinking.sampleAt(400, false));
    expect(blinking.written.opacity).toBe(PICTURE_OPACITY_FLOOR);

    const plain = new PictureEffectNodes('color:mono', false, 0.15);
    plain.write(plain.sampleAt(0, false));
    expect(plain.written.opacity).toBe(0.15);
  });

  it('holds each effect in its still look where nothing may move, as the picture lies', () => {
    const standing = new PictureEffectNodes('motion:float', false, 1);
    const lying = new PictureEffectNodes('motion:float', true, 1);

    standing.write(standing.sampleAt(1234, true));
    lying.write(lying.sampleAt(1234, true));

    const still = (code: string, lies: boolean) =>
      pictureEffectAt(readPictureEffects(code), 0, { still: true, lying: lies });
    expect(standing.written.shift[1]).toBeCloseTo(still('motion:float', false).dy, 9);
    expect(lying.written.shift[1]).toBe(0);
    expect(lying.written.shift[2]).toBeCloseTo(still('motion:float', true).scale, 9);
  });

  it('writes the edge’s colour and how strongly it glows, and draws a halo only for an edge that glows', () => {
    const glowing = new PictureEffectNodes('glow:yellow', false, 1);
    glowing.write(glowing.sampleAt(0, false));

    expect(glowing.glows).toBe(true);
    expect(glowing.written.edge[3]).toBe(1);
    expect(new PictureEffectNodes('blink:shine', false, 1).glows).toBe(true);
    expect(new PictureEffectNodes('color:tint/green motion:pulse', false, 1).glows).toBe(false);
  });

  it('tells effects that change as the clock runs from those that hold still', () => {
    expect(new PictureEffectNodes('color:sepia glow:red fade:ghost', false, 1).moves).toBe(false);
    expect(new PictureEffectNodes('color:sepia blink:flash', false, 1).moves).toBe(true);
  });
});
