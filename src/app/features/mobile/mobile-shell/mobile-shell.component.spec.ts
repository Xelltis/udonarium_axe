import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { menuCommandOf } from '@axe/domain/ui/menu-command';
import { MenuCommandService } from '@axe/features/menu/menu-command.service';
import { MobileShellComponent } from '@axe/features/mobile/mobile-shell/mobile-shell.component';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MobileShellComponent', () => {
  beforeEach(() => {
    PeerCursor.createMyCursor();
    TestBed.configureTestingModule({ imports: [MobileShellComponent], providers: [...TEST_PROVIDERS] });
  });

  it('offers a guest neither its characters nor what only those playing may do, as the desktop menu does', () => {
    const shell = TestBed.createComponent(MobileShellComponent).componentInstance as unknown as {
      sharedItems: () => { action: string }[];
      offersCharacters: () => boolean;
    };
    const actions = () => shell.sharedItems().map((item) => item.action);
    expect(actions()).toEqual(
      expect.arrayContaining(['effect', 'hand', 'zipLoad', 'importCharacter', 'createObject', 'activePalette'])
    );
    expect(shell.offersCharacters()).toBe(true);

    PeerCursor.myCursor.role = PeerRole.Guest;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);

    for (const action of ['effect', 'hand', 'zipLoad', 'importCharacter', 'createObject', 'activePalette']) {
      expect(actions()).not.toContain(action);
    }
    expect(actions()).toContain('jukebox');
    expect(shell.offersCharacters()).toBe(false);
  });

  it('opens the guide to the features from its menu, which every seat is offered', () => {
    const fixture = TestBed.createComponent(MobileShellComponent);
    const shell = fixture.componentInstance as unknown as {
      sharedItems: () => { action: string }[];
      runMenuAction: (action: string) => void;
    };
    const open = vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(() => undefined);
    PeerCursor.myCursor.role = PeerRole.Guest;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);

    expect(shell.sharedItems()[0].action).toBe('featureGuide');
    shell.runMenuAction('featureGuide');

    expect(open).toHaveBeenCalledWith('featureGuide');
    vi.restoreAllMocks();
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
