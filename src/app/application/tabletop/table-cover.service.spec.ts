import { TestBed } from '@angular/core/testing';
import { TableCoverService } from '@axe/application/tabletop/table-cover.service';

describe('TableCoverService', () => {
  it('has the table covered while anything lies over it, by name, until the last of them has gone', () => {
    const cover = TestBed.inject(TableCoverService);
    expect(cover.covered()).toBe(false);

    cover.cover('call', true);
    cover.cover('cut-in', true);
    cover.cover('call', true);
    cover.cover('call', false);
    expect(cover.covered()).toBe(true);

    cover.cover('cut-in', false);
    cover.cover('cut-in', false);
    expect(cover.covered()).toBe(false);
  });
});
