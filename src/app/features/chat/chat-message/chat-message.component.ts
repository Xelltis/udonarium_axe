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
import { type ResetUndoResult } from '@axe/application/character/reset-undo.service';
import { ChatClockService } from '@axe/application/chat/chat-clock.service';
import { ChatLineEditService } from '@axe/application/chat/chat-line-edit.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { ChatTabNameService } from '@axe/application/chat/chat-tab-name.service';
import { readableMessageName, readableMessageText, readsLinesIn } from '@axe/application/chat/readable-message';
import { SystemAvatarKind } from '@axe/application/chat/system-avatar.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { MenuLayoutService } from '@axe/application/ui/menu-layout.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { SkinService } from '@axe/application/ui/skin.service';
import { ThemeService } from '@axe/application/ui/theme.service';
import { transientSignal } from '@axe/application/ui/transient-signal';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import { isElementNode } from '@axe/core/util/dom-node';
import { bubbleGroundOf } from '@axe/domain/chat/chat-color';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { chatOfferShown } from '@axe/domain/chat/chat-offer';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { saidWithStamp } from '@axe/domain/chat/stamp-line';
import { chatToolOf, menuCommandOf } from '@axe/domain/ui/menu-command';
import { menuItemsOf } from '@axe/domain/ui/menu-layout';
import { encodeVnEmote, vnBodyOf, vnEmoteOf } from '@axe/domain/visual-novel/vn-emote';
import { vnEmoteLabels } from '@axe/domain/visual-novel/vn-emote-label';
import { ChatLineEditorComponent } from '@axe/features/chat/chat-line-editor/chat-line-editor.component';
import { ChatLineActs } from '@axe/features/chat/chat-message/chat-line-acts';
import { ChatLineBody } from '@axe/features/chat/chat-message/chat-line-body';
import { ChatLineSelection, wordsPickedOutIn } from '@axe/features/chat/chat-message/chat-line-selection';
import { ChatLineSpeaker, shortSenderTag } from '@axe/features/chat/chat-message/chat-line-speaker';
import { type ChatToolButton, chatToolButtonOf, ChatToolLine } from '@axe/features/chat/chat-message/chat-line-tools';
import {
  buildChatBookmarkMenu,
  buildChatMessageContextMenu,
} from '@axe/features/chat/chat-message/chat-message-context-menu';
import { ChatMessageReactionsComponent } from '@axe/features/chat/chat-message/chat-message-reactions.component';
import {
  isChatTextHidden,
  readableChatText,
  wordsToTranslate,
} from '@axe/features/chat/chat-message/chat-readable-text';
import { CHAT_OFFER_BUTTONS, openChatOffer } from '@axe/features/chat/chat-offer/open-chat-offer';
import { ChatLineTranslationComponent } from '@axe/features/chat/chat-translation/chat-line-translation.component';
import { SystemAvatarMenuService } from '@axe/features/chat/system-avatar-menu.service';
import { DiceRollStageComponent } from '@axe/ui/components/dice-roll-stage/dice-roll-stage.component';
import { EffectPictureComponent } from '@axe/ui/components/effect-picture/effect-picture.component';
import { StampComponent } from '@axe/ui/components/stamp/stamp.component';
import { ReloadNoticeDirective } from '@axe/ui/directives/reload-notice.directive';
import { ChatColorStylePipe, readableOnPage } from '@axe/ui/pipes/chat-color-style.pipe';
import { LinkifyPipe } from '@axe/ui/pipes/linkify.pipe';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { decorateChatStyleText } from '@axe/ui/text-decoration/decorate-chat-text';
import { TranslocoModule } from '@jsverse/transloco';

/** How long a line stays lit after a jump to it, before it fades back. */
const LINE_FLASH_MS = 1800;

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
    ChatLineTranslationComponent,
  ],
})
export class ChatMessageComponent {
  /** The panels a bubble has to read against, which a skin may have moved. */
  protected readonly skins = inject(SkinService);

