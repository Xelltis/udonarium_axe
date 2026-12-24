import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  PICK_GROUPS,
  type PickGroup,
  pickGroupOf,
  pickLabelOf,
  pickNameOf,
  pickOptionsOf,
  type PickShelf,
  shelvesOf,
} from '@axe/application/adventure/pick-names';
import { RulesLibraryService, type RulesShelf } from '@axe/application/adventure/rules-library.service';
import type { RulesWords } from '@axe/application/adventure/rules-words';
import { heroKeyOf, type HeroPlace, readyOf, type RunDraft, withPick } from '@axe/application/adventure/run-draft';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { Logger } from '@axe/core/logging/logger';
import { type ChoiceMade, KEEP, openTo, sortOfChoice } from '@axe/domain/rules5e/class-choices';
import { AS_TRAINED } from '@axe/domain/rules5e/kits';
import { HIT_POINTS } from '@axe/domain/rules5e/leveling';
import { CALLING } from '@axe/domain/rules5e/multiclass';
import { TranslocoModule } from '@jsverse/transloco';

const GROUP = 'feature.dungeonRun.pick';
/** What a choice is while it is left to chance. */
const LEFT = '';
/** The level everybody sets out from, laid open as somebody looks in. */
const FIRST = 1;

/** One of the ready adventurers who go down, as it is called here. */
interface HeroShown {
  readonly place: HeroPlace;
  readonly name: string;
}

/** One thing somebody chooses, as it is laid out here: what it has where nobody chose is the first of its options. */
interface PickShown {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly shelves: readonly PickShelf[];
}

/** The rules of an edition, and the words they are told in. */
interface RulesRead {
  readonly shelf: RulesShelf;
  readonly words: RulesWords;
}

/** Some of what somebody chooses at one level, under what those are about where there are many. */
interface GroupShown {
  readonly id: PickGroup | '';
  readonly name: string;
  readonly picks: readonly PickShown[];
}

/** What somebody chooses at one level, under what that is called. */
interface LevelShown {
  readonly level: number;
  readonly name: string;
  /** How many there are to choose, and how many of them somebody did. */
  readonly count: string;
  /** Nothing as long as they are folded away. */
  readonly groups: readonly GroupShown[] | null;
}

