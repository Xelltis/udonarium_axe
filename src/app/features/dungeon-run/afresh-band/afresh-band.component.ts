import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import type { AfreshNamed, AfreshSheet, AfreshSpell } from '@axe/application/adventure/adventure-afresh.service';
import type { ShopBar } from '@axe/application/adventure/adventure-shop.service';
import { ofCalling, type PickShelf, shelvesOf } from '@axe/application/adventure/pick-names';
import type { TranslateFn } from '@axe/application/i18n/translate.token';
import type { AfreshAsked, ChangedBy } from '@axe/domain/rules5e/choosing-afresh';
import { writeChangedBy } from '@axe/domain/rules5e/choosing-afresh';
import { CampRowsComponent } from '@axe/features/dungeon-run/camp-rows/camp-rows.component';
import { PickSelectComponent } from '@axe/features/dungeon-run/pick-select/pick-select.component';
import { lastingName, type SayOfHand } from '@axe/features/dungeon-run/turn-hand-band/hand-tiles';
import { FootBandDirective } from '@axe/ui/directives/foot-band.directive';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';

const GROUP = 'feature.dungeonRun';

/** One of the ways to change spells, with what was taken up in its lists. */
interface SpellRow extends ChangedBy {
  /** What tells it from the others, and what it is called. */
  readonly key: string;
  readonly name: string;
  readonly gone: string;
  readonly come: string;
  readonly mayGo: readonly PickShelf<AfreshSpell>[];
  readonly mayCome: readonly PickShelf<AfreshSpell>[];
  /** The time the change takes, or nothing where it takes none to speak of. */
  readonly takes: string;
}

/** The parts of the band: what somebody chooses for itself, and how the party goes about it with no fight on. */
const PARTS = [
  { id: 'own', name: `${GROUP}.explore.afresh.name` },
  { id: 'camp', name: `${GROUP}.camp.name` },
] as const;
type Part = (typeof PARTS)[number]['id'];

/** What was taken up in the lists of one of the ways to change spells. */
interface TakenUp {
  readonly gone?: string;
  readonly come?: string;
}

