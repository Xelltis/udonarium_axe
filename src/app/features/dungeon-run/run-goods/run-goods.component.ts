import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { bareOf } from '@axe/application/adventure/adventure-gear.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AtHandService } from '@axe/application/adventure/at-hand.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { armourWornBy, isPractisedWith, mayChangeArmour, packUnder, wouldWear } from '@axe/domain/adventure/run-armour';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { cladBar, mayBeClad } from '@axe/domain/adventure/run-clad';
import { magicClothesOf } from '@axe/domain/adventure/run-gear';
import { cladBy, readRunPouch, wornBy } from '@axe/domain/adventure/run-pouch';
import { countHad } from '@axe/domain/adventure/trade';
import type { Pack } from '@axe/domain/rules5e/arming';
import { type ArmourId, isArmourId, isArmourName } from '@axe/domain/rules5e/gear-armour';
import { thoseOn } from '@axe/domain/rules5e/mounted';
import { tackPlaceOf } from '@axe/domain/rules5e/tack';
import { TranslocoModule } from '@jsverse/transloco';

/** Something the party has with no magic in it, and how many of it. */
interface GoodHeld {
  readonly id: string;
  readonly said: string;
}

/** Something one of the party, or an animal of theirs, has on. */
interface CladWith {
  readonly id: string;
  readonly name: string;
  readonly does: string;
  /** Whether this seat may take it off as things stand. */
  readonly mayTakeOff: boolean;
}

/** One of the party, or an animal of theirs, and what they have on. */
interface Clad {
  readonly mark: string;
  readonly name: string;
  readonly on: readonly CladWith[];
}

/** Some who have anything on, under what is said over them. */
interface CladGroup {
  readonly is: 'armour' | 'tack';
  readonly said: string;
  readonly those: readonly Clad[];
}

/** One something may be put on, and why it is not, or what comes of it. */
interface CladChoice {
  readonly mark: string;
  readonly name: string;
  readonly note: string;
  readonly isOpen: boolean;
}

/**
 * What the party has between them that is not magic: ropes, torches, rations, the tools of their trades and the
 * materials of their spells, each with what it is for as it is pressed; the armour each of them wears, and what their
 * animals have on, with suits of armour, shields, saddles and other tack to be put on; and the way to the shop.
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

  /** Those of the party that wear armour, and their animals that have anything on. */
  protected readonly clad = computed<readonly CladGroup[]>(() => {
    const groups: readonly CladGroup[] = [
      { is: 'armour', said: 'wornArmour', those: this.armoured() },
      { is: 'tack', said: 'clad', those: this.saddled() },
    ];
    return groups.filter(({ those }) => those.length > 0);
  });

  private armoured(): readonly Clad[] {
    const board = this.shopping()?.board;
    if (!board) return [];
    const { words } = board;
    return this.heroes().flatMap((one) => {
      const { mark, piece, fighter } = one;
      const pack = this.packOf(board, one);
      const on = (pack ? armourWornBy(pack) : []).map((id) => ({
        id,
        name: words.good(id),
        does: words.goodDoes(id),
        mayTakeOff: this.mayDress(one) && mayChangeArmour(fighter),
      }));
      return on.length > 0 ? [{ mark, name: this.names.shown(piece), on }] : [];
    });
  }

  private saddled(): readonly Clad[] {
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
  }

  /** What is asked over those that what was pressed may be put on. */
  protected readonly asksWho = computed(() => {
    const isArmour = isArmourId(this.told()?.id ?? '');
    return isArmour ? 'whoWears' : this.cladChoices()?.length ? 'whoClad' : 'cladNone';
  });

  /** Those of this seat that what was pressed may be put on; null for what nobody wears. */
  protected readonly cladChoices = computed<readonly CladChoice[] | null>(() => {
    const board = this.shopping()?.board;
    const id = this.told()?.id;
    if (!board || !id || this.adventure.isFighting()) return null;
    if (isArmourId(id)) return this.armourChoices(board, id);
    if (!tackPlaceOf(id)) return null;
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

  /** What one of the party carries to fight with, but for the armour and the shield they have on that are magic. */
  private packOf({ run }: AdventureBoard, { mark, fighter }: RunCast): Pack | undefined {
    const { pack } = bareOf(fighter).arms ?? {};
    return pack && packUnder(pack, wornBy(readRunPouch(run.pouch), mark)).pack;
  }

  private armourChoices(board: AdventureBoard, id: ArmourId): readonly CladChoice[] {
    const { run, words } = board;
    const pouch = readRunPouch(run.pouch);
    return this.heroes()
      .filter((one) => this.mayDress(one))
      .flatMap((one) => {
        const { mark, piece, fighter } = one;
        const bare = bareOf(fighter);
        const pack = this.packOf(board, one);
        if (!pack) return [];
        const isWilling = wouldWear(bare, id);
        const isSuit = isArmourName(id);
        const magic = magicClothesOf(pouch, mark, isSuit ? 'armour' : 'shield');
        const plain = isSuit && pack.armour ? words.good(pack.armour) : '';
        const off = magic ? words.item(magic) : plain;
        const notes = [
          isWilling ? '' : this.said('armourNote.unwilling'),
          isWilling && !isPractisedWith(bare, id) ? this.said('armourNote.unpractised') : '',
          off ? this.said('armourNote.swaps', { what: off }) : '',
        ];
        const isOpen = isWilling && mayChangeArmour(fighter) && !armourWornBy(pack).includes(id);
        const note = notes.filter((said) => said !== '').join(this.t('feature.dungeonRun.rules.comma'));
        return [{ mark, name: this.names.shown(piece), note, isOpen }];
      });
  }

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

  private heroes(): readonly RunCast[] {
    const cast = this.shopping()?.board.cast ?? [];
    return cast.filter(({ band, ally, fighter }) => !band && !ally && !fighter.dead);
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
