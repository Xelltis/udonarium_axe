import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PictureEffectService } from '@axe/application/character/picture-effect.service';
import { PictureLookService } from '@axe/application/character/picture-look.service';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PieceTargetService } from '@axe/application/tabletop/piece-target.service';
import { RideService } from '@axe/application/tabletop/ride.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { withdrawnWindow } from '@axe/application/ui/withdrawn-window';
import { getMyPeerId } from '@axe/core/network/peer-context-source';
import { clampOr } from '@axe/core/util/clamp';
import { coalesce } from '@axe/core/util/debounce';
import { GameCharacter } from '@axe/domain/character/game-character';
import { pictureEffectPresetOf } from '@axe/domain/character/picture-effect';
import {
  clampPieceImageHeight,
  clampPieceImageWidth,
  heightInProportion,
  PIECE_IMAGE_HEIGHT_MAX_PX,
  PIECE_IMAGE_HEIGHT_MIN_PX,
  PIECE_IMAGE_WIDTH_MAX_PX,
  PIECE_IMAGE_WIDTH_MIN_PX,
  pieceImageWidthApart,
  widthInProportion,
} from '@axe/domain/character/piece-image-size';
import {
  clampPieceSize,
  PIECE_SIZE_MAX_CELLS,
  PIECE_SIZE_MIN_CELLS,
  PIECE_SIZE_STEP_CELLS,
} from '@axe/domain/character/piece-size';
import {
  convertLegacyCheckTableElements,
  countConvertibleCheckTableElements,
} from '@axe/domain/data/check-table-converter';
import type { DataElement } from '@axe/domain/data/data-element';
import {
  appendElementTemplateToSheet,
  findElementTemplateHolder,
  readElementTemplates,
} from '@axe/domain/data/data-element-templates';
import { fileUnderFolder } from '@axe/domain/folder/folder-path';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import {
  readSeatHeight,
  seatHeightFieldOf,
  seatHeightFromField,
  SeatHeightUnit,
  writeSeatHeight,
} from '@axe/domain/tabletop/ride/ride-rules';
import { floatOr, roundOr } from '@axe/features/character/game-character-sheet/numeric-input-helpers';
import { pictureEffectLabels } from '@axe/features/character/picture-effect-panel/picture-effect-choices';
import { PictureEffectPanelOpenerService } from '@axe/features/character/picture-effect-panel/picture-effect-panel-opener.service';
import { GameDataElementComponent } from '@axe/features/data-element/game-data-element/game-data-element.component';
import { PieceModelFieldsComponent } from '@axe/ui/components/piece-model-fields/piece-model-fields.component';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** How often a drag of the size slider reaches the piece, which is how often it reaches everyone else. */
const PIECE_SIZE_DRAG_WRITE_MS = 66;

/** A size the slider was dragged to, and the piece it was dragged for. */
interface DraggedPieceSize {
  readonly character: GameCharacter;
  readonly size: number;
}