  private readonly chatMessageService = inject(ChatMessageService);
  private readonly lineEdit = inject(ChatLineEditService);
  private readonly clock = inject(ChatClockService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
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
  private readonly rolePermission = inject(RolePermissionService);
  protected readonly theme = inject(ThemeService);
  private readonly systemAvatarMenu = inject(SystemAvatarMenuService);
  private readonly chatPrefs = inject(ChatPreferencesService);
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly confirm = inject(ConfirmService);
  private readonly modal = inject(ModalService);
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

  /** Who said the line, as shown beside it. */
  private readonly speaker = new ChatLineSpeaker({ message: () => this.chatMessageInput() });

  /** What the line says, as drawn under the speaker's name. */
  private readonly body = new ChatLineBody({
    message: () => this.chatMessageInput(),
    compact: () => this.chatSimpleDispFlag(),
    isSecret: () => this.isSecret(),
    isDirect: () => this.isDirect(),
  });

  /** What can be done with the line, from its toolbar and its menu. */
  private readonly acts = new ChatLineActs(
    {
      message: () => this.chatMessageInput(),
      readOnly: () => this.readOnly(),
    },
    this.confirm,
    this.modal
  );

  /** Whether the pencil is offered on this line. */
  get canChange(): boolean {
    return this.acts.abilities.change;
  }

  /** The stamp the line was sent with, drawn large under what was said with it; see {@link ChatLineBody.sentStamp}. */
  protected readonly sentStamp = this.body.sentStamp;

  /** The pictures attached to the line, less those drawn as its stamps, under it or inside it. */
  protected readonly shownAttachments = this.body.shownAttachments;

  /** How large the stamp a line was sent as is drawn; see {@link ChatLineBody.stampLineSize}. */
  protected stampLineSize(stampId: string, compact: boolean): number {
    return this.body.stampLineSize(stampId, compact);
  }

  /** How large the letters of a line made of a few emoji alone are drawn; see {@link ChatLineBody.emojiLineSize}. */
  protected readonly emojiLineSize = this.body.emojiLineSize;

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

  /**
   * Whether the line wears the mark of one a room server wrote from the voice call. Only on a room
   * server, which takes the mark off whatever a device sends; with SkyWay any device could put it on.
   */
  get showsTranscribed(): boolean {
    return this.chatMessage.isTranscribed && Network.transport === 'server';
  }

  /** Whether the line was posted by the app itself, whose name and text are translation keys to decode. */
  get isSystemMessage(): boolean {
    return !!this.chatMessage.isSystemMessage;
  }

  readonly simpleDispFlagTime = input(false);
  readonly simpleDispFlagUserId = input(false);
  readonly chatSimpleDispFlag = input(false);

  /** The bubble the sender asked for on the theme being looked at, or an empty string if they asked for none. */
  protected bubbleFor(message: ChatMessage): string {
    return bubbleGroundOf(message, this.theme.resolved() === 'dark');
  }

  /**
   * Whether the line has to be drawn on its bubble even where the row about it is tinted as a whisper's:
   * the sender asked for the bubble, or the colour they speak in cannot be made out on the page without it.
   */
  protected needsBubble(message: ChatMessage): boolean {
    if (this.bubbleFor(message)) return true;
    const theme = this.theme.resolved();
    return !!message.messColor && readableOnPage(message.messColor, theme, this.skins.toneOf(theme)) === null;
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

  /** The marks on the line, the room's and this reader's own; see {@link ChatLineActs.bookmarks}. */
  readonly bookmarks = this.acts.bookmarks;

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
    this.language.currentLang();
    return decorateChatStyleText(readsLinesIn(this.t)(text));
  }

  readonly isEdited = computed(() => {
    const chatMessage = this.chatMessageInput();
    this.objectChange.versionOf(chatMessage.identifier)();
    return chatMessage.fixd;
  });

  /** The words of the line to be shown in the reader's own language as well, where they ask for that; else null. */
  protected readonly wordsToTranslate = computed(() => {
    if (!this.chatPrefs.translate() || this.isEditing()) return null;
    const message = this.chatMessageInput();
    this.objectChange.versionOf(message.identifier)();
    return wordsToTranslate(message, this.canRevealSecret, this.t);
  });

  /** The picture drawn for the app's own lines and a dice bot's; see {@link ChatLineSpeaker.systemAvatarImage}. */
  readonly systemAvatarImage = this.speaker.systemAvatarImage;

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
    const acts = this.acts;
    const abilities = acts.abilities;
    return buildChatMessageContextMenu(
      {
        canInteract: this.canInteract,
        canReact: this.canReact,
        canShareAsMemo: this.canShareAsMemo,
        canChange: this.canChange,
        afterWhisperTargets: abilities.makeAfterWhisper
          ? acts.whisperTargets().map((peer) => ({ identifier: peer.identifier, name: peer.name }))
          : null,
        afterWhisperGroups: abilities.makeAfterWhisper ? acts.whisperGroups() : [],
        bookmarkKinds: acts.bookmarkKinds(),
        canUndoAfterWhisper: abilities.undoAfterWhisper,
        canPseudoDelete: abilities.pseudoDelete,
        canClearBefore: acts.linesBefore().length > 0,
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
        targetNumberPin: acts.targetNumberPin(),
      },
      {
        reply: () => this.clickReply(),
        quote: () => this.clickQuote(),
        react: () => acts.openReactionPicker(this.hostElement.nativeElement),
        copyToTab: (identifier) => {
          const tab = this.copyTargets().find((candidate) => candidate.identifier === identifier);
          if (tab) this.copyToTab(tab);
        },
        shareAsMemo: () => this.clickShareAsMemo(),
        edit: () => this.startEdit(),
        whisperTo: (chosen) => acts.whisperTo(chosen),
        whisperToSeveral: () => void acts.whisperToSeveral(),
        toggleBookmark: (kind) => acts.toggleBookmark(kind),
        undoAfterWhisper: () => acts.undoAfterWhisper(),
        pseudoDelete: () => void acts.pseudoDelete(),
        clearBefore: () => void acts.clearBefore(),
        showInTicker: () => acts.clickShowInTicker(),
        toggleHistory: () => this.toggleHistory(),
        jumpToOriginal: () => this.jumpToOriginal(),
        copyText: (text) => acts.copyText(text),
        selectText: () => this.selectText(),
        toggleTargetNumberPin: () => acts.toggleTargetNumberPin(),
      },
      this.t
    );
  }

