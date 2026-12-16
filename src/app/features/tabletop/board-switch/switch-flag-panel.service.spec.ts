import { TestBed } from '@angular/core/testing';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { SwitchFlagListComponent } from '@axe/features/tabletop/board-switch/switch-flag-list.component';
import { SwitchFlagPanelService } from '@axe/features/tabletop/board-switch/switch-flag-panel.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchFlagPanelService', () => {
  let openLazy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    openLazy = vi.fn();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.overrideProvider(PanelService, { useValue: { openLazy } });
    TestBed.overrideProvider(PointerDeviceService, { useValue: { pointers: [{ x: 500, y: 400 }] } });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it("opens one list of the room's flags near the pointer, in a clear place on the table", async () => {
    TestBed.inject(SwitchFlagPanelService).open();

    const [load, option] = openLazy.mock.calls[0];
    expect(option).toEqual(
      expect.objectContaining({ title: 'フラグ', single: 'switch-flags', seeksRoom: true, left: 310, top: 340 })
    );
    await expect(load()).resolves.toBe(SwitchFlagListComponent);
  });
});
