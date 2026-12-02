import { getPeerContext, getPeerContexts } from '@axe/core/network/peer-context-source';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { clamp, clamp01 } from '@axe/core/util/clamp';
import { DataElement, DataElementType } from '@axe/domain/data/data-element';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { appendPieceDataElements } from '@axe/domain/tabletop/piece-data-elements';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';

const TEXT_COLOR = /^#[0-9a-f]{6}$/i;

@SyncObject('table-mask')
export class GameTableMask extends TabletopObject {
  static readonly DEFAULT_TEXT_SIZE = 24;
  static readonly DEFAULT_TEXT_COLOR = '#ffffff';
  @SyncVar() isLock: boolean = false;
  @SyncVar() dispLockMark: boolean = true;

  @SyncVar() owner: string = '';
  @SyncVar() scratchingGrids: string = '';
  @SyncVar() scratchedGrids: string = '';
  //  @SyncVar() isScratchPreviewOnGMMode = false;
  @SyncVar() isPreview = false;

  /**
   * How many grid cells wide the mask is, kept in its common data. Setting it does nothing on a mask
   * without a width element.
   */
  get width(): number {
    return this.getCommonValue('width', 1);
  }
  set width(width: number) {
    this.setCommonValue('width', width);
  }
  /**
   * How many grid cells tall the mask is, kept in its common data. Setting it does nothing on a mask
   * without a height element.
   */
  get height(): number {
    return this.getCommonValue('height', 1);
  }
  set height(height: number) {
    this.setCommonValue('height', height);
  }

  /**
   * The identifier of the mask's own picture, empty for none. Setting it does nothing on a mask
   * without the element.
   */
  get imageIdentifier(): string {
    const element = this.imageDataElement?.getFirstElementByName('imageIdentifier');
    return element ? `${element.value}`.trim() : '';
  }
  set imageIdentifier(identifier: string) {
    const element = this.imageDataElement?.getFirstElementByName('imageIdentifier');
    if (element) element.value = identifier;
  }

  /**
   * How opaque the mask is, from 0 to 100.
   *
   * Setting it writes the current value of the opacity element as that share of the element's
   * maximum, held to the range; something that is no number, or a mask without an opacity element,
   * is left alone.
   */
  get opacityPercent(): number {
    return Math.round(this.opacity * 100);
  }
  set opacityPercent(percent: number) {
    if (!Number.isFinite(percent)) return;
    const element = this.getElement('opacity', this.commonDataElement);
    if (!element) return;
    const maximum = Number(element.value);
    const full = Number.isFinite(maximum) && maximum > 0 ? maximum : 100;
    element.currentValue = Math.round(clamp01(percent / 100) * full);
  }

  /**
   * Fills the mask with a colour, writing it as both the value and the current value of its colour
   * element, so `color` and `bgcolor` read the same.
   *
   * A mask made from the menu carries no colour element; the first colour painted adds one.
   */
  paintColor(color: string): void {
    const element = this.getElement('color', this.commonDataElement);
    if (element) {
      element.value = color;
      element.currentValue = color;
      return;
    }
    const common = this.commonDataElement;
    if (!common) return;
    common.appendChild(
      DataElement.create('color', color, { type: 'colors', currentValue: color }, `color_${this.identifier}`)
    );
  }

  /**
   * The colour shown in cells that have been scratched open, in place of the table beneath; empty
   * when there is none, which is also what a mask that never had one reads.
   *
   * It lives in the common data. Setting a colour adds the element when it is missing; setting empty
   * on such a mask adds nothing.
   */
  get scratchedColor(): string {
    return this.optionalText('scratchedColor');
  }
  set scratchedColor(color: string) {
    this.writeOptionalText('scratchedColor', color, 'colors');
  }

