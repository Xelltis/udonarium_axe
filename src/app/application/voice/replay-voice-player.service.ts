import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { ReplayPlaybackService } from '@axe/application/replay/replay-playback.service';
import { REPLAY_VOICE_PLAYER_DEVICES } from '@axe/application/voice/replay-voice-devices';
import { ReplayVoiceLibraryService } from '@axe/application/voice/replay-voice-library.service';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import type { ReplayVoicePiece } from '@axe/core/voice/replay-voice-store';
import type { VoiceRoomStage } from '@axe/core/voice/voice-room-stage';
import {
  isReplayVoiceHeard,
  readReplayVoiceMix,
  replayVoiceGainOf,
  type ReplayVoiceMix,
  writeReplayVoiceMix,
} from '@axe/domain/voice/replay-voice-mix';
import {
  EMPTY_REPLAY_VOICE_PLAN,
  planReplayVoices,
  type ReplayVoicePlan,
  type ReplayVoiceSpeaker,
  replayVoiceSpeakers,
} from '@axe/domain/voice/replay-voice-plan';
import { voiceRoomChainOf, voiceRoomSpaceOf } from '@axe/domain/voice/voice-room-space';
import { withVoicePerson } from '@axe/domain/voice/voice-settings';

/** The longest pause in which no one speaks that the voices of one step keep, in milliseconds. */
export const REPLAY_VOICE_PAUSE_MS = 1_000;
/** How far ahead of now the voices of a step are set to start, in seconds, so the first is never cut. */
const START_AHEAD_S = 0.05;
/** How long a change of volume takes to settle, in seconds, so it never clicks. */
const GAIN_GLIDE_S = 0.03;
/** How much decoded voice is kept at once, in bytes; the least recently played is let go first. */
const DECODED_BUDGET_BYTES = 64 * 1024 * 1024;

interface Playing {
  readonly context: AudioContext;
  readonly stage: VoiceRoomStage;
  readonly people: Map<string, GainNode>;
  readonly sources: Set<AudioBufferSourceNode>;
}

/**
 * The voices of a recording's call, played as its board is played back: as the recording comes to
 * an event, the voices heard from it up to the next event a step forward lands on play, each person
 * at the volume chosen for them, in the space the call rang in. A pause in which no one speaks is
 * held to {@link REPLAY_VOICE_PAUSE_MS}, and the automatic play waits for the voices of a step to end
 * before taking the next. A step forward lets the voices under way finish; any other move stops them.
 *
 * How loud the voices are against the rest of the sound, and each person, is kept in this browser
 * across recordings, as is whom this reader has muted, whose voice then neither plays nor holds a
 * step. Only the board's playback carries the voices; reading the recording through plays none.
 */
@Injectable({ providedIn: 'root' })
export class ReplayVoicePlayerService {
  private readonly playback = inject(ReplayPlaybackService);
  private readonly library = inject(ReplayVoiceLibraryService);
  private readonly devices = inject(REPLAY_VOICE_PLAYER_DEVICES);
  private readonly _pieces = signal<readonly ReplayVoicePiece[]>([]);
  private readonly _mix = signal<ReplayVoiceMix>(readReplayVoiceMix(readLocal(STORAGE_KEYS.replayVoiceMix)));
  private readonly decoded = new Map<number, AudioBuffer>();
  private decodedBytes = 0;
  private playing: Playing | null = null;
  private loadedFor: number | null = null;
  private lastIndex = -1;
  /** The moment of the recording up to which the voices have been set to play. */
  private heardUntil = Number.NEGATIVE_INFINITY;
  /** The step whose voices were last set to play, and when on the clock they end. */
  private scheduled: { readonly index: number; endsAt: number } | null = null;
  /** When on the clock the voices set to play end, so a step's voices start after the last step's. */
  private voicesEndAt = 0;
  /** When on the context's clock the voices set to play end, in seconds. */
  private queueEnd = 0;
  /** The steps' voices, played one after another in the order they were set to. */
  private queue: Promise<void> = Promise.resolve();
  private turn = 0;

  /** The pieces of voice the recording open holds, in the order they were heard. */
  readonly pieces = this._pieces.asReadonly();
  /** The people whose voices the recording open holds, in the order they were first heard. */
  readonly speakers = computed<readonly ReplayVoiceSpeaker[]>(() => replayVoiceSpeakers(this._pieces()));
  /** How the voices sound as the recording plays back. */
  readonly mix = this._mix.asReadonly();

