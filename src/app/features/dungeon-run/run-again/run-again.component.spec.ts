import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdventureBeginService } from '@axe/application/adventure/adventure-begin.service';
import { AdventureRunService, type LeadBar } from '@axe/application/adventure/adventure-run.service';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { RunAgainComponent } from '@axe/features/dungeon-run/run-again/run-again.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';

describe('RunAgainComponent', () => {
  let fixture: ComponentFixture<RunAgainComponent>;
  let run: DungeonRun;
  const barred = signal<LeadBar | null>(null);
  const beginAgain = vi.fn<AdventureBeginService['beginAgain']>();
  const end = vi.fn<AdventureBeginService['end']>();

  beforeEach(async () => {
    barred.set(null);
    beginAgain.mockReset();
    end.mockReset();
    run = new DungeonRun();
    run.seed = 42;
    run.floor = 3;
    run.began = JSON.stringify({ zone: 'cathedral', floor: 2, heroes: [], own: [] });
    TestBed.configureTestingModule({
      imports: [RunAgainComponent],
      providers: [
        ...TEST_PROVIDERS,
        ...provideTranslocoTesting(),
        { provide: AdventureRunService, useValue: { run: signal(run), barred } },
        { provide: AdventureBeginService, useValue: { beginAgain, end } },
      ],
    });
    fixture = TestBed.createComponent(RunAgainComponent);
    await settled();
  });

  async function settled(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const found = (id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
  const said = (id: string) => found(id)?.textContent?.replace(/\s+/g, ' ').trim();

  it('begins the same dungeon again by its seed, and another by any other', async () => {
    beginAgain.mockResolvedValue(run);
    expect(said('run-again')).toContain('大聖堂 地下2階から始めます');
    found('run-again-same')!.click();
    await settled();
    expect(beginAgain.mock.calls[0].slice(0, 2)).toEqual([run, 42]);
    found('run-again-other')!.click();
    await settled();
    const seed = beginAgain.mock.calls[1][1];
    expect(Number.isInteger(seed) && seed !== 42).toBe(true);
  });

  it('tells how the building gets on, and takes no second word meanwhile', async () => {
    let done!: () => void;
    beginAgain.mockImplementation((_, __, onProgress) => {
      onProgress!(0.375);
      return new Promise((resolve) => (done = () => resolve(run)));
    });
    found('run-again-same')!.click();
    await settled();
    expect(said('run-again-building')).toContain('38');
    const buttons = ['run-again-same', 'run-again-other', 'run-again-leave'].map(found);
    expect(buttons.map((one) => one!.disabled)).toEqual([true, true, true]);
    done();
    await settled();
    expect([found('run-again-building'), buttons[0]!.disabled]).toEqual([null, false]);
  });

  it('says so where it cannot be built, and may be asked again', async () => {
    beginAgain.mockRejectedValueOnce(new Error('too much')).mockResolvedValue(run);
    found('run-again-same')!.click();
    await settled();
    expect(found('run-again-failed')).not.toBeNull();
    found('run-again-same')!.click();
    await settled();
    expect([beginAgain.mock.calls.length, found('run-again-failed')]).toEqual([2, null]);
  });

  it('leaves it for good, and is no one else’s to decide', async () => {
    found('run-again-leave')!.click();
    expect(end.mock.calls).toEqual([[run]]);
    barred.set('master');
    await settled();
    expect([found('run-again'), said('run-again-waiting')]).toEqual([null, '次を決めるのは、部屋のGMです']);
  });
});
