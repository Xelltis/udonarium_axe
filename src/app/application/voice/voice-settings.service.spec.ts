import { TestBed } from '@angular/core/testing';
import { VoiceSettingsService } from '@axe/application/voice/voice-settings.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { DEFAULT_VOICE_SETTINGS, readVoiceSettings } from '@axe/domain/voice/voice-settings';

describe('VoiceSettingsService', () => {
  afterEach(() => {
    localStorage.removeItem(STORAGE_KEYS.voiceCall);
  });

  it('starts from the defaults where this browser keeps none', () => {
    expect(TestBed.inject(VoiceSettingsService).settings()).toEqual(DEFAULT_VOICE_SETTINGS);
  });

  it('starts from what this browser keeps', () => {
    localStorage.setItem(STORAGE_KEYS.voiceCall, JSON.stringify({ talkMode: 'push', pushKey: 'KeyB' }));

    expect(TestBed.inject(VoiceSettingsService).settings()).toMatchObject({ talkMode: 'push', pushKey: 'KeyB' });
  });

  it('changes the settings and remembers them for the next time', () => {
    const service = TestBed.inject(VoiceSettingsService);

    service.update((settings) => ({ ...settings, threshold: 60 }));

    expect(service.settings().threshold).toBe(60);
    expect(readVoiceSettings(localStorage.getItem(STORAGE_KEYS.voiceCall)).threshold).toBe(60);
  });
});