  /**
   * The identifier of the picture shown in cells that have been scratched open; empty when there is
   * none.
   *
   * It lives in the common data rather than the image section, which holds the mask's own picture.
   * Setting one adds the element when it is missing; setting empty on such a mask adds nothing.
   */
  get scratchedImageIdentifier(): string {
    return this.optionalText('scratchedImageIdentifier');
  }
  set scratchedImageIdentifier(identifier: string) {
    this.writeOptionalText('scratchedImageIdentifier', identifier, 'image');
  }

  /**
   * The picture shown in cells that have been scratched open, or the empty image when none is set or
   * its file is not in storage.
   */
  get scratchedImageFile(): ImageFile {
    const identifier = this.scratchedImageIdentifier;
    if (identifier.length < 1) return ImageFile.Empty;
    return ImageStorage.instance.get(identifier) ?? ImageFile.Empty;
  }

  /**
   * Words written across the mask, line breaks and all; empty for none, which is also what a mask
   * that never had any reads.
   *
   * They live in the common data, as a card's face text does. Setting words adds the element when it
   * is missing; setting none on such a mask adds nothing.
   */
  get text(): string {
    const element = this.getElement('text', this.commonDataElement);
    return element ? `${element.value ?? ''}` : '';
  }
  set text(text: string) {
    const element = this.getElement('text', this.commonDataElement);
    if (element) {
      element.value = text;
      return;
    }
    const common = this.commonDataElement;
    if (!common || text.trim().length < 1) return;
    common.appendChild(DataElement.create('text', text, { type: DataElementType.NOTE }, `text_${this.identifier}`));
  }

  /**
   * Whether the words are drawn with formatting rather than as typed, kept on the element that holds
   * them, as an item of a sheet keeps its own (`DataElement.isFormatted`). A mask that never had words
   * reads as typed; asking for formatting on one adds the empty element for the words to be written
   * into, and asking for none adds nothing.
   */
  get textFormatted(): boolean {
    return this.getElement('text', this.commonDataElement)?.isFormatted ?? false;
  }
  set textFormatted(formatted: boolean) {
    const element = this.getElement('text', this.commonDataElement);
    if (element) {
      element.isFormatted = formatted;
      return;
    }
    const common = this.commonDataElement;
    if (!common || !formatted) return;
    const made = DataElement.create('text', '', { type: DataElementType.NOTE }, `text_${this.identifier}`);
    made.isFormatted = true;
    common.appendChild(made);
  }

  /**
   * The size of the words in pixels, a whole number from 8 to 200; the default where none was set or
   * what was set is not a size.
   */
  get textSize(): number {
    const size = Number(this.optionalText('fontsize') || NaN);
    return Number.isFinite(size) && size > 0 ? clamp(Math.round(size), 8, 200) : GameTableMask.DEFAULT_TEXT_SIZE;
  }
  set textSize(size: number) {
    const normalized = Number.isFinite(size) && size > 0 ? clamp(Math.round(size), 8, 200) : NaN;
    this.writeOptionalText('fontsize', Number.isNaN(normalized) ? '' : `${normalized}`, DataElementType.TEXT);
  }

  /** The colour of the words as `#rrggbb`; white where none was set or what was set is not one. */
  get textColor(): string {
    const color = this.optionalText('fontcolor');
    return TEXT_COLOR.test(color) ? color : GameTableMask.DEFAULT_TEXT_COLOR;
  }
  set textColor(color: string) {
    this.writeOptionalText('fontcolor', TEXT_COLOR.test(color) ? color : '', 'colors');
  }

  /**
   * Whether the words are drawn with a dark outline, which keeps them readable over a picture; they
   * are unless it was turned off. It is kept as a check, ticked or not.
   */
  get textOutline(): boolean {
    return this.getElement('textoutline', this.commonDataElement)?.isChecked ?? true;
  }
  set textOutline(outline: boolean) {
    const value = outline ? 1 : 0;
    const element = this.getElement('textoutline', this.commonDataElement);
    if (element) {
      element.value = value;
      return;
    }
    if (outline) return;
    this.commonDataElement?.appendChild(
      DataElement.create('textoutline', value, { type: DataElementType.CHECK }, `textoutline_${this.identifier}`)
    );
  }

