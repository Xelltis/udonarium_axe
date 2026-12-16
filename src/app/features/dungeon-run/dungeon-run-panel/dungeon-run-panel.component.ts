import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PanelService } from '@axe/application/ui/panel.service';
import { DungeonRunSetupComponent } from '@axe/features/dungeon-run/dungeon-run-setup/dungeon-run-setup.component';
import { DungeonRunStatusComponent } from '@axe/features/dungeon-run/dungeon-run-status/dungeon-run-status.component';

/** Going down a dungeon: what one is begun from while the room is on none, and the one it is on after that. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'dungeon-run-panel',
  templateUrl: './dungeon-run-panel.component.html',
  imports: [DungeonRunSetupComponent, DungeonRunStatusComponent],
  host: { class: '@container block h-full' },
})
export class DungeonRunPanelComponent {
  protected readonly run = inject(AdventureRunService).run;

  constructor() {
    const panel = inject(PanelService);
    const title = inject(TRANSLATE_FN)('feature.dungeonRun.title');
    queueMicrotask(() => (panel.title = title));
  }
}
