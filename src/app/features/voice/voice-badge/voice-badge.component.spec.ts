import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { VoiceCallService } from '@axe/application/voice/voice-call.service';
import { VoiceTranscriptionService } from '@axe/application/voice/voice-transcription.service';
import type { TranscriptionState } from '@axe/core/network/server/server-protocol';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { VoiceBadgeComponent } from '@axe/features/voice/voice-badge/voice-badge.component';
import { installVoiceWords } from '@axe/features/voice/voice-words';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TranslocoService } from '@jsverse/transloco';

describe('VoiceBadgeComponent', () => {
  let fixture: ComponentFixture<VoiceBadgeComponent>;
  let stopWords: () => void;
  const phase = signal<'out' | 'joining' | 'in'>('out');
  const speaking = signal<ReadonlySet<string>>(new Set());
  const returnable = signal(false);
  const join = vi.fn(async () => undefined);
  const transcription = signal<TranscriptionState | null>(null);
  const carriesVoice = signal(true);

  const badge = () =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="voice-badge"]')!;

  function seat(peerId: string, name: string, voice = 'on'): PeerCursor {
    const cursor = new PeerCursor();
    cursor.peerId = peerId;
    cursor.name = name;
    cursor.voice = voice;
    cursor.initialize();
    return cursor;
  }

  async function open(): Promise<void> {
    fixture = TestBed.createComponent(VoiceBadgeComponent);
    await fixture.whenStable();
  }

  beforeEach(() => {
    phase.set('out');
    speaking.set(new Set());
    returnable.set(false);
    join.mockClear();
    transcription.set(null);
    carriesVoice.set(true);
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: VoiceCallService, useValue: { phase, speaking, returnable, join } },
        { provide: VoiceTranscriptionService, useValue: { state: transcription } },
        { provide: ServerFeaturesService, useValue: { carriesVoice } },
      ],
    });
    const transloco = TestBed.inject(TranslocoService);
    transloco.setActiveLang('ja');
    stopWords = installVoiceWords(transloco);
    PeerCursor.createMyCursor();
  });

  afterEach(() => {
    stopWords();
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('says “通話” while nobody is in the call', async () => {
    await open();

    expect(badge().textContent).toContain('通話');
    expect(badge().querySelector('voice-face')).toBeNull();
  });

  it('draws nothing while the room carries no call, and comes back as it is let back', async () => {
    carriesVoice.set(false);
    await open();
    expect(badge()).toBeNull();
    expect((fixture.nativeElement as HTMLElement).childElementCount).toBe(0);

    carriesVoice.set(true);
    await fixture.whenStable();

    expect(badge().textContent).toContain('通話');
  });

  it('tells everyone while the room server transcribes the call', async () => {
    await open();
    expect(badge().querySelector('[data-testid="voice-badge-transcribing"]')).toBeNull();

    transcription.set({ on: true, tab: 'voice-tab', language: 'ja' });
    await fixture.whenStable();

    expect(badge().querySelector('[data-testid="voice-badge-transcribing"]')!.getAttribute('title')).toBe(
      '文字起こし中'
    );
    transcription.set({ on: false, tab: 'voice-tab', language: 'ja' });
    await fixture.whenStable();
    expect(badge().querySelector('[data-testid="voice-badge-transcribing"]')).toBeNull();
  });

  it('counts who is in the call and shows four faces, the rest counted after them', async () => {
    for (const name of ['あ', 'い', 'う', 'え', 'お', 'か']) seat(`p-${name}`, name);
    await open();

    expect(badge().textContent).toContain('通話中 6人');
    expect(badge().querySelectorAll('voice-face')).toHaveLength(4);
    expect(badge().textContent).toContain('+2');
  });

  it('rings the face of whoever is speaking', async () => {
    seat('p1', 'ねこ');
    seat('p2', 'たぬき');
    await open();

    speaking.set(new Set(['p2']));
    await fixture.whenStable();

    expect([...badge().querySelectorAll('[data-speaking]')].map((face) => face.textContent!.trim())).toEqual(['た']);
  });

  it('tells everyone whose recording keeps the voices, edged in red', async () => {
    seat('gm', 'GM').voiceRecording = true;
    await open();

    expect(badge().querySelector('[data-testid="voice-badge-recording"]')!.textContent).toContain('GMが声を記録中');
    expect(badge().classList).toContain('border-ui-danger');
    expect(badge().textContent).toContain('1人');
  });

  it('opens the voice call’s panel as it is pressed', async () => {
    const press = vi.spyOn(TestBed.inject(RoomPanelService), 'press').mockImplementation(() => undefined);
    await open();

    badge().click();

    expect(press).toHaveBeenCalledWith('voiceCall');
    expect(join).not.toHaveBeenCalled();
  });

  it('offers the call back after the page is loaded again, with the faces of those still in it', async () => {
    seat('p1', 'ねこ');
    returnable.set(true);
    await open();

    expect(badge().querySelector('[data-testid="voice-badge-return"]')!.textContent).toContain('通話に戻る');
    expect(badge().getAttribute('aria-label')).toBe('読み込み直す前に入っていた通話に戻る');
    expect(badge().querySelectorAll('voice-face')).toHaveLength(1);
    expect(badge().textContent).not.toContain('通話中');
  });

  it('joins the call and shows its panel as it is pressed while offering the call back', async () => {
    const panels = TestBed.inject(RoomPanelService);
    const show = vi.spyOn(panels, 'show').mockImplementation(() => undefined);
    const press = vi.spyOn(panels, 'press').mockImplementation(() => undefined);
    returnable.set(true);
    await open();

    badge().click();

    expect(join).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('voiceCall');
    expect(press).not.toHaveBeenCalled();
  });
});
