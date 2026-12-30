import { AS_MADE } from '@axe/domain/tabletop/model-look';
import { ModelEffectNodes } from '@axe/infrastructure/table-3d/model-effect-nodes';
import {
  drawnPicturesOf,
  isMToon,
  madeMaterialOf,
  putOutMaterial,
  sceneMaterialFor,
  wearPictureEffects,
} from '@axe/infrastructure/table-3d/model-materials';
import { materialEmissive } from 'three/tsl';
import {
  DoubleSide,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  MeshLambertNodeMaterial,
  MeshStandardMaterial,
  MeshStandardNodeMaterial,
  MeshToonNodeMaterial,
  Texture,
} from 'three/webgpu';

describe('madeMaterialOf', () => {
  it('keeps what a material was made of, told by its name or by where it stands among the model’s', () => {
    const picture = new Texture();
    const bumps = new Texture();
    const armour = new MeshStandardMaterial({ color: '#336699', map: picture, normalMap: bumps, metalness: 0.9 });
    armour.name = 'Armour';

    const made = madeMaterialOf(armour, 3);

    expect(made).toMatchObject({ key: 'Armour', map: picture, normalMap: bumps, metalness: 0.9, roughness: 1 });
    expect(made.color.getHexString()).toBe('336699');
    expect(made.pictures).toEqual([picture, bumps]);
    expect(madeMaterialOf(new MeshStandardMaterial(), 3).key).toBe('#3');
  });

  it('takes a material made unlit as one of no metal, rough all over', () => {
    expect(madeMaterialOf(new MeshBasicMaterial({ color: '#ff0000' }), 0)).toMatchObject({
      metalness: 0,
      roughness: 1,
      emissiveIntensity: 1,
    });
  });
});

describe('putOutMaterial', () => {
  it('gives off no glow, in the colour its extras say it has cold', () => {
    const glow = new Texture();
    const ember = new MeshStandardMaterial({ color: '#000000', emissive: '#ffffff', emissiveMap: glow });
    ember.userData = { cold: [0.2, 0.4, 0.6] };

    const out = putOutMaterial(madeMaterialOf(ember, 0));

    expect(out.emissive.getHex()).toBe(0);
    expect(drawnPicturesOf(out, 'full', true)).toEqual([]);
    expect(out.color.toArray()).toEqual([0.2, 0.4, 0.6]);
    expect(sceneMaterialFor(out, AS_MADE, '', 'full', true).emissive.getHex()).toBe(0);
  });

  it('keeps its own colour where its extras say none, or say what is no colour', () => {
    const stock = new MeshStandardMaterial({ color: '#336699', emissive: '#ffffff' });
    expect(putOutMaterial(madeMaterialOf(stock, 0)).color.getHexString()).toBe('336699');
    stock.userData = { cold: [1, 'red'] };
    expect(putOutMaterial(madeMaterialOf(stock, 0)).color.getHexString()).toBe('336699');
  });
});

describe('drawnPicturesOf', () => {
  const [colour, bumps, shine, glow] = [new Texture(), new Texture(), new Texture(), new Texture()];
  const made = madeMaterialOf(
    new MeshStandardMaterial({
      map: colour,
      normalMap: bumps,
      metalnessMap: shine,
      roughnessMap: shine,
      emissive: '#ff2bd6',
      emissiveMap: glow,
    }),
    0
  );

  it('draws the colour alone at plain detail, and the bumps and the shine as well at full', () => {
    expect(drawnPicturesOf(made, 'plain', false)).toEqual([colour]);
    expect(drawnPicturesOf(made, 'full', false)).toEqual([colour, bumps, shine, shine]);
  });

  it('draws the picture of a glow only where the glow is kept', () => {
    expect(drawnPicturesOf(made, 'plain', true)).toEqual([colour, glow]);
    const glowless = madeMaterialOf(new MeshStandardMaterial({ map: colour, emissiveMap: glow }), 0);
    expect(drawnPicturesOf(glowless, 'plain', true)).toEqual([colour]);
  });
});