  constructor() {
    effect(() => {
      const id = this.playback.recordingId();
      untracked(() => void this.load(id));
    });
    effect(() => {
      const index = this.playback.cursor();
      const board = this.playback.isBoardMode();
      this._pieces();
      untracked(() => this.follow(index, board));
    });
    effect(() => {
      const mix = this._mix();
      untracked(() => this.applyMix(mix));
    });
    this.playback.holdAutoPlay((index) => this.heldFor(index));
    inject(DestroyRef).onDestroy(() => {
      this.playback.holdAutoPlay(null);
      this.stop();
      void this.playing?.context.close().catch(() => undefined);
      this.playing?.stage.dispose();
      this.playing = null;
    });
  }

  /** Changes how loud the voices are against the rest of the sound, in percent, and remembers it. */
  setLevel(level: number): void {
    this.save({ ...this._mix(), level: Math.min(100, Math.max(0, level)) });
  }

  /** Changes how loud one person's voice plays back, in percent, and remembers it by their user id. */
  setPersonVolume(userId: string, volume: number): void {
    this.save(withVoicePerson(this._mix(), userId, { volume }));
  }

  /** Mutes or unmutes one person's voice as recordings play back, and remembers it by their user id. */
  setPersonMuted(userId: string, muted: boolean): void {
    this.save(withVoicePerson(this._mix(), userId, { muted }));
  }

  private save(mix: ReplayVoiceMix): void {
    this._mix.set(mix);
    writeLocal(STORAGE_KEYS.replayVoiceMix, writeReplayVoiceMix(mix));
  }

  private async load(id: number | null): Promise<void> {
    if (id === this.loadedFor) return;
    this.loadedFor = id;
    this.stop();
    this.lastIndex = -1;
    this.heardUntil = Number.NEGATIVE_INFINITY;
    this.decoded.clear();
    this.decodedBytes = 0;
    this._pieces.set([]);
    if (id === null) return;
    const pieces = await this.library.pieces(id);
    if (this.loadedFor === id) this._pieces.set(pieces);
  }

  private follow(index: number, board: boolean): void {
    const last = this.lastIndex;
    this.lastIndex = index;
    if (!board || index < 0 || this._pieces().length < 1) {
      this.stop();
      this.heardUntil = Number.NEGATIVE_INFINITY;
      return;
    }
    const stepped = last >= 0 && index > last && index <= this.playback.nextStopAfter(last);
    if (!stepped) {
      this.stop();
      this.heardUntil = Number.NEGATIVE_INFINITY;
    }
    const { plan, until } = this.stepAt(index);
    this.heardUntil = Math.max(this.heardUntil, until);
    const endsAt = Math.max(this.devices.now(), this.voicesEndAt) + plan.lengthMs;
    this.scheduled = { index, endsAt };
    if (plan.parts.length < 1) return;
    this.voicesEndAt = endsAt;
    const turn = this.turn;
    this.queue = this.queue.then(() => this.play(plan, index, turn));
  }

  /** How long the voices of the step at `index` keep the automatic play waiting, in milliseconds. */
  private heldFor(index: number): number {
    if (!untracked(this.playback.isBoardMode)) return 0;
    const scheduled = this.scheduled;
    if (scheduled?.index === index) return Math.max(0, scheduled.endsAt - this.devices.now());
    return this.stepAt(index).plan.lengthMs;
  }

  /** The voices of the step at `index`: from it, or from where the voices set to play reach, up to the next stop. */
  private stepAt(index: number): { plan: ReplayVoicePlan; until: number } {
    const events = untracked(this.playback.events);
    const at = events[index];
    const pieces = untracked(this._pieces);
    if (!at || pieces.length < 1) return { plan: EMPTY_REPLAY_VOICE_PLAN, until: Number.NEGATIVE_INFINITY };
    const next = this.playback.nextStopAfter(index);
    const lastHeard = Math.max(...pieces.map((piece) => piece.endedAt));
    const until = next > index && events[next] ? events[next].at : lastHeard;
    const mix = untracked(this._mix);
    const heard = pieces.filter((piece) => isReplayVoiceHeard(mix, piece.userId));
    const from = Math.max(at.at, this.heardUntil);
    return { plan: planReplayVoices(heard, from, until, REPLAY_VOICE_PAUSE_MS), until };
  }

