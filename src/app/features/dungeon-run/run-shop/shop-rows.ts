import type { Shopping } from '@axe/application/adventure/at-hand.service';
import { MARKETS } from '@axe/domain/adventure/run-records';
import {
  lotsPaidFor,
  type SaleBar,
  sellableOf,
  silverCost,
  thingsHad,
  type Trader,
  type TradeRules,
  type TradeWay,
} from '@axe/domain/adventure/trade';
import { type Burden, isTooMuch } from '@axe/domain/rules5e/burdens';
import { ammoBehind, SILVERING, soldFor, type Ware, wareOf, weaponBehind, weightFor } from '@axe/domain/rules5e/wares';

/** What is done on one of the pages of a shop. */
export const SHOP_WAYS = ['buy', 'sell', 'silver'] as const satisfies readonly TradeWay[];
export type ShopWay = (typeof SHOP_WAYS)[number];

/** Everything the size of the place may be, for whoever leads the adventure to choose from. */
export const SHOP_MARKETS = MARKETS;

/** Why something cannot be bought by one more, where it cannot. */
export type BuyBar = 'poor' | 'tooMuch';

/** How many of something may be traded at once: from nothing to the most, by so many each time a button is pressed. */
export interface Counted {
  readonly most: number;
  readonly step: number;
}

/** How many lots of a ware may be bought, as far as there is money for them and somebody to drag them along. */
export function buyable(
  { pouch }: Pick<Trader, 'pouch'>,
  ware: Ware,
  load: Burden
): Counted & { readonly bar?: BuyBar } {
  const paid = lotsPaidFor(pouch, ware);
  const lot = weightFor(ware, ware.lot);
  const borne = lot > 0 ? Math.floor((2 * load.most - load.load) / lot) : paid;
  const most = Math.max(0, Math.min(paid, borne));
  const bar = paid < 1 ? 'poor' : isTooMuch(load, lot) ? 'tooMuch' : undefined;
  return { most: bar ? 0 : most, step: 1, ...(bar ? { bar } : {}) };
}

/**
 * How many pieces of something may be sold, a lot at a time where there are as many, and why it is none or not all of
 * them.
 */
export function sellable(trader: Trader, id: string, rules: TradeRules): Counted & { readonly bar?: SaleBar } {
  const { count, bar } = sellableOf(trader, id, rules);
  const { lot = 1, least = 1 } = wareOf(id, rules.edition, rules.spellOf) ?? {};
  return { most: count, step: count >= lot ? lot : Math.max(least, 1), ...(bar ? { bar } : {}) };
}

/**
 * What may have silver put on it of what somebody trades with: what is plain, and is no more for anybody to pick up.
 */
export function silverable(trader: Trader, rules: TradeRules): readonly string[] {
  if (rules.edition !== '5.1') return [];
  return thingsHad(trader).filter((id) => {
    const isPlain = (weaponBehind(id) ?? ammoBehind(id))?.isSilvered === false;
    return isPlain && sellableOf(trader, id, rules).count > 0;
  });
}

/**
 * How many pieces of something may be silvered at once: weapons one by one, and ammunition as much as goes for a price.
 */
export function silvering(trader: Trader, id: string, rules: TradeRules): Counted {
  return { most: sellableOf(trader, id, rules).count, step: ammoBehind(id) ? SILVERING.shots : 1 };
}

/** What so many of something come to, for the page of the shop it is on: what is paid for it, or given. */
export function comesTo(way: ShopWay, ware: Ware, count: number): number {
  if (way === 'sell') return soldFor(ware, count);
  return way === 'silver' ? silverCost(ware.id, count) : ware.cost * count;
}

/** The number a button leads to from the one there is: on to the next whole step, or back, within what there may be. */
export function counted(now: number, { most, step }: Counted, by: 1 | -1): number {
  const least = Math.min(step, most);
  const next = by > 0 ? (Math.floor(now / step) + 1) * step : (Math.ceil(now / step) - 1) * step;
  return Math.max(least, Math.min(most, next));
}

/** What the wares of a shop hang on, for them to be looked over again only as that changes. */
export function stockKey({ board: { run, shelf, cast } }: Shopping): string {
  const people = cast.flatMap(({ band, piece }) => (band ? [] : [piece.rulesKey]));
  return [shelf.edition, run.options, ...people].join('\n');
}