describe('sceneMaterialFor', () => {
  /** A material made as the scene's own, read as any of its kinds is. */
  const drawn = (...args: Parameters<typeof sceneMaterialFor>) =>
    sceneMaterialFor(...args) as unknown as MeshStandardNodeMaterial & MeshLambertNodeMaterial & MeshToonNodeMaterial;

  const picture = new Texture();
  const bumps = new Texture();
  const shine = new Texture();
  const armour = () =>
    madeMaterialOf(
      new MeshStandardMaterial({
        color: '#808080',
        map: picture,
        normalMap: bumps,
        metalnessMap: shine,
        roughnessMap: shine,
        metalness: 0.8,
        roughness: 0.4,
      }),
      0
    );

  it('keeps the metal, the roughness and the bumps of a model drawn as it was made at full detail', () => {
    const material = drawn(armour(), AS_MADE, '', 'full', false);

    expect(material).toBeInstanceOf(MeshStandardNodeMaterial);
    expect(material).toMatchObject({
      map: picture,
      normalMap: bumps,
      metalnessMap: shine,
      roughnessMap: shine,
      metalness: 0.8,
      roughness: 0.4,
    });
  });

  it('lights it evenly at plain detail and where it is drawn matt, with its colour and picture alone', () => {
    for (const material of [
      drawn(armour(), AS_MADE, '', 'plain', false),
      drawn(armour(), AS_MADE, 'matte', 'full', false),
    ]) {
      expect(material).toBeInstanceOf(MeshLambertNodeMaterial);
      expect(material.map).toBe(picture);
      expect((material as MeshLambertNodeMaterial).normalMap).toBeNull();
    }
  });

  it('shades a figure in flat bands, with its bumps at full detail alone', () => {
    const full = drawn(armour(), AS_MADE, 'toon', 'full', false);
    const plain = drawn(armour(), AS_MADE, 'toon', 'plain', false);

    expect(full).toBeInstanceOf(MeshToonNodeMaterial);
    expect((full as MeshToonNodeMaterial).normalMap).toBe(bumps);
    expect(plain).toBeInstanceOf(MeshToonNodeMaterial);
    expect((plain as MeshToonNodeMaterial).normalMap).toBeNull();
  });

  it('tints its own colour, or takes the tint alone and no picture where it is drawn plain', () => {
    const tinted = drawn(armour(), { ...AS_MADE, tint: '#ff0000' }, '', 'full', false);
    const plain = drawn(armour(), { ...AS_MADE, tint: '#ff0000', plain: true }, '', 'full', false);
    const bare = drawn(armour(), { ...AS_MADE, plain: true }, '', 'full', false);

    expect(tinted.color.getHexString()).toBe('800000');
    expect(tinted.map).toBe(picture);
    expect(plain.color.getHexString()).toBe('ff0000');
    expect(plain.map).toBeNull();
    expect((plain as MeshStandardNodeMaterial).metalnessMap).toBeNull();
    expect((plain as MeshStandardNodeMaterial).normalMap).toBe(bumps);
    expect(bare.color.getHexString()).toBe('808080');
  });

  it('takes the metal and the roughness its piece sets in place of the model’s own and their pictures', () => {
    const set = drawn(armour(), { ...AS_MADE, metalness: 0, roughness: 1 }, '', 'full', false);

    expect(set).toMatchObject({ metalness: 0, roughness: 1, metalnessMap: null, roughnessMap: null });
  });

  it('lets light through as far as its piece sets, on top of how far it was made to', () => {
    const made = madeMaterialOf(new MeshStandardMaterial({ transparent: true, opacity: 0.8 }), 0);

    expect(drawn(made, { ...AS_MADE, opacity: 0.5 }, '', 'full', false)).toMatchObject({
      transparent: true,
      opacity: 0.4,
    });
    expect(drawn(armour(), { ...AS_MADE, opacity: 0.5 }, '', 'full', false)).toMatchObject({
      transparent: true,
      opacity: 0.5,
    });
    expect(drawn(armour(), AS_MADE, '', 'full', false).transparent).toBe(false);
  });

  it('leaves a material its piece has left undrawn out, and names each by its key', () => {
    expect(drawn(armour(), { ...AS_MADE, hidden: true }, '', 'full', false).visible).toBe(false);
    expect(drawn(armour(), AS_MADE, '', 'full', false)).toMatchObject({ visible: true, name: '#0' });
  });

  describe('with a material made to glow', () => {
    const glowPicture = new Texture();
    const neon = () =>
      madeMaterialOf(
        new MeshStandardMaterial({ emissive: '#ff2bd6', emissiveMap: glowPicture, emissiveIntensity: 3 }),
        0
      );

    it('keeps the glow of one of the app’s own, as strong as it was made, with the picture it glows in', () => {
      for (const detail of ['full', 'plain'] as const) {
        const material = drawn(neon(), AS_MADE, '', detail, true);
        expect(material.emissive.getHexString()).toBe('ff2bd6');
        expect(material.emissiveMap).toBe(glowPicture);
        expect(material.emissiveIntensity).toBe(3);
      }
    });

    it('draws a model brought in without the glow it was made with, lest it stand out of the dark', () => {
      const material = drawn(neon(), AS_MADE, '', 'full', false);

      expect(material.emissive.getHex()).toBe(0);
      expect(material.emissiveMap).toBeNull();
    });

    it('gives off the glow its piece sets, whichever the model, in that colour alone', () => {
      const look = { ...AS_MADE, glow: '#00ff00', glowStrength: 2 };
      for (const ownGlow of [true, false]) {
        const material = drawn(neon(), look, '', 'full', ownGlow);
        expect(material.emissive.getHexString()).toBe('00ff00');
        expect(material.emissiveMap).toBeNull();
        expect(material.emissiveIntensity).toBe(2);
      }
    });

    it('sets how strong a glow kept is given off, where its piece sets only that', () => {
      const material = drawn(neon(), { ...AS_MADE, glowStrength: 0.5 }, '', 'full', true);

      expect(material.emissive.getHexString()).toBe('ff2bd6');
      expect(material.emissiveIntensity).toBe(0.5);
    });
  });

  describe('with a material a VRM was made with in MToon', () => {
    /** A stand-in for MToon, with a picture, and an outline of its own where asked. */
    function mtoon(outline = false): MeshStandardMaterial {
      const material = new MeshStandardMaterial({ color: '#ffcccc', map: new Texture() });
      Object.defineProperty(material, 'isMToonMaterial', { value: true });
      Object.assign(material, { isOutline: outline });
      return material;
    }

    it('draws it as a figure, with its colour and its picture, unless another finish is chosen', () => {
      const made = madeMaterialOf(mtoon(), 0);

      expect(made).toMatchObject({ toon: true });
      expect(sceneMaterialFor(made, AS_MADE, '', 'full', false)).toBeInstanceOf(MeshToonNodeMaterial);
      expect(sceneMaterialFor(made, AS_MADE, '', 'plain', false)).toBeInstanceOf(MeshToonNodeMaterial);
      expect(drawn(made, AS_MADE, '', 'full', false)).toMatchObject({ map: made.map });
      expect(drawn(made, AS_MADE, '', 'full', false).color.getHexString()).toBe('ffcccc');
      expect(sceneMaterialFor(made, AS_MADE, 'matte', 'full', false)).toBeInstanceOf(MeshLambertNodeMaterial);
    });

    it('leaves the outline MToon draws undrawn, as nothing else draws it', () => {
      expect(sceneMaterialFor(madeMaterialOf(mtoon(true), 1), AS_MADE, '', 'full', false).visible).toBe(false);
      expect(madeMaterialOf(mtoon(true), 1)).toMatchObject({ outline: true });
    });

    it('tells MToon, as a node material or not, from any other material', () => {
      const node = new MeshStandardMaterial();
      Object.defineProperty(node, 'isMToonNodeMaterial', { value: true });

      expect(isMToon(mtoon())).toBe(true);
      expect(isMToon(node)).toBe(true);
      expect(isMToon(new MeshStandardMaterial())).toBe(false);
    });
  });
});

