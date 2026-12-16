import { computed, inject } from '@angular/core';
import { SystemAvatarKind, SystemAvatarService } from '@axe/application/chat/system-avatar.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ImageFile } from '@axe/core/storage/image-file';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { SAID_HIDDEN_NAME } from '@axe/domain/character/hidden-name';
import { showsPictureLook } from '@axe/domain/character/picture-look-of';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { aimedTogetherIdentifiers } from '@axe/domain/chat/target-number';
import { TOGETHER_SEPARATOR } from '@axe/domain/dice/roll-target-suffix';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** What the speaker of a line is worked out from. */
export interface ChatLineSpeakerHost {
  /** The line, read as a signal. */
  message(): ChatMessage;
}

/** The picture drawn for one of the app's own lines or a dice bot's answer, and whose picture it is. */
export interface SystemAvatarImage {
  readonly kind: SystemAvatarKind;
  readonly url: string;
  /** Whether it is the picture of whoever the line answers or was said by, rather than the app's own. */
  readonly isSpeaker: boolean;
}

/**
 * Who said a line, as shown beside it: the name it is said under and the picture drawn for it, which
 * for the app's own lines and a dice bot's answers may be a picture standing in for one.
 *
 * Made where services can be injected, as the line's component makes its fields.
 */
export class ChatLineSpeaker {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly systemAvatar = inject(SystemAvatarService);
  private readonly language = inject(LanguageService);
  private readonly t = inject(TRANSLATE_FN);

  /** The line a dice result answers, once it has been found in the tab. */
  private rollSource: { dice: string; source: string } | null = null;

  constructor(private readonly host: ChatLineSpeakerHost) {}

  /** The picture the line was said with, or the empty picture. */
  readonly picture = computed(() => {
    const chatMessage = this.host.message();
    this.objectChange.versionOf(chatMessage.identifier)();
    this.objectChange.fileVersion();
    return chatMessage.image ?? ImageFile.Empty;
  });

  /**
   * The effects the speaker's picture showed as the line was said, which its icon is drawn with,
   * holding still; empty for a line that kept none, whose icon is drawn as it is.
   */
  readonly pictureEffects = computed(() => {
    const chatMessage = this.host.message();
    this.objectChange.versionOf(chatMessage.identifier)();
    const effects = `${chatMessage.pictureEffects ?? ''}`;
    return showsPictureLook(effects) ? effects : '';
  });

  /**
   * The picture drawn for one of the app's own lines, or for a dice bot's answer said without a
   * picture: the picture of whoever it answers where the reader asked for that and there is one, else
   * the app's own where the reader shows it; null for any other line.
   */
  readonly systemAvatarImage = computed<SystemAvatarImage | null>(() => {
    const chatMessage = this.host.message();
    const isSystem = chatMessage.isSystemMessage;
    if (!isSystem && !(chatMessage.isDicebot && !this.picture().url)) return null;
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
    const chatMessage = this.host.message();
    const character = this.rollSourceImageUrl();
    if (character.length > 0) return character;
    const own = this.picture().url;
    if (own.length > 0) return own;
    this.objectChange.collectionOf('PeerCursor')();
    const userId = chatMessage.originFrom || chatMessage.from;
    if (!userId) return '';
    return PeerCursor.findByUserId(userId)?.image?.url ?? '';
  });

  /**
   * The picture of the line a dice result answers.
   *
   * Until that line is found the whole tab is followed, since it may yet arrive. Once found only
   * that line is, so a tab that keeps growing does not send every dice row looking again.
   */
  private rollSourceImageUrl(): string {
    const chatMessage = this.host.message();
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

  /** The name the line is said under, as shown beside it. */
  readonly shownName = computed(() => {
    const message = this.host.message();
    this.objectChange.versionOf(message.identifier)();
    return this.displayName(message.name);
  });

  /** A speaker's name as shown, translated for a system line and redrawn when the language changes. */
  displayName(name: string): string {
    this.language.currentLang();
    if (!this.host.message().isSystemMessage) return this.withHiddenNameTold(name);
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
    const message = this.host.message();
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
  rolledAtTold(): string {
    const message = this.host.message();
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
}

/**
 * A short tag for who sent a line, shown beside the name.
 *
 * The first six characters of the sender's peer ID while they are connected, otherwise the user ID
 * itself, cut to six characters when it is longer than eight.
 */
export function shortSenderTag(from: string): string {
  if (!from) return '';
  const peerId = PeerCursor.findByUserId(from)?.peerId;
  if (peerId) return peerId.slice(0, 6);
  return from.length > 8 ? from.slice(0, 6) : from;
}
