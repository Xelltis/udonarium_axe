import { getPeerContext } from '@axe/core/network/peer-context-source';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { Attributes } from '@axe/core/sync/attributes';
import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectSerializer, SavedAttributes } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  appendChatMessageEdit,
  type ChatMessageVersion,
  chatMessageVersions,
  hasChatMessageEdits,
} from '@axe/domain/chat/chat-message-history';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { OUT_OF_STORY_TAG } from '@axe/domain/chat/constants';
import { stampOf } from '@axe/domain/chat/stamp-catalog';
import { saidWithStamp } from '@axe/domain/chat/stamp-line';
import { presentedTotalOf } from '@axe/domain/chat/target-number';
import { recipientsOf, whisperName, writeRecipients } from '@axe/domain/chat/whisper-recipients';
import { type DiceRollDetail, parseDiceRollDetail } from '@axe/domain/dice/dice-roll-detail';
import { vnBodyOf } from '@axe/domain/visual-novel/vn-emote';
import { VN_PORTRAIT_POS_UNSET } from '@axe/domain/visual-novel/vn-portrait-position';

/** Whether an attribute holds a moment, as opposed to being unset; an empty one is not read as 0. */
function isPositiveTime(value: unknown): boolean {
  const time = Number(value);
  return Number.isFinite(time) && time > 0;
}

export interface ChatMessageTargetContext {
  text: string;
  object: GameCharacter | null;
  /**
   * The names of everyone a line is aimed at all at once, as `t:範囲` aims it, who share the one roll
   * made for it; none for a line aimed at each target in turn, or at nobody.
   */
  together?: readonly string[];
  /**
   * For a line aimed at them all at once that comes to a different roll for some of them, as their
   * own numbers fill it in: the line as filled in for each, rolled for each with the dice thrown once
   * for them all, and answered on a line of its own. None where the line rolls alike for all.
   */
  alike?: readonly { text: string; object: GameCharacter }[];
}

export interface ChatMessageContext {
  identifier?: string;
  tabIdentifier?: string;
  originFrom?: string;
  from?: string;
  to?: string;
  name?: string;
  text?: string;
  timestamp?: number;
  tag?: string;
  dicebot?: string;
  imageIdentifier?: string;
  attachmentImageIdentifiers?: string;
  stampAttachments?: string;

  imagePos?: number;
  messColor?: string;
  messBubbleLight?: string;
  messBubbleDark?: string;
  sendFrom?: string;
  replyTo?: string;
  quoteOf?: string;
  vnEmote?: string;
  senderRole?: string;
  stamp?: string;
  diceLook?: string;
  diceImageIdentifier?: string;
  answersTargetNumber?: string;
  aimedTogether?: string;
  rolledAt?: string;
  mastersWords?: string;
  via?: string;
  offer?: string;
  pictureEffects?: string;
}

