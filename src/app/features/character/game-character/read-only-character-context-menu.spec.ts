import { ContextMenuSeparator } from '@axe/application/ui/context-menu.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { buildReadOnlyCharacterContextMenu } from '@axe/features/character/game-character/read-only-character-context-menu';

describe('buildReadOnlyCharacterContextMenu', () => {
  const t = (key: string) => key;
  const piece = { targeted: false } as GameCharacter;
  const names = (entries: { name: string }[]) => entries.map((entry) => entry.name);

  it('offers only what reads the piece or aims from it, after what else lies under the pointer', () => {
    const below = { name: 'overlap' };

    const menu = buildReadOnlyCharacterContextMenu(
      piece,
      {
        onShowDetail: vi.fn(),
        onShowMemo: vi.fn(),
        onToggleTarget: vi.fn(),
        onClearTargets: vi.fn(),
        onViewFirstPerson: vi.fn(),
        onFollowFromBehind: vi.fn(),
        onMeasureFrom: vi.fn(),
      },
      t,
      [below]
    );

    expect(menu[0]).toBe(below);
    expect(menu[1]).toBe(ContextMenuSeparator);
    expect(names(menu).filter((name) => name !== '')).toEqual([
      'overlap',
      'feature.character.contextMenu.showDetail',
      'feature.character.contextMenu.memo',
      'feature.character.contextMenu.viewFirstPerson',
      'feature.character.contextMenu.followFromBehind',
      'feature.character.contextMenu.measureFrom',
      'feature.character.contextMenu.target',
      'feature.character.contextMenu.clearTargets',
    ]);
  });

  it('leaves out what is not offered, and marks the piece aimed at', () => {
    const onToggleTarget = vi.fn();

    const menu = buildReadOnlyCharacterContextMenu(
      { targeted: true } as GameCharacter,
      { onShowDetail: vi.fn(), onToggleTarget },
      t
    );
    menu.find((entry) => entry.name.endsWith('target'))?.action?.();

    expect(names(menu)).toEqual([
      'feature.character.contextMenu.showDetail',
      '',
      '✔ feature.character.contextMenu.target',
    ]);
    expect(onToggleTarget).toHaveBeenCalledOnce();
  });

  it('lists aiming at a piece kept from every aim as a row that cannot be pressed, telling why', () => {
    const menu = buildReadOnlyCharacterContextMenu(
      { targeted: false, isUntargetable: true } as GameCharacter,
      { onShowDetail: vi.fn(), onToggleTarget: vi.fn() },
      t
    );

    expect(menu.at(-1)).toEqual({
      name: 'feature.character.contextMenu.targetfeature.character.contextMenu.targetRefused',
      enabled: false,
    });
  });

  it('offers the entries for its switches last, which anybody may press', () => {
    const press = { name: 'press' };

    const menu = buildReadOnlyCharacterContextMenu(
      piece,
      { onShowDetail: vi.fn(), onToggleTarget: vi.fn() },
      t,
      [],
      [press]
    );

    expect(menu.slice(-2)).toEqual([ContextMenuSeparator, press]);
  });
});
