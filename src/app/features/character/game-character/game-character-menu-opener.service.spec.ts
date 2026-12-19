import { TestBed } from '@angular/core/testing';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { PieceQuickActionsService } from '@axe/application/tabletop/piece-quick-actions.service';
import { StartupLoadingService } from '@axe/application/ui/startup-loading.service';
import { lazyLoadsSettled } from '@axe/core/util/lazy-loads';
import { GameCharacter } from '@axe/domain/character/game-character';
import { GameCharacterMenuService } from '@axe/features/character/game-character/game-character-menu.service';
import {
  GameCharacterMenuHost,
  GameCharacterMenuOpenerService,
  screenCentreOf,
} from '@axe/features/character/game-character/game-character-menu-opener.service';
import { loadedBy } from '@axe/testing/module-imports';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('screenCentreOf', () => {
  it('is the middle of the box, or the fallback where there is no box', () => {
    expect(screenCentreOf(new DOMRect(100, 50, 40, 20), { x: 1, y: 2 })).toEqual({ x: 120, y: 60 });
    expect(screenCentreOf(undefined, { x: 1, y: 2 })).toEqual({ x: 1, y: 2 });
  });
});

describe('GameCharacterMenuOpenerService', () => {
  let character: GameCharacter;
  const at = { x: 300, y: 200, z: 0 };
  const host: GameCharacterMenuHost = {
    buffViewMode: () => 'icon',
    setBuffViewMode: () => undefined,
    bounds: () => undefined,
    clearanceRadius: () => 0,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    character = GameCharacter.create('勇者', 1, '');
  });

  afterEach(() => {
    character.destroy();
    vi.restoreAllMocks();
  });

  it('loads the menu only by its type, so the menu is not in the code the page starts with', () => {
    expect(loadedBy('src/app/features/character/game-character/game-character-menu-opener.service.ts')).not.toContain(
      '@axe/features/character/game-character/game-character-menu.service'
    );
  });

  it('answers a piece’s detail before the menu has come', () => {
    TestBed.inject(GameCharacterMenuOpenerService).attach(character.identifier, host);

    expect(TestBed.inject(PieceQuickActionsService).offered(character)).toContain('menu');
  });

  it('offers no aiming at a piece waiting on a bench', () => {
    const opener = TestBed.inject(GameCharacterMenuOpenerService);
    expect(opener.offered(character)).toContain('target');

    character.location = { ...character.location, bench: 'bench-1' };

    expect(opener.offered(character)).not.toContain('target');
    expect(opener.offered(character)).toContain('detail');
  });

  it('offers no aiming at a piece kept from every aim, viewed or not', () => {
    const opener = TestBed.inject(GameCharacterMenuOpenerService);
    character.setUntargetable(true);

    expect(opener.offered(character)).not.toContain('target');
    expect(opener.offered(character)).toContain('detail');
    vi.spyOn(TestBed.inject(DisclosureService), 'canView').mockReturnValue(false);
    expect(opener.offered(character)).toEqual([]);
  });

  it('opens what was pressed for before the menu came, each once and in turn, once it comes', async () => {
    const opener = TestBed.inject(GameCharacterMenuOpenerService);
    const menu = TestBed.inject(GameCharacterMenuService);
    const open = vi.spyOn(menu, 'open').mockImplementation(() => undefined);
    const run = vi.spyOn(menu, 'run').mockImplementation(() => undefined);

    opener.run(character, 'detail', at);
    opener.open(character, host, at);
    expect(run).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();

    await opener.load();

    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith(character, 'detail', at);
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith(character, host, at);
    expect(run.mock.invocationCallOrder[0]).toBeLessThan(open.mock.invocationCallOrder[0]);
  });

  it('opens at once once the menu has come', async () => {
    const opener = TestBed.inject(GameCharacterMenuOpenerService);
    const open = vi.spyOn(TestBed.inject(GameCharacterMenuService), 'open').mockImplementation(() => undefined);
    await opener.load();

    opener.open(character, host, at);

    expect(open).toHaveBeenCalledTimes(1);
  });

  it('fetches the menu ahead once the loading screen has gone, so the first press opens it at once', async () => {
    const opener = TestBed.inject(GameCharacterMenuOpenerService);
    const open = vi.spyOn(TestBed.inject(GameCharacterMenuService), 'open').mockImplementation(() => undefined);

    TestBed.inject(StartupLoadingService).finish();
    TestBed.tick();
    await lazyLoadsSettled();
    opener.open(character, host, at);

    expect(open).toHaveBeenCalledTimes(1);
  });
});
