import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { getAuthorityPeerId } from '@axe/core/network/peer-context-source';
import { ImageFile } from '@axe/core/storage/image-file';
import { Attributes } from '@axe/core/sync/attributes';
import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import {
  CARD_FONT_COLOR,
  CARD_FONT_SIZE,
  cardFontColorOf,
  cardFontSizeOf,
  cardFrontShownTo,
  laidWordsElementOf,
} from '@axe/domain/card/card-front';
import { isKeptBy, keeperOfLocation } from '@axe/domain/card/hand-keeper';
import { handLocationOf, isHandLocation, isHandOf } from '@axe/domain/card/hand-location';
import { DataElement, DataElementType } from '@axe/domain/data/data-element';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { isTableWithheld } from '@axe/domain/peer/withheld-table';
import { OwnedTabletopObject } from '@axe/domain/tabletop/owned-tabletop-object';
import { moveToTopmost } from '@axe/domain/tabletop/tabletop-object-util';

export enum CardState {
  FRONT,
  BACK,
}

/**
 * Which side of a card a place lays the words over: the side this seat sees; the side the card lies
 * on, whatever this seat sees, for the table, which lays a card face down with its back up and draws
 * a front peeked at over it apart; or the front or the back whatever this seat sees, for a place that
 * shows one side alone.
 */
export type CardSideShown = 'seen' | 'laid' | 'front' | 'back';

@SyncObject('card')
export class Card extends OwnedTabletopObject {
  static readonly DEFAULT_FACE_FONT_SIZE = CARD_FONT_SIZE;
  static readonly DEFAULT_FACE_FONT_COLOR = CARD_FONT_COLOR;
  @SyncVar() isLock: boolean = false;
  @SyncVar() dispLockMark: boolean = true;

  @SyncVar() state: CardState = CardState.FRONT;
  @SyncVar() rotate: number = 0;
  @SyncVar() owner: string = '';
  @SyncVar() zindex: number = 0;
  @SyncVar() handOrder: number = 0;
  @SyncVar() cutInIdentifier: string = '';
  @SyncVar() targetIdentifier: string = '';
  @SyncVar() disclosureMode: string = '';
  @SyncVar() disclosureUserIds: string[] = [];

  @SyncVar() overViewWidth: number = 250;
  @SyncVar() overViewMaxHeight: number = 250;

  /** A card is drawn loose on the table only when it is not inside a card stack, or its stack is gone. */
  override get isVisibleOnTable(): boolean {
    return this.location.name === 'table' && this.isLoose;
  }

  /** Whether the card lies on its own rather than inside a card stack, or its stack is gone. */
  get isLoose(): boolean {
    return !this.parentIsAssigned || this.parentIsDestroyed;
  }