@SyncObject('chat')
export class ChatMessage extends ObjectNode implements ChatMessageContext {
  @SyncVar() originFrom: string;
  @SyncVar() from: string;
  @SyncVar() to: string;
  @SyncVar() name: string;
  @SyncVar() tag: string;
  @SyncVar() dicebot: string;
  @SyncVar() imageIdentifier: string;
  @SyncVar() attachmentImageIdentifiers: string = '';
  /**
   * Which of the attachments are there only for a stamp inside the line to show, as a json array:
   * those of the room's pictures that no one attached by hand as well. Kept for a line holding such
   * a stamp, and left without an initialiser so that no other line carries it; a line said by a
   * version that did not keep it reads back an empty string, see {@link stampAttachmentList}.
   */
  @SyncVar() stampAttachments: string;
  @SyncVar() imagePos: number;
  @SyncVar() vnPortraitPos: number = VN_PORTRAIT_POS_UNSET;
  /**
   * How novel mode is asked to stage this line, read by `vnEmoteOf`.
   *
   * Deliberately left without an initialiser: class fields are assigned rather than defined
   * here, so giving one would write the attribute onto every message ever said, novel mode or
   * not. Unset reads back as an empty string, which is what an absent staging means anyway.
   */
  @SyncVar() vnEmote: string;
  /**
   * The stamp the line was sent with, by identifier, drawn large under whatever was said with it. The
   * last line of the words stands in for it wherever it cannot be drawn: a version that does not know
   * it, a log, a video.
   *
   * Left without an initialiser, as `vnEmote` is: only a line sent as a stamp writes it.
   */
  @SyncVar() stamp: string;
  /**
   * What the person speaking was when they said it.
   *
   * A role is worn now and taken off later, and the cursor that carried it is built afresh on
   * every connection, so neither can answer for a line already said. Recorded here so that a
   * reading of the log settles what it is once and keeps that answer.
   *
   * Left without an initialiser, as `vnEmote` is: a line from a room that never wrote one has
   * nothing to say about its speaker, and reads back empty.
   */
  @SyncVar() senderRole: string;
  /**
   * `'1'` where the line was said with a number to beat filled in for its `{目標値}`: a roll made to
   * beat what somebody else rolled, as a resistance is, which is nobody else's number to beat.
   *
   * Left without an initialiser, as `vnEmote` is: only such a line writes it, and a line of a room
   * or a version that never wrote one reads back empty, which is no such line.
   */
  @SyncVar() answersTargetNumber: string;
  /**
   * The identifiers of the pieces the line was aimed at all at once, as `t:範囲` aims it, written as a
   * JSON list: whoever its one answer was rolled at, however many names its brackets could hold.
   *
   * Left without an initialiser, as `answersTargetNumber` is: a line aimed at each target in turn,
   * or at nobody, and a line of a room or a version that never wrote one, read back empty.
   */
  @SyncVar() aimedTogether: string;
  /**
   * The identifier of the piece a dice bot's answer was rolled at, for a line aimed at each target in
   * turn: whose number to beat it is, whatever name its brackets show, as a hidden name shows only
   * the label for one.
   *
   * Left without an initialiser, as `aimedTogether` is: an answer rolled at nobody, or at everyone at
   * once, and one of a room or a version that never wrote one, read back empty and read by its name.
   */
  @SyncVar() rolledAt: string;
  /**
   * Set on a line a game master wrote for whoever sets it off to say, as a switch's line is, so that
   * a number to beat it writes out is taken as the master's, whoever pressed it. Taken off once the
   * line is written over to another number to beat, or none.
   *
   * Left without an initialiser, as `rolledAt` is: any other line, and one of a room or a version
   * that never wrote it, reads back empty.
   */
  @SyncVar() mastersWords: string;
  /**
   * What sent the line on the speaker's behalf: `ai` for an AI linked to the speaker's seat, else
   * nothing. Left without an initialiser, as `mastersWords` is: any other line, and one of a room or
   * a version that never wrote it, reads back empty.
   */
  @SyncVar() via: string;
  /**
   * A setting of the speaker's own handed round with the line for the others to take, as
   * `writeChatOffer` writes it; the words say what it is wherever it cannot be taken. Left without an
   * initialiser, as `via` is: only a line handing a setting round writes it, and every other line,
   * and one of a room or a version that never wrote it, reads back empty.
   */
  @SyncVar() offer: string;
  /**
   * The effects the speaker's picture showed as the line was said, as `pictureLookOf` read them off
   * the piece: a copy, so the line's icon and portrait go on showing them however the piece is
   * changed afterwards. Read it through `readPictureEffects`. Left without an initialiser, as `offer`
   * is: only a line said as a piece showing effects writes it, and every other line, and one of a
   * room or a version that never wrote it, reads back empty, its picture drawn as it is.
   */
  @SyncVar() pictureEffects: string;
  @SyncVar() messColor: string;
  /** The bubble the sender asked for on each theme. Empty is worked out from the colour. */
  @SyncVar() messBubbleLight: string = '';
  @SyncVar() messBubbleDark: string = '';
  @SyncVar() sendFrom: string;
  /**
   * How the one who said it wants their dice to look, as `encodeDiceLook` writes it; read with
   * `decodeDiceLook`. A dice bot's answer carries the look of the line it answers.
   *
   * Left without an initialiser, as `vnEmote` is: most lines say nothing of dice, and a line from
   * before looks were offered reads back empty, which is the plain look.
   */
  @SyncVar() diceLook: string;
  /**
   * The picture the dice of the line wear, by the identifier the room's images know it by; read
   * with the look as `decodeDiceLook(diceLook, diceImageIdentifier)`.
   *
   * Kept apart from the look, under a name ending in ImageIdentifier, so that saving the room keeps
   * the picture as it keeps any other a line or a piece points at. Left without an initialiser, as
   * `diceLook` is.
   */
  @SyncVar() diceImageIdentifier: string;
  @SyncVar() replyTo: string = '';
  @SyncVar() quoteOf: string = '';
  @SyncVar() fixd: boolean = false;
  /**
   * What the line said before each edit, and when the edit came, as `appendChatMessageEdit` writes
   * it; read with `versions`.
   *
   * Kept on the line so that it travels and is saved with it. Left without an initialiser, as
   * `vnEmote` is: most lines are never edited, and a line edited before this was kept has none.
   */
  @SyncVar() editHistory: string;
  @SyncVar() disclosedAt: number;
  /**
   * Set by a room server on a line whose dice it rolled itself, so nobody could have changed them;
   * read with `isServerRoll`. Left without an initialiser: no line a client writes carries it, and
   * the server takes it off any that does.
   */
  @SyncVar() serverRoll: boolean | string;
  /**
   * Set by a room server on a line it wrote from what a seat said in the voice call: the peer id of
   * that seat; read with `isTranscribed`. Left without an initialiser: no line a client writes carries
   * it, and the server takes it off any that does.
   */
  @SyncVar() transcription: string;
  /**
   * When the one who said the line made it an after-the-fact whisper (あとから秘話), in epoch
   * milliseconds; read with `isAfterWhisper`.
   *
   * Such a line becomes a whisper like any other: addressed and named as one, so from then on it
   * reaches the one it is whispered to and its speaker alone, in older versions of the tool too.
   * This only remembers that it was said to everyone first, so that it can be put back. Left without
   * an initialiser, as `vnEmote` is: most lines never become one.
   */
  @SyncVar() afterWhisperAt: number;
  /**
   * Who the line was addressed to before it became an after-the-fact whisper, put back by
   * `undoAfterWhisper`. Empty for everyone.
   */
  @SyncVar() afterWhisperTo: string;
  /** The name the line was said under before it became an after-the-fact whisper, put back by `undoAfterWhisper`. */
  @SyncVar() afterWhisperName: string;
  /**
   * When the one who said the line deleted it, in epoch milliseconds; read with `isPseudoDeleted`.
   *
   * The deletion is a pseudo-deletion (疑似削除): the line is gone from everybody's chat as though
   * it had never been said, its speaker's included, but it is still in the room, saved with the room
   * and written into the log, which can be asked to leave it out. There is no putting it back. Left
   * without an initialiser, as `vnEmote` is.
   */
  @SyncVar() pseudoDeletedAt: number;
  /**
   * When the line was marked to be found again, in epoch milliseconds; read with `isBookmarked`.
   * Left without an initialiser, as `vnEmote` is.
   */
  @SyncVar() bookmarkedAt: number;
  /**
   * The name the room gave the mark, empty for one named after the line itself. It outlasts the
   * mark, so a mark taken off by mistake comes back under the same name.
   */
  @SyncVar() bookmarkTitle: string;

