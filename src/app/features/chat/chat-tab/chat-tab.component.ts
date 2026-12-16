import {
  afterEveryRender,
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import { Network } from '@axe/core/network/network';
import { ImageFile } from '@axe/core/storage/image-file';
import { ObjectStore } from '@axe/core/sync/object-store';
import { isAppleTouchDevice } from '@axe/core/util/apple-touch';
import { clamp } from '@axe/core/util/clamp';
import { coalesce } from '@axe/core/util/debounce';
import { ResettableTimeout } from '@axe/core/util/resettable-timeout';
import { setZeroTimeout } from '@axe/core/util/zero-timeout';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ChatMessageComponent } from '@axe/features/chat/chat-message/chat-message.component';
import { buildSampleChatMessages } from '@axe/features/chat/chat-tab/chat-tab-sample-messages';
import {
  calcIndexRange,
  calcMaxElementHeight,
  findDisplayableTopIndex,
  getBoundedScrollPosition,
  MAX_RESTING_RENDERED_ROWS,
  placeInScrolled,
  restsAtBottom,
  ScrollPosition,
  shouldTrimRenderedRange,
} from '@axe/features/chat/chat-tab/chat-tab-scroll-helpers';

const isiOS = isAppleTouchDevice(window.navigator.userAgent, window.navigator.maxTouchPoints);
/** How long a reader has to stay put at the bottom before the lines far above are let go. */
const RENDERED_RANGE_TRIM_DELAY_MS = 800;
/** The least height of a line in the compact display, in pixels. */
const MIN_ROW_PX_SIMPLE = 26;
/** The least height of a line in the full display, in pixels. */
const MIN_ROW_PX_NORMAL = 61;

interface WritingSpeaker {
  peerId: string;
  speakerIdentifier?: string;
  name: string;
  imageFile: ImageFile;
}

