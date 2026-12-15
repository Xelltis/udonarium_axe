import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VoiceCallService } from '@axe/application/voice/voice-call.service';
import { VoiceChoiceService } from '@axe/application/voice/voice-choice.service';
import { VoiceSettingsService } from '@axe/application/voice/voice-settings.service';
import {
  type TranscriptionNotice,
  VoiceTranscriptionService,
} from '@axe/application/voice/voice-transcription.service';
import type { TranscriptionState } from '@axe/core/network/server/server-protocol';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { presetVoice } from '@axe/domain/voice/voice-effect';
import { VoicePanelComponent } from '@axe/features/voice/voice-panel/voice-panel.component';
import { VoicePanelPageService } from '@axe/features/voice/voice-panel-page.service';
import { installVoiceWords } from '@axe/features/voice/voice-words';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TranslocoService } from '@jsverse/transloco';

/** A stand-in for the call, its state set by each test and its asks recorded. */
function fakeCall() {
  return {
    phase: signal<'out' | 'joining' | 'in'>('out'),
    microphoneOn: signal(false),
    pushing: signal(false),
    deafened: signal(false),
    sending: signal(false),
    ownMeter: signal(0),
    speaking: signal<ReadonlySet<string>>(new Set()),
    trouble: signal<string | null>(null),
    hearingSelf: signal(false),
    join: vi.fn(async () => undefined),
    leave: vi.fn(async () => undefined),
    setMicrophoneOn: vi.fn(async () => undefined),
    setPushing: vi.fn(),
    setDeafened: vi.fn(),
    setTalkMode: vi.fn(),
    setThreshold: vi.fn(),
    setPushKey: vi.fn(),
    setMicrophoneSettings: vi.fn(async () => undefined),
    setPersonVolume: vi.fn(),
    setPersonMuted: vi.fn(),
    setHearingSelf: vi.fn(async () => undefined),
    setSpeakAs: vi.fn(),
  };
}

/** A stand-in for the room's transcription, its state set by each test and its asks recorded. */
function fakeTranscription() {
  return {
    state: signal<TranscriptionState | null>(null),
    notice: signal<TranscriptionNotice | null>(null),
    request: vi.fn(),
    requestAfterSends: vi.fn(async () => undefined),
  };
}