  /** The card's width on the table, in grid cells; 2 when the card has no size element. */
  get size(): number {
    return this.getCommonValue('size', 2);
  }
  /** Text drawn over the front face. Legacy cards without the element read as empty. */
  get faceText(): string {
    return this.commonNoteOf('text');
  }
  set faceText(value: string) {
    this.setCommonNote('text', value);
  }
  /**
   * Text written over the back, such as the kind of card it is, for telling cards apart while they
   * lie face down. It is no secret: everyone is handed it, whoever may see the front. Cards made
   * before there was such text, and cards never given any, read as empty and hold no element for it.
   */
  get backText(): string {
    return this.commonNoteOf('backtext');
  }
  set backText(value: string) {
    if (value.length < 1 && !this.getElement('backtext', this.commonDataElement)) return;
    this.setCommonNote('backtext', value);
  }
  /**
   * The words a place draws over the card for this seat. Over the side this seat sees, they are the
   * face text where it sees the front ({@link isVisible}) and the back text where it does not, so the
   * back text never lies over a front or its words. A place that shows the front alone, as it does
   * where this seat may read the front, draws the face text only where the front is open to this
   * seat as {@link isFrontOpenTo} answers, which it is to a seat that sees what is kept back
   * (`seesHidden`) whichever way the card lies, and nothing otherwise. A place that shows the back
   * alone, as it does where this seat may not look at the front there, draws the back text, which is
   * no secret. Over the side the card lies on, they are the face text while it lies face up and the
   * back text while it lies face down, as {@link laidImage} is the picture of that side.
   */
  wordsShownOn(side: CardSideShown = 'seen', seesHidden = false): string {
    const name = this.wordsElementOn(side, seesHidden);
    return name ? this.commonNoteOf(name) : '';
  }
  /** Whether the words {@link wordsShownOn} picks for a side are drawn with formatting rather than as typed. */
  wordsFormattedOn(side: CardSideShown = 'seen', seesHidden = false): boolean {
    const name = this.wordsElementOn(side, seesHidden);
    return name ? this.isNoteFormatted(name) : false;
  }
  /**
   * Whether the face text is drawn with formatting rather than as typed, kept on the element that
   * holds it, as an item of a sheet keeps its own (`DataElement.isFormatted`).
   */
  get faceTextFormatted(): boolean {
    return this.isNoteFormatted('text');
  }
  set faceTextFormatted(formatted: boolean) {
    this.setNoteFormatted('text', formatted);
  }
  /**
   * Whether the back text is drawn with formatting rather than as typed. A card that never had back
   * text reads as typed; asking for formatting on one adds the empty element for the words to be
   * written into, and asking for none adds nothing.
   */
  get backTextFormatted(): boolean {
    return this.isNoteFormatted('backtext');
  }
  set backTextFormatted(formatted: boolean) {
    this.setNoteFormatted('backtext', formatted);
  }
  /**
   * Font size of the face text, kept between 1 and 120 and rounded to a whole number.
   *
   * A value that is not a number reads and writes as the default size.
   */
  get faceFontSize(): number {
    return cardFontSizeOf(this.getCommonValue('fontsize', Card.DEFAULT_FACE_FONT_SIZE));
  }
  set faceFontSize(value: number) {
    this.setOrCreateCommonValue('fontsize', cardFontSizeOf(value));
  }
  /** Colour of the face text as `#rrggbb`; anything else reads and writes as the default colour. */
  get faceFontColor(): string {
    return cardFontColorOf(this.getCommonValue('fontcolor', Card.DEFAULT_FACE_FONT_COLOR));
  }
  set faceFontColor(value: string) {
    this.setOrCreateCommonValue('fontcolor', cardFontColorOf(value));
  }
  private commonNoteOf(name: string): string {
    const value = this.getElement(name, this.commonDataElement)?.value;
    return value == null ? '' : `${value}`;
  }
  /** The element the words a side shows are kept in, or null where the side shows none. */
  private wordsElementOn(side: CardSideShown, seesHidden: boolean): 'text' | 'backtext' | null {
    if (side === 'back') return 'backtext';
    if (side === 'laid') return laidWordsElementOf(this.isFront);
    if (side === 'front') return this.isFrontOpenTo(seesHidden) ? 'text' : null;
    return this.isVisible ? 'text' : 'backtext';
  }
  private isNoteFormatted(name: string): boolean {
    return this.getElement(name, this.commonDataElement)?.isFormatted ?? false;
  }
  private setNoteFormatted(name: string, formatted: boolean): void {
    if (!this.getElement(name, this.commonDataElement)) {
      if (!formatted) return;
      this.setCommonNote(name, '');
    }
    const element = this.getElement(name, this.commonDataElement);
    if (element) element.isFormatted = formatted;
  }
  private setCommonNote(name: string, value: string): void {
    this.setOrCreateCommonValue(name, value, { type: DataElementType.NOTE, currentValue: value });
    const element = this.commonDataElement?.getFirstElementByName(name);
    if (element && element.currentValue !== value) element.currentValue = value;
  }
  private setOrCreateCommonValue(name: string, value: string | number, attributes: Attributes = {}): void {
    const existing = this.commonDataElement?.getFirstElementByName(name);
    if (existing) {
      existing.value = value;
      return;
    }
    this.commonDataElement?.appendChild(DataElement.create(name, value, attributes, `${name}_${this.identifier}`));
  }
  set size(size: number) {
    this.setCommonValue('size', size);
  }
  /** The image on the card's front, or null when none is set or it is not in image storage. */
  get frontImage(): ImageFile | null {
    return this.getImageFile('front');
  }
  /** The image on the card's back, or null when none is set or it is not in image storage. */
  get backImage(): ImageFile | null {
    return this.getImageFile('back');
  }

  /**
   * The image of the side the card lies on, whoever looks: the front while it lies face up and the
   * back while it lies face down, as the table lays it, a front peeked at being drawn over it apart.
   */
  get laidImage(): ImageFile | null {
    return this.isFront ? this.frontImage : this.backImage;
  }

  /** The image this user sees: the front when the card is visible to them, the back otherwise. */
  override get imageFile(): ImageFile {
    return this.isVisible ? (this.frontImage ?? ImageFile.Empty) : (this.backImage ?? ImageFile.Empty);
  }

  /** Whether this user is peeking at the card, which is what owning a card means. */
  get isPeeking(): boolean {
    return this.isMine;
  }
  /** Whether the card lies face up for everyone. */
  get isFront(): boolean {
    return this.state === CardState.FRONT;
  }
  /** Whether the card is in this seat's own hand, not a character's; false before a room has been joined. */
  get isInMyHand(): boolean {
    return isHandOf(this.location.name, PeerCursor.myUserId);
  }
  /**
   * Whether the card is in a hand this user keeps, as `keeperOfHolder` answers: their own, or that of
   * a character they own. False before a room has been joined.
   */
  get isKeptByMe(): boolean {
    return isKeptBy(this.location.name, PeerCursor.myUserId);
  }
  /** Whether the card is in any hand, a seat's or a character's, rather than on the table. */
  get isInAnyHand(): boolean {
    return isHandLocation(this.location.name);
  }
  /**
   * Whether this user can see the card's front: it is face up, they are peeking, or it is in a hand
   * they keep.
   */
  get isVisible(): boolean {
    return this.isPeeking || this.isFront || this.isKeptByMe;
  }

