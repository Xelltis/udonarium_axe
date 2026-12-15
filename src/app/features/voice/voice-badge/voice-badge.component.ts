import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { VoiceCallService } from '@axe/application/voice/voice-call.service';
import { type VoiceMember, VoiceRosterService } from '@axe/application/voice/voice-roster.service';
import { VoiceTranscriptionService } from '@axe/application/voice/voice-transcription.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { VoiceFaceComponent } from '@axe/features/voice/voice-face/voice-face.component';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';

/** How many faces the badge shows before it counts the rest. */
export const VOICE_BADGE_FACES = 4;

/**
 * The voice call's badge at the top right of the screen, beside the recording's: who is in the call,
 * their faces ringed as they speak, and whose recording keeps the voices. Pressing it opens the
 * voice call's panel, and closes it where it stands in front. While the room server transcribes the
 * call, the badge says so to everyone. Back in a room whose call the tab was in
 * before it was loaded again, it offers the call back, and pressing it joins and shows the panel.
 * In a room that carries no call, as one whose room server's admin has stopped it, it draws nothing.
 */
@Component({
  selector: 'voice-badge',
  templateUrl: './voice-badge.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule, VoiceFaceComponent],
  host: { class: 'contents' },
})
export class VoiceBadgeComponent {
  private readonly roster = inject(VoiceRosterService);
  private readonly call = inject(VoiceCallService);
  private readonly transcription = inject(VoiceTranscriptionService);
  private readonly roomPanels = inject(RoomPanelService);
  private readonly transloco = inject(TranslocoService);
  /** Whether the room carries the call, without which the badge draws nothing. */
  protected readonly offered = inject(ServerFeaturesService).carriesVoice;
  private readonly lang = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });

  protected readonly members = computed(() => this.roster.members());
  protected readonly faces = computed(() => this.members().slice(0, VOICE_BADGE_FACES));
  protected readonly more = computed(() => Math.max(0, this.members().length - VOICE_BADGE_FACES));
  /** The names of the seats whose recording keeps the voices, listed as the reader's language lists them. */
  protected readonly recorders = computed(() =>
    new Intl.ListFormat(this.lang(), { type: 'conjunction' }).format(this.roster.recorders())
  );
  /** Whether this reader is in the call, which the badge shows lit. */
  protected readonly inCall = computed(() => this.call.phase() === 'in');
  protected readonly returnable = this.call.returnable;
  /** Whether the room server transcribes the call just now. */
  protected readonly transcribing = computed(() => this.transcription.state()?.on === true);

  protected isSpeaking(member: VoiceMember): boolean {
    return this.call.speaking().has(member.peerId);
  }

  protected open(): void {
    if (this.call.returnable()) {
      void this.call.join();
      this.roomPanels.show('voiceCall');
      return;
    }
    this.roomPanels.press('voiceCall');
  }
}
