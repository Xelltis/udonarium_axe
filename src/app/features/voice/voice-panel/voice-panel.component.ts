import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { ChatTabNameService } from '@axe/application/chat/chat-tab-name.service';
import { VisibleChatTabsService } from '@axe/application/chat/visible-chat-tabs.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VoiceCallService } from '@axe/application/voice/voice-call.service';
import { VoiceChoiceService } from '@axe/application/voice/voice-choice.service';
import { type VoiceMember, VoiceRosterService } from '@axe/application/voice/voice-roster.service';
import { VoiceSettingsService } from '@axe/application/voice/voice-settings.service';
import { VoiceTranscriptionService } from '@axe/application/voice/voice-transcription.service';
import { listMicrophones, type MicrophoneDevice } from '@axe/core/voice/microphone';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { presetOf } from '@axe/domain/voice/voice-effect';
import { mayVoiceSpeak, type VoiceSpeakAs } from '@axe/domain/voice/voice-seat';
import { voicePersonOf, type VoicePersonSetting, type VoiceTalkMode } from '@axe/domain/voice/voice-settings';
import { VoiceEffectsComponent } from '@axe/features/voice/voice-effects/voice-effects.component';
import { voiceLabelKey } from '@axe/features/voice/voice-effects/voice-label';
import { VoiceFaceComponent } from '@axe/features/voice/voice-face/voice-face.component';
import { keyCapLabel } from '@axe/features/voice/voice-keys';
import { VoicePanelPageService } from '@axe/features/voice/voice-panel-page.service';
import { VoiceRoomSpaceComponent } from '@axe/features/voice/voice-room-space/voice-room-space.component';
import { VoiceTranscriptionSettingsComponent } from '@axe/features/voice/voice-transcription/voice-transcription-settings.component';
import { TranslocoModule } from '@jsverse/transloco';

/** The cleaning the browser can do to the microphone's sound, each switched on or off here. */
type Cleaning = 'echoCancellation' | 'noiseSuppression' | 'autoGainControl';

/**
 * The voice call as this reader takes part in it: who is in it and who is speaking, joining and
 * leaving, the microphone and how the voice goes out, how loud each of the others sounds here, and
 * the microphone's settings.
 *
 * The same panel serves every seat: out of the call it lists who is in and offers to join; a guest
 * in the call only listens; a player or the game master has the microphone and the ways of talking,
 * and opens what is done to their voice (see `VoiceEffectsComponent`) in the panel's place, in the
 * call or before joining it.
 *
 * Where the room server transcribes the call, everyone is told while it is on, and into which tab;
 * those who speak choose the name their lines go under, and the game master turns it on and off (see
 * `VoiceTranscriptionSettingsComponent`). The game master's settings also hold the space every voice
 * rings in (see `VoiceRoomSpaceComponent`).
 */
