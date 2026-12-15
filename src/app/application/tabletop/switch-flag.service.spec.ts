import { TestBed } from '@angular/core/testing';
import { SwitchFlagService } from '@axe/application/tabletop/switch-flag.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { SwitchFlag } from '@axe/domain/tabletop/board-switch/switch-flag';
import { SWITCH_NUMBER_LIMIT } from '@axe/domain/tabletop/board-switch/switch-requirement';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchFlagService', () => {
  let flags: SwitchFlagService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    flags = TestBed.inject(SwitchFlagService);
  });

  afterEach(() => {
    for (const flag of ObjectStore.instance.getObjects(SwitchFlag)) flag.destroy();
  });

  it('makes a flag the first time a switch changes it, and reads one it does not have as nought', () => {
    expect(flags.valueOf('レバー')).toBe(0);

    flags.change(' レバー ', 'add', 2);

    expect(flags.flags().map((flag) => [flag.name, flag.amount])).toEqual([['レバー', 2]]);
    expect(flags.valueOf('レバー')).toBe(2);
  });

  it('makes no second flag of a name, and finds a numbered name none goes by', () => {
    flags.create('フラグ1');

    expect(flags.create(' フラグ1 ')).toBeNull();
    expect(flags.create('  ')).toBeNull();
    expect(flags.freeName((index) => `フラグ${index}`)).toBe('フラグ2');
  });

  it('calls a flag by another name, but by no name and by none another flag goes by', () => {
    const lever = flags.create('レバー')!;
    flags.create('扉');

    expect(flags.rename(lever, ' 鐘 ')).toBe(true);
    expect(lever.name).toBe('鐘');
    expect(flags.rename(lever, '扉')).toBe(false);
    expect(flags.rename(lever, ' ')).toBe(false);
    expect(flags.rename(lever, '鐘')).toBe(true);
    expect(lever.name).toBe('鐘');
  });

  it('sets what a flag holds within the limit, sets every flag back to nought, and takes one away', () => {
    const lever = flags.create('レバー')!;
    const bell = flags.create('鐘')!;

    flags.setValue(lever, 10_000_000);
    flags.setValue(bell, -4.4);
    expect([lever.amount, bell.amount]).toEqual([SWITCH_NUMBER_LIMIT, -4]);

    flags.resetAll();
    expect([lever.amount, bell.amount]).toEqual([0, 0]);

    flags.remove(bell);
    expect(flags.flags()).toEqual([lever]);
  });
});
