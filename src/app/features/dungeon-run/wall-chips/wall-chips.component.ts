import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { HandWallService } from '@axe/application/adventure/hand-wall.service';
import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import { WALL_LIFTS, type WallSide } from '@axe/domain/rules5e/walls';
import { TranslocoPipe } from '@jsverse/transloco';

/** Something to choose of a wall, as it is laid out to be pressed. */
interface WallChip {
  readonly key: string;
  readonly isOn: boolean;
  readonly press: () => void;
}

/** What there is to choose of one thing, by what that is called. */
interface WallChoice {
  readonly head: string;
  readonly chips: readonly WallChip[];
}

/**
 * What there is to choose of the wall a hand lays, besides the cells it runs along: the side it burns on or opens on,
 * whether it stands, lies flat or is a ramp, how high up off the ground it is hung, whether it hangs about somebody up
 * there or lies under them, to which side of it those go that it cuts lying flat up there, whom it lets by, and the
 * taking back of what was pressed last. It lays out only what the spell that has been taken up leaves to its caster,
 * and nothing while none that raises a wall has been.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'wall-chips',
  imports: [TranslocoPipe],
  templateUrl: './wall-chips.component.html',
  host: { class: 'inline-flex flex-wrap items-center justify-center gap-1.5 empty:hidden' },
})
export class WallChipsComponent {
  protected readonly walls = inject(HandWallService);

  /** What each of those about goes by, by their marks. */
  readonly nameOf = input.required<(who: string) => string>();

  protected readonly choices = computed<readonly WallChoice[]>(() => {
    const choices = this.walls.choices();
    if (!choices) return [];
    const { sides, isGate, lies, slopes } = choices;
    const isDown = isGate && this.walls.isFlat();
    const chipOf = (side: WallSide): WallChip => ({
      key: side,
      isOn: this.walls.side() === side,
      press: () => this.walls.turnTo(side),
    });
    const lay = (isFlat: boolean): WallChip => ({
      key: isFlat ? 'flat' : 'upright',
      isOn: this.walls.isFlat() === isFlat && !this.walls.isRamp(),
      press: () => this.walls.layFlat(isFlat),
    });
    const ramp: WallChip = { key: 'ramp', isOn: this.walls.isRamp(), press: () => this.walls.slope() };
    const hang = (isHung: boolean): WallChip => ({
      key: isHung ? 'aloft' : 'grounded',
      isOn: this.walls.isHung() === isHung,
      press: () => this.walls.hang(isHung),
    });
    return [
      ...(sides.length > 0 && !isDown ? [{ head: isGate ? 'front' : 'burns', chips: sides.map(chipOf) }] : []),
      ...(lies ? [{ head: 'stands', chips: [lay(false), lay(true), ...(slopes ? [ramp] : [])] }] : []),
      ...(this.walls.aloft() === null ? [] : [{ head: 'about', chips: [hang(true), hang(false)] }]),
    ];
  });

  /** How many feet up it is hung, by which it goes up and down and whether it may; null for one that does not float. */
  protected readonly height = computed(() => {
    const { highest = 0 } = this.walls.choices() ?? {};
    const up = this.walls.up();
    return highest > 0 ? { up, isLowest: up <= 0, isHighest: up >= highest } : null;
  });
  protected readonly STEP_FEET = FEET_A_CELL;

  /** Those it cuts lying flat up there who may go to either side of it, each with the side it is put to first. */
  protected readonly lifts = computed(() =>
    this.walls.lifting().map(({ who, offers: [to] }) => ({
      who,
      chips: WALL_LIFTS.map((side) => ({ key: side, isOn: side === to, press: () => this.walls.lift(who, side) })),
    }))
  );

  protected readonly isSparing = computed(() => this.walls.stage() === 'spare');
  /** How many it lets by besides its caster. */
  protected readonly sparedCount = computed(() => this.walls.spared().filter(({ isOn }) => isOn).length);
  /** Those of its caster's side about, and whomever else it lets by, to be picked where they are told of by name. */
  protected readonly near = computed(() =>
    this.isSparing() ? this.walls.spared().filter(({ isFriend, isOn }) => isFriend || isOn) : []
  );

  protected press(chip: WallChip, event: Event): void {
    event.stopPropagation();
    if (!chip.isOn) chip.press();
  }

  protected raise(feet: number, event: Event): void {
    event.stopPropagation();
    this.walls.raise(feet);
  }

  protected toggle(who: string, event: Event): void {
    event.stopPropagation();
    this.walls.press({ who, cell: null });
  }

  protected spare(event: Event): void {
    event.stopPropagation();
    this.walls.spare(!this.isSparing());
  }

  protected undo(event: Event): void {
    event.stopPropagation();
    this.walls.undo();
  }
}
