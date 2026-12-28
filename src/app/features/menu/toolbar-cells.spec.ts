import type { MenuEntryView } from '@axe/features/menu/menu-command.service';
import { shortNameKeyOf, toolbarCellsOf } from '@axe/features/menu/toolbar-cells';

function entry(key: string, custom: MenuEntryView['custom'] = null): MenuEntryView {
  return { id: `e-${key}`, command: { key }, custom } as unknown as MenuEntryView;
}

describe('the cells of a toolbar', () => {
  const idsOf = (keys: string[]) => toolbarCellsOf(keys.map((key) => entry(key))).map((cell) => cell.id);

  it('gives each tool a cell, and the switches over the pieces that stand side by side one between them', () => {
    expect(idsOf(['ruler', 'nameLabels', 'resourceBars', 'buffs', 'speechBubbles', 'inventory'])).toEqual([
      'e-ruler',
      'over-pieces:e-nameLabels',
      'e-inventory',
    ]);
    const [cell] = toolbarCellsOf([entry('buffs'), entry('nameLabels')]);
    expect(cell.entry).toBeNull();
    expect(cell.switches.map((held) => held.id)).toEqual(['e-buffs', 'e-nameLabels']);
  });

  it('leaves a switch standing by itself a tool like any, in the order it was arranged', () => {
    expect(idsOf(['buffs', 'ruler', 'nameLabels'])).toEqual(['e-buffs', 'e-ruler', 'e-nameLabels']);
  });

  it('may put away what a list can press as well as the row, and nothing that draws itself', () => {
    const cells = toolbarCellsOf([entry('ruler'), entry('persona', 'persona'), entry('buffs'), entry('nameLabels')]);

    expect(cells.map((cell) => cell.mayPutAway)).toEqual([true, false, true]);
  });

  it('has a short name for what says too much under a mark, and none for what does not', () => {
    expect(shortNameKeyOf('rangeShortcut')).toBe('app.fab.toolShort.rangeShortcut');
    expect(shortNameKeyOf('ruler')).toBeNull();
  });
});