@Component({
  selector: 'voice-panel',
  templateUrl: './voice-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    TranslocoModule,
    VoiceEffectsComponent,
    VoiceFaceComponent,
    VoiceRoomSpaceComponent,
    VoiceTranscriptionSettingsComponent,
  ],
  host: { class: 'block h-full' },
})
export class VoicePanelComponent {
  protected readonly call = inject(VoiceCallService);
  private readonly roster = inject(VoiceRosterService);
  private readonly settingsService = inject(VoiceSettingsService);
  private readonly choice = inject(VoiceChoiceService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly transcription = inject(VoiceTranscriptionService);
  private readonly visibleTabs = inject(VisibleChatTabsService);
  private readonly tabNames = inject(ChatTabNameService);
  private readonly permission = inject(RolePermissionService);

  protected readonly settings = this.settingsService.settings;
  protected readonly members = computed(() => this.roster.members());
  protected readonly recorders = computed(() => this.roster.recorders());
  protected readonly inCall = computed(() => this.call.phase() === 'in');
  protected readonly joining = computed(() => this.call.phase() === 'joining');
  /** Whether this reader's role lets them speak; a guest only listens. */
  protected readonly maySpeak = computed(() => {
    this.objectChange.trackMyCursor();
    const cursor = PeerCursor.myCursor;
    return cursor ? mayVoiceSpeak(cursor.role) : false;
  });
  /** Whether this reader runs the game, and so has the game master's settings drawn. */
  protected readonly isGameMaster = computed(() => this.permission.isGameMaster());
  protected readonly settingsOpen = signal(false);
  /** Whether the panel shows what is done to the voice in place of the call. */
  protected readonly effectsOpen = inject(VoicePanelPageService).effectsOpen;
  /** The ready-made voice in effect, or null for one adjusted by hand. */
  protected readonly voicePreset = computed(() => presetOf(this.choice.voice()));
  protected readonly voiceLabel = computed(() => voiceLabelKey(this.choice.voice()));
  protected readonly microphones = signal<MicrophoneDevice[]>([]);
  /** Whether the next key pressed becomes the key to talk. */
  protected readonly choosingKey = signal(false);
  protected readonly pushKeyLabel = computed(() => keyCapLabel(this.settings().pushKey));
  /** Whether the room server transcribes the call just now. */
  protected readonly transcribing = computed(() => this.transcription.state()?.on === true);
  /** The name of the tab the transcription goes in, where this reader may read it; empty otherwise. */
  protected readonly transcriptionTab = computed(() => {
    const identifier = this.transcription.state()?.tab ?? '';
    const tab = this.visibleTabs.tabs().find((each) => each.identifier === identifier);
    return tab ? this.tabNames.nameOf(tab) : '';
  });
  protected readonly transcriptionNotice = this.transcription.notice;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.effectsOpen.set(false));
  }

  protected isSpeaking(member: VoiceMember): boolean {
    return this.call.speaking().has(member.peerId);
  }

  protected personOf(member: VoiceMember): VoicePersonSetting {
    return voicePersonOf(this.settings(), member.userId);
  }

  protected join(): void {
    void this.call.join();
  }

  protected leave(): void {
    void this.call.leave();
  }

  protected toggleMicrophone(): void {
    void this.call.setMicrophoneOn(!this.call.microphoneOn());
  }

  protected toggleDeafened(): void {
    this.call.setDeafened(!this.call.deafened());
  }

  protected setTalkMode(talkMode: VoiceTalkMode): void {
    this.call.setTalkMode(talkMode);
  }

  protected onThreshold(event: Event): void {
    this.call.setThreshold(Number((event.target as HTMLInputElement).value));
  }

  protected onVolume(member: VoiceMember, event: Event): void {
    this.call.setPersonVolume(member.userId, Math.round((event.target as HTMLInputElement).valueAsNumber * 100));
  }

  protected setMuted(member: VoiceMember, muted: boolean): void {
    this.call.setPersonMuted(member.userId, muted);
  }

  protected startChoosingKey(): void {
    this.choosingKey.set(true);
  }

  /** Takes the key pressed while choosing as the key to talk; Escape keeps the one there was. */
  protected onChoosingKey(event: KeyboardEvent): void {
    if (!this.choosingKey()) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.code && event.code !== 'Escape' && event.code !== 'Tab') this.call.setPushKey(event.code);
    this.choosingKey.set(false);
  }

  protected setSpeakAs(speakAs: VoiceSpeakAs): void {
    this.call.setSpeakAs(speakAs);
  }

  protected push(pushing: boolean): void {
    this.call.setPushing(pushing);
  }

  protected toggleSettings(): void {
    const open = !this.settingsOpen();
    this.settingsOpen.set(open);
    if (open) void this.refreshMicrophones();
  }

  protected chooseMicrophone(event: Event): void {
    void this.call.setMicrophoneSettings({ microphone: (event.target as HTMLSelectElement).value });
  }

  protected setCleaning(cleaning: Cleaning, event: Event): void {
    void this.call.setMicrophoneSettings({ [cleaning]: (event.target as HTMLInputElement).checked });
  }

  private async refreshMicrophones(): Promise<void> {
    this.microphones.set(await listMicrophones());
  }
}
