import { TestBed } from '@angular/core/testing';
import { HeldTableService, type TableOrigin } from '@axe/application/file/held-table.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { TableEntryService } from '@axe/features/lobby/table-entry.service';
import { WithheldEntryService } from '@axe/features/lobby/withheld-entry';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('TableEntryService', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] }));
  afterEach(() => vi.restoreAllMocks());

  function entry(origin: TableOrigin | null, answer: readonly string[] | null = null) {
    const held = TestBed.inject(HeldTableService);
    vi.spyOn(held, 'originFor').mockReturnValue(origin);
    return {
      service: TestBed.inject(TableEntryService),
      along: vi.spyOn(held, 'takeAlong'),
      ask: vi.spyOn(TestBed.inject(ModalService), 'openLazy').mockResolvedValue(answer),
      withheld: vi.spyOn(TestBed.inject(WithheldEntryService), 'mayEnter').mockResolvedValue(true),
    };
  }

  it('asks nothing of a page’s own table but whether its withheld parts may go in', async () => {
    const { service, ask, withheld } = entry(null);
    expect(await service.mayJoin('abc', 'key')).toBe(true);
    expect(ask).not.toHaveBeenCalled();
    expect(withheld).toHaveBeenCalledWith('key');
  });

  it('goes on without a word where the table of another room is left behind', async () => {
    const { service, ask, withheld } = entry('room');
    expect(await service.mayJoin('abc', null)).toBe(true);
    expect(ask).not.toHaveBeenCalled();
    expect(withheld).not.toHaveBeenCalled();
  });

  it('goes in with what was picked of a table opened on the page, once its withheld parts may', async () => {
    const { service, along, withheld } = entry('file', ['one', 'two']);
    expect(await service.mayJoin('abc', 'key')).toBe(true);
    expect(along).toHaveBeenCalledExactlyOnceWith('abc', ['one', 'two']);
    withheld.mockResolvedValue(false);
    expect(await service.mayJoin('abc', 'key')).toBe(false);
  });

  it('goes in with none of it for a table closed, whose withheld parts go nowhere', async () => {
    const { service, along, withheld } = entry('file', []);
    expect(await service.mayJoin('abc', null)).toBe(true);
    expect(along).toHaveBeenCalledExactlyOnceWith('abc', []);
    expect(withheld).not.toHaveBeenCalled();
  });

  it('stays out where the question is cancelled', async () => {
    const { service, along } = entry('file', null);
    expect(await service.mayJoin('abc', null)).toBe(false);
    expect(along).not.toHaveBeenCalled();
  });
});
