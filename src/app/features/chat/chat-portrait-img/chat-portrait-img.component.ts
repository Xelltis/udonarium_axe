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
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { PortraitCueService } from '@axe/application/chat/portrait-cue.service';
import { PortraitScaleService } from '@axe/application/chat/portrait-scale.service';
import { PortraitStageService, type StageBalloon } from '@axe/application/chat/portrait-stage.service';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { ThemeService } from '@axe/application/ui/theme.service';
import { VisualNovelModeService } from '@axe/application/ui/visual-novel-mode.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { sameList } from '@axe/core/util/same-list';
import { GameCharacter } from '@axe/domain/character/game-character';
import { showsPictureLook } from '@axe/domain/character/picture-look-of';
import { portraitScaleOf } from '@axe/domain/character/portrait-folders';
import { bubbleGroundOf, inkOnGround } from '@axe/domain/chat/chat-color';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { PORTRAIT_CUE_MS } from '@axe/domain/chat/portrait-cue';
import { portraitSlotLines } from '@axe/domain/chat/portrait-slot-lines';
import { showsStagedPortraits, stagedPortraitHeight } from '@axe/domain/chat/portrait-stage';
import { STAGED_LINE_MS } from '@axe/domain/chat/staged-line';
import { portraitMotionOf } from '@axe/domain/visual-novel/portrait-motion';
import { StageBalloonDirective } from '@axe/features/chat/chat-portrait-img/stage-balloon.directive';
import { balloonInkClass, balloonWordsClass } from '@axe/ui/balloon/balloon-look';
import { BalloonOutlineComponent } from '@axe/ui/balloon/balloon-outline.component';
import { EffectPictureComponent } from '@axe/ui/components/effect-picture/effect-picture.component';
import { StampComponent } from '@axe/ui/components/stamp/stamp.component';
import { MotionCueDirective } from '@axe/ui/directives/motion-cue.directive';
import { ReloadNoticeDirective } from '@axe/ui/directives/reload-notice.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { EmotionMarkComponent } from '@axe/ui/visual-novel/emotion-mark/emotion-mark.component';
import { vnBubbleEnterClass, vnBubbleMotionClass } from '@axe/ui/visual-novel/vn-bubble-look';
import { type EmotionMarkLook, vnEmotionMarkLook, vnPortraitMotionClass } from '@axe/ui/visual-novel/vn-emote-look';

const PORTRAIT_COUNT = 12;
const PORTRAIT_OPACITY_BACKGROUND = 0.66;
const PORTRAIT_ZINDEX_FRONT = 11;
const PORTRAIT_ZINDEX_OFFSET = 10;
/** How far over the top of the window's content its head reaches, in px, for portraits to stand on. */
const OVER_WINDOW_HEAD_PX = 28;

export interface PortraitSlot {
  readonly pos: number;
  readonly imageFileUrl: string;
  readonly zIndex: number;
  readonly opacity: number;
  readonly height: number;
  /** The effects the picture is drawn with, those of the line that stood it there; empty for none. */
  readonly effects: string;
}

/** What the line said last from a slot's place asks of its portrait while it still may. */
export interface SlotCue {
  /** The classes the portrait moves with; empty for none. */
  readonly motion: string;
  /** New for every line, so a second line from the same place moves the portrait again. */
  readonly key: number;
  /** How long the portrait may move, in ms. */
  readonly runMs: number;
  /** The mark drawn over the portrait's head, or null; on the stage it goes on the balloon instead. */
  readonly mark: EmotionMarkLook | null;
  /** Whether lines burst out from behind the portrait for a moment, as they do at the sudden ！？. */
  readonly burst: boolean;
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-portrait-img',
  templateUrl: './chat-portrait-img.component.html',
  imports: [
    ReloadNoticeDirective,
    NgStyle,
    NgTemplateOutlet,
    SafePipe,
    BalloonOutlineComponent,
    EmotionMarkComponent,
    EffectPictureComponent,
    StageBalloonDirective,
    StampComponent,
    MotionCueDirective,
  ],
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
  private readonly portraitCues = inject(PortraitCueService);
  private readonly chatPreferences = inject(ChatPreferencesService);
  private readonly theme = inject(ThemeService);
  private readonly scales = inject(PortraitScaleService);

  readonly chatTabidentifier = input('');
  readonly isTilteTop = input(false);
  readonly dispByMouse = input(false);
  /**
   * Whether the portraits stand on the stage at the foot of the table, for the chats docked at an edge
   * of the screen showing this tab, rather than in a window.
   */
  readonly staged = input(false);

