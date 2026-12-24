import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CreatureTypesService } from '@axe/application/adventure/creature-types.service';
import { RulesLibraryService } from '@axe/application/adventure/rules-library.service';
import { lazyLoadsSettled } from '@axe/core/util/lazy-loads';
import { ADVENTURE_PROVIDERS } from '@axe/testing/adventure-room';

describe('CreatureTypesService', () => {
  let types: CreatureTypesService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    types = TestBed.inject(CreatureTypesService);
  });

  afterEach(async () => {
    await lazyLoadsSettled();
    vi.restoreAllMocks();
  });

  it('tells the kind of a monster of the rules once the rules of its edition are read', async () => {
    expect(types.typeOf('5.2.1/skeleton')).toBeNull();

    await vi.waitFor(() => expect(types.typeOf('5.2.1/skeleton')).toBe('undead'));
    expect(types.typeOf('5.2.1/goblin-boss')).toBe('fey');
    expect(types.typeOf('5.2.1/skeleton/elvish')).toBe('undead');
    expect(types.typeOf('5.2.1/half-dragon/fire')).toBe('dragon');
  });

  it('tells it to a computed that asked before the rules were read', async () => {
    const told = computed(() => types.typeOf('5.1/ghoul'));
    expect(told()).toBeNull();

    await vi.waitFor(() => expect(told()).toBe('undead'));
  });

  it('tells nothing of an adventurer, a character a player brought, or a piece the rules know nothing of', async () => {
    types.typeOf('5.2.1/skeleton');
    await vi.waitFor(() => expect(types.typeOf('5.2.1/skeleton')).toBe('undead'));

    for (const key of ['5.2.1/@fighter/1', '5.2.1/@own', '5.2.1/nobody-at-all', '', 'later/skeleton'])
      expect(types.typeOf(key), key).toBeNull();
  });

  it('reads the rules of an edition once, however often it is asked of, and again where they could not be read', async () => {
    const rules = TestBed.inject(RulesLibraryService);
    const shelf = rules.shelf.bind(rules);
    const read = vi.spyOn(rules, 'shelf').mockRejectedValueOnce(new Error('offline'));

    types.typeOf('5.2.1/skeleton');
    types.typeOf('5.2.1/zombie');
    await lazyLoadsSettled();
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    await new Promise((settled) => setTimeout(settled));

    read.mockImplementation(shelf);
    await vi.waitFor(() => expect(types.typeOf('5.2.1/zombie')).toBe('undead'));
    types.typeOf('5.2.1/skeleton');
    expect(read).toHaveBeenCalledTimes(2);
  });
});
