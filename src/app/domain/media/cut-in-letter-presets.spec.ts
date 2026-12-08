import { LETTER_DETAIL_DEFAULTS, readLetterDetail, writeLetterDetail } from '@axe/domain/media/cut-in-letter-detail';
import { LETTER_MOTIONS } from '@axe/domain/media/cut-in-letter-motion';
import {
  applyLetterPreset,
  LETTER_PRESETS,
  type LetterPreset,
  type LetterPresetFields,
  letterPresetMatches,
} from '@axe/domain/media/cut-in-letter-presets';

/** A layer's letter fields with something set in every one of them. */
function setByHand(): LetterPresetFields {
  return {
    letterMotion: 'slide',
    letterStaggerMs: 300,
    letterDurationMs: 900,
    letterDetail: writeLetterDetail('{"later":true}', { order: 'reverse', tilt: 9, exit: 'rise', fromScale: 0.5 }),
  };
}

function presetOf(id: string): LetterPreset {
  return LETTER_PRESETS.find((preset) => preset.id === id)!;
}

describe('the ready-made ways for letters to come on', () => {
  it('are the four plain ones and three bold ones, each by a name of its own and a motion there is', () => {
    expect(LETTER_PRESETS.map((preset) => preset.id)).toEqual([
      'type',
      'fade',
      'pop',
      'wave',
      'dive',
      'slam',
      'decode',
    ]);
    for (const preset of LETTER_PRESETS) expect(LETTER_MOTIONS).toContain(preset.motion);
  });

  it('set the motion, its timing and every finer setting at once, keeping what a later version wrote', () => {
    for (const preset of LETTER_PRESETS) {
      const fields = setByHand();

      applyLetterPreset(fields, preset);

      expect([fields.letterMotion, fields.letterStaggerMs, fields.letterDurationMs], preset.id).toEqual([
        preset.motion,
        preset.staggerMs,
        preset.durationMs,
      ]);
      expect(readLetterDetail(fields.letterDetail), preset.id).toEqual({ ...LETTER_DETAIL_DEFAULTS, ...preset.detail });
      expect(JSON.parse(fields.letterDetail || '{}').later ?? true, preset.id).toBe(true);
      expect(letterPresetMatches(fields, preset), preset.id).toBe(true);
    }
  });

  it('leave a plain one nothing finer set, and give the decode its going back', () => {
    const fields = setByHand();
    applyLetterPreset(fields, presetOf('pop'));
    expect(fields.letterDetail).toBe('{"later":true}');

    applyLetterPreset(fields, presetOf('decode'));
    expect(readLetterDetail(fields.letterDetail).exit).toBe('back');
  });

  it('match only a layer set just as they set it', () => {
    const dive = presetOf('dive');
    const slam = presetOf('slam');
    const fields = setByHand();
    applyLetterPreset(fields, dive);

    expect(letterPresetMatches(fields, slam)).toBe(false);
    fields.letterDetail = writeLetterDetail(fields.letterDetail, { tilt: 1 });
    expect(letterPresetMatches(fields, dive)).toBe(false);
  });
});