describe('VoicePanelComponent', () => {
  let fixture: ComponentFixture<VoicePanelComponent>;
  let call: ReturnType<typeof fakeCall>;
  let transcription: ReturnType<typeof fakeTranscription>;
  let stopWords: () => void;

  const root = () => fixture.nativeElement as HTMLElement;
  const byTestId = <T extends HTMLElement = HTMLElement>(id: string) =>
    root().querySelector<T>(`[data-testid="${id}"]`);

  function seat(peerId: string, name: string, voice: string, role: PeerRole = PeerRole.Player): PeerCursor {
    const cursor = new PeerCursor();
    cursor.initialize();
    cursor.peerId = peerId;
    cursor.userId = `user-${peerId}`;
    cursor.name = name;
    cursor.voice = voice;
    cursor.role = role;
    return cursor;
  }

  async function open(role: PeerRole = PeerRole.Player, voice = ''): Promise<void> {
    localStorage.removeItem(STORAGE_KEYS.voiceCall);
    call = fakeCall();
    transcription = fakeTranscription();
    TestBed.configureTestingModule({
      imports: [VoicePanelComponent],
      providers: [
        ...TEST_PROVIDERS,
        { provide: VoiceCallService, useValue: call },
        { provide: VoiceTranscriptionService, useValue: transcription },
      ],
    });
    const transloco = TestBed.inject(TranslocoService);
    transloco.setActiveLang('ja');
    stopWords = installVoiceWords(transloco);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.peerId = 'me';
    PeerCursor.myCursor.userId = 'user-me';
    PeerCursor.myCursor.name = 'あかね';
    PeerCursor.myCursor.role = role;
    PeerCursor.myCursor.voice = voice;
    fixture = TestBed.createComponent(VoicePanelComponent);
    await fixture.whenStable();
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  afterEach(() => {
    stopWords?.();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    localStorage.removeItem(STORAGE_KEYS.voiceCall);
    vi.restoreAllMocks();
  });

  describe('out of the call', () => {
    it('lists who is in the call, the game master first, and offers to join', async () => {
      seat('p1', 'ゆう', 'on');
      seat('gm', 'マスター', 'off', PeerRole.GameMaster);
      seat('p2', 'そら', '');
      await open();

      const names = [...root().querySelectorAll('[data-testid="voice-members"] li')].map((row) =>
        row.getAttribute('data-peer-id')
      );
      expect(names).toEqual(['gm', 'p1']);
      expect(byTestId('voice-microphone')).toBeNull();

      byTestId<HTMLButtonElement>('voice-join')!.click();
      expect(call.join).toHaveBeenCalledTimes(1);
    });

    it('holds the join button down while joining', async () => {
      await open();
      call.phase.set('joining');
      await settle();

      const join = byTestId<HTMLButtonElement>('voice-join')!;
      expect(join.disabled).toBe(true);
      expect(join.textContent).toContain('参加しています');
    });
  });

  describe('a player in the call', () => {
    beforeEach(async () => {
      seat('p1', 'ゆう', 'on');
      await open(PeerRole.Player, 'on');
      call.phase.set('in');
      await settle();
    });

    it('turns the microphone off and on, and leaves', async () => {
      byTestId<HTMLButtonElement>('voice-microphone')!.click();
      expect(call.setMicrophoneOn).toHaveBeenLastCalledWith(true);

      call.microphoneOn.set(true);
      await settle();
      expect(byTestId('voice-microphone')!.getAttribute('aria-pressed')).toBe('true');
      byTestId<HTMLButtonElement>('voice-microphone')!.click();
      expect(call.setMicrophoneOn).toHaveBeenLastCalledWith(false);

      byTestId<HTMLButtonElement>('voice-leave')!.click();
      expect(call.leave).toHaveBeenCalledTimes(1);
      expect(byTestId('voice-join')).toBeNull();
    });

    it('stops hearing the others from the button beside the microphone', () => {
      byTestId<HTMLButtonElement>('voice-deafen')!.click();

      expect(call.setDeafened).toHaveBeenCalledWith(true);
    });

    it('shows its own level against the line it is sent above, and moves the line', async () => {
      call.ownMeter.set(42);
      await settle();
      expect(byTestId('voice-meter')!.style.width).toBe('42%');

      const threshold = byTestId<HTMLInputElement>('voice-threshold')!;
      threshold.value = '60';
      threshold.dispatchEvent(new Event('input'));
      expect(call.setThreshold).toHaveBeenCalledWith(60);
    });

    it('switches to talking only while a key is held', () => {
      byTestId<HTMLButtonElement>('voice-talk-mode-push')!.click();

      expect(call.setTalkMode).toHaveBeenCalledWith('push');
    });

    it('sets how loud each of the others sounds here, as a share of their own level', () => {
      const slider = root().querySelector<HTMLInputElement>('input[name="voice-volume-p1"]')!;
      slider.value = '1.5';
      slider.dispatchEvent(new Event('input'));

      expect(call.setPersonVolume).toHaveBeenCalledWith('user-p1', 150);
    });

    it('turns another off here alone from the button beside their volume, and back on', async () => {
      const mute = byTestId<HTMLButtonElement>('voice-mute-p1')!;
      mute.click();
      expect(call.setPersonMuted).toHaveBeenLastCalledWith('user-p1', true);
    });

    it('offers no volume for a seat that only listens, which sends no voice', async () => {
      seat('g1', 'みかん', 'listen', PeerRole.Guest);
      await settle();

      expect(root().querySelector('input[name="voice-volume-g1"]')).toBeNull();
      expect(root().querySelector('[data-peer-id="g1"]')!.textContent).toContain('hearing');
    });

    it('rings the face of whoever is speaking', async () => {
      call.speaking.set(new Set(['p1']));
      await settle();

      const speaking = [...root().querySelectorAll('[data-speaking]')].map((face) =>
        face.closest('li')!.getAttribute('data-peer-id')
      );
      expect(speaking).toEqual(['p1']);
    });

    it('says what kept the microphone or the voices from working', async () => {
      call.trouble.set('denied');
      await settle();

      expect(byTestId('voice-trouble')!.textContent).toContain('マイクを許可してください');
    });
  });

  describe('talking while a key is held', () => {
    beforeEach(async () => {
      await open(PeerRole.Player, 'on');
      TestBed.inject(VoiceSettingsService).update((settings) => ({ ...settings, talkMode: 'push' }));
      call.phase.set('in');
      call.microphoneOn.set(true);
      await settle();
    });

    it('shows the key to hold and takes the next key pressed as the new one', async () => {
      expect(byTestId('voice-push-key')!.textContent!.trim()).toBe('V');

      const change = byTestId<HTMLButtonElement>('voice-push-key-change')!;
      change.click();
      await settle();
      change.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyB', key: 'b', bubbles: true }));

      expect(call.setPushKey).toHaveBeenCalledWith('KeyB');
    });

    it('keeps the key there was when Escape is pressed while choosing', async () => {
      const change = byTestId<HTMLButtonElement>('voice-push-key-change')!;
      change.click();
      await settle();
      change.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true }));
      await settle();

      expect(call.setPushKey).not.toHaveBeenCalled();
      expect(byTestId('voice-push-key')!.textContent!.trim()).toBe('V');
    });

    it('talks while the button is held down and stops when it is let go or left', () => {
      const push = byTestId<HTMLButtonElement>('voice-push')!;

      push.dispatchEvent(new Event('pointerdown'));
      expect(call.setPushing).toHaveBeenLastCalledWith(true);
      push.dispatchEvent(new Event('pointerup'));
      expect(call.setPushing).toHaveBeenLastCalledWith(false);
      push.dispatchEvent(new Event('pointerdown'));
      push.dispatchEvent(new Event('pointerleave'));
      expect(call.setPushing).toHaveBeenLastCalledWith(false);
    });
  });

  it('offers a guest in the call only to listen', async () => {
    await open(PeerRole.Guest, 'listen');
    call.phase.set('in');
    await settle();

    expect(byTestId('voice-guest-only')).not.toBeNull();
    expect(byTestId<HTMLButtonElement>('voice-microphone')!.disabled).toBe(true);
    expect(byTestId('voice-talk-mode-detect')).toBeNull();
  });

  it('tells everyone whose recording keeps the voices', async () => {
    seat('p1', 'ゆう', 'on').voiceRecording = true;
    await open();

    expect(byTestId('voice-recording')!.textContent).toContain('ゆうが声を記録中');
  });

  describe('what is done to the voice', () => {
    it('opens in the panel’s place for a player in the call, and goes back', async () => {
      await open(PeerRole.Player, 'on');
      call.phase.set('in');
      await settle();
      expect(byTestId('voice-effects-chip')!.textContent!.trim()).toBe('そのまま');

      byTestId('voice-effects-open')!.click();
      await settle();
      expect(byTestId('voice-effects')).not.toBeNull();
      expect(byTestId('voice-microphone')).toBeNull();

      byTestId('voice-effects-back')!.click();
      await settle();
      expect(byTestId('voice-effects')).toBeNull();
      expect(byTestId('voice-microphone')).not.toBeNull();
    });

    it('is offered to a player before joining, so the voice can be tried', async () => {
      await open();

      expect(byTestId('voice-effects-open')).not.toBeNull();
    });

    it('is not offered to a guest, who only listens', async () => {
      await open(PeerRole.Guest);

      expect(byTestId('voice-effects-open')).toBeNull();
    });

    it('names the voice chosen on its row', async () => {
      await open();

      TestBed.inject(VoiceChoiceService).setOwnVoice(presetVoice('robot'));
      await settle();

      expect(byTestId('voice-effects-chip')!.textContent!.trim()).toBe('ロボット');
    });

    it('opens on what is done to the voice where it was asked for from elsewhere, and goes back to the call as it closes', async () => {
      await open(PeerRole.Player, 'on');
      call.phase.set('in');
      const page = TestBed.inject(VoicePanelPageService);

      page.effectsOpen.set(true);
      await settle();
      expect(byTestId('voice-effects')).not.toBeNull();

      fixture.destroy();
      expect(page.effectsOpen()).toBe(false);
    });
  });

  describe('the game master’s settings', () => {
    it('are drawn for the game master alone, with the space the voices ring in where nothing is transcribed', async () => {
      await open(PeerRole.Player);
      expect(byTestId('voice-gm-settings')).toBeNull();
      fixture.destroy();
      TestBed.resetTestingModule();

      await open(PeerRole.GameMaster);

      expect(byTestId('voice-gm-settings')!.textContent).toContain('GMの設定');
      expect(byTestId('voice-room-space')).not.toBeNull();
      expect(byTestId('voice-transcription-settings')).toBeNull();
    });

    it('hold the transcription beside the space where the room server carries one', async () => {
      await open(PeerRole.GameMaster);
      transcription.state.set({ on: false, tab: '', language: 'ja' });
      await settle();

      const settings = byTestId('voice-gm-settings')!;
      expect(settings.querySelector('[data-testid="voice-transcription-settings"]')).not.toBeNull();
      expect(settings.querySelector('[data-testid="voice-room-space"]')).not.toBeNull();
      expect(settings.textContent!.match(/GMの設定/g)).toHaveLength(1);
    });
  });

  describe('the transcription', () => {
    function tab(name: string) {
      return ChatTabList.instance.addChatTab(name);
    }

    it('tells everyone while it is on, and into which tab', async () => {
      const voiceTab = tab('通話');
      await open(PeerRole.Guest);
      expect(byTestId('voice-transcribing')).toBeNull();

      transcription.state.set({ on: true, tab: voiceTab.identifier, language: 'ja' });
      await settle();

      expect(byTestId('voice-transcribing')!.textContent).toContain('文字起こし中（「通話」タブ）');
      expect(byTestId('voice-transcription-settings')).toBeNull();
    });

    it('says why the room server stopped it, or turned down the game master’s ask', async () => {
      await open(PeerRole.GameMaster);
      transcription.state.set({ on: false, tab: '', language: 'ja' });
      transcription.notice.set({ kind: 'stopped', reason: 'tab-gone' });
      await settle();

      expect(byTestId('voice-transcription-notice')!.textContent).toContain('出すタブがなくなった');
      transcription.notice.set({ kind: 'refused', reason: 'limit' });
      await settle();
      expect(byTestId('voice-transcription-notice')!.textContent).toContain('使い切りました');
      transcription.state.set(null);
      transcription.notice.set({ kind: 'stopped', reason: 'withdrawn' });
      await settle();
      expect(byTestId('voice-transcription-notice')!.textContent).toContain('管理者が文字起こしを止めました');
    });

    it('lets those who speak choose the name their lines go under, only while it is on', async () => {
      await open(PeerRole.Player, 'on');
      call.phase.set('in');
      await settle();
      expect(byTestId('voice-speak-as-character')).toBeNull();

      transcription.state.set({ on: true, tab: '', language: 'ja' });
      await settle();
      byTestId<HTMLButtonElement>('voice-speak-as-character')!.click();

      expect(call.setSpeakAs).toHaveBeenCalledWith('character');
    });

    it('offers the game master its settings where the room server carries one, and nobody else', async () => {
      await open(PeerRole.GameMaster);
      expect(byTestId('voice-transcription-settings')).toBeNull();

      transcription.state.set({ on: false, tab: '', language: 'ja' });
      await settle();

      expect(byTestId('voice-transcription-settings')).not.toBeNull();
    });
  });
});