@Component({
  selector: 'chat-tab',
  templateUrl: './chat-tab.component.html',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChatMessageComponent],
})
export class ChatTabComponent {
  private renderVersion = signal(0);
  private readonly destroyRef = inject(DestroyRef);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly names = inject(PieceNameService);
  private readonly vision = inject(VisionService);
  private readonly panelService = inject(PanelService);
  private readonly objectStore = inject(ObjectStore);
  private readonly uiSignalService = inject(UiSignalService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly injector = inject(Injector);
  protected readonly isIOS = isiOS;

  constructor() {
    effect(() => {
      this.uiSignalService.chatRedrawVersion();
      setZeroTimeout(() => this.redraw());
    });
    effect(() => {
      this.chatTabInput();
      if (this.panelService?.scrollablePanel) {
        this.resetMessages();
      } else {
        queueMicrotask(() => this.resetMessages());
      }
    });
    afterEveryRender(() => {
      if (!this.topElm || !this.bottomElm) return;
      queueMicrotask(() => this.adjustScrollPosition());
    });
    this.objectChange.messageAdded$.subscribe((event) => {
      const message = this.objectStore.get<ChatMessage>(event.messageIdentifier);
      if (!message || !this.chatTab?.contains(message)) return;
      this.removeWritingSpeakerForMessage(message);
      const newLastIndex = this.chatTab.chatMessages.length - 1;
      if (this.bottomIndex >= newLastIndex - 1) {
        this.bottomIndex = newLastIndex;
        if (this.isRestingAtBottom()) {
          this.topIndex = Math.max(this.topIndex, newLastIndex - MAX_RESTING_RENDERED_ROWS + 1);
        }
      }
      this.renderVersion.update((v) => v + 1);
      this.onMessageInit();
      if (this.isIOS) this.renderedRangeTrimTimer?.reset();
    }, this.destroyRef);
    this.objectChange.writingMessage$.subscribe((event) => {
      if (event.isSendFromSelf || event.tabIdentifier !== this.chatTab?.identifier) return;
      this.addWritingSpeaker(event.sendFrom, event.speakerIdentifier);
    }, this.destroyRef);
    this.objectChange.onObjectChangedForAlias(
      [ChatMessage.aliasName],
      (event) => {
        const message = this.objectStore.get(event.identifier);
        if (message instanceof ChatMessage && this.chatTab?.contains(message) && this.topPlacedAt <= message.placedAt) {
          this.renderVersion.update((v) => v + 1);
        }
      },
      this.destroyRef
    );
    this.panelService.scrollToBottom$.subscribe(() => this.resetMessages(), this.destroyRef);
    afterNextRender(() => {
      this.scrollEventShortTimer = new ResettableTimeout(() => this.lazyScrollUpdate(), 33);
      this.scrollEventLongTimer = new ResettableTimeout(() => this.lazyScrollUpdate(false), 66);
      this.renderedRangeTrimTimer = new ResettableTimeout(
        () => this.trimRenderedRangeOnIOS(),
        RENDERED_RANGE_TRIM_DELAY_MS
      );
      this.onScroll();
      this.panelService.scrollablePanel!.addEventListener('scroll', this.callbackOnScroll, false);
    });
    this.destroyRef.onDestroy(() => {
      if (this.panelService.scrollablePanel) {
        this.panelService.scrollablePanel.removeEventListener('scroll', this.callbackOnScroll, false);
      }
      if (this.scrollEventShortTimer) this.scrollEventShortTimer.clear();
      if (this.scrollEventLongTimer) this.scrollEventLongTimer.clear();
      this.renderedRangeTrimTimer?.clear();
      this.announceMessages.cancel();
      for (const timeout of this.writingSpeakerTimeouts.values()) timeout.stop();
      this.writingSpeakerTimeouts.clear();
      this.writingSpeakerIdentifiers.clear();
    });
  }

  /** The tutorial lines shown while the tab has nothing said in it. */
  readonly sampleMessages: ChatMessage[] = buildSampleChatMessages(Network.transport === 'server');

  /** When the first of the lines drawn was placed, which changes to older lines are told from; zero with none drawn. */
  private get topPlacedAt(): number {
    const drawn = untracked(this.chatMessages);
    return 0 < drawn.length ? drawn[0].placedAt : 0;
  }

  readonly logContainerRef = viewChild.required<ElementRef<HTMLDivElement>>('logContainer');
  readonly messageContainerRef = viewChild.required<ElementRef<HTMLDivElement>>('messageContainer');

  private topElm: HTMLElement | null = null;
  private bottomElm: HTMLElement | null = null;
  /** Where the first rendered line stood in the log as the range was last moved; see `placeInScrolled`. */
  private topElmAt = 0;
  /** Where the last rendered line stood in the log as the range was last moved; see `placeInScrolled`. */
  private bottomElmAt = 0;
  private topIndex = 0;
  private bottomIndex = 0;

  /**
   * The least height a message can take, in pixels, smaller in simple display mode; used to
   * estimate the room taken by messages that are not rendered.
   */
  get minMessageHeight() {
    return this.chatTab?.chatSimpleDispFlag ? MIN_ROW_PX_SIMPLE : MIN_ROW_PX_NORMAL;
  }

  /**
   * The slice of the tab's messages currently rendered; empty when there is no tab.
   *
   * It is cut again whenever a render is asked for, from the range as it stands then, so the range
   * is moved before the render is asked for.
   */
  readonly chatMessages = computed<ChatMessage[]>(() => {
    this.renderVersion();
    const tab = this.chatTabInput();
    if (!tab) return [];
    const messages = tab.chatMessages;
    const lastIndex = Math.max(0, messages.length - 1);
    const top = clamp(this.topIndex, 0, lastIndex);
    const bottom = clamp(this.bottomIndex, 0, lastIndex);
    return messages.slice(top, bottom + 1);
  });

  /**
   * The height the log reserves, in pixels, for every displayable message at the minimum height,
   * capped at 10,000 messages.
   *
   * It keeps the scrollbar sized to the whole log rather than the rendered slice. With no tab, the
   * sample messages are counted instead.
   */
  get minScrollHeight(): number {
    const length = this.chatTab ? this.chatTab.displayableMessagesLength() : this.sampleMessages.length;
    return (length < 10000 ? length : 10000) * this.minMessageHeight;
  }

  /** The estimated height of the messages above the rendered slice. */
  get topSpace(): number {
    return this.minScrollHeight - this.bottomSpace;
  }
  /**
   * The estimated height of the messages below the rendered slice, kept as a margin so the slice
   * sits where it would in the full log; zero when nothing is rendered.
   */
  get bottomSpace(): number {
    const tab = this.chatTab;
    const length = tab?.chatMessages.length ?? 0;
    return 0 < this.chatMessages().length
      ? (length - Math.min(this.bottomIndex, Math.max(0, length - 1)) - 1) * this.minMessageHeight
      : 0;
  }

  private scrollEventShortTimer: ResettableTimeout | null = null;
  private scrollEventLongTimer: ResettableTimeout | null = null;
  private renderedRangeTrimTimer: ResettableTimeout | null = null;
  private readonly announceMessages = coalesce(() => this.addMessage.emit(), 0);
  private callbackOnScroll: () => void = () => this.onScroll();
  private readonly writingSpeakerTimeouts = new Map<string, ResettableTimeout>();
  private readonly writingSpeakerIdentifiers = new Map<string, string | undefined>();

  readonly writingSpeakers = signal<WritingSpeaker[]>([]);

  readonly chatTabInput = input<ChatTab | null>(null, { alias: 'chatTab' });

  /**
   * Whether the lines are only to be read.
   *
   * Passed down to each line, and it also keeps the sample lines away: they are there to show
   * a newcomer what a conversation looks like, and a window opened on a quiet tab on purpose
   * should look quiet.
   */
  readonly readOnly = input(false);
  /**
   * Whether a tab with nothing said in it shows the sample lines a newcomer reads a conversation by;
   * not where the lines stand over the table, where they would pass for real ones.
   */
  readonly showsSamples = input(true);
  /** The chat tab shown, as bound through the `chatTab` input; null when none is bound. */
  get chatTab(): ChatTab | null {
    return this.chatTabInput();
  }
  /** The room's chat tab list, whose display settings apply to every message shown. */
  get chatTabList(): ChatTabList {
    return ChatTabList.instance;
  }

  readonly addMessage = output<void>();

  /**
   * Emits `addMessage` once on the next task, however many messages arrive before then; the chat
   * window follows new messages to the bottom on it.
   */
  onMessageInit() {
    this.announceMessages();
  }

  /**
   * Moves the rendered range to the end of the log, rendering just enough messages to fill the
   * panel.
   *
   * It runs when the tab changes and whenever the panel is asked to scroll to the bottom, and does
   * nothing until there is both a tab and a scrollable panel.
   */
  resetMessages() {
    if (!this.chatTab || !this.panelService?.scrollablePanel) return;
    const lastIndex = this.chatTab.chatMessages.length - 1;
    this.topIndex = findDisplayableTopIndex(
      this.chatTab.chatMessages,
      Math.floor(this.panelService.scrollablePanel.clientHeight / this.minMessageHeight) + 1
    );
    this.bottomIndex = lastIndex;
    this.topElm = this.bottomElm = null;
    this.adjustIndex();
    this.renderVersion.update((v) => v + 1);
  }

  /**
   * Whether the reader is at the very bottom of the log, where the lines far above can go without
   * anything on the screen moving. On iOS the lines drawn only ever grow, so reaching the last one
   * says nothing of where the reader is.
   */
  private isRestingAtBottom(): boolean {
    const panel = this.panelService.scrollablePanel;
    if (!panel) return false;
    const position = getBoundedScrollPosition(panel);
    return restsAtBottom(position.scrollHeight - position.bottom);
  }

  /**
   * Lets go of the lines far above a reader who has come to rest at the bottom, on iOS.
   *
   * iOS never narrows the rendered lines while it scrolls, since moving the scroll position
   * under a momentum scroll makes it jump, so without this a long session there would keep every
   * line that arrives in the document. Once the reader rests at the bottom the lines are cut back
   * to what fills the panel, the way a jump to the bottom does.
   */
  private trimRenderedRangeOnIOS() {
    const panel = this.panelService.scrollablePanel;
    if (!this.isIOS || !this.chatTab || !panel) return;
    const position = getBoundedScrollPosition(panel);
    const trim = shouldTrimRenderedRange({
      topIndex: this.topIndex,
      bottomIndex: this.bottomIndex,
      lastIndex: this.chatTab.chatMessages.length - 1,
      distanceFromBottom: position.scrollHeight - position.bottom,
    });
    if (trim) this.resetMessages();
  }

  private addWritingSpeaker(peerId: string, speakerIdentifier?: string) {
    if (!peerId) return;
    this.writingSpeakerIdentifiers.set(peerId, speakerIdentifier ?? this.writingSpeakerIdentifiers.get(peerId));
    if (!this.writingSpeakerTimeouts.has(peerId)) {
      this.writingSpeakerTimeouts.set(
        peerId,
        new ResettableTimeout(() => {
          this.writingSpeakerTimeouts.delete(peerId);
          this.writingSpeakerIdentifiers.delete(peerId);
          this.updateWritingSpeakers();
        }, 2000)
      );
    }
    this.writingSpeakerTimeouts.get(peerId)!.reset();
    this.updateWritingSpeakers();
  }

  private removeWritingSpeaker(peerId: string) {
    const timeout = this.writingSpeakerTimeouts.get(peerId);
    if (!timeout) return;
    timeout.stop();
    this.writingSpeakerTimeouts.delete(peerId);
    this.writingSpeakerIdentifiers.delete(peerId);
    this.updateWritingSpeakers();
  }

  private removeWritingSpeakerForMessage(message: ChatMessage) {
    const peerCursor = PeerCursor.findByUserId(message.from || message.originFrom);
    if (peerCursor) {
      this.removeWritingSpeaker(peerCursor.peerId);
      return;
    }

    for (const [peerId, speakerIdentifier] of this.writingSpeakerIdentifiers) {
      if (speakerIdentifier === message.sendFrom) this.removeWritingSpeaker(peerId);
    }
  }

  private updateWritingSpeakers() {
    this.writingSpeakers.set(
      Array.from(this.writingSpeakerTimeouts.keys()).map((peerId) =>
        this.resolveWritingSpeaker(peerId, this.writingSpeakerIdentifiers.get(peerId))
      )
    );
  }

  private resolveWritingSpeaker(peerId: string, speakerIdentifier?: string): WritingSpeaker {
    const object = speakerIdentifier ? this.objectStore.get(speakerIdentifier) : null;
    if (object instanceof GameCharacter && this.vision.mayBeListed(object)) {
      return {
        peerId,
        speakerIdentifier,
        name: this.names.shown(object) || this.t('feature.chat.tab.unnamedCharacter'),
        imageFile: object.imageFile ?? ImageFile.Empty,
      };
    }
    if (object instanceof PeerCursor) {
      return {
        peerId,
        speakerIdentifier,
        name: object.name || this.t('feature.chat.tab.player'),
        imageFile: object.image ?? ImageFile.Empty,
      };
    }

    const peer = PeerCursor.findByPeerId(peerId);
    return {
      peerId,
      speakerIdentifier,
      name: peer?.lastControlCharacterName || peer?.name || peerId,
      imageFile: peer?.lastControlImage ?? peer?.image ?? ImageFile.Empty,
    };
  }

  private adjustIndex() {
    const chatMessages = this.chatTab ? this.chatTab.chatMessages : [];
    const lastIndex = 0 < chatMessages.length ? chatMessages.length - 1 : 0;

    if (this.topIndex < 0) {
      this.topIndex = 0;
    }
    if (lastIndex < this.bottomIndex) {
      this.bottomIndex = lastIndex;
    }

    if (this.topIndex < 0) this.topIndex = 0;
    if (this.bottomIndex < 0) this.bottomIndex = 0;
    if (lastIndex < this.topIndex) this.topIndex = lastIndex;
    if (lastIndex < this.bottomIndex) this.bottomIndex = lastIndex;
  }

  private getScrollPosition(): ScrollPosition {
    return getBoundedScrollPosition(this.panelService.scrollablePanel!);
  }

  private adjustScrollPosition() {
    if (!this.topElm || !this.bottomElm) return;

    const hasTopElm = this.logContainerRef().nativeElement.contains(this.topElm);
    const hasBotomElm = this.logContainerRef().nativeElement.contains(this.bottomElm);

    const { hasTopBlank, hasBotomBlank } = this.checkBlank(hasTopElm, hasBotomElm);

    this.topElm = this.bottomElm = null;

    if (hasTopBlank || hasBotomBlank || (!hasTopElm && !hasBotomElm)) {
      setZeroTimeout(() => this.lazyScrollUpdate());
    }
  }
  /**
   * Scrolls the lines the reader was looking at back to where they stood before the range drawn
   * moved, and tells whether the lines drawn now leave a gap above or below what the panel shows.
   * A line's place is compared within the log (see `placeInScrolled`), so a scroll made since it was
   * measured, as the window's following of new lines makes, is left as it is. A log standing at its
   * foot is left there: the browser keeps it there as the lines above are drawn shorter, and the
   * lines are kept in place for a reader scrolled up the log. The lines are kept out of the browser's
   * own scroll anchoring (`overflow-anchor: none` on the log), which would move the log a second time.
   */
  private checkBlank(hasTopElm: boolean, hasBotomElm: boolean) {
    let hasTopBlank = !hasTopElm;
    let hasBotomBlank = !hasBotomElm;

    if (!hasTopElm && !hasBotomElm) return { hasTopBlank, hasBotomBlank };

    const panel = this.panelService.scrollablePanel!;
    const shift = hasBotomElm
      ? placeInScrolled(this.bottomElm!, panel) - this.bottomElmAt
      : placeInScrolled(this.topElm!, panel) - this.topElmAt;
    if (!this.isRestingAtBottom() && (!hasTopBlank || !hasBotomBlank) && 0.5 ** 2 < shift ** 2) {
      panel.scrollTop += shift;
    }

    const logBox: DOMRect = this.logContainerRef().nativeElement.getBoundingClientRect();
    const messageBox: DOMRect = this.messageContainerRef().nativeElement.getBoundingClientRect();

    const messageBoxTop = messageBox.top - logBox.top;
    const messageBoxBottom = messageBoxTop + messageBox.height;

    const scrollPosition = this.getScrollPosition();

    hasTopBlank = scrollPosition.top < messageBoxTop;
    hasBotomBlank = messageBoxBottom < scrollPosition.bottom && scrollPosition.bottom < scrollPosition.scrollHeight;

    return { hasTopBlank, hasBotomBlank };
  }

  private markForReadIfNeeded() {
    const tab = this.chatTab;
    if (!tab?.hasUnread) return;

    const scrollPosition = this.getScrollPosition();
    if (scrollPosition.scrollHeight <= scrollPosition.bottom + 100) {
      setZeroTimeout(() => {
        this.chatTab?.markForRead();
        this.renderVersion.update((v) => v + 1);
      });
    }
  }

  private onScroll() {
    this.scrollEventShortTimer?.reset();
    if (this.isIOS) this.renderedRangeTrimTimer?.reset();
    if (!this.scrollEventLongTimer?.isActive) {
      this.scrollEventLongTimer?.reset();
    }
  }

  private lazyScrollUpdate(isNormalUpdate: boolean = true) {
    this.scrollEventShortTimer?.stop();
    this.scrollEventLongTimer?.stop();

    const chatMessageElements = this.messageContainerRef().nativeElement.querySelectorAll<HTMLElement>('chat-message');

    const messageBoxTop = this.messageContainerRef().nativeElement.offsetTop;
    const messageBoxBottom = messageBoxTop + this.messageContainerRef().nativeElement.clientHeight;

    const preTopIndex = this.topIndex;
    const preBottomIndex = this.bottomIndex;

    const scrollPosition = this.getScrollPosition();

    const hasTopBlank = scrollPosition.top < messageBoxTop;
    const hasBotomBlank =
      messageBoxBottom < scrollPosition.bottom && scrollPosition.bottom < scrollPosition.scrollHeight;

    if (!isNormalUpdate) {
      this.scrollEventShortTimer?.reset();
    }

    if (!isNormalUpdate && !hasTopBlank && !hasBotomBlank) {
      return;
    }

    const scrollWideTop = scrollPosition.top - (!isNormalUpdate && hasTopBlank ? 100 : 1200);
    const scrollWideBottom = scrollPosition.bottom + (!isNormalUpdate && hasBotomBlank ? 100 : 1200);

    this.markForReadIfNeeded();
    const maxHeight = calcMaxElementHeight(chatMessageElements, this.minMessageHeight);
    const range = calcIndexRange({
      topIndex: this.topIndex,
      bottomIndex: this.bottomIndex,
      chatMessagesLength: this.chatTab?.chatMessages.length ?? 0,
      minMessageHeight: this.minMessageHeight,
      maxHeight,
      messageBoxTop,
      messageBoxBottom,
      scrollWideTop,
      scrollWideBottom,
      scrollPosition,
      isIOS: isiOS,
    });
    this.topIndex = range.topIndex;
    this.bottomIndex = range.bottomIndex;

    const isChangedIndex = this.topIndex !== preTopIndex || this.bottomIndex !== preBottomIndex;
    if (!isChangedIndex) return;
    this.adjustIndex();

    this.topElm = chatMessageElements[0];
    this.bottomElm = chatMessageElements[chatMessageElements.length - 1];
    const panel = this.panelService.scrollablePanel!;
    this.topElmAt = placeInScrolled(this.topElm, panel);
    this.bottomElmAt = placeInScrolled(this.bottomElm, panel);

    setZeroTimeout(() => this.renderVersion.update((v) => v + 1));
  }

  /**
   * Draws the lines around one of the tab's lines and scrolls the log so that it stands in the
   * middle of the panel, however far up the log it is.
   *
   * Resolves to the line's element once it is drawn, or null when the line is not in this tab, is
   * not shown to this reader, or there is no panel to scroll.
   */
  async reveal(message: ChatMessage): Promise<HTMLElement | null> {
    const tab = this.chatTab;
    const panel = this.panelService.scrollablePanel;
    if (!tab || !panel || !message.isShownInChat) return null;
    const index = tab.chatMessages.indexOf(message);
    if (index < 0) return null;
    if (index < this.topIndex || this.bottomIndex < index) this.drawAround(index, panel);
    else this.renderVersion.update((v) => v + 1);
    await new Promise<void>((resolve) => afterNextRender(() => resolve(), { injector: this.injector }));
    const element = Array.from(
      this.messageContainerRef().nativeElement.querySelectorAll<HTMLElement>('chat-message[data-message-id]')
    ).find((line) => line.dataset['messageId'] === message.identifier);
    if (!element) return null;
    const lineBox = element.getBoundingClientRect();
    const panelBox = panel.getBoundingClientRect();
    panel.scrollTop += lineBox.top - panelBox.top - (panel.clientHeight - lineBox.height) / 2;
    return element;
  }

  private drawAround(index: number, panel: HTMLDivElement): void {
    const rows = Math.floor(panel.clientHeight / this.minMessageHeight) + 1;
    this.topIndex = index - rows;
    this.bottomIndex = index + rows;
    this.adjustIndex();
    this.topElm = this.bottomElm = null;
    this.renderVersion.update((v) => v + 1);
  }

  private readonly drawnLines = viewChildren(ChatMessageComponent);

  /**
   * Brings a line asked for into view and lights it up, where the line is drawn here, as a jump to
   * the line a reply or quote came from asks.
   *
   * The request is taken away as soon as it is answered, on a microtask after the read that found
   * the line: left there, every line drawn afterwards would be asked again.
   */
  private readonly jumpToLine = effect(() => {
    const request = this.uiSignalService.chatJumpRequest();
    if (!request) return;
    const line = this.drawnLines().find((drawn) => drawn.chatMessage?.identifier === request.messageIdentifier);
    if (!line) return;
    queueMicrotask(() => {
      this.uiSignalService.clearChatJump();
      line.bringIntoView();
    });
  });

  /** Lights up one of the tab's lines for a moment, where it is drawn. */
  flash(message: ChatMessage): void {
    this.drawnLines()
      .find((line) => line.chatMessage === message)
      ?.flash();
  }

  /** Renders the log again; a chat redraw request from the UI signal service leads here. */
  redraw() {
    this.renderVersion.update((v) => v + 1);
  }
}