  /** Scrolls the log to the line this one answers, or else the one it quotes. */
  private jumpToOriginal(): void {
    if (this.replyPreview()) this.jumpToReplyTarget();
    else this.jumpToQuoteTarget();
  }

  /** Whether the line is set as its tab's number to beat; see {@link ChatLineActs.isPinnedTargetNumber}. */
  readonly isPinnedTargetNumber = this.acts.isPinnedTargetNumber;

  /** What the buttons over the line are worked out from and what they do, each read only as its tool asks. */
  private readonly toolLine: ChatToolLine = {
    canInteract: () => this.canInteract,
    canReact: () => this.canReact,
    canBookmark: () => this.acts.canBookmarkAny,
    text: () => this.readableText(this.chatMessage),
    canShareAsMemo: () => this.canShareAsMemo,
    canShowInTicker: () => this.canShowInTicker(),
    targetNumberPin: () => this.acts.targetNumberPin(),
    hasHistory: () => this.versions().length > 0,
    isHistoryOpen: () => this.isHistoryOpen(),
    hasOriginal: () => !!(this.replyPreview() || this.quotePreview()),
    canChange: () => this.canChange,
    canPseudoDelete: () => this.acts.abilities.pseudoDelete,
    reply: () => this.clickReply(),
    quote: () => this.clickQuote(),
    react: (anchor) => this.acts.openReactionPicker(anchor),
    openBookmarks: (event) => this.openBookmarkMenu(event),
    copyText: (text) => this.acts.copyText(text),
    shareAsMemo: () => this.clickShareAsMemo(),
    showInTicker: () => this.acts.clickShowInTicker(),
    toggleTargetNumberPin: () => this.acts.toggleTargetNumberPin(),
    toggleHistory: () => this.toggleHistory(),
    jumpToOriginal: () => this.jumpToOriginal(),
    edit: () => this.startEdit(),
    pseudoDelete: () => void this.acts.pseudoDelete(),
  };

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
      const button = chatToolButtonOf(tool, this.toolLine, this.t);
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