/**
 * What the ready adventurers who go down have chosen, one of them at a time and level by level, folded away: whatever
 * nobody chooses is drawn, and told here as it is. What they come to on the way down they choose as they come to it.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'run-picks',
  templateUrl: './run-picks.component.html',
  imports: [FormsModule, TranslocoModule],
})
export class RunPicksComponent {
  private readonly library = inject(RulesLibraryService);
  private readonly t = inject(TRANSLATE_FN);

  readonly draft = input.required<RunDraft>();
  /** The seed of the map to be made, which draws what nobody chose. */
  readonly seed = input.required<number>();
  readonly disabled = input(false);

  /** What was chosen before, with what has been chosen now among it. */
  readonly changed = output<Pick<RunDraft, 'picks'>>();

  protected readonly isOpen = signal(false);
  private readonly turnedTo = signal(0);
  /** The levels whose choices are laid open. */
  protected readonly unfolded = signal<ReadonlySet<number>>(new Set([FIRST]));
  /** The rules of an edition and the words they are told in, once somebody has looked in here. */
  private readonly read = signal<RulesRead | null>(null);

  protected readonly heroes = computed((): HeroShown[] => {
    const { party } = this.draft();
    return readyOf(this.draft()).map((place) => {
      const role = this.t(`feature.dungeonRun.role.${place.role}`);
      return { place, name: party[place.role] > 1 ? `${role} ${place.number}` : role };
    });
  });
  /** Which of them is laid out, the last of them where there were more before. */
  protected readonly at = computed(() => Math.min(this.turnedTo(), this.heroes().length - 1));

  protected readonly levels = computed((): LevelShown[] => {
    const [read, draft, hero] = [this.read(), this.draft(), this.heroes()[this.at()]];
    if (!hero || read?.shelf.edition !== draft.edition) return [];
    const all = read.shelf.choicesOf(heroKeyOf(draft, hero.place, this.seed())).filter(isChosenHere);
    const unfolded = this.unfolded();
    return [...new Set(all.map(({ from }) => from))]
      .sort((a, b) => a - b)
      .map((level) => {
        const here = all.filter(({ from }) => from === level);
        const inOrder = [...here].sort((one, other) => rankOf(one) - rankOf(other));
        const said = here.filter(({ isSaid }) => isSaid).length;
        const how = said > 0 ? 'chosen' : here.length > 1 ? 'allDrawn' : 'aloneDrawn';
        return {
          level,
          name: this.t(level > FIRST ? `${GROUP}.level` : `${GROUP}.start`, { level }),
          count: this.t(`${GROUP}.${how}`, { all: here.length, said }),
          groups: unfolded.has(level) ? this.grouped(level, inOrder, all, read) : null,
        };
      });
  });

  constructor() {
    effect(() => {
      const { edition } = this.draft();
      if (!this.isOpen()) return;
      Promise.all([this.library.shelf(edition), this.library.words(edition)]).then(
        ([shelf, words]) => this.read.set({ shelf, words }),
        (error: unknown) => Logger.warn('[Adventure] the rules could not be read', error)
      );
    });
  }

  protected turn(index: number): void {
    this.turnedTo.set(index);
  }

  protected pick(id: string, option: string): void {
    const hero = this.heroes()[this.at()];
    const { picks } = withPick(this.draft(), hero.place, id, option === LEFT ? undefined : option);
    this.changed.emit({ picks });
  }

  protected fold(event: Event): void {
    this.isOpen.set((event.target as HTMLDetailsElement).open);
  }

  protected unfold(level: number, event: Event): void {
    const isOpen = (event.target as HTMLDetailsElement).open;
    this.unfolded.update((all) => new Set([...all].filter((one) => one !== level).concat(isOpen ? level : [])));
  }

  /** What there is to choose at a level: that of the first, which is the most by far, by what it is about. */
  private grouped(
    level: number,
    here: readonly ChoiceMade[],
    all: readonly ChoiceMade[],
    read: RulesRead
  ): readonly GroupShown[] {
    const laidOut = (some: readonly ChoiceMade[]) => some.map((one) => this.laidOut(one, all, read));
    if (level > FIRST) return [{ id: '', name: '', picks: laidOut(here) }];
    return PICK_GROUPS.map((id) => ({
      id,
      name: this.t(`${GROUP}.group.${id}`),
      picks: laidOut(here.filter((one) => pickGroupOf(one) === id)),
    })).filter(({ picks }) => picks.length > 0);
  }

  private laidOut(one: ChoiceMade, all: readonly ChoiceMade[], { shelf, words }: RulesRead): PickShown {
    const { id, are, value, isSaid } = one;
    const plain = one.of.includes(KEEP) ? KEEP : AS_TRAINED;
    const left =
      isSaid || value === plain
        ? this.t(`${GROUP}.of.${plain}`)
        : this.t(`${GROUP}.drawn`, { name: pickNameOf(value, are, this.t, words) });
    const open = openTo(one, all, (other) => other.isSaid).filter((option) => option !== plain);
    const options = pickOptionsOf(open, are, this.t, words, shelf.spellOf);
    return {
      id,
      label: pickLabelOf(one, this.t),
      value: isSaid && value !== plain ? value : LEFT,
      shelves: shelvesOf([{ id: LEFT, name: left }, ...options], this.t),
    };
  }
}

/**
 * Where a choice of a level is laid out among the rest of it: the calling gone on in first, as what else there is to
 * choose goes by that, and what is given up for something else last.
 */
function rankOf({ id, isTrade }: ChoiceMade): number {
  if (sortOfChoice(id) === CALLING) return -1;
  return isTrade ? 1 : 0;
}

/**
 * Whether something is chosen before anybody goes down: not what is put in place of it as a level comes, but where that
 * may be better than what was open before; nor what is only kept count of, nor how each level brings its hit points,
 * which is chosen for all of them at once.
 */
function isChosenHere({ id, of, isTrade, lifts, isKept }: ChoiceMade): boolean {
  if (isKept || (isTrade && !lifts)) return false;
  return of.length > 1 && (id === HIT_POINTS || sortOfChoice(id) !== HIT_POINTS);
}
