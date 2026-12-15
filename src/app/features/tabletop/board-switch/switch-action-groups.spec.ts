import { MAX_SWITCH_DEPTH, SWITCH_ACTION_KINDS } from '@axe/domain/tabletop/board-switch/switch-definition';
import { SWITCH_EFFECT_KINDS } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { SWITCH_NESTED_KINDS } from '@axe/domain/tabletop/board-switch/switch-nested-action';
import {
  isEditableSwitchKind,
  SWITCH_ACTION_GROUPS,
  SWITCH_LEAF_KINDS,
  switchActionGroupsAt,
} from '@axe/features/tabletop/board-switch/switch-action-groups';

describe('the headings actions are added under', () => {
  it('puts every kind of action under exactly one heading', () => {
    const every = [...SWITCH_ACTION_KINDS, ...SWITCH_NESTED_KINDS, ...SWITCH_EFFECT_KINDS];
    const grouped = SWITCH_ACTION_GROUPS.flatMap((group) => group.kinds);

    expect([...grouped].sort()).toEqual([...every].sort());
    expect(new Set(grouped).size).toBe(grouped.length);
  });

  it('offers what the panel can write, forks and the like only where what they hold is still kept', () => {
    const top = switchActionGroupsAt(0).flatMap((group) => group.kinds);
    const deepest = switchActionGroupsAt(MAX_SWITCH_DEPTH);

    expect(top).toEqual(expect.arrayContaining(['say', 'switch', 'flag', 'branch', 'choice', 'random']));
    expect(top).not.toContain('area');
    expect(top).not.toContain('timer');
    expect(switchActionGroupsAt(MAX_SWITCH_DEPTH - 1).flatMap((group) => group.kinds)).toContain('branch');
    expect(deepest.map((group) => group.key)).not.toContain('fork');
    expect(deepest.flatMap((group) => group.kinds)).toEqual(
      top.filter((kind) => !['branch', 'choice', 'random'].includes(kind))
    );
  });

  it('lets an action be turned only into a kind that holds no list, in the order of the menu', () => {
    expect(SWITCH_LEAF_KINDS.slice(0, 3)).toEqual(['say', 'secret', 'reveal']);
    expect(SWITCH_LEAF_KINDS).toContain('flag');
    expect(SWITCH_LEAF_KINDS).not.toContain('branch');
    expect(isEditableSwitchKind('choice')).toBe(true);
    expect(isEditableSwitchKind('move')).toBe(false);
  });
});
