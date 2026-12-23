import { inject, Injectable } from '@angular/core';
import { callLineToHear, LineToHearEvent, messageAdded$, SentEvent } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import type { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { isPutOutOfSight, knowsOfOutOfSight } from '@axe/domain/tabletop/board-switch/concealed-place';
import { canHearOn } from '@axe/domain/tabletop/board-switch/heard-host';
import { heardLineOf, wordsHeardIn } from '@axe/domain/tabletop/board-switch/heard-line';
import { mySightSeat } from '@axe/domain/tabletop/board-switch/my-sight-seat';
import { answersWords } from '@axe/domain/tabletop/board-switch/switch-approach';
import { chainMayGoOn } from '@axe/domain/tabletop/board-switch/switch-chain';
import { switchTimerRunner } from '@axe/domain/tabletop/board-switch/switch-timer';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import {
  mySeat,
  PressingSeat,
  seatOf,
  SwitchHearing,
  SwitchPressService,
} from '@axe/features/tabletop/board-switch/switch-press.service';

/** As many lines as one switch keeps waiting their turn while it is still going. */
export const MAX_LINES_WAITING = 10;

/** How long a master's seat waits for a line it is asked to hear to come in. */
const LINE_WAIT_MS = 5000;

/** How many lines a master's seat remembers having been asked to hear, so that it hears each once. */
const ASKED_KEPT = 200;

/**
 * Has the switches on the table being looked at go off for the lines they listen for (`wordsHeardIn`),
 * as whoever said the line pressing them.
 *
 * It is done on the seat that said the line, or was answered the roll, and there alone. What a master
 * put out of sight a room server keeps from everybody else, switch and all, so a player's seat in such
 * a room has one master's seat hear the line for the switches it does not know of, and that seat leaves
 * the others to it. Between them each switch hears a line once, and with no master in the room those out
 * of sight hear nothing.
 *
 * Lines a switch says are heard too, so one switch may set off another, five deep at most from the press
 * or the line that began it and none twice (`chainMayGoOn`). A line heard while the switch is still
 * going waits its turn, {@link MAX_LINES_WAITING} of them at most; one turned away is passed over
 * without a word, as nobody pressed anything.
 */
@Injectable({ providedIn: 'root' })
export class SwitchHearingService {
  private readonly objectStore = inject(ObjectStore);
  private readonly presses = inject(SwitchPressService);
  private readonly waiting = new Map<string, SwitchHearing[]>();
  private readonly askedFor = new Set<string>();

  /** Has the switches hear a line said at this seat, or the answer to a roll made at it. */
  hearHere(said: LineToHearEvent): void {
    const hearing = this.hearingOf(said, this.sayerOf(said));
    if (!hearing) return;
    const onServer = Network.authorityPeerId !== null;
    const seat = mySightSeat();
    this.setOff(hearing, (host) => !onServer || knowsOfOutOfSight(host, seat));
    if (!onServer || seat.isGameMaster || hearing.who.role === PeerRole.Guest) return;
    const master = this.keepsFromHere() ? this.masterSeat() : null;
    if (master !== null) callLineToHear(said, master);
  }

  /**
   * Has the switches out of sight hear a line another seat said, at this master's seat, once the line has
   * come in: those that seat does not know of, as it hears the line for the rest itself. A line that
   * seat did not say is not heard for it.
   */
  async hearFor(asked: SentEvent<LineToHearEvent>): Promise<void> {
    const cursor = PeerCursor.findByPeerId(asked.from);
    if (!cursor || !PeerCursor.isMyselfGameMaster || cursor.isGameMaster || this.askedFor.has(asked.line)) return;
    this.askedFor.add(asked.line);
    const [oldest] = this.askedFor;
    if (this.askedFor.size > ASKED_KEPT) this.askedFor.delete(oldest);

    if (!(await this.arrived(asked.line)) || (asked.rolled && !(await this.arrived(asked.rolled)))) return;
    const line = this.objectStore.get<ChatMessage>(asked.line);
    const hearing = this.hearingOf(asked, seatOf(cursor));
    if (!line || !hearing || !(line.isSentBy(cursor.userId) || line.mastersWords)) return;
    const seat = { userId: cursor.userId, isGameMaster: false };
    this.setOff(hearing, (host) => !knowsOfOutOfSight(host, seat));
  }

  /** What a line would set a switch off as, or null for a line no switch hears (`heardLineOf`). */
  private hearingOf({ line, rolled, trail }: LineToHearEvent, who: PressingSeat): SwitchHearing | null {
    const said = this.objectStore.get(line);
    const roll = rolled ? this.objectStore.get(rolled) : null;
    if (!(said instanceof ChatMessage) || !(said.parent instanceof ChatTab)) return null;
    if (rolled && !(roll instanceof ChatMessage)) return null;
    const source = roll instanceof ChatMessage ? roll : said;
    const heard = heardLineOf(said, source === said ? null : source);
    if (!heard) return null;
    return {
      character: this.pieceNamed(source.sendFrom) ?? this.pieceNamed(trail.presser),
      who,
      chain: trail.chain.length > 0 ? trail.chain : [source.identifier],
      saidIn: said.parent,
      words: (listened) => wordsHeardIn(listened, heard),
    };
  }

  /** Whoever a line said at this seat is said for: another whose doing it is, else the one sitting here. */
  private sayerOf({ trail }: LineToHearEvent): PressingSeat {
    const mine = mySeat();
    const other = trail.seat && trail.seat !== mine.userId ? PeerCursor.findByUserId(trail.seat) : null;
    return other ? seatOf(other) : mine;
  }

  private pieceNamed(identifier: string): GameCharacter | null {
    const named = identifier ? this.objectStore.get(identifier) : null;
    return named instanceof GameCharacter ? named : null;
  }

  /** Sets off every switch on the table that listens for the line, of those hanging on something this seat answers for. */
  private setOff(hearing: SwitchHearing, answersFor: (host: ObjectNode) => boolean): void {
    const table = TableSelecter.instance.viewTable;
    if (!table) return;
    for (const held of this.objectStore.getObjects<BoardSwitch>(BoardSwitch)) {
      if (!held.parent || !canHearOn(held, table) || !answersFor(held.parent)) continue;
      if (!chainMayGoOn(hearing.chain, held.identifier)) continue;
      const definition = held.def;
      if (answersWords(definition.when) && hearing.words(definition.heard).length > 0) {
        void this.answerInTurn(held, hearing);
      }
    }
  }

  /** Has a switch go off for a line once it is done with what it is doing and with the lines before it. */
  private async answerInTurn(held: BoardSwitch, hearing: SwitchHearing): Promise<void> {
    const key = held.identifier;
    const before = this.waiting.get(key);
    if (before) {
      if (before.length < MAX_LINES_WAITING) before.push(hearing);
      return;
    }
    const lines = [hearing];
    this.waiting.set(key, lines);
    try {
      while (lines.length > 0) {
        const going = this.presses.goingOn(held);
        if (going) await going;
        else if (this.objectStore.get(key) === held) await this.presses.hear(held, lines.shift()!);
        else return;
      }
    } finally {
      this.waiting.delete(key);
    }
  }

  /** Whether anything in the room is kept from this seat by being out of sight, which may carry a switch. */
  private keepsFromHere(): boolean {
    const seat = mySightSeat();
    return this.objectStore
      .getObjects()
      .some((thing) => thing instanceof TabletopObject && isPutOutOfSight(thing) && !knowsOfOutOfSight(thing, seat));
  }

  /** The master's seat that hears for the rest, the same one whoever asks (`switchTimerRunner`), or null for none. */
  private masterSeat(): string | null {
    const seats = PeerCursor.linkedCursors().map(({ peerId, isGameMaster }) => ({ peerId, gameMaster: isGameMaster }));
    return switchTimerRunner('', seats);
  }

  /** Waits for a line said elsewhere to come in, answering whether it did in time. */
  private arrived(line: string): Promise<boolean> {
    if (this.objectStore.get(line)) return Promise.resolve(true);
    return new Promise((resolve) => {
      const settle = (came: boolean): void => {
        off();
        clearTimeout(late);
        resolve(came);
      };
      const off = messageAdded$.subscribe(({ messageIdentifier }) => {
        if (messageIdentifier === line) settle(true);
      });
      const late = setTimeout(() => settle(false), LINE_WAIT_MS);
    });
  }
}