  /** Opens everything that can be done with the line under the toolbar's last button. */
  protected openMoreMenu(event: MouseEvent): void {
    const actions = this.lineActions('');
    if (actions.length === 0) return;
    this.openMenuUnder(event, actions, this.displayName(this.chatMessage.name));
  }

  /** Opens the choice of the room's mark and the reader's own under the toolbar's bookmark button. */
  protected openBookmarkMenu(event: MouseEvent): void {
    const actions = buildChatBookmarkMenu(this.acts.bookmarkKinds(), (kind) => this.acts.toggleBookmark(kind), this.t);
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

  /** The picture the line was said with, or the empty picture. */
  readonly imageFile = this.speaker.picture;

  /** The effects the speaker's picture showed as the line was said; see {@link ChatLineSpeaker.pictureEffects}. */
  protected readonly iconEffects = this.speaker.pictureEffects;

  /** Whether the line slides in as one just said, or fades in as one already there: said within the last ten seconds. */
  readonly animeState = computed<'active' | 'inactive'>(() =>
    this.clock.now() - 10 * 1000 < this.chatMessageInput().timestamp ? 'active' : 'inactive'
  );

  /** Whether the button to show a kept-back roll is this reader's to press. */
  canDisclose(): boolean {
    return this.acts.canDisclose();
  }

  /** Reveals a kept-back roll to the room, from the button shown on the hidden line. */
  discloseMessage(): void {
    this.acts.discloseMessage();
  }

  /** Whether this line reports a reset this seat may still take back; see {@link ChatLineActs.canUndoReset}. */
  canUndoReset(): boolean {
    return this.acts.canUndoReset();
  }

  /** How taking back the reset this line reported ended, where it was taken back from here. */
  resetUndoResult(): ResetUndoResult | null {
    return this.acts.resetUndoResult();
  }

  /** Takes back the reset this line reported, from the button shown on it; once, and only by a seat that may. */
  undoReset(): void {
    this.acts.undoReset();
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

  /**
   * The words a reader edits, as the reader reads them: what the line says, or what it says with the
   * stamp under it.
   */
  private wordsToEdit(): string {
    const body = vnBodyOf(this.chatMessage.vnEmote, readableMessageText(this.chatMessage, this.t));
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
    this.language.currentLang();
    this.objectChange.versionOf(msg.identifier)();
    this.objectChange.versionOf(msg.replyTo)();
    const target = msg.replyToMessage;
    // A line kept from the reader's chat, a whisper they were not part of or a deleted one, is not
    // shown through an answer to it.
    if (!target || !target.isShownInChat) return null;
    const text = this.isTextKeptFromReader(target)
      ? this.t('feature.chat.message.secretDice')
      : vnBodyOf(target.vnEmote, readableMessageText(target, this.t)).replace(/\s+/g, ' ').trim();
    return {
      name: readableMessageName(target, this.t),
      text: text.length > 120 ? text.slice(0, 120) + '…' : text,
    };
  });

  readonly quotePreview = computed<{ name: string; text: string } | null>(() => {
    const msg = this.chatMessageInput();
    if (!msg.quoteOf) return null;
    this.language.currentLang();
    this.objectChange.versionOf(msg.identifier)();
    this.objectChange.versionOf(msg.quoteOf)();
    const target = this.objectStore.get<ChatMessage>(msg.quoteOf);
    if (!(target instanceof ChatMessage) || !target.isShownInChat) return null;
    const text = this.isTextKeptFromReader(target)
      ? this.t('feature.chat.message.secretDice')
      : vnBodyOf(target.vnEmote, readableMessageText(target, this.t)).trim();
    return {
      name: readableMessageName(target, this.t),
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
    return this.acts.abilities.interact;
  }

  /**
   * Whether the reader may answer the line with stamps at all, by a guest as much as a player, since
   * it changes nothing on the table.
   */
  protected get canAnswerWithStamps(): boolean {
    return this.acts.abilities.answerWithStamps;
  }

  /**
   * Whether a stamp may be put on the line, which the room may have turned off, and which a guest may
   * only where the room lets guests react (`ChatReactionService.mayReact`).
   */
  get canReact(): boolean {
    return this.acts.abilities.react;
  }

  /** Whether the line may be put in the ticker running round the table; see {@link ChatLineActs.canShowInTicker}. */
  readonly canShowInTicker = this.acts.canShowInTicker;

  /** Asks the chat input to reply to this line, from the reply button or the line's menu. */
  clickReply(): void {
    this.acts.clickReply();
  }

  /** Asks the chat input to quote this line, the same way and for the same reason. */
  clickQuote(): void {
    this.acts.clickQuote();
  }

  /** Scrolls the log to the line this one replies to and flashes it, from the reply preview. */
  jumpToReplyTarget(): void {
    this.acts.jumpToReplyTarget();
  }

  /** Scrolls the log to the line this one quotes and flashes it, from the quote preview. */
  jumpToQuoteTarget(): void {
    this.acts.jumpToQuoteTarget();
  }

  /**
   * A memo is a note laid on the table, so it is only for those who may make things there
   * (`RolePermissionService.canMake`). A guest is at the table to watch, not to put notes on it, and a
   * room may keep its players from making anything.
   */
  get canShareAsMemo(): boolean {
    return this.acts.abilities.shareAsMemo;
  }

  /** The tabs this line could be said again in; see {@link ChatLineActs.copyTargets}. */
  copyTargets(): ChatTab[] {
    return this.acts.copyTargets();
  }

  /** Whether the line may be copied into another tab; see {@link ChatLineActs.canCopyToTab}. */
  get canCopyToTab(): boolean {
    return this.acts.canCopyToTab;
  }

  /** Posts a copy of this line into another tab; see {@link ChatLineActs.copyToTab}. */
  copyToTab(tab: ChatTab): void {
    this.acts.copyToTab(tab);
  }

  /** Lays the line on the table as a text note titled with the speaker's name; an empty line makes no note. */
  clickShareAsMemo(): void {
    this.acts.clickShareAsMemo();
  }

  private readonly hostElement = inject<ElementRef<HTMLElement>>(ElementRef);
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
  protected readonly shownName = this.speaker.shownName;

  /** The speaker's name as shown, translated for a system line and redrawn when the language changes. */
  displayName(name: string): string {
    return this.speaker.displayName(name);
  }

  /** The hidden pieces a dice bot's answer was rolled at, by name; see {@link ChatLineSpeaker.rolledAtTold}. */
  protected rolledAtTold(): string {
    return this.speaker.rolledAtTold();
  }

  /** A short tag for who sent the line, shown beside the name; see {@link shortSenderTag}. */
  shortFrom(from: string): string {
    return shortSenderTag(from);
  }

  /** What the line says as HTML; see {@link ChatLineBody.html}. */
  protected readonly bodyHtml = this.body.html;

  /** The line's body as HTML, with markup escaped and ruby and the chat's text decorations applied. */
  escapeHtmlAndRuby(text: string): string {
    return this.body.escapeHtmlAndRuby(text);
  }
}
