import { inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { blockFaceOf, switchFaceCompass } from '@axe/domain/tabletop/board-switch/block-face';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { SwitchFace, WHOLE_SWITCH_FACE } from '@axe/domain/tabletop/board-switch/switch-face';
import { switchHostNameOf } from '@axe/domain/tabletop/board-switch/switch-host';
import type { PickTarget } from '@axe/domain/tabletop/pick/pick-index';
import { Terrain } from '@axe/domain/tabletop/terrain';

/**
 * Which face of a block a press on the page lands on, as a switch names it (`blockFaceOf`): what a
 * click on the table presses, and what the master's menu offers to put a switch on; and what each
 * face is called.
 *
 * The flat view has no faces to tell apart, so a press there lands on the whole block, as does one
 * the line of sight through it carries past the block.
 */
@Injectable({ providedIn: 'root' })
export class BlockFaceService {
  private readonly pick = inject(TablePickService);
  private readonly tabletop = inject(TabletopService);
  private readonly pointers = inject(PointerDeviceService);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * The face of the block a press at a point of the page lands on, as the block is drawn: on the table,
   * or faint where it stood, for one put out of sight.
   */
  faceAt(terrain: Terrain, pageX: number, pageY: number): SwitchFace {
    if (this.tabletop.mode2d()) return WHOLE_SWITCH_FACE;
    const accepts = (target: PickTarget) => target.id === terrain.identifier;
    const hit = this.pick.pickAt(pageX, pageY, accepts) ?? this.pick.faintAt(pageX, pageY, accepts);
    if (!hit) return WHOLE_SWITCH_FACE;
    const table = this.tabletop.currentTable;
    return blockFaceOf(terrain, table.gridSize, table.gridType, hit.face);
  }

  /** The face of the block the pointer is on, as a menu opened there asks. */
  faceAtPointer(terrain: Terrain): SwitchFace {
    const pointer = this.pointers.pointers[0];
    return pointer ? this.faceAt(terrain, pointer.x, pointer.y) : WHOLE_SWITCH_FACE;
  }

  /**
   * What a face of a block is called, as the block faces, on the grid of the table in view; empty for
   * the whole block.
   */
  labelOf(face: SwitchFace): string {
    const compass = switchFaceCompass(face, this.tabletop.currentTable.gridType);
    return compass ? this.t(`feature.boardSwitch.face.${compass}`) : '';
  }

  /** A name given with the face it belongs to, where that is a face rather than the whole block. */
  withFace(name: string, face: SwitchFace): string {
    return face === WHOLE_SWITCH_FACE
      ? name
      : this.t('feature.boardSwitch.onFace', { label: name, face: this.labelOf(face) });
  }

  /**
   * What a switch is listed as for the master: the name of what it hangs on, with the face it is on,
   * and what the switch is called where it is called anything.
   */
  listedSwitch(held: BoardSwitch): string {
    const host = held.parent;
    const hostName = (host ? switchHostNameOf(host) : '').trim() || this.t('feature.boardSwitch.unnamedThing');
    const name = this.withFace(hostName, held.faceName);
    const label = held.def.label.trim();
    return label.length > 0 ? this.t('feature.boardSwitch.listed', { name, note: label }) : name;
  }
}
