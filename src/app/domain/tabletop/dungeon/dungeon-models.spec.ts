import { readdirSync } from 'node:fs';

import { DUNGEON_ATMOSPHERES } from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';
import type { FurnishingId } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import {
  AGED_MODELS,
  DUNGEON_KIT_IDS,
  DUNGEON_MODEL_IDS,
  dungeonKitPictureUrl,
  OPENED_LOOKS,
} from '@axe/domain/tabletop/dungeon/dungeon-models';
import { FURNISHING_MODELS } from '@axe/domain/tabletop/dungeon/furnishing-models';
import { FURNISHING_SHAPES } from '@axe/domain/tabletop/dungeon/room-furnishing';

describe('the bundled models of the stone of a dungeon', () => {
  it('has every model it names bundled, and nothing bundled it does not name', () => {
    expect(readdirSync('src/assets/models/dungeon').sort()).toEqual(DUNGEON_MODEL_IDS.map((id) => `${id}.glb`).sort());
  });

  it('has a picture of the walls of every kit bundled to choose them by, and no picture of a kit it does not name', () => {
    expect(readdirSync('src/assets/images/dungeon-kits').sort()).toEqual(
      DUNGEON_KIT_IDS.map((kit) => dungeonKitPictureUrl(kit).split('/').at(-1)).sort()
    );
    expect(DUNGEON_KIT_IDS.map(dungeonKitPictureUrl)).toEqual(
      DUNGEON_KIT_IDS.map((kit) => `assets/images/dungeon-kits/${kit}.webp`)
    );
  });

  it('has an old one only of furniture that has a model', () => {
    for (const piece of Object.keys(AGED_MODELS)) expect(Object.keys(FURNISHING_MODELS)).toContain(piece);
  });

  it('leaves nothing that is opened tall enough to bar what it stood under, nor taller than it stood but for a lid, and a wreck low enough to walk over', () => {
    for (const [piece, look] of Object.entries(OPENED_LOOKS)) {
      const { height = 1 } = FURNISHING_SHAPES[piece as FurnishingId];
      if (height < 1) expect(look.height, piece).toBeLessThan(1);
      else expect(look.height, piece).toBeLessThanOrEqual(height + 0.1);
      if (look.isWreck) expect(look.height, piece).toBeLessThan(0.35);
    }
  });

  it('keeps every piece of wooden or metal furniture of an old place as an old one', () => {
    const neither = [
      'sarcophagus',
      'shrine',
      'holyFountain',
      'boneHeap',
      'skeleton',
      'stoneHeap',
      'powderKeg',
      'fallenPillar',
      'magicCircle',
      'coffin',
      'stalagmites',
      'mineCart',
      'oreVein',
      'tortureRack',
      'hangingChains',
      'bloodSigil',
      'throneSigil',
    ];
    for (const { aged, furnishings } of Object.values(DUNGEON_ATMOSPHERES)) {
      if (!aged) continue;
      for (const { piece, pieces, back } of furnishings ?? []) {
        for (const id of [piece, ...(pieces ?? []), ...(back ? [back] : [])]) {
          if (!FURNISHING_MODELS[id] || neither.includes(id)) continue;
          expect(Object.keys(AGED_MODELS), id).toContain(id);
        }
      }
    }
  });
});
