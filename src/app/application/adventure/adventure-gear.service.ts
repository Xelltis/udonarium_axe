import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { growSheet } from '@axe/application/adventure/adventure-sheet';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { GameObject } from '@axe/core/sync/game-object';
import { readRulesKey } from '@axe/domain/adventure/rules-key';
import { keepFighters, keepPouch, type RunCast } from '@axe/domain/adventure/run-board';
import { thingsOfThose } from '@axe/domain/adventure/run-clad';
import {
  afterFocus,
  attunedTo,
  focusBar,
  focusChoices,
  focused,
  focusOf,
  focusOfItsOwn,
  gearAtWork,
  goneFrom,
  learned,
  lostFrom,
  parted,
  putAway,
  uncursed,
  wear,
  wearingBar,
  withApart,
  withKept,
} from '@axe/domain/adventure/run-gear';
import { type GearFocus, readFocusAsked, readRunPouch, type RunPouch, wornBy } from '@axe/domain/adventure/run-pouch';
import { readMarks, readRunBands } from '@axe/domain/adventure/run-records';
import { pouchAsKept, pouchAsWorn } from '@axe/domain/adventure/run-souls';
import { actsByItself } from '@axe/domain/adventure/turn-hand';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import type { Beat, Fighter, GearCame } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { isOnAnotherPlane } from '@axe/domain/rules5e/casting-aside';
import { refill, stateAfter, type TimeSpan } from '@axe/domain/rules5e/item-charges';
import { mayAttune, withGear } from '@axe/domain/rules5e/magic-items';
import { isInJar } from '@axe/domain/rules5e/magic-jar';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** How far somebody has to be from what they are attuned to for that to end in time, in feet, and how long, in seconds. */
const FAR_FT = 100;
const FAR_S = 24 * 60 * 60;

/** What one of the party may give their next short rest to, and what they mean to. */
export interface FocusAsked {
  readonly now: GearFocus | null;
  readonly open: readonly GearFocus[];
}

/** Why somebody is attuned to something no longer that they did not part with. */
type PartedBy = 'died' | 'lost' | 'far' | 'unfit';

/**
 * What those of the party have that is magic and what they are attuned to, kept in step with what comes of it: it fills
 * as time goes by, breaks, is told of by a spell or let go of by its curse, and those who die, lose it or are far from
 * it for too long are attuned to it no longer. The sheets of those the rules made are written over as it changes, and
 * nobody writes over the sheet of somebody's own.
 *
 * Asked of the seat that runs the adventure alone.
 */
@Injectable({ providedIn: 'root' })
export class AdventureGearService {
  private readonly chat = inject(ChatMessageService);
  private readonly t = inject(TRANSLATE_FN);

  /** What the party has as things stand, what is worn told of whoever has it on them now (see `pouchAsWorn`). */
  pouchOf({ run, cast }: AdventureBoard): RunPouch {
    return pouchAsWorn(readRunPouch(run.pouch), soulsOf(cast));
  }

