import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { VoiceCallService } from '@axe/application/voice/voice-call.service';
import { VoiceChoiceService } from '@axe/application/voice/voice-choice.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { presetVoice, writeVoiceEffect } from '@axe/domain/voice/voice-effect';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { VoiceChatChipComponent } from '@axe/features/voice/voice-chat-chip/voice-chat-chip.component';
import { VoicePanelPageService } from '@axe/features/voice/voice-panel-page.service';
import { installVoiceWords } from '@axe/features/voice/voice-words';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TranslocoService } from '@jsverse/transloco';

describe('VoiceChatChipComponent', () => {
  let fixture: ComponentFixture<VoiceChatChipComponent>;
  let phase: ReturnType<typeof signal<'out' | 'joining' | 'in'>>;
  let show: ReturnType<typeof vi.fn<RoomPanelService['show']>>;
  let stopWords: () => void;

  const root = () => fixture.nativeElement as HTMLElement;
  const chip = () => root().querySelector<HTMLButtonElement>('[data-testid="voice-chat-chip"]');

  function character(name: string, voiceEffect = ''): GameCharacter {
    const made = GameCharacter.create(name, 1, '');
    made.voiceEffect = voiceEffect;
    return made;
  }

  async function open(role: PeerRole = PeerRole.Player): Promise<void> {
    phase = signal<'out' | 'joining' | 'in'>('in');
    TestBed.configureTestingModule({
      imports: [VoiceChatChipComponent],
      providers: [...TEST_PROVIDERS, { provide: VoiceCallService, useValue: { phase } }],
    });
    const transloco = TestBed.inject(TranslocoService);
    transloco.setActiveLang('ja');
    stopWords = installVoiceWords(transloco);
    show = vi.fn<RoomPanelService['show']>();
    vi.spyOn(TestBed.inject(RoomPanelService), 'show').mockImplementation(show);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = role;
    fixture = TestBed.createComponent(VoiceChatChipComponent);
    fixture.componentRef.setInput('speaker', PeerCursor.myCursor.identifier);
    await fixture.whenStable();
  }

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) await Promise.resolve();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  afterEach(() => {
    stopWords?.();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    localStorage.removeItem(STORAGE_KEYS.voiceCall);
    vi.restoreAllMocks();
  });

  it('shows the voice going out in the call, in a box speaking as the reader themselves', async () => {
    await open();
    expect(chip()!.textContent!.trim()).toContain('そのまま');
    expect(chip()!.className).toContain('text-ui-muted');

    TestBed.inject(VoiceChoiceService).setOwnVoice(presetVoice('giant'));
    await settle();

    expect(chip()!.textContent!.trim()).toContain('巨人');
    expect(chip()!.className).toContain('text-ui-accent');
    expect(chip()!.getAttribute('aria-label')).toBe('今の声は巨人。押すと声の効果を開きます');
  });

  it('is not shown to a guest, who only listens', async () => {
    await open(PeerRole.Guest);

    expect(chip()).toBeNull();
  });

  it('is shown only while the reader is in the call', async () => {
    await open();
    phase.set('joining');
    await settle();
    expect(chip()).toBeNull();

    phase.set('in');
    await settle();
    expect(chip()).not.toBeNull();
  });

  it('shows the voice bound to the piece the chat speaks as, and nothing in a box speaking as another', async () => {
    await open();
    const knight = character('騎士', writeVoiceEffect(presetVoice('robot')));
    const thief = character('盗賊');
    TestBed.inject(ChatSpeakerService).set(knight.identifier);
    fixture.componentRef.setInput('speaker', knight.identifier);
    await settle();
    expect(chip()!.textContent!.trim()).toContain('ロボット');

    fixture.componentRef.setInput('speaker', thief.identifier);
    await settle();
    expect(chip()).toBeNull();

    fixture.componentRef.setInput('speaker', PeerCursor.myCursor.identifier);
    await settle();
    expect(chip()).toBeNull();
  });

  it('opens the call’s panel on what is done to the voice', async () => {
    await open();

    chip()!.click();

    expect(TestBed.inject(VoicePanelPageService).effectsOpen()).toBe(true);
    expect(show).toHaveBeenCalledWith('voiceCall');
  });

  it('shows its mark alone on a phone’s screen, the voice still read out', async () => {
    await open();
    TestBed.inject(VoiceChoiceService).setOwnVoice(presetVoice('fairy'));
    fixture.componentRef.setInput('compact', true);
    await settle();

    expect(root().querySelector('[data-testid="voice-chat-chip-label"]')).toBeNull();
    expect(chip()!.getAttribute('aria-label')).toContain('妖精');
  });
});