  targetInfo: ChatMessageTargetContext[];

  /**
   * The identifier of the tab the line sits in, read from its parent. Empty for a line in no tab.
   */
  get tabIdentifier(): string {
    return this.parent?.identifier ?? '';
  }
  /** What the line says, kept as the node's value. */
  get text(): string {
    return this.value as string;
  }
  set text(text: string) {
    this.value = text;
  }

  /**
   * When the line was said, in epoch milliseconds, from its `timestamp` attribute. 0 when unset,
   * and 1 when it is not a number.
   */
  get timestamp(): number {
    const timestamp = this.getAttribute('timestamp');
    const num = timestamp ? +timestamp : 0;
    return Number.isNaN(num) ? 1 : num;
  }
  private _to!: string;
  private _sendTo: string[] = [];
  /**
   * The user ids a direct line is addressed to, split out of `to`. Empty for a line said to
   * everyone. Cached until `to` changes.
   */
  get sendTo(): string[] {
    if (this._to !== this.to) {
      this._to = this.to;
      this._sendTo = recipientsOf(this.to);
    }
    return this._sendTo;
  }
  private _tag!: string;
  private _tags: string[] = [];
  /**
   * The line's tags split out of `tag`, such as its dice bot, `system` or `secret`. Cached until
   * `tag` changes.
   */
  get tags(): string[] {
    if (this._tag !== this.tag) {
      this._tag = this.tag;
      this._tags = this.tag != null && this.tag.trim().length > 0 ? this.tag.trim().split(/\s+/) : [];
    }
    return this._tags;
  }
  /** The portrait shown beside the line, or null when that picture is not in storage. */
  get image(): ImageFile | null {
    return ImageStorage.instance.get(this.imageIdentifier);
  }
  /**
   * The line this one replies to, or null when it replies to none or that line is not in the store.
   */
  get replyToMessage(): ChatMessage | null {
    if (!this.replyTo) return null;
    const target = ObjectStore.instance.get<ChatMessage>(this.replyTo);
    return target instanceof ChatMessage ? target : null;
  }
  /** The line this one quotes, or null when it quotes none or that line is not in the store. */
  get quoteOfMessage(): ChatMessage | null {
    if (!this.quoteOf) return null;
    const target = ObjectStore.instance.get<ChatMessage>(this.quoteOf);
    return target instanceof ChatMessage ? target : null;
  }
  /**
   * The pictures attached only for the stamps inside the line to show, as {@link stampAttachments}
   * keeps them; null for a line that keeps no such record, whose stamps' pictures are to be told by
   * the stamps in its text.
   */
  get stampAttachmentList(): string[] | null {
    const raw = `${this.stampAttachments ?? ''}`.trim();
    if (!raw.startsWith('[')) return null;
    try {
      const kept = JSON.parse(raw) as unknown;
      return Array.isArray(kept) ? kept.filter((picture): picture is string => typeof picture === 'string') : null;
    } catch {
      return null;
    }
  }

