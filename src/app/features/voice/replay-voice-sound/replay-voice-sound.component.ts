import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { PersonalVolumeService } from '@axe/application/media/personal-volume.service';
import { ReplayVoicePlayerService } from '@axe/application/voice/replay-voice-player.service';
import { voicePersonOf, type VoicePersonSetting } from '@axe/domain/voice/voice-settings';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * Drawn under the replay's player, for a recording that holds the voices of its call: opens on how
 * loud the board's playback sounds to this reader, the music and the room's background, the sound
 * effects, the call's voices and each person in it. Drawing it is what plays the voices along with
 * the board.
 */
@Component({
  selector: 'replay-voice-sound',
  templateUrl: './replay-voice-sound.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
  host: { class: 'contents' },
})
export class ReplayVoiceSoundComponent {
  private readonly player = inject(ReplayVoicePlayerService);
  private readonly volumes = inject(PersonalVolumeService);

  protected readonly speakers = this.player.speakers;
  protected readonly isOpen = signal(false);
  protected readonly music = computed(() => Math.max(this.volumes.get('bgm'), this.volumes.get('background')));
  protected readonly effects = computed(() => this.volumes.get('se'));
  protected readonly level = computed(() => this.player.mix().level);

  protected personOf(userId: string): VoicePersonSetting {
    return voicePersonOf(this.player.mix(), userId);
  }

  protected onMusic(event: Event): void {
    const volume = valueOf(event);
    this.volumes.set('bgm', volume);
    this.volumes.set('background', volume);
  }

  protected onEffects(event: Event): void {
    this.volumes.set('se', valueOf(event));
  }

  protected onLevel(event: Event): void {
    this.player.setLevel(valueOf(event) * 100);
  }

  protected onPersonVolume(userId: string, event: Event): void {
    this.player.setPersonVolume(userId, valueOf(event) * 100);
  }

  protected setMuted(userId: string, muted: boolean): void {
    this.player.setPersonMuted(userId, muted);
  }
}

function valueOf(event: Event): number {
  return Number((event.target as HTMLInputElement).value);
}
