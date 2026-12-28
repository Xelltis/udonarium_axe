import { computed, DestroyRef, effect, inject, Injectable } from '@angular/core';
import { BalloonShapeService } from '@axe/application/chat/balloon-shape.service';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { PortraitScaleService } from '@axe/application/chat/portrait-scale.service';
import { readableMessageName, readableMessageText } from '@axe/application/chat/readable-message';
import { SystemAvatarKind, SystemAvatarService } from '@axe/application/chat/system-avatar.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ImageService } from '@axe/application/storage/image.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ThemeService } from '@axe/application/ui/theme.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { showsPictureLook } from '@axe/domain/character/picture-look-of';
import { portraitScaleOf } from '@axe/domain/character/portrait-folders';
import { balloonShapeFor } from '@axe/domain/chat/balloon-shape';
import { bubbleGroundOf, inkOnGround } from '@axe/domain/chat/chat-color';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { pieceModelOf } from '@axe/domain/tabletop/piece-model';
import { portraitMotionOf } from '@axe/domain/visual-novel/portrait-motion';
import { vnEmoteOf } from '@axe/domain/visual-novel/vn-emote';
import { toPortraitSlot, toStageResetAt } from '@axe/domain/visual-novel/vn-portrait-position';
import {
  buildVnStage,
  stageCutFor,
  VN_STAGE_LOOKBACK,
  VnStageCharacter,
  VnStageSource,
} from '@axe/domain/visual-novel/vn-stage-cast';
import { VnBalloonAnchor, vnBalloonAnchor } from '@axe/features/visual-novel/visual-novel-overlay/vn-balloon-anchor';
import { VisualNovelPlaybackService } from '@axe/features/visual-novel/visual-novel-playback.service';
import { VisualNovelSettingsService, VnLayout } from '@axe/features/visual-novel/visual-novel-settings.service';
import { VnStageCastService } from '@axe/features/visual-novel/vn-stage-cast.service';
import { vnBubbleEnterClass, vnBubbleMotionClass } from '@axe/ui/visual-novel/vn-bubble-look';
import { vnEmotionMarkLook, vnPortraitMotionClass } from '@axe/ui/visual-novel/vn-emote-look';

/**
 * How tall a portrait of the usual size stands on the stage, in dvh, on a compact screen and on any
 * other, and the most it is made to stand, for its head to stay on the stage however large it is set.
 */
const PORTRAIT_HEIGHT = { compact: 46, regular: 56, most: 85 } as const;

/**
 * What novel mode's stage shows for the line being read: who stands on it and where, who is
 * speaking and in which of the three layouts, and the classes its balloon and portraits are drawn
 * and moved with.
 *
 * Provided by the overlay that draws the stage, and read from the playback and the display
 * settings alone, so nothing here knows of the overlay's panels, keys or input.
 */
