import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { VoiceTranscriptionService } from '@axe/application/voice/voice-transcription.service';
import { TranslocoModule } from '@jsverse/transloco';

/** Drawn on a chat tab, given its identifier: whether the room server's transcription of the call goes in it just now. */
@Component({
  selector: 'voice-tab-mark',
  templateUrl: './voice-tab-mark.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
  host: { class: 'contents' },
})
export class VoiceTabMarkComponent {
  private readonly transcription = inject(VoiceTranscriptionService);

  /** The identifier of the tab the mark is drawn on. */
  readonly tab = input.required<string>();

  protected readonly shown = computed(() => {
    const state = this.transcription.state();
    return state?.on === true && state.tab === this.tab();
  });
}
