import { NgStyle, NgTemplateOutlet } from '@angular/common';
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
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { PortraitStageService } from '@axe/application/chat/portrait-stage.service';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { VisualNovelModeService } from '@axe/application/ui/visual-novel-mode.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { showsPictureLook } from '@axe/domain/character/picture-look-of';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { portraitSlotLooks } from '@axe/domain/chat/portrait-slot-looks';
import { showsStagedPortraits, stagedPortraitHeight } from '@axe/domain/chat/portrait-stage';
import { EffectPictureComponent } from '@axe/ui/components/effect-picture/effect-picture.component';
import { ReloadNoticeDirective } from '@axe/ui/directives/reload-notice.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';

const PORTRAIT_COUNT = 12;
const PORTRAIT_OPACITY_BACKGROUND = 0.66;
const PORTRAIT_ZINDEX_FRONT = 11;
const PORTRAIT_ZINDEX_OFFSET = 10;

export interface PortraitSlot {
  readonly pos: number;
  readonly imageFileUrl: string;
  readonly zIndex: number;
  readonly opacity: number;
  readonly height: number;
  /** The effects the picture is drawn with, those of the line that stood it there; empty for none. */
  readonly effects: string;
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-portrait-img',
  templateUrl: './chat-portrait-img.component.html',
  imports: [ReloadNoticeDirective, NgStyle, NgTemplateOutlet, SafePipe, EffectPictureComponent],
})
export class ChatPortraitImageComponent {
  chatMessageService = inject(ChatMessageService);
  readonly vnMode = inject(VisualNovelModeService);
  private readonly panelService = inject(PanelService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly objectStore = inject(ObjectStore);
  private readonly imageStorage = inject(ImageStorage);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly dock = inject(PanelDockService);
  private readonly stage = inject(PortraitStageService);

  readonly chatTabidentifier = input('');
  readonly isTilteTop = input(false);
  readonly dispByMouse = input(false);
  /**
   * Whether the portraits stand on the stage at the foot of the table, for the chats docked at an edge
   * of the screen showing this tab, rather than in a window.
   */
  readonly staged = input(false);

  private readonly portraitAreaEl = viewChild.required<ElementRef>('portraitArea');

  readonly portraitAreaWidth = signal(0);

  /**
   * Whether the chat this stands in is docked at an edge of the screen, where its portraits stand on the
   * stage at the foot of the table and not here: over its head there is no room, at an edge, nor
   * beside its writing for a band of them.
   */
  private readonly dockedHere = computed(
    () => !this.staged() && this.panelService.dockedAt() !== null && this.dock.allowed()
  );

  constructor() {
    effect(() => {
      const standing = this.isTilteTop() && this.dockedHere();
      const portraits = standing ? { tab: this.chatTabidentifier(), hovered: this.dispByMouse() } : null;
      untracked(() => (portraits ? this.stage.stand(this, portraits) : this.stage.leave(this)));
    });
    inject(DestroyRef).onDestroy(() => this.stage.leave(this));
    afterNextRender(() => {
      this.portraitAreaWidth.set(this.portraitAreaEl().nativeElement.offsetWidth);
    });
    afterEveryRender(() => {
      const w: number = this.portraitAreaEl().nativeElement.offsetWidth;
      if (w !== this.portraitAreaWidth()) this.portraitAreaWidth.set(w);
    });
  }

  private readonly version = computed(() => this.objectChange.versionOf(this.chatTabidentifier())());

  private readonly chatTabListVersion = computed(() => this.objectChange.versionOf('ChatTabList')());

  private readonly fileVer = computed(() => this.objectChange.fileVersion());

  /** The chat tab whose portraits are shown, looked up from the bound identifier. */
  get chatTab(): ChatTab {
    this.version();
    return this.objectStore.get<ChatTab>(this.chatTabidentifier())!;
  }

  /** The room's chat tab list, which holds the portrait settings every tab shares. */
  get chatTabList(): ChatTabList {
    return ChatTabList.instance;
  }

  readonly isPortraitInWindow = computed<boolean>(() => {
    this.chatTabListVersion();
    return this.chatTabList?.isPortraitInWindow === true;
  });

  readonly portraitYPos = computed<number>(() => {
    this.chatTabListVersion();
    const h = this.chatTabList?.portraitHeight ?? 0;
    if (!this.isPortraitInWindow() && !this.staged()) return -h - 28;
    return 0;
  });

  /** How tall the portraits stand: as set, and no taller than the table's part of the screen on the stage. */
  private readonly standingHeight = computed<number>(() => {
    this.chatTabListVersion();
    const set = this.chatTabList?.portraitHeight ?? 0;
    return this.staged() ? stagedPortraitHeight(set, this.dock.tableRange().height) : set;
  });

  readonly isPortraitDispMode = computed<boolean>(() => {
    this.chatTabListVersion();
    const chatTabList = this.chatTabList;
    if (!chatTabList) return false;
    if (this.staged()) {
      const settings = {
        inWindow: chatTabList.isPortraitInWindow,
        keepOutOfWindow: chatTabList.isKeepPortraitOutWindow,
      };
      return showsStagedPortraits(settings, this.stage.hovered(this.chatTabidentifier()));
    }
    if (this.dockedHere()) return false;
    const isTilteTop = this.isTilteTop();
    const dispFlag = (isTilteTop && !chatTabList.isPortraitInWindow) || (!isTilteTop && chatTabList.isPortraitInWindow);
    if (chatTabList.isKeepPortraitOutWindow) return dispFlag;
    return dispFlag && this.dispByMouse();
  });

  readonly portraitSlots = computed<PortraitSlot[]>(() => {
    this.version();
    this.chatTabListVersion();
    this.fileVer();
    const chatTab = this.chatTab;
    const slots: Omit<PortraitSlot, 'effects'>[] = [];

    for (let pos = 0; pos < PORTRAIT_COUNT; pos++) {
      const imageIdentifier = chatTab?.imageIdentifier?.[pos] ?? '';
      const imageFile = imageIdentifier ? this.imageStorage.get(imageIdentifier) : null;
      const imageFileUrl = imageFile ? imageFile.url : '';

      const rawZIndex = chatTab?.portraitZIndex(pos) ?? 0;
      const zIndex = rawZIndex + PORTRAIT_ZINDEX_OFFSET;
      const opacity = rawZIndex === PORTRAIT_ZINDEX_FRONT ? 1 : PORTRAIT_OPACITY_BACKGROUND;

      let height = 0;
      if (chatTab?.portraitDisplayFlag && chatTab.isPortraitPosVisible(pos)) {
        height = this.standingHeight();
      }

      slots.push({ pos, imageFileUrl, zIndex, opacity, height });
    }
    const standing = slots.filter((slot) => slot.imageFileUrl).map((slot) => slot.pos);
    const looks = chatTab ? portraitSlotLooks(chatTab, standing) : [];
    return slots.map((slot) => {
      const effects = looks[slot.pos] ?? '';
      return { ...slot, effects: showsPictureLook(effects) ? effects : '' };
    });
  });

  /** Where a slot's picture stands along the band and up from its foot, as the transform that puts it there. */
  protected slotPlace(slot: PortraitSlot): string {
    return (
      'translateX( calc( (' +
      this.portraitAreaWidth() +
      'px - 100% ) / 11 * ' +
      slot.pos +
      ' ) ) translateY(' +
      this.portraitYPos() +
      'px)'
    );
  }

  readonly bandHeight = computed<number>(() => {
    if ((!this.isPortraitInWindow() && !this.staged()) || this.vnMode.active()) return 0;
    if (!this.chatTab?.portraitDisplayFlag || !this.isPortraitDispMode()) return 0;
    return this.portraitSlots().some((slot) => slot.imageFileUrl && 0 < slot.height) ? this.standingHeight() : 0;
  });

  /**
   * Hides the portrait standing at this position when the user presses on it; the flag is kept on
   * the chat tab itself.
   */
  portraitClick(pos: number): void {
    this.chatTab.hidePortraitPos(pos);
  }
}
