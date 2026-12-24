import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { BATTLEFIELD_CLIMATE_IDS } from '@axe/domain/tabletop/battlefield/battlefield-climate';
import { battlefieldGroves, battlefieldLookOf } from '@axe/domain/tabletop/battlefield/battlefield-look';
import {
  BATTLEFIELD_MODEL_FILES,
  battlefieldModelUrl,
  isBattlefieldModel,
} from '@axe/domain/tabletop/battlefield/battlefield-model-files';
import {
  BATTLEFIELD_MODEL_IDS,
  BATTLEFIELD_MODEL_SIZES,
  type BattlefieldModelId,
} from '@axe/domain/tabletop/battlefield/battlefield-models';
import { FIELD_SEASONS } from '@axe/domain/tabletop/field/field-models';

const FOLDER = join(process.cwd(), 'src/assets/models/battlefield');

/** The heaviest all the models of a battlefield may be together, in bytes. */
const MOST_BYTES = 2.5 * 1024 * 1024;

/** The document of a glb file, which its meshes and what its scene says are read from. */
function documentOf(id: string) {
  const bytes = readFileSync(join(FOLDER, `${id}.glb`));
  return JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
}

/** The corners of the box round the meshes of a model as it stands, read off its accessors. */
function boxOf(id: string): { low: number[]; high: number[] } {
  const gltf = documentOf(id);
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  const walk = (index: number, scale: number[], offset: number[]) => {
    const node = gltf.nodes[index];
    const own = node.scale ?? [1, 1, 1];
    const moved = offset.map((value, axis) => value + (node.translation?.[axis] ?? 0) * scale[axis]);
    const here = scale.map((value, axis) => value * own[axis]);
    for (const { attributes } of node.mesh === undefined ? [] : gltf.meshes[node.mesh].primitives) {
      const { min, max, normalized, componentType } = gltf.accessors[attributes.POSITION];
      const whole = normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[componentType as 5120] : 1;
      for (let axis = 0; axis < 3; axis++) {
        const ends = [min[axis], max[axis]].map((value) => moved[axis] + (value / whole) * here[axis]);
        low[axis] = Math.min(low[axis], ...ends);
        high[axis] = Math.max(high[axis], ...ends);
      }
    }
    for (const child of node.children ?? []) walk(child, here, moved);
  };
  for (const root of gltf.scenes[gltf.scene ?? 0].nodes) walk(root, [1, 1, 1], [0, 0, 0]);
  return { low, high };
}

/** What the scene of a model says of how it is fitted to the block that stands for it. */
function fitOf(id: string): unknown {
  const gltf = documentOf(id);
  return gltf.scenes[gltf.scene ?? 0].extras;
}

/** The model a file is made to the measures of: that of a season or of a land to those of the ordinary one. */
function madeAs(file: string): BattlefieldModelId {
  return file.replace(/(Spring|Autumn|Winter|Snow|Desert|Marsh|Burnt|Volcano)$/, '') as BattlefieldModelId;
}

describe('the bundled models of a battlefield', () => {
  it('has every model it names bundled, and nothing bundled it does not name', () => {
    expect(readdirSync(FOLDER).sort()).toEqual(BATTLEFIELD_MODEL_FILES.map((id) => `${id}.glb`).sort());
    expect(BATTLEFIELD_MODEL_FILES).toEqual(expect.arrayContaining([...BATTLEFIELD_MODEL_IDS]));
  });

  it('has the groves of every season and land among them, and the mountains of every land', () => {
    const looks = [
      ...FIELD_SEASONS.map((season) => battlefieldLookOf('green', season)),
      ...BATTLEFIELD_CLIMATE_IDS.map((climate) => battlefieldLookOf(climate, '')),
    ];
    const groves = looks.map((look) => battlefieldGroves(look, isBattlefieldModel)!);

    expect(new Set(groves.map(({ single }) => single)).size).toBe(7);
    expect(new Set(groves.map(({ quad }) => quad)).size).toBe(7);
    for (const { mountains } of looks) {
      for (const size of ['crag', 'low', 'high', 'great']) {
        expect(isBattlefieldModel(`mount_${size}${mountains}`), `${size} ${mountains}`).toBe(true);
      }
    }
  });

  it('is served from beside the page, and tells its own names from any other', () => {
    expect(battlefieldModelUrl('grove_quadWinter')).toBe('assets/models/battlefield/grove_quadWinter.glb');
    expect(isBattlefieldModel('grove_quadWinter')).toBe(true);
    expect(isBattlefieldModel('grove_quadSummer')).toBe(false);
  });

  it('is made to the measures its blocks are laid to, a building filling the whole of its own', () => {
    for (const file of BATTLEFIELD_MODEL_FILES) {
      const { wide, deep, tall, fit } = BATTLEFIELD_MODEL_SIZES[madeAs(file)];
      const { low, high } = boxOf(file);
      const [across, up, along] = high.map((value, axis) => value - low[axis]);
      if (fit === 'stretch') {
        expect([across, along, up], file).toEqual([wide, deep, tall].map((size) => expect.closeTo(size, 2)));
      } else {
        expect(up, file).toBeLessThanOrEqual(tall + 0.005);
        expect(up, file).toBeGreaterThan(tall * 0.75);
        expect(Math.max(-low[0], high[0]) * 2, file).toBeLessThanOrEqual(wide * 1.15);
        expect(Math.max(-low[2], high[2]) * 2, file).toBeLessThanOrEqual(deep * 1.15);
      }
    }
  });

  it('stands on the ground, with none of it below', () => {
    for (const file of BATTLEFIELD_MODEL_FILES) {
      const [, foot] = boxOf(file).low;
      expect(foot, file).toBeGreaterThan(-0.0005);
      expect(foot, file).toBeLessThan(0.005);
    }
  });

  it('says how it is fitted: a building stretched to its lot, all else laid a copy to a cell as tall as made', () => {
    for (const file of BATTLEFIELD_MODEL_FILES) {
      const stretched = BATTLEFIELD_MODEL_SIZES[madeAs(file)].fit === 'stretch';
      expect(fitOf(file), file).toEqual(stretched ? { fit: 'stretch' } : { fit: 'tile', height: 'made' });
    }
  });

  it('weighs no more than it is allowed to altogether', () => {
    const bytes = BATTLEFIELD_MODEL_FILES.reduce((sum, id) => sum + statSync(join(FOLDER, `${id}.glb`)).size, 0);

    expect(bytes).toBeLessThanOrEqual(MOST_BYTES);
  });
});
