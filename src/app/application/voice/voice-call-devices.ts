import { InjectionToken } from '@angular/core';
import { type MicrophoneOptions, openMicrophone } from '@axe/core/voice/microphone';
import { VoiceMixer } from '@axe/core/voice/voice-mixer';
import { VoiceOutlet } from '@axe/core/voice/voice-outlet';
import { startVoiceTicking, type StopTicking } from '@axe/core/voice/voice-ticker';

/** What the voice call takes from the browser, kept apart so that tests can hand it stand-ins. */
export interface VoiceCallDevices {
  /** An audio context for the call, made on the press that joins it so the browser lets it play. */
  makeAudioContext(): AudioContext;
  openMicrophone(options: MicrophoneOptions): Promise<MediaStream>;
  makeMixer(context: AudioContext): VoiceMixer;
  /** The way out for a microphone's voice, from its sound in the context and its own track. */
  makeOutlet(context: AudioContext, source: AudioNode, microphone: MediaStreamTrack): VoiceOutlet;
  startTicking(intervalMs: number, tick: () => void): StopTicking;
  /** The time in milliseconds, on a clock that only goes forward. */
  now(): number;
}

/** The browser's own devices for the voice call. */
export const VOICE_CALL_DEVICES = new InjectionToken<VoiceCallDevices>('voice call devices', {
  providedIn: 'root',
  factory: () => ({
    makeAudioContext: () => new AudioContext({ latencyHint: 'interactive' }),
    openMicrophone,
    makeMixer: (context) => new VoiceMixer(context),
    makeOutlet: (context, source, microphone) => new VoiceOutlet(context, source, microphone),
    startTicking: startVoiceTicking,
    now: () => performance.now(),
  }),
});
