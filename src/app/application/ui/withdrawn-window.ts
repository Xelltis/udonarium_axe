import { inject } from '@angular/core';
import { BottomSheetRef } from '@axe/application/ui/bottom-sheet.service';
import { PanelService } from '@axe/application/ui/panel.service';

/**
 * Asks whether the window some content stands in was withdrawn because this seat may no longer know
 * of what it is about: its panel, the panel a sheet from the bottom was opened from, or the sheet
 * itself. Content that writes what was left half typed as it goes lets it go instead when this says
 * so, as the thing it would be written to is no longer this seat's to see. Called from the content's
 * constructor; what comes back is asked as the content goes.
 */
export function withdrawnWindow(): () => boolean {
  const panel = inject(PanelService, { optional: true });
  const sheet = inject(BottomSheetRef, { optional: true });
  return () => (panel?.isWithdrawn ?? false) || (sheet?.isWithdrawn ?? false);
}