  /**
   * The identifiers of the pictures attached to the line.
   *
   * They are stored as a json array or, in the older form, one to a line. Blank entries are
   * dropped, and an array that cannot be read gives none.
   */
  get attachmentImageIdentifierList(): string[] {
    const rawValue = String(this.attachmentImageIdentifiers ?? '').trim();
    if (rawValue.startsWith('[')) {
      try {
        const identifiers = JSON.parse(rawValue) as unknown;
        if (Array.isArray(identifiers)) {
          return identifiers
            .map((identifier) => String(identifier).trim())
            .filter((identifier) => identifier.length > 0);
        }
      } catch {
        return [];
      }
    }
    return rawValue
      .split(/\n+/)
      .map((identifier) => identifier.trim())
      .filter((identifier) => identifier.length > 0);
  }
  /** The attached pictures that are in storage, in order; any not received yet are left out. */
  get attachmentImages(): ImageFile[] {
    return this.attachmentImageIdentifierList
      .map((identifier) => ImageStorage.instance.get(identifier))
      .filter((image): image is ImageFile => image != null);
  }
  /**
   * Where the line falls in the log, in epoch milliseconds: when it was shown to the table, for a
   * kept-back line disclosed later, and otherwise when it was said.
   */
  get placedAt(): number {
    const disclosedAt = Number(this.disclosedAt);
    return Number.isFinite(disclosedAt) && disclosedAt > 0 ? disclosedAt : this.timestamp;
  }
  /**
   * The line's sort key among its tab's lines: its placed time plus a fraction, so lines keep log
   * order and two placed at the same moment still sort apart. The fraction is drawn at random as the
   * line joins its tab, unless it is put (see {@link placeWithinMoment}).
   */
  override get index(): number {
    return this.indexFraction + this.placedAt;
  }

  /**
   * Puts the line at a fraction of its moment of its own, rather than the one it drew at random on
   * joining its tab, to order it among the lines placed at the same moment: the answers a line is
   * given one per target, say, in the targets' order. The tab sorts its lines again.
   */
  placeWithinMoment(fraction: number): void {
    this.indexFraction = fraction;
  }

  // The reply and the quotation hold the identifier of the message they refer to as text.
  // The base class does not write that identifier out, so every save and load would mint a
  // new one and break the reference. This class writes it out and reads it back as an
  // attribute, so the relationship survives.
  /**
   * Writes the line out with its identifier as an attribute, so replies and quotations that refer
   * to it still find it after a save and a load.
   */
  override toAttributes(): Attributes {
    const attrs: Attributes = { ...ObjectSerializer.toAttributes(this.attributes as Attributes) };
    attrs['identifier'] = this.identifier;
    return attrs;
  }

