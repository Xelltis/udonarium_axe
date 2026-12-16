import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { BoardSwitchService } from '@axe/application/tabletop/board-switch.service';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { defaultSwitchDefinition, SwitchDefinition } from '@axe/domain/tabletop/board-switch/switch-definition';
import { WHOLE_SWITCH_FACE } from '@axe/domain/tabletop/board-switch/switch-face';
import { SwitchDefinitionFieldsComponent } from '@axe/features/tabletop/board-switch/switch-definition-fields.component';
import { SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * Where the master writes what a switch is called and what it does.
 *
 * Every change is written to the switch as it is made, the way the other settings panels on the
 * table write theirs, so there is nothing to save and nothing lost by closing it. A seat that is
 * not the master's is shown nothing of what the switch does.
 */
@Component({
  selector: 'board-switch-editor',
  templateUrl: './board-switch-editor.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchDefinitionFieldsComponent, TranslocoModule],
})
export class BoardSwitchEditorComponent {
  private readonly switches = inject(BoardSwitchService);
  private readonly presses = inject(SwitchPressService);
  private readonly objectChange = inject(ObjectChangeService);

  /** The switch being written, handed in by whoever opened the panel. */
  readonly target = signal<BoardSwitch | null>(null);

  protected readonly canEdit = this.switches.canEdit;

  /** Counts this panel's own writes, so what it draws follows them before the room has heard. */
  private readonly written = signal(0);

  protected readonly definition = computed<SwitchDefinition>(() => {
    const target = this.target();
    if (!target) return defaultSwitchDefinition();
    this.objectChange.versionOf(target.identifier)();
    this.written();
    return target.def;
  });

  /** Whether the switch has been stopped from working, by the master or by another switch. */
  protected readonly disabled = computed(() => {
    const target = this.target();
    if (!target) return false;
    this.objectChange.versionOf(target.identifier)();
    this.written();
    return target.isDisabled;
  });

  /** Whether the switch is on or off now, which matters to one that goes on and off by turns. */
  protected readonly state = computed<'on' | 'off'>(() => {
    const target = this.target();
    if (!target) return 'off';
    this.objectChange.versionOf(target.identifier)();
    this.written();
    return target.isOn ? 'on' : 'off';
  });

  /** Whether the switch is on the whole of what it hangs under rather than on a face of a block. */
  protected readonly whole = computed(() => (this.target()?.faceName ?? WHOLE_SWITCH_FACE) === WHOLE_SWITCH_FACE);

  /** Why the last try came to nothing, in the words a press turned away is told in; empty where it did something. */
  protected readonly tried = signal<string>('');

  /** Lets the switch work, or stops it working until it is let work again. */
  protected setEnabled(enabled: boolean): void {
    const target = this.target();
    if (!target || !this.canEdit()) return;
    this.switches.setDisabled(target, !enabled);
    this.written.update((count) => count + 1);
  }

  /** Tries the switch out from the panel without counting it as a press, and says how it went. */
  protected async tryIt(): Promise<void> {
    const target = this.target();
    if (!target) return;
    const outcome = await this.presses.press(target, { trial: true });
    this.tried.set(outcome === 'pressed' ? '' : this.presses.refusalWords(outcome, target));
  }

  /**
   * Writes one change onto what the switch says now.
   *
   * Read from the switch itself rather than from what the panel last drew: the room hears of a
   * change a moment after it is made, and two changes made inside that moment would otherwise each
   * be written over what the panel drew before either, the second taking the first back out.
   */
  protected update(change: Partial<SwitchDefinition>): void {
    const target = this.target();
    if (!target) return;
    this.switches.write(target, { ...target.def, ...change });
    this.written.update((count) => count + 1);
  }
}
