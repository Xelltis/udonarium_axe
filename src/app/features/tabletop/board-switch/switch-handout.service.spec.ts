import { TestBed } from '@angular/core/testing';
import { ModalService } from '@axe/application/ui/modal.service';
import { SwitchHandoutPage, SwitchHandoutService } from '@axe/features/tabletop/board-switch/switch-handout.service';
import { SwitchHandoutDialogComponent } from '@axe/features/tabletop/board-switch/switch-handout-dialog.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchHandoutService', () => {
  it('opens the box with the note, fetching it the first time, and settles once it is closed', async () => {
    const page: SwitchHandoutPage = { title: '古い地図', imageIdentifier: 'map', text: '北の塔' };
    let close!: (value: null) => void;
    const openLazy = vi.fn(() => new Promise<null>((resolve) => (close = resolve)));
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: ModalService, useValue: { openLazy } }],
    });
    let settled = false;

    const showing = TestBed.inject(SwitchHandoutService)
      .show(page)
      .then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    close(null);
    await showing;

    expect(settled).toBe(true);
    expect(openLazy).toHaveBeenCalledWith(expect.any(Function), page);
    await expect((openLazy.mock.calls[0] as unknown as [() => Promise<unknown>])[0]()).resolves.toBe(
      SwitchHandoutDialogComponent
    );
  });
});
