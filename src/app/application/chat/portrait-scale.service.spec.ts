import { PortraitScaleService } from '@axe/application/chat/portrait-scale.service';

describe('PortraitScaleService', () => {
  it('keeps how large each character stands, by its name, within what may be set', () => {
    const scales = new PortraitScaleService();
    expect([scales.scaleOf('レオン'), scales.scaleOf('constructor'), scales.names()]).toEqual([100, 100, []]);

    scales.setScaleOf('ゴブリンA', 80);
    scales.setScaleOf('ドラゴン', 900);
    scales.setScaleOf('レオン', 70);
    scales.setScaleOf('レオン', 100);

    const again = new PortraitScaleService();
    expect(again.names()).toEqual(['ゴブリンA', 'ドラゴン']);
    expect(again.names().map((name) => again.scaleOf(name))).toEqual([80, 150]);
  });

  it('starts from the sizes the settings of novel mode held before, until it keeps its own', () => {
    localStorage.setItem(
      'vn-settings',
      JSON.stringify({ portraitScale: 60, portraitScales: { レオン: 70, ミラ: '大' } })
    );
    const scales = new PortraitScaleService();
    expect([scales.scaleOf('レオン'), scales.names()]).toEqual([70, ['レオン']]);

    scales.setScaleOf('レオン', 100);
    expect(new PortraitScaleService().names()).toEqual([]);
  });

  it('starts with none where what was kept cannot be read', () => {
    localStorage.setItem('ui-portrait-scales', '{broken');
    localStorage.setItem('vn-settings', '3');
    expect(new PortraitScaleService().names()).toEqual([]);

    localStorage.setItem('ui-portrait-scales', '["大"]');
    expect(new PortraitScaleService().names()).toEqual([]);
  });
});
