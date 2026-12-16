import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  type TranscriptionNotice,
  VoiceTranscriptionService,
} from '@axe/application/voice/voice-transcription.service';
import type { TranscriptionState } from '@axe/core/network/server/server-protocol';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import {
  NEW_TRANSCRIPTION_TAB,
  VoiceTranscriptionSettingsComponent,
} from '@axe/features/voice/voice-transcription/voice-transcription-settings.component';
import { installVoiceWords } from '@axe/features/voice/voice-words';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TranslocoService } from '@jsverse/transloco';

describe('VoiceTranscriptionSettingsComponent', () => {
  let fixture: ComponentFixture<VoiceTranscriptionSettingsComponent>;
  let stopWords: () => void;
  const state = signal<TranscriptionState | null>(null);
  const notice = signal<TranscriptionNotice | null>(null);
  const request = vi.fn();
  const requestAfterSends = vi.fn(async () => undefined);

  const root = () => fixture.nativeElement as HTMLElement;
  const byTestId = <T extends HTMLElement = HTMLElement>(id: string) =>
    root().querySelector<T>(`[data-testid="${id}"]`);

  async function open(role: PeerRole = PeerRole.GameMaster): Promise<void> {
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = role;
    fixture = TestBed.createComponent(VoiceTranscriptionSettingsComponent);
    await fixture.whenStable();
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function choose(id: string, value: string): void {
    const select = byTestId<HTMLSelectElement>(id)!;
    select.value = value;
    select.dispatchEvent(new Event('change'));
  }

  beforeEach(() => {
    state.set({ on: false, tab: '', language: 'ja' });
    notice.set(null);
    request.mockClear();
    requestAfterSends.mockClear();
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: VoiceTranscriptionService, useValue: { state, notice, request, requestAfterSends } },
      ],
    });
    const transloco = TestBed.inject(TranslocoService);
    transloco.setActiveLang('ja');
    stopWords = installVoiceWords(transloco);
  });

  afterEach(() => {
    stopWords();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('is drawn for the game master alone, where the room server carries a transcription', async () => {
    await open(PeerRole.Player);
    expect(byTestId('voice-transcription-settings')).toBeNull();
    fixture.destroy();

    state.set(null);
    await open();
    expect(byTestId('voice-transcription-settings')).toBeNull();

    state.set({ on: false, tab: '', language: 'ja' });
    await settle();
    expect(byTestId('voice-transcription-settings')).not.toBeNull();
  });

  it('turns it on in the voice call’s tab where the room has one, and off', async () => {
    ChatTabList.instance.addChatTab('メインタブ');
    const voiceTab = ChatTabList.instance.addChatTab('通話');
    await open();

    byTestId<HTMLButtonElement>('voice-transcription-toggle')!.click();
    expect(request).toHaveBeenCalledWith(true, voiceTab.identifier, 'ja');

    state.set({ on: true, tab: voiceTab.identifier, language: 'ja' });
    await settle();
    expect(byTestId('voice-transcription-toggle')!.getAttribute('aria-checked')).toBe('true');
    byTestId<HTMLButtonElement>('voice-transcription-toggle')!.click();
    expect(request).toHaveBeenLastCalledWith(false);
  });

  it('makes the voice call’s tab where there is none, and asks once it has gone out', async () => {
    ChatTabList.instance.addChatTab('メインタブ');
    await open();
    expect(byTestId<HTMLSelectElement>('voice-transcription-tab')!.value).toBe(NEW_TRANSCRIPTION_TAB);

    byTestId<HTMLButtonElement>('voice-transcription-toggle')!.click();
    await settle();

    const made = ChatTabList.instance.chatTabs.find((tab) => tab.name === '通話');
    expect(made).toBeInstanceOf(ChatTab);
    expect(requestAfterSends).toHaveBeenCalledWith(true, made!.identifier, 'ja');
    expect(request).not.toHaveBeenCalled();
  });

  it('starts from the tab it went in before, and asks at once for another tab or language while on', async () => {
    const main = ChatTabList.instance.addChatTab('メインタブ');
    const other = ChatTabList.instance.addChatTab('雑談');
    state.set({ on: true, tab: main.identifier, language: 'ja' });
    await open();
    expect(byTestId<HTMLSelectElement>('voice-transcription-tab')!.value).toBe(main.identifier);

    choose('voice-transcription-tab', other.identifier);
    expect(request).toHaveBeenLastCalledWith(true, other.identifier, 'ja');
    choose('voice-transcription-language', 'en');
    expect(request).toHaveBeenLastCalledWith(true, other.identifier, 'en');
  });

  it('keeps a language chosen while off for when it is turned on', async () => {
    const main = ChatTabList.instance.addChatTab('通話');
    await open();

    choose('voice-transcription-language', 'ko');
    expect(request).not.toHaveBeenCalled();
    byTestId<HTMLButtonElement>('voice-transcription-toggle')!.click();

    expect(request).toHaveBeenCalledWith(true, main.identifier, 'ko');
  });
});
