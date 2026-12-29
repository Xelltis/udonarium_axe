import { DestroyRef, effect, inject, Injectable, untracked } from '@angular/core';
import { ChatTabNameService } from '@axe/application/chat/chat-tab-name.service';
import { readableMessageName, readableMessageText } from '@axe/application/chat/readable-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { type TurnBegun, TurnBegunService } from '@axe/application/turn/turn-begun.service';
import { TurnDueService } from '@axe/application/turn/turn-due.service';
import { AwayService } from '@axe/application/ui/away.service';
import { AwayNoticePreferenceService } from '@axe/application/ui/away-notice-preference.service';
import { BrowserNoticeService } from '@axe/application/ui/browser-notice.service';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import { UnseenTitleService } from '@axe/application/ui/unseen-title.service';
import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { canViewTab } from '@axe/domain/chat/chat-tab-permission';
import { speakerOfName } from '@axe/domain/chat/whisper-recipients';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { TurnState } from '@axe/domain/tabletop/turn-state';
import { awayKindOfLine, type AwayNoticeKind, noticeTextOf } from '@axe/domain/ui/away-notice';
import { Vote } from '@axe/domain/vote/vote';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';

/**
 * How lately something has to have happened to be worth a notice: joining a room and loading one hand
 * over everything said in it on the events a new line arrives on, as the chat's sounds allow for too.
 */
const JUST_NOW_MS = 30_000;

/**
 * Tells the reader who looks elsewhere what happens in the room: how many lines came, in the title of
 * the page, and by a notice of the browser the turn of their own character, a whisper to them, a line
 * calling them by name, and a roll call, a vote or an alarm that is for them.
 *
 * Nothing is told while they look at the app, nor of what they said themselves, what a tool or a dice
 * bot wrote, or a tab they may not read. A whisper is told of without its words, as a notice may stand
 * on a screen that is being streamed.
 */
@Injectable({ providedIn: 'root' })
export class AwayNoticeEventHandlerService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);
  private readonly away = inject(AwayService);
  private readonly preference = inject(AwayNoticePreferenceService);
  private readonly title = inject(UnseenTitleService);
  private readonly browser = inject(BrowserNoticeService);
  private readonly overlay = inject(OverlayModeService);
  private readonly tabNames = inject(ChatTabNameService);
  private readonly uiSignal = inject(UiSignalService);
  private readonly roomPanels = inject(RoomPanelService);
  private readonly turnDue = inject(TurnDueService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.objectChange.messageAdded$.subscribe((event) => this.lineCame(event.messageIdentifier), destroyRef);
    inject(TurnBegunService).begun$.subscribe((turn) => this.turnBegan(turn), destroyRef);
    this.objectChange.startVote$.subscribe(() => this.voteBegan(), destroyRef);
    effect(() => {
      if (this.turnDue.isLate()) untracked(() => this.turnLate());
    });
    this.objectChange.alarmTimeUp$.subscribe((alarm) => this.alarmWentOff(alarm.title), destroyRef);
    this.objectChange.alarmPop$.subscribe((alarm) => this.alarmWentOff(alarm.title), destroyRef);
  }

  private lineCame(identifier: string): void {
    if (!this.away.away() || this.overlay.active() || isNetworkIsolated()) return;
    const line = this.objectStore.get<ChatMessage>(identifier);
    if (!(line instanceof ChatMessage) || line.isSendFromSelf || line.isSystem || line.isSystemMessage) return;
    if (!line.isShownInChat || Date.now() - line.timestamp > JUST_NOW_MS) return;
    const tab = line.parent;
    if (!(tab instanceof ChatTab) || !canViewTab(tab, PeerCursor.mySeat)) return;

    if (this.preference.setting().title) this.title.note();
    const kind = awayKindOfLine(line, this.namesOfMine());
    const speaker = speakerOfName(readableMessageName(line, this.t));
    const press = () => this.openLine(line);
    if (kind === 'whisper') {
      this.tell(kind, 'whisper', { speaker }, this.t('feature.awayNotice.whisper.body'), line.identifier, press);
    } else {
      const said = line.isSecret ? '' : noticeTextOf(readableMessageText(line, this.t));
      this.tell(kind, 'line', { speaker, tab: this.tabNames.nameOf(tab) }, said, line.identifier, press);
    }
  }

  private turnBegan(turn: TurnBegun): void {
    if (!turn.mine) return;
    const name = saidNameOf(turn.piece);
    const round = `${TurnState.instance.round}`;
    const body = this.t('feature.awayNotice.turn.body', { name, round });
    this.tell('turn', 'turn', {}, body, `turn ${turn.mark}`);
  }

  /** Tells the game master that a turn is past its end, which goes on until they do something about it. */
  private turnLate(): void {
    if (!PeerCursor.isMyselfGameMaster || isNetworkIsolated()) return;
    const { currentIdentifier, turnStart } = TurnState.instance;
    const piece = this.objectStore.get(currentIdentifier);
    if (!(piece instanceof GameCharacter)) return;
    const body = this.t('feature.turnDue.late', { name: piece.name });
    if (this.away.away()) this.tell('asked', 'late', {}, body, `late ${turnStart}`);
    else this.snackbar.show(body);
  }

  private voteBegan(): void {
    const vote = this.objectStore.get<Vote>('Vote');
    if (!(vote instanceof Vote) || !PeerCursor.myCursor || !vote.chkToMe()) return;
    if (Date.now() - vote.initTimeStamp > JUST_NOW_MS) return;
    const heading = vote.isRollCall ? 'rollCall' : 'vote';
    const body = this.t('feature.awayNotice.vote.body');
    this.tell('asked', heading, { title: vote.voteTitle }, body, `vote ${vote.initTimeStamp}`);
  }

  private alarmWentOff(title: string): void {
    this.tell('asked', 'alarm', { title }, this.t('feature.awayNotice.alarm.body'), `alarm ${title}`);
  }

  /** Shows a notice of a kind the reader chose, where they look elsewhere. */
  private tell(
    kind: AwayNoticeKind,
    heading: string,
    words: Record<string, string>,
    body: string,
    about: string,
    press?: () => void
  ): void {
    const setting = this.preference.setting();
    if (!this.away.away() || this.overlay.active() || !setting.browser || !setting.kinds[kind]) return;
    this.browser.show({ title: this.t(`feature.awayNotice.${heading}.title`, words), body, about, press });
  }

  /** The names a line may call this reader by: their own and those of the characters they own. */
  private namesOfMine(): string[] {
    const me = PeerCursor.myCursor;
    if (!me) return [];
    const pieces = this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .filter((piece) => !piece.isNpc && piece.owner.length > 0 && piece.owner === PeerCursor.myUserId);
    return [me.name, ...pieces.map((piece) => piece.name)];
  }

  /** Brings the chat forward on the line. */
  private openLine(line: ChatMessage): void {
    this.uiSignal.requestChatOpen(line.identifier);
    this.roomPanels.show('chatWindow');
  }
}
