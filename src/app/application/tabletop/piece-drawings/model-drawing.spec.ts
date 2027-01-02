import { drawCharacter } from '@axe/application/tabletop/piece-drawings/character-drawing';
import {
  drawModel,
  type ModelDrawLook,
  type ModelSources,
} from '@axe/application/tabletop/piece-drawings/model-drawing';
import { floorPlace, wallPlace } from '@axe/application/tabletop/piece-drawings/piece-drawing-fixtures';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';

describe('drawModel', () => {
  const made: GameCharacter[] = [];
  const look: ModelDrawLook = { gridSize: 50, lookedThrough: '', followed: '' };
  const held: ModelSources = {
    modelUrlOf: (identifier) => (identifier === 'knight-model' ? 'blob:knight' : ''),
    partFacesOf: () => ({}),
    motionsOf: () => [],
    pictureLookOf: () => '',
  };

  function knight(model = 'knight-model'): GameCharacter {
    const one = GameCharacter.create('knight', 1, '');
    one.modelIdentifier = model;
    one.modelScale = '2';
    made.push(one);
    return one;
  }

  afterEach(() => {
    for (const one of made.splice(0)) ObjectStore.instance.remove(one);
  });

  it('stands the model held here at the middle of the footprint, walking while it is moved', () => {
    const one = knight();

    const drawn = drawModel(one, floorPlace(100, 200), true, look, held);

    expect(drawn).toEqual([
      expect.objectContaining({
        owner: one.identifier,
        kind: 'character',
        url: 'blob:knight',
        model: expect.objectContaining({ identifier: 'knight-model', scale: 2 }),
        foot: { x: 125, y: 225, z: 0 },
        footprintPx: 50,
        pivotPx: 25,
        walking: true,
      }),
    ]);
  });

  it('carries the motions its model is given, which are part of how it is read', () => {
    const wave = { identifier: 'wave', name: 'Wave', url: 'blob:wave' };

    const drawn = drawModel(knight(), floorPlace(100, 200), false, look, { ...held, motionsOf: () => [wave] });

    expect(drawn[0].motions).toEqual([wave]);
  });

  it('fits the model inside the size asked for its picture, tipped over and lifted as the picture is', () => {
    const one = knight();
    one.specifyKomaImageFlag = true;
    one.komaImageHeight = 250;
    one.roll = 90;
    one.altitude = 1;

    expect(drawModel(one, floorPlace(0, 0), false, look, held)[0]).toMatchObject({
      footprintPx: 125,
      heightPx: 250,
      rollDeg: 90,
      pivotPx: 25,
      altitudePx: 50,
      walking: false,
    });
  });

  it('puts what the parts stand for of the model on it', () => {
    const one = knight();
    const painted: ModelSources = { ...held, partFacesOf: () => ({ ownCopy: true, cutFaces: 'arm' }) };

    expect(drawModel(one, floorPlace(0, 0), false, look, painted)[0]).toMatchObject({ ownCopy: true, cutFaces: 'arm' });
  });

  it('carries the effects its picture shows this seat, written family by family, and none where it shows none', () => {
    const one = knight();
    const shown = (code: string) =>
      drawModel(one, floorPlace(0, 0), false, look, { ...held, pictureLookOf: () => code })[0];

    expect(shown('MOTION:SWAY color:mono').pictureEffects).toBe('color:mono motion:sway');
    expect(shown('aura:gold')).not.toHaveProperty('pictureEffects');
    expect(shown('')).not.toHaveProperty('pictureEffects');
  });

  it('marks the model of the piece pointed out to this seat, and no other', () => {
    const one = knight();
    const drawn = (pointedOut?: ModelSources['pointedOut']) =>
      drawModel(one, floorPlace(0, 0), false, look, { ...held, pointedOut })[0];

    expect(drawn(() => true).pointedOut).toBe(true);
    expect(drawn(() => false)).not.toHaveProperty('pointedOut');
    expect(drawn()).not.toHaveProperty('pointedOut');
  });

  it('is drawn as faint as its picture would be, in stealth and looked through, and whole otherwise', () => {
    const one = knight();
    const pictureOf = (lookedThrough: string) =>
      drawCharacter(
        one,
        floorPlace(0, 0),
        {
          gridSize: 50,
          mode2d: false,
          facesEye: false,
          fitsInCell: false,
          turnsWithPiece: false,
          lookedThrough,
          bare: false,
        },
        {
          pedestal: { url: 'blob:pedestal', widthPx: 50, heightPx: 50, offsetX: 0, offsetY: 0 },
          picture: { url: 'blob:knight', width: 50, height: 100 },
          lean: null,
          modelled: false,
        }
      ).find((sprite) => sprite.id.endsWith('#picture'))?.opacity;
    const modelOf = (lookedThrough: string) =>
      drawModel(one, floorPlace(0, 0), false, { ...look, lookedThrough }, held)[0].opacity;

    expect(modelOf('')).toBeUndefined();
    one.stealth = '1';
    expect(modelOf('')).toBe(0.5);
    expect(modelOf(one.identifier)).toBeCloseTo(0.15, 9);
    for (const lookedThrough of ['', one.identifier]) expect(modelOf(lookedThrough)).toBe(pictureOf(lookedThrough));
    one.stealth = '';
    expect(modelOf(one.identifier)).toBe(0.3);
    expect(modelOf(one.identifier)).toBe(pictureOf(one.identifier));
  });

  it('is drawn as one that may be thinned at any moment while the camera follows it, and no other is', () => {
    const one = knight();
    const drawn = (followed: string) => drawModel(one, floorPlace(0, 0), false, { ...look, followed }, held)[0];

    expect(drawn(one.identifier).mayFade).toBe(true);
    expect(drawn(one.identifier)).not.toHaveProperty('opacity');
    expect(drawn('another')).not.toHaveProperty('mayFade');
  });

  it('draws nothing for a model not held here, for no model, or off the floor', () => {
    expect(drawModel(knight('other-model'), floorPlace(0, 0), false, look, held)).toEqual([]);
    expect(drawModel(knight(''), floorPlace(0, 0), false, look, held)).toEqual([]);
    expect(drawModel(knight(), wallPlace(0, 0), false, look, held)).toEqual([]);
  });
});
