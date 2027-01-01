import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { GARDEN_KINDS, type GardenKind, LEAST_GARDEN, THICKNESSES } from '@axe/domain/map-editor/garden-making';
import { placeableModelIconUrl } from '@axe/domain/tabletop/placeable-models';
import { MapEditorGardens } from '@axe/features/map-editor/editor/map-editor-gardens';
import { TranslocoModule } from '@jsverse/transloco';

/** What each kind of garden is shown by: the thing that tells it from the others. */
export const GARDEN_PICTURES: Readonly<Record<GardenKind, string>> = {
  raked: 'prop_stonesThree',
  roji: 'prop_teaHouse',
  shrine: 'prop_haiden',
  jungle: 'prop_buttressTree',
};

/** What the next garden is laid out as: its kind, by its picture, with what it is and how much ground it needs. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-garden-tool',
  templateUrl: './map-editor-garden-tool.component.html',
  host: { class: 'flex min-h-0 grow flex-col gap-2' },
  imports: [TranslocoModule],
})
export class MapEditorGardenToolComponent {
  protected readonly gardens = inject(MapEditorGardens);
  protected readonly thicknesses = THICKNESSES;

  protected readonly kinds = GARDEN_KINDS.map((id) => ({
    id,
    ...LEAST_GARDEN[id],
    picture: placeableModelIconUrl(GARDEN_PICTURES[id]) ?? '',
  }));
}
