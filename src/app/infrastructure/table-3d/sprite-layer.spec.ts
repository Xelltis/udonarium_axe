import { GridType } from '@axe/domain/tabletop/grid-type';
import { GROUND_CHUNK_SAMPLE_COUNT, GROUND_CHUNK_SAMPLES } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { SHEET_LIFT_PX } from '@axe/domain/tabletop/world/block-faces';
import type { TableWorldSprite } from '@axe/domain/tabletop/world/table-sprites';
import { LYING_LIFT_PX } from '@axe/domain/tabletop/world/table-sprites';
import { HELD_OVER_FACES } from '@axe/infrastructure/table-3d/floor-order';
import { SHADOW_CASTERS_LAYER, SpriteLayer } from '@axe/infrastructure/table-3d/sprite-layer';
import { FrontSide, type Material, type Mesh, type MeshBasicNodeMaterial, Texture, Vector3 } from 'three/webgpu';
import { vi } from 'vitest';

/** A piece's picture standing up, turned to the eye. */
function standing(url: string): TableWorldSprite {
  return {
    id: `${url}-picture`,
    owner: url,
    kind: 'character',
    centre: { x: 50, y: 50, z: 25 },
    widthPx: 50,
    heightPx: 50,
    facing: 'eye',
    look: { kind: 'picture', url },
    brightness: 1,
    twoSided: false,
  };
}

/** The squares of a layer the camera sees, and the boards its pictures throw their shadows with. */
function partsOf(layer: SpriteLayer): { shown: number; casters: number; standing: number } {
  const meshes: Mesh[] = [];
  layer.group.traverse((object) => {
    if ((object as Mesh).isMesh) meshes.push(object as Mesh);
  });
  const drawn = (mesh: Mesh) => mesh.visible && (mesh.material as Material).visible;
  return {
    shown: meshes.filter((mesh) => drawn(mesh) && mesh.layers.isEnabled(0)).length,
    casters: meshes.filter(
      (mesh) => drawn(mesh) && mesh.layers.isEnabled(SHADOW_CASTERS_LAYER) && !mesh.layers.isEnabled(0)
    ).length,
    standing: meshes.filter((mesh) => mesh.visible && mesh.layers.isEnabled(0)).length,
  };
}

/** One side of a board standing up: its face wearing a picture, or its back in one colour. */
function side(id: string, look: TableWorldSprite['look'], opacity?: number): TableWorldSprite {
  return {
    id,
    owner: 'board',
    kind: 'white-board',
    centre: { x: 100, y: 100, z: 50 },
    widthPx: 200,
    heightPx: 100,
    facing: { across: { x: id.endsWith('#back') ? -1 : 1, y: 0, z: 0 }, down: { x: 0, y: 0, z: -1 } },
    look,
    brightness: 1,
    twoSided: false,
    ...(opacity === undefined ? {} : { opacity }),
  };
}

/** The material each sprite of a layer is drawn with, by the order they were laid in. */
function materialsOf(layer: SpriteLayer): MeshBasicNodeMaterial[] {
  return layer.group.children
    .filter((object) => (object as Mesh).isMesh)
    .map((object) => (object as Mesh).material as MeshBasicNodeMaterial);
}

