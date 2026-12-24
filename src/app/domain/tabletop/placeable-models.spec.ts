import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { bundledMapModels } from '@axe/core/storage/bundled-models';
import { BATTLEFIELD_MODEL_FILES } from '@axe/domain/tabletop/battlefield/battlefield-model-files';
import { BATTLEFIELD_MODEL_SIZES } from '@axe/domain/tabletop/battlefield/battlefield-models';
import { bundledModelUrl } from '@axe/domain/tabletop/bundled-model-url';
import {
  isBundledModelName,
  PLACEABLE_MODEL_GROUPS,
  PLACEABLE_MODELS,
  placeableModelIconUrl,
  placeableModelOf,
  placeableModelTopUrl,
} from '@axe/domain/tabletop/placeable-models';

describe('placeable-models', () => {
  it('names each model once, from a file bundled with the app', () => {
    const ids = PLACEABLE_MODELS.map((model) => model.id);

    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      const url = bundledModelUrl(id);
      expect(url, id).not.toBeNull();
      expect(existsSync(join(process.cwd(), 'src', url!)), url!).toBe(true);
    }
  });

  it('knows each model it offers by the SHA-256 the room holds it under', () => {
    for (const model of PLACEABLE_MODELS) expect(bundledMapModels()[model.id], model.id).toMatch(/^[0-9a-f]{16}$/);
  });

  it('shows each model by pictures of it from above and aside, bundled beside it', () => {
    for (const model of PLACEABLE_MODELS) {
      for (const url of [placeableModelTopUrl(model.id), placeableModelIconUrl(model.id)]) {
        expect(url, model.id).not.toBeNull();
        expect(existsSync(join(process.cwd(), 'src', url!)), url!).toBe(true);
      }
    }
    expect(placeableModelTopUrl('held-model')).toBeNull();
  });

  it('keeps every model on a shelf it offers, at a size and in proportions that are there', () => {
    for (const model of PLACEABLE_MODELS) {
      expect(PLACEABLE_MODEL_GROUPS).toContain(model.group);
      expect(model.size, model.id).toBeGreaterThan(0);
      expect(Math.min(model.made.wide, model.made.deep, model.made.tall), model.id).toBeGreaterThan(0);
    }
  });

  it('lets nothing hide what is behind it that a piece walks over', () => {
    for (const model of PLACEABLE_MODELS) {
      if (!model.blocksMove) expect(model.blocksSight, model.id).toBe(false);
    }
  });

  it('stands a tree as tall as a field grows one, and leaves the doors and the facades of a town out', () => {
    const oak = placeableModelOf('tree_oak')!;

    expect((oak.size * oak.made.tall) / Math.max(oak.made.wide, oak.made.deep)).toBeCloseTo(3.4, 1);
    expect(placeableModelOf('door_wood')).toBeNull();
    expect(placeableModelOf('town_brick')).toBeNull();
    expect(isBundledModelName('door_wood')).toBe(true);
    expect(isBundledModelName('a1b2c3')).toBe(false);
  });

  it('offers all a battlefield is stood with at the size it is made, but for the groves of four cells', () => {
    const shelf = PLACEABLE_MODELS.filter((model) => model.group === 'battlefield');

    expect(shelf.map((model) => model.id).sort()).toEqual(
      BATTLEFIELD_MODEL_FILES.filter((id) => !id.startsWith('grove_quad')).sort()
    );
    for (const { id, made, size, blocksMove } of shelf) {
      const kind = id.replace(/(Spring|Autumn|Winter|Snow|Desert|Marsh|Burnt|Volcano)$/, '');
      const { wide, deep, tall, fit } = BATTLEFIELD_MODEL_SIZES[kind as keyof typeof BATTLEFIELD_MODEL_SIZES];
      expect(made, id).toEqual({ wide, deep, tall: fit === 'stretch' ? tall : made.tall });
      expect(made.tall, id).toBeLessThanOrEqual(tall);
      expect(size, id).toBe(Math.max(wide, deep));
      expect(blocksMove, id).toBe(fit === 'stretch');
    }
  });
});
