import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { PictureEffectService } from '@axe/application/character/picture-effect.service';
import { PictureLookService } from '@axe/application/character/picture-look.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { closeWhenOffTheTable } from '@axe/application/ui/close-when-off-the-table';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  PICTURE_EFFECT_PRESETS,
  type PictureEffectFamily,
  type PictureEffectKind,
  type PictureEffectPresetId,
  pictureEffectPresetOf,
} from '@axe/domain/character/picture-effect';
import type { PictureLookFromState } from '@axe/domain/character/status-ailment-looks';
import {
  pictureEffectRows,
  withColourChosen,
  withKindChosen,
} from '@axe/features/character/picture-effect-panel/picture-effect-choices';
import { EffectPictureComponent } from '@axe/ui/components/effect-picture/effect-picture.component';
import { TranslocoModule } from '@jsverse/transloco';

/** The piece the panel works on, as it stands now. */
interface PanelPiece {
  /** The piece; null once it is gone from the room, or before it is named. */
  readonly piece: GameCharacter | null;
  /** The effects laid on its picture by hand, as their code is written; empty for none. */
  readonly code: string;
  /**
   * What its picture shows: the effects laid by hand, and beneath them the looks of the states it
   * wears, as `PictureLookService` has them; empty for none.
   */
  readonly look: string;
  /** The states whose looks its picture shows beneath the effects laid by hand, by name. */
  readonly ailments: readonly string[];
  /** The effects those states show where nothing laid by hand covers their family, each with its state. */
  readonly fromStates: readonly PictureLookFromState[];
  /** Whether this seat may change them. */
  readonly mayChange: boolean;
  /** The address of the picture it shows on the table; empty where it has none. */
  readonly pictureUrl: string;
}

/**
 * Where the effects on a piece's picture are chosen one by one: a state to start from, then a kind
 * of each family, and the colour of those that take one, every choice laid on the piece at once and
 * shown on its picture above them, moving as the table moves it. In a family none is chosen of, the
 * kind a state the piece wears shows there is marked apart, with the state's name, as the picture
 * shows it whatever is chosen of the family until one is.
 *
 * It closes once the piece is gone from the room or this seat may no longer change its effects, as
 * when the seat is made a guest or the piece a part, and is withdrawn once the seat may no longer
 * know of it. Every change goes through `PictureEffectService`, which asks the same again.
 */
@Component({
  selector: 'picture-effect-panel',
  templateUrl: './picture-effect-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full', '[attr.inert]': "panelPiece().mayChange ? null : ''" },
  imports: [EffectPictureComponent, TranslocoModule],
})
export class PictureEffectPanelComponent {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly pictureEffects = inject(PictureEffectService);
  private readonly pictureLooks = inject(PictureLookService);

  /** The piece whose picture's effects are chosen, by its identifier. */
  readonly pieceIdentifier = signal('');

  protected readonly presets = PICTURE_EFFECT_PRESETS;

  protected readonly panelPiece = computed<PanelPiece>(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const identifier = this.pieceIdentifier();
    this.objectChange.versionOf(identifier)();
    const piece = this.objectStore.get<GameCharacter>(identifier);
    if (!(piece instanceof GameCharacter)) {
      return { piece: null, code: '', look: '', ailments: [], fromStates: [], mayChange: false, pictureUrl: '' };
    }
    this.objectChange.fileVersion();
    return {
      piece,
      code: `${piece.pictureEffects ?? ''}`,
      look: this.pictureLooks.lookOf(piece),
      ailments: this.pictureLooks.ailmentsShownOn(piece),
      fromStates: this.pictureLooks.looksFromStatesOn(piece),
      mayChange: this.pictureEffects.mayChange(piece),
      pictureUrl: piece.imageFile.url,
    };
  });

  protected readonly rows = computed(() => {
    const { code, fromStates } = this.panelPiece();
    return pictureEffectRows(code, fromStates);
  });
  protected readonly chosenPreset = computed(() => pictureEffectPresetOf(this.panelPiece().code));

  constructor() {
    closeWhenOffTheTable(() => this.panelPiece().mayChange);
  }

  /** Lays the effects of a state on the piece in place of those it had, to go on from. */
  protected choosePreset(preset: PictureEffectPresetId): void {
    const piece = this.panelPiece().piece;
    if (piece) this.pictureEffects.applyPreset(piece, preset);
  }

  /** Puts an effect of a family on the piece in place of the one it had, or takes the family's off for none. */
  protected chooseKind(family: PictureEffectFamily, kind: PictureEffectKind | null): void {
    const { piece, code } = this.panelPiece();
    if (piece) this.pictureEffects.set(piece, withKindChosen(code, family, kind));
  }

  /** Draws an effect on the piece in another colour, by name or as `#rrggbb`. */
  protected chooseColour(kind: PictureEffectKind, colour: string): void {
    const { piece, code } = this.panelPiece();
    if (piece) this.pictureEffects.set(piece, withColourChosen(code, kind, colour));
  }

  /** Draws an effect in the colour the reader picked for themselves, once they have picked it. */
  protected onOwnColour(kind: PictureEffectKind, event: Event): void {
    this.chooseColour(kind, (event.target as HTMLInputElement).value);
  }

  /** Takes every effect off the piece's picture. */
  protected clear(): void {
    const piece = this.panelPiece().piece;
    if (piece) this.pictureEffects.clear(piece);
  }
}
