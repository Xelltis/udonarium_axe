import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { VoiceTranscriptionService } from '@axe/application/voice/voice-transcription.service';
import type { TranscriptionState } from '@axe/core/network/server/server-protocol';
import { VoiceTabMarkComponent } from '@axe/features/voice/voice-tab-mark/voice-tab-mark.component';
import { installVoiceWords } from '@axe/features/voice/voice-words';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TranslocoService } from '@jsverse/transloco';

describe('VoiceTabMarkComponent', () => {
  it('marks the tab the transcription goes in while it is on, and no other', async () => {
    const state = signal<TranscriptionState | null>({ on: true, tab: 'voice-tab', language: 'ja' });
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: VoiceTranscriptionService, useValue: { state } }],
    });
    const transloco = TestBed.inject(TranslocoService);
    transloco.setActiveLang('ja');
    const stopWords = installVoiceWords(transloco);
    const marked = TestBed.createComponent(VoiceTabMarkComponent);
    marked.componentRef.setInput('tab', 'voice-tab');
    const other = TestBed.createComponent(VoiceTabMarkComponent);
    other.componentRef.setInput('tab', 'main-tab');
    await marked.whenStable();
    await other.whenStable();
    const mark = (fixture: typeof marked) =>
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="voice-tab-mark"]');

    expect(mark(marked)!.getAttribute('title')).toBe('文字起こし中');
    expect(mark(other)).toBeNull();

    state.set({ on: false, tab: 'voice-tab', language: 'ja' });
    await marked.whenStable();
    expect(mark(marked)).toBeNull();
    stopWords();
  });
});
