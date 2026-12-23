import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AtHandService } from '@axe/application/adventure/at-hand.service';
import { RulesLibraryService, type RulesShelf } from '@axe/application/adventure/rules-library.service';
import type { RulesWords } from '@axe/application/adventure/rules-words';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import type { PartyDoing } from '@axe/core/event/domain-events';
import { Logger } from '@axe/core/logging/logger';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { creatureOfPiece } from '@axe/domain/adventure/run-board';
import {
  attunedTo,
  focusBar,
  focusOf,
  gearAtWork,
  type GearBar,
  isStuck,
  wearingBar,
} from '@axe/domain/adventure/run-gear';
import {
  type FocusEnd,
  type GearFocus,
  readRunPouch,
  type RunPouch,
  wornBy,
  writeFocus,
} from '@axe/domain/adventure/run-pouch';
import { readFightersKept, readMarks } from '@axe/domain/adventure/run-records';
import { pouchAsWorn } from '@axe/domain/adventure/run-souls';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ownAmmoIn } from '@axe/domain/rules5e/ammo';
import { type Coatable, coatablesOf, coatingAsked } from '@axe/domain/rules5e/coating';
import { mostAttunedOf } from '@axe/domain/rules5e/device-lore';
import { isHooved } from '@axe/domain/rules5e/hooves';
import type { ItemState } from '@axe/domain/rules5e/item-charges';
import { isUnknown, trueName } from '@axe/domain/rules5e/item-names';
import {
  isAttuned,
  itemBehind,
  type MagicItem,
  mayAttune,
  mayRead,
  placeOf,
  potionOf,
  storesOf,
  takenOffFor,
} from '@axe/domain/rules5e/magic-items';
import { isInJar } from '@axe/domain/rules5e/magic-jar';
import { asRulesEdition, type Creature } from '@axe/domain/rules5e/rules-data';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import { TranslocoModule } from '@jsverse/transloco';

/** Something one of the party has on them, and how it stands with them. */
interface Worn {
  readonly id: string;
  /** What it is told from the others by on the page, which says nothing of what nobody knows. */
  readonly key: string;
  readonly name: string;
  readonly does: string;
  /** How much is left in it, where it does anything only so often. */
  readonly left: string;
  /** Whether they are attuned to it, or are not and it asks for that, or nobody knows what it is; blank for the rest. */
  readonly bond: 'attuned' | 'unattuned' | 'unknown' | '';
  /** Whether its curse keeps it on them. */
  readonly isStuck: boolean;
}

/** One of the party, as far as what they carry goes. */
interface Holder {
  readonly mark: string;
  readonly name: string;
  readonly creature: Creature;
  readonly hp: number;
  readonly most: number;
  readonly worn: readonly Worn[];
  /** How many things they are attuned to of how many they may be, and what they give their next short rest to. */
  readonly bonds: string;
  /** What they have left to shoot of their own, in a line; blank for nothing. */
  readonly quiver: string;
  /** What of theirs an oil may be put on. */
  readonly coatables: readonly Coatable[];
  /** Whether this seat may say what they do, and they have a body to do it with. */
  readonly isMine: boolean;
}

/** Something in the pouch, and how many of it there are. */
interface Held extends Omit<MagicItem, 'id'> {
  readonly id: string;
  /** What it is told from the others by on the page, which says nothing of what nobody knows. */
  readonly key: string;
  readonly isUnknown: boolean;
  readonly count: number;
  readonly said: string;
  readonly does: string;
  /** How much is left in those that are not as good as new. */
  readonly left: string;
  /** Who of the party can make a scroll out, in a line. */
  readonly readers?: string;
}

/** One of the party something in the pouch may be for, and why it is not, or what comes of it. */
interface Choice {
  readonly mark: string;
  readonly name: string;
  readonly note: string;
  readonly isOpen: boolean;
  /** What of theirs it is for, where it is put on something. */
  readonly on?: string;
}

/** One thing that may be done with something in the pouch, and who may do it. */
interface Doing {
  readonly is: 'given' | 'used' | FocusEnd;
  /** What is asked of whoever chooses. */
  readonly asks: string;
  readonly choices: readonly Choice[];
}

