import { inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { PanelService } from '@axe/application/ui/panel.service';

/** The size the list of the room's flags opens at. */
const FLAG_PANEL = { width: 380, height: 340 };

/**
 * Opens the master's list of the room's flags, from the table's menu or from a switch's panel. One
 * list to a seat: opening it again brings the open one forward rather than stacking a second.
 */
@Injectable({ providedIn: 'root' })
export class SwitchFlagPanelService {
  private readonly panels = inject(PanelService);
  private readonly pointers = inject(PointerDeviceService);
  private readonly t = inject(TRANSLATE_FN);

  open(): void {
    const at = this.pointers.pointers[0];
    this.panels.openLazy(
      () =>
        import('@axe/features/tabletop/board-switch/switch-flag-list.component').then((m) => m.SwitchFlagListComponent),
      {
        title: this.t('feature.boardSwitch.flags.title'),
        left: (at?.x ?? 0) - FLAG_PANEL.width / 2,
        top: (at?.y ?? 0) - 60,
        ...FLAG_PANEL,
        single: 'switch-flags',
        seeksRoom: true,
      }
    );
  }
}
