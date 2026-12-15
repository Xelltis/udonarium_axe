import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MAX_SWITCH_DEAL, SWITCH_DEAL_HANDS, SwitchDeal } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { readSwitchCount, readSwitchWord } from '@axe/domain/tabletop/board-switch/switch-read';
import {
  SwitchChoice,
  SwitchChoiceSelectComponent,
} from '@axe/features/tabletop/board-switch/switch-choice-select.component';
import { TranslocoModule } from '@jsverse/transloco';

/** A deck a switch deals from, how many cards, and whose hand they go into. */
@Component({
  selector: 'switch-deal-fields',
  templateUrl: './switch-deal-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchChoiceSelectComponent, TranslocoModule],
  host: { class: 'flex flex-col gap-1' },
})
export class SwitchDealFieldsComponent {
  readonly action = input.required<SwitchDeal>();
  /** The decks on the table, which the one dealt from is chosen from. */
  readonly decks = input.required<readonly SwitchChoice[]>();
  readonly actionChange = output<SwitchDeal>();

  protected readonly hands = SWITCH_DEAL_HANDS;
  protected readonly maxCount = MAX_SWITCH_DEAL;

  /** Points the deal at a deck, by what it is called too. */
  protected setDeck(identifier: string): void {
    const name = this.decks().find((choice) => choice.value === identifier)?.name ?? '';
    this.actionChange.emit({ ...this.action(), deck: { identifier, name } });
  }

  protected setCount(count: string): void {
    this.actionChange.emit({ ...this.action(), count: readSwitchCount(count, 1, MAX_SWITCH_DEAL, 1) });
  }

  protected setHand(to: string): void {
    this.actionChange.emit({ ...this.action(), to: readSwitchWord(to, SWITCH_DEAL_HANDS) });
  }
}
