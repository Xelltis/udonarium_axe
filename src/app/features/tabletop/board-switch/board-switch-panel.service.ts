import { inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { BoardSwitchService } from '@axe/application/tabletop/board-switch.service';
import { SwitchHostNode } from '@axe/application/tabletop/board-switch-menu';
import { PanelService } from '@axe/application/ui/panel.service';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { SwitchFace, WHOLE_SWITCH_FACE } from '@axe/domain/tabletop/board-switch/switch-face';
import { switchHostNameOf } from '@axe/domain/tabletop/board-switch/switch-host';
import { BlockFaceService } from '@axe/features/tabletop/board-switch/block-face.service';
import { SwitchPressOutcome, SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';

/**
 * Opens the master's panel for a switch, and presses switches from the menus.
 *
 * One panel to a switch: opening it again replaces the open one rather than stacking a second on
 * top of it, where two would each write over what the other had just written. A switch gone, with
 * what it hung under, by the time its panel's code arrives opens nothing.
 */
@Injectable({ providedIn: 'root' })
export class BoardSwitchPanelService {
  private readonly panels = inject(PanelService);
  private readonly pointers = inject(PointerDeviceService);
  private readonly switches = inject(BoardSwitchService);
  private readonly presses = inject(SwitchPressService);
  private readonly blockFaces = inject(BlockFaceService);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * Opens the panel for the switch on something, on the face given or on the whole of it, making the
   * switch first where it has none there.
   */
  open(host: SwitchHostNode, face: SwitchFace = WHOLE_SWITCH_FACE): void {
    const target = this.switches.ensure(host, face);
    if (target) this.openSwitch(target);
  }

  /** Opens the panel for a switch, under the name of what it hangs under. */
  openSwitch(target: BoardSwitch): void {
    const host = target.parent;
    const at = this.pointers.pointers[0];
    this.panels.openLazy(
      () =>
        import('@axe/features/tabletop/board-switch/board-switch-editor.component').then(
          (m) => m.BoardSwitchEditorComponent
        ),
      {
        title: this.t('feature.boardSwitch.panelTitle', {
          name: this.blockFaces.withFace(host ? switchHostNameOf(host) : '', target.faceName),
        }),
        left: at.x - 230,
        top: at.y - 150,
        width: 460,
        height: 520,
        single: `board-switch:${target.identifier}`,
        about: target,
      },
      (editor) => editor.target.set(target)
    );
  }

  /** Tries a switch out, without counting it as a press. */
  tryOut(target: BoardSwitch): Promise<SwitchPressOutcome> {
    return this.presses.press(target, { trial: true });
  }
}
