import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PYRAMID_TIERS } from '@axe/domain/map-editor/pyramid-making';
import { placeableModelIconUrl } from '@axe/domain/tabletop/placeable-models';
import { MapEditorPyramids } from '@axe/features/map-editor/editor/map-editor-pyramids';
import { TranslocoModule } from '@jsverse/transloco';

/** What the next pyramid is built as: of how many steps, and with a shrine on it or none. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-pyramid-tool',
  templateUrl: './map-editor-pyramid-tool.component.html',
  host: { class: 'flex min-h-0 grow flex-col gap-2' },
  imports: [FormsModule, TranslocoModule],
})
export class MapEditorPyramidToolComponent {
  protected readonly pyramids = inject(MapEditorPyramids);
  protected readonly counts = PYRAMID_TIERS;
  /** What stands on and about one, by what tells it. */
  protected readonly pictures = ['temple_wall', 'prop_shrineBase', 'prop_carvedStele', 'prop_roundAltar'].map(
    (model) => placeableModelIconUrl(model) ?? ''
  );
}
