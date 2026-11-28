import { TestBed } from '@angular/core/testing';
import { MENU_RECENT_MOST, MenuRecentService } from '@axe/application/ui/menu-recent.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';

describe('MenuRecentService', () => {
  const KEY = STORAGE_KEYS.menuRecent;
  const service = () => TestBed.inject(MenuRecentService);

  beforeEach(() => localStorage.removeItem(KEY));
  afterEach(() => {
    localStorage.removeItem(KEY);
    vi.restoreAllMocks();
  });

  it('starts with none in a browser that has kept nothing', () => {
    expect(service().keys()).toEqual([]);
  });

  it('keeps the command used last at the front, each once', () => {
    const recent = service();
    recent.note('jukebox');
    recent.note('inventory');
    recent.note('jukebox');

    expect(recent.keys()).toEqual(['jukebox', 'inventory']);
  });

  it('keeps no more than the limit, the oldest falling off', () => {
    const recent = service();
    for (let index = 0; index < MENU_RECENT_MOST + 3; index++) recent.note(`command${index}`);

    expect(recent.keys()).toHaveLength(MENU_RECENT_MOST);
    expect(recent.keys()[0]).toBe(`command${MENU_RECENT_MOST + 2}`);
    expect(recent.keys()).not.toContain('command0');
  });

  it('reads them back the next time the browser opens', () => {
    service().note('jukebox');
    service().note('scene');

    TestBed.resetTestingModule();

    expect(service().keys()).toEqual(['scene', 'jukebox']);
  });

  it.each([
    ['nothing JSON can read', 'broken'],
    ['something that is not a list', '{"jukebox":1}'],
  ])('starts with none when it finds %s', (_what, stored) => {
    localStorage.setItem(KEY, stored);

    expect(service().keys()).toEqual([]);
  });

  it('passes over what is not a name, and a name written twice', () => {
    localStorage.setItem(KEY, JSON.stringify(['jukebox', 7, '', 'jukebox', 'scene']));

    expect(service().keys()).toEqual(['jukebox', 'scene']);
  });

  it('still keeps them for this session in a browser that will not keep them', () => {
    const recent = service();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('refused');
    });

    expect(() => recent.note('jukebox')).not.toThrow();
    expect(recent.keys()).toEqual(['jukebox']);
  });
});
