import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureShopService } from '@axe/application/adventure/adventure-shop.service';
import { AtHandService } from '@axe/application/adventure/at-hand.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { equippedOf } from '@axe/domain/adventure/run-board';
import { coinsIn } from '@axe/domain/adventure/run-pouch';
import { readRunOptions } from '@axe/domain/adventure/run-records';
import { countHad, type SaleBar, thingsHad, type TradeWay, writeTrade } from '@axe/domain/adventure/trade';
import { isLaden } from '@axe/domain/rules5e/burdens';
import { materialsWanted } from '@axe/domain/rules5e/spell-materials';
import {
  type Market,
  soldFor,
  type Ware,
  WARE_SHELVES,
  wareOf,
  type WareShelf,
  waresOf,
  weightFor,
} from '@axe/domain/rules5e/wares';
import { RunChoiceComponent } from '@axe/features/dungeon-run/run-choice/run-choice.component';
import {
  buyable,
  type BuyBar,
  comesTo,
  type Counted,
  counted,
  sellable,
  SHOP_MARKETS,
  SHOP_WAYS,
  type ShopWay,
  silverable,
  silvering,
  stockKey,
} from '@axe/features/dungeon-run/run-shop/shop-rows';
import { TranslocoModule } from '@jsverse/transloco';

const GROUP = 'feature.dungeonRun.shop';
/** How many rows are laid out at once, for a shelf of hundreds of scrolls not to hold everything up. */
const ROWS_AT_ONCE = 40;
/** What stands before what a row is found by that is not to be sold, whose name nobody is to know. */
const HIDDEN = 'unknown';

/** One thing on a page of the shop, folded. */
interface ShopRow {
  readonly id: string;
  /** What it is found by on the page, which says nothing of what nobody knows. */
  readonly key: string;
  readonly name: string;
  readonly ware?: Ware;
  /** What a lot of it costs, or what all there is of it brings. */
  readonly price: string;
  /** Whose spells ask for it, or how many of it there are. */
  readonly note: string;
}

/** What there is to do with the thing that is unfolded. */
interface ShopDoing extends Counted {
  readonly count: number;
  readonly price: string;
  readonly bar?: BuyBar | SaleBar;
}

