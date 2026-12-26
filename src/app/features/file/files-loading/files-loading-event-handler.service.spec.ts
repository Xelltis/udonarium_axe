import { TestBed } from '@angular/core/testing';
import { ModalService } from '@axe/application/ui/modal.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { emitFilesLoading } from '@axe/core/event/domain-events';
import {
  FilesLoadingEventHandlerService,
  QUIET_MS,
} from '@axe/features/file/files-loading/files-loading-event-handler.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('FilesLoadingEventHandlerService', () => {
  let snackbar: SnackbarService;
  let finish: () => void;

  function load(): Promise<void> {
    const done = new Promise<void>((resolve) => (finish = resolve));
    emitFilesLoading({ done });
    return done;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    snackbar = TestBed.inject(SnackbarService);
    TestBed.inject(FilesLoadingEventHandlerService);
  });

  afterEach(() => {
    snackbar.dismiss();
    vi.useRealTimers();
  });

  it('says nothing of a load soon done', async () => {
    const done = load();
    vi.advanceTimersByTime(QUIET_MS - 1);
    finish();
    await done;
    vi.advanceTimersByTime(QUIET_MS * 3);

    expect(snackbar.current()).toBeNull();
  });

  it('tells of one that takes a while, until it is done', async () => {
    const done = load();
    vi.advanceTimersByTime(QUIET_MS);
    expect(snackbar.current()?.message).toBe('ファイルを読み込んでいます…');

    vi.advanceTimersByTime(60_000);
    expect(snackbar.current()).not.toBeNull();
    finish();
    await done;
    await Promise.resolve();
    expect(snackbar.current()).toBeNull();
  });

  it('waits behind a question the load has asked, and leaves another notice as it is', async () => {
    const asking = vi.spyOn(TestBed.inject(ModalService), 'isShow', 'get').mockReturnValue(true);
    const done = load();
    vi.advanceTimersByTime(QUIET_MS * 4);
    expect(snackbar.current()).toBeNull();

    asking.mockReturnValue(false);
    vi.advanceTimersByTime(QUIET_MS);
    expect(snackbar.current()).not.toBeNull();
    snackbar.show('別の知らせ');
    finish();
    await done;
    await Promise.resolve();
    expect(snackbar.current()?.message).toBe('別の知らせ');
  });
});
