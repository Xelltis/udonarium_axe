import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { VoiceCallPhase } from '@axe/application/voice/voice-call.service';
import { VoiceCallService, type VoiceMicrophoneTap } from '@axe/application/voice/voice-call.service';
import { VoiceSettingsService } from '@axe/application/voice/voice-settings.service';
import {
  VOICE_SPEECH_DEVICES,
  type VoiceSpeechDevices,
  VoiceTranscriptionService,
} from '@axe/application/voice/voice-transcription.service';
import type { SpeechAnswer } from '@axe/core/network/connection';
import { Network } from '@axe/core/network/network';
import { localDispatch, TRANSCRIPTION_CHANGED } from '@axe/core/network/network-messaging';
import type { TranscriptionMessage } from '@axe/core/network/server/server-protocol';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A context at 16 kHz, the transcription's own rate, so that what is heard goes in as it is. */
const tapOf = (): VoiceMicrophoneTap => ({
  context: { sampleRate: 16_000 } as AudioContext,
  source: {} as AudioNode,
});

const loud = (ms: number) => new Float32Array(16 * ms).fill(0.3);
const soft = (ms: number) => new Float32Array(16 * ms).fill(0.000_01);

class FakeCall {
  readonly phase = signal<VoiceCallPhase>('in');
  readonly microphoneTap = signal<VoiceMicrophoneTap | null>(tapOf());
  readonly microphoneOn = signal(true);
  readonly pushing = signal(false);
}

interface Capture {
  readonly tap: AudioNode;
  readonly onSamples: (samples: Float32Array<ArrayBuffer>) => void;
  stopped: boolean;
}