  private optionalText(name: string): string {
    const element = this.getElement(name, this.commonDataElement);
    if (!element) return '';
    return `${element.value ?? ''}`.trim();
  }

  private writeOptionalText(name: string, value: string, type: string): void {
    const text = value.trim();
    const element = this.getElement(name, this.commonDataElement);
    if (element) {
      element.value = text;
      return;
    }
    const common = this.commonDataElement;
    if (!common || text.length < 1) return;
    common.appendChild(DataElement.create(name, text, { type }, `${name}_${this.identifier}`));
  }

  /**
   * The `value` of the mask's `color` element; `#555555` when there is none. Setting it does
   * nothing on a mask without that element.
   *
   * The mask is filled with `bgcolor`, the same element's current value, and map painting writes the
   * two together. Nothing in the app reads this getter except the mask component's `color`, and
   * nothing reads that.
   */
  get color(): string {
    const element = this.getElement('color', this.commonDataElement);
    return element ? `${element.value}` : '#555555';
  }
  set color(color: string) {
    this.setCommonValue('color', color);
  }

  /**
   * The fill shown where the mask has no picture, kept as the current value of its colour element;
   * `#0a0a0a` when there is none.
   *
   * Setting it does nothing on a mask without a colour element.
   */
  get bgcolor(): string {
    const element = this.getElement('color', this.commonDataElement);
    return element ? `${element.currentValue}` : '#0a0a0a';
  }
  set bgcolor(bgcolor: string) {
    const element = this.getElement('color', this.commonDataElement);
    if (element) element.currentValue = bgcolor;
  }

  /**
   * The display name of the user who owns the mask, or empty when nobody does or no peer cursor
   * carries that user. A mask this seat holds is named from its own cursor, whose user id is not
   * written on it while the connection has not opened.
   */
  get ownerName(): string {
    const object = this.isMine ? PeerCursor.myCursor : PeerCursor.findByUserId(this.owner);
    return object ? object.name : '';
  }

  /** The colour of the owner badge, which for a mask is always a dark grey. */
  get ownerColor(): string {
    return '#444444';
  }

  /** Whether some user has claimed the mask. */
  get hasOwner(): boolean {
    return this.owner.length > 0;
  }
  /** Whether the owner is connected right now, judged against this client and its current peers. */
  get ownerIsOnline(): boolean {
    return this.isOwnerOnline(getPeerContext(), getPeerContexts());
  }
  /**
   * Whether the owner is connected, given this client's own context and those of its peers.
   *
   * False when the mask has no owner. Peers are matched to users through their peer cursors.
   */
  isOwnerOnline(
    self: { userId: string; isOpen: boolean },
    peerContexts: { peerId: string; userId?: string; isOpen: boolean }[]
  ): boolean {
    if (!this.hasOwner) return false;
    return (
      (self.userId === this.owner && self.isOpen) ||
      peerContexts.some((context) => {
        const cursor = PeerCursor.findByPeerId(context.peerId);
        return cursor && cursor.userId === this.owner && context.isOpen;
      })
    );
  }

  /** Whether the mask is owned by this client's user. */
  get isMine(): boolean {
    return this.isOwnedBy(PeerCursor.myUserId);
  }
  /** Whether the mask is owned by the given user id; an empty id owns nothing, as a mask nobody holds has one. */
  isOwnedBy(userId: string): boolean {
    return userId.length > 0 && userId === this.owner;
  }

  /**
   * Makes a mask with its name, size and opacity data, and registers it for sync. Without an
   * identifier a new one is generated.
   */
  static create(name: string, width: number, height: number, opacity: number, identifier?: string): GameTableMask {
    let object: GameTableMask;

    if (identifier) {
      object = new GameTableMask(identifier);
    } else {
      object = new GameTableMask();
    }
    object.createDataElements();

    appendPieceDataElements(object, name, { width, height }, opacity);
    object.initialize();

    return object;
  }
}