  private readonly portraitAreaEl = viewChild.required<ElementRef>('portraitArea');

  /** How large a stamp shows in a balloon. */
  protected readonly balloonStampPx = 56;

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
      const overHead = this.isTilteTop() && !this.staged();
      const docked = overHead && this.dockedHere();
      const tab = this.chatTabidentifier();
      const hovered = this.dispByMouse();
      untracked(() => {
        if (docked) this.stage.stand(this, { tab, hovered });
        else if (overHead) this.stage.standInWindow(this, tab);
        else this.stage.leave(this);
      });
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

  /**
   * How tall a portrait stands: as set for them all, as large as its character stands beside the others, and
   * no taller than the table's part of the screen on the stage.
   */
  private standingHeight(scale: number): number {
    const set = Math.round((this.chatTabList?.portraitHeight ?? 0) * scale);
    return this.staged() ? stagedPortraitHeight(set, this.dock.tableRange().height) : set;
  }

  /** The picture standing in each slot, by its URL; empty where none does. */
  private readonly slotPictures = computed(
    () => {
      this.version();
      this.fileVer();
      const pictures = this.chatTab?.imageIdentifier ?? [];
      return Array.from({ length: PORTRAIT_COUNT }, (_, pos) => this.imageStorage.get(pictures[pos] || '')?.url ?? '');
    },
    { equal: sameList }
  );

  /** The line that stood the picture in each slot there; null where it has gone, or no picture stands. */
  private readonly slotLines = computed(() => {
    this.version();
    const standing = this.slotPictures().flatMap((url, pos) => (url ? [pos] : []));
    return this.chatTab ? portraitSlotLines(this.chatTab, standing) : [];
  });

  /**
   * How large the character standing in each slot stands beside the others: as this reader has those of its
   * name, and as it is kept at itself for everyone in the room, as in novel mode. One whose line has gone
   * from the tab stands by its name alone. Told only as one of them changes, as the pieces it reads are
   * moved and hurt all the time.
   */
  private readonly slotScales = computed(
    () => {
      this.version();
      const lines = this.slotLines();
      return (this.chatTab?.imageCharacterName ?? []).map((name, pos) => {
        const own = this.scales.scaleOf(name) / 100;
        const piece = this.objectStore.get(lines[pos]?.sendFrom ?? '');
        if (!(piece instanceof GameCharacter)) return own;
        this.objectChange.versionOf(piece.identifier)();
        return own * portraitScaleOf(piece.imageDataElement);
      });
    },
    { equal: sameList }
  );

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
    const chatTab = this.chatTab;
    const urls = this.slotPictures();
    const lines = this.slotLines();
    const scales = this.slotScales();
    const slots: PortraitSlot[] = [];

