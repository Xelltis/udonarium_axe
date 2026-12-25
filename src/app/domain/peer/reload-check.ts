import { confirmDialog } from '@axe/core/input/confirm-dialog';
import { SyncObject } from '@axe/core/sync/decorator';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';

/** What this seat is let do with room data, as the room's limits answer it. */
export interface RoomDataSeat {
  /** Whether this seat may put room data in place of the room's. */
  mayBringIn(): boolean;
  /** Tells this seat it may not. */
  tellRefused(): void;
}

/**
 * What becomes of a saved room brought into one in play: it takes the room's place, some of it is picked
 * to be added to the room as it stands, or it is left alone.
 */
export type RoomWayIn = 'replace' | 'pick' | 'leave';

/** A seat let bring in any room data, as one is until the app says what the room lets it do. */
const ANY_SEAT: RoomDataSeat = { mayBringIn: () => true, tellRefused: () => undefined };

@SyncObject('reload-check')
export class ReloadCheck extends TabletopObject {
  private reloadOK: boolean = true;
  private isAnswer: boolean = false;
  private isWithheldAnswer: boolean = false;
  private refusalTold: boolean = false;

  /**
   * What this seat is let do with room data, asked before every question below and set where the app
   * is put together: room data a seat may not bring in is refused, and the rest of the load stops as
   * on declining, however the load came, agreed in advance included. The seat is told so once a load.
   */
  seat: RoomDataSeat = ANY_SEAT;

  /**
   * Asks the person which way a saved room brought into one in play is to go, set where the app is put
   * together; without it they are asked only whether it may take the room's place.
   */
  askWayIn: (() => Promise<RoomWayIn>) | null = null;

  /**
   * Gets ready for a file about to be loaded.
   *
   * While in a room, the next {@link answerCheck} asks the user before a room is overwritten; outside one,
   * loading goes ahead without asking.
   */
  reloadCheckStart(isOnline: boolean) {
    this.isWithheldAnswer = false;
    this.refusalTold = false;
    if (isOnline) {
      this.reloadOK = true;
      this.isAnswer = false;
    } else {
      this.reloadOK = true;
      this.isAnswer = true;
    }
  }

  /**
   * Gets ready for a file about to be loaded that the person has already agreed to, asked by the app
   * itself before it began, as a load an AI asks for is asked about on the seat's screen: neither the
   * overwrite nor the withheld question is asked again for this load.
   */
  agreeInAdvance() {
    this.refusalTold = false;
    this.reloadOK = true;
    this.isAnswer = true;
    this.isWithheldAnswer = true;
  }

  /**
   * Whether a loaded room may overwrite the one in play, asking the user with a confirm dialog the first time.
   *
   * Later calls for the same load give the same answer without asking again.
   */
  answerCheck(): boolean {
    if (!this.seatMayBringIn()) return false;
    if (!this.isAnswer) {
      this.reloadOK = confirmDialog(
        'プレイ中にルーム根幹設定を含むデータが入力されました\nこのデータを本当に読み込んでいいですか？ 古いデータは上書きされます'
      );
      this.isAnswer = true;
    }
    return this.reloadOK;
  }

  /**
   * Which way the saved room of the current load goes: in the room's place without a word where that is
   * agreed already, as outside a room, and else as the person says. Once some of it is to be picked, or it
   * is left alone, the load goes no further.
   */
  async wayIn(): Promise<RoomWayIn> {
    if (!this.seatMayBringIn()) return 'leave';
    if (this.isAnswer || !this.askWayIn) return this.answerCheck() ? 'replace' : 'leave';
    const way = await this.askWayIn();
    this.isAnswer = true;
    this.reloadOK = way === 'replace';
    return way;
  }

  /**
   * Whether room data saved by somebody who saw some of it only in the shape a room server withholds
   * may be loaded, asking the user once for the current load, in or out of a room. Declining stops
   * the rest of the load, the chat beside it included.
   */
  answerWithheldCheck(): boolean {
    if (!this.seatMayBringIn()) return false;
    if (!this.isWithheldAnswer) {
      this.reloadOK =
        this.reloadOK &&
        confirmDialog(
          'このデータには、部屋のサーバーで伏せた形のまま受け取った物が入っています（GM以外の人の保存か、そうした物が残る卓でGMが取った保存です）。\n' +
            'GMだけや特定PLに絞ったメモ、表の見えないカード、ほかの人のダイスの目、シークレットダイスの中身、ほかの人どうしの秘話、見せないタブの発言は、欠けたり伏せたりしています。読み込むと、その形のまま部屋に広がります。\n' +
            '続きは、この確認が出ないGMの保存から読み込んでください。それでも読み込みますか？'
        );
      this.isWithheldAnswer = true;
      if (!this.reloadOK) this.isAnswer = true;
    }
    return this.reloadOK;
  }

  /**
   * Ends the check of a load: nothing is answered any longer, so room data read outside a load that
   * starts a check of its own is asked about afresh rather than taken on an earlier load's answer.
   */
  reset() {
    this.reloadOK = true;
    this.isAnswer = false;
    this.isWithheldAnswer = false;
    this.refusalTold = false;
  }

  /**
   * Whether what a load holds beside a room, kept as the room's own, as its settings and its lists,
   * may go in: where this seat may bring in room data, and the load has not been declined so far.
   * Refused here, the rest of the load goes on, as what else it holds is asked about on its own.
   */
  mayTakeRoomOwn(): boolean {
    if (this.seat.mayBringIn()) return this.reloadOK;
    this.tellRefusedOnce();
    return false;
  }

  /** Whether this seat may bring in room data, ending the load as declining does where it may not. */
  private seatMayBringIn(): boolean {
    if (this.seat.mayBringIn()) return true;
    this.reloadOK = false;
    this.isAnswer = true;
    this.isWithheldAnswer = true;
    this.tellRefusedOnce();
    return false;
  }

  private tellRefusedOnce(): void {
    if (this.refusalTold) return;
    this.refusalTold = true;
    this.seat.tellRefused();
  }

  /** The answer so far for the current load, without asking; true until the user declines. */
  isLoadOk(): boolean {
    return this.reloadOK;
  }
}
