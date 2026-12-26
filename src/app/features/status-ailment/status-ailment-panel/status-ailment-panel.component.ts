import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { StatusAilmentService } from '@axe/application/character/status-ailment.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { BUFF_COLORS, resolveBuffColor } from '@axe/domain/character/buff-appearance';
import { buffIconUrlOf } from '@axe/domain/character/buff-badge';
import { BUFF_KINDS, type BuffKind, statusAilmentKindOf, withStatusAilmentKind } from '@axe/domain/character/buff-kind';
import { BUFF_TIMINGS, BuffTiming } from '@axe/domain/character/buff-timing';
import { defaultStatusAilmentLook } from '@axe/domain/character/builtin-status-ailments';
import {
  PICTURE_EFFECT_PRESETS,
  pictureEffectPresetOf,
  readPictureEffects,
  writePictureEffects,
} from '@axe/domain/character/picture-effect';
import { StatusAilment, withRounds } from '@axe/domain/character/status-ailment';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { FileSelecterComponent } from '@axe/ui/components/file-selecter/file-selecter.component';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** Only one list, so a second press of whatever opened it puts it away. */

/**
 * The states this room keeps on hand.
 *
 * Registering one here does not put it on anybody. It is the list the inventory offers as
 * columns to tick, and what to write down when one is ticked.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'status-ailment-panel',
  templateUrl: './status-ailment-panel.component.html',
  host: { class: 'block h-full' },
  imports: [TextTooltipDirective, FormsModule, SafePipe, TranslocoModule, UiEmptyStateComponent],
})
export class StatusAilmentPanelComponent {
  private readonly ailmentService = inject(StatusAilmentService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly modalService = inject(ModalService);
  private readonly confirm = inject(ConfirmService);

  readonly ailments = this.ailmentService.ailments;
  readonly timings = BUFF_TIMINGS;
  readonly colors = BUFF_COLORS;
  readonly kinds = BUFF_KINDS;
  /** The looks a state may be given, each that of the state of that name the picture effects offer. */
  readonly lookPresets = PICTURE_EFFECT_PRESETS;

  readonly newName = signal('');

  readonly canEdit = computed<boolean>(() => this.rolePermission.canEditTabletop());

  /** Why the name typed may not be added, as {@link StatusAilmentService.nameRefusal} says; null where it may. */
  readonly nameRefusal = computed(() => this.ailmentService.nameRefusal(this.newName()));

  /** The state whose last change was refused for a space in a field that may hold none, to say why beside it. */
  readonly refusedChange = signal<string | null>(null);

  /** Whether putting a state on a piece plays the effect of the same name over it. */
  readonly playsEffectOnPlant = this.ailmentService.playsEffectOnPlant;

  /** Asks the room to play the effect of the same name as a state is put on, or not to. */
  setPlaysEffectOnPlant(plays: boolean): void {
    if (!this.canEdit()) return;
    this.ailmentService.setPlaysEffectOnPlant(plays);
  }

  /** The CSS colour of a state's swatch, transparent for a state left at the default colour. */
  swatchOf(color: string): string {
    return resolveBuffColor(color) || 'transparent';
  }

  /** Where the picture is, for a state whose mark is one that was brought in. */
  iconUrlOf(ailment: StatusAilment): string {
    this.objectChange.fileVersion();
    return buffIconUrlOf(ailment.icon);
  }

  /** Puts a picture from the room's images in place of the mark. */
  chooseIconImage(ailment: StatusAilment): void {
    if (!this.canEdit()) return;
    this.modalService.open<string>(FileSelecterComponent, { isAllowedEmpty: true }).then((identifier) => {
      if (identifier == null) return;
      this.replace(ailment, { ...ailment, icon: identifier });
    });
  }

  /**
   * Registers the state typed in the name box, from its add button or Enter.
   *
   * The box is cleared once it is added, and left as it is, with the reason shown under it, when the
   * name is refused.
   */
  add(): void {
    if (!this.canEdit()) return;
    if (this.ailmentService.add(this.newName())) this.newName.set('');
  }

  /** Takes a state off the room's list. Characters already carrying it keep it. */
  async remove(name: string): Promise<void> {
    if (!this.canEdit() || !(await this.confirm.askToDelete(name))) return;
    this.ailmentService.remove(name);
  }

  /** Moves a state up or down the list by `delta`, which changes its column's place in the inventory. */
  move(name: string, delta: number): void {
    if (!this.canEdit()) return;
    this.ailmentService.move(name, delta);
  }

  /** Sets the badge colour a state is given when it is ticked. */
  setColor(ailment: StatusAilment, color: string): void {
    this.replace(ailment, { ...ailment, color });
  }

  /** Sets the mark a state is given when it is ticked, trimmed of surrounding space. */
  setIcon(ailment: StatusAilment, icon: string): void {
    this.replace(ailment, { ...ailment, icon: icon.trim() });
  }

  /**
   * Sets how many rounds a state lasts, from the rounds field.
   *
   * Unless a timing was chosen by hand, the timing follows the new count.
   */
  setRounds(ailment: StatusAilment, rounds: string): void {
    this.replace(ailment, withRounds(ailment, Number(rounds)));
  }

  /** Sets when a state counts down; a value that is not one of the buff timings is ignored. */
  setTiming(ailment: StatusAilment, timing: string): void {
    if (!(BUFF_TIMINGS as readonly string[]).includes(timing)) return;
    this.replace(ailment, { ...ailment, timing: timing as BuffTiming });
  }

  /** The kind a buff laid from a state is, as the state is registered. */
  kindOf(ailment: StatusAilment): BuffKind {
    return statusAilmentKindOf(ailment);
  }

  /** Registers a state as a buff or a debuff; a value that is neither is ignored. */
  setKind(ailment: StatusAilment, kind: string): void {
    if (!(BUFF_KINDS as readonly string[]).includes(kind)) return;
    this.replace(ailment, withStatusAilmentKind(ailment, kind as BuffKind));
  }

  /** Sets the effect text written onto a character when the state is ticked. */
  setEffect(ailment: StatusAilment, effect: string): void {
    this.replace(ailment, { ...ailment, effect });
  }

  /**
   * The look a state shows on the picture of a piece wearing it, as its row offers it: each family
   * once, as one of {@link lookPresets} is written, so that one of them is found among the choices;
   * empty for none.
   */
  lookOf(ailment: StatusAilment): string {
    return writePictureEffects(readPictureEffects(ailment.look));
  }

  /** Whether a state's look is none of {@link lookPresets}, as one the AI wrote, which its row offers on its own. */
  hasOwnLook(ailment: StatusAilment): boolean {
    const look = this.lookOf(ailment);
    return look.length > 0 && pictureEffectPresetOf(look) === null;
  }

  /** Whether a look is the one a room starts the state of this name with. */
  isDefaultLook(ailment: StatusAilment, look: string): boolean {
    return look.length > 0 && look === defaultStatusAilmentLook(ailment.name);
  }

  /**
   * Gives a state the look a code names, or none for an empty one. What a later version wrote of it
   * that this one does not know is kept.
   */
  setLook(ailment: StatusAilment, look: string): void {
    this.replace(ailment, { ...ailment, look: writePictureEffects(readPictureEffects(look), ailment.look ?? '') });
  }

  /**
   * Sets the status the state moves while it is worn, and how.
   *
   * The three go together: a status with no operator beside it would move nowhere, so clearing
   * the status clears the rest with it rather than leaving half an instruction behind.
   */
  setStat(ailment: StatusAilment, stat: string): void {
    const named = stat.trim();
    if (named.length < 1) {
      this.replace(ailment, { ...ailment, stat: '', op: '', amount: '' });
      return;
    }
    this.replace(ailment, {
      ...ailment,
      stat: named,
      op: ailment.op.length > 0 ? ailment.op : '=',
      amount: ailment.amount.length > 0 ? ailment.amount : '0',
    });
  }

  setOp(ailment: StatusAilment, op: string): void {
    this.replace(ailment, { ...ailment, op });
  }

  setAmount(ailment: StatusAilment, amount: string): void {
    this.replace(ailment, { ...ailment, amount });
  }

  /** The ways a state may move a status, as the `&!` command spells them. */
  readonly statOps = ['=', '+', '-'];

  private replace(ailment: StatusAilment, next: StatusAilment): void {
    if (!this.canEdit()) return;
    const written = this.ailmentService.change(ailment.name, next);
    this.refusedChange.set(written ? null : ailment.name);
  }
}