    for (let pos = 0; pos < PORTRAIT_COUNT; pos++) {
      const imageFileUrl = urls[pos];
      const rawZIndex = chatTab?.portraitZIndex(pos) ?? 0;
      const zIndex = rawZIndex + PORTRAIT_ZINDEX_OFFSET;
      const opacity = rawZIndex === PORTRAIT_ZINDEX_FRONT ? 1 : PORTRAIT_OPACITY_BACKGROUND;

      let height = 0;
      if (chatTab?.portraitDisplayFlag && chatTab.isPortraitPosVisible(pos)) {
        height = this.standingHeight(scales[pos] ?? 1);
      }

      const effects = imageFileUrl ? `${lines[pos]?.pictureEffects ?? ''}` : '';
      slots.push({ pos, imageFileUrl, zIndex, opacity, height, effects: showsPictureLook(effects) ? effects : '' });
    }
    return slots;
  });

  /** How far down from the top of the band a picture this tall stands: with its foot on the band's, or on the window's head. */
  slotTop(height: number): number {
    return this.isPortraitInWindow() || this.staged() ? this.bandHeight() - height : -height - OVER_WINDOW_HEAD_PX;
  }

  /** Where a slot's picture stands along the band and up from its foot, as the transform that puts it there. */
  protected slotPlace(slot: PortraitSlot): string {
    return (
      'translateX( calc( (' +
      this.portraitAreaWidth() +
      'px - 100% ) / 11 * ' +
      slot.pos +
      ' ) ) translateY(' +
      this.slotTop(slot.height) +
      'px)'
    );
  }

  /** The balloons over this tab's places on the stage, the one said last at the end; none off the stage. */
  private readonly balloons = computed<readonly StageBalloon[]>(() =>
    this.staged() ? this.stage.balloonsOf(this.chatTabidentifier()) : []
  );

  /**
   * The slots whose portraits are drawn: all of them while the portraits show, and otherwise, on the
   * stage, those of the speakers in a balloon, each for as long as its balloon stays.
   */
  readonly shownSlots = computed<readonly PortraitSlot[]>(() => {
    const slots = this.portraitSlots();
    if (this.isPortraitDispMode()) return slots;
    const speaking = new Set(this.balloons().map((balloon) => balloon.pos));
    return speaking.size > 0 ? slots.filter((slot) => speaking.has(slot.pos)) : [];
  });

  /** The balloons drawn on the stage: those over a portrait standing there, the one said last at the end. */
  readonly shownBalloons = computed<readonly StageBalloon[]>(() => {
    const balloons = this.balloons();
    if (balloons.length < 1 || !this.chatTab?.portraitDisplayFlag) return [];
    const standing = new Set(
      this.shownSlots()
        .filter((slot) => slot.imageFileUrl && 0 < slot.height)
        .map((slot) => slot.pos)
    );
    return balloons.filter((balloon) => standing.has(balloon.pos));
  });

  /**
   * What the lines said a moment ago ask of the portrait standing in front, by its place: how it moves,
   * with the hop of a line that asks for no motion while the reader has it on, and in a window the mark
   * over it. On the stage this follows the balloons, for as long as each stays; in a window, the lines
   * heard there. The portraits standing behind it keep still and bare.
   */
  readonly slotCues = computed<ReadonlyMap<number, SlotCue>>(() => {
    const hops = this.chatPreferences.portraitHop();
    const front = this.portraitSlots().find((slot) => slot.zIndex === PORTRAIT_ZINDEX_FRONT + PORTRAIT_ZINDEX_OFFSET);
    const cues = new Map<number, SlotCue>();
    if (!front) return cues;
    if (this.staged()) {
      const balloon = this.balloons()
        .filter((each) => each.pos === front.pos)
        .at(-1);
      if (!balloon) return cues;
      const motion = vnPortraitMotionClass(portraitMotionOf(balloon.portraitEmote, hops, balloon.emotionMark));
      return cues.set(front.pos, {
        motion,
        key: balloon.key,
        runMs: STAGED_LINE_MS,
        mark: null,
        burst: balloon.emotionMark === 'shock',
      });
    }
    const cue = this.portraitCues.cuesOf(this.chatTabidentifier()).get(front.pos);
    if (!cue) return cues;
    const motion = vnPortraitMotionClass(portraitMotionOf(cue.portraitEmote, hops, cue.emotionMark));
    return cues.set(front.pos, {
      motion,
      key: cue.key,
      runMs: PORTRAIT_CUE_MS,
      mark: vnEmotionMarkLook(cue.emotionMark),
      burst: cue.emotionMark === 'shock',
    });
  });

  /** The mark a balloon on the stage carries over its corner, as novel mode's does, or null. */
  protected balloonMarkOf(balloon: StageBalloon): EmotionMarkLook | null {
    return vnEmotionMarkLook(balloon.emotionMark);
  }

  /** The colour a balloon's body is filled with on this reader's shade of page, empty for the shape's own. */
  protected balloonGroundOf(balloon: StageBalloon): string {
    return bubbleGroundOf(balloon, this.theme.resolved() === 'dark');
  }

  /** The colour a balloon's words are written in on a ground its line asked for, null for the shape's own. */
  protected balloonInkOf(balloon: StageBalloon): string | null {
    return inkOnGround(this.balloonGroundOf(balloon));
  }

  /** The classes a balloon's box is drawn and comes up with, for its shape. */
  protected balloonBoxClass(balloon: StageBalloon): string {
    return `${balloonInkClass(balloon.shape)} ${vnBubbleEnterClass(balloon.shape, balloon.animation, false)}`;
  }

  protected readonly balloonWordsClass = balloonWordsClass;

  /** The class a balloon keeps moving with, as its line asks. */
  protected balloonMotionClass(balloon: StageBalloon): string {
    return vnBubbleMotionClass(balloon.animation, false);
  }

  /** How high the band the portraits stand in is: as high as the tallest of them. */
  readonly bandHeight = computed<number>(() => {
    if ((!this.isPortraitInWindow() && !this.staged()) || this.vnMode.active()) return 0;
    if (!this.chatTab?.portraitDisplayFlag) return 0;
    return Math.max(0, ...this.shownSlots().map((slot) => (slot.imageFileUrl ? slot.height : 0)));
  });

  /**
   * Hides the portrait standing at this position when the user presses on it; the flag is kept on
   * the chat tab itself.
   */
  portraitClick(pos: number): void {
    this.chatTab.hidePortraitPos(pos);
  }
}
