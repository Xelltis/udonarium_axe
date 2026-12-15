import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { ReplayVideoVoicesService } from '@axe/application/replay/replay-video-voices';
import { makeReplayVideoVoices } from '@axe/application/voice/replay-video-voice-maker';
import { ReplayVoiceLibraryService } from '@axe/application/voice/replay-voice-library.service';
import type { ReplayVoicePiece } from '@axe/core/voice/replay-voice-store';
import { replayVoiceSpeakers } from '@axe/domain/voice/replay-voice-plan';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * Drawn in the replay video's panel, given the recording (`recordingId`) and whether the video keeps
 * the day's own pace (`recorded`): whether the voices of the recording's call go into the video, and
 * whose. Everyone heard goes in at first. Voices are placed by the time of day they were heard, so
 * they go in only at the day's own pace; at the reading pace the choice is offered but cannot be
 * made, and says why. Draws nothing for a recording that holds no voices.
 */
@Component({
  selector: 'replay-video-voices',
  templateUrl: './replay-video-voices.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
  host: { class: 'contents' },
})
export class ReplayVideoVoicesComponent {
  private readonly library = inject(ReplayVoiceLibraryService);
  private readonly chosen = inject(ReplayVideoVoicesService).chosen;
  private readonly pieces = signal<{ readonly id: number; readonly pieces: readonly ReplayVoicePiece[] } | null>(null);

  /** The recording the video is made from. */
  readonly recordingId = input.required<number>();
  /** Whether the video keeps the day's own pace. */
  readonly recorded = input.required<boolean>();

  protected readonly include = signal(true);
  protected readonly left = signal<ReadonlySet<string>>(new Set());
  protected readonly speakers = computed(() => {
    const loaded = this.pieces();
    return loaded?.id === this.recordingId() ? replayVoiceSpeakers(loaded.pieces) : [];
  });

  constructor() {
    effect(() => {
      const id = this.recordingId();
      untracked(() => void this.load(id));
    });
    effect(() => {
      const loaded = this.pieces();
      const id = this.recordingId();
      const going = this.recorded() && this.include();
      const left = this.left();
      untracked(() => {
        const heard = going && loaded?.id === id ? loaded.pieces.filter((piece) => !left.has(piece.userId)) : [];
        this.chosen.set(
          heard.length > 0 ? makeReplayVideoVoices(id, heard, (pieceId) => this.library.read(pieceId)) : null
        );
      });
    });
    inject(DestroyRef).onDestroy(() => this.chosen.set(null));
  }

  protected toggleInclude(): void {
    this.include.update((include) => !include);
  }

  protected toggle(userId: string): void {
    this.left.update((left) => {
      const next = new Set(left);
      if (!next.delete(userId)) next.add(userId);
      return next;
    });
  }

  private async load(id: number): Promise<void> {
    const pieces = await this.library.pieces(id);
    if (this.recordingId() === id) this.pieces.set({ id, pieces });
  }
}
