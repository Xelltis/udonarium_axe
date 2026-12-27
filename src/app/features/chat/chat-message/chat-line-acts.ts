import { computed, inject } from '@angular/core';
import { PieceResetService } from '@axe/application/character/piece-reset.service';
import { type ResetUndoResult, ResetUndoService } from '@axe/application/character/reset-undo.service';
import { ChatLineEditService } from '@axe/application/chat/chat-line-edit.service';
import { ChatLogClearService } from '@axe/application/chat/chat-log-clear.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ChatReactionService } from '@axe/application/chat/chat-reaction.service';
import { readableMessageName, readableMessageText, readsLinesIn } from '@axe/application/chat/readable-message';
import { StampRulesService } from '@axe/application/chat/stamp-rules.service';
import { WhisperTargetsService } from '@axe/application/chat/whisper-targets.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TabletopActionService } from '@axe/application/tabletop/tabletop-action.service';
import { TabletopDisplayService } from '@axe/application/tabletop/tabletop-display.service';
import { ClipboardService } from '@axe/application/ui/clipboard.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { isElementNode } from '@axe/core/util/dom-node';
import { joinList } from '@axe/core/util/join-list';
import { ChatBookmarkKind } from '@axe/domain/chat/chat-bookmark';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { canSpeakInTab } from '@axe/domain/chat/chat-tab-permission';
import { canPinAsTargetNumber, mayPinTargetNumber } from '@axe/domain/chat/target-number';
import { recipientsOf, writeRecipients } from '@axe/domain/chat/whisper-recipients';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ChatBookmarkService } from '@axe/features/chat/chat-bookmark.service';
import { ChatComposeService } from '@axe/features/chat/chat-compose.service';
import { pickAfterWhisperSeats } from '@axe/features/chat/chat-message/after-whisper-pick';
import {
  ChatLineAbilities,
  chatLineAbilities,
  ChatLinePermissions,
} from '@axe/features/chat/chat-message/chat-line-abilities';
import { type ChatMessageMenuState } from '@axe/features/chat/chat-message/chat-message-context-menu';
import { formatChatTickerMessage } from '@axe/features/chat/chat-ticker/chat-ticker-layout';
import { ChatTickerSelectionService } from '@axe/features/chat/chat-ticker-selection.service';
import { StampPickerService } from '@axe/features/chat/stamp/stamp-picker.service';

/** The kinds of mark a line can carry, in the order they are offered. */
const BOOKMARK_KINDS: readonly ChatBookmarkKind[] = ['shared', 'personal'];

/** What the things done with a line are worked out from. */
export interface ChatLineActsHost {
  /** The line, read as a signal. */
  message(): ChatMessage;
  /** Whether the line is only to be read, in a window that offers nothing to do with it. */
  readOnly(): boolean;
}

/**
 * What can be done with a line, from its toolbar and its menu, each only by a reader who may: answer
 * and quote it, mark it, whisper it afterwards, delete it, clear the log before it, copy it into
 * another tab, lay it on the table as a note, run it in the ticker, set it as the tab's number to
 * beat, show a kept-back roll and take back a reset it reports.
 *
 * Made where services can be injected, as the line's component makes its fields. The questions it
 * asks go through the component's own, handed in, so they come up in the window the line stands in.
 */
