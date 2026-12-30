import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { bundledModelFileUrl, bundledModelName } from '@axe/core/storage/bundled-models';
import { LIGHT_SKIN_ASSET_URLS, LIGHT_SKIN_IDS, lightModelOf } from '@axe/domain/media/light-skins';
import { describe, expect, it } from 'vitest';

interface Gltf {
  nodes: { mesh: number; extras?: { flame?: number[] } }[];
  meshes: { primitives: { attributes: { POSITION: number } }[] }[];
  accessors: { min?: number[]; max?: number[] }[];
}

/** What a glb file says of its model, without its bytes. */
function readGltf(url: string): Gltf {
  const bytes = readFileSync(join(process.cwd(), 'src', url));
  return JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8')) as Gltf;
}

describe('lightModelOf', () => {
  const modelled = LIGHT_SKIN_IDS.filter((skin) => lightModelOf(LIGHT_SKIN_ASSET_URLS[skin]) !== null);

  it('has a model for each picture of a light that burns with an open fire, and none for any other', () => {
    expect(modelled).toEqual(['light_campfire', 'light_torch', 'light_sconce', 'light_brazier']);
    expect(lightModelOf('')).toBeNull();
    expect(lightModelOf('a-picture-of-the-room')).toBeNull();
  });

  it.each(modelled)('stands %s as tall as its model is made without its flames, inside a cell', (skin) => {
    const { identifier, heightCells } = lightModelOf(LIGHT_SKIN_ASSET_URLS[skin])!;
    const gltf = readGltf(bundledModelFileUrl(bundledModelName(identifier)!));
    const boxes = gltf.nodes
      .filter((node) => !node.extras?.flame)
      .flatMap((node) => gltf.meshes[node.mesh].primitives)
      .map(({ attributes }) => gltf.accessors[attributes.POSITION]);
    const reach = (axis: number) =>
      Math.max(...boxes.map(({ max }) => max![axis])) - Math.min(...boxes.map(({ min }) => min![axis]));

    expect(gltf.nodes.some((node) => node.extras?.flame)).toBe(true);
    expect(Math.abs(reach(1) - heightCells)).toBeLessThan(0.005);
    expect(Math.max(reach(0), reach(2))).toBeLessThanOrEqual(1);
  });

  it('knows how far behind its middle the back of the one made to hang on a wall is', () => {
    const { identifier, backCells } = lightModelOf(LIGHT_SKIN_ASSET_URLS.light_sconce)!;
    const gltf = readGltf(bundledModelFileUrl(bundledModelName(identifier)!));
    const planks = gltf.meshes[gltf.nodes[0].mesh].primitives[0].attributes.POSITION;

    expect(Math.abs(backCells! + gltf.accessors[planks].min![2])).toBeLessThan(0.002);
    expect(modelled.filter((skin) => lightModelOf(LIGHT_SKIN_ASSET_URLS[skin])!.backCells !== undefined)).toEqual([
      'light_sconce',
    ]);
  });
});
