import { readdirSync } from 'node:fs';

import { DUNGEON_ATMOSPHERES } from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';
import { AGED_MODELS, DUNGEON_MODEL_IDS } from '@axe/domain/tabletop/dungeon/dungeon-models';
import { FURNISHING_MODELS } from '@axe/domain/tabletop/dungeon/furnishing-models';

describe('the bundled models of the stone of a dungeon', () => {
  it('has every model it names bundled, and nothing bundled it does not name', () => {
    expect(readdirSync('src/assets/models/dungeon').sort()).toEqual(DUNGEON_MODEL_IDS.map((id) => `${id}.glb`).sort());
  });

  it('has an old one only of furniture that has a model', () => {
    for (const piece of Object.keys(AGED_MODELS)) expect(Object.keys(FURNISHING_MODELS)).toContain(piece);
  });

  it('keeps every piece of wooden or metal furniture of an old place as an old one', () => {
    const neither = [
      'sarcophagus',
      'shrine',
      'holyFountain',
      'boneHeap',
      'skeleton',
      'stoneHeap',
      'fallenPillar',
      'magicCircle',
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