describe('wearPictureEffects', () => {
  /** A material of a model as the scene makes it, its colour taken from the corners of its shapes. */
  function made(fields: ConstructorParameters<typeof MeshStandardNodeMaterial>[0] = {}): MeshStandardNodeMaterial {
    return new MeshStandardNodeMaterial({ vertexColors: true, ...fields });
  }

  it('changes its colour, the corners’ with it, and leaves it solid where nothing may fade it', () => {
    const material = made();

    const depth = wearPictureEffects(material, new ModelEffectNodes({ code: 'color:mono motion:hop', others: 1 }));

    expect(depth).toBeNull();
    expect(material.colorNode).not.toBeNull();
    expect(material.vertexColors).toBe(false);
    expect([material.transparent, material.opacityNode, material.alphaTestNode]).toEqual([false, null, null]);
    expect(material.emissiveNode).toBeNull();
  });

  it('draws one that may fade see-through, first drawn by a material that says where it lies and gives no colour', () => {
    const material = made({ side: DoubleSide });

    const depth = wearPictureEffects(material, new ModelEffectNodes({ code: '', others: 0.5 }))!;

    expect(material.transparent).toBe(true);
    expect(material.opacityNode).not.toBeNull();
    expect(material.depthWrite).toBe(true);
    expect(depth).toBeInstanceOf(MeshBasicNodeMaterial);
    expect(depth).toMatchObject({
      colorWrite: false,
      depthWrite: true,
      transparent: true,
      side: DoubleSide,
      visible: true,
    });
    expect(depth.polygonOffsetFactor).toBeGreaterThan(0);
  });

  it('keeps a part cut out where its picture is clear cut out there however faint it is drawn, and says so of where it lies', () => {
    const picture = new Texture();
    const material = made({ map: picture, alphaTest: 0.5 });

    const depth = wearPictureEffects(material, new ModelEffectNodes({ code: 'fade:ghost', others: 1 }))!;

    expect(material.alphaTestNode).not.toBeNull();
    expect(depth).toMatchObject({ map: picture, alphaTest: 0.5 });
  });

  it('says nothing of where a part made to let light through lies, so what lies behind it shows through it still', () => {
    const material = made({ transparent: true, opacity: 0.4 });

    const depth = wearPictureEffects(material, new ModelEffectNodes({ code: 'blink:blink', others: 1 }))!;

    expect(depth.visible).toBe(false);
  });

  it('adds a glow of its own for an edge that glows, to what it gave off already', () => {
    const material = made();
    const given = materialEmissive.mul(2);
    material.emissiveNode = given;

    wearPictureEffects(material, new ModelEffectNodes({ code: 'glow:yellow', others: 1 }));

    expect(material.emissiveNode).not.toBe(given);
    expect(material.emissiveNode).not.toBeNull();
  });
});
