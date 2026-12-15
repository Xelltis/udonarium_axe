import { Injectable, signal, Type } from '@angular/core';

/**
 * The places that screens every build has leave for the voice call to draw in. The call fills them
 * as it starts, in a build that carries it (see `AXE_EXPERIMENTAL_VOICE`); in one without it they stay
 * empty, so those screens draw nothing for it and carry none of its code.
 */
@Injectable({ providedIn: 'root' })
export class VoiceSlotsService {
  /**
   * Drawn beside a seat's name in the connection panel, given the seat's `peerId` and whether the row
   * sets the order of what it holds (`ordered`): where the seat stands in the call, and whether it
   * speaks.
   */
  readonly seatMark = signal<Type<unknown> | null>(null);
  /** Drawn in the layer of marks over the table: a ring at the feet of each piece a seat speaks as, while it speaks. */
  readonly tableRings = signal<Type<unknown> | null>(null);
  /**
   * Drawn in the chat's box beside whom it speaks as, given that speaker's identifier (`speaker`) and
   * whether the box is laid out for a phone's screen (`compact`): the voice this reader goes out with
   * in the call, which opens what is done to it.
   */
  readonly chatVoice = signal<Type<unknown> | null>(null);
  /** Drawn on each chat tab, given its identifier (`tab`): whether the call's transcription goes in it just now. */
  readonly chatTabMark = signal<Type<unknown> | null>(null);
  /** Drawn under the replay's player: how loud the board's playback sounds, the call's voices in it among the rest. */
  readonly replaySound = signal<Type<unknown> | null>(null);
  /**
   * Drawn in the replay video's panel, given the recording (`recordingId`) and whether the video keeps
   * the day's own pace (`recorded`): whether the voices of the call go into the video, and whose.
   */
  readonly replayVideoVoices = signal<Type<unknown> | null>(null);
  /** Drawn under the recordings' list's choices for writing a recording out: whether its archive takes the call's voices. */
  readonly replayArchiveVoices = signal<Type<unknown> | null>(null);
}
