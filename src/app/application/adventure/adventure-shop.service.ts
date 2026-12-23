import { computed, inject, Injectable, signal } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureDescentService } from '@axe/application/adventure/adventure-descent.service';
import { AdventureGearService, bareOf } from '@axe/application/adventure/adventure-gear.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { growSheet } from '@axe/application/adventure/adventure-sheet';
import { AdventureSoulsService } from '@axe/application/adventure/adventure-souls.service';
import { AdventureStableService } from '@axe/application/adventure/adventure-stable.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { GameObject } from '@axe/core/sync/game-object';
import { partyLoad } from '@axe/domain/adventure/party-load';
import { type HeroKey, readRulesKey } from '@axe/domain/adventure/rules-key';
import { keepFighters, type RunCast } from '@axe/domain/adventure/run-board';
import { thingsOfThose } from '@axe/domain/adventure/run-clad';
import { gearAtWork } from '@axe/domain/adventure/run-gear';
import { wornBy } from '@axe/domain/adventure/run-pouch';
import { readRunBands, readRunFight } from '@axe/domain/adventure/run-records';
import {
  corrodedBeside,
  readTrade,
  silverCost,
  type TradeAsked,
  traded,
  type Trader,
  traderOf,
  type TradeRules,
} from '@axe/domain/adventure/trade';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import type { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { coatedApart } from '@axe/domain/rules5e/ammo';
import type { Pack } from '@axe/domain/rules5e/arming';
import { isUnbeaten } from '@axe/domain/rules5e/battle';
import { type Burden, isTooMuch } from '@axe/domain/rules5e/burdens';
import { asChosen } from '@axe/domain/rules5e/choosing-afresh';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { animalBehind, soldFor, type Ware, wareOf, weaponBehind, weightFor } from '@axe/domain/rules5e/wares';

/** Why nobody can go shopping as things stand. */
export const SHOP_BARS = ['fight', 'asked', 'lost', 'away'] as const;
export type ShopBar = (typeof SHOP_BARS)[number];

/** What of a trade somebody ends up having more of. */
const HAS_MORE: readonly TradeAsked['is'][] = ['buy', 'give'];

/**
 * Where the party buys and sells with what it carries between them. A shop is no place on a floor: the party goes there
 * and comes back while nothing stands in its way, which is before it has fought anybody on a floor, once nobody is left
 * there, and from beside the stairs; whoever leads the adventure says otherwise. Only the seat that runs the adventure
 * trades, on the word of whoever plays the one it is for.
 */
@Injectable({ providedIn: 'root' })
export class AdventureShopService {
  private readonly adventure = inject(AdventureRunService);
  private readonly deeds = inject(AdventureDeedsService);
  private readonly descent = inject(AdventureDescentService);
  private readonly gears = inject(AdventureGearService);
  private readonly souls = inject(AdventureSoulsService);
  private readonly stable = inject(AdventureStableService);
  private readonly chat = inject(ChatMessageService);
  private readonly t = inject(TRANSLATE_FN);

  /** The adventure whose shop this seat has gone to, by what that goes by. */
  private readonly goneTo = signal<string | null>(null);
  /** Whether this seat has the shop of the adventure the room is on laid out, in the panel of that. */
  readonly isIn = computed(() => {
    const at = this.adventure.run()?.identifier;
    return at !== undefined && at === this.goneTo();
  });

  /** Has this seat go to the shop of the adventure the room is on, wherever it is asked for from. */
  enter(): void {
    this.goneTo.set(this.adventure.run()?.identifier ?? null);
  }

  /** Has this seat go back to its adventure. */
  leave(): void {
    this.goneTo.set(null);
  }

  /** Why the party cannot go shopping, or null where it can. */
  barOf(board: AdventureBoard): ShopBar | null {
    const { run } = board;
    if (run.isLost) return 'lost';
    if (readRunFight(run.fight)) return 'fight';
    if (this.deeds.isAsked(run)) return 'asked';
    return this.isFreeToGo(board) ? null : 'away';
  }

  /**
   * Whether a seat may go shopping: whoever leads the adventure from anywhere, and anybody else where the way is open.
   */
  mayShop(board: AdventureBoard, seat?: PeerCursor): boolean {
    const bar = this.barOf(board);
    return bar === null || (bar === 'away' && this.adventure.mayLead(seat));
  }

  /** What one of the party trades with, as it stands now. */
  traderOf(board: AdventureBoard, { mark, fighter }: RunCast): Trader {
    const pouch = this.gears.pouchOf(board);
    const { had, free } = this.stable.of(board);
    const trader = traderOf(pouch, board.battle, { ...fighter, creature: bareOf(fighter) }, wornBy(pouch, mark));
    return { ...trader, free: { ...trader.free, ...free }, animals: had };
  }

  /** What trades go by on a floor. */
  rulesOf({ shelf: { edition, spellOf } }: AdventureBoard): TradeRules {
    return { edition, spellOf };
  }

  /** What the party has on them and between them, against what they can carry. */
  loadOf({ run, cast, battle }: AdventureBoard): Burden {
    return partyLoad(run, cast, battle);
  }

  /** Has one of the party buy, sell or have something silvered, or be handed something, as a seat may ask for it. */
  trade(board: AdventureBoard, one: RunCast, what: string, seat: PeerCursor): void {
    const asked = readTrade(what);
    if (!asked || !this.mayShop(board, seat)) return;
    if ((asked.is === 'give' || asked.is === 'coins') && !this.adventure.mayLead(seat)) return;
    const rules = this.rulesOf(board);
    const ware = wareOf(asked.id, rules.edition, rules.spellOf);
    const isMore = ware && HAS_MORE.includes(asked.is);
    if (isMore && isTooMuch(this.loadOf(board), weightFor(ware, ware.lot * asked.count))) return;
    const animal = animalBehind(asked.id);
    if (isMore && animal && !this.stable.hasRoomFor(board, one, animal, asked.count)) {
      this.chat.sendSystemNotice('adventure', encodeI18nMessage('feature.dungeonRun.said.noRoomForAnimals'));
      return;
    }
    const before = this.traderOf(board, one);
    const after = traded(before, asked, rules);
    if (!after) return;
    this.keep(board, one, asked, { before, after });
    this.chat.sendSystemNotice('adventure', this.told(board, one, asked, ware));
  }

  /**
   * Has one of the party have so many pieces of something a shop has a price for, or knows the name of, with nothing
   * paid for it and nothing said: what somebody made for itself, however much the party has to carry then.
   */
  handOver(board: AdventureBoard, one: RunCast, id: string, count: number): void {
    const rules = this.rulesOf(board);
    const lots = count / (wareOf(id, rules.edition, rules.spellOf)?.lot ?? 1);
    const asked = { is: 'give', id, count: lots } as const;
    const before = this.traderOf(board, one);
    const after = traded(before, asked, rules);
    if (after) this.keep(board, one, asked, { before, after });
  }

  private keep(
    board: AdventureBoard,
    one: RunCast,
    asked: TradeAsked,
    { before, after }: { readonly before: Trader; readonly after: Trader }
  ): void {
    const animal = animalBehind(asked.id);
    const gone = animal && asked.is === 'sell' ? this.stable.goingOf(board, animal, asked.count) : [];
    const pouch = thingsOfThose(after.pouch, (mark) => !gone.includes(mark)) ?? after.pouch;
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        this.gears.write(board, pouch);
        if (animal && asked.is !== 'sell') this.stable.bring(board, one, animal, asked.count);
        this.stable.send(board, gone);
        if (after.pack && after.pack !== before.pack) this.arm(board, one, after.pack, asked);
      })
    );
  }

  /** Whether nothing stands in the way of the party leaving a floor and coming back to it. */
  private isFreeToGo(board: AdventureBoard): boolean {
    const left = new Set(board.cast.flatMap(({ mark, band, fighter }) => (band && isUnbeaten(fighter) ? [mark] : [])));
    const isUnfought = readRunBands(board.run.bands).every(
      ({ roused, woken, pieces }) => !roused && !woken && pieces.every((mark) => left.has(mark))
    );
    return left.size < 1 || isUnfought || this.descent.isGathered(board);
  }

  /**
   * Has one of the party carry other weapons and other ammunition than they did, which their sheet tells of from then
   * on, the ammunition counted anew.
   */
  private arm(board: AdventureBoard, { mark, piece, fighter }: RunCast, pack: Pack, asked: TradeAsked): void {
    const { run, shelf, words } = board;
    const key = readRulesKey(piece.rulesKey);
    if (!key || !('role' in key)) return;
    const now: HeroKey = { ...key, pack };
    const [was, is] = [shelf.creatureOf(key), shelf.creatureOf(now)];
    if (!was || !is) return;
    const gear = gearAtWork(this.gears.pouchOf(board), mark, shelf.edition);
    const asWorn = (one: typeof was) => asChosen(withGear(one, gear, shelf.edition), fighter, shelf.spellOf);
    this.souls.growing(run, piece, (one) => growSheet(one, asWorn(was), asWorn(is), { key: now, t: this.t, words }));
    fighter.quiver = coatedApart(fighter);
    const weapon = weaponBehind(asked.id);
    if (weapon && fighter.corroded && HAS_MORE.includes(asked.is))
      fighter.corroded = corrodedBeside(fighter.corroded, weapon.of);
    keepFighters(run, [fighter]);
  }

  /** What is told the room of a trade: who had it, of how much of what, and for how much. */
  private told({ words }: AdventureBoard, { piece }: RunCast, { is, count, id }: TradeAsked, ware?: Ware): string {
    const said = words.said();
    const say = (key: string, params: Record<string, unknown>) =>
      encodeI18nMessage(`feature.dungeonRun.said.${key}`, params);
    if (is === 'coins') return say(count > 0 ? 'coinsGiven' : 'coinsTaken', { price: said.price(Math.abs(count)) });
    const what = said.wares(id, HAS_MORE.includes(is) ? count * (ware?.lot ?? 1) : count);
    const cost = is === 'silver' ? silverCost(id, count) : is === 'buy' ? ware!.cost * count : soldFor(ware!, count);
    const told = { name: saidNameOf(piece), what };
    if (is === 'give') return say('handed', told);
    return say(is === 'buy' ? 'bought' : is === 'sell' ? 'sold' : 'silvered', { ...told, price: said.price(cost) });
  }
}
