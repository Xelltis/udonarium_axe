import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CardGameService } from '@axe/application/card/card-game.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { withdrawnWindow } from '@axe/application/ui/withdrawn-window';
import { clamp } from '@axe/core/util/clamp';
import { debounce } from '@axe/core/util/debounce';
import { Card } from '@axe/domain/card/card';
import { setPopupMaxHeight, setPopupWidth } from '@axe/features/character/game-character-sheet/sheet-popup-size';
import { SheetSaveButtonsComponent } from '@axe/features/character/game-character-sheet/sheet-save-buttons.component';
import { GameDataElementComponent } from '@axe/features/data-element/game-data-element/game-data-element.component';
import { TextFormatSwitchComponent } from '@axe/ui/components/text-format-switch/text-format-switch.component';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The form a card's sheet is made of: its buttons, the pictures of its two faces, its name, size,
 * face text and back text, each drawn as typed or with formatting, how large its popup opens, and its
 * game data.
 *
 * The fields write straight to the card. Its front picture, name, face text and game data are shown
 * and written only while this seat may read the card's front, which another seat can take away while
 * the sheet is open; the back text, which everyone is handed, is not kept back. Switching editing,
 * choosing a picture, adding game data, copying and saving are left to the sheet. The form stands
 * where the sheet puts it, as the component itself takes up no box.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'sheet-card-form',
  templateUrl: './sheet-card-form.component.html',
  host: { class: 'contents' },
  imports: [
    FormsModule,
    GameDataElementComponent,
    SafePipe,
    SheetSaveButtonsComponent,
    TextFormatSwitchComponent,
    TranslocoModule,
  ],
})
export class SheetCardFormComponent {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly cardGame = inject(CardGameService);

  /** The card the form edits. */
  readonly card = input.required<Card>();
  /** Whether the sheet is being edited, which opens the card's game data to change. */
  readonly isEdit = input(false);
  /** Whether the sheet is saving the card, which keeps the save button busy. */
  readonly saving = input(false);
  /** How far the save has got, as a percentage. */
  readonly percent = input(0);

  /** The button that switches editing was pressed. */
  readonly editToggled = output<void>();
  /** A face's picture was pressed to be changed. */
  readonly imagePick = output<'front' | 'back'>();
  /** The button that adds game data was pressed. */
  readonly addPressed = output<void>();
  /** The copy button was pressed. */
  readonly copyPressed = output<void>();
  /** The save button was pressed. */
  readonly savePressed = output<void>();

  private readonly writeTextSoon = debounce(() => this.flushCardOwnText(), 66);
  private pendingCardText: { card: Card; side: 'face' | 'back'; value: string } | null = null;

  constructor() {
    const withdrawn = withdrawnWindow();
    inject(DestroyRef).onDestroy(() => {
      if (withdrawn()) this.dropCardOwnText();
      else this.flushCardOwnText();
    });
  }

  /** The card as it stands now, so the form is drawn again when the card changes, here or in the room. */
  protected current(): Card {
    const card = this.card();
    this.objectChange.versionOf(card.identifier)();
    return card;
  }

  /** The card's name for its name field, re-read when the card changes. */
  cardOwnName(c: Card): string {
    this.objectChange.versionOf(c.identifier)();
    return c.name;
  }

  /** Renames the card from its name field; ignored for a user who may not read its front. */
  setCardOwnName(c: Card, event: Event): void {
    if (!this.canReadCardFace(c)) return;
    c.name = (event.target as HTMLInputElement).value;
  }

  /** The card's width in grid squares, for its size field. */
  cardOwnSize(c: Card): number {
    this.objectChange.versionOf(c.identifier)();
    return c.size;
  }

  /**
   * Sets the card's width from its size field, rounded and held between 1 and 20 grid squares;
   * anything not a number is ignored.
   */
  setCardOwnSize(c: Card, event: Event): void {
    const value = (event.target as HTMLInputElement).valueAsNumber;
    if (!Number.isFinite(value)) return;
    c.size = clamp(Math.round(value), 1, 20);
  }

  /**
   * Whether this user may read and edit the card's front: its picture, name, face text and game data,
   * as {@link CardGameService.canReadFront} says.
   */
  canReadCardFace(c: Card): boolean {
    this.objectChange.versionOf(c.identifier)();
    this.objectChange.networkVersion();
    return this.cardGame.canReadFront(c);
  }

  /** The text on the card's face, or an empty string for a user who may not read it. */
  cardOwnFaceText(c: Card): string {
    this.objectChange.versionOf(c.identifier)();
    return this.canReadCardFace(c) ? c.faceText : '';
  }

