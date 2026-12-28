import { VisualNovelSettingsService } from '@axe/features/visual-novel/visual-novel-settings.service';

describe('VisualNovelSettingsService', () => {
  beforeEach(() => {
    localStorage.removeItem('vn-settings');
  });

  afterEach(() => {
    localStorage.removeItem('vn-settings');
  });

  it('starts plain, and slides', () => {
    const service = new VisualNovelSettingsService();
    expect(service.typewriterSpeed()).toBe('normal');
    expect(service.portraitAnimation()).toBe('slide');
  });

  it('starts with nothing over the backdrop', () => {
    const service = new VisualNovelSettingsService();
    expect(service.readability()).toBe(0);
  });

  it('keeps the legibility that was chosen', () => {
    new VisualNovelSettingsService().setReadability(2);
    expect(new VisualNovelSettingsService().readability()).toBe(2);
  });

  it('falls back to nothing over it for a setting it does not know', () => {
    localStorage.setItem('vn-settings', JSON.stringify({ readability: 'つよい' }));
    expect(new VisualNovelSettingsService().readability()).toBe(0);
  });

  it('saves a change and hands it to the next instance', () => {
    const service = new VisualNovelSettingsService();
    service.setTypewriterSpeed('fast');
    service.setPortraitAnimation('bounce');

    const reloaded = new VisualNovelSettingsService();
    expect(reloaded.typewriterSpeed()).toBe('fast');
    expect(reloaded.portraitAnimation()).toBe('bounce');
  });

  it('falls back to the default for a saved value it cannot read', () => {
    localStorage.setItem('vn-settings', JSON.stringify({ typewriterSpeed: 'warp', portraitAnimation: 42 }));
    const service = new VisualNovelSettingsService();
    expect(service.typewriterSpeed()).toBe('normal');
    expect(service.portraitAnimation()).toBe('slide');
  });

  it('saves the playback speed and keeps it in range', () => {
    const service = new VisualNovelSettingsService();
    expect(service.autoPlaySpeed()).toBe(1);
    service.setAutoPlaySpeed(1.75);
    const reloaded = new VisualNovelSettingsService();
    expect(reloaded.autoPlaySpeed()).toBe(1.75);
    service.setAutoPlaySpeed(99);
    expect(service.autoPlaySpeed()).toBe(2);
    service.setAutoPlaySpeed(0);
    expect(service.autoPlaySpeed()).toBe(0.5);
  });

  it('puts a balloon on the speaker until the reader puts it at one height, and keeps that', () => {
    const service = new VisualNovelSettingsService();
    expect(service.balloonPlace()).toBe('portrait');

    service.setBalloonPlace('fixed');

    expect(new VisualNovelSettingsService().balloonPlace()).toBe('fixed');
  });

  it('keeps either place the reader saved', () => {
    localStorage.setItem('vn-settings', JSON.stringify({ balloonPlace: 'fixed' }));
    expect(new VisualNovelSettingsService().balloonPlace()).toBe('fixed');

    localStorage.setItem('vn-settings', JSON.stringify({ balloonPlace: 'portrait' }));
    expect(new VisualNovelSettingsService().balloonPlace()).toBe('portrait');
  });

  it('puts a balloon on the speaker for settings saved before there was a choice, or saved wrong', () => {
    localStorage.setItem('vn-settings', JSON.stringify({ layout: 'bubble' }));
    expect(new VisualNovelSettingsService().balloonPlace()).toBe('portrait');

    localStorage.setItem('vn-settings', JSON.stringify({ balloonPlace: 'head' }));
    expect(new VisualNovelSettingsService().balloonPlace()).toBe('portrait');

    localStorage.setItem('vn-settings', JSON.stringify({ balloonPlace: '' }));
    expect(new VisualNovelSettingsService().balloonPlace()).toBe('portrait');
  });

  it('starts on the defaults when what was saved is broken', () => {
    localStorage.setItem('vn-settings', '{broken');
    const service = new VisualNovelSettingsService();
    expect(service.typewriterSpeed()).toBe('normal');
  });

  it('keeps how large portraits stand, all of them and one character over the others, within what may be set', () => {
    const service = new VisualNovelSettingsService();
    expect([service.portraitScale(), service.portraitScaleOf('レオン')]).toEqual([100, 100]);

    service.setPortraitScale(60);
    service.setPortraitScaleOf('ゴブリンA', 80);
    service.setPortraitScaleOf('ドラゴン', 900);

    const again = new VisualNovelSettingsService();
    expect(again.portraitScale()).toBe(60);
    expect(['ゴブリンA', 'ドラゴン', 'レオン'].map((name) => again.portraitScaleOf(name))).toEqual([80, 150, 100]);
    again.setPortraitScale(1);
    expect(again.portraitScale()).toBe(25);
  });

  it('forgets a character put back to the usual size, and reads one called as something every object has', () => {
    const service = new VisualNovelSettingsService();
    service.setPortraitScaleOf('レオン', 70);
    service.setPortraitScaleOf('レオン', 100);

    expect(JSON.parse(localStorage.getItem('vn-settings')!).portraitScales).toEqual({});
    expect(service.portraitScaleOf('constructor')).toBe(100);
  });

  it('stands portraits at the usual size where what it kept is no size', () => {
    localStorage.setItem('vn-settings', JSON.stringify({ portraitScale: 'おおきく', portraitScales: ['a', null] }));
    const service = new VisualNovelSettingsService();

    expect([service.portraitScale(), service.portraitScaleOf('0')]).toEqual([100, 100]);
  });
});
