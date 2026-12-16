import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { VoiceCallService } from '@axe/application/voice/voice-call.service';
import { VoiceRosterService } from '@axe/application/voice/voice-roster.service';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The mark beside a seat's name in the connection panel: where the seat stands in the voice call, lit
 * while it speaks; nothing for a seat out of the call.
 */
@Component({
  selector: 'voice-seat-mark',
  templateUrl: './voice-seat-mark.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
  host: { class: 'inline-flex shrink-0', '[class.order-3]': 'ordered()' },
})
export class VoiceSeatMarkComponent {
  private readonly roster = inject(VoiceRosterService);
  private readonly call = inject(VoiceCallService);

  readonly peerId = input.required<string>();
  /** Whether the row it stands in sets the order of what it holds, which puts the mark beside the name. */
  readonly ordered = input(false);

  protected readonly member = computed(
    () => this.roster.members().find((held) => held.peerId === this.peerId()) ?? null
  );
  protected readonly speaking = computed(() => this.call.speaking().has(this.peerId()));
}
