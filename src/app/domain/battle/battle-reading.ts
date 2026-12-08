import { battleFighterModelOf } from '@axe/domain/battle/battle-fighter-model';
import { asBattleSide, BattleSide } from '@axe/domain/battle/battle-lineup';
import type { BattleFighterModel } from '@axe/domain/battle/battle-scene';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import {
  gaugeFixedColorOf,
  isGaugeInverted,
  isGaugeShownOnPiece,
  type PieceGaugeNames,
} from '@axe/domain/character/piece-gauge';
import { resourceElementsOf } from '@axe/domain/character/resource-catalog';
import { hidesNumberOnChange } from '@axe/domain/character/resource-feedback';
import { shownImageIdentifier } from '@axe/domain/character/shown-image';
import { DataElement } from '@axe/domain/data/data-element';
import { Config } from '@axe/domain/peer/config';

/** Only what reading a fighter needs of a piece, so a spec need not build one. */
export interface FighterSource {
  identifier: string;
  name: string;
  /** Whether its name is hidden, which the stage then names it by the label for. */
  hideName?: boolean;
  detailDataElement: DataElement | null;
  imageDataElement: DataElement | null;
  /** Which way the picture faces, `left` or `right`; anything else stands it as drawn. */
  battleFacing?: string;
  /** The 3D model it is drawn as on the table and how, as a piece keeps them; left out for a piece with none. */
  modelIdentifier?: unknown;
  modelScale?: unknown;
  modelTurn?: unknown;
  modelIdle?: unknown;
  modelWalk?: unknown;
  modelLook?: unknown;
  modelMotions?: unknown;
  modelFace?: unknown;
}

/** One resource of a piece as it read at one moment. */
export interface ResourceReading {
  name: string;
  current: number;
  max: number;
  inverted: boolean;
  /** The colour set for its bar, or empty for that of how full it stands. */
  color: string;
  /** Whether the piece shows it as a bar over its head. */
  bar: boolean;
  /** Whether its field keeps the number of a change from floating over the piece, and so over the stage. */
  hidesNumber: boolean;
}

/** A piece and its resources as they read at one moment, keyed by the resource's own identifier. */
export interface FighterReading {
  identifier: string;
  name: string;
  image: string;
  /** Which way the picture faces, none where it is stood as drawn. */
  facing: BattleSide | null;
  /** The model it is drawn as on the table, or none. */
  model: BattleFighterModel | null;
  resources: ReadonlyMap<string, ResourceReading>;
}

/**
 * Reads a piece and every resource it carries, as they stand now, and the picture it shows on the table.
 * Which of them are bars is read by the names the room shows as bars, its own unless others are handed in.
 */
export function readFighter(
  source: FighterSource,
  gaugeNames: PieceGaugeNames = Config.pieceGaugeNamesInRoom()
): FighterReading {
  const resources = new Map<string, ResourceReading>();
  for (const element of resourceElementsOf(source)) {
    const current = Number(element.currentValue);
    const max = Number(element.value);
    resources.set(element.identifier, {
      name: element.name,
      current: Number.isFinite(current) ? current : 0,
      max: Number.isFinite(max) ? max : 0,
      inverted: isGaugeInverted(element),
      color: gaugeFixedColorOf(element),
      bar: isGaugeShownOnPiece(element, gaugeNames),
      hidesNumber: hidesNumberOnChange(element),
    });
  }
  return {
    identifier: source.identifier,
    name: saidNameOf(source),
    image: shownImageIdentifier(source.imageDataElement, source.detailDataElement),
    facing: asBattleSide(source.battleFacing),
    model: battleFighterModelOf(source),
    resources,
  };
}

/** Whether anything about a piece's resources moved between two readings of it. */
export function readingsDiffer(before: FighterReading, after: FighterReading): boolean {
  for (const [identifier, now] of after.resources) {
    const then = before.resources.get(identifier);
    if (!then || then.current !== now.current || then.max !== now.max) return true;
  }
  return false;
}
