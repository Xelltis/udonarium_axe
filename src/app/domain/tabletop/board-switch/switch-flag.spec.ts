import { ObjectStore } from '@axe/core/sync/object-store';
import { defaultSwitchDefinition, SwitchDefinition } from '@axe/domain/tabletop/board-switch/switch-definition';
import { flagNamed, flagValueAfter, SwitchFlag, switchUsesFlag } from '@axe/domain/tabletop/board-switch/switch-flag';
import { newSwitchWord, noSwitchHeard } from '@axe/domain/tabletop/board-switch/switch-heard';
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

describe('which switches use a flag', () => {
  const lever = (name: string): SwitchDefinition => ({
    ...defaultSwitchDefinition(),
    actions: [{ kind: 'flag', name, move: 'add', value: 1, delayMs: 0, extra: {} }],
  });

  it('counts a switch that changes it, asks for it, or weighs it in a branch, in either list at any depth', () => {
    const asks: SwitchDefinition = {
      ...defaultSwitchDefinition(),
      requires: [{ kind: 'flag', name: 'レバー', compare: 'ge', value: 3, extra: {} }],
    };
    const weighsDeep: SwitchDefinition = {
      ...defaultSwitchDefinition(),
      flow: 'toggle',
      offActions: [
        {
          kind: 'choice',
          prompt: '',
          options: [
            {
              label: '',
              actions: [
                {
                  kind: 'branch',
                  test: { kind: 'flag', name: 'レバー', compare: 'eq', value: 1, extra: {} },
                  then: [],
                  otherwise: [],
                  delayMs: 0,
                  extra: {},
                },
              ],
              extra: {},
            },
          ],
          announce: true,
          delayMs: 0,
          extra: {},
        },
      ],
    };

    expect(switchUsesFlag(lever(' レバー '), 'レバー')).toBe(true);
    expect(switchUsesFlag(asks, ' レバー')).toBe(true);
    expect(switchUsesFlag(weighsDeep, 'レバー')).toBe(true);
  });

  it('counts a switch that changes the flag for a word it listens for', () => {
    const word = { ...newSwitchWord('鐘'), actions: lever('レバー').actions };
    const listens: SwitchDefinition = {
      ...defaultSwitchDefinition(),
      heard: { ...noSwitchHeard(), words: [word] },
    };

    expect(switchUsesFlag(listens, 'レバー')).toBe(true);
    expect(switchUsesFlag(listens, '扉')).toBe(false);
  });

  it('counts no switch that names another flag or a sheet value of the name, and nothing for no name', () => {
    const sheet: SwitchDefinition = {
      ...defaultSwitchDefinition(),
      requires: [{ kind: 'sheet', name: 'レバー', compare: 'ge', value: 1, consume: 0, extra: {} }],
    };

    expect(switchUsesFlag(lever('扉'), 'レバー')).toBe(false);
    expect(switchUsesFlag(sheet, 'レバー')).toBe(false);
    expect(switchUsesFlag(lever(''), ' ')).toBe(false);
  });
});
