import { PLAIN_CHAIN, sameChain } from '@axe/core/voice/voice-chain-plan';
import {
  isPlainVoice,
  PLAIN_VOICE,
  presetOf,
  presetVoice,
  readBoundVoice,
  readVoiceEffect,
  sameVoice,
  shiftsVoice,
  VOICE_PRESETS,
  voiceChainOf,
  type VoiceEffect,
  writeBoundVoice,
  writeVoiceEffect,
} from '@axe/domain/voice/voice-effect';

describe('what is done to a voice before it goes out', () => {
  it('offers the ready-made voices, each told apart from the others, the first being the voice as it is', () => {
    const effects = VOICE_PRESETS.map(presetVoice);

    expect(VOICE_PRESETS[0]).toBe('plain');
    expect(isPlainVoice(effects[0])).toBe(true);
    expect(effects.slice(1).filter(isPlainVoice)).toEqual([]);
    for (const [i, a] of effects.entries()) {
      expect(effects.filter((b) => sameVoice(a, b))).toHaveLength(1);
      expect(presetOf(a)).toBe(VOICE_PRESETS[i]);
    }
  });

  it('makes the giant lower and thicker and the fairy higher and thinner', () => {
    expect([presetVoice('giant').pitch, presetVoice('giant').body]).toEqual([-9, 3]);
    expect([presetVoice('fairy').pitch, presetVoice('fairy').body]).toEqual([9, -3]);
    expect(shiftsVoice(presetVoice('giant'))).toBe(true);
    expect(shiftsVoice(presetVoice('robot'))).toBe(false);
  });

  it('takes an effect adjusted by hand for none of the ready-made voices', () => {
    expect(presetOf({ ...presetVoice('giant'), pitch: -8 })).toBeNull();
  });

  it('counts the echo’s delay only where there is an echo', () => {
    expect(sameVoice(PLAIN_VOICE, { ...PLAIN_VOICE, echoDelay: 700 })).toBe(true);
    expect(sameVoice(presetVoice('echo'), { ...presetVoice('echo'), echoDelay: 700 })).toBe(false);
  });

  it('writes a ready-made voice by its name, the voice as it is as nothing, and reads each back', () => {
    expect(writeVoiceEffect(PLAIN_VOICE)).toBe('');
    expect(writeVoiceEffect(presetVoice('giant'))).toBe('giant');
    for (const preset of VOICE_PRESETS) {
      expect(sameVoice(readVoiceEffect(writeVoiceEffect(presetVoice(preset))), presetVoice(preset))).toBe(true);
    }
  });

  it('writes a voice adjusted by hand part by part, the echo’s delay only with an echo, and reads it back', () => {
    const adjusted: VoiceEffect = {
      pitch: 7,
      body: -2,
      robot: 30,
      band: 'phone',
      space: 'room',
      echo: 40,
      echoDelay: 250,
    };

    expect(writeVoiceEffect(adjusted)).toBe('p7 b-2 r30 nphone sroom e40 d250');
    expect(readVoiceEffect('p7 b-2 r30 nphone sroom e40 d250')).toEqual(adjusted);
    expect(writeVoiceEffect({ ...adjusted, echo: 0 })).toBe('p7 b-2 r30 nphone sroom');
  });

  it('reads a part missing, unknown or out of range as the voice’s own, and anything else as the voice as it is', () => {
    expect(readVoiceEffect('p30 b2 nwhistle sdungeon r-5 e20 d5000 x9')).toEqual({
      ...PLAIN_VOICE,
      body: 2,
      echo: 20,
    });
    expect(readVoiceEffect('p1.5 b+2')).toEqual(PLAIN_VOICE);
    expect(readVoiceEffect(undefined)).toEqual(PLAIN_VOICE);
    expect(readVoiceEffect(42)).toEqual(PLAIN_VOICE);
    expect(readVoiceEffect('')).toEqual(PLAIN_VOICE);
  });

  it('lets the voice as it is through the chain untouched, and every other ready-made voice not', () => {
    expect(voiceChainOf(PLAIN_VOICE)).toEqual(PLAIN_CHAIN);
    for (const preset of VOICE_PRESETS.slice(1))
      expect(sameChain(voiceChainOf(presetVoice(preset)), PLAIN_CHAIN)).toBe(false);
  });

  it('rings a space longer the larger it is, and an echo by its delay, never building up', () => {
    const reverb = (space: VoiceEffect['space']) => voiceChainOf({ ...PLAIN_VOICE, space }).reverb!.seconds;
    const echo = voiceChainOf({ ...PLAIN_VOICE, echo: 100, echoDelay: 250 }).echo!;

    expect(reverb('room')).toBeLessThan(reverb('hall'));
    expect(reverb('hall')).toBeLessThan(reverb('cave'));
    expect(echo.delay).toBe(0.25);
    expect(echo.feedback).toBeLessThan(1);
    expect(voiceChainOf({ ...PLAIN_VOICE, echoDelay: 250 }).echo).toBeNull();
  });

  it('rings a robot’s voice by its share, and moves the pitch and thickness as they are', () => {
    const chain = voiceChainOf({ ...PLAIN_VOICE, robot: 40, pitch: -3, body: 2, band: 'radio' });

    expect(chain).toMatchObject({ ring: 0.4, pitch: -3, body: 2, band: 'radio' });
  });

  it('binds the voice as it is to a character by its name, told apart from none being bound', () => {
    expect(writeBoundVoice(PLAIN_VOICE)).toBe('plain');
    expect(writeBoundVoice(presetVoice('giant'))).toBe('giant');
    expect(readBoundVoice('plain')).toEqual(PLAIN_VOICE);
    expect(readBoundVoice('giant')).toEqual(presetVoice('giant'));
    expect(readBoundVoice('')).toBeNull();
    expect(readBoundVoice('  ')).toBeNull();
    expect(readBoundVoice(undefined)).toBeNull();
  });
});