  /**
   * Reads the line back, taking a saved identifier as its own rather than leaving it among the
   * attributes.
   */
  override parseAttributes(attributes: SavedAttributes): void {
    ObjectSerializer.parseAttributes(this.attributes, attributes);
    const persistedId = this.attributes['identifier'];
    if (typeof persistedId === 'string' && persistedId.length > 0) {
      this.takeIdentifier(persistedId);
      delete (this.attributes as Record<string, unknown>)['identifier'];
    }
  }
  /** Whether the line is addressed to particular users rather than said to everyone. */
  get isDirect(): boolean {
    return this.sendTo.length > 0;
  }
  /**
   * Whether the local user sent the line, or is the one whose line it answers, as a dice result
   * does.
   */
  get isSendFromSelf(): boolean {
    return this.isSentBy(getPeerContext().userId);
  }
  /** Whether the user sent the line, or is the one whose line it answers, as a dice result does. */
  isSentBy(userId: string): boolean {
    return this.from === userId || this.originFrom === userId;
  }
  /** Whether the line concerns the local user: addressed to them, or sent by them. */
  get isRelatedToMe(): boolean {
    return this.isRelatedTo(getPeerContext().userId);
  }
  /** Whether the line concerns the user: addressed to them, or sent by them. */
  isRelatedTo(userId: string): boolean {
    return this.sendTo.includes(userId) || this.isSentBy(userId);
  }
  /**
   * Whether the local user may see the line: anything said to everyone, or a direct line that
   * concerns them.
   */
  get isDisplayable(): boolean {
    return this.isDirect ? this.isRelatedToMe : true;
  }
  /**
   * Whether the user may see the line: anything said to everyone, or a direct line that concerns
   * them.
   */
  isDisplayableTo(userId: string): boolean {
    return this.isDirect ? this.isRelatedTo(userId) : true;
  }
  /**
   * Whether the tool put the line out rather than someone typing it, as with dice results. Told by
   * its `system` tag.
   */
  get isSystem(): boolean {
    return this.tags.includes('system');
  }
  /** Whether an AI linked to the speaker's seat sent the line. */
  get isByAi(): boolean {
    return `${this.via ?? ''}` === 'ai';
  }
  /** Whether the line is a dice bot's answer to a roll. */
  get isDicebot(): boolean {
    return this.isSystem && this.from === 'System-BCDice';
  }

  /** Whether a room server rolled the line's dice, read the same from a saved room, where it is text. */
  get isServerRoll(): boolean {
    return this.serverRoll === true || this.serverRoll === 'true';
  }

  /** Whether a room server wrote the line from what a seat said in the voice call. */
  get isTranscribed(): boolean {
    return typeof this.transcription === 'string' && this.transcription.length > 0;
  }

  /** What was rolled and whether it succeeded. Anything rolled before this was recorded has neither. */
  get rollDetail(): DiceRollDetail | null {
    return parseDiceRollDetail(this.dicebot);
  }
  /**
   * Whether the line is kept back as secret, as a secret roll and its result are, until it is
   * disclosed.
   */
  get isSecret(): boolean {
    return this.tags.includes('secret');
  }

  /**
   * Every wording the line has had, oldest first, each from when it began to say it, the last being
   * what it says now; empty for a line with no earlier wordings kept. Read without any staging, as
   * the line is shown.
   */
  get versions(): ChatMessageVersion[] {
    return chatMessageVersions(this.editHistory, vnBodyOf(this.vnEmote, this.text ?? ''));
  }

  /**
   * Edits the line to say `text`, keeping what it said before in its history and marking it as
   * edited. `staging` is how novel mode is to stage it, kept beside the words as given, an empty one
   * taking any staging away. Nothing changes when the words and their staging are as they were.
   */
  edit(text: string, staging: string, at: number): void {
    const before = vnBodyOf(this.vnEmote, this.text ?? '');
    const stagedBefore = this.vnEmote ?? '';
    if (this.text === text && stagedBefore === staging) return;
    if (before !== text) {
      // A line edited before histories were kept starts its history part way through.
      const editedBeforeKept = !!this.fixd && !hasChatMessageEdits(this.editHistory);
      this.editHistory = appendChatMessageEdit(this.editHistory, before, at, {
        saidAt: this.timestamp,
        editedBeforeKept,
      });
    }
    this.text = text;
    if (stagedBefore !== staging) this.vnEmote = staging;
    this.fixd = true;
    if (`${this.mastersWords ?? ''}`.length > 0 && presentedTotalOf(before) !== presentedTotalOf(text)) {
      this.mastersWords = '';
    }
  }

  /** Whether the one who said the line made it an after-the-fact whisper. */
  get isAfterWhisper(): boolean {
    return isPositiveTime(this.afterWhisperAt);
  }