/**
 * The shop the party goes to between two floors, in place of the rest of the panel of the adventure: what the books
 * have a price for is bought and sold here out of the one purse, weapons are silvered by the older book, and whoever
 * leads the adventure hands things over for nothing.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'run-shop',
  templateUrl: './run-shop.component.html',
  imports: [FormsModule, RunChoiceComponent, TranslocoModule],
  providers: [AtHandService],
})
export class RunShopComponent {
  private readonly adventure = inject(AdventureRunService);
  private readonly names = inject(PieceNameService);
  private readonly shop = inject(AdventureShopService);
  private readonly t = inject(TRANSLATE_FN);
  protected readonly shopping = inject(AtHandService).shopping;

  /** The party goes back to its adventure. */
  readonly closed = output();

  protected readonly way = signal<ShopWay>('buy');
  protected readonly shelf = signal<WareShelf>('gear');
  protected readonly query = signal('');
  /** Whether whoever leads the adventure hands things over for nothing. */
  protected readonly isFree = signal(false);
  protected readonly coins = signal<number | null>(null);
  private readonly shown = signal(ROWS_AT_ONCE);

  protected readonly markets = SHOP_MARKETS;
  /** Money given to the party, and money taken from it. */
  protected readonly givesAndTakes = [1, -1] as const;
  private readonly edition = computed(() => this.shopping()?.board.shelf.edition);
  protected readonly isNewer = computed(() => this.edition() === '5.2.1');
  protected readonly ways = computed(() =>
    SHOP_WAYS.filter((way) => way !== 'silver' || !this.isNewer()).map((value) => ({
      value,
      labelKey: `${GROUP}.way.${value}`,
    }))
  );
  protected readonly isHanded = computed(() => this.isFree() && this.way() === 'buy' && !!this.shopping()?.isLed);
  protected readonly options = computed(() => readRunOptions(this.adventure.run()?.options));

  /** Those of the party this seat trades for, by the names they go by here. */
  protected readonly people = computed(
    () => this.shopping()?.buyers.map(({ mark, piece }) => ({ mark, name: this.names.shown(piece) })) ?? []
  );
  protected readonly who = linkedSignal<readonly { mark: string }[], string>({
    source: this.people,
    computation: (all, last) => (all.find(({ mark }) => mark === last?.value) ?? all[0])?.mark ?? '',
  });

  /** What whoever trades has, and what trades go by. */
  private readonly trade = computed(() => {
    const shopping = this.shopping();
    const one = shopping?.buyers.find(({ mark }) => mark === this.who());
    if (!shopping || !one) return null;
    const { board } = shopping;
    const trader = this.shop.traderOf(board, one);
    return { board, trader, rules: this.shop.rulesOf(board), load: this.shop.loadOf(board) };
  });

  protected readonly purse = computed(() => {
    const { board, trader } = this.trade() ?? {};
    return board && trader ? board.words.price(coinsIn(trader.pouch)) : '';
  });

  protected readonly burden = computed(() => {
    const load = this.trade()?.load;
    if (!load) return null;
    const [now, most] = [load.load, load.most].map((pounds) => Math.round(pounds).toLocaleString('en-US'));
    return { now, most, share: load.most > 0 ? Math.min(1, load.load / load.most) : 1, isLaden: isLaden(load) };
  });

  private readonly key = computed(() => {
    const shopping = this.shopping();
    return shopping ? stockKey(shopping) : '';
  });

  /** Everything there is to buy, and which spells of the party ask for it. */
  private readonly stock = computed(() => {
    const isHanded = this.isHanded();
    const shopping = this.key() ? untracked(this.shopping) : null;
    if (!shopping) return null;
    const { shelf, cast, run } = shopping.board;
    const party = equippedOf(cast);
    const { market } = readRunOptions(run.options);
    return {
      wares: waresOf({ edition: shelf.edition, party, market, spells: shelf.spells, isHanded }),
      wanted: materialsWanted(shelf.edition, party, shelf.spellOf),
    };
  });

  protected readonly shelves = computed(() => {
    const filled = new Set(this.stock()?.wares.map(({ shelf }) => shelf));
    return WARE_SHELVES.filter((shelf) => filled.has(shelf));
  });

  private readonly rows = computed<readonly ShopRow[]>(() => {
    const at = this.trade();
    const query = this.query().trim().toLocaleLowerCase();
    if (!at) return [];
    const rows = this.way() === 'buy' ? this.forSale(query === '') : this.had();
    return query === '' ? rows : rows.filter(({ name }) => name.toLocaleLowerCase().includes(query));
  });
  protected readonly laidOut = computed(() => this.rows().slice(0, this.shown()));
  protected readonly isMore = computed(() => this.rows().length > this.shown());
  protected readonly isEmpty = computed(() => this.rows().length < 1);

  /** What is unfolded, for as long as it is on the page. */
  protected readonly opened = signal('');
  private readonly wantedCount = signal(1);

  /** What there is to do with what is unfolded. */
  protected readonly doing = computed<ShopDoing | null>(() => {
    const at = this.trade();
    const row = this.rows().find(({ id }) => id === this.opened());
    if (!at || !row) return null;
    const way = this.way();
    const may =
      way === 'buy' && row.ware
        ? buyable(at.trader, row.ware, at.load)
        : way === 'silver'
          ? silvering(at.trader, row.id, at.rules)
          : sellable(at.trader, row.id, at.rules);
    const count = Math.max(Math.min(may.step, may.most), Math.min(may.most, this.wantedCount()));
    const price = row.ware ? at.board.words.price(comesTo(way, row.ware, count)) : '';
    const isPoor = way === 'silver' && row.ware && comesTo(way, row.ware, count) > coinsIn(at.trader.pouch);
    return { ...may, count, price, ...(isPoor ? { bar: 'poor' as const } : {}) };
  });

  protected doesOf({ id, ware }: ShopRow): string {
    const words = this.trade()?.board.words;
    if (!words) return '';
    const pounds = ware ? weightFor(ware, ware.lot) : 0;
    const weighs =
      pounds > 0 ? this.t('feature.dungeonRun.rules.pounds', { count: Math.round(pounds * 100) / 100 }) : '';
    return [words.wareDoes(id), weighs].filter((one) => one !== '').join(this.t('feature.dungeonRun.rules.comma'));
  }

  private forSale(isByShelf: boolean): ShopRow[] {
    const { words } = this.trade()!.board;
    const { wares, wanted } = this.stock() ?? { wares: [], wanted: new Map<string, readonly string[]>() };
    const on = isByShelf ? wares.filter(({ shelf }) => shelf === this.shelf()) : wares;
    const comma = this.t(`feature.dungeonRun.hand.listed`);
    const rows = on.map((ware): ShopRow => {
      const spells = wanted
        .get(ware.id)
        ?.map((id) => words.spell(id))
        .join(comma);
      return {
        id: ware.id,
        key: ware.id,
        name: words.wares(ware.id, ware.lot),
        ware,
        price: ware.cost > 0 ? words.price(ware.cost) : '',
        note: spells ? this.t(`${GROUP}.forSpells`, { spells }) : '',
      };
    });
    return [...rows.filter(({ note }) => note !== ''), ...rows.filter(({ note }) => note === '')];
  }

  private had(): ShopRow[] {
    const { board, trader, rules } = this.trade()!;
    const { words } = board;
    const ids = this.way() === 'silver' ? silverable(trader, rules) : thingsHad(trader);
    return ids.map((id, at) => {
      const ware = wareOf(id, rules.edition, rules.spellOf);
      const { most, bar } = sellable(trader, id, rules);
      const isUnknown = bar === 'unknown';
      return {
        id,
        key: isUnknown ? `${HIDDEN}-${at}` : id,
        name: words.wares(id, countHad(trader, id)),
        ...(ware ? { ware } : {}),
        price: this.way() === 'sell' && ware && most > 0 ? words.price(soldFor(ware, most)) : '',
        note: bar && this.way() === 'sell' ? this.t(`${GROUP}.bar.${bar}`) : '',
      };
    });
  }

  protected chooseWay(way: ShopWay): void {
    this.way.set(way);
    this.query.set('');
    this.fold();
  }

  protected chooseShelf(shelf: WareShelf): void {
    this.shelf.set(shelf);
    this.query.set('');
    this.fold();
  }

  protected seek(query: string): void {
    this.query.set(query);
    this.fold();
  }

  protected turn(mark: string): void {
    this.who.set(mark);
    this.fold();
  }

  protected open(row: ShopRow): void {
    this.opened.update((now) => (now === row.id ? '' : row.id));
    this.wantedCount.set(1);
  }

  protected layMore(): void {
    this.shown.update((now) => now + ROWS_AT_ONCE);
  }

  protected step(by: 1 | -1): void {
    const now = this.doing();
    if (now) this.wantedCount.set(counted(now.count, now, by));
  }

  protected takeAll(): void {
    this.wantedCount.set(this.doing()?.most ?? 1);
  }

  /** Asks for what is unfolded to be bought, sold or silvered, or handed over for nothing. */
  protected settle(): void {
    const doing = this.doing();
    if (!doing || doing.bar === 'poor' || doing.most < 1) return;
    const is: TradeWay = this.isHanded() ? 'give' : this.way();
    this.adventure.ask('trade', this.who(), writeTrade({ is, count: doing.count, id: this.opened() }));
    this.wantedCount.set(1);
  }

  /** Has money given to the party, or taken from it, by whoever leads the adventure. */
  protected hand(by: 1 | -1): void {
    const copper = Math.round((Number(this.coins()) || 0) * 100) * by;
    if (copper === 0) return;
    this.adventure.ask('trade', this.who(), writeTrade({ is: 'coins', count: copper, id: '' }));
    this.coins.set(null);
  }

  protected chooseMarket(market: Market): void {
    const run = this.adventure.run();
    if (run) this.adventure.change(run, { market });
  }

  protected setFree(event: Event): void {
    this.isFree.set((event.target as HTMLInputElement).checked);
    this.fold();
  }

  private fold(): void {
    this.opened.set('');
    this.shown.set(ROWS_AT_ONCE);
  }
}
