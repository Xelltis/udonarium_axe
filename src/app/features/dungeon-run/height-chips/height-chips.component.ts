import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import { TranslocoPipe } from '@jsverse/transloco';

/**
 * How high up off the ground the one whose turn it is is to be as they go, for one who goes through the air: chosen a
 * cell at a time, for the ground come to at that height to be laid out on the table, and gone straight up or down to
 * where they are. It lays out nothing for anybody else.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'height-chips',
  imports: [TranslocoPipe],
  templateUrl: './height-chips.component.html',
  host: { class: 'inline-flex items-center empty:hidden' },
})
export class HeightChipsComponent {
  private readonly hand = inject(HandTurnService);

  protected readonly STEP_FEET = FEET_A_CELL;

  protected readonly height = computed(() => {
    const turn = this.hand.laidOut();
    const up = this.hand.aloft();
    if (!turn?.heights || up === null) return null;
    return { ...turn.heights, up, isOpen: turn.reach.cells.includes(turn.current.fighter.at) };
  });

  protected raise(feet: number, event: Event): void {
    event.stopPropagation();
    this.hand.aimAloft((this.hand.aloft() ?? 0) + feet);
  }

  protected go(event: Event): void {
    event.stopPropagation();
    this.hand.goAloft();
  }
}
