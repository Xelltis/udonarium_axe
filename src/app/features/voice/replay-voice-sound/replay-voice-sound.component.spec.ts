import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PersonalVolumeService } from '@axe/application/media/personal-volume.service';
import { ReplayVoicePlayerService } from '@axe/application/voice/replay-voice-player.service';
import { DEFAULT_REPLAY_VOICE_MIX, type ReplayVoiceMix } from '@axe/domain/voice/replay-voice-mix';
import type { ReplayVoiceSpeaker } from '@axe/domain/voice/replay-voice-plan';
import { withVoicePerson } from '@axe/domain/voice/voice-settings';
import { ReplayVoiceSoundComponent } from '@axe/features/voice/replay-voice-sound/replay-voice-sound.component';
import { installVoiceWords } from '@axe/features/voice/voice-words';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TranslocoService } from '@jsverse/transloco';

describe('ReplayVoiceSoundComponent', () => {
  let fixture: ComponentFixture<ReplayVoiceSoundComponent>;
  let stopWords: () => void;
  let speakers: ReturnType<typeof signal<readonly ReplayVoiceSpeaker[]>>;
  let mix: ReturnType<typeof signal<ReplayVoiceMix>>;
  let volumes: ReturnType<typeof signal<Record<string, number>>>;

  const root = () => fixture.nativeElement as HTMLElement;
  const byTestId = <T extends HTMLElement = HTMLElement>(id: string) =>
    root().querySelector<T>(`[data-testid="${id}"]`);

  async function open(): Promise<void> {
    fixture = TestBed.createComponent(ReplayVoiceSoundComponent);
    await fixture.whenStable();
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function slide(input: HTMLInputElement, value: number): void {
    input.value = String(value);
    input.dispatchEvent(new Event('input'));
  }

  beforeEach(() => {
    speakers = signal<readonly ReplayVoiceSpeaker[]>([]);
    mix = signal<ReplayVoiceMix>(DEFAULT_REPLAY_VOICE_MIX);
    volumes = signal<Record<string, number>>({ bgm: 0.5, background: 0.25, se: 0.75 });
    const player = {
      speakers,
      mix,
      setLevel: (level: number) => mix.set({ ...mix(), level }),
      setPersonVolume: (userId: string, volume: number) => mix.set(withVoicePerson(mix(), userId, { volume })),
      setPersonMuted: (userId: string, muted: boolean) => mix.set(withVoicePerson(mix(), userId, { muted })),
    };
    const personal = {
      get: (kind: string) => volumes()[kind] ?? 1,
      set: (kind: string, volume: number) => volumes.set({ ...volumes(), [kind]: volume }),
    };
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: ReplayVoicePlayerService, useValue: player },
        { provide: PersonalVolumeService, useValue: personal },
      ],
    });
    const transloco = TestBed.inject(TranslocoService);
    transloco.setActiveLang('ja');
    stopWords = installVoiceWords(transloco);
  });

  afterEach(() => {
    stopWords();
  });

  it('is drawn only for a recording that holds the voices of its call', async () => {
    await open();
    expect(byTestId('replay-voice-sound')).toBeNull();

    speakers.set([{ userId: 'cat', name: 'ねこ', heardMs: 1_000 }]);
    await settle();
    expect(byTestId('replay-voice-sound')?.textContent).toContain('再生の音');
  });

  it('opens on the music, the sound effects and the call’s voices, then each person heard', async () => {
    speakers.set([
      { userId: 'cat', name: 'ねこ', heardMs: 1_000 },
      { userId: 'fox', name: 'きつね', heardMs: 500 },
    ]);
    await open();
    expect(byTestId('replay-sound-music')).toBeNull();

    byTestId('replay-voice-sound-toggle')!.click();
    await settle();

    expect(byTestId('replay-voice-sound-toggle')!.getAttribute('aria-expanded')).toBe('true');
    const labels = [...root().querySelectorAll('label span')].map((label) => label.textContent?.trim());
    expect(labels).toEqual(['BGM・環境音', '効果音', '通話の声']);
    expect(byTestId<HTMLInputElement>('replay-sound-music')!.value).toBe('0.5');
    expect(byTestId<HTMLInputElement>('replay-sound-effects')!.value).toBe('0.75');
    expect(byTestId<HTMLInputElement>('replay-sound-voices')!.value).toBe('1');
    const people = [...root().querySelectorAll('li span')].map((name) => name.textContent?.trim());
    expect(people).toEqual(['ねこ', 'きつね']);
    expect(root().textContent).toContain('通話の声は、盤面で再生しているあいだ鳴ります。');
  });

  it('sets the music and the room’s background together, the sound effects and the voices apart', async () => {
    speakers.set([{ userId: 'cat', name: 'ねこ', heardMs: 1_000 }]);
    await open();
    byTestId('replay-voice-sound-toggle')!.click();
    await settle();

    slide(byTestId<HTMLInputElement>('replay-sound-music')!, 0.3);
    slide(byTestId<HTMLInputElement>('replay-sound-effects')!, 0.2);
    slide(byTestId<HTMLInputElement>('replay-sound-voices')!, 0.4);
    await settle();

    expect(volumes()).toEqual({ bgm: 0.3, background: 0.3, se: 0.2 });
    expect(mix().level).toBeCloseTo(40);
  });

  it('turns one person down, and mutes and unmutes them, for this reader alone', async () => {
    speakers.set([{ userId: 'cat', name: 'ねこ', heardMs: 1_000 }]);
    await open();
    byTestId('replay-voice-sound-toggle')!.click();
    await settle();

    slide(root().querySelector<HTMLInputElement>('input[name="replay-voice-volume-cat"]')!, 0.5);
    const mute = byTestId('replay-voice-mute-cat')!;
    mute.click();
    await settle();

    expect(mix().people['cat']).toEqual({ volume: 50, muted: true });
    expect(mute.getAttribute('aria-pressed')).toBe('true');
    expect(mute.getAttribute('aria-label')).toBe('ねこの消音を解く');

    mute.click();
    await settle();
    expect(mix().people['cat']?.muted).toBe(false);
  });
});
