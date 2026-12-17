import { TestBed } from '@angular/core/testing';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('TableHistoryService', () => {
  it('lets go of what it was fetching where the app has been closed meanwhile', async () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    const fetching = TestBed.inject(TableHistoryService).start();

    TestBed.resetTestingModule();

    await expect(fetching).resolves.toBeUndefined();
  });

  it('runs an action that it does not keep yet', () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });

    expect(TestBed.inject(TableHistoryService).record(() => 3)).toBe(3);
  });
});
