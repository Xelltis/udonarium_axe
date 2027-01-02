import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { SEWER_WIDTHS, type SewerWidth } from '@axe/domain/map-editor/sewer-making';
import { dungeonKitPictureUrl } from '@axe/domain/tabletop/dungeon/dungeon-models';
import { placeableModelIconUrl } from '@axe/domain/tabletop/placeable-models';
import { MapEditorSewers } from '@axe/features/map-editor/editor/map-editor-sewers';
import { TranslocoModule } from '@jsverse/transloco';

/** What the next stretch of sewer is dug as: how wide, each width shown by what lies across it. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-sewer-tool',
  templateUrl: './map-editor-sewer-tool.component.html',
  host: { class: 'flex min-h-0 grow flex-col gap-2' },
  imports: [TranslocoModule],
})
export class MapEditorSewerToolComponent {
  protected readonly sewers = inject(MapEditorSewers);

  /** The widths, each with what the cells across it are, from side to side. */
  protected readonly widths = (Object.keys(SEWER_WIDTHS) as SewerWidth[]).map((id) => {
    const { water, walk } = SEWER_WIDTHS[id];
    const wide = 2 * (water + walk) + 1;
    const across = Array.from({ length: wide }, (_, at) => ({ at, isWater: Math.abs(at - (wide - 1) / 2) <= water }));
    return { id, wide, across };
  });
  /** What one is made of and has in it, by what tells it. */
  protected readonly pictures = [
    dungeonKitPictureUrl('wall_sewer'),
    ...['prop_sluiceGate', 'prop_plankBridge', 'prop_ironManhole'].map((model) => placeableModelIconUrl(model) ?? ''),
  ];
}
