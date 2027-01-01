import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LEAST_SHIP } from '@axe/domain/map-editor/ship-making';
import { placeableModelIconUrl } from '@axe/domain/tabletop/placeable-models';
import { MapEditorShips } from '@axe/features/map-editor/editor/map-editor-ships';
import { TranslocoModule } from '@jsverse/transloco';

/** What the next ship is built with: a deck below the open one or not, and things set out aboard or not. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-ship-tool',
  templateUrl: './map-editor-ship-tool.component.html',
  host: { class: 'flex min-h-0 grow flex-col gap-2' },
  imports: [FormsModule, TranslocoModule],
})
export class MapEditorShipToolComponent {
  protected readonly ships = inject(MapEditorShips);
  protected readonly least = LEAST_SHIP;
  /** What is aboard, by what tells it: the helm, a mast, a gun and the hatch. */
  protected readonly pictures = ['prop_helm', 'prop_mastFurled', 'prop_cannon', 'prop_grating'].map(
    (model) => placeableModelIconUrl(model) ?? ''
  );
}
