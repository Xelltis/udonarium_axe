import { TestBed } from '@angular/core/testing';
import { HotbarFillService } from '@axe/application/hotbar/hotbar-fill.service';
import { type MenuCommand, menuCommandOf } from '@axe/domain/ui/menu-command';
import { MenuCommandService } from '@axe/features/menu/menu-command.service';
import { MenuEntryMenuService } from '@axe/features/menu/menu-entry-menu.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MenuEntryMenuService', () => {
  let service: MenuEntryMenuService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(MenuEntryMenuService);
  });

  const command = (key: string): MenuCommand => menuCommandOf(key)!;
  const names = (key: string) => service.actionsOf(command(key)).map((action) => action.name);

  it('offers one more of a panel that may stand several at a time, then putting it on the hotbar', () => {
    expect(names('jukebox')).toEqual(['もう1枚開く（Shift＋クリック）', 'ホットバーに入れる']);
  });

  it('offers no second of a panel a press opens one more of already', () => {
    expect(names('chat')).toEqual(['ホットバーに入れる']);
    expect(names('inventory')).toEqual(['ホットバーに入れる']);
  });

  it('offers no second of a panel that stands one at a time, nor of what opens no panel', () => {
    expect(names('featureGuide')).toEqual(['ホットバーに入れる']);
    expect(names('widgetClock')).toEqual(['ホットバーに入れる']);
  });

  it('opens one more as Shift held would, and puts the button on the hotbar as a slot of the menu', () => {
    const run = vi.spyOn(TestBed.inject(MenuCommandService), 'run').mockReturnValue('done');
    const fill = vi.spyOn(TestBed.inject(HotbarFillService), 'fill').mockReturnValue(null);
    const [another, hotbar] = service.actionsOf(command('jukebox'));

    another.action?.();
    hotbar.action?.();

    expect(run).toHaveBeenCalledWith(command('jukebox'), { another: true });
    expect(fill).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'menu', payload: { kind: 'menu', command: 'jukebox' } })
    );
  });
});
