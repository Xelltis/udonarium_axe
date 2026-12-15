import { Injectable, signal } from '@angular/core';
import type { ReplayVoiceRow } from '@axe/domain/voice/replay-voice-edit';

/** What gives a recording saved from the edits of another the voices of its call, as `replayVoicesKept` keeps them. */
export interface ReplayEditedVoices {
  /**
   * Copies to recording `toId` the voices of recording `fromId` that the rows `kept` of its rows as
   * they stood hold, answering how many pieces went along.
   */
  carry(fromId: number, toId: number, rows: readonly ReplayVoiceRow[], kept: ReadonlySet<number>): Promise<number>;
}

/**
 * The voices of the call carried over to a recording saved from edits. A build without the call
 * carries none, leaving the recording edited with its voices as they were.
 */
@Injectable({ providedIn: 'root' })
export class ReplayEditedVoicesService {
  /** What carries the voices over, or null in a build without the call. */
  readonly voices = signal<ReplayEditedVoices | null>(null);
}