  private async play(plan: ReplayVoicePlan, index: number, turn: number): Promise<void> {
    if (turn !== this.turn) return;
    const playing = this.ensurePlaying();
    void playing.context.resume().catch(() => undefined);
    const buffers = new Map<number, AudioBuffer>();
    for (const id of new Set(plan.parts.map((part) => part.pieceId))) {
      const buffer = await this.decode(playing.context, id);
      if (buffer) buffers.set(id, buffer);
    }
    if (turn !== this.turn || this.playing !== playing) return;
    const startAt = Math.max(playing.context.currentTime + START_AHEAD_S, this.queueEnd);
    this.queueEnd = startAt + plan.lengthMs / 1000;
    for (const part of plan.parts) {
      const buffer = buffers.get(part.pieceId);
      if (!buffer) continue;
      const source = playing.context.createBufferSource();
      source.buffer = buffer;
      source.connect(this.personOf(playing, part.userId));
      source.onended = () => {
        playing.sources.delete(source);
        source.disconnect();
      };
      playing.sources.add(source);
      source.start(startAt + part.atMs / 1000, part.offsetMs / 1000, part.durationMs / 1000);
    }
    void playing.stage.apply(voiceRoomChainOf(voiceRoomSpaceOf(plan.parts[0]?.space)));
    const endsAt = this.devices.now() + (this.queueEnd - playing.context.currentTime) * 1000;
    this.voicesEndAt = Math.max(this.voicesEndAt, endsAt);
    if (this.scheduled?.index === index) this.scheduled.endsAt = Math.max(this.scheduled.endsAt, endsAt);
    void this.prefetch(playing.context, index, turn);
  }

  /** Decodes ahead the voices of the step after `index`, so they start on time. */
  private async prefetch(context: AudioContext, index: number, turn: number): Promise<void> {
    const events = untracked(this.playback.events);
    const next = this.playback.nextStopAfter(index);
    const after = this.playback.nextStopAfter(next);
    if (next <= index || !events[next]) return;
    const from = events[next].at;
    const to = after > next && events[after] ? events[after].at : Number.POSITIVE_INFINITY;
    const mix = untracked(this._mix);
    for (const piece of untracked(this._pieces)) {
      if (turn !== this.turn) return;
      if (piece.endedAt <= from || piece.startedAt >= to || !isReplayVoiceHeard(mix, piece.userId)) continue;
      await this.decode(context, piece.id);
    }
  }

  private ensurePlaying(): Playing {
    if (this.playing) return this.playing;
    const context = this.devices.makeContext();
    const stage = this.devices.makeStage(context);
    this.playing = { context, stage, people: new Map(), sources: new Set() };
    return this.playing;
  }

  private personOf(playing: Playing, userId: string): GainNode {
    let gain = playing.people.get(userId);
    if (!gain) {
      gain = playing.context.createGain();
      gain.gain.value = replayVoiceGainOf(untracked(this._mix), userId);
      gain.connect(playing.stage.input);
      playing.people.set(userId, gain);
    }
    return gain;
  }

  private applyMix(mix: ReplayVoiceMix): void {
    const playing = this.playing;
    if (!playing) return;
    for (const [userId, gain] of playing.people) {
      gain.gain.setTargetAtTime(replayVoiceGainOf(mix, userId), playing.context.currentTime, GAIN_GLIDE_S);
    }
  }

  /** A piece decoded, from those kept where it was played lately; the least recently played go past the budget. */
  private async decode(context: AudioContext, id: number): Promise<AudioBuffer | null> {
    const kept = this.decoded.get(id);
    if (kept) {
      this.decoded.delete(id);
      this.decoded.set(id, kept);
      return kept;
    }
    const blob = await this.library.read(id);
    const buffer = blob ? await this.devices.decode(context, blob) : null;
    if (!buffer) return null;
    this.decoded.set(id, buffer);
    this.decodedBytes += bytesOf(buffer);
    for (const [held, heldBuffer] of this.decoded) {
      if (this.decodedBytes <= DECODED_BUDGET_BYTES || held === id) break;
      this.decoded.delete(held);
      this.decodedBytes -= bytesOf(heldBuffer);
    }
    return buffer;
  }

  /** Stops every voice under way. */
  private stop(): void {
    this.turn++;
    this.scheduled = null;
    this.voicesEndAt = 0;
    this.queueEnd = 0;
    const playing = this.playing;
    if (!playing) return;
    for (const source of playing.sources) {
      source.onended = null;
      stopSource(source);
    }
    playing.sources.clear();
  }
}

function bytesOf(buffer: AudioBuffer): number {
  return buffer.length * buffer.numberOfChannels * Float32Array.BYTES_PER_ELEMENT;
}

function stopSource(source: AudioBufferSourceNode): void {
  try {
    source.stop();
  } catch {
    source.disconnect();
    return;
  }
  source.disconnect();
}
