import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReplayArchiveVoicesService } from '@axe/application/replay/replay-archive-voices';
import { ReplayArchiveVoicesComponent } from '@axe/features/voice/replay-archive-voices/replay-archive-voices.component';
import { installVoiceWords } from '@axe/features/voice/voice-words';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TranslocoService } from '@jsverse/transloco';

describe('ReplayArchiveVoicesComponent', () => {
  let fixture: ComponentFixture<ReplayArchiveVoicesComponent>;
  let stopWords: () => void;

  const root = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    const transloco = TestBed.inject(TranslocoService);
    transloco.setActiveLang('ja');
    stopWords = installVoiceWords(transloco);
    fixture = TestBed.createComponent(ReplayArchiveVoicesComponent);
    await fixture.whenStable();
  });

  afterEach(() => {
    stopWords();
  });

  it('puts the voices into an archive at first, saying how large they come to', () => {
    expect(root().querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(true);
    expect(root().textContent).toContain('通話の声を入れる');
    expect(root().textContent).toContain('声は1人1時間でおよそ14MBです。');
  });

  it('leaves the voices out once unticked, and in again', async () => {
    const included = TestBed.inject(ReplayArchiveVoicesService).included;
    const box = root().querySelector<HTMLInputElement>('input[type="checkbox"]')!;

    box.click();
    await fixture.whenStable();
    expect(included()).toBe(false);
    expect(box.checked).toBe(false);

    box.click();
    await fixture.whenStable();
    expect(included()).toBe(true);
  });
});
