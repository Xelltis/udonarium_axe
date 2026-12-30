import { battlefieldModelUrl, isBattlefieldModel } from '@axe/domain/tabletop/battlefield/battlefield-model-files';
import { dungeonModelUrl, isDungeonModel } from '@axe/domain/tabletop/dungeon/dungeon-models';
import { furnishingModelUrl, isFurnishingModel } from '@axe/domain/tabletop/dungeon/furnishing-models';
import { FIELD_MODEL_IDS, type FieldModelId, fieldModelUrl } from '@axe/domain/tabletop/field/field-models';
import { isSettlementModel, settlementModelUrl } from '@axe/domain/tabletop/field/settlement-models';
import { isTownModel, townModelUrl } from '@axe/domain/tabletop/field/town-models';
import { isOutfitModel, outfitModelUrl } from '@axe/domain/tabletop/outfit-models';

/** Where a model bundled with the app is served from, by its name, or null for a name none has. */
export function bundledModelUrl(id: string): string | null {
  if (isFurnishingModel(id)) return furnishingModelUrl(id);
  if (isOutfitModel(id)) return outfitModelUrl(id);
  if (isDungeonModel(id)) return dungeonModelUrl(id);
  if (isTownModel(id)) return townModelUrl(id);
  if (isSettlementModel(id)) return settlementModelUrl(id);
  if (isBattlefieldModel(id)) return battlefieldModelUrl(id);
  if ((FIELD_MODEL_IDS as readonly string[]).includes(id)) return fieldModelUrl(id as FieldModelId);
  return null;
}
