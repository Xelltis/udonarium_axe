import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { switchNamedBy } from '@axe/domain/tabletop/board-switch/switch-chain';
import { SWITCH_OTHER_MOVES, SwitchOther } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { readSwitchFace } from '@axe/domain/tabletop/board-switch/switch-face';
import { switchHostNameOf } from '@axe/domain/tabletop/board-switch/switch-host';
import { BlockFaceService } from '@axe/features/tabletop/board-switch/block-face.service';
import {
  SwitchChoice,
  SwitchChoiceSelectComponent,
} from '@axe/features/tabletop/board-switch/switch-choice-select.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * Another switch a switch works, and what it does to it: presses it, stops it working, lets it work
 * again, or forgets its presses. Every switch of the room is offered, under the name of what it hangs
 * on and the face of it, with what the switch is called.
 */
@Component({
  selector: 'switch-other-fields',
  templateUrl: './switch-other-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchChoiceSelectComponent, TranslocoModule],
  host: { class: 'flex flex-col gap-1' },
})
export class SwitchOtherFieldsComponent {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly blockFaces = inject(BlockFaceService);
  private readonly t = inject(TRANSLATE_FN);

  readonly action = input.required<SwitchOther>();
  readonly actionChange = output<SwitchOther>();

  protected readonly moves = SWITCH_OTHER_MOVES;

  /** Every switch of the room that hangs under something, followed as switches and what they hang on change. */
  private readonly switches = computed<BoardSwitch[]>(() => {
    this.objectChange.collectionOf(BoardSwitch.aliasName)();
    return this.objectStore.getObjects<BoardSwitch>(BoardSwitch).filter((held) => {
      this.objectChange.versionOf(held.identifier)();
      if (!held.parent) return false;
      this.objectChange.versionOf(held.parent.identifier)();
      return true;
    });
  });

  protected readonly choices = computed<SwitchChoice[]>(() =>
    this.switches()
      .map((held) => ({ value: held.identifier, name: this.blockFaces.listedSwitch(held) }))
      .sort((left, right) => left.name.localeCompare(right.name, 'ja'))
  );

  /** The switch the action names now, as it is listed; empty where it names none the room has. */
  protected readonly picked = computed(() => switchNamedBy(this.switches(), this.action().target)?.identifier ?? '');

  /** What to call the switch the action names where the room has no such switch. */
  protected readonly missingName = computed(() => {
    const target = this.action().target;
    return target.identifier.length > 0 || target.name.length > 0
      ? this.blockFaces.withFace(
          target.name.trim() || this.t('feature.boardSwitch.unnamedThing'),
          readSwitchFace(target.face)
        )
      : null;
  });

  protected setTarget(identifier: string): void {
    const chosen = this.switches().find((held) => held.identifier === identifier);
    const host = chosen?.parent ?? null;
    const target =
      chosen && host
        ? { identifier: host.identifier, name: switchHostNameOf(host), face: chosen.faceName }
        : { identifier: '', name: '', face: '' };
    this.actionChange.emit({ ...this.action(), target });
  }

  protected setMove(move: string): void {
    const found = SWITCH_OTHER_MOVES.find((held) => held === move);
    if (found) this.actionChange.emit({ ...this.action(), move: found });
  }
}
