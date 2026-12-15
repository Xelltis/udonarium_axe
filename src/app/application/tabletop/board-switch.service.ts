import { computed, inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { TableTriggerService } from '@axe/application/tabletop/table-trigger.service';
import { PieceOverlayPreferenceService } from '@axe/application/ui/piece-overlay-preference.service';
import { ObjectNode } from '@axe/core/sync/object-node';
import {
  BoardSwitch,
  faceSwitchOf,
  resetSwitch,
  switchesOf,
  switchWasPressed,
} from '@axe/domain/tabletop/board-switch/board-switch';
import { SwitchDefinition } from '@axe/domain/tabletop/board-switch/switch-definition';
import { SwitchFace, WHOLE_SWITCH_FACE } from '@axe/domain/tabletop/board-switch/switch-face';
import { canCarrySwitch } from '@axe/domain/tabletop/board-switch/switch-host';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';

/**
 * Makes things on the table into switches and takes them back out, for the master.
 *
 * What a switch does is the master's to write and the master's to read: a switch that answers a
 * search would give the answer away to anyone who could open it. The switch is synced like the
 * rest of the table, since whoever presses it has to know what it does, so what is kept from the
 * players is kept by the screens they would read it on rather than by the data.
 */
@Injectable({ providedIn: 'root' })
export class BoardSwitchService {
  private readonly rolePermission = inject(RolePermissionService);
  private readonly triggers = inject(TableTriggerService);
  private readonly overlay = inject(PieceOverlayPreferenceService);
  private readonly t = inject(TRANSLATE_FN);

  /** Whether this seat writes and reads switches, which only the master does. */
  readonly canEdit = computed(() => this.rolePermission.isGameMaster());

  /**
   * Whether this seat draws a mark over everything carrying a switch and over each face of a block
   * carrying one: the master's, unless the master hid them.
   */
  readonly marksShown = computed(() => this.canEdit() && this.overlay.switchMarks());

  /**
   * What a switch is called where it is written beside what carries it: its label, or the words for
   * one with none. The master reads beside it whether it is on or off, where it goes on and off by
   * turns; the players read the label alone, which gives nothing of the mechanism away.
   */
  labelOf(held: BoardSwitch): string {
    const definition = held.def;
    const label = definition.label.trim() || this.t('feature.boardSwitch.unlabeled');
    if (definition.flow !== 'toggle' || !this.canEdit()) return label;
    const state = this.t(`feature.boardSwitch.state.${held.isOn ? 'on' : 'off'}`);
    return this.t('feature.boardSwitch.withState', { label, state });
  }

  /**
   * The switch on something, on the face given or on the whole of it, making one first where it
   * has none there. Only the master makes one, and only on what may carry one.
   *
   * The one on the whole of a thing goes before those on its faces: an older version knows no faces
   * and presses the first switch it finds, which should be the one that was there all along.
   */
  ensure(host: ObjectNode, face: SwitchFace = WHOLE_SWITCH_FACE): BoardSwitch | null {
    const held = faceSwitchOf(host, face);
    if (held || !this.canEdit() || !canCarrySwitch(host)) return held;
    const made = new BoardSwitch();
    made.initialize();
    made.face = face;
    const first = switchesOf(host)[0];
    if (face === WHOLE_SWITCH_FACE && first) host.insertBefore(made, first);
    else host.appendChild(made);
    return made;
  }

  /** Lets a switch work, or stops it working until it is let work again, where this seat may. */
  setDisabled(held: BoardSwitch, disabled: boolean): void {
    if (this.canEdit() && held.isDisabled !== disabled) held.disabled = disabled;
  }

  /** Writes what a switch does, where this seat may. */
  write(target: BoardSwitch, definition: SwitchDefinition): void {
    if (!this.canEdit()) return;
    target.write(definition);
  }

  /**
   * Forgets that a switch was ever pressed, so it can be pressed again.
   *
   * Painted ground goes back to how it was painted: set back out where a press put it away, and
   * hidden again where a press gave it away.
   */
  reset(target: BoardSwitch): void {
    if (!this.canEdit()) return;
    resetSwitch(target);
    const host = target.parent;
    if (host instanceof TableTrigger && host.found) host.found = false;
  }

  /**
   * The painted ground on the table being looked at whose switch has been pressed, for the master
   * to set again. Ground has no menu of its own to do it from, the way a block does.
   */
  pressedGround(): TableTrigger[] {
    if (!this.canEdit()) return [];
    return this.triggers.all().filter((trigger) => {
      const held = trigger.pressSwitch;
      return held !== null && switchWasPressed(held);
    });
  }

  /** Takes a switch off what it hangs under, leaving the others there. */
  remove(target: BoardSwitch): void {
    if (!this.canEdit()) return;
    target.destroy();
  }
}
