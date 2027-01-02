import { characterOpacity } from '@axe/application/tabletop/piece-drawings/character-drawing';
import type { DrawnPlace, GridLook } from '@axe/application/tabletop/piece-drawings/piece-drawing';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { readPictureEffects, writePictureEffects } from '@axe/domain/character/picture-effect';
import { pieceImageWidthApart } from '@axe/domain/character/piece-image-size';
import type { ModelMotionFile } from '@axe/domain/media/model-motion-files';
import { pieceModelOf } from '@axe/domain/tabletop/piece-model';
import { characterModelBox, type TableWorldModel } from '@axe/domain/tabletop/world/table-models';

/** What every character's model is drawn with alike, as the table in view shows the pieces. */
export interface ModelDrawLook extends GridLook {
  /** The character the table's camera looks through, or nothing. */
  readonly lookedThrough: string;
  /** The character the table's camera follows, looked through whenever the camera comes near, or nothing. */
  readonly followed: string;
}

/** What a character's model is drawn from beyond its own fields: what this seat holds of it. */
export interface ModelSources {
  /** Where the bytes of a model held here in full are read from, or nothing for one not held. */
  modelUrlOf(identifier: string): string;
  /** The motions for VRM models a model is given, which are part of how it is read. */
  motionsOf(identifier: string): readonly ModelMotionFile[];
  /** What the parts of a piece stand for of its model, put on what it is drawn with only where any is painted. */
  partFacesOf(character: GameCharacter): Pick<TableWorldModel, 'ownCopy' | 'cutFaces'>;
  /** The effects its picture shows this seat, as a code `readPictureEffects` reads; none where empty. */
  pictureLookOf(character: GameCharacter): string;
  /** Whether the piece is the one pointed out to this seat, whose model glows at its rim alone; none where not given. */
  pointedOut?(character: GameCharacter): boolean;
  /**
   * The piece it is seen as (`PieceLinksService.seenAs`), whose stealth draws it faint: the body it is
   * a part of; itself where not given.
   */
  seenAs?(character: GameCharacter): Pick<GameCharacter, 'stealth'>;
}

/**
 * A character drawn as a 3D model held here, stood at the middle of its footprint on the floor, or
 * nothing for one with no model held or standing off the floor. Its model shows the effects its
 * picture shows this seat, and is drawn as faint as its picture would be (see `characterOpacity`).
 */
export function drawModel(
  character: GameCharacter,
  place: DrawnPlace,
  walking: boolean,
  look: ModelDrawLook,
  from: ModelSources
): TableWorldModel[] {
  const model = pieceModelOf(character);
  const url = model ? from.modelUrlOf(model.identifier) : '';
  if (!model || !url || !place.onFloor) return [];
  const gridSize = look.gridSize;
  const size = Math.max(0, character.size) * gridSize;
  const box = characterModelBox(
    size,
    character.specifyKomaImageFlag ? character.komaImageHeight : null,
    character.specifyKomaImageFlag ? pieceImageWidthApart(character.komaImageWidth) : null
  );
  const effects = writePictureEffects(readPictureEffects(from.pictureLookOf(character)));
  const opacity = characterOpacity(character, look.lookedThrough, from.seenAs?.(character));
  return [
    {
      owner: character.identifier,
      kind: character.aliasName,
      url,
      model,
      motions: from.motionsOf(model.identifier),
      foot: { x: place.x + size / 2, y: place.y + size / 2, z: place.z },
      footprintPx: box.widthPx,
      heightPx: box.heightPx,
      rotateDeg: character.rotate,
      rollDeg: character.roll,
      pivotPx: size / 2,
      altitudePx: character.altitude * gridSize,
      walking,
      ...from.partFacesOf(character),
      ...(effects ? { pictureEffects: effects } : {}),
      ...(from.pointedOut?.(character) ? { pointedOut: true } : {}),
      ...(opacity < 1 ? { opacity } : {}),
      ...(look.followed === character.identifier ? { mayFade: true } : {}),
    },
  ];
}
