import { computed, DestroyRef, effect, inject, Injectable, untracked } from '@angular/core';
import { ReplayStateService } from '@axe/application/replay/replay-state.service';
import {
  REPLAY_VOICE_DEVICES,
  REPLAY_VOICE_STORE,
  type ReplayVoiceTake,
} from '@axe/application/voice/replay-voice-devices';
import { VoiceCallService, type VoiceCallSources } from '@axe/application/voice/voice-call.service';
import { VoiceRoomSpaceService } from '@axe/application/voice/voice-room-space.service';
import { Logger } from '@axe/core/logging/logger';
import type { VoiceTakePiece } from '@axe/core/voice/voice-take';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** Who a voice taken down is, as the pieces keep it. */
interface Speaker {
  readonly userId: string;
  readonly name: string;
}

interface TakeUnderWay {
  readonly take: ReplayVoiceTake;
  source: AudioNode;
  speaker: Speaker;
}

/**
 * Takes the call's voices down with the recording being made, while this reader is in the call: each
 * seat's apart, this reader's own among them, as the others hear it, a piece for each stretch it
 * speaks in (see `VoiceTake`). Each piece is kept under the recording it was taken with, with who
 * spoke and the space the room's call rang in, apart from the recording itself.
 *
 * While it takes the voices down, this reader's cursor says so, and every screen in the call shows
 * it. It goes by the call's ticks, which keep time in a tab out of sight too. Where the browser can
 * neither record nor keep what it records, nothing is taken down and the cursor says nothing.
 */
@Injectable({ providedIn: 'root' })
export class VoiceReplayRecorderService {
  private readonly call = inject(VoiceCallService);
  private readonly roomSpace = inject(VoiceRoomSpaceService).space;
  private readonly recordingId = inject(ReplayStateService).recordingLogId;
  private readonly store = inject(REPLAY_VOICE_STORE);
  private readonly devices = inject(REPLAY_VOICE_DEVICES);
  private readonly takes = new Map<string, TakeUnderWay>();
  private own: { readonly track: MediaStreamTrack; readonly node: AudioNode } | null = null;
  private takingFor: number | null = null;
  private readonly writing = new Set<Promise<unknown>>();

  /** Whether the call's voices are taken down just now. */
  readonly isTaking = computed(
    () =>
      this.recordingId() !== null && this.call.phase() === 'in' && this.devices.canTake() && this.store.isAvailable()
  );

  constructor() {
    const stopListening = this.call.onTick(() => this.tick());
    inject(DestroyRef).onDestroy(() => {
      stopListening();
      this.stopAll();
      this.mark(false);
    });
    effect(() => {
      const taking = this.isTaking();
      untracked(() => {
        this.mark(taking);
        if (!taking) this.stopAll();
      });
    });
  }

  /** Waits for every piece handed over so far to be written. */
  async settled(): Promise<void> {
    while (this.writing.size > 0) await Promise.all([...this.writing]);
  }

  private tick(): void {
    const id = this.recordingId();
    const sources = this.call.sources();
    if (id === null || !sources || !untracked(this.isTaking)) {
      this.stopAll();
      return;
    }
    if (this.takingFor !== id) {
      this.stopAll();
      this.takingFor = id;
    }
    this.mark(true);
    const now = this.devices.now();
    const speaking = this.call.speaking();
    for (const peerId of new Set([...speaking, ...this.takes.keys()])) {
      this.follow(id, sources, peerId, speaking.has(peerId), now);
    }
  }

  private follow(id: number, sources: VoiceCallSources, peerId: string, speaking: boolean, now: number): void {
    const under = this.takes.get(peerId);
    const source = this.sourceOf(sources, peerId);
    const speaker = speakerOf(peerId) ?? under?.speaker ?? null;
    if (!source || !speaker) {
      under?.take.dispose(now);
      this.takes.delete(peerId);
      return;
    }
    if (!under) {
      const made: TakeUnderWay = {
        take: this.devices.makeTake(sources.context, source, (piece) => this.keep(id, made.speaker, piece)),
        source,
        speaker,
      };
      this.takes.set(peerId, made);
      made.take.update(speaking, now);
      return;
    }
    under.speaker = speaker;
    if (under.source !== source) {
      under.take.useSource(source);
      under.source = source;
    }
    under.take.update(speaking, now);
  }

  /** Where a seat's voice is taken from: this reader's own from the track it goes out on, each other's as it comes in. */
  private sourceOf(sources: VoiceCallSources, peerId: string): AudioNode | null {
    const own = sources.own;
    if (!own || own.peerId !== peerId) return sources.heardOf(peerId);
    if (this.own?.track !== own.track) {
      this.own?.node.disconnect();
      this.own = { track: own.track, node: this.devices.sourceOfTrack(sources.context, own.track) };
    }
    return this.own.node;
  }

  private keep(recordingId: number, speaker: Speaker, piece: VoiceTakePiece): void {
    const space = untracked(this.roomSpace);
    const writing = this.store
      .add({
        recordingId,
        userId: speaker.userId,
        name: speaker.name,
        startedAt: piece.startedAt,
        endedAt: piece.endedAt,
        space: space === 'none' ? '' : space,
        blob: piece.blob,
      })
      .then((id) => {
        if (id === null) Logger.warn('[VoiceReplayRecorder] 声を記録に残せませんでした', recordingId);
      });
    this.writing.add(writing);
    void writing.finally(() => this.writing.delete(writing));
  }

  /** Ends every piece under way and lets every voice go. */
  private stopAll(): void {
    const now = this.devices.now();
    for (const under of this.takes.values()) under.take.dispose(now);
    this.takes.clear();
    this.own?.node.disconnect();
    this.own = null;
    this.takingFor = null;
  }

  /** Says on this reader's cursor whether they take the call's voices down. */
  private mark(taking: boolean): void {
    const cursor = PeerCursor.myCursor;
    if (cursor && cursor.voiceRecording !== taking) cursor.voiceRecording = taking;
  }
}

/**
 * Who the seat of `peerId` is, by the user id the voices of a recording are told apart by; null for
 * a seat without one, whose voice is not taken down, as no list of the voices would take it in.
 */
function speakerOf(peerId: string): Speaker | null {
  const cursor = PeerCursor.findByPeerId(peerId);
  return cursor && cursor.userId.length > 0 ? { userId: cursor.userId, name: cursor.name } : null;
}
