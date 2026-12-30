import { existsSync } from 'node:fs';

import { GROUND_FACE_PICTURES } from '@axe/domain/tabletop/ground/ground-face-pictures';
import { GROUND_FACES } from '@axe/domain/tabletop/ground/ground-treads';
import type { GroundFaceMesh } from '@axe/domain/tabletop/world/stepped-ground-mesh';
import { GroundFacesLayer } from '@axe/infrastructure/table-3d/ground-faces';
import { type Mesh, Texture } from 'three/webgpu';

const drop = (face: GroundFaceMesh['face']): GroundFaceMesh => ({
  face,
  points: Float32Array.from([0, 0, 0, 50, 0, 0, 50, 0, 100]),
  normals: Float32Array.from([0, 1, 0, 0, 1, 0, 0, 1, 0]),
  uvs: Float32Array.from([0, 0, 1, 0, 1, 2]),
  tones: Float32Array.from([0.6, 0.6, 1]),
  triangles: Uint32Array.from([0, 1, 2]),
});

describe('GroundFacesLayer', () => {
  const layerWith = () => {
    const [asked, covered] = [vi.fn((_: string) => new Texture()), vi.fn()];
    return { asked, covered, layer: new GroundFacesLayer({ pictureOf: asked, cover: covered }) };
  };

  it('draws each kind of face in one go in its own picture, its heights upright in the scene, under the same veil', () => {
    const { asked, covered, layer } = layerWith();
    expect(layer.set([drop('rock'), drop('timber')])).toBe(true);
    expect(asked.mock.calls.map(([url]) => url)).toEqual([GROUND_FACE_PICTURES.rock, GROUND_FACE_PICTURES.timber]);
    expect(covered).toHaveBeenCalledTimes(2);
    const [mesh] = layer.group.children as Mesh[];
    expect([...mesh.geometry.getAttribute('position').array]).toEqual([0, 0, 0, 50, 0, 0, 50, 100, 0]);
    expect([...mesh.geometry.getAttribute('normal').array].slice(0, 3)).toEqual([0, 0, 1]);
    expect([mesh.castShadow, mesh.receiveShadow]).toEqual([true, true]);
  });

  it('keeps the stuff of a face from one shape of the ground to the next, and lets go of the shape before', () => {
    const { asked, layer } = layerWith();
    const first = [drop('rock')];
    layer.set(first);
    const { geometry } = layer.group.children[0] as Mesh;
    const gone = vi.fn();
    geometry.addEventListener('dispose', gone);
    expect(layer.set(first)).toBe(false);
    expect(layer.set([drop('rock')])).toBe(true);
    expect(gone).toHaveBeenCalledTimes(1);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(layer.set([])).toBe(true);
    expect(layer.set([])).toBe(false);
    expect(layer.group.children).toEqual([]);
  });

  it('has a picture kept for every kind of face', () => {
    for (const face of GROUND_FACES)
      expect(existsSync(`src/${GROUND_FACE_PICTURES[face].replace(/^\.?\//, '')}`)).toBe(true);
  });
});
