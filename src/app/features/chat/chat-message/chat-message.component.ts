import { DatePipe, NgClass, NgStyle, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { PieceResetService } from '@axe/application/character/piece-reset.service';
import { type ResetUndoResult, ResetUndoService } from '@axe/application/character/reset-undo.service';
import { ChatClockService } from '@axe/application/chat/chat-clock.service';
import { ChatLineEditService } from '@axe/application/chat/chat-line-edit.service';
import { ChatLogClearService } from '@axe/application/chat/chat-log-clear.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { ChatReactionService } from '@axe/application/chat/chat-reaction.service';
import { ChatTabNameService } from '@axe/application/chat/chat-tab-name.service';
import { StampPackService } from '@axe/application/chat/stamp-pack.service';
import { StampRulesService } from '@axe/application/chat/stamp-rules.service';
import { SystemAvatarKind, SystemAvatarService } from '@axe/application/chat/system-avatar.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TabletopActionService } from '@axe/application/tabletop/tabletop-action.service';
import { TabletopDisplayService } from '@axe/application/tabletop/tabletop-display.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { MenuLayoutService } from '@axe/application/ui/menu-layout.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { SkinService } from '@axe/application/ui/skin.service';
import { ThemeService } from '@axe/application/ui/theme.service';
import { transientSignal } from '@axe/application/ui/transient-signal';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { Network } from '@axe/core/network/network';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { isElementNode } from '@axe/core/util/dom-node';
import { GameCharacter } from '@axe/domain/character/game-character';
import { SAID_HIDDEN_NAME } from '@axe/domain/character/hidden-name';
import { showsPictureLook } from '@axe/domain/character/picture-look-of';
import { ChatBookmarkKind } from '@axe/domain/chat/chat-bookmark';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { chatOfferShown } from '@axe/domain/chat/chat-offer';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { canRoleSpeakTab } from '@axe/domain/chat/chat-tab-permission';
import { emojiAloneCount, LARGE_EMOJI_MAX } from '@axe/domain/chat/emoji-alone';
import { inlineStampsAlone, inlineStampSites } from '@axe/domain/chat/inline-stamp';
import { IMAGE_STAMP_PREFIX, isPictureStamp, stampOf } from '@axe/domain/chat/stamp-catalog';
import { saidWithStamp } from '@axe/domain/chat/stamp-line';
import { aimedTogetherIdentifiers, canPinAsTargetNumber, mayPinTargetNumber } from '@axe/domain/chat/target-number';
import { TOGETHER_SEPARATOR } from '@axe/domain/dice/roll-target-suffix';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { type ChatToolName, chatToolOf, menuCommandOf } from '@axe/domain/ui/menu-command';
import { menuItemsOf } from '@axe/domain/ui/menu-layout';
import { encodeVnEmote, vnBodyOf, vnEmoteOf } from '@axe/domain/visual-novel/vn-emote';
import { vnEmoteLabels } from '@axe/domain/visual-novel/vn-emote-label';
import { ChatBookmarkService } from '@axe/features/chat/chat-bookmark.service';
import { ChatComposeService } from '@axe/features/chat/chat-compose.service';
import { ChatLineEditorComponent } from '@axe/features/chat/chat-line-editor/chat-line-editor.component';
import {
  ChatLineAbilities,
  chatLineAbilities,
  ChatLinePermissions,
} from '@axe/features/chat/chat-message/chat-line-abilities';
import { ChatLineSelection, wordsPickedOutIn } from '@axe/features/chat/chat-message/chat-line-selection';
import {
  buildChatBookmarkMenu,
  buildChatMessageContextMenu,
  type ChatMessageMenuState,
  TARGET_NUMBER_PIN_KEYS,
} from '@axe/features/chat/chat-message/chat-message-context-menu';
import { ChatMessageReactionsComponent } from '@axe/features/chat/chat-message/chat-message-reactions.component';
import { isChatTextHidden, readableChatText } from '@axe/features/chat/chat-message/chat-readable-text';
import { CHAT_OFFER_BUTTONS, openChatOffer } from '@axe/features/chat/chat-offer/open-chat-offer';
import { formatChatTickerMessage } from '@axe/features/chat/chat-ticker/chat-ticker-layout';
import { ChatTickerSelectionService } from '@axe/features/chat/chat-ticker-selection.service';
import { StampPickerService } from '@axe/features/chat/stamp/stamp-picker.service';
import { SystemAvatarMenuService } from '@axe/features/chat/system-avatar-menu.service';
import { DiceRollStageComponent } from '@axe/ui/components/dice-roll-stage/dice-roll-stage.component';
import { EffectPictureComponent } from '@axe/ui/components/effect-picture/effect-picture.component';
import { StampComponent } from '@axe/ui/components/stamp/stamp.component';
import { roomStampViewSource, stampMarkup, stampViewOf } from '@axe/ui/components/stamp/stamp-view';
import { ReloadNoticeDirective } from '@axe/ui/directives/reload-notice.directive';
import { ChatColorStylePipe } from '@axe/ui/pipes/chat-color-style.pipe';
import { LinkifyPipe } from '@axe/ui/pipes/linkify.pipe';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { decorateChatStyleText, InlineStampMarkup } from '@axe/ui/text-decoration/decorate-chat-text';
import { TranslocoModule } from '@jsverse/transloco';

/** How long a line stays lit after a jump to it, before it fades back. */
const LINE_FLASH_MS = 1800;

/** The kinds of mark a line can carry, in the order they are offered. */
const BOOKMARK_KINDS: readonly ChatBookmarkKind[] = ['shared', 'personal'];

/** How many lines have been drawn, for the seals in each to take filter ids no other drawing of the line has. */
let linesDrawn = 0;

/** One chat tool as the toolbar over a line draws it: its mark, what it is called, and what pressing it does. */
interface ChatToolButton {
  /** The entry of the arrangement it stands for, which tells two entries of one tool apart. */
  readonly id: string;
  readonly tool: ChatToolName;
  /** What the tests reach the button by, after `chat-message-action-`. */
  readonly testId: string;
  readonly icon: string;
  readonly title: string;
  /** The kind of thing the press opens, for the screen reader, where it opens one. */
  readonly popup?: 'menu' | 'listbox';
  /** Whether the button warns of what it does, as deleting does. */
  readonly danger?: boolean;
  readonly press: (event: MouseEvent) => void;
}

@Component({
  selector: 'chat-message',
  templateUrl: './chat-message.component.html',
  host: {
    class: 'block',
    '[attr.data-message-id]': 'chatMessage.identifier',
    '[class.chat-message-highlight]': 'isHighlighted()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReloadNoticeDirective,
    StampComponent,
    NgClass,
    NgStyle,
    NgTemplateOutlet,
    DatePipe,
    LinkifyPipe,
    ChatColorStylePipe,
    ChatMessageReactionsComponent,
    SafePipe,
    TranslocoModule,
    DiceRollStageComponent,
    ChatLineEditorComponent,
    EffectPictureComponent,
  ],
})
export class ChatMessageComponent {
  /** The panels a bubble has to read against, which a skin may have moved. */
  protected readonly skins = inject(SkinService);

  private readonly chatMessageService = inject(ChatMessageService);
  private readonly lineEdit = inject(ChatLineEditService);
  private readonly logClear = inject(ChatLogClearService);
  private readonly resetUndo = inject(ResetUndoService);
  private readonly pieceReset = inject(PieceResetService);
  private readonly clock = inject(ChatClockService);
  private readonly chatBookmarks = inject(ChatBookmarkService);
  private readonly chatTickerSelection = inject(ChatTickerSelectionService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly imageStorage = inject(ImageStorage);
  /** This drawing of a line, apart from any other drawing of the same line in another window. */
  private readonly drawing = ++linesDrawn;
  private readonly stampPacks = inject(StampPackService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly tabNames = inject(ChatTabNameService);
  /** The chat tools as this screen has arranged them, each entry with the tool it stands for and its mark. */
  private readonly chatToolEntries = (() => {
    const layout = inject(MenuLayoutService).layoutOf('chatTools');
    return computed(() =>
      menuItemsOf(layout()).flatMap((node) => {
        const command = menuCommandOf(node.command);
        const tool = command && chatToolOf(command);
        return tool ? [{ node, tool, icon: node.icon ?? command.icon }] : [];
      })
    );
  })();
  private readonly language = inject(LanguageService);
  private readonly uiSignalService = inject(UiSignalService);
  /** The panel this line is being read in, where it is being read in one that can answer. */
  private readonly compose = inject(ChatComposeService, { optional: true });
  private readonly rolePermission = inject(RolePermissionService);
  private readonly tabletopService = inject(TabletopService);
  private readonly tabletopActions = inject(TabletopActionService);
  private readonly tabletopDisplay = inject(TabletopDisplayService);
  protected readonly theme = inject(ThemeService);
  private readonly systemAvatar = inject(SystemAvatarService);
  private readonly systemAvatarMenu = inject(SystemAvatarMenuService);
  private readonly chatPrefs = inject(ChatPreferencesService);
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly confirm = inject(ConfirmService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly viewport = inject(ViewportService);
  private readonly panels = inject(PanelService);

  protected get canRevealSecret(): boolean {
    return this.rolePermission.canSeeHidden();
  }

  /** The line this row draws. */
  protected readonly chatMessageInput = input.required<ChatMessage>({ alias: 'chatMessage' });

  /**
   * Whether the line is only to be read.
   *
   * A window that shows a tab's lines going past is for following them, not for working on
   * them, so it offers none of the buttons that hover over a line.
   */
  readonly readOnly = input(false);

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
  private get abilities(): ChatLineAbilities {
    return chatLineAbilities({ message: this.chatMessage, readOnly: this.readOnly() }, this.may);
  }

  /** Whether the pencil is offered on this line. */
  get canChange(): boolean {
    return this.abilities.change;
  }

  /**
   * The stamp the line was sent with, drawn large under what was said with it; null for a line of
   * words, and for a picture from the room that is not here, whose line is shown as its words, the
   * stand-in for the stamp among them.
   */
  protected readonly sentStamp = computed(() => {
    const message = this.chatMessageInput();
    this.objectChange.versionOf(message.identifier)();
    const stampId = message.sentStamp;
    const ref = stampOf(stampId);
    if (ref?.kind === 'image') {
      this.objectChange.fileVersion();
      if (!this.imageStorage.get(ref.imageIdentifier)?.url) return null;
    }
    return stampId;
  });

  /** The pictures attached to the line, less those drawn as its stamps, under it or inside it. */
  protected readonly shownAttachments = computed(() => {
    const stamps = [this.sentStamp(), ...inlineStampSites(this.chatMessageInput().text ?? '').map((site) => site.id)];
    const drawn = new Set<string>();
    for (const stampId of stamps) {
      const ref = stampOf(stampId);
      if (ref?.kind === 'image') drawn.add(ref.imageIdentifier);
    }
    return this.attachmentImageFiles().filter((image) => !drawn.has(image.identifier));
  });
  /**
   * How large the stamp a line was sent as is drawn: a picture larger than the app's own, so that
   * the words in it read.
   */
  protected stampLineSize(stampId: string, compact: boolean): number {
    if (isPictureStamp(stampId)) return compact ? 88 : 128;
    return this.ownStampLineSize(compact);
  }

  /** How large a stamp of the app's own is drawn on a line of its own, and so a few emoji standing alone. */
  private ownStampLineSize(compact: boolean): number {
    return compact ? 64 : 96;
  }

  /**
   * How large the letters of a line made of a few emoji alone are drawn, in pixels, as large as a
   * stamp of the app's own sent on its own in either layout; null for any other line, drawn at the
   * size of the chat's letters. A secret, a whisper, a notice and a dice bot's answer keep that
   * size, and so does a line sent with a picture. Worked out again only as the line or the layout
   * changes.
   */
  protected readonly emojiLineSize = computed<number | null>(() => {
    const message = this.chatMessageInput();
    this.objectChange.versionOf(message.identifier)();
    if (this.isSecret() || this.isDirect() || message.isSystem || message.isSystemMessage) return null;
    if (message.attachmentImageIdentifierList.length > 0) return null;
    const count = emojiAloneCount(vnBodyOf(message.vnEmote, message.text ?? ''));
    if (count === null || count > LARGE_EMOJI_MAX) return null;
    return this.ownStampLineSize(this.chatSimpleDispFlag());
  });

  /** The message this row draws, as passed in through the `chatMessage` input. */
  get chatMessage(): ChatMessage {
    return this.chatMessageInput();
  }

  /**
   * Whether the line wears the mark of a roll the room server made. Only on a room server, which
   * takes the mark off whatever a device sends; with SkyWay any device could put it on.
   */
  get showsServerRoll(): boolean {
    const message = this.chatMessage;
    return !!message.isServerRoll && message.isDicebot && Network.transport === 'server';
  }

  /** Whether the line was posted by the app itself, whose name and text are translation keys to decode. */
  get isSystemMessage(): boolean {
    return !!this.chatMessage.isSystemMessage;
  }

  readonly simpleDispFlagTime = input(false);
  readonly simpleDispFlagUserId = input(false);
  readonly chatSimpleDispFlag = input(false);

  /** The bubble the sender asked for on the theme being looked at, if they asked for one. */
  protected bubbleFor(message: ChatMessage): string {
    return this.theme.resolved() === 'dark' ? message.messBubbleDark : message.messBubbleLight;
  }

  /**
   * Whether the line is still under wraps, read through the object's version.
   *
   * Revealing a secret roll only changes the message's tag. Nothing else this component
   * draws while the line is hidden depends on that message, so without a version to watch
   * the view keeps the cover on until some unrelated thing forces it to draw again - which
   * looks exactly like the reveal failing to reach the other players.
   */
  readonly isSecret = computed(() => {
    const chatMessage = this.chatMessageInput();
    this.objectChange.versionOf(chatMessage.identifier)();
    return chatMessage.isSecret;
  });

  readonly isDirect = computed(() => {
    const chatMessage = this.chatMessageInput();
    this.objectChange.versionOf(chatMessage.identifier)();
    return chatMessage.isDirect;
  });

  /**
   * The marks on the line, the room's and this reader's own, each by the name it shows under, or null
   * for a kind the line does not carry.
   */
  readonly bookmarks = computed<Record<ChatBookmarkKind, { name: string } | null>>(() => {
    const chatMessage = this.chatMessageInput();
    this.objectChange.versionOf(chatMessage.identifier)();
    const markOf = (kind: ChatBookmarkKind) =>
      this.chatBookmarks.isBookmarked(chatMessage, kind)
        ? { name: this.chatBookmarks.nameOf(chatMessage, kind) }
        : null;
    return { shared: markOf('shared'), personal: markOf('personal') };
  });

  /** Every wording the line has had, oldest first, or none where no earlier wording was kept. */
  readonly versions = computed(() => {
    const chatMessage = this.chatMessageInput();
    this.objectChange.versionOf(chatMessage.identifier)();
    this.objectChange.trackMyCursor();
    // Words kept from this reader, as a secret roll's are, are kept from them in every wording.
    if (isChatTextHidden(chatMessage, this.canRevealSecret)) return [];
    return chatMessage.versions;
  });

  /** Whether the line's history of edits is open under it. */
  readonly isHistoryOpen = signal(false);

  /** Opens the line's history of edits under it, or closes it, from the edited mark or the line's menu. */
  toggleHistory(): void {
    if (this.versions().length === 0) return;
    this.isHistoryOpen.update((open) => !open);
  }

  /** An earlier wording of the line as HTML, with markup escaped and the chat's decorations applied. */
  protected decorateVersion(text: string): string {
    return decorateChatStyleText(text);
  }

  readonly isEdited = computed(() => {
    const chatMessage = this.chatMessageInput();
    this.objectChange.versionOf(chatMessage.identifier)();
    return chatMessage.fixd;
  });

  readonly systemAvatarImage = computed<{ kind: SystemAvatarKind; url: string; isSpeaker: boolean } | null>(() => {
    const chatMessage = this.chatMessageInput();
    const isSystem = chatMessage.isSystemMessage;
    if (!isSystem && !(chatMessage.isDicebot && !this.imageFile().url)) return null;
    const kind: SystemAvatarKind = isSystem ? 'system' : 'dice';

    if (this.systemAvatar.isSpeakerVisible()) {
      const speakerUrl = this.speakerImageUrl();
      if (speakerUrl.length > 0) return { kind, url: speakerUrl, isSpeaker: true };
    }
    if (!this.systemAvatar.isVisible()) return null;
    const url = isSystem ? this.systemAvatar.systemUrl() : this.systemAvatar.diceUrl();
    if (url.length < 1) return null;
    return { kind, url, isSpeaker: false };
  });

  private readonly speakerImageUrl = computed<string>(() => {
    const chatMessage = this.chatMessageInput();
    const character = this.rollSourceImageUrl();
    if (character.length > 0) return character;
    const own = this.imageFile().url;
    if (own.length > 0) return own;
    this.objectChange.collectionOf('PeerCursor')();
    const userId = chatMessage.originFrom || chatMessage.from;
    if (!userId) return '';
    return PeerCursor.findByUserId(userId)?.image?.url ?? '';
  });

  /** The line a dice result answers, once it has been found in the tab. */
  private rollSource: { dice: string; source: string } | null = null;

  /**
   * The picture of the line a dice result answers.
   *
   * Until that line is found the whole tab is followed, since it may yet arrive. Once found only
   * that line is, so a tab that keeps growing does not send every dice row looking again.
   */
  private rollSourceImageUrl(): string {
    const chatMessage = this.chatMessageInput();
    if (!chatMessage.isDicebot) return '';
    this.objectChange.fileVersion();
    const chatTab = this.objectStore.get<ChatTab>(chatMessage.tabIdentifier);
    if (!chatTab) return '';
    const found = this.rollSource;
    if (found?.dice === chatMessage.identifier) {
      this.objectChange.versionOf(found.source)();
      const source = this.objectStore.get<ChatMessage>(found.source);
      if (source?.parent === chatTab) return source.image?.url ?? '';
      this.rollSource = null;
    }
    this.objectChange.versionOf(chatTab.identifier)();
    const source = chatTab.findRollSource(chatMessage);
    if (source) this.rollSource = { dice: chatMessage.identifier, source: source.identifier };
    return source?.image?.url ?? '';
  }

  protected onSystemAvatarContextMenu(event: Event, kind: SystemAvatarKind): void {
    this.systemAvatarMenu.openContextMenu(event, kind);
  }

  /**
   * What can be done with the line, opened by a right click or a press held on it.
   *
   * The buttons over a line only show under a mouse, so a touch screen reaches the same actions
   * through this. A link keeps the browser's own menu, and so does a line being edited. So does a
   * right click while words reaching into the line are picked out, which is how they are copied
   * with a mouse; a press held on a touch screen still opens this, and copies just those words.
   * Pictures keep the browser's menu as {@link keepsBrowserMenu} tells, and nothing opens over
   * words being picked out on a touch screen, where the system's own handles are over them.
   */
  protected onMessageContextMenu(event: MouseEvent): void {
    const message = this.chatMessage;
    if (this.readOnly() || this.isEditing()) return;
    if (this.isSelectingText()) return;
    if (this.keepsBrowserMenu(event.target)) return;
    const picked = wordsPickedOutIn(this.hostElement.nativeElement);
    if (picked.reachesLine && !this.viewport.isTouch()) return;
    if (!this.pointerDeviceService.isAllowedToOpenContextMenu) return;

    const actions = this.lineActions(picked.inside);
    if (actions.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    this.contextMenuService.open(this.pointerDeviceService.pointers[0], actions, this.displayName(message.name), {
      forGuests: true,
    });
  }

  /**
   * Everything that can be done with the line, as the menu offers it: what a right click or a press
   * held on the line opens, and the toolbar's last button. `selectedText` is the words picked out
   * inside the line, copied in place of all of it; empty where none are.
   *
   * Each item is offered only to whoever may do it, so the menu is opened for a guest too, who finds
   * in it what a guest may do: copying the words, keeping marks of their own, reading round the line.
   */
  private lineActions(selectedText: string): ContextMenuAction[] {
    const message = this.chatMessage;
    return buildChatMessageContextMenu(
      {
        canInteract: this.canInteract,
        canReact: this.canReact,
        canShareAsMemo: this.canShareAsMemo,
        canChange: this.canChange,
        afterWhisperTargets: this.canMakeAfterWhisper
          ? this.whisperTargets().map((peer) => ({ identifier: peer.identifier, name: peer.name }))
          : null,
        bookmarkKinds: this.bookmarkKinds(),
        canUndoAfterWhisper: this.canUndoAfterWhisper,
        canPseudoDelete: this.canPseudoDelete,
        canClearBefore: this.linesBefore().length > 0,
        canShowInTicker: this.canShowInTicker(),
        copyTargets: this.canCopyToTab
          ? this.copyTargets().map((tab) => ({ identifier: tab.identifier, name: this.tabNames.nameOf(tab) }))
          : [],
        hasOriginal: !!(this.replyPreview() || this.quotePreview()),
        hasHistory: this.versions().length > 0,
        isHistoryOpen: this.isHistoryOpen(),
        text: this.readableText(message),
        selectedText,
        isTouch: this.viewport.isTouch(),
        targetNumberPin: this.targetNumberPin(),
      },
      {
        reply: () => this.clickReply(),
        quote: () => this.clickQuote(),
        react: () => this.openReactionPicker(this.hostElement.nativeElement),
        copyToTab: (identifier) => {
          const tab = this.copyTargets().find((candidate) => candidate.identifier === identifier);
          if (tab) this.copyToTab(tab);
        },
        shareAsMemo: () => this.clickShareAsMemo(),
        edit: () => this.startEdit(),
        whisperTo: (identifier) => {
          const peer = this.whisperTargets().find((candidate) => candidate.identifier === identifier);
          if (peer) this.whisperTo(peer);
        },
        toggleBookmark: (kind) => this.toggleBookmark(kind),
        undoAfterWhisper: () => this.undoAfterWhisper(),
        pseudoDelete: () => void this.pseudoDelete(),
        clearBefore: () => void this.clearBefore(),
        showInTicker: () => this.clickShowInTicker(),
        toggleHistory: () => this.toggleHistory(),
        jumpToOriginal: () => (this.replyPreview() ? this.jumpToReplyTarget() : this.jumpToQuoteTarget()),
        copyText: (text) => this.copyText(text),
        selectText: () => this.selectText(),
        toggleTargetNumberPin: () => this.toggleTargetNumberPin(),
      },
      this.t
    );
  }

  /**
   * Whether the reader may set the line as its tab's number to beat, or take it off as that: a line
   * shown to all that comes to a number, a roll or one writing out a number to beat, to a reader who
   * may do so in its tab (see {@link mayPinTargetNumber}); null where neither.
   */
  private targetNumberPin(): ChatMessageMenuState['targetNumberPin'] {
    const message = this.chatMessage;
    if (this.readOnly() || !canPinAsTargetNumber(message)) return null;
    const tab = this.objectStore.get<ChatTab>(message.tabIdentifier);
    if (!tab || !mayPinTargetNumber(tab, PeerCursor.myRole)) return null;
    if (tab.pinnedTargetNumber === message.identifier) return 'unpin';
    return message.isDicebot ? 'pin' : 'pinPresented';
  }

  /** Sets the line as its tab's number to beat, or takes it off as that where it is already. */
  private toggleTargetNumberPin(): void {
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
    const message = this.chatMessageInput();
    if (!canPinAsTargetNumber(message)) return false;
    const tab = this.objectStore.get<ChatTab>(message.tabIdentifier);
    if (!tab) return false;
    this.objectChange.versionOf(tab.identifier)();
    return tab.pinnedTargetNumber === message.identifier;
  });

  /** The kinds of mark the reader may put on the line or take off, with whether it carries each. */
  private bookmarkKinds(): { kind: ChatBookmarkKind; isBookmarked: boolean }[] {
    return BOOKMARK_KINDS.filter((kind) => this.canBookmark(kind)).map((kind) => ({
      kind,
      isBookmarked: !!this.bookmarks()[kind],
    }));
  }

  /**
   * The chat tools the toolbar over the line offers at once, in the order this screen has arranged
   * them, each only where the reader may do it with this line, or null where the toolbar is to be
   * left out: a line only to be read, a line being edited, or one nothing can be done with.
   *
   * Deleting may stand there beside editing, both being what the speaker does to their own line;
   * it asks before it deletes, so having it at hand does not make it easy to do by mistake.
   */
  protected readonly toolbarTools = computed<ChatToolButton[] | null>(() => {
    const message = this.chatMessageInput();
    this.followToolbarSources(message);
    if (this.readOnly() || this.isEditing()) return null;
    const tools: ChatToolButton[] = [];
    for (const { node, tool, icon } of this.chatToolEntries()) {
      const button = this.chatToolButton(tool);
      if (button) tools.push({ ...button, id: node.id, icon, title: node.label ?? button.title });
    }
    // The menu holds at least the words of any line whose words are shown, so the toolbar is told
    // from these few answers rather than by building the menu.
    const words = !isChatTextHidden(message, this.canRevealSecret) && (message.text ?? '').trim().length > 0;
    return tools.length > 0 || words ? tools : null;
  });

  /**
   * Follows what the buttons over the line are worked out from and no signal of their own tells:
   * the line and the tab it is in, the reader's role, whether a room server is in the way, and the
   * language their names are in.
   */
  private followToolbarSources(message: ChatMessage): void {
    this.objectChange.versionOf(message.identifier)();
    const tab = message.parent;
    if (tab instanceof ChatTab) this.objectChange.versionOf(tab.identifier)();
    this.objectChange.trackMyCursor();
    this.objectChange.networkVersion();
    this.language.currentLang();
    this.bookmarks();
  }

  /** A chat tool as a button over this line, or null where the reader may not do that with the line. */
  private chatToolButton(tool: ChatToolName): Omit<ChatToolButton, 'icon' | 'id'> | null {
    const named = (key: string) => this.t(key);
    switch (tool) {
      case 'reply':
        return this.canInteract
          ? { tool, testId: 'reply', title: named('feature.chat.message.reply'), press: () => this.clickReply() }
          : null;
      case 'quote':
        return this.canInteract
          ? { tool, testId: 'quote', title: named('feature.chat.message.quote'), press: () => this.clickQuote() }
          : null;
      case 'react':
        return this.canReact
          ? {
              tool,
              testId: 'react',
              title: named('feature.chat.message.react'),
              popup: 'listbox',
              press: (event) => this.openReactionPicker(event.currentTarget),
            }
          : null;
      case 'bookmark':
        return this.canBookmarkAny
          ? {
              tool,
              testId: 'bookmark',
              title: named('feature.chat.message.bookmarks.button'),
              popup: 'menu',
              press: (event) => this.openBookmarkMenu(event),
            }
          : null;
      case 'copyText': {
        const text = this.readableText(this.chatMessage);
        return text.length > 0
          ? { tool, testId: 'copy', title: named('feature.chat.message.copyText'), press: () => this.copyText(text) }
          : null;
      }
      case 'shareAsMemo':
        return this.canInteract && this.canShareAsMemo
          ? {
              tool,
              testId: 'memo',
              title: named('feature.chat.message.shareAsMemo'),
              press: () => this.clickShareAsMemo(),
            }
          : null;
      case 'ticker':
        return this.canShowInTicker()
          ? {
              tool,
              testId: 'ticker',
              title: named('feature.chat.message.ticker'),
              press: () => this.clickShowInTicker(),
            }
          : null;
      case 'targetNumber': {
        const pin = this.targetNumberPin();
        return pin
          ? {
              tool,
              testId: 'target-number',
              title: named(`feature.chat.message.${TARGET_NUMBER_PIN_KEYS[pin]}`),
              press: () => this.toggleTargetNumberPin(),
            }
          : null;
      }
      case 'history':
        return this.versions().length > 0
          ? {
              tool,
              testId: 'history',
              title: named(`feature.chat.message.history.${this.isHistoryOpen() ? 'close' : 'open'}`),
              press: () => this.toggleHistory(),
            }
          : null;
      case 'original':
        return this.replyPreview() || this.quotePreview()
          ? {
              tool,
              testId: 'original',
              title: named('feature.chat.message.jumpToOriginal'),
              press: () => (this.replyPreview() ? this.jumpToReplyTarget() : this.jumpToQuoteTarget()),
            }
          : null;
      case 'edit':
        return this.canChange
          ? { tool, testId: 'edit', title: named('feature.chat.message.edit'), press: () => this.startEdit() }
          : null;
      case 'delete':
        return this.canPseudoDelete
          ? {
              tool,
              testId: 'delete',
              title: named('feature.chat.message.deleteLine'),
              danger: true,
              press: () => void this.pseudoDelete(),
            }
          : null;
    }
  }

  /** Opens everything that can be done with the line under the toolbar's last button. */
  protected openMoreMenu(event: MouseEvent): void {
    const actions = this.lineActions('');
    if (actions.length === 0) return;
    this.openMenuUnder(event, actions, this.displayName(this.chatMessage.name));
  }

  /** Opens the choice of the room's mark and the reader's own under the toolbar's bookmark button. */
  protected openBookmarkMenu(event: MouseEvent): void {
    const actions = buildChatBookmarkMenu(this.bookmarkKinds(), (kind) => this.toggleBookmark(kind), this.t);
    if (actions.length === 0) return;
    this.openMenuUnder(event, actions, this.t('feature.chat.message.bookmarks.button'));
  }

  private openMenuUnder(event: MouseEvent, actions: ContextMenuAction[], title: string): void {
    event.stopPropagation();
    const button = isElementNode(event.currentTarget) ? event.currentTarget : null;
    const box = button?.getBoundingClientRect();
    const at = box ? { x: box.left, y: box.bottom + 2 } : this.pointerDeviceService.pointers[0];
    this.contextMenuService.open(at, actions, title, { forGuests: true });
  }

  /**
   * Whether a right click or a press held on this part of the line is left to the browser.
   *
   * A link or a text box always is. So is a picture sent with the line, whose browser menu is the
   * only way to open or save it. Any other picture, such as the speaker's portrait, is under a
   * mouse; a press held on it on a touch screen opens the line's menu instead.
   */
  private keepsBrowserMenu(target: EventTarget | null): boolean {
    if (!isElementNode(target)) return false;
    if (target.closest('a, textarea, input, .message-attachment-image')) return true;
    return !this.viewport.isTouch() && target.closest('img') !== null;
  }

  /** The words of a line as this reader is shown them, or nothing where they are kept from the reader. */
  private readableText(message: ChatMessage): string {
    return readableChatText(message, isChatTextHidden(message, this.canRevealSecret), this.t);
  }

  private copyText(text: string): void {
    if (text.length === 0) return;
    void navigator.clipboard?.writeText(text).catch(() => undefined);
  }

  private readonly messageBody = viewChild<ElementRef<HTMLElement>>('messageBody');
  /** Picking out the words of this line, where a press held on it would otherwise open its menu. */
  private readonly selection: ChatLineSelection = new ChatLineSelection({
    line: () => this.hostElement.nativeElement,
    body: () => this.messageBody()?.nativeElement ?? null,
  });

  /**
   * Whether the words of this line may be picked out on a touch screen.
   *
   * They otherwise may not there, so that a press held on the line opens its menu rather than
   * starting to pick them out.
   */
  protected readonly isSelectingText = this.selection.isSelecting.asReadonly();

  /** Lets the words of this line be picked out, and picks them all out; see {@link ChatLineSelection.start}. */
  selectText(): void {
    this.selection.start();
  }

  readonly imageFile = computed(() => {
    const chatMessage = this.chatMessageInput();
    this.objectChange.versionOf(chatMessage.identifier)();
    this.objectChange.fileVersion();
    return chatMessage.image ?? ImageFile.Empty;
  });
  /**
   * The effects the speaker's picture showed as the line was said, which its icon is drawn with,
   * holding still; empty for a line that kept none, whose icon is drawn as it is.
   */
  protected readonly iconEffects = computed(() => {
    const chatMessage = this.chatMessageInput();
    this.objectChange.versionOf(chatMessage.identifier)();
    const effects = `${chatMessage.pictureEffects ?? ''}`;
    return showsPictureLook(effects) ? effects : '';
  });
  readonly attachmentImageFiles = computed(() => {
    const chatMessage = this.chatMessageInput();
    this.objectChange.versionOf(chatMessage.identifier)();
    this.objectChange.fileVersion();
    return chatMessage.attachmentImageIdentifierList
      .map((identifier) => this.imageStorage.get(identifier))
      .filter((image): image is ImageFile => image != null);
  });
  /** Whether the line slides in as one just said, or fades in as one already there: said within the last ten seconds. */
  readonly animeState = computed<'active' | 'inactive'>(() =>
    this.clock.now() - 10 * 1000 < this.chatMessageInput().timestamp ? 'active' : 'inactive'
  );

  /** The room's list of chat tabs, which the tabs a line can be copied into are chosen from. */
  get chatTabList(): ChatTabList {
    return ChatTabList.instance;
  }

  /** Whether the button to show a kept-back roll is this reader's to press. */
  canDisclose(): boolean {
    return this.lineEdit.canDiscloseMessage(this.chatMessage);
  }

  /** Reveals a kept-back roll to the room, from the button shown on the hidden line. */
  discloseMessage() {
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

  /**
   * The button a line handing a setting round shows: its mark and words, by what it hands round as
   * `chatOfferShown` settles it for this reader; null for any other line, and in a window that only
   * shows lines going past.
   */
  protected readonly offerButton = computed(() => {
    const message = this.chatMessageInput();
    this.objectChange.versionOf(message.identifier)();
    if (this.readOnly()) return null;
    const shown = chatOfferShown(message.offer, message.senderRole, this.rolePermission.role());
    return shown ? CHAT_OFFER_BUTTONS[shown] : null;
  });

  /** Opens what the line hands round, to be looked at and taken with a press. */
  protected openOffer(): void {
    openChatOffer(this.panels, this.chatMessage.identifier, this.t('feature.chatOffer.title'));
  }

  readonly editDraft = signal<string | null>(null);
  readonly isEditing = computed(() => this.editDraft() !== null);

  /**
   * Opens the line for editing in place, from the pencil button or the line's menu.
   *
   * The draft starts from the words alone, without any novel-mode staging, and the box it is
   * edited in takes the keys with the caret at the end. Does nothing for a line that may not change.
   */
  startEdit() {
    if (!this.lineEdit.canEditMessage(this.chatMessage)) return;
    this.editDraft.set(this.wordsToEdit());
  }

  /** The words a reader edits: what the line says, or what it says with the stamp under it. */
  private wordsToEdit(): string {
    const body = vnBodyOf(this.chatMessage.vnEmote, this.chatMessage.text ?? '');
    return this.chatMessage.sentStamp ? saidWithStamp(body) : body;
  }

  /**
   * Writes the draft back to the message and closes the editor.
   *
   * Trailing space is dropped, and a draft left empty is treated as a cancel. A change marks the line
   * as edited, keeps what it said before in its history, and reaches the room through the synced
   * message; an unchanged draft writes nothing. A seat that may no longer edit the line, made a
   * guest or shut out of the tab while it typed, has the draft thrown away instead.
   */
  saveEdit() {
    const draft = this.editDraft();
    if (draft === null) return;
    const next = draft.trimEnd();
    const unchanged = next === this.wordsToEdit().trimEnd();
    if (next.length === 0 || unchanged || !this.lineEdit.canEditMessage(this.chatMessage)) {
      this.cancelEdit();
      return;
    }
    // A line said before the staging was kept apart still carries it at the end. Editing the
    // body would take it away with the rest of the suffix, so it moves beside the line first.
    const staging = encodeVnEmote(vnEmoteOf(this.chatMessage.vnEmote, this.chatMessage.text ?? ''));
    this.chatMessageService.editMessage(this.chatMessage, next, staging, this.clock.now());
    this.editDraft.set(null);
  }

  /** Closes the editor and throws the draft away, leaving the message as it was. */
  cancelEdit() {
    this.editDraft.set(null);
  }

  /** The words for how novel mode was asked to stage this line, when the reader asked to see them. */
  readonly emoteBadges = computed<string[]>(() => {
    if (!this.chatPrefs.showVnEmoteBadge()) return [];
    const message = this.chatMessageInput();
    this.language.currentLang();
    this.objectChange.versionOf(message.identifier)();
    return vnEmoteLabels(vnEmoteOf(message.vnEmote, message.text ?? ''), this.t);
  });

  readonly replyPreview = computed<{ name: string; text: string } | null>(() => {
    const msg = this.chatMessageInput();
    if (!msg.replyTo) return null;
    this.objectChange.versionOf(msg.identifier)();
    this.objectChange.versionOf(msg.replyTo)();
    const target = msg.replyToMessage;
    // A line kept from the reader's chat, a whisper they were not part of or a deleted one, is not
    // shown through an answer to it.
    if (!target || !target.isShownInChat) return null;
    const text = this.isTextKeptFromReader(target)
      ? this.t('feature.chat.message.secretDice')
      : vnBodyOf(target.vnEmote, target.text ?? '')
          .replace(/\s+/g, ' ')
          .trim();
    return {
      name: target.name ?? '',
      text: text.length > 120 ? text.slice(0, 120) + '…' : text,
    };
  });

  readonly quotePreview = computed<{ name: string; text: string } | null>(() => {
    const msg = this.chatMessageInput();
    if (!msg.quoteOf) return null;
    this.objectChange.versionOf(msg.identifier)();
    this.objectChange.versionOf(msg.quoteOf)();
    const target = this.objectStore.get<ChatMessage>(msg.quoteOf);
    if (!(target instanceof ChatMessage) || !target.isShownInChat) return null;
    const text = this.isTextKeptFromReader(target)
      ? this.t('feature.chat.message.secretDice')
      : vnBodyOf(target.vnEmote, target.text ?? '').trim();
    return {
      name: target.name ?? '',
      text: text.length > 280 ? text.slice(0, 280) + '…' : text,
    };
  });

  /**
   * Whether the words of a quoted or replied-to line are kept from this reader, as a secret roll's
   * are, so that what stands in for them follows the reader's role and language.
   */
  private isTextKeptFromReader(message: ChatMessage): boolean {
    if (!message.isSecret) return false;
    this.objectChange.trackMyCursor();
    this.language.currentLang();
    return isChatTextHidden(message, this.canRevealSecret);
  }

  /** Whether the line can be replied to, quoted or made into a note. */
  get canInteract(): boolean {
    return this.abilities.interact;
  }

  /**
   * Whether the reader may answer the line with stamps at all, by a guest as much as a player, since
   * it changes nothing on the table.
   */
  protected get canAnswerWithStamps(): boolean {
    return this.abilities.answerWithStamps;
  }

  /**
   * Whether a stamp may be put on the line, which the room may have turned off, and which a guest may
   * only where the room lets guests react (`ChatReactionService.mayReact`).
   */
  get canReact(): boolean {
    return this.abilities.react;
  }

  /** Opens the stamps under the toolbar's button, or under the line on a touch screen. */
  protected openReactionPicker(anchor: EventTarget | null): void {
    if (!this.canReact || !isElementNode(anchor)) return;
    const message = this.chatMessage;
    this.stampPicker.toggle(anchor, 'reaction', (stampId) => this.reactions.toggle(message, stampId));
  }

  readonly canShowInTicker = computed(() => {
    // A window that only reads the log offers none of the buttons that act on a line.
    if (this.readOnly()) return false;
    // The band runs round everybody's table, which a guest is there to watch, not to change.
    this.objectChange.trackMyCursor();
    if (!this.rolePermission.canEditTabletop()) return false;

    // Only where the band is actually drawn, which is a table looked straight down on.
    if (!this.tabletopService.mode2d()) return false;
    if (!this.tabletopDisplay.settings().multiAngleTickerEnabled) return false;
    const message = this.chatMessageInput();
    this.objectChange.versionOf(message.identifier)();
    return formatChatTickerMessage(message) != null;
  });

  /**
   * Asks the chat input to reply to this line, from the reply button or the line's menu.
   *
   * Asked of the panel this line is being read in. A line read somewhere with no input of its
   * own to answer in asks the room instead, and whatever input is out there takes it.
   */
  clickReply() {
    if (!this.canInteract) return;
    if (this.compose) this.compose.requestReply(this.chatMessage.identifier);
    else this.uiSignalService.requestChatReply(this.chatMessage.identifier);
  }

  /** Asks the chat input to quote this line, the same way and for the same reason. */
  clickQuote() {
    if (!this.canInteract) return;
    if (this.compose) this.compose.requestQuote(this.chatMessage.identifier);
    else this.uiSignalService.requestChatQuote(this.chatMessage.identifier);
  }

  /** Whether this reader may put a mark of the kind on the line, or take it off. */
  canBookmark(kind: ChatBookmarkKind): boolean {
    if (this.readOnly()) return false;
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

  /** Whether this reader may make the line an after-the-fact whisper, which they may of a line they said. */
  get canMakeAfterWhisper(): boolean {
    return this.abilities.makeAfterWhisper;
  }

  /** Whether this reader may put the line, which they made an after-the-fact whisper, back for everyone. */
  get canUndoAfterWhisper(): boolean {
    return this.abilities.undoAfterWhisper;
  }

  /**
   * The seats the line could be whispered to afterwards: everyone in the room but this reader who
   * may read the tab it is in.
   */
  whisperTargets(): PeerCursor[] {
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    return this.lineEdit.afterWhisperCandidates(this.chatMessage);
  }

  /** Makes the line an after-the-fact whisper to the seat chosen, from the list or the line's menu. */
  whisperTo(peer: PeerCursor): void {
    if (!this.canMakeAfterWhisper) return;
    this.lineEdit.makeAfterWhisper(this.chatMessage, peer);
  }

  /** Puts an after-the-fact whisper back for everyone, from the list or the line's menu. */
  undoAfterWhisper(): void {
    if (!this.canUndoAfterWhisper) return;
    this.lineEdit.undoAfterWhisper(this.chatMessage);
  }

  /** Whether this reader may delete the line, which they may of a line they said. */
  get canPseudoDelete(): boolean {
    return this.abilities.pseudoDelete;
  }

  /**
   * Deletes the line from everybody's chat, leaving it in the log, from its button or the line's
   * menu. There is no putting it back, so the reader is asked first.
   */
  async pseudoDelete(): Promise<void> {
    if (!this.canPseudoDelete) return;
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
  private linesBefore(): ChatMessage[] {
    const message = this.chatMessage;
    const tab = message?.parent;
    if (this.readOnly() || !(tab instanceof ChatTab) || !this.logClear.canClear) return [];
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

  /** Puts this line in the ticker running round the table, where that ticker is shown at all. */
  clickShowInTicker() {
    if (!this.canShowInTicker()) return;
    this.chatTickerSelection.showMessage(this.chatMessage.identifier);
  }

  /** Scrolls the log to the line this one replies to and flashes it, from the reply preview. */
  jumpToReplyTarget() {
    const target = this.chatMessage.replyTo;
    if (!target) return;
    this.uiSignalService.requestChatJump(target);
  }

  /** Scrolls the log to the line this one quotes and flashes it, from the quote preview. */
  jumpToQuoteTarget() {
    const target = this.chatMessage.quoteOf;
    if (!target) return;
    this.uiSignalService.requestChatJump(target);
  }

  /**
   * A memo is a note laid on the table, so it is only for those who may make things there
   * (`RolePermissionService.canMake`). A guest is at the table to watch, not to put notes on it, and a
   * room may keep its players from making anything.
   */
  get canShareAsMemo(): boolean {
    return this.abilities.shareAsMemo;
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
    const role = PeerCursor.myRole;
    const here = this.chatMessage.tabIdentifier ?? '';
    return this.chatTabList.chatTabs.filter((tab) => tab.identifier !== here && canRoleSpeakTab(tab, role));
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
    return this.canInteract && this.copyTargets().length > 0;
  }

  /**
   * Posts a copy of this line into another tab, closing the tab list and playing the card sound.
   *
   * Nothing is sent when the line may not be copied or this player's role may not speak in that tab.
   */
  copyToTab(tab: ChatTab): void {
    if (!this.canCopyToTab) return;
    const message = this.chatMessage;
    if (!canRoleSpeakTab(tab, PeerCursor.myRole)) return;
    this.chatMessageService.copyMessageToTab(message, tab);
    SoundEffect.play(PresetSound.cardPut);
  }

  /** Lays the line on the table as a text note titled with the speaker's name; an empty line makes no note. */
  clickShareAsMemo() {
    if (!this.canShareAsMemo) return;
    const msg = this.chatMessage;
    if (this.tabletopActions.layChatLineAsNote(msg.name ?? '', msg.text ?? '')) SoundEffect.play(PresetSound.cardPut);
  }

  private readonly hostElement = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly reactions = inject(ChatReactionService);
  private readonly stampPicker = inject(StampPickerService);
  private readonly stampRules = inject(StampRulesService);
  private readonly destroyRef = inject(DestroyRef);
  readonly isHighlighted = transientSignal(false, LINE_FLASH_MS);

  private readonly _registerDestroy = this.destroyRef.onDestroy(() => {
    this.selection.stopListening();
  });

  /** Scrolls the line into the middle of the log and lights it up, as a jump to it does. */
  bringIntoView(): void {
    this.hostElement.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
    this.flash();
  }

  /**
   * Lights the line up for a moment, as a jump to it does. Lit again before it has faded, it stays
   * lit for the whole moment from then.
   */
  flash(): void {
    this.isHighlighted.show(true);
  }

  /** The name the line is said under, as shown beside it. */
  protected readonly shownName = computed(() => {
    const message = this.chatMessageInput();
    this.objectChange.versionOf(message.identifier)();
    return this.displayName(message.name);
  });

  /** The speaker's name as shown, translated for a system line and redrawn when the language changes. */
  displayName(name: string): string {
    this.language.currentLang();
    if (!this.isSystemMessage) return this.withHiddenNameTold(name);
    return decodeI18nMessage(name, this.t);
  }

  /**
   * A line said as a piece whose name is hidden names it {@link SAID_HIDDEN_NAME}, as everyone reads
   * it, and so does a dice bot's answer to one; one who may see what is kept back is told which piece
   * it was beside that. A piece whose own name holds the label is told nothing more.
   */
  private withHiddenNameTold(name: string): string {
    if (!name.includes(SAID_HIDDEN_NAME) || !this.rolePermission.canSeeHidden()) return name;
    const speaker = this.speakerPiece();
    if (speaker) this.objectChange.versionOf(speaker.identifier)();
    if (!speaker || speaker.name.length < 1 || speaker.name.includes(SAID_HIDDEN_NAME)) return name;
    return name.replace(SAID_HIDDEN_NAME, `${SAID_HIDDEN_NAME}（${speaker.name}）`);
  }

  /** The piece a line was said as, or for a dice bot's answer the piece its line was said as. */
  private speakerPiece(): GameCharacter | null {
    const message = this.chatMessage;
    const said =
      message.isDicebot && message.parent instanceof ChatTab ? message.parent.findRollSource(message) : message;
    const speaker = this.objectStore.get(`${said?.sendFrom ?? ''}`);
    return speaker instanceof GameCharacter ? speaker : null;
  }

  /**
   * The names of the pieces whose names are hidden a dice bot's answer was rolled at, for one who may
   * see what is kept back: the one it keeps it was rolled at, or those its line was aimed at all at
   * once, in the order its brackets name them. Empty where it names no hidden one.
   */
  protected rolledAtTold(): string {
    const message = this.chatMessage;
    if (!message.isDicebot || !this.rolePermission.canSeeHidden()) return '';
    const said = /\s\[([^[\]]*)\]$/.exec(`${message.text ?? ''}`.trimEnd())?.[1];
    if (said === undefined || !said.includes(SAID_HIDDEN_NAME)) return '';
    const rolledAt = `${message.rolledAt ?? ''}`;
    const line =
      rolledAt.length < 1 && message.parent instanceof ChatTab ? message.parent.findRollSource(message) : null;
    const identifiers = rolledAt.length > 0 ? [rolledAt] : aimedTogetherIdentifiers(line);
    const names = said.split(TOGETHER_SEPARATOR);
    // Read by where each ？？？ stands in the brackets, as the names were hidden as the answer was said;
    // where the brackets hold fewer, cut short by a room server, those hidden now are told in order.
    const hidden =
      names.length === identifiers.length
        ? identifiers.filter((_, at) => names[at] === SAID_HIDDEN_NAME)
        : identifiers.filter((identifier) => this.objectStore.get<GameCharacter>(identifier)?.hideName);
    return hidden
      .map((identifier) => this.objectStore.get(identifier))
      .filter((piece): piece is GameCharacter => piece instanceof GameCharacter)
      .map((piece) => piece.name)
      .filter((name) => name.length > 0 && !name.includes(SAID_HIDDEN_NAME))
      .join(TOGETHER_SEPARATOR);
  }

  /**
   * A short tag for who sent the line, shown beside the name.
   *
   * The first six characters of the sender's peer ID while they are connected, otherwise the user ID
   * itself, cut to six characters when it is longer than eight.
   */
  shortFrom(from: string): string {
    if (!from) return '';
    const peerId = PeerCursor.findByUserId(from)?.peerId;
    if (peerId) return peerId.slice(0, 6);
    return from.length > 8 ? from.slice(0, 6) : from;
  }

  /**
   * What the line says as HTML: what was said with its stamp where it was sent with one, else its
   * words. Worked out again only as the line, the language or the pictures of its stamps change.
   */
  protected readonly bodyHtml = computed(() => {
    const message = this.chatMessageInput();
    this.objectChange.versionOf(message.identifier)();
    return this.escapeHtmlAndRuby(this.sentStamp() ? message.saidWithStamp : message.text);
  });

  /**
   * The line's body as HTML, with markup escaped and ruby and the chat's text decorations applied.
   *
   * Any novel-mode staging suffix is left out, a system line is translated first, and the result is
   * recomputed when the language or the message changes.
   */
  escapeHtmlAndRuby(text: string) {
    this.language.currentLang();
    this.objectChange.versionOf(this.chatMessage.identifier)();
    const decoded = decodeI18nMessage(text, this.t);
    const body = vnBodyOf(this.chatMessage.vnEmote, decoded);
    return decorateChatStyleText(body, this.stampsIn(body));
  }

  /**
   * Draws the stamps put inside a line, as tall as its letters, or as large as a stamp sent on its
   * own where the line is made of stamps alone. A room's picture is drawn again once it arrives;
   * only a line holding one follows the pictures arriving. Each stamp is keyed by this drawing of
   * the line and its place in it, so the line written again is the same markup and is left as it
   * stands, and the same line drawn in another window gives its seals filters of their own.
   */
  private stampsIn(body: string): InlineStampMarkup {
    if (inlineStampSites(body).some((site) => site.id.startsWith(IMAGE_STAMP_PREFIX))) this.objectChange.fileVersion();
    const alone = inlineStampsAlone(body) !== null;
    const source = roomStampViewSource(this.t, this.imageStorage, this.stampPacks);
    let drawn = 0;
    return (stampId, label) => {
      const view = stampViewOf(stampId, source, label);
      const box = alone ? this.stampLineSize(stampId, this.chatSimpleDispFlag()) : 'inline';
      return view ? stampMarkup(stampId, view, box, `${this.drawing}-${drawn++}`) : null;
    };
  }
}