@Injectable()
export class VnStageViewService {
  private readonly objectStore = inject(ObjectStore);
  private readonly modelStorage = inject(ModelStorage);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly imageService = inject(ImageService);
  private readonly systemAvatar = inject(SystemAvatarService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly language = inject(LanguageService);
  private readonly settings = inject(VisualNovelSettingsService);
  private readonly scales = inject(PortraitScaleService);
  private readonly chatPrefs = inject(ChatPreferencesService);
  private readonly playback = inject(VisualNovelPlaybackService);
  private readonly balloonShapes = inject(BalloonShapeService);
  private readonly isCompact = inject(ViewportService).isCompact;
  private readonly theme = inject(ThemeService);
  private readonly castTold = inject(VnStageCastService);

  private readonly chatTab = this.playback.chatTab;
  private readonly messages = this.playback.messages;
  private readonly currentIndex = this.playback.currentIndex;
  private readonly currentMessage = this.playback.currentMessage;
  private readonly isTyping = this.playback.isTyping;
  private readonly currentIsDiceCommand = this.playback.currentIsDiceCommand;
  private readonly currentEmote = this.playback.currentEmote;

  constructor() {
    effect(() => this.castTold.tell(this.stageCharacters().map(({ name, url }) => ({ name, url }))));
    inject(DestroyRef).onDestroy(() => this.castTold.tell([]));
  }

  readonly speakerName = computed(() => {
    this.language.currentLang();
    return readableMessageName(this.currentMessage(), this.t);
  });

  /** The shape the balloon of the line being read is drawn in: the one picked for it, or the one its words are said in. */
  readonly balloonShape = computed(() =>
    balloonShapeFor(this.currentEmote().shape, this.playback.currentFullText(), this.balloonShapes.followsWords())
  );

  /**
   * The colour the body of the balloon of the line being read is filled with on this reader's shade of
   * page, empty for the shape's own.
   */
  readonly balloonGround = computed(() => {
    const message = this.currentMessage();
    if (!message) return '';
    this.objectChange.versionOf(message.identifier)();
    return bubbleGroundOf(message, this.theme.resolved() === 'dark');
  });

  /** The colour the words of that balloon are written in on a ground its line asked for, null for the shape's own. */
  readonly balloonInk = computed(() => inkOnGround(this.balloonGround()));

  /** The class the balloon comes up with. */
  readonly bubbleEnterClass = computed(() =>
    vnBubbleEnterClass(this.balloonShape(), this.currentEmote().bubbleAnimation, this.settings.reduceMotion())
  );

  /**
   * The class the window at the foot of the screen comes up with, which is no balloon: the way the shape
   * picked for the line by hand does, and plainly for one left to its words.
   */
  readonly windowEnterClass = computed(() => {
    const { shape, bubbleAnimation } = this.currentEmote();
    return vnBubbleEnterClass(shape === 'auto' ? 'normal' : shape, bubbleAnimation, this.settings.reduceMotion());
  });

  readonly bubbleAnimationClass = computed(() =>
    vnBubbleMotionClass(this.currentEmote().bubbleAnimation, this.settings.reduceMotion())
  );

  /**
   * The classes the speaker's portrait moves with for the line being read: the motion the line asks
   * for, or the hop where it asks for none and the reader has the hop on; none while motion is held
   * still. Moved from the start again for each line (see `portraitMotionCue`).
   */
  readonly portraitEmoteClass = computed(() => {
    if (this.settings.reduceMotion()) return '';
    const { portraitEmote, emotionMark } = this.currentEmote();
    return vnPortraitMotionClass(portraitMotionOf(portraitEmote, this.chatPrefs.portraitHop(), emotionMark));
  });

  /** The line the speaker's portrait moves for, so the same motion for the next line starts again. */
  readonly portraitMotionCue = computed(() => this.currentMessage()?.identifier ?? null);

  readonly emotionMark = computed(() => vnEmotionMarkLook(this.currentEmote().emotionMark));

  /**
   * The lines that burst out from behind the speaker at the sudden ！？ of the line being read, where the
   * speaker stands across the stage (% of its width): one for the line, made anew for the next so that
   * they burst again; none while motion is held still.
   */
  readonly focusBurst = computed<readonly { readonly key: string; readonly left: number }[]>(() => {
    const key = this.currentMessage()?.identifier;
    if (!key || this.settings.reduceMotion() || this.currentEmote().emotionMark !== 'shock') return [];
    const speaker = this.stageCharacters().find((chara) => chara.isActive);
    return [{ key, left: speaker?.left ?? 50 }];
  });

  readonly stageCharacters = computed<VnStageCharacter[]>(() => {
    this.objectChange.fileVersion();
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    this.language.currentLang();
    const messages = this.messages();
    const index = this.currentIndex();
    if (index < 0) return [];
    const window: VnStageSource[] = [];
    for (let i = Math.max(0, index - VN_STAGE_LOOKBACK); i <= index; i++) {
      const message = messages[i];
      window.push({
        name: readableMessageName(message, this.t),
        placedAt: message.placedAt,
        sendFrom: message.sendFrom ?? '',
        imageIdentifier: message.imageIdentifier ?? '',
        imagePos: message.imagePos,
        vnPortraitPos: message.vnPortraitPos,
        isSystemMessage: message.isSystemMessage,
        isDicebot: message.isDicebot,
        speaker: this.speakingPieceOf(message.sendFrom ?? ''),
        isDiceCommand: this.playback.isDiceCommandAt(i),
        emote: vnEmoteOf(message.vnEmote, readableMessageText(message, this.t)),
        pictureEffects: `${message.pictureEffects ?? ''}`,
      });
    }
    return buildVnStage(
      window,
      (imageIdentifier) => this.imageService.getEmptyOr(imageIdentifier).url,
      (source) => this.stageSlotOf(source),
      stageCutFor(this.stageResetAt(), messages[index].placedAt, this.playback.isLatest())
    );
  });

  /** When the portraits of the tab being read were last cleared, if they ever were. */
  private readonly stageResetAt = computed(() => {
    const tab = this.chatTab();
    if (!tab) return 0;
    this.objectChange.versionOf(tab.identifier)();
    return toStageResetAt(tab.vnPortraitResetAt);
  });

  /** A line of its own beats the character's novel-mode place, which beats where it stands in chat. */
  private stageSlotOf(source: VnStageSource): number {
    const linePosition = toPortraitSlot(source.vnPortraitPos);
    if (linePosition != null) return linePosition;
    const character = this.objectStore.get(source.sendFrom);
    if (character instanceof GameCharacter) {
      this.objectChange.versionOf(character.identifier)();
      const novelPosition = toPortraitSlot(character.vnPortraitPos);
      if (novelPosition != null) return novelPosition;
      const chatPosition = character.portraitPosition;
      if (chatPosition != null) return chatPosition;
    }
    return toPortraitSlot(source.imagePos) ?? 0;
  }

  /**
   * The piece a line was said as, followed so the stage changes as it is put out of sight, sent to
   * the graveyard or brought back; null for a line not said as a piece.
   */
  private speakingPieceOf(identifier: string): GameCharacter | null {
    if (identifier.length < 1) return null;
    const piece = this.objectStore.get(identifier);
    if (!(piece instanceof GameCharacter)) return null;
    this.objectChange.versionOf(piece.identifier)();
    return piece;
  }

  /**
   * The pieces on the stage that stand as their 3D models rather than as their pictures, by the
   * piece's identifier: those drawn as a model on the table whose model is held here in full.
   */
  readonly stageModels = computed<ReadonlyMap<string, GameCharacter>>(() => {
    this.objectChange.fileVersion();
    const modelled = new Map<string, GameCharacter>();
    for (const character of this.stageCharacters()) {
      const piece = this.objectStore.get(character.id);
      if (!(piece instanceof GameCharacter)) continue;
      this.objectChange.versionOf(piece.identifier)();
      const model = pieceModelOf(piece);
      if (model && this.modelStorage.get(model.identifier)?.isReady) modelled.set(character.id, piece);
    }
    return modelled;
  });

  /**
   * The effects the portraits on the stage are drawn with, by the piece's identifier: those the line
   * each stands for kept. One drawn with none is left out, and stands as it did before there were
   * effects.
   */
  readonly stageLooks = computed<ReadonlyMap<string, string>>(() => {
    const looks = new Map<string, string>();
    for (const character of this.stageCharacters()) {
      if (showsPictureLook(character.pictureEffects)) looks.set(character.id, character.pictureEffects);
    }
    return looks;
  });

  readonly activeStageCharacter = computed(
    () => this.stageCharacters().find((character) => character.isActive) ?? null
  );

  readonly diceCommand = computed(() => {
    if (!this.currentIsDiceCommand()) return null;
    this.language.currentLang();
    const message = this.currentMessage();
    if (!message) return null;
    return { name: readableMessageName(message, this.t) };
  });

  readonly systemSpeaker = computed(() => {
    const message = this.currentMessage();
    if (!message) return null;
    const visible = this.systemAvatar.isVisible();
    const speakerVisible = this.systemAvatar.isSpeakerVisible();
    if (message.isDicebot) {
      const roller = this.findDiceRoller(message);
      const rollerImageUrl = roller?.imageUrl ?? '';
      const speakerUrl = rollerImageUrl.length > 0 ? rollerImageUrl : this.playerImageUrl(message);
      const speaks = speakerVisible && speakerUrl.length > 0;
      return {
        kind: 'dice' as SystemAvatarKind,
        imageUrl: speaks ? speakerUrl : visible ? this.systemAvatar.diceUrl() : '',
        isSpeaker: speaks,
        speakerName: '',
        rollerName: roller?.name ?? '',
        rollerImageUrl,
      };
    }
    if (message.isSystemMessage || message.isSystem) {
      return {
        kind: 'system' as SystemAvatarKind,
        imageUrl: visible ? this.systemAvatar.systemUrl() : '',
        isSpeaker: false,
        speakerName: '',
        rollerName: '',
        rollerImageUrl: '',
      };
    }
    // What the game master says as themselves is addressed to the table rather than spoken in
    // the scene, so it is given the place the room's own notices get, under their own picture
    // rather than in a balloon over a portrait they are not standing behind.
    if (this.playback.currentSpeakerKind() === 'gameMaster' && this.currentEmote().kind === 'normal') {
      return {
        kind: 'system' as SystemAvatarKind,
        imageUrl: this.playerImageUrl(message),
        isSpeaker: true,
        speakerName: readableMessageName(message, this.t),
        rollerName: '',
        rollerImageUrl: '',
      };
    }
    return null;
  });

  private playerImageUrl(message: ChatMessage): string {
    this.objectChange.collectionOf('PeerCursor')();
    const userId = message.originFrom || message.from;
    if (!userId) return '';
    return PeerCursor.findByUserId(userId)?.image?.url ?? '';
  }

  private findDiceRoller(message: ChatMessage): { name: string; imageUrl: string } | null {
    this.objectChange.fileVersion();
    const matched = /^<(?:Secret-)?BCDice[：:](.+)>$/.exec(message.name ?? '');
    const messages = this.messages();
    const index = this.currentIndex();
    for (let i = index - 1; i >= Math.max(0, index - 5); i--) {
      const candidate = messages[i];
      if (!candidate) continue;
      if (candidate.timestamp === message.timestamp - 1 && candidate.from === (message.originFrom ?? '')) {
        return {
          name: matched?.[1] ?? candidate.name ?? '',
          imageUrl: this.imageService.getEmptyOr(candidate.imageIdentifier ?? '').url,
        };
      }
    }
    return matched ? { name: matched[1], imageUrl: '' } : null;
  }

  readonly narrationKind = computed(() => {
    if (!this.currentMessage() || this.systemSpeaker()) return null;
    const kind = this.currentEmote().kind;
    return kind === 'normal' ? null : kind;
  });

  readonly speechVisible = computed(
    () =>
      this.currentMessage() != null && !this.systemSpeaker() && !this.narrationKind() && !this.currentIsDiceCommand()
  );

  /**
   * Which of the three ways of showing a line this one is shown in.
   *
   * A balloon needs somebody to come from. A line whose speaker has no portrait on the stage -
   * said by a player as themselves, or left standing after the stage was cleared - would float
   * in the middle of the screen as a balloon with its tail pointing at nothing, so such a line
   * falls back to the window at the foot of the screen.
   */
  readonly speechLayout = computed<VnLayout | null>(() => {
    if (!this.speechVisible()) return null;
    const layout = this.settings.layout();
    if (layout === 'bubble' && !this.activeStageCharacter()) return 'adv';
    return layout;
  });

  /**
   * How tall each portrait stands on the stage, in dvh, by the piece's identifier: the usual height, as
   * large as this reader has all of them and this one stand, and as the character is kept at itself
   * for everyone in the room (see `portraitScaleOf`).
   */
  readonly portraitHeights = computed<ReadonlyMap<string, number>>(() => {
    const usual = PORTRAIT_HEIGHT[this.isCompact() ? 'compact' : 'regular'];
    const all = this.settings.portraitScale() / 100;
    return new Map(
      this.stageCharacters().map(({ id, name }) => {
        const piece = this.speakingPieceOf(id);
        const own = piece ? portraitScaleOf(piece.imageDataElement) : 1;
        const height = usual * all * (this.scales.scaleOf(name) / 100) * own;
        return [id, Math.round(Math.min(height, PORTRAIT_HEIGHT.most) * 100) / 100];
      })
    );
  });

  /**
   * Where the balloon of the line being read is drawn, over the speaker's portrait where the reader
   * has it (see `VisualNovelSettingsService.balloonPlace`); null where the line is in no balloon.
   */
  readonly bubbleAnchor = computed((): VnBalloonAnchor | null => {
    if (this.speechLayout() !== 'bubble') return null;
    const active = this.activeStageCharacter();
    if (!active) return null;
    const height = this.portraitHeights().get(active.id) ?? PORTRAIT_HEIGHT.regular;
    return vnBalloonAnchor(this.settings.balloonPlace(), active.left, height);
  });

  readonly bubbleTextSizeClass = computed(() => {
    switch (this.settings.textSize()) {
      case 'small':
        return 'text-[13px]/relaxed';
      case 'large':
        return 'text-[19px]/relaxed';
      default:
        return 'text-[15px]/relaxed';
    }
  });

  readonly narrationTextSizeClass = computed(() => {
    switch (this.settings.textSize()) {
      case 'small':
        return 'text-base/loose';
      case 'large':
        return 'text-2xl/loose';
      default:
        return 'text-lg/loose';
    }
  });

  readonly speakClass = computed(() => {
    if (this.settings.reduceMotion()) return '';
    return this.currentIndex() % 2 === 0 ? 'animate-vn-speak-a' : 'animate-vn-speak-b';
  });

  /**
   * Whether the line being read is one somebody leaves on.
   *
   * The portrait and the line fade away together once the words are all there. Waiting for the
   * typing to finish rather than starting on a timer means a long parting line is read in full
   * however long it takes to appear.
   */
  readonly isLeavingLine = computed(() => {
    if (this.settings.reduceMotion()) return false;
    return this.currentEmote().exited && !this.isTyping();
  });

  readonly portraitAnimationClass = computed(() => {
    if (this.settings.reduceMotion()) return '';
    switch (this.settings.portraitAnimation()) {
      case 'fade':
        return 'animate-vn-fade-in';
      case 'slide':
        return 'animate-vn-slide-in';
      case 'bounce':
        return 'animate-vn-bounce-in';
      default:
        return '';
    }
  });
}
