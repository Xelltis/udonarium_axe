import { InjectionToken } from '@angular/core';
import { type MicrophoneOptions, openMicrophone } from '@axe/core/voice/microphone';
import { VoiceMixer } from '@axe/core/voice/voice-mixer';
import { loadVoiceChain, VoiceOutlet } from '@axe/core/voice/voice-outlet';
import { VoiceRoomStage } from '@axe/core/voice/voice-room-stage';
import { startVoiceTicking, type StopTicking } from '@axe/core/voice/voice-ticker';

/** What the voice call takes from the browser, kept apart so that tests can hand it stand-ins. */
export interface VoiceCallDevices {
  /** An audio context for the call, made on the press that joins it so the browser lets it play. */
  makeAudioContext(): AudioContext;
  openMicrophone(options: MicrophoneOptions): Promise<MediaStream>;
  /** The space every voice heard rings in on its way to the speakers. */
  makeRoomStage(context: AudioContext): VoiceRoomStage;
  /** The mix of the others' voices, heard through the node given in the speakers' place. */
  makeMixer(context: AudioContext, speakers: AudioNode): VoiceMixer;
  /**
   * The way out for a microphone's voice, from its sound in the context and its own track, the voice
   * heard back through the node given in the speakers' place.
   */
  makeOutlet(context: AudioContext, source: AudioNode, microphone: MediaStreamTrack, speakers: AudioNode): VoiceOutlet;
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
    makeRoomStage: (context) => new VoiceRoomStage(context),
    makeMixer: (context, speakers) => new VoiceMixer(context, undefined, speakers),
    makeOutlet: (context, source, microphone, speakers) =>
      new VoiceOutlet(context, source, microphone, loadVoiceChain, speakers),
    startTicking: startVoiceTicking,
    now: () => performance.now(),
  }),
});
