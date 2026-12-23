import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureShopService } from '@axe/application/adventure/adventure-shop.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PanelService } from '@axe/application/ui/panel.service';
import { DungeonRunSetupComponent } from '@axe/features/dungeon-run/dungeon-run-setup/dungeon-run-setup.component';
import { DungeonRunStatusComponent } from '@axe/features/dungeon-run/dungeon-run-status/dungeon-run-status.component';
import { RunShopComponent } from '@axe/features/dungeon-run/run-shop/run-shop.component';

/**
 * Going down a dungeon: what one is begun from while the room is on none, and the one it is on after that, or the shop
 * its party has gone to.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'dungeon-run-panel',
  templateUrl: './dungeon-run-panel.component.html',
  imports: [DungeonRunSetupComponent, DungeonRunStatusComponent, RunShopComponent],
  host: { class: '@container block h-full' },
})
export class DungeonRunPanelComponent {
  protected readonly run = inject(AdventureRunService).run;
  /** The shop, open here from wherever it is gone to till it is left, or till this is closed or another adventure begins. */
  protected readonly shop = inject(AdventureShopService);

  constructor() {
    const panel = inject(PanelService);
    const title = inject(TRANSLATE_FN)('feature.dungeonRun.title');
    queueMicrotask(() => (panel.title = title));
    inject(DestroyRef).onDestroy(() => this.shop.leave());
  }
}
