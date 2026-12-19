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
import { RulesLibraryService, type RulesShelf } from '@axe/application/adventure/rules-library.service';
import type { RulesWords } from '@axe/application/adventure/rules-words';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { Logger } from '@axe/core/logging/logger';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { creatureOfPiece } from '@axe/domain/adventure/run-board';
import { readRunPouch, wornBy } from '@axe/domain/adventure/run-pouch';
import { readMarks } from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  gearRefusal,
  type MagicItem,
  magicItemOf,
  mayRead,
  MOST_ATTUNED,
  potionOf,
  takenOffFor,
} from '@axe/domain/rules5e/magic-items';
import { asRulesEdition, type Creature } from '@axe/domain/rules5e/rules-data';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import { TranslocoModule } from '@jsverse/transloco';

/** One of the party, as far as what they carry goes. */
interface Holder {
  readonly mark: string;
  readonly name: string;
  readonly creature: Creature;
  readonly hp: number;
  readonly most: number;
  readonly worn: readonly { readonly id: string; readonly name: string; readonly does: string }[];
  /** Whether this seat may say what they do. */
  readonly isMine: boolean;
}

/** Something in the pouch, and how many of it there are. */
interface Held extends MagicItem {
  readonly count: number;
  readonly said: string;
  readonly does: string;
  /** Who of the party can make a scroll out, in a line. */
  readonly readers?: string;
}

/** One of the party something in the pouch may be for, and why it is not, or what comes of it. */
interface Choice {
  readonly mark: string;
  readonly name: string;
  readonly note: string;
  readonly isOpen: boolean;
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
 * them and a thing to wear put on by one, while no fight is on.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'run-pouch',
  templateUrl: './run-pouch.component.html',
  imports: [NgTemplateOutlet, TranslocoModule],
})
export class RunPouchComponent {
  private readonly adventure = inject(AdventureRunService);
  private readonly injector = inject(Injector);
  private readonly library = inject(RulesLibraryService);
  private readonly names = inject(PieceNameService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly store = inject(ObjectStore);
  private readonly t = inject(TRANSLATE_FN);

  private readonly whoFor = viewChild<ElementRef<HTMLElement>>('whoFor');

  private readonly books = signal<{ readonly shelf: RulesShelf; readonly words: RulesWords } | null>(null);
  private readonly edition = computed(() => asRulesEdition(this.adventure.run()?.edition));
  private readonly pouch = computed(() => readRunPouch(this.adventure.run()?.pouch));

  protected readonly isFighting = this.adventure.isFighting;
  protected readonly gold = computed(() => this.pouch().gold);

  protected readonly holders = computed<readonly Holder[]>(() => {
    const run = this.adventure.run();
    const books = this.books();
    if (!run || !books) return [];
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const named = piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter));
    return readMarks(run.heroes).flatMap((mark) => {
      const piece = named.get(mark);
      if (!piece) return [];
      this.objectChange.versionOf(piece.identifier)();
      const worn = wornBy(this.pouch(), mark);
      const creature = creatureOfPiece(piece, books.shelf, worn);
      if (!creature) return [];
      const hp = rulesFieldOf(piece, 'hp');
      return [
        {
          mark,
          name: this.names.shown(piece),
          creature,
          hp: Math.max(0, Number(hp?.currentValue) || 0),
          most: Math.max(1, Number(hp?.value) || 1),
          worn: worn.map((id) => ({ id, name: books.words.item(id), does: books.words.itemDoes(id) })),
          isMine: this.adventure.mayPlay(piece),
        },
      ];
    });
  });

  protected readonly wearers = computed(() => this.holders().filter(({ worn }) => worn.length > 0));

  protected readonly items = computed<readonly Held[]>(() => {
    const books = this.books();
    if (!books) return [];
    const { words } = books;
    return Object.entries(this.pouch().items)
      .flatMap(([id, count]): Held[] => {
        const item = magicItemOf(id);
        if (!item) return [];
        const readers = item.sort === 'scroll' ? { readers: this.readersOf(books.shelf, item) } : {};
        return [{ ...item, count, said: words.item(id), does: words.itemDoes(id), ...readers }];
      })
      .sort((a, b) => SORTS.indexOf(a.sort) - SORTS.indexOf(b.sort) || a.said.localeCompare(b.said));
  });

  /** What is being given to somebody, by what it goes by. */
  private readonly chosen = signal('');
  /** The same, while there is any of it. */
  protected readonly taken = computed(() => this.items().find(({ id }) => id === this.chosen()) ?? null);

  /** Who what was chosen may be for. */
  protected readonly choices = computed<readonly Choice[]>(() => {
    const item = this.taken();
    const words = this.books()?.words;
    if (!item || !words) return [];
    return this.holders()
      .filter(({ isMine }) => isMine)
      .map((one) => (item.sort === 'potion' ? this.drinks(item, one) : this.wears(item, one, words)));
  });

  constructor() {
    effect(() => {
      const edition = this.edition();
      untracked(() => void this.read(edition));
    });
  }

  protected iconOf({ sort }: Held): string {
    return ICONS[sort];
  }

  protected choose({ id, sort, thrown }: Held): void {
    if (this.isFighting() || sort === 'scroll' || thrown) return;
    this.chosen.update((now) => (now === id ? '' : id));
    const shown = () => this.whoFor()?.nativeElement.scrollIntoView?.({ block: 'nearest' });
    afterNextRender(shown, { injector: this.injector });
  }

  protected give({ mark }: Choice): void {
    const item = this.taken();
    if (!item) return;
    this.adventure.ask(item.sort === 'potion' ? 'drink' : 'putOn', mark, item.id);
    if (item.sort === 'gear') this.chosen.set('');
  }

  protected takeOff({ mark }: Holder, id: string): void {
    this.adventure.ask('takeOff', mark, id);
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

  private drinks(item: Held, { mark, name, hp, most }: Holder): Choice {
    const isFull = hp >= most;
    const heals = potionOf(item).kind === 'heal';
    return {
      mark,
      name,
      note: heals && isFull ? this.said('full') : this.said('hp', { hp, most }),
      isOpen: !(heals && isFull),
    };
  }

  private wears({ id }: Held, { mark, name, creature, worn }: Holder, words: RulesWords): Choice {
    const on = worn.map((one) => one.id);
    const refusal = gearRefusal(creature, on, id, this.edition());
    if (refusal) return { mark, name, note: this.said(`refused.${refusal}`, { most: MOST_ATTUNED }), isOpen: false };
    const off = takenOffFor(on, id).map((one) => words.item(one));
    const note = off.length > 0 ? this.said('swaps', { what: off.join(this.t('feature.dungeonRun.rules.comma')) }) : '';
    return { mark, name, note, isOpen: true };
  }

  private said(key: string, params: Record<string, number | string> = {}): string {
    return this.t(`feature.dungeonRun.pouch.${key}`, params);
  }
}
