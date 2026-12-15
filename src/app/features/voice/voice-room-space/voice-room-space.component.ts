import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { VoiceRoomSpaceService } from '@axe/application/voice/voice-room-space.service';
import { VOICE_ROOM_SPACES, type VoiceRoomSpace } from '@axe/domain/voice/voice-room-space';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The game master's choice of the space every voice of the call rings in, one of the spaces offered
 * or none; drawn for the game master alone.
 */
@Component({
  selector: 'voice-room-space',
  templateUrl: './voice-room-space.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
  host: { class: 'contents' },
})
export class VoiceRoomSpaceComponent {
  private readonly roomSpace = inject(VoiceRoomSpaceService);

  protected readonly spaces = VOICE_ROOM_SPACES;
  protected readonly space = this.roomSpace.space;
  protected readonly shown = this.roomSpace.mayChoose;

  protected choose(space: VoiceRoomSpace): void {
    this.roomSpace.choose(space);
  }
}
