import { PICTURE_EFFECT_PRESETS, PICTURE_OPACITY_FLOOR } from '@axe/domain/character/picture-effect';
import { ModelEffectNodes, modelShownOf } from '@axe/infrastructure/table-3d/model-effect-nodes';
import { PictureEffectNodes } from '@axe/infrastructure/table-3d/picture-effect-nodes';

describe('ModelEffectNodes', () => {
  it('writes what every state does to a model as the picture of the piece writes it, so both are coloured alike', () => {
    for (const preset of PICTURE_EFFECT_PRESETS) {
      for (const others of [1, 0.5]) {
        const model = new ModelEffectNodes({ code: preset.code, others });
        const picture = new PictureEffectNodes(preset.code, false, others);
        for (const ms of [0, 130, 470]) {
          model.write(model.sampleAt(ms, false));
          picture.write(picture.sampleAt(ms, false));
          const { shift: _moved, ...coloured } = picture.written;
          expect(model.written).toEqual(coloured);
        }
      }
    }
  });

  it('holds each effect in its still look where nothing may move, as a picture standing up', () => {
    const model = new ModelEffectNodes({ code: 'motion:float blink:blink', others: 1 });
    const picture = new PictureEffectNodes('motion:float blink:blink', false, 1);

    expect(model.sampleAt(1234, true)).toEqual(picture.sampleAt(1234, true));
    expect(model.sampleAt(1234, true).opacity).toBe(0.65);
  });

  it('fades a model in stealth with its effects no further than the floor, and no more solid than stealth leaves it', () => {
    const ghost = new ModelEffectNodes({ code: 'fade:ghost', others: 0.5 });
    ghost.write(ghost.sampleAt(0, false));
    expect(ghost.written.opacity).toBeCloseTo(0.225, 6);

    const blinking = new ModelEffectNodes({ code: 'fade:ghost blink:blink', others: 0.5 });
    blinking.write(blinking.sampleAt(400, false));
    expect(blinking.written.opacity).toBe(PICTURE_OPACITY_FLOOR);

    const inStealth = new ModelEffectNodes({ code: '', others: 0.5 });
    expect(inStealth.written.opacity).toBe(0.5);
  });

  it('is drawn see-through where it may ever be drawn less than whole, and solid otherwise', () => {
    const fades = (code: string, others = 1) => new ModelEffectNodes({ code, others }).fades;

    expect(fades('', 0.5)).toBe(true);
    expect(fades('fade:ghost')).toBe(true);
    expect(fades('blink:blink')).toBe(true);
    expect(fades('color:tint/green glow:yellow motion:pulse blink:flash')).toBe(false);
  });

  it('glows for an edge that glows or shines, and tells effects that change as the clock runs from those that hold still', () => {
    expect(new ModelEffectNodes({ code: 'glow:yellow', others: 1 }).glows).toBe(true);
    expect(new ModelEffectNodes({ code: 'blink:shine', others: 1 }).glows).toBe(true);
    expect(new ModelEffectNodes({ code: 'color:tint/green motion:pulse', others: 1 }).glows).toBe(false);
    expect(new ModelEffectNodes({ code: 'color:sepia glow:red fade:ghost', others: 1 }).moves).toBe(false);
    expect(new ModelEffectNodes({ code: 'color:sepia blink:flash', others: 1 }).moves).toBe(true);
  });
});

describe('modelShownOf', () => {
  it('is what a model is drawn with of the effects on its piece’s picture and how opaque, or nothing for one drawn whole without any', () => {
    expect(modelShownOf({})).toBeNull();
    expect(modelShownOf({ pictureEffects: '', opacity: 1 })).toBeNull();
    expect(modelShownOf({ pictureEffects: 'color:mono' })).toEqual({ code: 'color:mono', others: 1 });
    expect(modelShownOf({ opacity: 0.5 })).toEqual({ code: '', others: 0.5 });
  });
});
