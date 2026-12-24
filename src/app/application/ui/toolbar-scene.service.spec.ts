import { TestBed } from '@angular/core/testing';
import { ToolbarSceneService } from '@axe/application/ui/toolbar-scene.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';

describe('ToolbarSceneService', () => {
  const KEY = STORAGE_KEYS.toolbarScene;
  const service = () => TestBed.inject(ToolbarSceneService);

  beforeEach(() => localStorage.removeItem(KEY));
  afterEach(() => {
    localStorage.removeItem(KEY);
    vi.restoreAllMocks();
  });

  it('draws the whole toolbar with its tabs, following the turn order and its buttons unnamed, in a browser that has kept nothing', () => {
    expect(service().scene()).toBe('all');
    expect(service().follows()).toBe(true);
    expect(service().tabs()).toBe(true);
    expect(service().names()).toBe(false);
  });

  it('keeps the scene chosen by hand for the next time the browser opens', () => {
    service().choose('prepare');

    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({
      scene: 'prepare',
      follows: true,
      tabs: true,
      names: false,
    });
    TestBed.resetTestingModule();
    expect(service().scene()).toBe('prepare');
  });

  it.each([
    ['nothing JSON can read', 'broken'],
    ['something that is not an object', '7'],
    ['a scene this version has never heard of', JSON.stringify({ scene: 'intermission' })],
  ])('draws the whole toolbar when it finds %s', (_what, stored) => {
    localStorage.setItem(KEY, stored);

    expect(service().scene()).toBe('all');
    expect(service().follows()).toBe(true);
  });

  it('reads back a choice not to follow the turn order, kept before the tabs could be put away', () => {
    localStorage.setItem(KEY, JSON.stringify({ scene: 'stage', follows: false }));

    expect(service().scene()).toBe('stage');
    expect(service().follows()).toBe(false);
    expect(service().tabs()).toBe(true);
    expect(service().names()).toBe(false);
  });

  it('reads back tabs put away and buttons named', () => {
    localStorage.setItem(KEY, JSON.stringify({ scene: 'stage', follows: true, tabs: false, names: true }));

    expect(service().scene()).toBe('all');
    expect(service().tabs()).toBe(false);
    expect(service().names()).toBe(true);
  });

  describe('the tabs put away', () => {
    it('draws the whole toolbar, and comes back to the scene it stood on when the tabs are used again', () => {
      const scenes = service();
      scenes.choose('stage');

      scenes.setTabs(false);
      expect(scenes.scene()).toBe('all');
      expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({ scene: 'stage', tabs: false });

      scenes.setTabs(true);
      expect(scenes.scene()).toBe('stage');
    });

    it('is not turned to the fight by a turn order, nor left on it when the tabs come back', () => {
      const scenes = service();
      scenes.choose('play');
      scenes.setTabs(false);

      scenes.turnOrderBegan();
      expect(scenes.scene()).toBe('all');
      scenes.setTabs(true);
      expect(scenes.scene()).toBe('play');
    });

    it('still goes back to where it stood when the tabs are put away in the middle of a fight', () => {
      const scenes = service();
      scenes.choose('play');
      scenes.turnOrderBegan();
      scenes.setTabs(false);

      scenes.turnOrderEnded();
      scenes.setTabs(true);

      expect(scenes.scene()).toBe('play');
    });
  });

  it('keeps the buttons named or not, apart from the scene', () => {
    const scenes = service();
    scenes.choose('battle');

    scenes.setNames(true);
    expect(scenes.names()).toBe(true);
    expect(scenes.scene()).toBe('battle');
    TestBed.resetTestingModule();
    expect(service().names()).toBe(true);
  });

  describe('following the turn order', () => {
    it('turns to the fight as a turn order begins, from the whole toolbar too, and back as it ends', () => {
      const scenes = service();

      scenes.turnOrderBegan();
      expect(scenes.scene()).toBe('battle');
      scenes.turnOrderEnded();
      expect(scenes.scene()).toBe('all');

      scenes.choose('play');
      scenes.turnOrderBegan();
      scenes.turnOrderEnded();
      expect(scenes.scene()).toBe('play');
    });

    it('leaves a toolbar turned by hand in the middle of a fight where it was put', () => {
      const scenes = service();
      scenes.choose('play');
      scenes.turnOrderBegan();

      scenes.choose('stage');
      scenes.turnOrderEnded();

      expect(scenes.scene()).toBe('stage');
    });

    it('leaves it on the fight where the seat turned back to the fight by hand', () => {
      const scenes = service();
      scenes.turnOrderBegan();
      scenes.choose('stage');
      scenes.choose('battle');

      scenes.turnOrderEnded();

      expect(scenes.scene()).toBe('battle');
    });

    it('has nowhere to go back to for a toolbar that stood on the fight already', () => {
      const scenes = service();
      scenes.choose('battle');

      scenes.turnOrderBegan();
      scenes.turnOrderEnded();

      expect(scenes.scene()).toBe('battle');
    });

    it('stays where it is for a seat that has it not follow, and stops following in the middle of a fight', () => {
      const scenes = service();
      scenes.setFollows(false);
      scenes.turnOrderBegan();
      expect(scenes.scene()).toBe('all');

      scenes.setFollows(true);
      scenes.turnOrderBegan();
      scenes.setFollows(false);
      scenes.turnOrderEnded();

      expect(scenes.scene()).toBe('battle');
    });

    it('ends a turn order that never turned it without turning it', () => {
      const scenes = service();
      scenes.choose('prepare');

      scenes.turnOrderEnded();

      expect(scenes.scene()).toBe('prepare');
    });
  });

  it('still turns for this session in a browser that will not keep the choice', () => {
    const scenes = service();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('refused');
    });

    expect(() => scenes.choose('stage')).not.toThrow();
    expect(scenes.scene()).toBe('stage');
  });
});
