import { forgetKeptFixtures } from '@axe/testing/kept-fixtures';

describe('what is kept of the fixtures of the tests before', () => {
  it('is found where this version of Vitest keeps it, to be let go of', () => {
    expect(forgetKeptFixtures()).toBe(true);
  });
});