@Component({
  selector: 'game-character-settings-tab',
  templateUrl: './game-character-settings-tab.component.html',
  host: { class: 'block', '[attr.inert]': "isReadOnly() ? '' : null" },
  imports: [FormsModule, GameDataElementComponent, SafePipe, TranslocoModule, PieceModelFieldsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameCharacterSettingsTabComponent {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly ride = inject(RideService);
  private readonly pieceTarget = inject(PieceTargetService);
  private readonly pictureEffects = inject(PictureEffectService);
  private readonly pictureLooks = inject(PictureLookService);
  private readonly pictureEffectPanel = inject(PictureEffectPanelOpenerService);
  /** The panel the settings stand in, which the panel of the picture's effects opens beside; none outside one. */
  private readonly panel = inject(PanelService, { optional: true });

  /**
   * Whether this reader may only read the piece's settings: one they may not handle
   * (`RolePermissionService.canHandle`), as a guest may handle none and a player the room keeps to their
   * own pieces another's. The settings stay drawn as they are, with nothing in them to press.
   */
  readonly isReadOnly = computed(() => !this.rolePermission.canHandle(this.character()));
  /** Whether the reader may hide the piece's name, or show one hidden: a game master alone. */
  protected readonly canHideName = computed(() => this.rolePermission.canSeeHidden());

  readonly character = input.required<GameCharacter>();

  readonly locationChange = output<string>();

  readonly myPeerId = getMyPeerId();

  readonly characterPieceSignals = computed(() => {
    const char = this.character();
    this.objectChange.versionOf(char.identifier)();
    return {
      roll: char.roll,
      rotate: char.rotate,
      locationX: char.location.x,
      locationY: char.location.y,
    };
  });

  /**
   * The effects on the piece's picture as the settings tell them, the looks of the states it wears
   * among them where the room shows those: each with its colour, the state they are exactly one of,
   * whether they are a body's shown by its part, which has none of its own, and whether this seat
   * may change them.
   */
  protected readonly pictureEffectsShown = computed(() => {
    const char = this.character();
    this.objectChange.versionOf(char.identifier)();
    const code = this.pictureLooks.lookOf(char);
    return {
      labels: pictureEffectLabels(code),
      preset: pictureEffectPresetOf(code),
      isPart: char.isWrittenAsPart,
      mayChange: this.pictureEffects.mayChange(char),
    };
  });

  /** Opens the panel the effects on the piece's picture are chosen in one by one, beside the settings. */
  protected openPictureEffects(): void {
    this.pictureEffectPanel.open(this.character(), this.panel ?? undefined);
  }

  readonly legacyCheckTableCount = computed(() => {
    const char = this.character();
    this.objectChange.versionOf(char.identifier)();
    if (!char.detailDataElement) return 0;
    return countConvertibleCheckTableElements(char.detailDataElement);
  });

  private readonly chosenSeatUnit = signal<SeatHeightUnit | null>(null);

  /**
   * How high a mount's riders stand, as its fields show it: the number, null for the default, and
   * the unit it is typed in, pixels for a piece given a picture height until another is chosen.
   * Null where the piece is no mount.
   */
  readonly seatHeightField = computed<{ readonly value: number | null; readonly unit: SeatHeightUnit } | null>(() => {
    const char = this.character();
    this.objectChange.versionOf(char.identifier)();
    if (char.mountable !== '1') return null;
    const field = seatHeightFieldOf(readSeatHeight(char.mountSeatHeight));
    if (field) return field;
    return { value: null, unit: this.chosenSeatUnit() ?? (char.specifyKomaImageFlag ? 'px' : 'cells') };
  });

  /**
   * Sets how high the mount's riders stand from the number field, in the unit chosen. An empty field
   * goes back to the default, and a number below 0 changes nothing and is put back as it was.
   */
  onSetSeatHeight(event: Event): void {
    const field = this.seatHeightField();
    if (!field) return;
    const input = event.target as HTMLInputElement;
    if (input.value.trim() === '') {
      this.ride.setSeatHeight(this.character(), '');
      return;
    }
    const setting = seatHeightFromField(input.valueAsNumber, field.unit);
    if (setting) this.ride.setSeatHeight(this.character(), writeSeatHeight(setting));
    else input.value = field.value === null ? '' : `${field.value}`;
  }

  /** Changes the unit the mount's seat height is typed in, rewriting a height already set so its riders stay where they are. */
  setSeatHeightUnit(unit: SeatHeightUnit): void {
    this.chosenSeatUnit.set(unit);
    const char = this.character();
    if (readSeatHeight(char.mountSeatHeight)) this.ride.convertSeatHeight(char, unit);
  }

  protected readonly pieceSizeMin = PIECE_SIZE_MIN_CELLS;
  protected readonly pieceSizeMax = PIECE_SIZE_MAX_CELLS;
  protected readonly pieceSizeStep = PIECE_SIZE_STEP_CELLS;

  /** How many cells across the piece stands on the table now, as the size field of its sheet keeps it. */
  readonly pieceSize = computed(() => {
    const char = this.character();
    this.objectChange.versionOf(char.identifier)();
    return char.size;
  });

  private readonly draggedPieceSize = signal<DraggedPieceSize | null>(null);
  private pendingPieceSize: DraggedPieceSize | null = null;
  private readonly pieceSizeWrite = coalesce(() => this.writePendingPieceSize(), PIECE_SIZE_DRAG_WRITE_MS);

  /**
   * The size the slider and the number beside it show: where the slider is being dragged to, until it
   * is let go, and the piece's own size otherwise.
   */
  readonly pieceSizeShown = computed(() => {
    const dragged = this.draggedPieceSize();
    return dragged && dragged.character === this.character() ? dragged.size : this.pieceSize();
  });

  constructor() {
    const withdrawn = withdrawnWindow();
    inject(DestroyRef).onDestroy(() => {
      if (withdrawn()) this.pieceSizeWrite.cancel();
      else this.pieceSizeWrite.flush();
    });
  }

  /**
   * Follows the size slider as it is dragged, and puts the piece at the size it is at a moment later:
   * a drag reaches the piece, and the room, a few times a second rather than at every step. Nothing
   * for a seat that may not change the table.
   */
  onPieceSizeInput(event: Event): void {
    if (this.isReadOnly()) return;
    const size = clampPieceSize((event.target as HTMLInputElement).valueAsNumber, Number.NaN);
    if (Number.isNaN(size)) return;
    const dragged = { character: this.character(), size };
    this.draggedPieceSize.set(dragged);
    this.pendingPieceSize = dragged;
    this.pieceSizeWrite();
  }

  /**
   * Puts the piece at once at the size the slider was let go at, or the number typed, held within its
   * bounds, and shows that size back in the field. A number that cannot be read keeps the size the
   * piece has; a seat that may not change the table changes nothing.
   */
  onPieceSizeChange(event: Event): void {
    const field = event.target as HTMLInputElement;
    const character = this.character();
    this.pieceSizeWrite.cancel();
    this.pendingPieceSize = null;
    this.draggedPieceSize.set(null);
    const size = this.isReadOnly() ? character.size : clampPieceSize(field.valueAsNumber, character.size);
    this.writePieceSize(character, size);
    field.value = `${size}`;
  }

  private writePendingPieceSize(): void {
    const pending = this.pendingPieceSize;
    this.pendingPieceSize = null;
    if (pending) this.writePieceSize(pending.character, pending.size);
  }

  /**
   * Writes a size into the size field of a piece's basic information, the field typing a size into
   * its sheet writes, where it differs from the one there. Nothing where this seat may not handle the
   * piece written, asked of that piece as it is written (`RolePermissionService.canHandle`), as a size
   * dragged a moment before is written after the sheet may have turned to another piece.
   */
  private writePieceSize(character: GameCharacter, size: number): void {
    if (!this.rolePermission.canHandle(character) || character.size === size) return;
    character.size = size;
  }

  protected readonly komaHeightMin = PIECE_IMAGE_HEIGHT_MIN_PX;
  protected readonly komaHeightMax = PIECE_IMAGE_HEIGHT_MAX_PX;
  protected readonly komaWidthMin = PIECE_IMAGE_WIDTH_MIN_PX;
  protected readonly komaWidthMax = PIECE_IMAGE_WIDTH_MAX_PX;

  /** The piece's picture, as the address the hidden image below the size fields reads it from. */
  readonly komaImageUrl = computed(() => {
    this.objectChange.fileVersion();
    const char = this.character();
    this.objectChange.versionOf(char.identifier)();
    return char.imageFile?.url ?? '';
  });

  private readonly loadedAspect = signal<{ readonly url: string; readonly aspect: number } | null>(null);

  /** The picture's width over its height, once the image has loaded; null until then. */
  private readonly komaImageAspect = computed(() => {
    const loaded = this.loadedAspect();
    return loaded && loaded.url === this.komaImageUrl() ? loaded.aspect : null;
  });

  /**
   * The picture's size as the fields show it: its height, its width, and whether the width keeps the
   * picture's own proportions. A width kept in proportion is worked out from the height, and is null
   * until the picture has loaded.
   */
  readonly komaSize = computed(() => {
    const char = this.character();
    this.objectChange.versionOf(char.identifier)();
    const height = Number(char.komaImageHeight);
    const apart = pieceImageWidthApart(char.komaImageWidth);
    return {
      height,
      width: apart ?? widthInProportion(height, this.komaImageAspect()),
      linked: apart === null,
    };
  });

  /** Learns the picture's proportions from the hidden image once it has loaded. */
  onKomaImageLoad(event: Event): void {
    const image = event.target as HTMLImageElement;
    if (!(image.naturalWidth > 0 && image.naturalHeight > 0)) return;
    this.loadedAspect.set({ url: this.komaImageUrl(), aspect: image.naturalWidth / image.naturalHeight });
  }

  /** Whether the piece takes no aim from anybody (see `GameCharacter.isUntargetable`), read again as it changes. */
  protected readonly untargetable = computed(() => {
    const char = this.character();
    this.objectChange.versionOf(char.identifier)();
    return char.isUntargetable;
  });

  /** Keeps the piece from every aim or lets it be aimed at again, from the settings tab's checkbox. */
  setUntargetable(value: boolean): void {
    this.pieceTarget.setUntargetable(this.character(), value);
  }

  /** Turns the fixed piece image size on or off, from the settings tab's checkbox. */
  setSpecifyKomaImageFlag(value: boolean): void {
    const character = this.character();
    character.specifyKomaImageFlag = value;
    this.objectChange.notifyChanged(character.identifier);
  }

  /**
   * Sets the height the piece's image is drawn at, clamped to 50 to 750 pixels.
   *
   * A value that is not a number keeps the current height. The change is announced to this client's
   * views, and the pointer's dragging flag is cleared.
   */
  chkKomaSize(height: number): void {
    const character = this.character();
    character.komaImageHeight = clampPieceImageHeight(Number(height), character.komaImageHeight);
    this.objectChange.notifyChanged(character.identifier);
    this.pointerDeviceService.isDragging = false;
  }

  /** Applies the piece image height as the slider or number field changes. */
  onChkKomaSize(event: Event): void {
    this.chkKomaSize((event.target as HTMLInputElement).valueAsNumber);
  }

  /**
   * Applies the piece image width as the slider or number field changes. While the width keeps the
   * picture's proportions, the height follows it, held within its own bounds; otherwise the width is
   * set alone, clamped to 10 to 2000 pixels. A value that is not a number changes nothing.
   */
  onChkKomaWidth(event: Event): void {
    const width = (event.target as HTMLInputElement).valueAsNumber;
    const character = this.character();
    if (this.komaSize().linked) {
      character.komaImageHeight = heightInProportion(width, this.komaImageAspect(), character.komaImageHeight);
    } else {
      character.komaImageWidth = clampPieceImageWidth(width, character.komaImageWidth);
    }
    this.objectChange.notifyChanged(character.identifier);
    this.pointerDeviceService.isDragging = false;
  }

  /**
   * Links or unlinks the picture's width to its height. Unlinked, the width starts from where the
   * picture's proportions put it, or as wide as the picture is tall before it has loaded; linked
   * again, the picture goes back to its own proportions at the height it has.
   */
  toggleKomaAspectLink(): void {
    const character = this.character();
    const size = this.komaSize();
    const start = size.width ?? size.height;
    character.komaImageWidth = size.linked ? clampPieceImageWidth(start, start) : 0;
    this.objectChange.notifyChanged(character.identifier);
  }

  /**
   * Sets the piece's altitude on the table from the number field, rounded to a whole value; an
   * empty field reads as zero.
   */
  onChkAltitude(event: Event): void {
    const character = this.character();
    character.altitude = roundOr((event.target as HTMLInputElement).valueAsNumber, 0);
  }

  /** Sets the piece's rotation from the number field; an empty field reads as zero. */
  onChkRotate(event: Event): void {
    const character = this.character();
    character.rotate = floatOr((event.target as HTMLInputElement).valueAsNumber, 0);
  }

  /** Turns the piece back to no rotation, from the reset button next to the rotation field. */
  resetRotate(): void {
    const character = this.character();
    character.rotate = 0;
    SoundEffect.play(PresetSound.sweep);
  }

  /**
   * Sets the piece's roll, its tilt out of the table plane, from the number field; an empty field
   * reads as zero.
   */
  onChkRoll(event: Event): void {
    const character = this.character();
    character.roll = floatOr((event.target as HTMLInputElement).valueAsNumber, 0);
  }

  /** Stands the piece back up with no roll, from the reset button next to the roll field. */
  resetRoll(): void {
    const character = this.character();
    character.roll = 0;
    SoundEffect.play(PresetSound.sweep);
  }

  /**
   * Sets the width of the piece's hover popup from the number field, clamped to 270 to 800 pixels;
   * anything not a number keeps the current width.
   */
  onChkPopWidth(event: Event): void {
    const character = this.character();
    character.overViewWidth = clampOr(
      (event.target as HTMLInputElement).valueAsNumber,
      270,
      800,
      character.overViewWidth
    );
  }

  /**
   * Sets the maximum height of the piece's hover popup from the number field, clamped to 250 to
   * 1000 pixels; anything not a number keeps the current height.
   */
  onChkPopMaxHeight(event: Event): void {
    const character = this.character();
    character.overViewMaxHeight = clampOr(
      (event.target as HTMLInputElement).valueAsNumber,
      250,
      1000,
      character.overViewMaxHeight
    );
  }

  /**
   * Passes the inventory chosen in the location menu (table, shared, personal or graveyard) up to
   * the sheet, which moves the piece there.
   */
  onSetLocation(event: Event): void {
    this.locationChange.emit((event.target as HTMLSelectElement).value);
  }

  /**
   * Files the character under the folder path typed into the folder field, as {@link fileUnderFolder}
   * files it, and writes the path as it is stored back into the field. Users who may not handle the
   * piece ({@link isReadOnly}) change nothing.
   */
  onSetFolder(event: Event): void {
    if (this.isReadOnly()) return;
    const character = this.character();
    const input = event.target as HTMLInputElement;
    fileUnderFolder(character, input.value);
    input.value = character.folderName;
  }

  /**
   * Converts the sheet's old-style check tables to the current format, from the data migration
   * button, and tells the room when any were converted.
   */
  convertLegacyCheckTables(): void {
    const char = this.character();
    if (!char.detailDataElement) return;
    const convertedCount = convertLegacyCheckTableElements(char.detailDataElement);
    if (convertedCount < 1) return;
    this.objectChange.notifyChanged(char.detailDataElement.identifier);
    char.update();
  }

  readonly elementTemplates = computed<DataElement[]>(() => {
    const char = this.character();
    this.objectChange.versionOf(char.identifier)();
    const holder = findElementTemplateHolder(char);
    if (holder) this.objectChange.versionOf(holder.identifier)();
    return readElementTemplates(char);
  });

  /**
   * Adds a copy of one of the character's element templates to its sheet, from the template's add
   * button.
   *
   * Does nothing when the character has no sheet or the template finds no place in it.
   */
  addTemplateToSheet(template: DataElement): void {
    const char = this.character();
    if (!char.detailDataElement) return;
    const placed = appendElementTemplateToSheet(char.detailDataElement, template);
    if (!placed) return;
    placed.element.update();
    this.objectChange.notifyChanged(placed.parent.identifier);
    char.update();
  }
}
