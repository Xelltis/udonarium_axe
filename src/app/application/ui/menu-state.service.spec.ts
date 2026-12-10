import { TestBed } from '@angular/core/testing';
import { MenuStateService } from '@axe/application/ui/menu-state.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';

describe('MenuStateService', () => {
  const KEY = STORAGE_KEYS.menuState;
  const service = () => TestBed.inject(MenuStateService);

  beforeEach(() => localStorage.removeItem(KEY));
  afterEach(() => {
    localStorage.removeItem(KEY);
    vi.restoreAllMocks();
  });

  it('starts with the menu out as the sheet, left out as entries are pressed, in a browser that has kept nothing', () => {
    expect(service().open()).toBe(true);
    expect(service().narrow()).toBe(false);
    expect(service().pinned()).toBe(true);
  });

  it('starts the way it was left', () => {
    service().setOpen(true);
    service().setNarrow(true);
    service().setPinned(true);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ open: true, narrow: true, pinned: true });

    TestBed.resetTestingModule();

    expect(service().open()).toBe(true);
    expect(service().narrow()).toBe(true);
    expect(service().pinned()).toBe(true);
  });

  it.each([
    ['nothing JSON can read', 'broken'],
    ['something that is not an object', '7'],
  ])('starts as a browser that has kept nothing does when it finds %s', (_what, stored) => {
    localStorage.setItem(KEY, stored);

    expect(service().open()).toBe(true);
    expect(service().narrow()).toBe(false);
    expect(service().pinned()).toBe(true);
  });

  it('takes a switch kept as anything but true as off', () => {
    localStorage.setItem(KEY, JSON.stringify({ open: 'true', narrow: 1 }));

    expect(service().open()).toBe(false);
    expect(service().narrow()).toBe(false);
    expect(service().pinned()).toBe(false);
  });

  it('writes nothing for a setting that is already so', () => {
    const write = vi.spyOn(Storage.prototype, 'setItem');

    service().setOpen(true);
    service().setNarrow(false);
    service().setPinned(true);

    expect(write).not.toHaveBeenCalled();
  });

  it('still opens and shuts for this session in a browser that will not keep it', () => {
    const state = service();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('refused');
    });

    expect(() => state.setOpen(false)).not.toThrow();
    expect(state.open()).toBe(false);
  });
});