  /**
   * Takes the text typed into the card's face field, writing it to the card after a short pause.
   *
   * Each keystroke restarts the pause, so the room receives the text once typing settles. Ignored
   * for a user who may not read the face.
   */
  setCardOwnFaceText(c: Card, event: Event): void {
    if (!this.canReadCardFace(c)) return;
    this.holdCardText({ card: c, side: 'face', value: (event.target as HTMLTextAreaElement).value });
  }

  /** The text on the card's back, which every seat is shown. */
  cardOwnBackText(c: Card): string {
    this.objectChange.versionOf(c.identifier)();
    return c.backText;
  }

  /**
   * Takes the text typed into the card's back field, writing it to the card after a short pause, as
   * the face text is.
   */
  setCardOwnBackText(c: Card, event: Event): void {
    this.holdCardText({ card: c, side: 'back', value: (event.target as HTMLTextAreaElement).value });
  }

  /** Whether the card's face text is drawn with formatting; as typed for a user who may not read the face. */
  cardFaceFormatted(c: Card): boolean {
    this.objectChange.versionOf(c.identifier)();
    return this.canReadCardFace(c) && c.faceTextFormatted;
  }

  /** Draws the card's face text with formatting or as typed. Ignored for a user who may not read the face. */
  setCardFaceFormatted(c: Card, formatted: boolean): void {
    if (!this.canReadCardFace(c)) return;
    c.faceTextFormatted = formatted;
  }

  /** Whether the card's back text is drawn with formatting. */
  cardBackFormatted(c: Card): boolean {
    this.objectChange.versionOf(c.identifier)();
    return c.backTextFormatted;
  }

  /** Draws the card's back text with formatting or as typed. */
  setCardBackFormatted(c: Card, formatted: boolean): void {
    c.backTextFormatted = formatted;
  }

  private holdCardText(next: { card: Card; side: 'face' | 'back'; value: string }): void {
    const pending = this.pendingCardText;
    if (pending && (pending.card !== next.card || pending.side !== next.side)) this.flushCardOwnText();
    this.pendingCardText = next;
    this.writeTextSoon();
  }

  /** Lets go of face or back text still waiting on its pause, unwritten, as a withdrawn sheet does. */
  private dropCardOwnText(): void {
    this.writeTextSoon.cancel();
    this.pendingCardText = null;
  }

  /**
   * Writes face or back text still waiting on its pause to the card at once, when the field loses
   * focus, the sheet turns to another piece or the form is taken away. Face text is written only
   * while this seat may still read the card's front.
   */
  flushCardOwnText(): void {
    this.writeTextSoon.cancel();
    const pending = this.pendingCardText;
    this.pendingCardText = null;
    if (!pending) return;
    if (pending.side === 'back') pending.card.backText = pending.value;
    else if (this.canReadCardFace(pending.card)) pending.card.faceText = pending.value;
  }

  /** The font size of the card's face text, or the default for a user who may not read it. */
  cardOwnFaceFontSize(c: Card): number {
    this.objectChange.versionOf(c.identifier)();
    return this.canReadCardFace(c) ? c.faceFontSize : Card.DEFAULT_FACE_FONT_SIZE;
  }

  /**
   * Sets the font size of the card's face text from its field; ignored for a user who may not read
   * the face or for anything not a number.
   */
  setCardOwnFaceFontSize(c: Card, event: Event): void {
    if (!this.canReadCardFace(c)) return;
    const value = (event.target as HTMLInputElement).valueAsNumber;
    if (Number.isFinite(value)) c.faceFontSize = value;
  }

  /** The colour of the card's face text, or the default for a user who may not read it. */
  cardOwnFaceFontColor(c: Card): string {
    this.objectChange.versionOf(c.identifier)();
    return this.canReadCardFace(c) ? c.faceFontColor : Card.DEFAULT_FACE_FONT_COLOR;
  }

  /**
   * Sets the colour of the card's face text from its colour field; ignored for a user who may not
   * read the face.
   */
  setCardOwnFaceFontColor(c: Card, event: Event): void {
    if (!this.canReadCardFace(c)) return;
    c.faceFontColor = (event.target as HTMLInputElement).value;
  }

  /** Applies the hover popup width from its number field. */
  protected onChkPopWidth(event: Event): void {
    setPopupWidth(this.card(), (event.target as HTMLInputElement).valueAsNumber);
  }

  /** Applies the hover popup's greatest height from its number field. */
  protected onChkPopMaxHeight(event: Event): void {
    setPopupMaxHeight(this.card(), (event.target as HTMLInputElement).valueAsNumber);
  }
}
