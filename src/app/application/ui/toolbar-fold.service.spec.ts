import { TestBed } from '@angular/core/testing';
import { ToolbarFoldService } from '@axe/application/ui/toolbar-fold.service';

describe('ToolbarFoldService', () => {
  const STORAGE_KEY = 'ui-toolbars';

  function service(): ToolbarFoldService {
    TestBed.resetTestingModule();
    return TestBed.inject(ToolbarFoldService);
  }

  beforeEach(() => localStorage.removeItem(STORAGE_KEY));
  afterEach(() => {
    localStorage.removeItem(STORAGE_KEY);
    vi.restoreAllMocks();
  });

  it('starts with both toolbars open', () => {
    const folds = service();

    expect(folds.isFolded('pl')).toBe(false);
    expect(folds.isFolded('gm')).toBe(false);
  });

  it('folds one toolbar without the other, and opens it again', () => {
    const folds = service();

    folds.toggle('gm');
    expect(folds.isFolded('gm')).toBe(true);
    expect(folds.isFolded('pl')).toBe(false);

    folds.toggle('gm');
    expect(folds.isFolded('gm')).toBe(false);
  });

  it('keeps a fold for the next session', () => {
    service().toggle('pl');

    expect(service().isFolded('pl')).toBe(true);
    expect(service().isFolded('gm')).toBe(false);
  });

  it.each([
    ['nothing JSON can read', 'folded'],
    ['something that is not an object', '42'],
    ['folds that are not true or false', JSON.stringify({ pl: 'true', gm: 1 })],
  ])('leaves both open when it finds %s', (_what, stored) => {
    localStorage.setItem(STORAGE_KEY, stored);
    const folds = service();

    expect(folds.isFolded('pl')).toBe(false);
    expect(folds.isFolded('gm')).toBe(false);
  });

  it('starts the dock of things to place open for a seat that folded its toolbars before there was a dock', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ pl: true, gm: false }));
    const folds = service();

    expect(folds.isFolded('dock')).toBe(false);
    expect(folds.isFolded('pl')).toBe(true);
  });

  it('keeps the fold of the dock beside the folds of the toolbars, which a version before the dock still reads', () => {
    const folds = service();
    folds.toggle('pl');
    folds.toggle('dock');

    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual({ pl: true, gm: false, dock: true });
    expect(service().isFolded('dock')).toBe(true);
  });

  describe('folded for room', () => {
    it('folds a toolbar without keeping it, and opens it again once the room is free', () => {
      const folds = service();
      const fold = folds.dockFoldOf('pl');

      fold.foldForRoom(true);
      expect(folds.isFolded('pl')).toBe(true);
      expect(fold.folded()).toBe(true);
      expect(fold.foldedForRoom()).toBe(true);
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(service().isFolded('pl')).toBe(false);

      fold.foldForRoom(false);
      expect(folds.isFolded('pl')).toBe(false);
      expect(fold.foldedForRoom()).toBe(false);
    });

    it('is opened by the hand that toggles it, and kept open', () => {
      const folds = service();
      folds.dockFoldOf('gm').foldForRoom(true);

      folds.toggle('gm');

      expect(folds.isFolded('gm')).toBe(false);
      expect(folds.dockFoldOf('gm').foldedForRoom()).toBe(false);
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toMatchObject({ gm: false });
    });

    it('is not written down as another toolbar is toggled', () => {
      const folds = service();
      folds.dockFoldOf('pl').foldForRoom(true);

      folds.toggle('gm');

      expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toMatchObject({ pl: false, gm: true });
      expect(folds.isFolded('pl')).toBe(true);
    });

    it('leaves a toolbar a hand folded folded as the room is freed', () => {
      const folds = service();
      folds.toggle('pl');
      const fold = folds.dockFoldOf('pl');

      fold.foldForRoom(true);
      expect(fold.foldedForRoom()).toBe(false);
      fold.foldForRoom(false);

      expect(folds.isFolded('pl')).toBe(true);
    });
  });

  it('still folds for this session in a browser that will not keep it', () => {
    const folds = service();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('refused');
    });

    expect(() => folds.toggle('pl')).not.toThrow();
    expect(folds.isFolded('pl')).toBe(true);
  });
});
