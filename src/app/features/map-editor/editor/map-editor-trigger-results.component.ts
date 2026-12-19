import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import {
  clampSwitchNumber,
  readSwitchCompare,
  SWITCH_COMPARES,
} from '@axe/domain/tabletop/board-switch/switch-requirement';
import {
  encodeTriggerRules,
  MAX_TRIGGER_RESULTS,
  newTriggerResult,
  parseTriggerRules,
  TRIGGER_RESULT_SUBJECTS,
  TriggerResult,
} from '@axe/domain/tabletop/trigger-rules';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * What happens after ground goes off, for the brush that paints it: up to three results, each
 * weighing what is left of the resource, what is left of it as a percentage, or a value on the
 * sheet, and saying a line, playing a cut-in and a sound where it passes. The first from the top
 * that passes is the one that happens.
 */
@Component({
  selector: 'map-editor-trigger-results',
  templateUrl: './map-editor-trigger-results.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
})
export class MapEditorTriggerResultsComponent {
  /** What the ground weighs, as `encodeTriggerRules` writes it. */
  readonly rules = input.required<string>();
  /** The sounds a result may play, by name. */
  readonly soundNames = input<readonly string[]>([]);
  /** The cut-ins a result may play, by name. */
  readonly cutInNames = input<readonly string[]>([]);

  /** What the ground weighs, written back whole whenever a result changes. */
  readonly rulesChange = output<string>();

  protected readonly subjects = TRIGGER_RESULT_SUBJECTS;
  protected readonly compares = SWITCH_COMPARES;
  protected readonly most = MAX_TRIGGER_RESULTS;

  private readonly book = computed(() => parseTriggerRules(this.rules()));
  protected readonly results = computed(() => this.book().results);

  protected add(): void {
    if (this.results().length >= MAX_TRIGGER_RESULTS) return;
    this.write([...this.results(), newTriggerResult()]);
  }

  protected remove(index: number): void {
    this.write(this.results().filter((_, at) => at !== index));
  }

  protected setSubject(index: number, subject: string): void {
    this.change(index, { subject });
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

  protected setSay(index: number, say: string): void {
    this.change(index, { say });
  }

  protected setCutIn(index: number, cutIn: string): void {
    this.change(index, { cutIn });
  }

  protected setSound(index: number, sound: string): void {
    this.change(index, { sound });
  }

  private change(index: number, change: Partial<TriggerResult>): void {
    this.write(this.results().map((result, at) => (at === index ? { ...result, ...change } : result)));
  }

  private write(results: TriggerResult[]): void {
    this.rulesChange.emit(encodeTriggerRules({ ...this.book(), results }));
  }
}
