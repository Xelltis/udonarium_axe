import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { SwitchFlagService } from '@axe/application/tabletop/switch-flag.service';
import {
  clampSwitchNumber,
  readSwitchCompare,
  SWITCH_COMPARES,
} from '@axe/domain/tabletop/board-switch/switch-requirement';
import { MOVE_MODES } from '@axe/domain/tabletop/move/move-mode';
import {
  MAX_TRIGGER_CONDITIONS,
  newTriggerCondition,
  TRIGGER_CONDITION_KINDS,
  TriggerCondition,
} from '@axe/domain/tabletop/trigger-conditions';
import { encodeTriggerRules, parseTriggerRules } from '@axe/domain/tabletop/trigger-rules';
import { TranslocoModule } from '@jsverse/transloco';

let lists = 0;

/**
 * What has to hold of the piece walking in for ground to go off, for the brush that paints it: up to
 * four conditions, every one of which has to hold, and the line said where one keeps the ground from
 * going off. Each weighs a value on the sheet, a state or buff carried, the way the piece is getting
 * about, or a flag of the room, and may be turned round to keep the ground from going off where it
 * holds.
 */
@Component({
  selector: 'map-editor-trigger-conditions',
  templateUrl: './map-editor-trigger-conditions.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
})
export class MapEditorTriggerConditionsComponent {
  private readonly flagService = inject(SwitchFlagService);

  /** What the ground weighs, as `encodeTriggerRules` writes it. */
  readonly rules = input.required<string>();
  /** The states the room keeps, offered by name. */
  readonly ailmentNames = input<readonly string[]>([]);

  /** What the ground weighs, written back whole whenever a condition or the line changes. */
  readonly rulesChange = output<string>();

  protected readonly kinds = TRIGGER_CONDITION_KINDS;
  protected readonly compares = SWITCH_COMPARES;
  protected readonly modes = MOVE_MODES;
  protected readonly most = MAX_TRIGGER_CONDITIONS;
  protected readonly ailmentListId = `trigger-condition-ailments-${++lists}`;
  protected readonly flagListId = `trigger-condition-flags-${lists}`;

  /** The names of the room's flags, which a flag's name is offered from. */
  protected readonly flagNames = computed(() => this.flagService.flags().map((flag) => flag.name));

  private readonly book = computed(() => parseTriggerRules(this.rules()));
  protected readonly conditions = computed(() => this.book().conditions);
  protected readonly unmetSay = computed(() => this.book().unmetSay);

  protected add(): void {
    if (this.conditions().length >= MAX_TRIGGER_CONDITIONS) return;
    this.write({ conditions: [...this.conditions(), newTriggerCondition()] });
  }

  protected remove(index: number): void {
    this.write({ conditions: this.conditions().filter((_, at) => at !== index) });
  }

  protected setKind(index: number, kind: string): void {
    this.change(index, { kind });
  }

  protected setName(index: number, name: string): void {
    this.change(index, { name });
  }

  protected setCompare(index: number, compare: string): void {
    this.change(index, { compare: readSwitchCompare(compare) });
  }

  /** Reads the number written, the field put back to the number it was read as. */
  protected setValue(index: number, field: HTMLInputElement): void {
    const value = clampSwitchNumber(field.value);
    field.value = String(value);
    this.change(index, { value });
  }

  protected setMode(index: number, mode: string): void {
    this.change(index, { mode });
  }

  protected setNot(index: number, not: string): void {
    this.change(index, { not: not === 'not' });
  }

  protected setUnmetSay(unmetSay: string): void {
    this.write({ unmetSay });
  }

  private change(index: number, change: Partial<TriggerCondition>): void {
    this.write({
      conditions: this.conditions().map((condition, at) => (at === index ? { ...condition, ...change } : condition)),
    });
  }

  private write(change: { conditions?: TriggerCondition[]; unmetSay?: string }): void {
    this.rulesChange.emit(encodeTriggerRules({ ...this.book(), ...change }));
  }
}
