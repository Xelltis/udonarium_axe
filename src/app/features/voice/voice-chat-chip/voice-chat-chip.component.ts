import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VoiceCallService } from '@axe/application/voice/voice-call.service';
import { VoiceChoiceService } from '@axe/application/voice/voice-choice.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { presetOf } from '@axe/domain/voice/voice-effect';
import { mayVoiceSpeak } from '@axe/domain/voice/voice-seat';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { voiceLabelKey } from '@axe/features/voice/voice-effects/voice-label';
import { VoicePanelPageService } from '@axe/features/voice/voice-panel-page.service';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The voice this reader goes out with in the call, shown in the chat's box beside whom it speaks as,
 * and pressed to open what is done to it in the call's panel.
 *
 * It is shown while this reader is in the call with a seat that speaks, and only in a box whose
 * speaker is the one the voice goes by (see `VoiceChoiceService.speakingCharacter`): a box speaking as
 * another piece than the chat window does, as the stream of a tab may, goes out with no voice of its
 * own.
 */
@Component({
  selector: 'voice-chat-chip',
  templateUrl: './voice-chat-chip.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
  host: { class: 'contents' },
})
export class VoiceChatChipComponent {
  private readonly call = inject(VoiceCallService);
  private readonly choice = inject(VoiceChoiceService);
  private readonly chatSpeaker = inject(ChatSpeakerService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly roomPanels = inject(RoomPanelService);
  private readonly page = inject(VoicePanelPageService);

  /** The identifier of whom the box speaks as. */
  readonly speaker = input('');
  /** Whether the box is laid out for a phone's screen, where the voice is shown by its mark alone. */
  readonly compact = input(false);

  /** The piece the box speaks as, where it is one this reader may speak as, else null. */
  private readonly speakerCharacter = computed(() => {
    const identifier = this.speaker();
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const named = this.objectStore.get(identifier);
    return named instanceof GameCharacter && this.chatSpeaker.maySpeakAs(identifier) ? named : null;
  });

  private readonly maySpeak = computed(() => {
    this.objectChange.trackMyCursor();
    const cursor = PeerCursor.myCursor;
    return cursor ? mayVoiceSpeak(cursor.role) : false;
  });

  protected readonly shown = computed(
    () => this.call.phase() === 'in' && this.maySpeak() && this.speakerCharacter() === this.choice.speakingCharacter()
  );
  protected readonly plain = computed(() => presetOf(this.choice.voice()) === 'plain');
  protected readonly label = computed(() => voiceLabelKey(this.choice.voice()));

  protected open(): void {
    this.page.effectsOpen.set(true);
    this.roomPanels.show('voiceCall');
  }
}
