import { Injectable, signal } from '@angular/core';
import type { ReplayArchiveEntry } from '@axe/domain/replay/replay-archive';

/** What packs the voices of a recording's call into its archive, and takes them back from one. */
export interface ReplayArchiveVoices {
  /** The files a recording's voices go into its archive as, named by where they sit in it; none where it holds none. */
  filesFor(recordingId: number): Promise<File[]>;
  /** Takes the voices back from the entries of an archive no build reads itself, for the recording made from it, answering how many. */
  restore(recordingId: number, entries: readonly ReplayArchiveEntry[]): Promise<number>;
}

/**
 * The voices of the call in recordings' archives, as the call packs and reads them, and whether an
 * archive being written takes them. A build without the call neither writes them nor reads them,
 * leaving them in an archive it is given.
 */
@Injectable({ providedIn: 'root' })
export class ReplayArchiveVoicesService {
  /** What packs and reads the voices, or null in a build without the call. */
  readonly voices = signal<ReplayArchiveVoices | null>(null);
  /** Whether an archive being written takes the voices of its recording's call. */
  readonly included = signal(true);
}