/**
 * What one of the party may choose anew as it has finished a rest, and see to about its book: a list for each feature
 * it chose, two for each way it has to change a spell for another, the spells it may copy off scrolls, and the names
 * its book holds; and how the party goes about it with no fight on, beside that (see `CampRowsComponent`). It stands at
 * the foot of the table in place of what else there is to do there.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'afresh-band',
  templateUrl: './afresh-band.component.html',
  host: { class: 'contents' },
  imports: [
    CampRowsComponent,
    FootBandDirective,
    FormsModule,
    NgTemplateOutlet,
    PickSelectComponent,
    TableToolDirective,
    TranslocoModule,
  ],
})
export class AfreshBandComponent {
  private readonly transloco = inject(TranslocoService);
  private readonly language = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });

  readonly sheet = input.required<AfreshSheet>();
  /** Everybody whose choices may be laid out here. */
  readonly people = input<readonly AfreshNamed[]>([]);
  /** Why nobody can go to the shop now, blank where they can; null where that is not for this seat. */
  readonly shut = input<ShopBar | '' | null>(null);

  /** Something chosen anew, or to be seen to about the book. */
  readonly chosen = output<AfreshAsked>();
  /** Whose choices are to be laid out instead. */
  readonly turned = output<string>();
  /** The party goes to the shop. */
  readonly shops = output();
  readonly closed = output();

  protected readonly zIndex = Z_TABLE_BANDS;

  private readonly takenUp = signal<Partial<Record<string, TakenUp>>>({});

  protected readonly parts = PARTS;
  /** What of it is laid out, as somebody asked for it. */
  private readonly shown = signal<Part>('own');
  /** Whether there is anything of its own for it to choose, or to see to. */
  private readonly hasOwn = computed(() => {
    const { picks, spells, copies, names, isGrown } = this.sheet();
    return isGrown || names !== null || [picks, spells, copies].some(({ length }) => length > 0);
  });
  protected readonly isBoth = computed(() => this.hasOwn() && this.sheet().camp !== null);
  protected readonly part = computed((): Part => (this.isBoth() ? this.shown() : this.hasOwn() ? 'own' : 'camp'));
  protected readonly camp = computed(() => (this.part() === 'camp' ? this.sheet().camp : null));

  protected readonly name = computed(() => this.people().find(({ id }) => id === this.sheet().mark)?.name ?? '');

  /** What it may choose of its calling, what came with a level it gained first. */
  protected readonly picks = computed(() => {
    const { picks } = this.sheet();
    const inOrder = [...picks.filter(({ isGrown }) => isGrown), ...picks.filter(({ isGrown }) => !isGrown)];
    return inOrder.map((one) => ({ ...one, shelves: shelvesOf(one.options, this.words) }));
  });

  protected readonly spells = computed((): SpellRow[] =>
    this.sheet().spells.map(({ by, calling, gone: mayGo, comeFor, seconds }) => {
      const key = writeChangedBy({ by, calling });
      const taken = this.takenUp()[key] ?? {};
      const what = this.words(`${GROUP}.explore.afresh.by.${by}`);
      const gone = (mayGo.find(({ id }) => id === taken.gone) ?? mayGo[0]).id;
      const mayCome = comeFor(gone);
      return {
        by,
        ...(calling === undefined ? {} : { calling }),
        key,
        name: ofCalling(what, calling, this.words),
        gone,
        come: mayCome.find(({ id }) => id === taken.come)?.id ?? '',
        mayGo: shelvesOf(mayGo, this.words),
        mayCome: shelvesOf(mayCome, this.words),
        takes: seconds > 0 ? this.say('aside.takes', { time: lastingName(seconds, this.say) }) : '',
      };
    })
  );

  protected readonly copies = computed(() =>
    this.sheet().copies.map(({ id, name, seconds, gold, dc }) => ({
      id,
      name,
      takes: this.transloco.translate(
        `${GROUP}.explore.afresh.copyTakes`,
        { time: lastingName(seconds, this.say), gold, dc },
        this.language()
      ),
    }))
  );

  /** The names its book holds, and those it has room for still. */
  protected readonly names = computed(() => {
    const { names } = this.sheet();
    if (!names) return null;
    const count = names.all.filter(({ isIn }) => isIn).length;
    return { ...names, count, isFull: count >= names.most };
  });

  protected turn(who: string, event: Event): void {
    event.stopPropagation();
    this.turned.emit(who);
  }

  protected show(part: Part, event: Event): void {
    event.stopPropagation();
    this.shown.set(part);
  }

  protected close(event: Event): void {
    event.stopPropagation();
    this.closed.emit();
  }

  protected pick(id: string, option: string): void {
    this.chosen.emit({ is: 'pick', id, option });
  }

  protected settle(event: Event): void {
    event.stopPropagation();
    this.chosen.emit({ is: 'settle' });
  }

  protected takeUp(key: string, taken: TakenUp): void {
    this.takenUp.update((all) => ({ ...all, [key]: { ...all[key], ...taken } }));
  }

  protected change({ by, calling, gone, come }: SpellRow, event: Event): void {
    event.stopPropagation();
    if (come) this.chosen.emit({ is: 'spell', by, ...(calling === undefined ? {} : { calling }), gone, come });
  }

  protected copy(spell: string, event: Event): void {
    event.stopPropagation();
    this.chosen.emit({ is: 'copy', spell });
  }

  protected write(who: string, event: Event): void {
    event.stopPropagation();
    this.chosen.emit({ is: 'name', who });
  }

  private readonly words: TranslateFn = (key, params) => this.transloco.translate(key, params, this.language());

  private readonly say: SayOfHand = (key, params) => this.words(`${GROUP}.hand.${key}`, params);
}
