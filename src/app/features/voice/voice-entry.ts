import { Injector, Type } from '@angular/core';
import { ReplayArchiveVoicesService } from '@axe/application/replay/replay-archive-voices';
import { ReplayEditedVoicesService } from '@axe/application/replay/replay-edited-voices';
import { ReplayVoiceArchiveService } from '@axe/application/voice/replay-voice-archive.service';
import { ReplayVoiceLibraryService } from '@axe/application/voice/replay-voice-library.service';
import { VoiceCallService } from '@axe/application/voice/voice-call.service';
import { VoiceReplayRecorderService } from '@axe/application/voice/voice-replay-recorder.service';
import { VoiceSlotsService } from '@axe/application/voice/voice-slots.service';
import { VoiceTranscriptionService } from '@axe/application/voice/voice-transcription.service';
import { Network } from '@axe/core/network/network';
import { ReplayArchiveVoicesComponent } from '@axe/features/voice/replay-archive-voices/replay-archive-voices.component';
import { ReplayVideoVoicesComponent } from '@axe/features/voice/replay-video-voices/replay-video-voices.component';
import { ReplayVoiceSoundComponent } from '@axe/features/voice/replay-voice-sound/replay-voice-sound.component';
import { VoiceBadgeComponent } from '@axe/features/voice/voice-badge/voice-badge.component';
import { VoiceChatChipComponent } from '@axe/features/voice/voice-chat-chip/voice-chat-chip.component';
import { VoicePushKeyEventHandlerService } from '@axe/features/voice/voice-push-key-event-handler.service';
import { VoiceRoomEventHandlerService } from '@axe/features/voice/voice-room-event-handler.service';
import { VoiceSeatMarkComponent } from '@axe/features/voice/voice-seat-mark/voice-seat-mark.component';
import { VoiceTabMarkComponent } from '@axe/features/voice/voice-tab-mark/voice-tab-mark.component';
import { VoiceTableRingsComponent } from '@axe/features/voice/voice-table-rings/voice-table-rings.component';
import { installVoiceWords } from '@axe/features/voice/voice-words';
import { TranslocoService } from '@jsverse/transloco';

/**
 * Starts the voice call beside the room, in a build that carries it: its words, the way its voices
 * travel in whichever room the page is in, the key held to talk, the panel closed in a room that
 * carries no call, the speech sent to a room server's transcription, the voices taken down with a
 * recording, thrown away with it, carried over to one saved from its edits, played back along with
 * its board and put into its videos and archive, and its marks in the screens every build has (see
 * `VoiceSlotsService`). Hands back the badge to draw at the top right of the screen, from which the
 * rest of the call is reached.
 */
export function startVoiceCall(injector: Injector): Type<unknown> {
  installVoiceWords(injector.get(TranslocoService));
  injector.get(VoiceCallService).useTransport(() => Network.openVoice());
  injector.get(VoicePushKeyEventHandlerService);
  injector.get(VoiceRoomEventHandlerService);
  injector.get(VoiceTranscriptionService);
  injector.get(VoiceReplayRecorderService);
  injector.get(ReplayEditedVoicesService).voices.set(injector.get(ReplayVoiceLibraryService));
  injector.get(ReplayArchiveVoicesService).voices.set(injector.get(ReplayVoiceArchiveService));
  const slots = injector.get(VoiceSlotsService);
  slots.seatMark.set(VoiceSeatMarkComponent);
  slots.tableRings.set(VoiceTableRingsComponent);
  slots.chatVoice.set(VoiceChatChipComponent);
  slots.chatTabMark.set(VoiceTabMarkComponent);
  slots.replaySound.set(ReplayVoiceSoundComponent);
  slots.replayVideoVoices.set(ReplayVideoVoicesComponent);
  slots.replayArchiveVoices.set(ReplayArchiveVoicesComponent);
  return VoiceBadgeComponent;
}
