import { existsSync, readdirSync } from 'node:fs';

import { FIELD_ATMOSPHERES } from '@axe/domain/tabletop/field/field-atmosphere';
import { ROOF_THING_IDS } from '@axe/domain/tabletop/field/town-buildings';
import {
  isTownModel,
  ROOF_THING_LOOKS,
  TOWN_KITS,
  TOWN_MODEL_IDS,
  townModelUrl,
} from '@axe/domain/tabletop/field/town-models';

describe('the bundled models of a town', () => {
  it('has every model it names bundled, and nothing bundled it does not name', () => {
    const folder = 'src/assets/models/town';
    expect(existsSync(folder)).toBe(true);
    expect(readdirSync(folder).sort()).toEqual(TOWN_MODEL_IDS.map((id) => `${id}.glb`).sort());
    expect(townModelUrl('town_brick')).toBe('assets/models/town/town_brick.glb');
  });

  it('has a kit for every facade any town is built in', () => {
    const facades = Object.values(FIELD_ATMOSPHERES).flatMap((mood) => mood.town?.skins.map((skin) => skin.side) ?? []);
    expect(facades.length).toBeGreaterThan(0);
    for (const facade of facades) expect(TOWN_KITS[facade], facade).toBeDefined();
  });

  it('has a model for all that stands on a roof, and stands a tank of wooden staves apart from one of steel', () => {
    for (const kind of ROOF_THING_IDS) {
      const { models, height, asBlock = height } = ROOF_THING_LOOKS[kind];
      expect(models.every(isTownModel), kind).toBe(true);
      expect(asBlock, kind).toBeLessThanOrEqual(height);
    }
    expect(ROOF_THING_LOOKS.tub.models).toEqual(['roof_tank']);
    expect(ROOF_THING_LOOKS.tank.models).toEqual(['roof_cistern']);
  });
});
