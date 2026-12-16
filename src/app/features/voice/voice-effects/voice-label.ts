import { presetOf, type VoiceEffect } from '@axe/domain/voice/voice-effect';

/**
 * The key of the words a voice is called by wherever it is shown: the name of the ready-made voice it
 * is, or the words for one adjusted by hand.
 */
export function voiceLabelKey(voice: VoiceEffect): string {
  const preset = presetOf(voice);
  return preset ? `voice.effects.preset.${preset}` : 'voice.effects.custom';
}
