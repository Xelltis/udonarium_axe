import { Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { readVoiceSettings, type VoiceSettings, writeVoiceSettings } from '@axe/domain/voice/voice-settings';

/**
 * How this reader takes part in voice calls, remembered in this browser across rooms: how the voice
 * goes out, the microphone and its cleaning, and how loud each person sounds.
 */
@Injectable({ providedIn: 'root' })
export class VoiceSettingsService {
  private readonly _settings = signal(readVoiceSettings(readLocal(STORAGE_KEYS.voiceCall)));

  /** The settings as they stand. */
  readonly settings = this._settings.asReadonly();

  /** Changes the settings and remembers them. */
  update(change: (settings: VoiceSettings) => VoiceSettings): void {
    const next = change(this._settings());
    this._settings.set(next);
    writeLocal(STORAGE_KEYS.voiceCall, writeVoiceSettings(next));
  }
}
