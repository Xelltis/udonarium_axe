import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { DataElement, DataElementType } from '@axe/domain/data/data-element';
import { FORMATTED_TEXT, isFormattedText } from '@axe/domain/data/formatted-text';
import { OwnedTabletopObject } from '@axe/domain/tabletop/owned-tabletop-object';
import { moveToTopmost } from '@axe/domain/tabletop/tabletop-object-util';

@SyncObject('text-note')
export class TextNote extends OwnedTabletopObject {
  @SyncVar() owner: string = '';
  @SyncVar() isLock: boolean = false;
  @SyncVar() disclosureMode: string = '';
  @SyncVar() disclosureUserIds: string[] = [];

  @SyncVar() rotate: number = 0;
  @SyncVar() zindex: number = 0;
  @SyncVar() password: string = '';
  @SyncVar() isUpright: boolean = true;

  @SyncVar() limitHeight: boolean = false;
  @SyncVar() overViewWidth: number = 250;
  @SyncVar() overViewMaxHeight: number = 250;
  /**
   * How the body is drawn: empty as it was typed, `formatted` with headings, lists, quotes and code
   * read from the marks that start its lines. The body itself is the same either way.
   */
  @SyncVar() textFormat: string = '';

  /** Whether the body is drawn with formatting; anything but `formatted` is drawn as typed. */
  get isFormatted(): boolean {
    return isFormattedText(this.textFormat);
  }
  set isFormatted(formatted: boolean) {
    this.textFormat = formatted ? FORMATTED_TEXT : '';
  }

  /** How many grid cells wide the note is, kept in its common data. */
  get width(): number {
    return this.getCommonValue('width', 1);
  }
  set width(width: number) {
    this.setCommonValue('width', width);
  }
  /** How many grid cells tall the note is, kept in its common data. */
  get height(): number {
    return this.getCommonValue('height', 1);
  }
  set height(height: number) {
    this.setCommonValue('height', height);
  }
  /** The size the note's text is drawn at, kept in its common data. */
  get fontSize(): number {
    return this.getCommonValue('fontsize', 1);
  }
  set fontSize(fontSize: number) {
    this.setCommonValue('fontsize', fontSize);
  }
  /** The note's title, kept in its common data. */
  get title(): string {
    return this.getCommonValue('title', '');
  }
  set title(title: string) {
    this.setCommonValue('title', title);
  }
  /** The note's body text. Setting it does nothing when the note has no text element. */
  get text(): string {
    return this.getCommonValue('text', '');
  }
  set text(text: string) {
    this.setCommonValue('text', text);
  }

  /** Brings the note in front of the other notes on the table. */
  toTopmost() {
    moveToTopmost(this);
  }

  /** Makes a text note with its size, font size, title and body text, and registers it for sync. */
  static create(
    title: string,
    text: string,
    fontSize: number = 16,
    width: number = 1,
    height: number = 1,
    identifier?: string
  ): TextNote {
    const object: TextNote = identifier ? new TextNote(identifier) : new TextNote();

    object.createDataElements();
    const common = object.commonDataElement!;
    common.appendChild(DataElement.create('width', width, {}, `width_${object.identifier}`));
    common.appendChild(DataElement.create('height', height, {}, `height_${object.identifier}`));
    common.appendChild(DataElement.create('fontsize', fontSize, {}, `fontsize_${object.identifier}`));
    common.appendChild(DataElement.create('title', title, {}, `title_${object.identifier}`));
    common.appendChild(
      DataElement.create('text', text, { type: DataElementType.NOTE, currentValue: text }, `text_${object.identifier}`)
    );
    object.initialize();

    return object;
  }
}
