import { computed, DestroyRef, effect, inject, Injectable, InjectionToken, signal, untracked } from '@angular/core';
import { VoiceCallService, type VoiceMicrophoneTap } from '@axe/application/voice/voice-call.service';
import { VoiceSettingsService } from '@axe/application/voice/voice-settings.service';
import type { SpeechAnswer, TranscriptionNews } from '@axe/core/network/connection';
import { Network } from '@axe/core/network/network';
import { networkMessage$, TRANSCRIPTION_CHANGED } from '@axe/core/network/network-messaging';
import {
  MIN_SPEECH_CLIP_MS,
  SPEECH_SAMPLE_RATE,
  type TranscriptionRefusal,
  type TranscriptionState,
  type TranscriptionStop,
} from '@axe/core/network/server/server-protocol';
import type { SpeechCapture } from '@axe/core/voice/speech-capture';
import {
  type SpeechClip,
  SpeechClipper,
  SpeechResampler,
  type SpeechStretch,
  wavOf,
} from '@axe/core/voice/speech-clip';
import { meterOf, rmsOf } from '@axe/core/voice/voice-level';

/**
 * The level on the meter above which the microphone's sound counts as speech while the key to talk is
 * held: low, the reader choosing when to talk, so that only near silence ends a clip.
 */
const PUSHED_SPEECH_LINE = 12;
/** How long to wait at most for what this seat changed to go out before asking for the transcription, in milliseconds. */
const SENDS_WITHIN_MS = 5_000;
const SENDS_POLL_MS = 100;
/** The events this seat tells itself after which the room it is in, and its transcription, may be another. */
const ROOM_EVENTS: ReadonlySet<string> = new Set(['OPEN_NETWORK', 'CLOSE_NETWORK', 'PEER_RECONNECT']);

/** What the transcription takes from the browser and the room server, kept apart so that tests can hand it stand-ins. */
export interface VoiceSpeechDevices {
  /** Hands on the sound coming into the context from the source, a stretch at a time; null where it cannot. */
  openCapture(
    context: AudioContext,
    source: AudioNode,
    onSamples: (samples: Float32Array<ArrayBuffer>) => void
  ): Promise<SpeechCapture | null>;
  /** Sends a clip, a WAV file, for the room's transcription, the speech having ended at `endedAt` by `now`. */
  speak(clip: Blob, endedAt: number): Promise<SpeechAnswer>;
  /** The time in Unix milliseconds. */
  now(): number;
}

/** The browser's own capture, loaded on first use, and the room server's route. */
export const VOICE_SPEECH_DEVICES = new InjectionToken<VoiceSpeechDevices>('voice speech devices', {
  providedIn: 'root',
  factory: () => ({
    openCapture: async (context, source, onSamples) => {
      const { openSpeechCapture } = await import('@axe/core/voice/speech-capture');
      return openSpeechCapture(context, source, onSamples);
    },
    speak: (clip, endedAt) => Network.speak(clip, endedAt),
    now: () => Date.now(),
  }),
});

/**
 * Why the room's transcription is not as a game master asked, or not on any more, as last told: the
 * room server turned it off by itself, or its admin took it away while it was on (`withdrawn`).
 */
export type TranscriptionNotice =
  | { readonly kind: 'refused'; readonly reason: TranscriptionRefusal }
  | { readonly kind: 'stopped'; readonly reason: TranscriptionStop | 'withdrawn' };

interface Listening {
  readonly tap: VoiceMicrophoneTap;
  readonly clipper: SpeechClipper;
  resampler: SpeechResampler | null;
  capture: SpeechCapture | null;
  stopped: boolean;
}

/**
 * The room's transcription, which a room server may carry: how it stands, a game master's ask to turn
 * it on or off, and this seat's speech sent to it.
 *
 * While it is on and this seat is in the call with its microphone held, the microphone's sound as it is,
 * unchanged by any voice effect, is cut into clips of speech (see `SpeechClipper`) and sent. Only sound
 * that goes out to the others goes into a clip: none while the microphone is off, or while the key to
 * talk is let go where it is held to talk; a clip under way as the transcription stops for this seat
 * is let go unsent. A clip the room server turns away while transcription is
 * off holds the rest back until it is on again; one refused for the seat holds them back until the
 * microphone is opened anew, as on joining the call again or being let speak.
 */
@Injectable({ providedIn: 'root' })
export class VoiceTranscriptionService {
  private readonly call = inject(VoiceCallService);
  private readonly settingsService = inject(VoiceSettingsService);
  private readonly devices = inject(VOICE_SPEECH_DEVICES);

  private readonly _state = signal<TranscriptionState | null>(Network.transcription, { equal: sameState });
  private readonly _notice = signal<TranscriptionNotice | null>(null);
  /** Whether the room server turned a clip away as transcription was off, so none is sent until it is on again. */
  private readonly held = signal(false);
  /** The microphone whose clips the room server refused for the seat, none being sent from it. */
  private readonly refusedTap = signal<VoiceMicrophoneTap | null>(null);
  private listening: Listening | null = null;

