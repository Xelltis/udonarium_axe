import { TestBed } from '@angular/core/testing';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { CONFIRM_DIALOG_LOADER } from '@axe/application/ui/overlay-components';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

class Dialog {}

const loadDialog = () => Promise.resolve(Dialog);

describe('ConfirmService', () => {
  let service: ConfirmService;
  let openLazy: ReturnType<typeof vi.fn>;

  function serviceWith(load: typeof loadDialog | null): ConfirmService {
    TestBed.overrideProvider(CONFIRM_DIALOG_LOADER, { useValue: load });
    return TestBed.inject(ConfirmService);
  }

  beforeEach(() => {
    openLazy = vi.fn();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.overrideProvider(ModalService, { useValue: { openLazy } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
  });

  it('opens the dialog it fetches with the option, or with a bare message wrapped', async () => {
    service = serviceWith(loadDialog);
    openLazy.mockResolvedValue(true);
    await service.ask({ message: 'Delete?', danger: true });
    await service.ask('Sure?');
    expect(openLazy.mock.calls[0]).toEqual([loadDialog, { message: 'Delete?', danger: true }, undefined, undefined]);
    expect(openLazy.mock.calls[1]).toEqual([loadDialog, { message: 'Sure?' }, undefined, undefined]);
  });

  it('hands the dialog the signal that takes it away unanswered', async () => {
    service = serviceWith(loadDialog);
    openLazy.mockResolvedValue(null);
    const asking = new AbortController();

    await expect(service.ask('Load?', asking.signal)).resolves.toBe(false);
    expect(openLazy.mock.calls[0][3]).toBe(asking.signal);
  });

  it('is yes only on a plain yes', async () => {
    service = serviceWith(loadDialog);
    openLazy.mockResolvedValueOnce(true);
    await expect(service.ask('?')).resolves.toBe(true);
    openLazy.mockResolvedValueOnce(null);
    await expect(service.ask('?')).resolves.toBe(false);
    openLazy.mockRejectedValueOnce(new Error('closed'));
    await expect(service.ask('?')).resolves.toBe(false);
  });

  it('asks to delete a thing by its name, as a dangerous press', async () => {
    service = serviceWith(loadDialog);
    openLazy.mockResolvedValue(true);

    await expect(service.askToDelete('警備')).resolves.toBe(true);
    const [, option] = openLazy.mock.calls[0] as [unknown, { message: string; danger: boolean }];
    expect(option.message).toContain('警備');
    expect(option.danger).toBe(true);
  });

  it('falls back to the browser when no dialog is handed in', async () => {
    service = serviceWith(null);
    vi.stubGlobal(
      'confirm',
      vi.fn(() => true)
    );
    await expect(service.ask('Native?')).resolves.toBe(true);
    expect(window.confirm).toHaveBeenCalledWith('Native?');
    expect(openLazy).not.toHaveBeenCalled();
  });
});
