import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReplayVideoVoicesService } from '@axe/application/replay/replay-video-voices';
import { ReplayVoiceLibraryService } from '@axe/application/voice/replay-voice-library.service';
import type { ReplayVoicePiece } from '@axe/core/voice/replay-voice-store';
import { ReplayVideoVoicesComponent } from '@axe/features/voice/replay-video-voices/replay-video-voices.component';
import { installVoiceWords } from '@axe/features/voice/voice-words';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TranslocoService } from '@jsverse/transloco';

function piece(id: number, userId: string, name: string, startedAt: number, endedAt: number): ReplayVoicePiece {
  return { id, recordingId: 7, userId, name, startedAt, endedAt, space: '', type: 'audio/webm', byteSize: 1 };
}

describe('ReplayVideoVoicesComponent', () => {
  let fixture: ComponentFixture<ReplayVideoVoicesComponent>;
  let stopWords: () => void;
  let held: Record<number, ReplayVoicePiece[]>;

  const root = () => fixture.nativeElement as HTMLElement;
  const byTestId = <T extends HTMLElement = HTMLElement>(id: string) =>
    root().querySelector<T>(`[data-testid="${id}"]`);
  const chosen = () => TestBed.inject(ReplayVideoVoicesService).chosen();

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }

  async function open(recordingId: number, recorded: boolean): Promise<void> {
    fixture = TestBed.createComponent(ReplayVideoVoicesComponent);
    fixture.componentRef.setInput('recordingId', recordingId);
    fixture.componentRef.setInput('recorded', recorded);
    await settle();
  }

  beforeEach(() => {
    held = {
      7: [
        piece(1, 'gm', 'GM', 1_000, 2_000),
        piece(2, 'cat', 'ねこ', 3_000, 5_000),
        piece(3, 'gm', 'GM', 9_000, 9_500),
      ],
    };
    const library = {
      pieces: async (id: number) => held[id] ?? [],
      read: async () => null,
    };
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: ReplayVoiceLibraryService, useValue: library }],
    });
    const transloco = TestBed.inject(TranslocoService);
    transloco.setActiveLang('ja');
    stopWords = installVoiceWords(transloco);
  });

  afterEach(() => {
    stopWords();
  });

  it('draws nothing and puts no voice in for a recording without voices', async () => {
    await open(8, true);

    expect(byTestId('replay-video-voices')).toBeNull();
    expect(chosen()).toBeNull();
  });

  it('puts everyone heard in at the day’s own pace, at first', async () => {
    await open(7, true);

    expect(byTestId('replay-video-voices')!.textContent).toContain('通話の声を入れる');
    expect(byTestId<HTMLInputElement>('replay-video-voices-include')!.checked).toBe(true);
    const names = [...root().querySelectorAll('label span')].map((name) => name.textContent?.trim());
    expect(names).toEqual(['GM', 'ねこ']);
    expect(chosen()?.recordingId).toBe(7);
    expect(chosen()?.heardMsOf(0, 10_000)).toBe(1_000 + 1_000 + 1_000 + 2_000 + 4_000 + 500);
  });

  it('leaves out a person unticked, and every voice once the voices are left out', async () => {
    await open(7, true);

    byTestId<HTMLInputElement>('replay-video-voice-gm')!.click();
    await settle();
    expect(chosen()?.heardMsOf(0, 10_000)).toBe(3_000 + 2_000);

    byTestId<HTMLInputElement>('replay-video-voices-include')!.click();
    await settle();
    expect(chosen()).toBeNull();
    expect(byTestId('replay-video-voice-cat')).toBeNull();
  });

  it('cannot put the voices in at the reading pace, and says why', async () => {
    await open(7, false);

    const include = byTestId<HTMLInputElement>('replay-video-voices-include')!;
    expect(include.disabled).toBe(true);
    expect(include.checked).toBe(false);
    expect(root().textContent).toContain('声は当日の時刻に置くので、「当日と同じ間」のときだけ入れられます。');
    expect(chosen()).toBeNull();
  });

  it('puts no voice in once it is no longer drawn', async () => {
    await open(7, true);
    expect(chosen()).not.toBeNull();

    fixture.destroy();
    expect(chosen()).toBeNull();
  });
});
