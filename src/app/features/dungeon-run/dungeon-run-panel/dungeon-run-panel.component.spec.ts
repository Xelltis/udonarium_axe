import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { DungeonRunPanelComponent } from '@axe/features/dungeon-run/dungeon-run-panel/dungeon-run-panel.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';

describe('DungeonRunPanelComponent', () => {
  it('begins an adventure where the room is on none, and tells of the one it is on', async () => {
    const run = signal<DungeonRun | null>(null);
    TestBed.configureTestingModule({
      imports: [DungeonRunPanelComponent],
      providers: [
        ...TEST_PROVIDERS,
        ...provideTranslocoTesting(),
        { provide: AdventureRunService, useValue: { run, barred: signal(null), ended: signal(null) } },
      ],
    });
    const fixture = TestBed.createComponent(DungeonRunPanelComponent);
    const shows = () =>
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid]')?.getAttribute('data-testid');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(shows()).toBe('run-setup');
    expect(TestBed.inject(PanelService).title).toBe('ダンジョン探索');

    run.set(new DungeonRun());
    fixture.detectChanges();
    expect(shows()).toBe('run-status');

    run.set(null);
    fixture.detectChanges();
    expect(shows()).toBe('run-setup');
  });
});
