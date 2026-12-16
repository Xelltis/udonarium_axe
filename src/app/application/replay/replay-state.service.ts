import { computed, Injectable, InjectionToken, signal, type WritableSignal } from '@angular/core';
import type { ReplayRoutePoint } from '@axe/domain/replay/replay-route';

/** The route a piece of a recording's board slides along, and how far along it has come, from 0 to 1. */
export interface ReplayRouteTrail {
  identifier: string;
  points: readonly ReplayRoutePoint[];
  progress: number;
}

/**
 * Takes what is still due of the table's automatic save, before a replay's board is shown in its
 * place: nothing is saved while the board is, and a reload or a leave meanwhile would lose it.
 */
export const BEFORE_BOARD_MODE = new InjectionToken<() => Promise<void>>('BEFORE_BOARD_MODE');

/** The signals the playing of a recording writes; see {@link ReplayStateService.playbackSignals}. */
export interface ReplayPlaybackSignals {
  readonly recordingId: WritableSignal<number | null>;
  readonly boardMode: WritableSignal<boolean>;
  readonly routeTrail: WritableSignal<ReplayRouteTrail | null>;
}

/**
 * What the table, the keys and the views read of the replay as it stands: whether a recording is
 * open, whether its board is shown in place of the table, the route a piece of it slides along,
 * whether a scene is being staged, and the room a recording is being made of.
 * `ReplayPlaybackService`, `ReplayStagingService` and `ReplayRecorderService` write it and nothing
 * else does; it is kept apart from them so that what reads it does not load the playing, the
 * staging and the recording, which come with the replay's panels.
 */
@Injectable({ providedIn: 'root' })
export class ReplayStateService {
  private readonly recordingId = signal<number | null>(null);
  private readonly boardMode = signal(false);
  private readonly trail = signal<ReplayRouteTrail | null>(null);
  private readonly staging = signal(false);
  private readonly recording = signal<string | null>(null);
  private readonly recordingLog = signal<number | null>(null);

  /** Whether a recording is open in the replay. */
  readonly isOpen = computed(() => this.recordingId() !== null);
  /** Whether the board of the recording open is shown in place of the table. */
  readonly isBoardMode = this.boardMode.asReadonly();
  /** The route a piece of the board slides along now, or null while none does. */
  readonly routeTrail = this.trail.asReadonly();
  /** Whether what this reader does on the table is being taken in as a scene of the recording open. */
  readonly isStaging = this.staging.asReadonly();
  /**
   * The name of the room a recording is being made of, from when it starts until it stops; null
   * while nothing is recorded.
   */
  readonly recordingRoom = this.recording.asReadonly();
  /** The id of the recording being made, under which what goes with it is kept, from when it starts until it stops; null while nothing is recorded. */
  readonly recordingLogId = this.recordingLog.asReadonly();

  /** The signals the playing of a recording writes, for `ReplayPlaybackService` alone. */
  playbackSignals(): ReplayPlaybackSignals {
    return { recordingId: this.recordingId, boardMode: this.boardMode, routeTrail: this.trail };
  }

  /** The signal the staging of a scene writes, for `ReplayStagingService` alone. */
  stagingSignal(): WritableSignal<boolean> {
    return this.staging;
  }

  /** The signal the recording writes, for `ReplayRecorderService` alone. */
  recordingSignal(): WritableSignal<string | null> {
    return this.recording;
  }

  /** The signal of the id of the recording being made, for `ReplayRecorderService` alone. */
  recordingLogSignal(): WritableSignal<number | null> {
    return this.recordingLog;
  }
}
