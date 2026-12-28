import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PlacingService } from '@axe/application/tabletop/placing.service';
import { MenuLayoutService } from '@axe/application/ui/menu-layout.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { menuCommandOf } from '@axe/domain/ui/menu-command';
import { MenuCommandService } from '@axe/features/menu/menu-command.service';
import { MOBILE_KEPT_COMMANDS } from '@axe/features/mobile/mobile-shell/mobile-menu-items';
import { CHAT_LIFT_PROPERTY, MobileShellComponent } from '@axe/features/mobile/mobile-shell/mobile-shell.component';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MobileShellComponent', () => {
  beforeEach(() => {
    PeerCursor.createMyCursor();
    TestBed.configureTestingModule({ imports: [MobileShellComponent], providers: [...TEST_PROVIDERS] });
  });

  type Shell = {
    sections: () => { id: string; tiles: { id: string; kind: string }[] }[];
    offersCharacters: () => boolean;
    pressTile: (tile: unknown) => void;
    isMenuOpen: { (): boolean; set(open: boolean): void };
  };

  function seatAs(role: PeerRole): void {
    PeerCursor.myCursor.role = role;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
  }

  const tileIds = (shell: Shell) => shell.sections().flatMap((section) => section.tiles.map((tile) => tile.id));
  const tileOf = (shell: Shell, id: string) =>
    shell
      .sections()
      .flatMap((section) => section.tiles)
      .find((tile) => tile.id === id)!;

  it('says how far up the chat takes what stands at the foot of the table, for as long as it is there', () => {
    const lift = () => document.documentElement.style.getPropertyValue(CHAT_LIFT_PROPERTY);
    const layout = TestBed.inject(MobileLayoutService);
    layout.setTableRatio(0.25);
    const fixture = TestBed.createComponent(MobileShellComponent);
    TestBed.tick();
    expect(lift()).toContain('75% + 0px');
    layout.setTableRatio(0.5);
    TestBed.tick();
    expect(lift()).toContain('50% + 0px');
    fixture.destroy();
    expect(lift()).toBe('');
  });

  it('offers a guest neither its characters nor what only those playing may do, as the desktop menu does', () => {
    const shell = TestBed.createComponent(MobileShellComponent).componentInstance as unknown as Shell;
    const playing = [
      'effectLibrary',
      'handRail',
      'zipLoad',
      'importCharacter',
      'characterGenerator',
      'activePalette',
      'place',
    ];
    seatAs(PeerRole.Player);
    expect(tileIds(shell)).toEqual(expect.arrayContaining(playing));
    expect(shell.offersCharacters()).toBe(true);

    seatAs(PeerRole.Guest);

    for (const id of playing) expect(tileIds(shell), id).not.toContain(id);
    expect(tileIds(shell)).toContain('jukebox');
    expect(shell.offersCharacters()).toBe(false);
  });

  it('draws the menu the seat has on a wide screen, its small menus under their names, the tools of its role among them', () => {
    const shell = TestBed.createComponent(MobileShellComponent).componentInstance as unknown as Shell;
    seatAs(PeerRole.GameMaster);

    const sections = shell.sections().map((section) => section.id);
    expect(sections[0]).toBe('lead');
    expect(sections).toEqual(
      expect.arrayContaining(['menu:table', 'menu:gameResources', 'menu:media', 'menu:display'])
    );
    expect(sections).not.toContain('tools');
    expect(tileIds(shell).slice(0, 3)).toEqual(['featureGuide', 'place', 'activePalette']);
    expect(tileIds(shell)).toEqual(
      expect.arrayContaining(['buffManager', 'statusAilment', 'scenarioText', 'skin', 'objectList', 'darkness'])
    );
  });

  it.each([PeerRole.GameMaster, PeerRole.Player, PeerRole.Guest])(
    'still offers a seat of role %s everything the menu offered before it was drawn from the wide screen’s menus',
    (role) => {
      const shell = TestBed.createComponent(MobileShellComponent).componentInstance as unknown as Shell;
      seatAs(role);
      const offered = TestBed.inject(MenuCommandService)
        .entriesOf({ nodes: MOBILE_KEPT_COMMANDS.map((key) => ({ id: key, command: key })) })
        .map((entry) => entry.command.key);

      expect(offered.length).toBeGreaterThan(8);
      expect(offered.filter((key) => !tileIds(shell).includes(key))).toEqual([]);
    }
  );

  it('keeps in reach what the seat has taken off its menu on a wide screen', () => {
    const shell = TestBed.createComponent(MobileShellComponent).componentInstance as unknown as Shell;
    seatAs(PeerRole.Player);
    TestBed.inject(MenuLayoutService).save('fab', { nodes: [] });

    expect(shell.sections().at(-1)!.id).toBe('kept');
    expect(tileIds(shell)).toEqual(expect.arrayContaining(['peerMenu', 'jukebox', 'save', 'zipLoad']));
    TestBed.inject(MenuLayoutService).reset('fab');
  });

  it('opens the guide to the features from its menu, which every seat is offered, and puts the menu away', () => {
    const shell = TestBed.createComponent(MobileShellComponent).componentInstance as unknown as Shell;
    const open = vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(() => undefined);
    seatAs(PeerRole.Guest);
    shell.isMenuOpen.set(true);

    expect(tileIds(shell)[0]).toBe('featureGuide');
    shell.pressTile(tileOf(shell, 'featureGuide'));

    expect(open).toHaveBeenCalledWith('featureGuide');
    expect(shell.isMenuOpen()).toBe(false);
    vi.restoreAllMocks();
  });

  it('offers every seat the window of its view by name, a seat that took it off its menu as well', () => {
    const shell = TestBed.createComponent(MobileShellComponent).componentInstance as unknown as Shell;
    for (const role of [PeerRole.GameMaster, PeerRole.Player, PeerRole.Guest]) {
      seatAs(role);
      expect(tileIds(shell)).toContain('tabletopDisplay');
    }
    TestBed.inject(MenuLayoutService).save('fab', { nodes: [] });
    expect(tileIds(shell)).toContain('tabletopDisplay');
    TestBed.inject(MenuLayoutService).reset('fab');
  });

  it('marks a tile by what pressing it leaves standing, at its mark, as the desktop menus do', () => {
    vi.spyOn(TestBed.inject(RoomPanelService), 'isStanding').mockImplementation((name) => name === 'featureGuide');
    const fixture = TestBed.createComponent(MobileShellComponent);
    const shell = fixture.componentInstance as unknown as Shell;
    seatAs(PeerRole.Player);
    shell.isMenuOpen.set(true);
    fixture.detectChanges();
    const mark = (id: string) =>
      (fixture.nativeElement as HTMLElement)
        .querySelector(`[data-testid="mobile-menu-${id}"] [data-command-mark]`)
        ?.getAttribute('data-command-mark');

    expect(mark('featureGuide')).toBe('open');
    expect(mark('jukebox')).toBeUndefined();
    expect(mark('handRail')).toMatch(/^(on|off)$/);
    expect(mark('place')).toBeUndefined();
    vi.restoreAllMocks();
  });

  it('leaves the menu out after a switch pressed in turn through its choices, and asks for the things to place from its own tile', () => {
    const shell = TestBed.createComponent(MobileShellComponent).componentInstance as unknown as Shell;
    const placing = TestBed.inject(PlacingService);
    seatAs(PeerRole.Player);
    shell.isMenuOpen.set(true);

    shell.pressTile(tileOf(shell, 'tableQuality'));
    expect(shell.isMenuOpen()).toBe(true);

    const asked = placing.sheetRequests();
    shell.pressTile(tileOf(shell, 'place'));
    expect(placing.sheetRequests()).toBe(asked + 1);
    expect(shell.isMenuOpen()).toBe(false);
  });

  it('hands the menus a picker to load a room with while it is drawn, and takes it back as it goes', () => {
    const commands = TestBed.inject(MenuCommandService);
    const fixture = TestBed.createComponent(MobileShellComponent);
    fixture.detectChanges();
    const picker: HTMLInputElement = fixture.nativeElement.querySelector('[data-testid="mobile-room-file-picker"]');
    const click = vi.spyOn(picker, 'click').mockImplementation(() => undefined);

    expect(commands.run(menuCommandOf('zipLoad')!)).toBe('done');
    expect(click).toHaveBeenCalledOnce();

    fixture.destroy();
    expect(commands.run(menuCommandOf('zipLoad')!)).toBe('noHost');
    vi.restoreAllMocks();
  });
});
