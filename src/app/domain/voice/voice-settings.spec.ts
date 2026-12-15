import { PLAIN_VOICE, presetVoice } from '@axe/domain/voice/voice-effect';
import {
  DEFAULT_VOICE_PERSON,
  DEFAULT_VOICE_SETTINGS,
  readVoiceSettings,
  voiceGainOf,
  voicePersonOf,
  type VoiceSettings,
  withVoicePerson,
  writeVoiceSettings,
} from '@axe/domain/voice/voice-settings';

describe('the voice settings kept in this browser', () => {
  it('gives the defaults where nothing is written or what is written does not parse', () => {
    expect(readVoiceSettings(null)).toEqual(DEFAULT_VOICE_SETTINGS);
    expect(readVoiceSettings('')).toEqual(DEFAULT_VOICE_SETTINGS);
    expect(readVoiceSettings('{not json')).toEqual(DEFAULT_VOICE_SETTINGS);
    expect(readVoiceSettings('[1,2]')).toEqual(DEFAULT_VOICE_SETTINGS);
  });

  it('starts by detecting the voice, holding V to talk, the browser microphone with its cleaning on, under the own name', () => {
    expect(DEFAULT_VOICE_SETTINGS).toMatchObject({
      talkMode: 'detect',
      pushKey: 'KeyV',
      microphone: '',
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      speakAs: 'name',
      people: {},
    });
  });

  it('reads back what it wrote', () => {
    const settings = withVoicePerson<VoiceSettings>(
      {
        ...DEFAULT_VOICE_SETTINGS,
        talkMode: 'push',
        threshold: 52,
        pushKey: 'KeyB',
        microphone: 'device-1',
        noiseSuppression: false,
        speakAs: 'character',
        voice: { ...PLAIN_VOICE, pitch: 3, echo: 20 },
      },
      'user-a',
      { volume: 140, muted: true }
    );

    expect(readVoiceSettings(writeVoiceSettings(settings))).toEqual(settings);
  });

  it('starts with the voice as it is, and writes a voice as its short text', () => {
    const settings = { ...DEFAULT_VOICE_SETTINGS, voice: presetVoice('robot') };

    expect(DEFAULT_VOICE_SETTINGS.voice).toEqual(PLAIN_VOICE);
    expect(JSON.parse(writeVoiceSettings(settings)).voice).toBe('robot');
    expect(JSON.parse(writeVoiceSettings(DEFAULT_VOICE_SETTINGS)).voice).toBe('');
  });

  it('reads settings written before there were voices as keeping the voice as it is', () => {
    expect(readVoiceSettings(JSON.stringify({ talkMode: 'push' })).voice).toEqual(PLAIN_VOICE);
    expect(readVoiceSettings(JSON.stringify({ voice: 12 })).voice).toEqual(PLAIN_VOICE);
  });

  it('falls back field by field, keeping the fields written well', () => {
    const settings = readVoiceSettings(
      JSON.stringify({
        talkMode: 'shout',
        threshold: 'loud',
        pushKey: 'Key V!',
        microphone: 7,
        echoCancellation: 'yes',
        autoGainControl: false,
        speakAs: 'character',
      })
    );

    expect(settings).toEqual({ ...DEFAULT_VOICE_SETTINGS, autoGainControl: false, speakAs: 'character' });
  });

  it('keeps the threshold and each volume within their ranges', () => {
    const settings = readVoiceSettings(
      JSON.stringify({ threshold: 140, people: { a: { volume: 900 }, b: { volume: -4, muted: true } } })
    );

    expect(settings.threshold).toBe(100);
    expect(voicePersonOf(settings, 'a')).toEqual({ volume: 200, muted: false });
    expect(voicePersonOf(settings, 'b')).toEqual({ volume: 0, muted: true });
    expect(withVoicePerson(settings, 'a', { volume: 250 }).people['a'].volume).toBe(200);
  });

  it('leaves out of what it writes each person who sounds as everyone does at first', () => {
    const settings = withVoicePerson(withVoicePerson(DEFAULT_VOICE_SETTINGS, 'loud', { volume: 150 }), 'plain', {
      volume: 100,
      muted: false,
    });

    expect(JSON.parse(writeVoiceSettings(settings)).people).toEqual({ loud: { volume: 150, muted: false } });
  });

  it('plays a person at their volume as a fraction, and not at all while muted', () => {
    expect(voiceGainOf(DEFAULT_VOICE_PERSON)).toBe(1);
    expect(voiceGainOf({ volume: 50, muted: false })).toBe(0.5);
    expect(voiceGainOf({ volume: 150, muted: true })).toBe(0);
  });

  it('keeps the volume when a person is muted and unmuted again', () => {
    const louder = withVoicePerson(DEFAULT_VOICE_SETTINGS, 'u', { volume: 160 });
    const muted = withVoicePerson(louder, 'u', { muted: true });

    expect(voicePersonOf(withVoicePerson(muted, 'u', { muted: false }), 'u')).toEqual({ volume: 160, muted: false });
  });

  it('does not take a user id named like a property of every object for a person', () => {
    expect(voicePersonOf(DEFAULT_VOICE_SETTINGS, 'toString')).toEqual(DEFAULT_VOICE_PERSON);
  });

  it('reads no person under the name that would change what the list of people is made from', () => {
    const settings = readVoiceSettings('{"people":{"__proto__":{"volume":30},"u":{"volume":80}}}');

    expect(Object.getPrototypeOf(settings.people)).toBe(Object.prototype);
    expect(Object.keys(settings.people)).toEqual(['u']);
  });
});