  /**
   * Whether a seat may see and change the card's front: its picture, its name, its words and its
   * data. A seat that sees what is kept back always may. Any other may for a card lying on its own
   * that shows it the face and that no other seat is peeking at, and never for a card inside a stack,
   * whose fronts only the game master looks through, as `cardFrontShownTo` answers for a recording too.
   * The seat is this user unless another user id is given, as for a reader the game master looks at
   * the table as.
   */
  isFrontOpenTo(seesHidden: boolean, userId: string = PeerCursor.myUserId): boolean {
    if (seesHidden) return true;
    const shown = cardFrontShownTo({
      loose: this.isLoose,
      faceUp: this.isFront,
      owner: this.owner,
      keeper: keeperOfLocation(this.location.name),
    });
    return shown === 'everyone' || (userId.length > 0 && shown.includes(userId));
  }

  /**
   * Whether another seat, connected now, is peeking at the card. That makes the card theirs: nobody
   * else turns it over, peeks at it or takes it into a hand, the game master no more than anyone.
   */
  get isPeekedByAnother(): boolean {
    return !this.isPeeking && this.ownerIsOnline;
  }

  /**
   * Whether a room server keeps the front from this user: the card is face down to them, and its
   * front picture, name and text never came. Never with SkyWay, which hands every card over whole,
   * unless the table held here came from a room server so, or a recording's board shown in its place
   * does, as the one who recorded it saw it.
   */
  get isFaceWithheld(): boolean {
    if ((!getAuthorityPeerId() && !isTableWithheld() && !isNetworkIsolated()) || !this.imageDataElement) return false;
    return !this.getElement('front', this.imageDataElement);
  }

  /** Turns the card face up for everyone and ends any peek at it. */
  faceUp() {
    this.state = CardState.FRONT;
    this.owner = '';
  }

  /** Turns the card face down and ends any peek at it. */
  faceDown() {
    this.state = CardState.BACK;
    this.owner = '';
  }

  /**
   * Moves the card into a hand, a seat's by its user id or a character's (`characterHolderOf`), ending
   * any peek at it: face down so only the one keeping the hand sees its front, or face up, shown to
   * everyone, where the room shows hands. The facing and the move are one write, so a peer or a room
   * server is never handed the one without the other.
   *
   * The hand is sorted by `handOrder`, which defaults to now so the card joins the end of the hand.
   */
  toHand(holder: string, handOrder: number = Date.now(), faceUp = false) {
    this.owner = '';
    this.state = faceUp ? CardState.FRONT : CardState.BACK;
    this.handOrder = handOrder;
    this.setLocation(handLocationOf(holder));
  }

  /** Puts the card on the table face up, as when playing it from a hand. */
  playFaceUp() {
    this.setLocation('table');
    this.faceUp();
  }

  /** Puts the card on the table face down, as when playing it from a hand. */
  playFaceDown() {
    this.setLocation('table');
    this.faceDown();
  }

  /** Raises the card above every other card and card stack in the drawing order. */
  toTopmost() {
    moveToTopmost(this, ['card-stack']);
  }

  /**
   * Makes a face-up card from front and back image identifiers, with the default face font and no face text.
   *
   * Pass an identifier to give the card a fixed id; otherwise a new one is generated.
   */
  static create(name: string, fornt: string, back: string, size: number = 2, identifier?: string): Card {
    let object: Card;

    if (identifier) {
      object = new Card(identifier);
    } else {
      object = new Card();
    }
    object.createDataElements();

    object.commonDataElement!.appendChild(DataElement.create('name', name, {}, `name_${object.identifier}`));
    object.commonDataElement!.appendChild(DataElement.create('size', size, {}, `size_${object.identifier}`));
    object.commonDataElement!.appendChild(
      DataElement.create('fontsize', Card.DEFAULT_FACE_FONT_SIZE, {}, `fontsize_${object.identifier}`)
    );
    object.commonDataElement!.appendChild(
      DataElement.create('text', '', { type: DataElementType.NOTE, currentValue: '' }, `text_${object.identifier}`)
    );
    object.imageDataElement!.appendChild(
      DataElement.create('front', fornt, { type: 'image' }, `front_${object.identifier}`)
    );
    object.imageDataElement!.appendChild(
      DataElement.create('back', back, { type: 'image' }, `back_${object.identifier}`)
    );
    object.initialize();

    return object;
  }
}
