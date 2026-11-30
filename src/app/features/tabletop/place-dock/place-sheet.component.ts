import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { BottomSheetRef } from '@axe/application/ui/bottom-sheet.service';
import { PlaceTilesComponent } from '@axe/features/tabletop/place-dock/place-tiles.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The things to place as a small screen keeps them: in a sheet brought up from the menu, which goes
 * away once a thing is taken up, leaving the table to be pressed.
 */
@Component({
  selector: 'place-sheet',
  template: `
    <p class="text-ui-muted m-0 px-3 pb-2 text-[12px]">{{ 'feature.placeDock.sheetHint' | transloco }}</p>
    <place-tiles class="px-2 pb-3" (taken)="sheet.close()" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PlaceTilesComponent, TranslocoModule],
  host: { class: 'block', 'data-testid': 'place-sheet' },
})
export class PlaceSheetComponent {
  protected readonly sheet = inject(BottomSheetRef);
}