  /**
   * Writes down what the party has now, and on the sheets of those the rules made what that makes of their numbers and
   * their blows. What is done with the board after goes by it too.
   */
  write(board: AdventureBoard, now: RunPouch): void {
    const { run, battle, shelf, words, cast } = board;
    const before = readRunPouch(run.pouch);
    const after = pouchAsKept(now, soulsOf(cast));
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        for (const { mark, piece } of cast.filter(({ band }) => !band)) {
          const [was, is] = [before, after].map((pouch) => gearAtWork(pouch, mark, shelf.edition));
          if (was.join() === is.join()) continue;
          const key = readRulesKey(piece.rulesKey);
          const bare = key && !('own' in key) ? shelf.creatureOf(key) : undefined;
          if (!key || !bare) continue;
          const [from, to] = [was, is].map((gear) => withGear(bare, gear, shelf.edition));
          growSheet(piece, from, to, { key, t: this.t, words });
        }
        keepPouch(run, after);
      })
    );
    if (battle.pouch) battle.pouch = { ...after.items };
    if (JSON.stringify(after.goods) !== JSON.stringify(before.goods)) battle.goods = { ...after.goods };
  }

  /**
   * Has what the party wears and carries go on as some time does, before anything on them is worn down by it: what was
   * spent of it comes back in its time, and whoever is far from what they are attuned to for a day is so no longer.
   * None of it is written down till it is told to be kept.
   */
  passed(board: AdventureBoard, span: TimeSpan, draw: Draw): { readonly beats: Beat[]; readonly keep: () => void } {
    const { run, battle, shelf } = board;
    const { edition } = shelf;
    const pouch = this.pouchOf(board);
    const heroes = heroesOf(board);
    const bodies = [...heroes, ...board.cast.filter(({ fighter }) => fighter.leftBy !== undefined)];
    const beats = refill(battle, span, draw, ({ id }) => wornBy(pouch, id));
    const isRefilled = beats.length > 0 || bodies.some(({ fighter }) => fighter.stores);
    const kept = Object.entries(pouch.kept ?? {}).map(
      ([id, states]) =>
        [
          id,
          states.map((state) => stateAfter(id, edition, state, span, draw)).filter((state) => state !== undefined),
        ] as const
    );
    let now = pouch.kept ? withKept(pouch, Object.fromEntries(kept)) : pouch;
    const lines: string[] = [];
    for (const one of heroes) {
      const { mark, fighter } = one;
      const far = attunedTo(now, mark, edition).filter((id) => isFarFrom(board, bodies, now, fighter, id));
      const times = Object.fromEntries(
        far.map((id) => [id, (now.apart?.[mark]?.[id] ?? 0) + Math.max(0, span.to - span.from)])
      );
      now = withApart(now, mark, times);
      for (const id of far) {
        if (times[id] < FAR_S) continue;
        now = parted(now, mark, id, edition);
        lines.push(this.partedLine(board, one, id, 'far'));
      }
    }
    const keep = (): void => {
      const fighters = bodies.map(({ fighter }) => fighter);
      if (isRefilled) GameObject.unwatched(() => keepFighters(run, fighters));
      if (now !== pouch) this.write(board, now);
      this.tell(lines);
    };
    return { beats, keep };
  }

  /**
   * Settles what came of the doing to what the party has (see `Battle.gearCame`), and has whoever has died, or is no
   * more what a thing asks for, be attuned to it no longer; what one that went with the party had on is the party's
   * again once it has left them.
   */
  settle(board: AdventureBoard): void {
    const { run, battle, shelf, cast } = board;
    const { edition } = shelf;
    const pouch = this.pouchOf(board);
    const those = new Set([
      ...[run.heroes, run.allies].flatMap(readMarks),
      ...readRunBands(run.bands).flatMap(({ pieces }) => pieces),
      ...cast.flatMap(({ fighter }) => fighter.outside?.left ?? []),
    ]);
    let now = thingsOfThose({ ...pouch, goods: pouch.goods ?? battle.goods ?? {} }, (mark) => those.has(mark)) ?? pouch;
    const lines: string[] = [];
    for (const came of battle.gearCame ?? []) now = this.cameTo(board, now, came);
    battle.gearCame = undefined;
    for (const one of heroesOf(board)) {
      const { mark, fighter } = one;
      for (const id of attunedTo(now, mark, edition)) {
        const isUnfit = !mayAttune(selfOf(fighter), id, edition, attunedTo(now, mark, edition));
        if (!fighter.dead && !isUnfit) continue;
        now = parted(now, mark, id, edition);
        lines.push(this.partedLine(board, one, id, fighter.dead ? 'died' : 'unfit'));
      }
    }
    for (const { mark, id } of lostFrom(now)) {
      now = parted(now, mark, id, edition);
      const one = board.cast.find((each) => each.mark === mark);
      if (one) lines.push(this.partedLine(board, one, id, 'lost'));
    }
    if (now !== pouch) this.write(board, now);
    this.tell(lines);
  }

  /** Everything one of the party may give their next short rest to, and what they mean to, written as a seat has it. */
  focusOf(board: AdventureBoard, { mark, fighter }: RunCast): FocusAsked {
    const pouch = this.pouchOf(board);
    return {
      now: focusOf(pouch, mark) ?? null,
      open: isInJar(fighter) ? [] : focusChoices(pouch, mark, selfOf(fighter), board.shelf.edition),
    };
  }

  /** Has one of the party give their next short rest to something, as a seat wrote it down (see `writeFocus`). */
  focus(board: AdventureBoard, { mark, fighter }: RunCast, what: string): void {
    const pouch = this.pouchOf(board);
    const asked = readFocusAsked(what);
    if (asked && focusBar(pouch, mark, selfOf(fighter), asked, board.shelf.edition)) return;
    this.write(board, focused(pouch, mark, asked));
  }

  /**
   * Has those who had a short rest be attuned to what they gave it to, or so no longer, or learn what it is. Those who
   * act by themselves and were told nothing see to what is of use to them.
   */
  rested(board: AdventureBoard, rested: readonly RunCast[]): void {
    const { shelf, words } = board;
    const { edition } = shelf;
    const before = this.pouchOf(board);
    let pouch = before;
    const heroes = rested.filter(({ band, ally }) => !band && !ally);
    for (const one of heroes) {
      if (focusOf(pouch, one.mark) || !actsByItself(one)) continue;
      const own = focusOfItsOwn(pouch, one.mark, selfOf(one.fighter), edition);
      if (own) pouch = focused(pouch, one.mark, own);
    }
    const those = heroes.map(({ mark, fighter }) => ({ mark, creature: selfOf(fighter) }));
    const { pouch: after, done } = afterFocus(pouch, those, edition);
    if (after !== before) this.write(board, after);
    const said = words.said();
    this.tell(
      done.flatMap(({ mark, id, to, isCursed }) => {
        const one = heroes.find((each) => each.mark === mark);
        const key =
          to === 'attune' ? (isCursed ? 'attunedCursed' : 'attuned') : to === 'part' ? 'unattuned' : 'studied';
        const about = one && { name: saidNameOf(one.piece), what: said.item(id) };
        return about ? [encodeI18nMessage(`feature.dungeonRun.said.${key}`, about)] : [];
      })
    );
  }

  /** The pouch once something somebody has came to something: broke, turned into something else, or was told of. */
  private cameTo({ shelf, cast }: AdventureBoard, pouch: RunPouch, { who, id, as }: GearCame): RunPouch {
    const { edition } = shelf;
    if (as === 'known') return learned(pouch, id, 'spell');
    if (as === 'uncursed') return uncursed(pouch, who, id, edition);
    const left = goneFrom(pouch, who, id, edition);
    if (as === 'gone' || as === 'plain') return left;
    const held = putAway(left, as, undefined);
    const one = cast.find(({ mark }) => mark === who);
    const isBarred = !one || wearingBar(held, who, bareOf(one.fighter), as, edition) !== null;
    return (isBarred ? null : wear(held, who, as, edition)?.pouch) ?? held;
  }

  private partedLine({ words }: AdventureBoard, { piece }: RunCast, id: string, by: PartedBy): string {
    return encodeI18nMessage(`feature.dungeonRun.said.partedFrom.${by}`, {
      name: saidNameOf(piece),
      what: words.said().item(id),
    });
  }

  private tell(lines: readonly string[]): void {
    if (lines.length > 0) this.chat.sendSystemNotice('adventure', encodeI18nList(lines, '\n'));
  }
}

