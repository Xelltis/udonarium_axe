import { inject, Injectable, Injector } from '@angular/core';
import { ChatClockService } from '@axe/application/chat/chat-clock.service';
import {
  calcChatTimestamp,
  emitChatMessageEvents,
  resolveChatMessageTag,
  resolveImagePos,
  resolveMessageColor,
  resolvePortraitIndex,
} from '@axe/application/chat/chat-message-helpers';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { StampRulesService } from '@axe/application/chat/stamp-rules.service';
import { MyDiceService } from '@axe/application/dice/my-dice.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import {
  emitDiceTableMessage,
  emitLineSaid,
  emitResourceEditMessage,
  emitSendMessage,
  type SaidTrail,
} from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { portraitNameOf } from '@axe/domain/character/character-portrait';
import { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { takeBubbleNotation } from '@axe/domain/chat/chat-bubble-notation';
import { chatBubbleOf, chatColorOf } from '@axe/domain/chat/chat-color';
import { keptFromDecoration } from '@axe/domain/chat/chat-decoration';
import { liftImageReferences } from '@axe/domain/chat/chat-image-references';
import { ChatMessage, ChatMessageContext, ChatMessageTargetContext } from '@axe/domain/chat/chat-message';
import { copiedMessageContext } from '@axe/domain/chat/chat-message-copy';
import { ChatOutgoing, OutgoingStamp } from '@axe/domain/chat/chat-outgoing';
import {
  findImageIdentifierByName,
  type ImageIdentifierResult,
  type ImageNameEntry,
  parsePortraitCommand,
  stripPortraitCommand,
} from '@axe/domain/chat/chat-portrait-command';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { canSpeakInTab } from '@axe/domain/chat/chat-tab-permission';
import { OUT_OF_STORY_TAG } from '@axe/domain/chat/constants';
import { dieRollTag } from '@axe/domain/chat/die-roll-tag';
import { inlineStampSites } from '@axe/domain/chat/inline-stamp';
import { stampOf } from '@axe/domain/chat/stamp-catalog';
import { joinStampLine, standInForStamp } from '@axe/domain/chat/stamp-line';
import { DEFAULT_NOTICE_PLACE, NOTICE_OFF, noticeRouteOf, SystemNoticeKind } from '@axe/domain/chat/system-notices';
import { fillTargetCount, targetCountOf } from '@axe/domain/chat/target-count';
import { fillTargetNumber, holdsTargetNumber, targetNumberOnce } from '@axe/domain/chat/target-number';
import { recipientsOf, whisperName, writeRecipients } from '@axe/domain/chat/whisper-recipients';
import { DataElement } from '@axe/domain/data/data-element';
import { encodeDiceLook } from '@axe/domain/dice/dice-3d/dice-look';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import GameSystemClass from 'bcdice/lib/game_system';

/** Who prepared words are said as: a name of their own, a piece, or the room itself. */
export type VerbatimSpeaker =
  | { readonly kind: 'named'; readonly name: string }
  | { readonly kind: 'character'; readonly character: GameCharacter }
  | { readonly kind: 'system' };

@Injectable({ providedIn: 'root' })
export class ChatMessageService {
  private readonly objectStore = inject(ObjectStore);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly imageStorage = inject(ImageStorage);
  private get chatTabList(): ChatTabList {
    return ChatTabList.instance;
  }
  private readonly myDice = inject(MyDiceService);
  private readonly stampRules = inject(StampRulesService);
  private readonly clock = inject(ChatClockService);
  private readonly speakers = inject(ChatSpeakerService);
  private readonly injector = inject(Injector);

  gameType: string = 'DiceBot';

  /** The room's chat tabs, in the order they are listed. */
  get chatTabs(): readonly ChatTab[] {
    return this.chatTabList.chatTabs;
  }

  /** Writes a notice into the system tab under the system's name, in green unless a colour is given. */
  sendSystemMessage(text: string, color?: string, from?: string): ChatMessage {
    const sysTab = this.chatTabList.systemMessageTab!;
    const messageColor = resolveMessageColor(color, '#006633');
    const chatMessage: ChatMessageContext = {
      from,
      name: encodeI18nMessage('common.chat.systemName'),
      imageIdentifier: '',
      timestamp: this.calcTimeStamp(sysTab),
      tag: 'system-message',
      text,
      imagePos: -1,
      messColor: messageColor,
    };
    return sysTab.addMessage(chatMessage);
  }

  /**
   * Writes a notice into the given tab under the system's name, in green unless a colour is given. One
   * that is the master's words ({@link asMastersWords}), as a switch says them in the voice of the room,
   * is a line said and is heard as one ({@link sayInto}); any other is not.
   */
  sendSystemMessageToTab(
    chatTab: ChatTab,
    text: string,
    color?: string,
    from?: string,
    /** Marks the notice as housekeeping, so novel mode keeps it out of the script it reads. */
    outOfStory = false
  ): ChatMessage {
    const messageColor = resolveMessageColor(color, '#006633');
    const chatMessage: ChatMessageContext = {
      from,
      name: encodeI18nMessage('common.chat.systemName'),
      imageIdentifier: '',
      timestamp: this.calcTimeStamp(chatTab),
      tag: outOfStory ? `system-message ${OUT_OF_STORY_TAG}` : 'system-message',
      text,
      imagePos: -1,
      messColor: messageColor,
      ...this.speakerMarks(),
    };
    return this.mastersWordsDepth > 0 ? this.sayInto(chatTab, chatMessage) : chatTab.addMessage(chatMessage);
  }

  /**
   * A notice only whoever sent it may read, which the room sees as a secret die.
   *
   * The line is sent whole and kept back by the view rather than being written short, so
   * the thrower can read their own result and open it to the table when they choose to.
   */
  sendSecretSystemMessageToTab(
    chatTab: ChatTab,
    text: string,
    from?: string,
    color?: string,
    dieIdentifiers: readonly string[] = []
  ): ChatMessage {
    const messageColor = resolveMessageColor(color, '#006633');
    const chatMessage: ChatMessageContext = {
      from,
      name: encodeI18nMessage('common.chat.systemName'),
      imageIdentifier: '',
      timestamp: this.calcTimeStamp(chatTab),
      tag: ['system-message', 'secret', ...dieIdentifiers.map(dieRollTag)].join(' '),
      text,
      imagePos: -1,
      messColor: messageColor,
    };
    return chatTab.addMessage(chatMessage);
  }

  /** A kept-back notice, as `sendSecretSystemMessageToTab` writes it, in the first tab of the room. */
  sendSecretSystemMessageToMainTab(text: string, from?: string, dieIdentifiers: readonly string[] = []): ChatMessage {
    return this.sendSecretSystemMessageToTab(this.chatTabList.chatTabs[0], text, from, undefined, dieIdentifiers);
  }

  /**
   * Writes a notice of one kind where the room sends that kind: the tab it chose, or, while it chose
   * none or that tab is gone, the leftmost tab or the system tab the kind always went to. Nothing is
   * written, and null comes back, for a kind the room sends nowhere. A secret notice is kept back as
   * `sendSecretSystemMessageToTab` keeps it.
   */
  sendSystemNotice(
    kind: SystemNoticeKind,
    text: string,
    options: { color?: string; from?: string; secret?: boolean; dieIdentifiers?: readonly string[] } = {}
  ): ChatMessage | null {
    const tab = this.noticeTabOf(kind);
    if (!tab) return null;
    if (options.secret) {
      return this.sendSecretSystemMessageToTab(tab, text, options.from, options.color, options.dieIdentifiers);
    }
    return this.sendSystemMessageToTab(tab, text, options.color, options.from);
  }

  /**
   * Writes a notice of one kind for this seat alone, where the room sends that kind nowhere: into the
   * tab the kind always went to, addressed to this seat as a line said to one reader is, so no other
   * seat is shown it and a room saved from another seat leaves it out. For the report of something
   * this seat did and must still be able to read, which the room's choice would otherwise leave it
   * without. Null where this seat has no cursor yet.
   */
  tellSelfSystemNotice(kind: SystemNoticeKind, text: string): ChatMessage | null {
    const tab =
      DEFAULT_NOTICE_PLACE[kind] === 'main'
        ? (this.chatTabList.chatTabs[0] ?? null)
        : this.chatTabList.systemMessageTab;
    return tab ? this.tellSelfInTab(tab, text) : null;
  }

  /**
   * Writes a notice into a tab for this seat alone, addressed to it as a notice for one reader is.
   * Null, writing nothing, where this seat has no cursor yet, since a line addressed to nobody would
   * be shown to everyone.
   */
  tellSelfInTab(chatTab: ChatTab, text: string): ChatMessage | null {
    const userId = PeerCursor.myCursor?.userId ?? '';
    if (userId.length < 1) return null;
    return chatTab.addMessage({
      from: userId,
      to: userId,
      name: encodeI18nMessage('common.chat.systemName'),
      imageIdentifier: '',
      timestamp: this.calcTimeStamp(chatTab),
      tag: 'DiceBot to-pl-system-message',
      text,
      imagePos: -1,
      messColor: resolveMessageColor(undefined, '#006633'),
    });
  }

  /** The tab a kind of notice goes to now, or null for a kind the room sends nowhere. */
  noticeTabOf(kind: SystemNoticeKind): ChatTab | null {
    const chatTabList = this.chatTabList;
    const config = Config.instance;
    const route = noticeRouteOf(config.systemNotices, kind);
    if (route === NOTICE_OFF) return null;
    const chosen = route ? chatTabList.chatTabs.find((tab) => tab.identifier === route) : undefined;
    if (chosen) return chosen;
    return DEFAULT_NOTICE_PLACE[kind] === 'main' ? (chatTabList.chatTabs[0] ?? null) : chatTabList.systemMessageTab;
  }

  /**
   * Writes a notice only one reader receives, addressed to the piece or peer named by `sendTo`.
   *
   * An address that names neither leaves the line addressed to nobody.
   */
  sendSystemMessageOnePlayer(
    chatTab: ChatTab,
    text: string,
    sendTo: string,
    color?: string,
    outOfStory = false
  ): ChatMessage {
    const messageColor = resolveMessageColor(color, '#006633');
    const chatMessage: ChatMessageContext = {
      from: this.findId(sendTo),
      to: this.findId(sendTo),
      name: encodeI18nMessage('common.chat.systemName'),
      imageIdentifier: '',
      timestamp: this.calcTimeStamp(chatTab),
      tag: outOfStory ? `DiceBot to-pl-system-message ${OUT_OF_STORY_TAG}` : 'DiceBot to-pl-system-message',
      text: text,
      imagePos: -1,
      messColor: messageColor,
      sendFrom: undefined,
    };
    return chatTab.addMessage(chatMessage);
  }

  /**
   * Speaks a notice as whoever this reader last spoke as, with that speaker's portrait where it
   * still matches, or as the reader themselves where they may no longer say lines as that one
   * ({@link maySendAs}), as a notice of something done is said all the same.
   *
   * It goes to the named tab, or the system tab when none is named or the name is not a tab. A guest
   * on a room server says nothing in a tab they may not speak in, which the server would take back.
   * It is a notice however it is said, and no switch hears it.
   */
  sendSystemMessageAsLastSpeaker(text: string, chatTabIdentifier?: string) {
    const sysTab = this.resolveChatTab(chatTabIdentifier) ?? this.chatTabList.systemMessageTab!;
    if (PeerCursor.isMyselfKeptOffTable && !(sysTab && canSpeakInTab(sysTab, PeerCursor.mySeat))) return;
    const last = PeerCursor.myCursor.lastControlSendFrom || PeerCursor.myCursor.identifier;
    const sendFrom = this.maySendAs(last) ? last : PeerCursor.myCursor.identifier;
    let imgIndex = PeerCursor.myCursor.lastControlImageIndex;
    const imageIdentifier = this.findImageIdentifier(sendFrom, imgIndex);
    if (imageIdentifier !== PeerCursor.myCursor.lastControlImageIdentifier) imgIndex = 0;
    this.tellsNotice = true;
    try {
      this.sendMessage(sysTab!, text, null, sendFrom, undefined, imgIndex, '#006633');
    } finally {
      this.tellsNotice = false;
    }
  }

  /**
   * Sends a stamp going out with nothing said with it as a line of its own, as `sendStamp` does;
   * true where `value` was such a stamp, sent or refused, so the caller sends nothing more for it,
   * and false for anything else, which the caller sends as a line.
   */
  sendLoneStamp(chatTab: ChatTab, value: ChatOutgoing): boolean {
    if (!value.stamp || value.text.trim().length > 0) return false;
    this.sendStamp(
      chatTab,
      value.stamp.id,
      value.stamp.words,
      value.sendFrom,
      value.sendTo,
      value.portraitIndex,
      value.messColor,
      { light: value.messBubbleLight ?? '', dark: value.messBubbleDark ?? '' },
      value.vnEmote
    );
    return true;
  }

  /**
   * Sends a stamp into a tab as a line of its own, from a piece or a peer, as a line of words is
   * sent but with nothing read out of its words: no dice, no resources, no portrait command.
   *
   * `words` stand in for the stamp wherever it cannot be drawn: in a version that does not know it,
   * in a log, in a video. A stamp that is a picture in the room carries the picture as well, for
   * those to show. A stamp this version does not know, one the room does not let be sent, one from a
   * reader whose role may not speak in the tab, or one sent as a piece the reader may not say lines
   * as ({@link maySendAs}), is not sent, and null comes back; the last is told the reader. A guest on a
   * room server stands no portrait in the tab's slots, which the server would put back. `vnEmote`
   * stages it as a line of words is staged: its balloon, how its portrait moves and the mark over it.
   */
  sendStamp(
    chatTab: ChatTab,
    stampId: string,
    words: string,
    sendFrom: string,
    sendTo?: string,
    portraitIndex?: number,
    color?: string,
    bubbles?: { light: string; dark: string },
    vnEmote?: string
  ): ChatMessage | null {
    const stamp = stampOf(stampId);
    if (!stamp || !this.stampRules.allows('line', stampId)) return null;
    if (!canSpeakInTab(chatTab, PeerCursor.mySeat)) return null;
    if (!this.passesSpeaker(sendFrom)) return null;

    const imgIndex = resolvePortraitIndex(portraitIndex);
    const chatMessage: ChatMessageContext = {
      from: Network.instance.peerContext.userId,
      to: sendTo != null ? this.whisperTo(sendTo) : undefined,
      name: this.makeMessageName(sendFrom, sendTo),
      imageIdentifier: this.findImageIdentifier(sendFrom, imgIndex),
      timestamp: this.calcTimeStamp(chatTab),
      text: words,
      imagePos: PeerCursor.isMyselfKeptOffTable ? undefined : this.findImagePos(sendFrom),
      messColor: resolveMessageColor(color, '#000000'),
      sendFrom,
      senderRole: PeerCursor.myRole,
      ...this.speakerMarks(),
      stamp: stampId,
    };
    if (stamp.kind === 'image') chatMessage.attachmentImageIdentifiers = JSON.stringify([stamp.imageIdentifier]);
    if (bubbles?.light) chatMessage.messBubbleLight = bubbles.light;
    if (bubbles?.dark) chatMessage.messBubbleDark = bubbles.dark;
    if (vnEmote) chatMessage.vnEmote = vnEmote;

    this.setLastControlInfoToPeer(sendFrom, chatMessage.imageIdentifier ?? '', imgIndex, sendTo);
    return chatTab.addMessage(chatMessage);
  }

  /**
   * Hands a setting of this reader's own round a tab, as `writeChatOffer` wrote it, on a line said as
   * the reader themselves rather than as a piece, with `words` saying what it is wherever it cannot
   * be taken. Nothing is read out of the words: no dice, no resources, no portrait command. The line
   * is kept out of the script novel mode reads. Null, sending nothing, where the reader has no
   * cursor yet or their role may not speak in the tab.
   */
  sendOffer(chatTab: ChatTab, words: string, offer: string): ChatMessage | null {
    const cursor = PeerCursor.myCursor;
    if (!cursor || !canSpeakInTab(chatTab, PeerCursor.mySeat)) return null;
    return chatTab.addMessage({
      from: Network.instance.peerContext.userId,
      name: this.makeMessageName(cursor.identifier),
      imageIdentifier: this.findImageIdentifier(cursor.identifier, 0),
      timestamp: this.calcTimeStamp(chatTab),
      tag: OUT_OF_STORY_TAG,
      text: words,
      messColor: resolveMessageColor(cursor.chatColorCode[0], '#000000'),
      sendFrom: cursor.identifier,
      senderRole: PeerCursor.myRole,
      ...this.speakerMarks(),
      offer,
    });
  }

  /**
   * Speaks a line into a tab as a piece or a peer, and tells the dice table and resource edits
   * about it.
   *
   * Image references to the speaker's data are lifted out into attachments, a trailing portrait
   * command picks the portrait and is removed from the text, and a line sent under a dice system is
   * tagged with it. A bubble's colour written in the line, `[吹き出し:桃]`, is taken out of it and of
   * every copy aimed at a target, and the line sits in it in place of `bubbles` (see
   * {@link takeBubbleNotation}). A line from a seat that chose how its dice look carries that look, for the dice
   * bot's answer to throw them in; a guest's carries no picture, since a guest may not add to the
   * room's images. A line not whispered to anyone also records who this reader last spoke as, which
   * `sendSystemMessageAsLastSpeaker` follows. A stamp sent with the line goes under it, with the
   * words standing in for it on a last line of their own, after everything else has been read out of
   * the line. A guest changes no piece by speaking, as a guest may change none by its sheet: resource
   * edits are not read out of the line, and a portrait command picks the line's portrait but leaves
   * the piece's alone. On a room server a guest's portrait also stands in none of the tab's slots. A `{目標値}` nothing else answered is filled in with
   * the number the speaker has to beat, found among the tab's rolls (see {@link findTargetNumber}),
   * or with the one the reader picked where `targetNumber` is given, in the line and in every copy of
   * it aimed at a target alike. A `{対象数}` nothing else answered is filled in after it, alike in the
   * line and in every copy, with how many pieces the copies go to (see {@link targetCountOf}), nought
   * for a line aimed at nobody. A line sent as a piece the reader may not say lines as
   * ({@link maySendAs}) is not sent, nothing of it reaches the room, the reader is told why, and null
   * comes back.
   */
  sendMessage(
    chatTab: ChatTab,
    text: string,
    gameSystem: GameSystemClass | null,
    sendFrom: string,
    sendTo?: string,
    portraitIndex?: number,
    color?: string,
    messageTargetContext?: ChatMessageTargetContext[],
    attachmentImageIdentifiers?: string[],
    replyTo?: string,
    quoteOf?: string,
    bubbles?: { light: string; dark: string },
    vnEmote?: string,
    stamp?: OutgoingStamp,
    targetNumber?: number
  ): ChatMessage | null {
    if (!this.passesSpeaker(sendFrom)) return null;
    const speaker = this.objectStore.get(sendFrom);
    const toBeat =
      targetNumber != null
        ? () => targetNumber
        : targetNumberOnce(chatTab, {
            identifier: sendFrom,
            name: speaker instanceof GameCharacter ? saidNameOf(speaker) : '',
            ownName: speaker instanceof GameCharacter ? speaker.name : '',
          });
    const answers =
      holdsTargetNumber(text) || (messageTargetContext ?? []).some((context) => holdsTargetNumber(context.text));
    const targetCount = targetCountOf(messageTargetContext);
    text = fillTargetCount(fillTargetNumber(text, toBeat), () => targetCount);
    messageTargetContext = messageTargetContext?.map((context) => ({
      ...context,
      text: takeBubbleNotation(fillTargetCount(fillTargetNumber(context.text, toBeat), () => targetCount)).text,
    }));
    const resolvedMessage = liftImageReferences(
      text,
      speaker instanceof GameCharacter ? speaker.rootDataElement : null,
      attachmentImageIdentifiers ?? []
    );
    const stamped = this.lineGoingOut(resolvedMessage.text);
    text = stamped.text;
    const attachments = [
      ...resolvedMessage.attachmentImageIdentifiers,
      ...stamped.pictures.filter((picture) => !resolvedMessage.attachmentImageIdentifiers.includes(picture)),
    ];

    const imgIndex = resolvePortraitIndex(portraitIndex);
    const messageColor = resolveMessageColor(stamped.ink ?? color, '#000000');

    const dicebot = this.objectStore.get<DiceBot>('DiceBot')!;
    const chatMessageTag = resolveChatMessageTag(gameSystem, text, dicebot);

    const chatMessage: ChatMessageContext = {
      from: Network.instance.peerContext.userId,
      to: sendTo != null ? this.whisperTo(sendTo) : undefined,
      name: this.makeMessageName(sendFrom, sendTo),
      imageIdentifier: this.findImageIdentifier(sendFrom, imgIndex),
      timestamp: this.calcTimeStamp(chatTab),
      tag: chatMessageTag,
      text,
      // A guest on a room server stands no portrait in the tab's slots, which the server would put back.
      imagePos: PeerCursor.isMyselfKeptOffTable ? undefined : this.findImagePos(sendFrom),
      messColor: messageColor,
      sendFrom: sendFrom,
      senderRole: PeerCursor.myRole,
      ...this.speakerMarks(),
    };
    if (attachments.length > 0) {
      chatMessage.attachmentImageIdentifiers = JSON.stringify(attachments);
    }
    if (stamped.pictures.length > 0) {
      const byHand = resolvedMessage.attachmentImageIdentifiers;
      chatMessage.stampAttachments = JSON.stringify(stamped.pictures.filter((picture) => !byHand.includes(picture)));
    }
    if (replyTo) {
      chatMessage.replyTo = replyTo;
    }
    if (quoteOf) {
      chatMessage.quoteOf = quoteOf;
    }
    const worn = stamped.bubble ? { light: stamped.bubble, dark: stamped.bubble } : bubbles;
    if (worn?.light) chatMessage.messBubbleLight = worn.light;
    if (worn?.dark) chatMessage.messBubbleDark = worn.dark;
    if (vnEmote) chatMessage.vnEmote = vnEmote;
    if (answers && toBeat() != null) chatMessage.answersTargetNumber = '1';
    const together = (messageTargetContext ?? []).filter((context) => context.together && context.object);
    if (together.length > 0) {
      chatMessage.aimedTogether = JSON.stringify(together.map((context) => context.object!.identifier));
    }
    const look = this.myDice.look();
    const diceLook = encodeDiceLook(look);
    if (diceLook) chatMessage.diceLook = diceLook;
    if (look.picture && this.rolePermission.canEditTabletop()) {
      chatMessage.diceImageIdentifier = look.picture;
      void this.myDice.ensureShared();
    }

    const portrait = this.applyPortraitCommand(chatMessage, text, sendFrom, imgIndex);
    this.setLastControlInfoToPeer(sendFrom, portrait.identifier, portrait.index, sendTo);
    if (stamp) this.attachStamp(chatMessage, stamp);

    const chat = this.sayInto(chatTab, chatMessage);

    const eventPlan = emitChatMessageEvents(messageTargetContext ?? undefined);
    for (const target of eventPlan.sendTargets) {
      emitSendMessage({
        messageIdentifier: chat.identifier,
        messageTarget: target,
      });
    }
    emitDiceTableMessage({ messageIdentifier: chat.identifier });
    if (this.rolePermission.canEditTabletop()) {
      emitResourceEditMessage({
        messageIdentifier: chat.identifier,
        messageTargetContext: eventPlan.resourceEditTargetContext,
      });
    }

    return chat;
  }

  /**
   * Speaks a line under a name of its own, belonging to no piece and no peer.
   *
   * This is how something on the table talks: a door or a chest saying what it is. Dice in the line
   * are rolled for it, and the result comes back under the same name. It leaves alone who this
   * reader last spoke as, since the reader did not say it, and nothing in the line reaches a
   * piece's resources, since no piece is speaking. Its stamps and the bubble's colour written in it go
   * out as those of a line said anew.
   * A `{目標値}` in it is filled in with the number to beat for that name, as for a piece, and a
   * `{対象数}` with nought, as it is aimed at nobody.
   */
  sendAsNamed(
    chatTab: ChatTab,
    text: string,
    gameSystem: GameSystemClass | null,
    name: string,
    color?: string
  ): ChatMessage {
    const toBeat = targetNumberOnce(chatTab, { identifier: '', name });
    const answers = holdsTargetNumber(text) && toBeat() != null;
    text = fillTargetCount(fillTargetNumber(text, toBeat), () => targetCountOf(null));
    const stamped = this.lineGoingOut(text);
    text = stamped.text;
    const dicebot = this.objectStore.get<DiceBot>('DiceBot')!;
    const chatMessage: ChatMessageContext = {
      from: Network.instance.peerContext.userId,
      name,
      imageIdentifier: '',
      timestamp: this.calcTimeStamp(chatTab),
      tag: resolveChatMessageTag(gameSystem, text, dicebot),
      text,
      imagePos: -1,
      messColor: resolveMessageColor(stamped.ink ?? color, '#000000'),
      sendFrom: '',
      senderRole: PeerCursor.myRole,
      ...this.speakerMarks(),
    };
    if (answers) chatMessage.answersTargetNumber = '1';
    if (stamped.bubble) chatMessage.messBubbleLight = chatMessage.messBubbleDark = stamped.bubble;
    if (stamped.pictures.length > 0) {
      chatMessage.attachmentImageIdentifiers = JSON.stringify(stamped.pictures);
      chatMessage.stampAttachments = JSON.stringify(stamped.pictures);
    }
    const chat = this.sayInto(chatTab, chatMessage);
    emitSendMessage({ messageIdentifier: chat.identifier, messageTarget: null });
    emitDiceTableMessage({ messageIdentifier: chat.identifier });
    return chat;
  }

  /**
   * Says prepared words into a tab as they were written: under a name of their own, as a piece, or as
   * the room itself. Nothing in them is rolled or read as a command, so a passage opening with
   * `1d100` goes out as written however long it is, its last word plays a cut-in as any line's
   * does, and no piece's resources or portrait change. The stamps put in it and the bubble's colour
   * written in it go out as those of a line said anew, the colour in place of the piece's bubbles. Whispered to the players named, only they and the sender read it. None but the
   * system speaks where the reader may not speak, nor anyone in the system tab, nor a piece the reader
   * may not say lines as ({@link maySendAs}), which the reader is told. Said as a piece with no colour
   * given, it goes out in the piece's first colour and bubbles, as a line typed as it does.
   */
  sendVerbatim(
    chatTab: ChatTab,
    text: string,
    as: VerbatimSpeaker,
    options: { to?: readonly string[]; color?: string } = {}
  ): ChatMessage | null {
    if (as.kind !== 'system' && !canSpeakInTab(chatTab, PeerCursor.mySeat)) return null;
    if (as.kind === 'character' && !this.passesSpeaker(as.character.identifier)) return null;
    const stamped = this.lineGoingOut(text);
    const to = (options.to ?? []).filter((identifier) => identifier.length > 0);
    const listeners = to.map((identifier) => this.findObjectName(identifier));
    const named = (name: string) => whisperName(name, listeners);
    const chatMessage: ChatMessageContext = {
      from: Network.instance.peerContext.userId,
      name: '',
      imageIdentifier: '',
      timestamp: this.calcTimeStamp(chatTab),
      tag: as.kind === 'system' ? 'system-message' : '',
      text: stamped.text,
      imagePos: -1,
      messColor: resolveMessageColor(options.color, as.kind === 'system' ? '#006633' : '#000000'),
      senderRole: PeerCursor.myRole,
      ...this.speakerMarks(),
    };
    if (as.kind === 'system') {
      chatMessage.name = encodeI18nMessage('common.chat.systemName');
    } else if (as.kind === 'named') {
      chatMessage.name = named(as.name);
      chatMessage.sendFrom = '';
    } else {
      const speaker = as.character.identifier;
      const portrait = resolvePortraitIndex(undefined);
      chatMessage.name = named(this.findObjectName(speaker));
      chatMessage.imageIdentifier = this.findImageIdentifier(speaker, portrait);
      chatMessage.imagePos = PeerCursor.isMyselfKeptOffTable ? undefined : this.findImagePos(speaker);
      chatMessage.sendFrom = speaker;
      if (!options.color) {
        chatMessage.messColor = resolveMessageColor(chatColorOf(as.character, 0), '#000000');
        const bubbles = chatBubbleOf(as.character, 0);
        if (bubbles.light) chatMessage.messBubbleLight = bubbles.light;
        if (bubbles.dark) chatMessage.messBubbleDark = bubbles.dark;
      }
    }
    if (to.length > 0) chatMessage.to = this.whisperTo(writeRecipients(to));
    if (stamped.bubble) chatMessage.messBubbleLight = chatMessage.messBubbleDark = stamped.bubble;
    if (stamped.ink) chatMessage.messColor = stamped.ink;
    if (stamped.pictures.length > 0) {
      chatMessage.attachmentImageIdentifiers = JSON.stringify(stamped.pictures);
      chatMessage.stampAttachments = JSON.stringify(stamped.pictures);
    }
    return as.kind === 'system' ? chatTab.addMessage(chatMessage) : this.sayInto(chatTab, chatMessage);
  }

  /**
   * Rewrites a line already sent, as a line said anew goes out: a bubble's colour written in it gives
   * the line that bubble, one written in none keeping the bubble it had, a stamp put inside it that
   * this version does not know, or the room does not let be sent, is written as its name, and the
   * pictures from the room's sets among its attachments follow the stamps it now holds, those it
   * no longer holds going with them, those the room has stopped since among them. A picture
   * attached by hand stays, a stamp in the line showing it too or not, and so does that of a stamp
   * under the line; for a line said by a version that kept no record of which were attached by
   * hand, those its stamps showed are taken to have come with them. For a line with a stamp
   * under it, the text is what was said with the stamp, the words standing in for it kept as the
   * last line.
   */
  editMessage(message: ChatMessage, text: string, staging: string, at: number): void {
    if (message.sentStamp) text = joinStampLine(text, standInForStamp(message.text ?? ''));
    const stamped = this.lineGoingOut(text);
    const under = stampOf(message.stamp ?? '');
    const kept = under?.kind === 'image' ? under.imageIdentifier : null;
    const recorded = message.stampAttachmentList;
    const before = recorded ?? stampPicturesIn(message.text ?? '').filter((picture) => picture !== kept);
    const attached = message.attachmentImageIdentifierList.filter((picture) => !before.includes(picture));
    const attachments = [...attached, ...stamped.pictures.filter((picture) => !attached.includes(picture))];
    message.edit(stamped.text, staging, at);
    if (stamped.bubble && message.messBubbleLight !== stamped.bubble) message.messBubbleLight = stamped.bubble;
    if (stamped.bubble && message.messBubbleDark !== stamped.bubble) message.messBubbleDark = stamped.bubble;
    if (stamped.ink && message.messColor !== stamped.ink) message.messColor = stamped.ink;
    const written = attachments.length > 0 ? JSON.stringify(attachments) : '';
    if ((message.attachmentImageIdentifiers ?? '') !== written) message.attachmentImageIdentifiers = written;
    if (stamped.pictures.length > 0 || recorded !== null) {
      const onlyForStamps = JSON.stringify(stamped.pictures.filter((picture) => !attached.includes(picture)));
      if ((message.stampAttachments ?? '') !== onlyForStamps) message.stampAttachments = onlyForStamps;
    }
  }

  /**
   * A line as it goes out, said anew or written again, and the bubble written in it.
   *
   * The bubble's colour written in it, `[吹き出し:桃]`, is taken out of the words and comes back as
   * `bubble` (see {@link takeBubbleNotation}), for the line to sit in on a light and on a dark page
   * alike, whatever bubble it was given else; null where none is written. The colour of the writing
   * after it, `[吹き出し:桃/白]`, comes back as `ink`, for the line to be written in whatever colour it
   * was given else. Of the stamps put inside
   * it, one this version does not know, or one the room does not let be sent, is written as its name
   * instead, with a space between it and any word it touches, as a stamp ends a word for the commands
   * in a line; a picture from the room's sets goes among the attachments as well, for the room saved
   * to carry it.
   */
  private lineGoingOut(said: string): {
    text: string;
    pictures: string[];
    bubble: string | null;
    ink: string | null;
  } {
    const { text, color: bubble, ink } = takeBubbleNotation(said);
    const pictures: string[] = [];
    let out = '';
    let at = 0;
    for (const site of inlineStampSites(text)) {
      const ref = stampOf(site.id);
      out += text.slice(at, site.from);
      if (!ref || !this.stampRules.allows('line', site.id)) {
        const before = out.at(-1) ?? ' ';
        const after = text[site.to] ?? ' ';
        out += `${/\s/.test(before) ? '' : ' '}${keptFromDecoration(`［${site.label}］`)}${/\s/.test(after) ? '' : ' '}`;
      } else {
        out += text.slice(site.from, site.to);
        if (ref.kind === 'image' && !pictures.includes(ref.imageIdentifier)) pictures.push(ref.imageIdentifier);
      }
      at = site.to;
    }
    return { text: out + text.slice(at), pictures, bubble, ink };
  }

  /**
   * Puts a stamp under a line about to be said, with the words standing in for it on a last line; a
   * picture from the room's sets also goes among the attachments, for a version that cannot draw it.
   * A stamp this version does not know, or one the room does not let be sent, is left off.
   */
  private attachStamp(chatMessage: ChatMessageContext, stamp: OutgoingStamp): void {
    const ref = stampOf(stamp.id);
    if (!ref || !this.stampRules.allows('line', stamp.id)) return;
    chatMessage.text = joinStampLine(chatMessage.text ?? '', stamp.words);
    chatMessage.stamp = stamp.id;
    if (ref.kind !== 'image') return;
    const attached: string[] = chatMessage.attachmentImageIdentifiers
      ? JSON.parse(chatMessage.attachmentImageIdentifiers)
      : [];
    if (!attached.includes(ref.imageIdentifier)) attached.push(ref.imageIdentifier);
    chatMessage.attachmentImageIdentifiers = JSON.stringify(attached);
  }

  private applyPortraitCommand(
    chatMessage: ChatMessageContext,
    text: string,
    sendFrom: string,
    imgIndex: number
  ): ImageIdentifierResult {
    const untouched = { identifier: chatMessage.imageIdentifier ?? '', index: imgIndex };
    const command = parsePortraitCommand(text);
    if (command.type === 'none') return untouched;

    if (command.type === 'hide') {
      chatMessage.imageIdentifier = '';
      chatMessage.text = stripPortraitCommand(text);
      return { identifier: '', index: imgIndex };
    }

    const found =
      command.type === 'index'
        ? { identifier: this.findImageIdentifier(sendFrom, command.position - 1), index: command.position - 1 }
        : this.findImageIdentifierName(sendFrom, command.name);
    if (!found.identifier) return untouched;

    chatMessage.imageIdentifier = found.identifier;
    chatMessage.text = stripPortraitCommand(text);
    const obj = this.objectStore.get(sendFrom);
    if (obj instanceof GameCharacter && this.rolePermission.canEditTabletop()) obj.selectedPortraitIndex = found.index;
    return found;
  }

  /**
   * Whom a whisper goes to, by user id, from the cursors chosen for it as `writeRecipients` writes
   * them; empty for a line to everyone. One whose target's cursor is not here at the moment, as while
   * it is on its way back or after its seat opened the page again, goes to the user it stood for
   * rather than out to everybody.
   */
  private whisperTo(chosen: string): string {
    return writeRecipients(
      recipientsOf(chosen).map((identifier) => this.findId(identifier) || PeerCursor.userIdOf(identifier) || identifier)
    );
  }

  private findId(identifier: string): string {
    const object = this.objectStore.get(identifier);
    if (object instanceof GameCharacter) {
      return object.identifier;
    } else if (object instanceof PeerCursor) {
      return object.userId;
    }
    return '';
  }

  private resolveChatTab(identifier?: string): ChatTab | null {
    if (!identifier) return null;
    const tab = this.objectStore.get<ChatTab>(identifier);
    return tab instanceof ChatTab ? tab : null;
  }

  /** Whether the line being sent is a notice said as somebody, which no switch hears. */
  private tellsNotice = false;

  /** Whose doing the lines being sent are; see {@link alongTrail}. */
  private trail: SaidTrail | null = null;

  /**
   * Sends, through `send`, which sends at once, lines a switch on the table has said: each is announced
   * with the switches that led to it, so that those listening do not answer one another for ever.
   */
  alongTrail<T>(trail: SaidTrail, send: () => T): T {
    const before = this.trail;
    this.trail = trail;
    try {
      return send();
    } finally {
      this.trail = before;
    }
  }

  /**
   * Puts a line somebody at this seat says into a tab, and announces that it was said here, for the
   * switches listening. A line that comes in from the room, from a file or from another tab is not said
   * here, and passes by this.
   */
  private sayInto(chatTab: ChatTab, chatMessage: ChatMessageContext): ChatMessage {
    const chat = chatTab.addMessage(chatMessage);
    if (!this.tellsNotice) emitLineSaid({ messageIdentifier: chat.identifier, trail: this.trail });
    return chat;
  }

  /** How deep the sending is in lines a game master wrote for another to say; see {@link asMastersWords}. */
  private mastersWordsDepth = 0;

  /**
   * Sends, through `send`, which sends at once, lines a game master wrote for whoever sets them off to
   * say, as a switch's lines are: each is marked as the master's words, so that a number to beat it
   * writes out is taken as the master's, whoever pressed it.
   */
  asMastersWords<T>(send: () => T): T {
    this.mastersWordsDepth++;
    try {
      return send();
    } finally {
      this.mastersWordsDepth--;
    }
  }

  /** How deep the sending is in lines the rules of play say for a piece; see {@link asRulesWords}. */
  private rulesWordsDepth = 0;

  /**
   * Sends, through `send`, which sends at once, lines the rules of play say for a piece from whichever
   * seat carries them out, as what a fall does is rolled as the piece that fell: none of them is the
   * reader's own choice of whom to speak as, so the room's limit on that holds none of them back, as
   * it holds back none of the master's words ({@link maySendAs}). Nothing marks them.
   */
  asRulesWords<T>(send: () => T): T {
    this.rulesWordsDepth++;
    try {
      return send();
    } finally {
      this.rulesWordsDepth--;
    }
  }

  /**
   * Whether a line may go out from this seat said as `sendFrom`. Said as the reader, or as anything
   * that is not a piece, it always may; said as a piece, where the reader may speak as it
   * (`ChatSpeakerService.maySpeakAs`), or where whom it is said as is not the reader's choice: the
   * master's words a switch says for whoever presses it ({@link asMastersWords}), and what the rules
   * of play say for a piece ({@link asRulesWords}). Every way a line is sent asks this before
   * anything of the line is said or carried out.
   */
  maySendAs(sendFrom: string): boolean {
    if (this.mastersWordsDepth > 0 || this.rulesWordsDepth > 0) return true;
    return this.speakers.maySpeakAs(sendFrom);
  }

  /**
   * Whether a line said as `sendFrom` may go out ({@link maySendAs}), telling the reader at the bottom
   * of the screen where it may not, without naming whom it was to be said as, which may be a name kept
   * from them. Every way a line is sent turns it away here, so the reader learns why nothing was said
   * however it was sent.
   */
  private passesSpeaker(sendFrom: string): boolean {
    if (this.maySendAs(sendFrom)) return true;
    const t = this.injector.get(TRANSLATE_FN);
    this.injector.get(SnackbarService).show(t('feature.roomSettings.speakerKeptToOwnPieces'));
    return false;
  }

  /** How deep the sending is in lines an AI linked to this seat sent; see {@link asAiWords}. */
  private aiWordsDepth = 0;

  /**
   * Sends, through `send`, which sends at once, lines an AI linked to this seat sent on its behalf:
   * each is marked as the AI's, so that everyone at the table can tell them from the person's.
   */
  asAiWords<T>(send: () => T): T {
    this.aiWordsDepth++;
    try {
      return send();
    } finally {
      this.aiWordsDepth--;
    }
  }

  /** The marks on a line for who wrote it: the master's words, or an AI's. */
  private speakerMarks(): Pick<ChatMessageContext, 'mastersWords' | 'via'> {
    return {
      ...(this.mastersWordsDepth > 0 ? { mastersWords: '1' } : {}),
      ...(this.aiWordsDepth > 0 ? { via: 'ai' } : {}),
    };
  }

  private findObjectName(identifier: string): string {
    const object = this.objectStore.get(identifier);
    if (object instanceof GameCharacter) {
      return saidNameOf(object);
    } else if (object instanceof PeerCursor) {
      return object.name;
    }
    return PeerCursor.standingFor(identifier)?.name ?? identifier;
  }

  private makeMessageName(sendFrom: string, sendTo?: string): string {
    const listeners = recipientsOf(sendTo).map((identifier) => this.findObjectName(identifier));
    return whisperName(this.findObjectName(sendFrom), listeners);
  }

  private setLastControlInfoToPeer(sendFrom: string, imageIdentifier: string, imgindex: number, sendTo?: string): void {
    const sendFromName = this.findObjectName(sendFrom);
    const peerCursor = PeerCursor.myCursor;

    if (!peerCursor) {
      return;
    }
    if (sendTo == null || sendTo.length < 1) {
      if (peerCursor.lastControlImageIdentifier !== imageIdentifier) {
        peerCursor.lastControlImageIdentifier = imageIdentifier;
      }
      if (peerCursor.lastControlCharacterName !== sendFromName) {
        peerCursor.lastControlCharacterName = sendFromName;
      }
      if (peerCursor.lastControlSendFrom !== sendFrom) {
        peerCursor.lastControlSendFrom = sendFrom;
      }
      if (peerCursor.lastControlImageIndex !== imgindex) {
        peerCursor.lastControlImageIndex = imgindex;
      }
    } else {
      // does nothing for a whisper
    }
  }

  private findImageIdentifierName(sendFrom: string, name: string): ImageIdentifierResult {
    const object = this.objectStore.get(sendFrom);
    if (object instanceof GameCharacter) {
      const data: DataElement | null = object.imageDataElement;
      if (!data) return findImageIdentifierByName([], name);
      const entries: ImageNameEntry[] = [];
      for (const child of data.children) {
        if (child instanceof DataElement) {
          const img = this.imageStorage.get(child.value as string);
          entries.push({
            label: portraitNameOf(child),
            identifier: img ? img.identifier : '',
          });
        }
      }
      return findImageIdentifierByName(entries, name);
    }
    return { identifier: '', index: 0 };
  }

  private findImageIdentifier(sendFrom: string, index: number): string {
    const object = this.objectStore.get(sendFrom);
    if (object instanceof GameCharacter) {
      if (index >= 0 && object.imageDataElement && object.imageDataElement.children.length > index) {
        const img = this.imageStorage.get(object.imageDataElement.children[index].value as string);
        if (img) {
          return img.identifier;
        }
      }
      return '';
    } else if (object instanceof PeerCursor) {
      return object.imageIdentifier;
    }
    return '';
  }

  private findImagePos(identifier: string): number {
    const object = this.objectStore.get(identifier);
    if (object instanceof GameCharacter) return resolveImagePos(object.portraitPosition ?? undefined);
    return -1;
  }

  /**
   * Says a line again in another tab, as though it had been said there.
   *
   * It goes to the end of that tab rather than back into the middle of it under its old time:
   * a line copied over is being brought into that conversation now. A guest on a room server's copy
   * stands no portrait in the tab's slots, which the server would put back.
   */
  copyMessageToTab(message: ChatMessage, chatTab: ChatTab): ChatMessage {
    const context = copiedMessageContext(message, this.calcTimeStamp(chatTab));
    if (PeerCursor.isMyselfKeptOffTable) context.imagePos = undefined;
    return chatTab.addMessage(context);
  }

  private calcTimeStamp(chatTab: ChatTab): number {
    const now = this.clock.now();
    const latest = chatTab.latestTimeStamp;
    return calcChatTimestamp(now, latest);
  }
}

/** The pictures from the room's sets that the stamps put inside a line show, whatever the room lets be sent now. */
function stampPicturesIn(text: string): string[] {
  const pictures: string[] = [];
  for (const site of inlineStampSites(text)) {
    const ref = stampOf(site.id);
    if (ref?.kind === 'image' && !pictures.includes(ref.imageIdentifier)) pictures.push(ref.imageIdentifier);
  }
  return pictures;
}
