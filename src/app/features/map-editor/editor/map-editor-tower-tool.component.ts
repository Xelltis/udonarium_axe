import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TOWER_REACH } from '@axe/domain/map-editor/tower-hull';
import { TOWER_LEVELS } from '@axe/domain/map-editor/tower-making';
import { placeableModelIconUrl } from '@axe/domain/tabletop/placeable-models';
import { MapEditorTowers } from '@axe/features/map-editor/editor/map-editor-towers';
import { TranslocoModule } from '@jsverse/transloco';

/** What the next tower is built with: how many floors, and things set out on them or not. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-tower-tool',
  templateUrl: './map-editor-tower-tool.component.html',
  host: { class: 'flex min-h-0 grow flex-col gap-2' },
  imports: [FormsModule, TranslocoModule],
})
export class MapEditorTowerToolComponent {
  protected readonly towers = inject(MapEditorTowers);
  protected readonly reach = TOWER_REACH;
  /** How many floors one may have. */
  protected readonly counts = Array.from(
    { length: TOWER_LEVELS.most - TOWER_LEVELS.least + 1 },
    (_, at) => TOWER_LEVELS.least + at
  );
  /** What is in it, by what tells it: its wall, its stair, its books and its telescope. */
  protected readonly pictures = ['tower_wall', 'prop_spiralStair', 'prop_ladderShelf', 'prop_greatTelescope'].map(
    (model) => placeableModelIconUrl(model) ?? ''
  );
}