  /** The room's transcription as the room server last told of it; null where it transcribes none. */
  readonly state = this._state.asReadonly();
  /** Why the transcription is not as a game master last asked, or not on any more, as last told; null otherwise. */
  readonly notice = this._notice.asReadonly();
  /** Whether this seat's speech goes to the transcription just now, its microphone being in the call. */
  readonly sending = computed(() => this.wantedTap() !== null);

  private readonly wantedTap = computed(() => {
    const tap = this.call.microphoneTap();
    const on = this.call.phase() === 'in' && this._state()?.on === true && !this.held();
    return on && tap && tap !== this.refusedTap() ? tap : null;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => this.stopListening());
    networkMessage$.subscribe((message) => {
      if (!message.isSendFromSelf) return;
      if (message.eventName === TRANSCRIPTION_CHANGED) this.take(message.data as TranscriptionNews);
      else if (ROOM_EVENTS.has(message.eventName)) this.reread();
    }, destroyRef);
    effect(() => {
      const tap = this.wantedTap();
      untracked(() => this.listen(tap));
    });
  }

  /**
   * Asks the room server to turn the transcription on, its lines going in the tab given, or off; the
   * language stays as it was where none is given. Only a game master's ask is done.
   */
  request(on: boolean, tab?: string, language?: string): void {
    Network.requestTranscription(on, tab || undefined, language || undefined);
  }

  /**
   * Asks as `request` does, once what this seat has changed in the room has gone out to the room
   * server, as a tab just made has to be there before transcription can go in it. Gives up waiting
   * after a while and asks all the same.
   */
  async requestAfterSends(on: boolean, tab?: string, language?: string): Promise<void> {
    for (let waited = 0; waited < SENDS_WITHIN_MS; waited += SENDS_POLL_MS) {
      await new Promise((resolve) => setTimeout(resolve, SENDS_POLL_MS));
      if (!Network.hasSendsPending) break;
    }
    this.request(on, tab, language);
  }

  private take({ message, withdrawn }: TranscriptionNews): void {
    const before = this._state();
    this._state.set(message ? { on: message.on, tab: message.tab, language: message.language } : null);
    if (message?.refused) this._notice.set({ kind: 'refused', reason: message.refused });
    else if (message?.stopped) this._notice.set({ kind: 'stopped', reason: message.stopped });
    else if (withdrawn && before?.on) this._notice.set({ kind: 'stopped', reason: 'withdrawn' });
    else if (message?.by !== undefined || !message || !before) this._notice.set(null);
    if (message?.on) this.held.set(false);
  }

  private reread(): void {
    const state = Network.transcription;
    this._state.set(state);
    if (!state) this._notice.set(null);
    if (state?.on) this.held.set(false);
  }

  private listen(tap: VoiceMicrophoneTap | null): void {
    if (this.listening?.tap === tap) return;
    this.stopListening();
    if (!tap) return;
    const listening: Listening = {
      tap,
      clipper: new SpeechClipper(SPEECH_SAMPLE_RATE, MIN_SPEECH_CLIP_MS, (clip) => this.send(tap, clip)),
      resampler: null,
      capture: null,
      stopped: false,
    };
    this.listening = listening;
    this.devices
      .openCapture(tap.context, tap.source, (samples) => this.hear(listening, samples))
      .then(
        (capture) => {
          if (listening.stopped) capture?.stop();
          else listening.capture = capture;
        },
        () => undefined
      );
  }

  private stopListening(): void {
    const listening = this.listening;
    this.listening = null;
    if (!listening) return;
    listening.stopped = true;
    listening.capture?.stop();
    listening.clipper.reset();
  }

  /** Takes the next stretch of the microphone's sound into the clip under way. */
  private hear(listening: Listening, samples: Float32Array<ArrayBuffer>): void {
    if (listening.stopped) return;
    listening.resampler ??= new SpeechResampler(listening.tap.context.sampleRate, SPEECH_SAMPLE_RATE);
    const lowered = listening.resampler.take(samples);
    listening.clipper.push(lowered, this.stretchOf(samples), this.devices.now());
  }

  /** What a stretch of the microphone's sound is to the transcription, by whether it goes out and how loud it is. */
  private stretchOf(samples: Float32Array): SpeechStretch {
    if (!this.call.microphoneOn()) return 'off';
    const { talkMode, threshold } = this.settingsService.settings();
    if (talkMode === 'push' && !this.call.pushing()) return 'off';
    const line = talkMode === 'push' ? PUSHED_SPEECH_LINE : threshold;
    return meterOf(rmsOf(samples)) >= line ? 'voiced' : 'quiet';
  }

  private send(tap: VoiceMicrophoneTap, clip: SpeechClip): void {
    const wav = new Blob([wavOf(clip.samples, SPEECH_SAMPLE_RATE)], { type: 'audio/wav' });
    void this.devices.speak(wav, clip.endedAt).then(
      (answer) => this.answered(tap, answer),
      () => undefined
    );
  }

  private answered(tap: VoiceMicrophoneTap, answer: SpeechAnswer): void {
    if (answer === 'paused') this.held.set(true);
    else if (answer === 'refused') this.refusedTap.set(tap);
  }
}

function sameState(a: TranscriptionState | null, b: TranscriptionState | null): boolean {
  return a === b || (a !== null && b !== null && a.on === b.on && a.tab === b.tab && a.language === b.language);
}
