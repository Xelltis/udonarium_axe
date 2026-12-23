import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AtHandService } from '@axe/application/adventure/at-hand.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { cladBar, mayBeClad } from '@axe/domain/adventure/run-clad';
import { cladBy, readRunPouch, wornBy } from '@axe/domain/adventure/run-pouch';
import { countHad } from '@axe/domain/adventure/trade';
import { thoseOn } from '@axe/domain/rules5e/mounted';
import { tackPlaceOf } from '@axe/domain/rules5e/tack';
import { TranslocoModule } from '@jsverse/transloco';

/** Something the party has with no magic in it, and how many of it. */
interface GoodHeld {
  readonly id: string;
  readonly said: string;
}

/** Something an animal of the party's has on. */
interface CladWith {
  readonly id: string;
  readonly name: string;
  readonly does: string;
  /** Whether this seat may take it off it as things stand. */
  readonly mayTakeOff: boolean;
}

/** An animal of the party's, and what it has on. */
interface Clad {
  readonly mark: string;
  readonly name: string;
  readonly on: readonly CladWith[];
}

/** An animal some tack may go on, and why it does not, or what comes off for it. */
interface CladChoice {
  readonly mark: string;
  readonly name: string;
  readonly note: string;
  readonly isOpen: boolean;
}

/**
 * What the party has between them that is not magic: ropes, torches, rations, the tools of their trades and the
 * materials of their spells, each with what it is for as it is pressed; what their animals have on, saddles and other
 * tack to be put on them; and the way to the shop.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'run-goods',
  templateUrl: './run-goods.component.html',
  imports: [TranslocoModule],
})
export class RunGoodsComponent {
  private readonly adventure = inject(AdventureRunService);
  private readonly atHand = inject(AtHandService);
  private readonly names = inject(PieceNameService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly shopping = this.atHand.shopping;
  protected readonly shut = this.atHand.shopShut;

  /** The party goes to the shop. */
  readonly shops = output();

  protected readonly goods = computed<readonly GoodHeld[]>(() => {
    const board = this.shopping()?.board;
    const { goods } = board?.battle ?? {};
    if (!board || !goods) return [];
    return Object.keys(goods)
      .map((id) => ({
        id,
        said: board.words.wares(
          id,
          countHad({ pouch: { gold: 0, items: {}, worn: {}, goods }, barred: {}, free: {} }, id)
        ),
      }))
      .sort((a, b) => a.said.localeCompare(b.said));
  });

  private readonly pressed = signal('');
  /** The one that is told of, for as long as there is any of it. */
  protected readonly told = computed(() => {
    const words = this.shopping()?.board.words;
    const one = this.goods().find(({ id }) => id === this.pressed());
    return one && words ? { id: one.id, does: words.wareDoes(one.id) } : null;
  });

  /** The animals of the party that have anything on. */
  protected readonly clad = computed<readonly Clad[]>(() => {
    const board = this.shopping()?.board;
    if (!board) return [];
    const { run, battle, words } = board;
    const pouch = readRunPouch(run.pouch);
    return this.animals().flatMap((one) => {
      const { mark, piece, fighter } = one;
      const isMine = this.mayDress(one);
      const isRidden = thoseOn(battle, fighter).length > 0;
      const on = [
        ...cladBy(pouch, mark).map((id) => ({
          id,
          name: words.good(id),
          does: words.goodDoes(id),
          mayTakeOff: isMine && !isRidden,
        })),
        ...wornBy(pouch, mark).map((id) => ({
          id,
          name: words.item(id),
          does: words.itemDoes(id),
          mayTakeOff: isMine,
        })),
      ];
      return on.length > 0 ? [{ mark, name: this.names.shown(piece), on }] : [];
    });
  });

  /** The animals of this seat that what was pressed may go on; null for what goes on none. */
  protected readonly cladChoices = computed<readonly CladChoice[] | null>(() => {
    const board = this.shopping()?.board;
    const id = this.told()?.id;
    if (!board || !id || !tackPlaceOf(id) || this.adventure.isFighting()) return null;
    const { battle, words } = board;
    return this.animals()
      .filter((one) => this.mayDress(one))
      .map(({ mark, piece, fighter }) => {
        const bar = cladBar(battle, fighter, id);
        const off = (fighter.clad ?? []).find((one) => tackPlaceOf(one) === tackPlaceOf(id));
        const note = bar
          ? this.said(`cladBar.${bar}`)
          : off === undefined
            ? ''
            : this.said('swaps', { what: words.good(off) });
        return { mark, name: this.names.shown(piece), note, isOpen: bar === null && off !== id };
      });
  });

  protected press(id: string): void {
    this.pressed.update((now) => (now === id ? '' : id));
  }

  protected put({ mark }: CladChoice): void {
    const id = this.told()?.id;
    if (id) this.adventure.ask('putOn', mark, id);
  }

  protected takeOff({ mark }: Clad, { id }: CladWith): void {
    this.adventure.ask('takeOff', mark, id);
  }

  /** The animals that go with the party, whether or not they have anything on. */
  private animals(): readonly RunCast[] {
    const cast = this.shopping()?.board.cast ?? [];
    return cast.filter(({ ally, fighter }) => ally && mayBeClad(fighter));
  }

  private mayDress({ piece }: RunCast): boolean {
    return this.adventure.mayPlay(piece) && !this.adventure.isFighting();
  }

  private said(key: string, params: Record<string, string> = {}): string {
    return this.t(`feature.dungeonRun.pouch.${key}`, params);
  }
}
