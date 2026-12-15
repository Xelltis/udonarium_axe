import { Injectable, signal } from '@angular/core';
import type { ReplayVoiceMixing } from '@axe/application/replay/replay-sound-mixer';
import type { ReplayVoiceCue } from '@axe/domain/replay/replay-soundtrack';
import type { ReplayHeardSpan } from '@axe/domain/replay/video/replay-video-timeline';

/**
 * The voices of a recording's call a replay video is made with: how long those heard between two
 * moments of the day take, for the video's timeline to hold them, and where they fall in it once it
 * is laid out, with what the mix needs to play them.
 */
export interface ReplayVideoVoices {
  /** The recording the voices are of. */
  readonly recordingId: number;
  /**
   * How long the voices heard between two moments of the day take as they are laid out, in
   * milliseconds; the moments are given as the recording's events are stamped `at` with.
   */
  heardMsOf(fromAt: number, toAt: number): number;
  /** The voices placed on the video's clock, given the moments of the day each stretch of it carries. */
  cuesOf(spans: readonly ReplayHeardSpan[]): ReplayVoiceCue[];
  readonly mixing: ReplayVoiceMixing;
}

/**
 * The voices chosen to go into a replay video, as the call's part of the video's panel chooses them.
 * A build without the call never chooses any, so its videos carry none.
 */
@Injectable({ providedIn: 'root' })
export class ReplayVideoVoicesService {
  /** The voices chosen, or null where none go in. */
  readonly chosen = signal<ReplayVideoVoices | null>(null);
}
