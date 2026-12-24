import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { RulesWords } from '@axe/application/adventure/rules-words';
import type { HandBend } from '@axe/domain/rules5e/bent-keys';
import { BEND_NAMES } from '@axe/domain/rules5e/spell-bent';
import { TranslocoPipe } from '@jsverse/transloco';

/** A way a spell may be bent, as it is laid out to be pressed. */
interface BendChip {
  readonly way: HandBend['way'];
  readonly name: string;
  readonly uses: number;
  readonly isOn: boolean;
  readonly key: string;
}

/**
 * The ways the spell that has been taken up may be bent before it is cast, each with what it takes: those to press, and
 * the kinds of damage it may be bent to deal to choose from. Pressed again, a way is let go of, but for one the spell
 * has to be bent in to be cast at all.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'bend-chips',
  imports: [FormsModule, TranslocoPipe],
  templateUrl: './bend-chips.component.html',
  host: { class: 'inline-flex flex-wrap items-center gap-1.5 empty:hidden' },
})
export class BendChipsComponent {
  readonly bends = input.required<readonly HandBend[]>();
  readonly words = input.required<RulesWords>();
  /** The key of what has been taken up as it is bent now. */
  readonly armedKey = input.required<string>();

  /** The key of the same spell bent another way. */
  readonly bend = output<string>();

  protected readonly chips = computed(() =>
    this.bends()
      .filter(({ turned }) => !turned)
      .map(({ way, uses, isOn, key }): BendChip => ({
        way,
        name: this.words().doing(BEND_NAMES[way]),
        uses,
        isOn,
        key,
      }))
  );

  /** The kinds of damage the spell may be bent to deal in place of its own, and what that is called. */
  protected readonly kinds = computed(() =>
    this.bends().flatMap(({ turned, key, isOn }) =>
      turned
        ? [
            {
              key: isOn ? this.armedKey() : key,
              from: this.words().damage(turned.from),
              to: this.words().damage(turned.to),
            },
          ]
        : []
    )
  );
  /** What it is bent to deal now, and the key of it dealing its own kind: that of what is taken up where it does. */
  protected readonly plainKey = computed(
    () => this.bends().find(({ turned, isOn }) => turned && isOn)?.key ?? this.armedKey()
  );
  protected readonly turning = computed(() => this.words().doing(BEND_NAMES.transmuted));

  protected press({ key }: BendChip, event: Event): void {
    event.stopPropagation();
    this.pick(key);
  }

  protected pick(key: string): void {
    if (key !== this.armedKey()) this.bend.emit(key);
  }
}