describe('VoiceTranscriptionService', () => {
  let call: FakeCall;
  let captures: Capture[];
  let sent: { clip: Blob; endedAt: number }[];
  let answer: SpeechAnswer;
  let now: number;

  beforeEach(() => {
    call = new FakeCall();
    captures = [];
    sent = [];
    answer = 'heard';
    now = 1_000;
    const devices: VoiceSpeechDevices = {
      openCapture: async (_context, source, onSamples) => {
        const capture: Capture = { tap: source, onSamples, stopped: false };
        captures.push(capture);
        return {
          rate: 16_000,
          stop: () => {
            capture.stopped = true;
          },
        };
      },
      speak: async (clip, endedAt) => {
        sent.push({ clip, endedAt });
        return answer;
      },
      now: () => now,
    };
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: VoiceCallService, useValue: call },
        { provide: VOICE_SPEECH_DEVICES, useValue: devices },
      ],
    });
  });

  afterEach(() => {
    localStorage.removeItem(STORAGE_KEYS.voiceCall);
  });

  function transcription(message: Partial<TranscriptionMessage> | null, withdrawn = false): void {
    localDispatch(TRANSCRIPTION_CHANGED, {
      message: message ? { type: 'transcription', on: false, tab: '', language: 'ja', ...message } : null,
      withdrawn,
    });
    TestBed.tick();
  }

  async function started(): Promise<VoiceTranscriptionService> {
    const service = TestBed.inject(VoiceTranscriptionService);
    TestBed.tick();
    await Promise.resolve();
    return service;
  }

  /** Says a line of speech into the capture: loud for `ms`, then a pause long enough to end the clip. */
  function say(capture: Capture, ms: number): void {
    for (let done = 0; done < ms; done += 50) {
      now += 50;
      capture.onSamples(loud(50));
    }
    for (let done = 0; done < 800; done += 50) {
      now += 50;
      capture.onSamples(soft(50));
    }
  }

  it('follows the room’s transcription as the room server tells of it, and why it is not as asked', async () => {
    const service = await started();
    expect(service.state()).toBeNull();

    transcription({ on: true, tab: 'voice-tab', language: 'en', by: 'gm-peer' });
    expect(service.state()).toEqual({ on: true, tab: 'voice-tab', language: 'en' });
    expect(service.notice()).toBeNull();

    transcription({ on: false, tab: 'voice-tab', language: 'en', stopped: 'limit' });
    expect(service.notice()).toEqual({ kind: 'stopped', reason: 'limit' });
    transcription({ on: false, tab: 'voice-tab', language: 'en', refused: 'unavailable' });
    expect(service.notice()).toEqual({ kind: 'refused', reason: 'unavailable' });
    transcription({ on: true, tab: 'voice-tab', language: 'en', by: 'gm-peer' });
    expect(service.notice()).toBeNull();

    transcription(null);
    expect(service.state()).toBeNull();
  });

  it('says the room server’s admin took the transcription away where it was on, until it is let back', async () => {
    const service = await started();
    transcription({ on: true, tab: 'voice-tab', by: 'gm-peer' });

    transcription(null, true);
    expect(service.state()).toBeNull();
    expect(service.notice()).toEqual({ kind: 'stopped', reason: 'withdrawn' });

    transcription({ on: false, tab: 'voice-tab' });
    expect(service.state()).toEqual({ on: false, tab: 'voice-tab', language: 'ja' });
    expect(service.notice()).toBeNull();
    transcription(null, true);
    expect(service.notice()).toBeNull();
  });

  it('asks the room server for a change, leaving out what is empty', async () => {
    const ask = vi.spyOn(Network, 'requestTranscription').mockImplementation(() => undefined);
    const service = await started();

    service.request(true, 'voice-tab', '');
    service.request(false, '');

    expect(ask.mock.calls).toEqual([
      [true, 'voice-tab', undefined],
      [false, undefined, undefined],
    ]);
  });

  it('hears the microphone only while transcription is on and the seat is in the call with one', async () => {
    const service = await started();
    expect(captures).toEqual([]);

    transcription({ on: true, tab: 'voice-tab' });
    await Promise.resolve();
    expect(captures).toHaveLength(1);
    expect(service.sending()).toBe(true);

    call.phase.set('out');
    TestBed.tick();
    expect(captures[0].stopped).toBe(true);
    expect(service.sending()).toBe(false);

    call.phase.set('in');
    TestBed.tick();
    await Promise.resolve();
    expect(captures).toHaveLength(2);
    transcription({ on: false, tab: 'voice-tab' });
    expect(captures[1].stopped).toBe(true);
  });

  it('sends each line of speech as a WAV clip, with when it ended', async () => {
    await started();
    transcription({ on: true, tab: 'voice-tab' });
    await Promise.resolve();

    say(captures[0], 600);
    const endedAt = now - 800;

    expect(sent).toHaveLength(1);
    expect(sent[0].clip.type).toBe('audio/wav');
    expect(sent[0].clip.size).toBe(44 + 2 * 16 * (600 + 300));
    expect(sent[0].endedAt).toBe(endedAt);
  });

  it('sends nothing heard while the microphone is off, nor while the key to talk is let go', async () => {
    const settings = TestBed.inject(VoiceSettingsService);
    await started();
    transcription({ on: true, tab: 'voice-tab' });
    await Promise.resolve();

    call.microphoneOn.set(false);
    say(captures[0], 600);
    expect(sent).toEqual([]);

    call.microphoneOn.set(true);
    settings.update((value) => ({ ...value, talkMode: 'push' }));
    say(captures[0], 600);
    expect(sent).toEqual([]);

    call.pushing.set(true);
    say(captures[0], 600);
    expect(sent).toHaveLength(1);
  });

  it('holds clips back after one turned away as transcription was off, until it is on again', async () => {
    const service = await started();
    transcription({ on: true, tab: 'voice-tab' });
    await Promise.resolve();
    answer = 'paused';

    say(captures[0], 600);
    await Promise.resolve();
    TestBed.tick();

    expect(captures[0].stopped).toBe(true);
    expect(service.sending()).toBe(false);
    transcription({ on: true, tab: 'voice-tab', by: 'gm-peer' });
    await Promise.resolve();
    expect(captures).toHaveLength(2);
  });

  it('sends no more from a microphone refused for the seat, until one is opened anew', async () => {
    await started();
    transcription({ on: true, tab: 'voice-tab' });
    await Promise.resolve();
    answer = 'refused';

    say(captures[0], 600);
    await Promise.resolve();
    TestBed.tick();
    expect(captures[0].stopped).toBe(true);

    call.microphoneTap.set(tapOf());
    TestBed.tick();
    await Promise.resolve();
    expect(captures).toHaveLength(2);
  });
});
