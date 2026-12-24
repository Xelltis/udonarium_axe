import { type Signal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureShopService } from '@axe/application/adventure/adventure-shop.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { DungeonRunPanelComponent } from '@axe/features/dungeon-run/dungeon-run-panel/dungeon-run-panel.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';

describe('DungeonRunPanelComponent', () => {
  function configure(run: Signal<DungeonRun | null>): void {
    TestBed.configureTestingModule({
      imports: [DungeonRunPanelComponent],
      providers: [
        ...TEST_PROVIDERS,
        ...provideTranslocoTesting(),
        { provide: AdventureRunService, useValue: { run, barred: signal(null), ended: signal(null) } },
      ],
    });
  }

  it('begins an adventure where the room is on none, and tells of the one it is on', async () => {
    const run = signal<DungeonRun | null>(null);
    configure(run);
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

    const shop = TestBed.inject(AdventureShopService);
    shop.enter();
    fixture.detectChanges();
    expect(shows()).toBe('run-shop');
    run.set(new DungeonRun());
    fixture.detectChanges();
    expect(shows()).toBe('run-status');

    run.set(null);
    fixture.detectChanges();
    expect(shows()).toBe('run-setup');
  });

  it('has left the shop as it is closed', async () => {
    const run = signal<DungeonRun | null>(new DungeonRun());
    configure(run);
    const shop = TestBed.inject(AdventureShopService);
    shop.enter();
    const fixture = TestBed.createComponent(DungeonRunPanelComponent);
    fixture.detectChanges();
    expect(shop.isIn()).toBe(true);
    fixture.destroy();
    expect(shop.isIn()).toBe(false);
  });
});
