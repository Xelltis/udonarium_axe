import { LONGEST_PICTURE_PX } from '@axe/infrastructure/table-3d/table-3d-port';
import { TABLE_3D_QUALITY, table3dQualityOf } from '@axe/infrastructure/table-3d/table-3d-quality';

describe('the qualities the table is drawn at', () => {
  it('draws at the quality chosen, whatever the screen', () => {
    expect(table3dQualityOf('high', true)).toBe('high');
    expect(table3dQualityOf('light', false)).toBe('light');
  });

  it('left to the screen, draws lightly where the seat asked for it, high where a graphics card draws, and at standard elsewhere', () => {
    expect(table3dQualityOf('auto', true)).toBe('light');
    expect(table3dQualityOf('auto', true, true)).toBe('light');
    expect(table3dQualityOf('auto', false, true)).toBe('high');
    expect(table3dQualityOf('auto', false)).toBe('standard');
  });

  it('shades no corners at any quality, as the shading darkened a flat board from a distance on', () => {
    for (const plan of Object.values(TABLE_3D_QUALITY)) expect(plan.ambientOcclusion).toBe(false);
  });

  it('casts fewer shadows the lighter it draws', () => {
    expect(TABLE_3D_QUALITY.high.shadowedLights).toBeGreaterThan(TABLE_3D_QUALITY.standard.shadowedLights);
    expect(TABLE_3D_QUALITY.light.shadowedLights).toBe(0);
  });

  it('draws a model as it was made and plays the motion it stands in, but for a screen that draws lightly', () => {
    for (const quality of ['high', 'standard'] as const) {
      expect(TABLE_3D_QUALITY[quality]).toMatchObject({ modelDetail: 'full', standingMotion: true });
    }
    expect(TABLE_3D_QUALITY.light).toMatchObject({ modelDetail: 'plain', standingMotion: false });
  });

  it('draws the pictures of the models as they were made, but brought down for a screen that draws lightly', () => {
    expect(TABLE_3D_QUALITY.high.modelPicturePx).toBe(Infinity);
    expect(TABLE_3D_QUALITY.standard.modelPicturePx).toBe(Infinity);
    expect(TABLE_3D_QUALITY.light.modelPicturePx).toBe(1024);
  });

  it('draws a picture laid on the floor no longer than 4096 pixels a side, and 2048 for a screen that draws lightly, under what the card takes', () => {
    expect(TABLE_3D_QUALITY.high.floorPicturePx).toBe(4096);
    expect(TABLE_3D_QUALITY.standard.floorPicturePx).toBe(4096);
    expect(TABLE_3D_QUALITY.light.floorPicturePx).toBe(2048);
    for (const plan of Object.values(TABLE_3D_QUALITY)) expect(plan.floorPicturePx).toBeLessThan(LONGEST_PICTURE_PX);
  });
});
