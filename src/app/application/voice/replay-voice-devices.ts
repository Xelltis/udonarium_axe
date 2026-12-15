import { InjectionToken } from '@angular/core';
import { ReplayVoiceStore } from '@axe/core/voice/replay-voice-store';
import { canTakeVoices, VoiceTake, type VoiceTakePiece } from '@axe/core/voice/voice-take';

/** A voice taken down in pieces, as `VoiceTake` does. */
export type ReplayVoiceTake = Pick<VoiceTake, 'useSource' | 'update' | 'dispose'>;

/** What taking the call's voices down with a recording reaches outside itself, handed over so a test can stand in for it. */
export interface ReplayVoiceDevices {
  /** Whether this browser can take a voice down. */
  canTake(): boolean;
  /** Starts taking down a voice from a node, handing each piece on as it is whole. */
  makeTake(context: AudioContext, source: AudioNode, onPiece: (piece: VoiceTakePiece) => void): ReplayVoiceTake;
  /** The node a track's sound comes into a context on. */
  sourceOfTrack(context: AudioContext, track: MediaStreamTrack): AudioNode;
  /** The time on the clock a recording's events are timed by, in milliseconds. */
  now(): number;
}

/** What taking the call's voices down with a recording reaches outside itself. */
export const REPLAY_VOICE_DEVICES = new InjectionToken<ReplayVoiceDevices>('REPLAY_VOICE_DEVICES', {
  providedIn: 'root',
  factory: () => ({
    canTake: canTakeVoices,
    makeTake: (context, source, onPiece) => new VoiceTake(context, source, onPiece),
    sourceOfTrack: (context, track) => context.createMediaStreamSource(new MediaStream([track])),
    now: () => Date.now(),
  }),
});

/** Where the voices of recordings' calls are kept in this browser. */
export const REPLAY_VOICE_STORE = new InjectionToken<ReplayVoiceStore>('REPLAY_VOICE_STORE', {
  providedIn: 'root',
  factory: () => new ReplayVoiceStore(),
});