describe('SpriteLayer', () => {
  it('draws a sprite of one colour in that colour at its opacity, with no picture, from its front only', () => {
    const asked: string[] = [];
    const layer = new SpriteLayer((url) => {
      asked.push(url);
      return new Texture();
    });

    layer.set([
      side('board#face', { kind: 'picture', url: 'blob:board' }),
      side('board#back', { kind: 'colour', colour: '#336699' }, 0.4),
    ]);
    const [face, back] = materialsOf(layer);

    expect([...new Set(asked)]).toEqual(['blob:board']);
    expect(back.map).toBeNull();
    expect(back.color.getHexString()).toBe('336699');
    expect(back.opacity).toBe(0.4);
    expect(back.transparent).toBe(true);
    expect(back.visible).toBe(true);
    expect([face.side, back.side]).toEqual([FrontSide, FrontSide]);
    expect(layer.casterCount).toBe(1);
  });

  it('stands no boards for the shadow of a picture that throws none, and stands them again once it throws one', () => {
    const layer = new SpriteLayer(() => new Texture());

    layer.set([{ ...standing('blob:hero'), throwsNoShadow: true }, standing('blob:other')]);
    expect(layer.casterCount).toBe(1);

    layer.set([standing('blob:hero'), standing('blob:other')]);
    expect(layer.casterCount).toBe(2);
  });

  it('draws both sides of a picture held upright nearer the eye than a block it stands against, over a sheet and under what lies on it, wherever the eye goes', () => {
    const layer = new SpriteLayer(() => new Texture());
    layer.set([
      side('board#face', { kind: 'picture', url: 'blob:board' }),
      side('board#back', { kind: 'colour', colour: '#336699' }, 0.4),
      standing('blob:piece'),
    ]);
    const [face, back, piece] = layer.group.children as Mesh[];
    const axes = { right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 0, z: 1 } };

    for (const z of [600, -400]) {
      layer.face(axes, { at: new Vector3(100, 50, z), looks: new Vector3(0, 0, -Math.sign(z)) });
      for (const mesh of [face, back]) {
        const nearer = Math.abs(mesh.position.z - 100);
        expect(Math.sign(mesh.position.z - 100)).toBe(Math.sign(z));
        expect(nearer).toBeGreaterThan(SHEET_LIFT_PX);
        expect(nearer).toBeLessThan(LYING_LIFT_PX);
        expect((mesh.material as Material).polygonOffsetUnits).toBe(HELD_OVER_FACES.polygonOffsetUnits);
      }
    }
    expect([(piece.material as Material).polygonOffset, piece.position.toArray()]).toEqual([false, [50, 25, 50]]);
  });

  it('turns the back of a board to look the other way from its face', () => {
    const layer = new SpriteLayer(() => new Texture());
    layer.set([
      side('board#face', { kind: 'picture', url: 'blob:board' }),
      side('board#back', { kind: 'colour', colour: '#336699' }),
    ]);
    const [face, back] = layer.group.children.filter((object) => (object as Mesh).isMesh);
    const out = (mesh: (typeof layer.group.children)[number]) => {
      mesh.updateMatrix();
      const m = mesh.matrix.elements;
      const length = Math.hypot(m[8], m[9], m[10]);
      return [m[8] / length, m[9] / length, m[10] / length];
    };

    // The face of a board standing along the east, read from the south, looks south: the scene's z.
    expect(out(face)[2]).toBeCloseTo(1, 6);
    expect(out(back)[2]).toBeCloseTo(-1, 6);
  });

  it('shares one material between the backs of one colour and opacity, and none between those that differ', () => {
    const layer = new SpriteLayer(() => new Texture());
    const back = (id: string, colour: string, opacity: number) =>
      side(`${id}#back`, { kind: 'colour', colour }, opacity);

    layer.set([
      back('a', '#336699', 0.4),
      back('b', '#336699', 0.4),
      back('c', '#336699', 0.8),
      back('d', '#993366', 0.4),
    ]);
    const [a, b, c, d] = materialsOf(layer);

    expect(b).toBe(a);
    expect(new Set([a, c, d]).size).toBe(3);
  });

  it('draws a picture as nothing until it has come, with the shadow it throws, though it stands in the scene, and shows it once it has', () => {
    const pictures = new Map<string, Texture>();
    const layer = new SpriteLayer((url) => {
      let picture = pictures.get(url);
      if (!picture) pictures.set(url, (picture = new Texture()));
      return picture;
    });

    layer.set([standing('knight.webp'), standing('golem.webp')]);
    expect(partsOf(layer)).toEqual({ shown: 0, casters: 0, standing: 2 });

    pictures.get('knight.webp')!.image = { width: 2, height: 2 };
    layer.picturesCame();
    expect(partsOf(layer)).toEqual({ shown: 1, casters: 2, standing: 2 });

    pictures.get('golem.webp')!.image = { width: 2, height: 2 };
    layer.picturesCame();
    expect(partsOf(layer)).toEqual({ shown: 2, casters: 4, standing: 2 });
  });

  it('tells a picture a standing piece throws its shadow with from one a piece lying down wears', () => {
    const pictures = new Map<string, Texture>();
    const layer = new SpriteLayer((url) => {
      let picture = pictures.get(url);
      if (!picture) pictures.set(url, (picture = new Texture()));
      return picture;
    });
    const lying: TableWorldSprite = {
      ...standing('card.webp'),
      facing: { across: { x: 1, y: 0, z: 0 }, down: { x: 0, y: 1, z: 0 } },
    };

    layer.set([standing('knight.webp'), lying]);
    for (const picture of pictures.values()) picture.image = { width: 2, height: 2 };
    layer.picturesCame();

    expect(layer.throwsShadowWith(pictures.get('knight.webp')!)).toBe(true);
    expect(layer.throwsShadowWith(pictures.get('card.webp')!)).toBe(false);
  });

  it('shows nothing again once it is let go of, as pictures still coming arrive', () => {
    const picture = new Texture();
    const layer = new SpriteLayer(() => picture);
    layer.set([standing('knight.webp')]);

    layer.dispose();
    picture.image = { width: 2, height: 2 };
    layer.picturesCame();

    expect(partsOf(layer).shown).toBe(0);
  });

  it('lays a range over the raised ground under its box, made anew only as the ground or its box changes, and flat again once the ground is flat', () => {
    const layer = new SpriteLayer(() => new Texture());
    const range: TableWorldSprite = {
      id: 'range#picture',
      owner: 'range',
      kind: 'range',
      centre: { x: 25, y: 25, z: 0.25 },
      widthPx: 30,
      heightPx: 30,
      facing: { across: { x: 1, y: 0, z: 0 }, down: { x: 0, y: 1, z: 0 } },
      look: { kind: 'picture', url: 'blob:range' },
      brightness: 1,
      twoSided: false,
      order: 0.25,
      drapes: { liftPx: 0.25 },
    };
    const heights = new Int16Array(GROUND_CHUNK_SAMPLE_COUNT);
    heights[1 * GROUND_CHUNK_SAMPLES + 1] = 64;
    const floor = {
      surface: groundSurfaceOf([{ cx: 0, cy: 0, heights, paint: null }]),
      gridSize: 50,
      gridType: GridType.SQUARE,
    };
    const laid = () => layer.group.children[0] as Mesh;
    const highest = () => {
      const positions = laid().geometry.getAttribute('position');
      return Math.max(...Array.from({ length: positions.count }, (_, at) => positions.getY(at)));
    };

    layer.set([range]);
    const square = laid().geometry;
    expect(square.getAttribute('position').count).toBe(4);

    layer.setGround(floor);
    layer.set([range]);
    const draped = laid().geometry;
    expect(draped).not.toBe(square);
    expect(highest()).toBeCloseTo(50.25);
    expect(laid().position.toArray()).toEqual([0, 0, 0]);

    layer.setGround({ ...floor });
    layer.set([range]);
    expect(laid().geometry).toBe(draped);

    layer.setGround(null);
    layer.set([range]);
    expect(laid().geometry).toBe(square);
  });

  describe('a picture with effects laid on it', () => {
    /** A piece's picture with effects laid on it, standing or lying flat for them. */
    function effected(url: string, code: string, lying = false): TableWorldSprite {
      return { ...standing(url), pictureEffects: { code, lying } };
    }
    /** The meshes of a layer's sprites, by the order they were laid in, each with the halo under it, if any. */
    function meshesOf(layer: SpriteLayer): { mesh: Mesh; halo: Mesh | undefined }[] {
      return layer.group.children
        .filter((object) => (object as Mesh).isMesh)
        .map((object) => ({
          mesh: object as Mesh,
          halo: object.children.find((child) => (child as Mesh).isMesh) as Mesh,
        }));
    }

    it('leaves a picture with none drawn as it always was, apart from those with effects', () => {
      const layer = new SpriteLayer(() => new Texture());

      layer.set([
        { ...standing('blob:hero'), id: 'plain' },
        { ...standing('blob:hero'), id: 'alike' },
        { ...effected('blob:hero', 'color:mono'), id: 'mono' },
      ]);
      const [plain, alike, mono] = meshesOf(layer);

      expect(alike.mesh.material).toBe(plain.mesh.material);
      expect(mono.mesh.material).not.toBe(plain.mesh.material);
      const material = plain.mesh.material as MeshBasicNodeMaterial;
      expect([material.positionNode, material.opacityNode]).toEqual([null, null]);
      expect([plain.mesh.frustumCulled, mono.mesh.frustumCulled]).toEqual([true, false]);
      expect(layer.effectsWrittenFor('plain')).toBeNull();
      expect(layer.effectsWrittenFor('mono')).not.toBeNull();
      expect(layer.effectedCount).toBe(1);
    });

    it('shares one material between pictures with the same effects lying the same way, and none otherwise', () => {
      const layer = new SpriteLayer(() => new Texture());
      const one = (id: string, code: string, lying = false) => ({ ...effected('blob:hero', code, lying), id });

      layer.set([
        one('a', 'color:mono'),
        one('b', 'color:mono'),
        one('c', 'color:sepia'),
        one('d', 'color:mono', true),
      ]);
      const [a, b, c, d] = meshesOf(layer).map(({ mesh }) => mesh.material);

      expect(b).toBe(a);
      expect(new Set([a, c, d]).size).toBe(3);
    });

    it('draws a halo under a picture whose edge glows, at its place in the order, and lets it go with the picture', () => {
      const layer = new SpriteLayer(() => new Texture());
      const lying: TableWorldSprite = {
        ...effected('blob:card', 'glow:yellow', true),
        id: 'flat#picture',
        facing: { across: { x: 1, y: 0, z: 0 }, down: { x: 0, y: 1, z: 0 } },
        order: 3,
      };

      layer.set([effected('blob:hero', 'glow:yellow'), effected('blob:other', 'color:mono'), lying]);
      const [glowing, plain, flat] = meshesOf(layer);

      expect(glowing.halo).toBeDefined();
      expect(plain.halo).toBeUndefined();
      expect(glowing.halo!.id).toBeLessThan(glowing.mesh.id);
      expect(glowing.halo!.renderOrder).toBe(glowing.mesh.renderOrder);
      expect(flat.halo!.renderOrder).toBe(flat.mesh.renderOrder);
      expect(flat.mesh.renderOrder).toBeGreaterThan(glowing.mesh.renderOrder);
      expect((glowing.halo!.material as MeshBasicNodeMaterial).depthWrite).toBe(false);

      const disposed = vi.fn();
      (glowing.halo!.material as MeshBasicNodeMaterial).addEventListener('dispose', disposed);
      layer.set([effected('blob:other', 'color:mono')]);
      expect(disposed).toHaveBeenCalled();
    });

    it('has the halo dressed as light it gives off, which no darkness dims, and the picture as it is drawn', () => {
      const dressed: [MeshBasicNodeMaterial, string][] = [];
      const layer = new SpriteLayer(
        () => new Texture(),
        (material, taking) => dressed.push([material, taking])
      );

      layer.set([effected('blob:hero', 'glow:yellow')]);
      const [glowing] = meshesOf(layer);

      expect(dressed).toEqual([
        [glowing.mesh.material, 'unlit'],
        [glowing.halo!.material, 'glow'],
      ]);
    });

    it('keeps the table drawn while a shown picture’s effects move, thirty times a second where it is drawn lightly', () => {
      const layer = new SpriteLayer(() => new Texture());

      layer.set([effected('blob:hero', 'color:mono glow:red')]);
      expect(layer.advance(100)).toBe(false);

      layer.set([effected('blob:hero', 'motion:tremble')]);
      expect(layer.advance(100)).toBe(true);
      layer.setEffectDetail('light');
      expect(layer.advance(116)).toBe('slowly');

      layer.set([{ ...effected('blob:hero', 'motion:tremble'), hidden: true }]);
      expect(layer.advance(133)).toBe(false);
      expect(layer.effectedCount).toBe(0);
    });

    it('moves the effects to each moment it is advanced to, and holds them in their still look while motion is held', () => {
      const layer = new SpriteLayer(() => new Texture());
      const sprite = effected('blob:hero', 'motion:sway');
      layer.set([sprite]);

      layer.advance(500);
      expect(layer.effectsWrittenFor(sprite.id)!.shift[3]).toBeCloseTo((7 * Math.PI) / 180, 6);

      expect(layer.setEffectsMoving(false)).toBe(true);
      expect(layer.effectsWrittenFor(sprite.id)!.shift[3]).toBe(0);
      expect(layer.advance(1500)).toBe(false);
      expect(layer.effectsWrittenFor(sprite.id)!.shift[3]).toBe(0);
      expect(layer.setEffectsMoving(false)).toBe(false);

      layer.setEffectsMoving(true);
      layer.advance(1500);
      expect(layer.effectsWrittenFor(sprite.id)!.shift[3]).toBeCloseTo((-7 * Math.PI) / 180, 6);
    });

    it('starts a picture laid with effects at the moment the others are at', () => {
      const layer = new SpriteLayer(() => new Texture());
      layer.set([{ ...effected('blob:hero', 'motion:sway'), id: 'first' }]);
      layer.advance(500);

      layer.set([
        { ...effected('blob:hero', 'motion:sway'), id: 'first' },
        { ...effected('blob:other', 'motion:sway'), id: 'later' },
      ]);

      expect(layer.effectsWrittenFor('later')!.shift).toEqual(layer.effectsWrittenFor('first')!.shift);
    });

    it('reads the glowing edges from fewer points once drawn lightly, with materials made again for it', () => {
      const layer = new SpriteLayer(() => new Texture());
      const sprite = effected('blob:hero', 'glow:yellow');
      layer.set([sprite]);
      const [full] = meshesOf(layer);

      layer.setEffectDetail('light');
      const [light] = meshesOf(layer);

      expect(light.mesh.material).not.toBe(full.mesh.material);
      expect(light.halo).toBeDefined();
    });
  });

  it('draws every picture by the same nodes, whichever it shows and however dim, so one shader draws them all', () => {
    const layer = new SpriteLayer(() => new Texture());
    layer.set([
      standing('knight.png'),
      standing('goblin.png'),
      { ...standing('wizard.png'), brightness: 0.5 },
      { ...standing('orc.png'), brightness: 0.8 },
    ]);

    const [knight, goblin, wizard, orc] = materialsOf(layer);
    expect(knight.colorNode).not.toBeNull();
    expect(goblin.colorNode).toBe(knight.colorNode);
    expect(goblin.map).not.toBe(knight.map);
    expect(orc.colorNode).toBe(wizard.colorNode);
    expect(wizard.colorNode).not.toBe(knight.colorNode);
    expect([knight, wizard, orc].map((material) => material.userData['brightness'])).toEqual([1, 0.5, 0.8]);
    layer.dispose();
  });
});