const ICONS: Readonly<Record<MagicItem['sort'], string>> = {
  potion: 'science',
  gear: 'shield',
  scroll: 'menu_book',
};

/** What order things are listed in: what is drunk before what is worn, and what is only read last. */
const SORTS: readonly MagicItem['sort'][] = ['potion', 'gear', 'scroll'];

/**
 * What the party carries between them and what each of them wears out of it: a potion is given to one of
 * them, a thing to wear put on by one, and the rest taken up by one to be used, while no fight is on.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'run-pouch',
  templateUrl: './run-pouch.component.html',
  imports: [NgTemplateOutlet, TranslocoModule],
})
export class RunPouchComponent {
  private readonly adventure = inject(AdventureRunService);
  private readonly atHand = inject(AtHandService);
  private readonly injector = inject(Injector);
  private readonly library = inject(RulesLibraryService);
  private readonly names = inject(PieceNameService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly store = inject(ObjectStore);
  private readonly t = inject(TRANSLATE_FN);

  private readonly whoFor = viewChild<ElementRef<HTMLElement>>('whoFor');

  private readonly books = signal<{ readonly shelf: RulesShelf; readonly words: RulesWords } | null>(null);
  private readonly edition = computed(() => asRulesEdition(this.adventure.run()?.edition));
  /** What the party has, what is worn told of whoever has it on them now (see `pouchAsWorn`). */
  private readonly pouch = computed(() => {
    const run = this.adventure.run();
    return pouchAsWorn(readRunPouch(run?.pouch), run ? readFightersKept(run.fighters) : {});
  });

  protected readonly isFighting = this.adventure.isFighting;
  protected readonly gold = computed(() => this.pouch().gold);
  /** The silver and the copper besides the gold, for each sort there is any of. */
  protected readonly change = computed(() => {
    const copper = this.pouch().change ?? 0;
    const sorts = [
      { sort: 'silver', count: Math.floor(copper / 10) },
      { sort: 'copper', count: copper % 10 },
    ];
    return sorts.filter(({ count }) => count > 0);
  });

  protected readonly holders = computed<readonly Holder[]>(() => {
    const run = this.adventure.run();
    const books = this.books();
    if (!run || !books) return [];
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const named = piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter));
    const kept = readFightersKept(run.fighters);
    const edition = this.edition();
    return readMarks(run.heroes).flatMap((mark) => {
      const piece = named.get(mark);
      if (!piece) return [];
      this.objectChange.versionOf(piece.identifier)();
      const pouch = this.pouch();
      const creature = creatureOfPiece(piece, books.shelf, gearAtWork(pouch, mark, edition));
      if (!creature) return [];
      const hp = rulesFieldOf(piece, 'hp');
      const shooter = { creature, quiver: kept[mark]?.quiver, effects: kept[mark]?.effects ?? [] };
      const shots = Object.fromEntries(ownAmmoIn(shooter).map(({ id, count }) => [id, count]));
      return [
        {
          mark,
          name: this.names.shown(piece),
          creature,
          hp: Math.max(0, Number(hp?.currentValue) || 0),
          most: Math.max(1, Number(hp?.value) || 1),
          worn: wornBy(pouch, mark).map((id, at) => this.wornAs(pouch, mark, id, at, books.words, kept[mark]?.used)),
          bonds: this.bondsOf(pouch, mark, creature, books.words),
          quiver: books.words.shots(shots),
          coatables: coatablesOf({ edition }, shooter),
          isMine: this.adventure.mayPlay(piece) && !isInJar({ effects: shooter.effects }),
        },
      ];
    });
  });

  /** The animals of the party that horseshoes go on, which wear nothing else of what is magic. */
  private readonly shod = computed<readonly Holder[]>(() =>
    (this.atHand.shopping()?.board.cast ?? []).flatMap(({ ally, mark, piece, fighter }) =>
      ally && !fighter.dead && isHooved(fighter.creature)
        ? [
            {
              mark,
              name: this.names.shown(piece),
              creature: fighter.creature,
              hp: fighter.hp,
              most: fighter.maxHp,
              worn: [],
              bonds: '',
              quiver: '',
              coatables: [],
              isMine: this.adventure.mayPlay(piece),
            },
          ]
        : []
    )
  );

  protected readonly wearers = computed(() =>
    this.holders().filter(({ worn, quiver }) => worn.length > 0 || quiver !== '')
  );

  protected readonly items = computed<readonly Held[]>(() => {
    const books = this.books();
    if (!books) return [];
    const { words } = books;
    const { items, kept = {} } = this.pouch();
    return Object.entries(items)
      .flatMap(([id, count], at): Held[] => {
        const item = itemBehind(id);
        if (!item) return [];
        const isHidden = isUnknown(id);
        const readers = item.sort === 'scroll' && !isHidden ? { readers: this.readersOf(books.shelf, item) } : {};
        const left = (kept[id] ?? []).map((state) => this.leftIn(id, state)).filter((one) => one !== '');
        return [
          {
            ...item,
            id,
            key: isHidden ? `unknown-${at}` : id,
            isUnknown: isHidden,
            count,
            said: words.item(id),
            does: words.itemDoes(id),
            left: left.join(this.t('feature.dungeonRun.rules.comma')),
            ...readers,
          },
        ];
      })
      .sort((a, b) => SORTS.indexOf(a.sort) - SORTS.indexOf(b.sort) || a.said.localeCompare(b.said));
  });

  /** What is being given to somebody, by what it goes by. */
  private readonly chosen = signal('');
  /** The same, while there is any of it. */
  protected readonly taken = computed(() => this.items().find(({ id }) => id === this.chosen()) ?? null);

  /** What may be done with what was chosen, and by whom. */
  protected readonly doings = computed<readonly Doing[]>(() => {
    const item = this.taken();
    const words = this.books()?.words;
    if (!item || !words) return [];
    const mine = this.holders().filter(({ isMine }) => isMine);
    const focuses = (['learn', 'attune'] as const).map((to): Doing => {
      const choices = mine.flatMap((one) => this.focuses({ id: item.id, to }, one, words));
      return { is: to, asks: said(to === 'learn' ? 'whoLearns' : 'whoAttunes'), choices };
    });
    return [
      { is: 'given' as const, asks: askedFor(item), choices: this.givenTo(item, mine, words) },
      { is: 'used' as const, asks: said('whoUses'), choices: this.usedBy(item) },
      ...focuses,
    ].filter(({ choices }) => choices.length > 0);
  });

  /** Whether what was chosen can be told by its taste, and by whom. */
  protected readonly taster = computed(() => {
    const item = this.taken();
    if (!item?.isUnknown || item.sort !== 'potion' || item.thrown || item.arms === 'shot') return null;
    return this.holders().find(({ isMine, hp }) => isMine && hp > 0) ?? null;
  });

  /** Whether this seat may be shown what those of the party do not know, and whether it is. */
  protected readonly maySeeTruth = computed(
    () => this.permission.canSeeHidden() && this.items().some((one) => one.isUnknown)
  );
  protected readonly isTruthShown = signal(false);

  constructor() {
    effect(() => {
      const edition = this.edition();
      untracked(() => void this.read(edition));
    });
  }

  protected iconOf({ sort }: Held): string {
    return ICONS[sort];
  }

  /** What something nobody knows is, for the seat that leads the adventure. */
  protected truthOf({ id, isUnknown: isHidden }: Held): string {
    if (!isHidden || !this.maySeeTruth() || !this.isTruthShown()) return '';
    return this.said('truth', { what: this.books()?.words.item(trueName(id)) ?? '' });
  }

  /** Whether there is anything to be done with something with no fight on but to throw, shoot or read it in one. */
  protected isOpenable(item: Held): boolean {
    const { sort, thrown, arms, isUnknown: isHidden } = item;
    const isForSomebody = isHidden || (sort !== 'scroll' && !thrown && arms !== 'shot');
    return !this.isFighting() && (isForSomebody || this.usedBy(item).length > 0);
  }

  protected choose(item: Held): void {
    if (!this.isOpenable(item)) return;
    const { id } = item;
    this.chosen.update((now) => (now === id ? '' : id));
    const shown = () => this.whoFor()?.nativeElement.scrollIntoView?.({ block: 'nearest' });
    afterNextRender(shown, { injector: this.injector });
  }

  protected give({ is }: Doing, { mark, on }: Choice): void {
    const item = this.taken();
    if (!item) return;
    const { id, sort } = item;
    if (is === 'used') {
      this.atHand.takeOut(mark, id);
      return;
    }
    if (is !== 'given') {
      this.ask('focus', mark, writeFocus({ id, to: is }));
      return;
    }
    if (on !== undefined) {
      this.ask('coat', mark, coatingAsked(id, on));
      return;
    }
    this.ask(sort === 'potion' ? 'drink' : 'putOn', mark, id);
    if (sort === 'gear') this.chosen.set('');
  }

  protected taste({ mark }: Holder): void {
    this.ask('taste', mark, '');
  }

  protected takeOff({ mark }: Holder, id: string): void {
    this.ask('takeOff', mark, id);
  }

  private ask(doing: PartyDoing, mark: string, what: string): void {
    this.adventure.ask(doing, mark, what);
  }

  private async read(edition: RulesShelf['edition']): Promise<void> {
    try {
      const [shelf, words] = await Promise.all([this.library.shelf(edition), this.library.words(edition)]);
      if (this.edition() === edition) this.books.set({ shelf, words });
    } catch (error) {
      Logger.warn('[Adventure] the rules could not be read', error);
    }
  }

  private readersOf(shelf: RulesShelf, { of }: MagicItem): string {
    const spell = shelf.spellOf(of);
    const who = spell ? this.holders().filter(({ creature }) => mayRead(creature, spell)) : [];
    if (who.length < 1) return this.t('feature.dungeonRun.pouch.noReader');
    return this.t('feature.dungeonRun.pouch.readers', {
      names: who.map(({ name }) => name).join(this.t('feature.dungeonRun.rules.comma')),
    });
  }

  /** How something one of the party has on them stands with them. */
  private wornAs(
    pouch: RunPouch,
    mark: string,
    id: string,
    at: number,
    words: RulesWords,
    used: Readonly<Record<string, number>> = {}
  ): Worn {
    const edition = this.edition();
    const isHidden = isUnknown(id);
    const needs = !isHidden && isAttuned(id, edition);
    const state = Object.fromEntries(
      [...storesOf(id, edition).keys()].map((name) => [name, { used: used[name] ?? 0 }])
    );
    return {
      id,
      key: isHidden ? `unknown-${at}` : id,
      name: words.item(id),
      does: words.itemDoes(id),
      left: isHidden ? '' : this.leftIn(id, state),
      bond: isHidden ? 'unknown' : !needs ? '' : attunedTo(pouch, mark, edition).includes(id) ? 'attuned' : 'unattuned',
      isStuck: isStuck(pouch, mark, id),
    };
  }

  /** How much is left in every store of something, as it stands. */
  private leftIn(id: string, state: ItemState): string {
    return [...storesOf(id, this.edition())]
      .map(([name, { most, minutes }]) => {
        const left = Math.max(0, most - (state[name]?.used ?? 0));
        return this.said(minutes ? 'minutesLeft' : 'left', { left, most });
      })
      .join(this.t('feature.dungeonRun.rules.comma'));
  }

  /** What one of the party is attuned to and gives their next short rest to, in a line; blank for neither. */
  private bondsOf(pouch: RunPouch, mark: string, creature: Creature, words: RulesWords): string {
    const count = attunedTo(pouch, mark, this.edition()).length;
    const focus = focusOf(pouch, mark);
    return [
      count > 0 ? this.said('bonds', { count, most: mostAttunedOf(creature, this.edition()) }) : '',
      focus ? this.said(`focus.${focus.to}`, { what: words.item(focus.id) }) : '',
    ]
      .filter((one) => one !== '')
      .join(this.t('feature.dungeonRun.rules.comma'));
  }

  /** Who something may be given to, to drink it, wear it or put it on what is theirs. */
  private givenTo(item: Held, mine: readonly Holder[], words: RulesWords): readonly Choice[] {
    if (item.arms === 'coats' && !item.isUnknown) return mine.flatMap((one) => this.coats(one, words));
    if (placeOf(item) === 'hooves') {
      return this.shod()
        .filter(({ isMine }) => isMine)
        .map((one) => this.wears(item, one, words));
    }
    if (item.sort === 'gear') return mine.map((one) => this.wears(item, one, words));
    if (item.sort !== 'potion' || item.thrown || item.arms) return [];
    return mine.map((one) => this.drinks(item, one));
  }

  /** Who may use something by what they do themselves, but for what is given to somebody instead. */
  private usedBy(item: Held): readonly Choice[] {
    if (item.sort === 'potion' && !item.thrown) return [];
    return this.atHand.usersOf(item.id).map((one) => ({ ...one, note: '', isOpen: true }));
  }

  /** One of the party as they may give their next short rest to something, or none of them where that is not for them. */
  private focuses(focus: GearFocus, { mark, name, creature }: Holder, words: RulesWords): Choice[] {
    const pouch = this.pouch();
    const bar = focusBar(pouch, mark, creature, focus, this.edition());
    if (bar !== null && bar !== 'attuned') return [];
    const now = focusOf(pouch, mark);
    const isIt = now?.id === focus.id && now.to === focus.to;
    const note = bar
      ? this.refused(bar, creature)
      : isIt
        ? this.said('focusSet')
        : now
          ? this.said(`focus.${now.to}`, { what: words.item(now.id) })
          : '';
    return [{ mark, name, note, isOpen: bar === null && !isIt }];
  }

  private refused(bar: GearBar, creature: Creature): string {
    return this.said(`refused.${bar}`, { most: mostAttunedOf(creature, this.edition()) });
  }

  private drinks(item: Held, { mark, name, hp, most }: Holder): Choice {
    const isFull = hp >= most;
    const heals = !item.isUnknown && potionOf(item).kind === 'heal';
    return {
      mark,
      name,
      note: heals && isFull ? this.said('full') : this.said('hp', { hp, most }),
      isOpen: !(heals && isFull),
    };
  }

  private coats({ mark, name, coatables }: Holder, words: RulesWords): Choice[] {
    return coatables.map(({ id, count }) => ({
      mark,
      name,
      note: count === undefined ? words.action(id) : words.shots({ [id]: count }),
      isOpen: true,
      on: id,
    }));
  }

  private wears({ id, isUnknown: isHidden }: Held, { mark, name, creature }: Holder, words: RulesWords): Choice {
    const edition = this.edition();
    const pouch = this.pouch();
    const bare = creature.bare ?? creature;
    const bar = wearingBar(pouch, mark, creature.unenchanted ?? creature, id, edition);
    if (bar) return { mark, name, note: this.refused(bar, creature), isOpen: false };
    const off = takenOffFor(wornBy(pouch, mark), id).map((one) => words.item(one));
    const attuned = attunedTo(pouch, mark, edition);
    const isBonded = isHidden || !isAttuned(id, edition) || attuned.includes(id);
    const note = [
      off.length > 0 ? this.said('swaps', { what: off.join(this.t('feature.dungeonRun.rules.comma')) }) : '',
      isBonded ? '' : this.said(mayAttune(bare, id, edition, attuned) ? 'asksAttuning' : 'cannotAttune'),
    ].filter((one) => one !== '');
    return { mark, name, note: note.join(this.t('feature.dungeonRun.rules.comma')), isOpen: true };
  }

  private said(key: string, params: Record<string, number | string> = {}): string {
    return this.t(said(key), params);
  }
}

/** What is asked for something in the pouch to be given to somebody. */
function askedFor({ sort, arms, isUnknown: isHidden }: Held): string {
  return said(arms && !isHidden ? 'whoCoats' : sort === 'potion' ? 'whoDrinks' : 'whoWears');
}

function said(key: string): string {
  return `feature.dungeonRun.pouch.${key}`;
}
