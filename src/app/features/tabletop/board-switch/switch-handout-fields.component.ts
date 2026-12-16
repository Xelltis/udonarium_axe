import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { SwitchHandout } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import {
  SwitchChoice,
  SwitchChoiceSelectComponent,
} from '@axe/features/tabletop/board-switch/switch-choice-select.component';
import { TranslocoModule } from '@jsverse/transloco';

/** A note a switch shows whoever pressed it: its title, one of the room's pictures or none, and its words. */
@Component({
  selector: 'switch-handout-fields',
  templateUrl: './switch-handout-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchChoiceSelectComponent, TranslocoModule],
  host: { class: 'flex flex-col gap-1' },
})
export class SwitchHandoutFieldsComponent {
  readonly action = input.required<SwitchHandout>();
  /** The room's pictures, which the one on the note is chosen from. */
  readonly images = input.required<readonly SwitchChoice[]>();
  readonly actionChange = output<SwitchHandout>();

  protected setTitle(title: string): void {
    this.actionChange.emit({ ...this.action(), title });
  }

  /** Points the note at a picture, by what it is called too; none for the blank. */
  protected setImage(identifier: string): void {
    const name = this.images().find((choice) => choice.value === identifier)?.name ?? '';
    this.actionChange.emit({ ...this.action(), image: { identifier, name } });
  }

  protected setText(text: string): void {
    this.actionChange.emit({ ...this.action(), text });
  }
}