  /**
   * Makes the line a whisper to the users given, named as a whisper is, `speaker > listener`; or
   * whispers it to them instead of whoever it was whispered to afterwards before. Who it was said to
   * in the first place, and under what name, are kept for `undoAfterWhisper`. Nothing changes
   * without anyone to whisper to.
   */
  makeAfterWhisper(to: readonly string[], toNames: readonly string[], at: number): void {
    const recipients = writeRecipients(to);
    if (!recipients) return;
    if (!this.isAfterWhisper) {
      this.afterWhisperTo = this.to ?? '';
      this.afterWhisperName = this.name ?? '';
      this.afterWhisperAt = at;
    }
    this.to = recipients;
    this.name = whisperName(
      String(this.afterWhisperName ?? ''),
      toNames.filter((name) => name.length > 0)
    );
  }

  /** Puts an after-the-fact whisper back where it was, said again to whoever it was said to before. */
  undoAfterWhisper(): void {
    if (!this.isAfterWhisper) return;
    this.to = String(this.afterWhisperTo ?? '');
    this.name = String(this.afterWhisperName ?? '');
    this.removeAttribute('afterWhisperTo');
    this.removeAttribute('afterWhisperName');
    this.removeAttribute('afterWhisperAt');
  }

  /** Whether the one who said the line deleted it, leaving it to the log alone. */
  get isPseudoDeleted(): boolean {
    return isPositiveTime(this.pseudoDeletedAt);
  }

  /** Deletes the line from the chat, leaving it in the log. A line deleted already keeps the moment it first was. */
  pseudoDelete(at: number): void {
    if (this.isPseudoDeleted) return;
    this.pseudoDeletedAt = at;
  }

  /** Whether the local user is shown the line in chat: one they may see, and that was not deleted. */
  get isShownInChat(): boolean {
    return this.isDisplayable && !this.isPseudoDeleted;
  }

  /** Whether the line is marked for the room to find again. */
  get isBookmarked(): boolean {
    return isPositiveTime(this.bookmarkedAt);
  }

  /** The name the room gave the mark on the line, or empty where the line names it. */
  get bookmarkName(): string {
    return String(this.bookmarkTitle ?? '').trim();
  }

  /** Marks the line for the room to find again. A line already marked keeps the moment it was first marked. */
  bookmark(at: number): void {
    if (this.isBookmarked) return;
    this.bookmarkedAt = at;
  }

  /** Takes the mark off the line, keeping the name it was given. */
  unbookmark(): void {
    if (!this.isBookmarked) return;
    this.removeAttribute('bookmarkedAt');
  }

  /** Names the mark on the line; an empty name goes back to naming it after the line. */
  renameBookmark(title: string): void {
    const next = title.trim();
    if (next === this.bookmarkName) return;
    if (next.length > 0) this.bookmarkTitle = next;
    else this.removeAttribute('bookmarkTitle');
  }

  /** The room's tab list, looked up in the object store. */
  get chatTabList(): ChatTabList {
    return ObjectStore.instance.get<ChatTabList>('ChatTabList')!;
  }

  /**
   * Whether the line is a notice from the tool addressed to one reader alone, which is not styled
   * as a direct or secret line.
   */
  get isSystemToPL(): boolean {
    return this.tags.includes('to-pl-system-message');
  }
  /**
   * Whether the line is a notice from the tool rather than something said. Such a line cannot be
   * edited.
   */
  get isSystemMessage(): boolean {
    return this.from === 'System' || (this.tag ?? '').includes('system-message');
  }
  /** Whether novel mode should pass this line over rather than have it read out. */
  get isOutOfStory(): boolean {
    return this.tags.includes(OUT_OF_STORY_TAG);
  }

  /**
   * Whether the local user may edit the line: they sent it, and it is not a notice from the tool.
   */
  get changeable(): boolean {
    return this.isChangeableBy(getPeerContext().userId);
  }
  /**
   * Whether the user may edit the line: they sent it, and it is not a notice from the tool. A dice
   * result is sent by the dice bot, so nobody may.
   */
  isChangeableBy(userId: string): boolean {
    if (this.isSystemMessage) return false;
    return userId === this.from;
  }

  /**
   * The stamp the line was sent as, where this version knows it, to draw in place of the words;
   * null for a line of words, and for a stamp from a newer version, whose stand-in words are shown.
   */
  get sentStamp(): string | null {
    const stamp = `${this.stamp ?? ''}`.trim();
    return stampOf(stamp) ? stamp : null;
  }

  /**
   * What was said with the stamp the line was sent with, drawn above it, without the words standing
   * in for the stamp; empty for a stamp sent on its own, and for a line with no stamp to draw.
   */
  get saidWithStamp(): string {
    return this.sentStamp ? saidWithStamp(this.text) : '';
  }
}
