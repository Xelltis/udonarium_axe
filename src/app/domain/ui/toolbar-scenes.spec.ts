import { PeerRole } from '@axe/domain/peer/peer-role';
import { defaultMenuLayout } from '@axe/domain/ui/builtin-menu-layouts';
import {
  baseMenuSurfaceOf,
  isMenuCommandOffered,
  MENU_SURFACES,
  menuCommandFits,
  menuCommandOf,
  menuCommandsFor,
  menuLabelHead,
  menuLabelWithoutAside,
  menuSurfaceTakesGroups,
  sceneOfSurface,
  sceneSurfaceOf,
  TOOLBAR_SCENES,
  ToolbarSurface,
} from '@axe/domain/ui/menu-command';
import { menuItemsOf } from '@axe/domain/ui/menu-layout';
import { encodeMenuLayoutFile, parseMenuLayoutFile } from '@axe/domain/ui/menu-layout-file';
import { seatOf } from '@axe/testing/menu-seat';

const TOOLBARS: readonly { toolbar: ToolbarSurface; role: PeerRole }[] = [
  { toolbar: 'gmToolbar', role: PeerRole.GameMaster },
  { toolbar: 'plToolbar', role: PeerRole.Player },
];

function commandsOn(surface: (typeof MENU_SURFACES)[number]): string[] {
  return menuItemsOf(defaultMenuLayout(surface)).map((item) => item.command);
}

describe('the lineups of a toolbar for the scenes of play', () => {
  it('are menus of their own, one for each scene of each toolbar, read back as that scene', () => {
    for (const { toolbar } of TOOLBARS) {
      for (const scene of TOOLBAR_SCENES) {
        const surface = sceneSurfaceOf(toolbar, scene);

        expect(MENU_SURFACES).toContain(surface);
        expect(sceneOfSurface(surface)).toBe(scene);
        expect(baseMenuSurfaceOf(surface)).toBe(toolbar);
      }
    }
    expect(sceneOfSurface('gmToolbar')).toBeNull();
    expect(baseMenuSurfaceOf('fab')).toBe('fab');
    expect(baseMenuSurfaceOf('chatTools')).toBe('chatTools');
  });

  it('take what their toolbar takes and nothing else, and no small menus', () => {
    const persona = menuCommandOf('persona')!;
    const firstPersonView = menuCommandOf('firstPersonView')!;

    expect(menuCommandFits(persona, 'gmPlay')).toBe(true);
    expect(menuCommandFits(persona, 'plPlay')).toBe(false);
    expect(menuCommandFits(firstPersonView, 'gmBattle')).toBe(false);
    expect(menuSurfaceTakesGroups('gmStage')).toBe(false);
    expect(menuCommandsFor('plBattle', seatOf(PeerRole.Player)).map((command) => command.key)).toEqual(
      menuCommandsFor('plToolbar', seatOf(PeerRole.Player)).map((command) => command.key)
    );
  });

  describe.each(TOOLBARS)('as $toolbar comes', ({ toolbar, role }) => {
    it('hold only commands that exist, fit the toolbar and are offered to the seat that has it', () => {
      for (const scene of TOOLBAR_SCENES) {
        const surface = sceneSurfaceOf(toolbar, scene);
        for (const key of commandsOn(surface)) {
          const command = menuCommandOf(key);
          expect(command, `${surface}: ${key}`).not.toBeNull();
          expect(menuCommandFits(command!, surface), `${surface}: ${key} fits`).toBe(true);
          expect(isMenuCommandOffered(command!, seatOf(role)), `${surface}: ${key} offered`).toBe(true);
        }
      }
    });

    it('hold between them everything the toolbar itself holds, so working by scene loses nothing', () => {
      const inScenes = new Set(TOOLBAR_SCENES.flatMap((scene) => commandsOn(sceneSurfaceOf(toolbar, scene))));

      expect(commandsOn(toolbar).filter((key) => !inScenes.has(key))).toEqual([]);
    });

    it('leave taking back and doing again to the menu and the keys, for more of the other tools to stay on the one row', () => {
      for (const surface of [toolbar, ...TOOLBAR_SCENES.map((scene) => sceneSurfaceOf(toolbar, scene))]) {
        expect(commandsOn(surface), surface).not.toContain('undo');
        expect(commandsOn(surface), surface).not.toContain('redo');
      }
      expect(commandsOn('fab')).toEqual(expect.arrayContaining(['undo', 'redo']));
    });

    it('each say whose turn it is, and none names a tool twice', () => {
      for (const scene of TOOLBAR_SCENES) {
        const keys = commandsOn(sceneSurfaceOf(toolbar, scene));

        expect(keys, scene).toContain('turnIndicator');
        expect(new Set(keys).size, scene).toBe(keys.length);
      }
    });
  });

  it('are carried in the file of arrangements beside the menus, and a file from before them still reads', () => {
    const lineup = { nodes: [{ id: 'jukebox', command: 'jukebox' }] };
    const bar = { nodes: [{ id: 'darkness', command: 'darkness' }] };

    const read = parseMenuLayoutFile(encodeMenuLayoutFile({ gmToolbar: bar, gmStage: lineup }));
    expect(read!.gmStage!.nodes.map((node) => node.id)).toEqual(['jukebox']);
    expect(read!.gmToolbar!.nodes.map((node) => node.id)).toEqual(['darkness']);

    const before = parseMenuLayoutFile(JSON.stringify({ axeMenus: 1, layouts: { gmToolbar: bar.nodes } }));
    expect(Object.keys(before!)).toEqual(['gmToolbar']);
  });
});

describe('menuLabelHead', () => {
  it('names what an entry is, without the state or the aside its label goes on to say', () => {
    expect(menuLabelHead('暗闇: オフ（クリックでオン）')).toBe('暗闇');
    expect(menuLabelHead('名前：表示中')).toBe('名前');
    expect(menuLabelHead('オブジェクト一覧（GM）')).toBe('オブジェクト一覧');
    expect(menuLabelHead('Object list (GM)')).toBe('Object list');
    expect(menuLabelHead('物差し')).toBe('物差し');
  });

  it('keeps a label that would be left with nothing', () => {
    expect(menuLabelHead('（仮）')).toBe('（仮）');
  });
});

describe('menuLabelWithoutAside', () => {
  it('drops the aside a state ends on, which is about the pointer', () => {
    expect(menuLabelWithoutAside('暗闇: オン（クリックでオフ）')).toBe('暗闇: オン');
    expect(menuLabelWithoutAside('Darkness: on (click to turn off)')).toBe('Darkness: on');
  });

  it('keeps what a label that names no state has in brackets, and a state with no aside', () => {
    expect(menuLabelWithoutAside('バフ表示（全体）')).toBe('バフ表示（全体）');
    expect(menuLabelWithoutAside('卓の画質: 自動')).toBe('卓の画質: 自動');
    expect(menuLabelWithoutAside('物差し')).toBe('物差し');
  });
});
