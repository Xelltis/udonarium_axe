import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import {
  BUNDLED_LIGHT_MODELS,
  BUNDLED_PIECE_MODELS,
  bundledMapModels,
  bundledModelFileUrl,
  type BundledModelName,
  bundledModelName,
  isAppModel,
  isAppModelTold,
  isBundledMapModel,
  isBundledModel,
} from '@axe/core/storage/bundled-models';
import { describe, expect, it } from 'vitest';

const ASSETS = join(process.cwd(), 'src/assets');

/**
 * The folders of bundled models that hold no models blocks are drawn as, each with what its models
 * are for instead.
 */
const NOT_FOR_BLOCKS: Readonly<Record<string, string>> = {
  pieces: 'the sample room’s pieces, read from beside the page',
  lights: 'the lights that burn with a fire, read from beside the page as the table draws one',
  chohan: 'the dressings of the chō-han table, which the app draws itself and no room ever holds',
  sicbo: 'the dish, cover and board rim of the sic bo table, which the app draws itself and no room ever holds',
};

describe('bundled models every seat reads for itself', () => {
  it.each([
    ['pieces', BUNDLED_PIECE_MODELS],
    ['lights', BUNDLED_LIGHT_MODELS],
  ])('name each file bundled for the %s by the SHA-256 of its bytes, and every file bundled', (folder, models) => {
    const files = readdirSync(join(ASSETS, 'models', folder)).filter((file) => file.endsWith('.glb'));
    expect(files.map((file) => file.replace(/\.glb$/, '')).sort()).toEqual(Object.keys(models).sort());
    for (const [name, identifier] of Object.entries(models)) {
      const bytes = readFileSync(join(ASSETS, bundledModelFileUrl(name as BundledModelName).replace(/^assets\//, '')));
      expect(createHash('sha256').update(bytes).digest('hex'), name).toBe(identifier);
    }
  });

  it('tell a bundled model by its identifier, and a model a seat added apart from them', () => {
    expect(isBundledModel(BUNDLED_PIECE_MODELS.goblin)).toBe(true);
    expect(bundledModelName(BUNDLED_PIECE_MODELS.goblin)).toBe('goblin');
    expect(isAppModel(BUNDLED_LIGHT_MODELS.light_torch)).toBe(true);
    expect(bundledModelName(BUNDLED_LIGHT_MODELS.light_torch)).toBe('light_torch');
    expect(isBundledModel('0'.repeat(64))).toBe(false);
    expect(bundledModelName('0'.repeat(64))).toBeNull();
  });
});

describe('bundled map models', () => {
  it('name each file blocks are drawn as by the SHA-256 of its bytes, and every such file bundled', () => {
    const files = readdirSync(join(ASSETS, 'models'), { withFileTypes: true })
      .filter((folder) => folder.isDirectory() && !(folder.name in NOT_FOR_BLOCKS))
      .flatMap((folder) =>
        readdirSync(join(ASSETS, 'models', folder.name))
          .filter((file) => file.endsWith('.glb'))
          .map((file) => join(ASSETS, 'models', folder.name, file))
      );
    const hashes = Object.fromEntries(
      files.map((file) => [
        basename(file, '.glb'),
        createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 16),
      ])
    );

    expect(hashes).toEqual(bundledMapModels());
  });

  it('know a map model by the bytes it was bundled with before as well, which a room saved then holds', () => {
    expect(isBundledMapModel('59e81a5a0dbf5933537ca0338160826fd1fbf75b4820fc70ac6d18015d9f23c3')).toBe(true);
    expect(isAppModel('59e81a5a0dbf5933537ca0338160826fd1fbf75b4820fc70ac6d18015d9f23c3')).toBe(true);
    expect(isAppModel(BUNDLED_PIECE_MODELS.goblin)).toBe(true);
    expect(isAppModel('0'.repeat(64))).toBe(false);
  });

  it('tell a map model by the first sixteen digits of its whole identifier, and nothing that is no whole hash', () => {
    const oak = bundledMapModels()['tree_oak'];

    expect(oak).toMatch(/^[0-9a-f]{16}$/);
    expect(isBundledMapModel(`${oak}${'f'.repeat(48)}`)).toBe(true);
    expect(isBundledMapModel(oak)).toBe(false);
    expect(isBundledMapModel(`${oak}${'0'.repeat(47)}`)).toBe(false);
    expect(isAppModel(oak)).toBe(false);
    expect(['tree_oak', BUNDLED_PIECE_MODELS.goblin, 'oak', oak].map(isAppModelTold)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it('tell a map model by its identifier alone, whatever name it was added under', () => {
    expect(isBundledMapModel(`${bundledMapModels()['tree_oak']}${'0'.repeat(48)}`)).toBe(true);
    expect(isBundledMapModel(BUNDLED_PIECE_MODELS.goblin)).toBe(false);
    expect(isBundledMapModel('0'.repeat(64))).toBe(false);
  });
});
