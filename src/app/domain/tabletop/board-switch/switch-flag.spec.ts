import { ObjectStore } from '@axe/core/sync/object-store';
import { flagNamed, flagValueAfter, SwitchFlag } from '@axe/domain/tabletop/board-switch/switch-flag';
import { SWITCH_NUMBER_LIMIT } from '@axe/domain/tabletop/board-switch/switch-requirement';

describe('a flag of the room the switches keep', () => {
  afterEach(() => {
    for (const flag of ObjectStore.instance.getObjects(SwitchFlag)) flag.destroy();
  });

  function flag(name: string, value: unknown): SwitchFlag {
    const made = new SwitchFlag();
    made.initialize();
    made.name = name;
    made.value = value as number | string;
    return made;
  }

  it('holds a whole number within the limit, and nought where it is handed empty or anything but a number', () => {
    expect(flag('レバー', 3).amount).toBe(3);
    expect(flag('端数', 2.6).amount).toBe(3);
    expect(flag('空', '').amount).toBe(0);
    expect(flag('読み戻した', ' 7 ').amount).toBe(7);
    expect(flag('文字', 'abc').amount).toBe(0);
    expect(flag('大きい', 10_000_000).amount).toBe(SWITCH_NUMBER_LIMIT);
  });

  it('adds, takes away and sets, and stays within the limit either way', () => {
    expect(flagValueAfter(2, 'add', 1)).toBe(3);
    expect(flagValueAfter(2, 'subtract', 5)).toBe(-3);
    expect(flagValueAfter(2, 'set', 7)).toBe(7);
    expect(flagValueAfter(SWITCH_NUMBER_LIMIT, 'add', 1)).toBe(SWITCH_NUMBER_LIMIT);
    expect(flagValueAfter(-SWITCH_NUMBER_LIMIT, 'subtract', 1)).toBe(-SWITCH_NUMBER_LIMIT);
  });

  it('is found by its name with the ends trimmed, and an empty name finds none', () => {
    const lever = flag(' レバー ', 1);
    const door = flag('扉', 0);

    expect(flagNamed([lever, door], 'レバー')).toBe(lever);
    expect(flagNamed([lever, door], ' 扉')).toBe(door);
    expect(flagNamed([lever, door], '鍵')).toBeNull();
    expect(flagNamed([lever, door], '  ')).toBeNull();
  });
});