/** Those of the party who carry what it has, whom no spell called up. */
function heroesOf({ cast }: AdventureBoard): RunCast[] {
  return cast.filter(({ band, ally }) => !band && !ally);
}

/** What somebody is in their own shape and with nothing magic on them, in whoever's body they are. */
export function bareOf({ creature, unshaped }: Pick<Fighter, 'creature' | 'unshaped'>): Creature {
  const own = unshaped ?? creature;
  return own.bare ?? own;
}

/** What somebody is attuned to anything by: what they are, in whatever body, and what they were with none about them. */
export function selfOf(fighter: Fighter): Creature {
  return bareOf(isInJar(fighter) && fighter.unhoused ? { creature: fighter.unhoused } : fighter);
}

/** Those on a board by their marks, for where their souls are to be told. */
function soulsOf(cast: readonly RunCast[]): Record<string, Fighter> {
  return Object.fromEntries(cast.map(({ mark, fighter }) => [mark, fighter]));
}

/**
 * Whether somebody is too far from something they are attuned to: from whichever of some bodies wears it, or, where it
 * lies in the pouch, from the world the rest of the party is in with that.
 */
function isFarFrom(
  { grid }: AdventureBoard,
  bodies: readonly RunCast[],
  pouch: RunPouch,
  fighter: Fighter,
  id: string
): boolean {
  if (wornBy(pouch, fighter.id).includes(id)) return false;
  const others = bodies.filter((one) => one.fighter !== fighter);
  const isAway = isOnAnotherPlane(fighter);
  if ((pouch.items[id] ?? 0) > 0) return isAway && others.some((one) => !isOnAnotherPlane(one.fighter));
  return others.some(
    (one) =>
      wornBy(pouch, one.mark).includes(id) &&
      (isAway !== isOnAnotherPlane(one.fighter) || feetBetween(grid, fighter, one.fighter) > FAR_FT)
  );
}
