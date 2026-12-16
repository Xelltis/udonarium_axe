import { computed, inject } from '@angular/core';
import { StampPackService } from '@axe/application/chat/stamp-pack.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { emojiAloneCount, LARGE_EMOJI_MAX } from '@axe/domain/chat/emoji-alone';
import { inlineStampsAlone, inlineStampSites } from '@axe/domain/chat/inline-stamp';
import { IMAGE_STAMP_PREFIX, isPictureStamp, stampOf } from '@axe/domain/chat/stamp-catalog';
import { vnBodyOf } from '@axe/domain/visual-novel/vn-emote';
import { roomStampViewSource, stampMarkup, stampViewOf } from '@axe/ui/components/stamp/stamp-view';
import { decorateChatStyleText, InlineStampMarkup } from '@axe/ui/text-decoration/decorate-chat-text';

/** How many lines have been drawn, for the seals in each to take filter ids no other drawing of the line has. */
let linesDrawn = 0;

/** What the body of a line is drawn from. */
export interface ChatLineBodyHost {
  /** The line, read as a signal. */
  message(): ChatMessage;
  /** Whether the line is drawn in the compact layout, where stamps are drawn smaller. */
  compact(): boolean;
  /** Whether the line is a secret, read through its version. */
  isSecret(): boolean;
  /** Whether the line is a whisper, read through its version. */
  isDirect(): boolean;
}

/**
 * What a line says, as drawn under the speaker's name: its words as HTML with the stamps put inside
 * them, the stamp it was sent with, and the pictures attached to it.
 *
 * Made where services can be injected, as the line's component makes its fields.
 */
export class ChatLineBody {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly imageStorage = inject(ImageStorage);
  private readonly stampPacks = inject(StampPackService);
  private readonly language = inject(LanguageService);
  private readonly t = inject(TRANSLATE_FN);
  /** This drawing of a line, apart from any other drawing of the same line in another window. */
  private readonly drawing = ++linesDrawn;

  constructor(private readonly host: ChatLineBodyHost) {}

  /**
   * The stamp the line was sent with, drawn large under what was said with it; null for a line of
   * words, and for a picture from the room that is not here, whose line is shown as its words, the
   * stand-in for the stamp among them.
   */
  readonly sentStamp = computed(() => {
    const message = this.host.message();
    this.objectChange.versionOf(message.identifier)();
    const stampId = message.sentStamp;
    const ref = stampOf(stampId);
    if (ref?.kind === 'image') {
      this.objectChange.fileVersion();
      if (!this.imageStorage.get(ref.imageIdentifier)?.url) return null;
    }
    return stampId;
  });

  /** The pictures attached to the line that are here. */
  private readonly attachmentImageFiles = computed(() => {
    const chatMessage = this.host.message();
    this.objectChange.versionOf(chatMessage.identifier)();
    this.objectChange.fileVersion();
    return chatMessage.attachmentImageIdentifierList
      .map((identifier) => this.imageStorage.get(identifier))
      .filter((image): image is ImageFile => image != null);
  });

  /** The pictures attached to the line, less those drawn as its stamps, under it or inside it. */
  readonly shownAttachments = computed(() => {
    const stamps = [this.sentStamp(), ...inlineStampSites(this.host.message().text ?? '').map((site) => site.id)];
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
  stampLineSize(stampId: string, compact: boolean): number {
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
  readonly emojiLineSize = computed<number | null>(() => {
    const message = this.host.message();
    this.objectChange.versionOf(message.identifier)();
    if (this.host.isSecret() || this.host.isDirect() || message.isSystem || message.isSystemMessage) return null;
    if (message.attachmentImageIdentifierList.length > 0) return null;
    const count = emojiAloneCount(vnBodyOf(message.vnEmote, message.text ?? ''));
    if (count === null || count > LARGE_EMOJI_MAX) return null;
    return this.ownStampLineSize(this.host.compact());
  });

  /**
   * What the line says as HTML: what was said with its stamp where it was sent with one, else its
   * words. Worked out again only as the line, the language or the pictures of its stamps change.
   */
  readonly html = computed(() => {
    const message = this.host.message();
    this.objectChange.versionOf(message.identifier)();
    return this.escapeHtmlAndRuby(this.sentStamp() ? message.saidWithStamp : message.text);
  });

  /**
   * The line's body as HTML, with markup escaped and ruby and the chat's text decorations applied.
   *
   * Any novel-mode staging suffix is left out, a system line is translated first, and the result is
   * recomputed when the language or the message changes.
   */
  escapeHtmlAndRuby(text: string): string {
    this.language.currentLang();
    const message = this.host.message();
    this.objectChange.versionOf(message.identifier)();
    const decoded = decodeI18nMessage(text, this.t);
    const body = vnBodyOf(message.vnEmote, decoded);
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
      const box = alone ? this.stampLineSize(stampId, this.host.compact()) : 'inline';
      return view ? stampMarkup(stampId, view, box, `${this.drawing}-${drawn++}`) : null;
    };
  }
}