export class ChatLineActs {
  private readonly chatMessageService = inject(ChatMessageService);
  private readonly lineEdit = inject(ChatLineEditService);
  private readonly clipboard = inject(ClipboardService);
  private readonly logClear = inject(ChatLogClearService);
  private readonly resetUndo = inject(ResetUndoService);
  private readonly pieceReset = inject(PieceResetService);
  private readonly chatBookmarks = inject(ChatBookmarkService);
  private readonly chatTickerSelection = inject(ChatTickerSelectionService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly uiSignalService = inject(UiSignalService);
  /** The panel the line is being read in, where it is being read in one that can answer. */
  private readonly compose = inject(ChatComposeService, { optional: true });
  private readonly rolePermission = inject(RolePermissionService);
  private readonly tabletopService = inject(TabletopService);
  private readonly tabletopActions = inject(TabletopActionService);
  private readonly tabletopDisplay = inject(TabletopDisplayService);
  private readonly reactions = inject(ChatReactionService);
  private readonly stampPicker = inject(StampPickerService);
  private readonly stampRules = inject(StampRulesService);
  private readonly targets = inject(WhisperTargetsService);
  private readonly language = inject(LanguageService);

  constructor(
    private readonly host: ChatLineActsHost,
    private readonly confirm: ConfirmService,
    private readonly modal: ModalService
  ) {}

  /** The line, as the host reads it. */
  private get chatMessage(): ChatMessage {
    return this.host.message();
  }

  /** What the reader may ask of the room about this line, asked only as each answer is needed. */
  private readonly may: ChatLinePermissions = {
    edit: () => this.lineEdit.canEditMessage(this.chatMessage),
    makeAfterWhisper: () => this.lineEdit.canMakeAfterWhisper(this.chatMessage),
    undoAfterWhisper: () => this.lineEdit.canUndoAfterWhisper(this.chatMessage),
    pseudoDelete: () => this.lineEdit.canPseudoDelete(this.chatMessage),
    react: () => this.reactions.mayReact && this.stampRules.isOn('reaction'),
    editTable: () => this.rolePermission.canMake('thing'),
  };

  /** What the reader may do with the line, as {@link chatLineAbilities} works it out. */
  get abilities(): ChatLineAbilities {
    return chatLineAbilities({ message: this.chatMessage, readOnly: this.host.readOnly() }, this.may);
  }

  /**
   * The marks on the line, the room's and this reader's own, each by the name it shows under, or null
   * for a kind the line does not carry.
   */
  readonly bookmarks = computed<Record<ChatBookmarkKind, { name: string } | null>>(() => {
    const chatMessage = this.host.message();
    this.objectChange.versionOf(chatMessage.identifier)();
    const markOf = (kind: ChatBookmarkKind) =>
      this.chatBookmarks.isBookmarked(chatMessage, kind)
        ? { name: this.chatBookmarks.nameOf(chatMessage, kind) }
        : null;
    return { shared: markOf('shared'), personal: markOf('personal') };
  });

  /** The kinds of mark the reader may put on the line or take off, with whether it carries each. */
  bookmarkKinds(): { kind: ChatBookmarkKind; isBookmarked: boolean }[] {
    return BOOKMARK_KINDS.filter((kind) => this.canBookmark(kind)).map((kind) => ({
      kind,
      isBookmarked: !!this.bookmarks()[kind],
    }));
  }

  /** Whether this reader may put a mark of the kind on the line, or take it off. */
  canBookmark(kind: ChatBookmarkKind): boolean {
    if (this.host.readOnly()) return false;
    const message = this.chatMessage;
    return this.chatBookmarks.canBookmark(message, kind);
  }

  /** Whether the bookmark button is offered: the reader may mark the line with one kind or the other. */
  get canBookmarkAny(): boolean {
    return BOOKMARK_KINDS.some((kind) => this.canBookmark(kind));
  }

  /** Marks the line with the kind to find again, or takes that mark off, from the choice or the line's menu. */
  toggleBookmark(kind: ChatBookmarkKind): void {
    if (!this.canBookmark(kind)) return;
    this.chatBookmarks.toggle(this.chatMessage, kind);
  }

  /**
   * Whether the reader may set the line as its tab's number to beat, or take it off as that: a line
   * shown to all that comes to a number, a roll or one writing out a number to beat, to a reader who
   * may do so in its tab (see {@link mayPinTargetNumber}); null where neither.
   */
  targetNumberPin(): ChatMessageMenuState['targetNumberPin'] {
    const message = this.chatMessage;
    if (this.host.readOnly() || !canPinAsTargetNumber(message)) return null;
    const tab = this.objectStore.get<ChatTab>(message.tabIdentifier);
    if (!tab || !mayPinTargetNumber(tab, PeerCursor.mySeat)) return null;
    if (tab.pinnedTargetNumber === message.identifier) return 'unpin';
    return message.isDicebot ? 'pin' : 'pinPresented';
  }

  /** Sets the line as its tab's number to beat, or takes it off as that where it is already. */
  toggleTargetNumberPin(): void {
    const message = this.chatMessage;
    const tab = this.objectStore.get<ChatTab>(message.tabIdentifier);
    if (!tab) return;
    tab.pinnedTargetNumber = tab.pinnedTargetNumber === message.identifier ? '' : message.identifier;
  }

  /**
   * Whether the line is set as its tab's number to beat, which it shows beside it. Only a line that
   * comes to a number can be, so no other line follows its tab.
   */
  readonly isPinnedTargetNumber = computed(() => {
    const message = this.host.message();
    if (!canPinAsTargetNumber(message)) return false;
    const tab = this.objectStore.get<ChatTab>(message.tabIdentifier);
    if (!tab) return false;
    this.objectChange.versionOf(tab.identifier)();
    return tab.pinnedTargetNumber === message.identifier;
  });

  /** Copies words of the line to the clipboard; nothing for no words. */
  copyText(text: string): void {
    if (text.length === 0) return;
    void this.clipboard.copy(text);
  }

  /** Whether the button to show a kept-back roll is this reader's to press. */
  canDisclose(): boolean {
    return this.lineEdit.canDiscloseMessage(this.chatMessage);
  }

  /** Reveals a kept-back roll to the room, from the button shown on the hidden line. */
  discloseMessage(): void {
    this.lineEdit.discloseMessage(this.chatMessage);
  }

  /**
   * Whether this line reports a reset this seat carried out and may still take back. Only the device
   * that carried the reset out keeps what it did, so no other seat is offered the button.
   */
  canUndoReset(): boolean {
    return this.resetUndo.isOffered(this.chatMessage.identifier);
  }

  /** How taking back the reset this line reported ended, where it was taken back from here. */
  resetUndoResult(): ResetUndoResult | null {
    return this.resetUndo.resultOf(this.chatMessage.identifier);
  }

  /** Takes back the reset this line reported, from the button shown on it; once, and only by a seat that may. */
  undoReset(): void {
    if (!this.canUndoReset()) return;
    this.pieceReset.takeBack(this.chatMessage);
  }

  /** Opens the stamps under the toolbar's button, or under the line on a touch screen. */
  openReactionPicker(anchor: EventTarget | null): void {
    if (!this.abilities.react || !isElementNode(anchor)) return;
    const message = this.chatMessage;
    this.stampPicker.toggle(anchor, 'reaction', (stampId) => this.reactions.toggle(message, stampId));
  }

  /** Whether the line may be put in the ticker running round the table, where that ticker is shown at all. */
  readonly canShowInTicker = computed(() => {
    // A window that only reads the log offers none of the buttons that act on a line.
    if (this.host.readOnly()) return false;
    // The band runs round everybody's table, which a guest is there to watch, not to change.
    this.objectChange.trackMyCursor();
    if (!this.rolePermission.canEditTabletop()) return false;

    // Only where the band is actually drawn, which is a table looked straight down on.
    if (!this.tabletopService.mode2d()) return false;
    if (!this.tabletopDisplay.settings().multiAngleTickerEnabled) return false;
    const message = this.host.message();
    this.objectChange.versionOf(message.identifier)();
    return formatChatTickerMessage(message, readsLinesIn(this.t)) != null;
  });

  /** Puts this line in the ticker running round the table, where that ticker is shown at all. */
  clickShowInTicker(): void {
    if (!this.canShowInTicker()) return;
    this.chatTickerSelection.showMessage(this.chatMessage.identifier);
  }

  /**
   * Asks the chat input to reply to this line, from the reply button or the line's menu.
   *
   * Asked of the panel this line is being read in. A line read somewhere with no input of its
   * own to answer in asks the room instead, and whatever input is out there takes it.
   */
  clickReply(): void {
    if (!this.abilities.interact) return;
    if (this.compose) this.compose.requestReply(this.chatMessage.identifier);
    else this.uiSignalService.requestChatReply(this.chatMessage.identifier);
  }

  /** Asks the chat input to quote this line, the same way and for the same reason. */
  clickQuote(): void {
    if (!this.abilities.interact) return;
    if (this.compose) this.compose.requestQuote(this.chatMessage.identifier);
    else this.uiSignalService.requestChatQuote(this.chatMessage.identifier);
  }

  /** Scrolls the log to the line this one replies to and flashes it, from the reply preview. */
  jumpToReplyTarget(): void {
    const target = this.chatMessage.replyTo;
    if (!target) return;
    this.uiSignalService.requestChatJump(target);
  }

  /** Scrolls the log to the line this one quotes and flashes it, from the quote preview. */
  jumpToQuoteTarget(): void {
    const target = this.chatMessage.quoteOf;
    if (!target) return;
    this.uiSignalService.requestChatJump(target);
  }

  /**
   * The seats the line could be whispered to afterwards: everyone in the room but this reader who
   * may read the tab it is in.
   */
  whisperTargets(): PeerCursor[] {
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    return this.lineEdit.afterWhisperCandidates(this.chatMessage);
  }

  /** The groups whispered to lately that the line could be whispered to at once, each with its members' names. */
  whisperGroups(): { chosen: string; name: string }[] {
    const seats = this.whisperTargets();
    const names = new Map(seats.map((seat) => [seat.identifier, seat.name]));
    return this.targets.recentGroups(seats).map((chosen) => ({
      chosen,
      name: joinList(
        recipientsOf(chosen).map((identifier) => names.get(identifier) ?? ''),
        this.language.currentLang()
      ),
    }));
  }

  /**
   * Makes the line an after-the-fact whisper to the seats chosen, as `writeRecipients` writes them, from
   * the line's menu. Nothing is done where one of them is no longer among those it may be whispered to.
   */
  whisperTo(chosen: string): void {
    if (!this.abilities.makeAfterWhisper) return;
    const seats = new Map(this.whisperTargets().map((seat) => [seat.identifier, seat]));
    const peers = recipientsOf(chosen).map((identifier) => seats.get(identifier));
    if (peers.every((peer) => peer !== undefined)) this.lineEdit.makeAfterWhisper(this.chatMessage, peers);
  }

  /** Asks which seats to whisper the line to afterwards, and whispers it to those picked. */
  async whisperToSeveral(): Promise<void> {
    if (!this.abilities.makeAfterWhisper) return;
    const title = this.t('feature.chat.message.afterWhisperTo');
    const picked = await pickAfterWhisperSeats(this.modal, title, this.whisperTargets());
    if (picked.length > 0) this.whisperTo(writeRecipients(picked.map((peer) => peer.identifier)));
  }

  /** Puts an after-the-fact whisper back for everyone, from the list or the line's menu. */
  undoAfterWhisper(): void {
    if (!this.abilities.undoAfterWhisper) return;
    this.lineEdit.undoAfterWhisper(this.chatMessage);
  }

  /**
   * Deletes the line from everybody's chat, leaving it in the log, from its button or the line's
   * menu. There is no putting it back, so the reader is asked first.
   */
  async pseudoDelete(): Promise<void> {
    if (!this.abilities.pseudoDelete) return;
    const message = this.chatMessage;
    const sure = await this.confirm.ask({
      message: this.t('feature.chat.message.deleteLineConfirm'),
      okLabel: this.t('feature.chat.message.deleteLine'),
      danger: true,
    });
    if (sure) this.lineEdit.pseudoDelete(message);
  }

  /**
   * The lines a clearing of the log before this line would take: those standing before it in its
   * tab, less what a room server keeps from this seat. None for a line drawn only to be read, one
   * outside a tab, or a reader who may not clear logs.
   */
  linesBefore(): ChatMessage[] {
    const message = this.chatMessage;
    const tab = message?.parent;
    if (this.host.readOnly() || !(tab instanceof ChatTab) || !this.logClear.canClear) return [];
    return this.logClear.linesWithin(tab, { beforeLine: message });
  }

  /**
   * Clears the log of the line's tab before the line for every peer, from the line's menu. The lines
   * are gone from the room for good, so the reader is asked first, and told how many go.
   */
  async clearBefore(): Promise<void> {
    const message = this.chatMessage;
    const tab = message?.parent;
    const count = this.linesBefore().length;
    if (!(tab instanceof ChatTab) || count < 1) return;
    const sure = await this.confirm.ask({
      message: this.t('feature.chat.message.clearBeforeConfirm', { count }),
      okLabel: this.t('feature.chat.message.clearBeforeOk'),
      danger: true,
    });
    if (sure && message.parent === tab) this.logClear.clear(tab, { beforeLine: message });
  }

  /**
   * The tabs this line could be said again in.
   *
   * A reader may only copy into a tab they are allowed to speak in, and copying a line into
   * the tab it is already in says nothing, so neither is offered.
   */
  copyTargets(): ChatTab[] {
    this.objectChange.collectionOf(ChatTab.aliasName)();
    this.objectChange.trackMyCursor();
    const seat = PeerCursor.mySeat;
    const here = this.chatMessage.tabIdentifier ?? '';
    return ChatTabList.instance.chatTabs.filter((tab) => tab.identifier !== here && canSpeakInTab(tab, seat));
  }

  /**
   * A line meant for one person is not offered.
   *
   * Copied as it stands it would stay addressed to them and be invisible in the tab it was
   * carried to, and copied without the address it would put a whisper on the noticeboard.
   * Neither is what pressing a copy button asks for.
   */
  get canCopyToTab(): boolean {
    const message = this.chatMessage;
    if (message.isDirect || message.isSecret) return false;
    return this.abilities.interact && this.copyTargets().length > 0;
  }

  /**
   * Posts a copy of this line into another tab, closing the tab list and playing the card sound.
   *
   * Nothing is sent when the line may not be copied or this player may not speak in that tab.
   */
  copyToTab(tab: ChatTab): void {
    if (!this.canCopyToTab) return;
    const message = this.chatMessage;
    if (!canSpeakInTab(tab, PeerCursor.mySeat)) return;
    this.chatMessageService.copyMessageToTab(message, tab);
    SoundEffect.play(PresetSound.cardPut);
  }

  /** Lays the line on the table as a text note titled with the speaker's name; an empty line makes no note. */
  clickShareAsMemo(): void {
    if (!this.abilities.shareAsMemo) return;
    const msg = this.chatMessage;
    const words = readableMessageText(msg, this.t);
    if (this.tabletopActions.layChatLineAsNote(readableMessageName(msg, this.t), words)) {
      SoundEffect.play(PresetSound.cardPut);
    }
  }
}
