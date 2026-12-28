import { DEFAULT_MENU_LAYOUTS, defaultMenuLayout } from '@axe/domain/ui/builtin-menu-layouts';
import {
  isLeftOutOfBuild,
  MENU_COMMANDS,
  MENU_SURFACES,
  type MenuCommand,
  menuCommandFits,
  menuCommandOf,
  MenuSurface,
} from '@axe/domain/ui/menu-command';
import {
  encodeMenuLayout,
  isMenuGroup,
  isMenuSurface,
  MenuGroup,
  MenuItem,
  menuItemsOf,
  menuOfBuild,
  menuPlaceOf,
  parseMenuLayout,
} from '@axe/domain/ui/menu-layout';
import { roomPanelNamed } from '@axe/domain/ui/room-panel';

describe('how a menu is arranged', () => {
  describe('in a build that leaves a command out', () => {
    const plain = (key: string) => isLeftOutOfBuild(key, false);

    it('is without it, and with everything else as it was', () => {
      const fab = DEFAULT_MENU_LAYOUTS.fab;
      const keys = (layout: typeof fab) => menuItemsOf(layout).map(({ command }) => command);

      expect(keys(fab)).toContain('voiceCall');
      expect(keys(menuOfBuild(fab, plain))).toEqual(keys(fab).filter((key) => key !== 'voiceCall'));
      expect(menuOfBuild(DEFAULT_MENU_LAYOUTS.gmToolbar, plain)).toBe(DEFAULT_MENU_LAYOUTS.gmToolbar);
    });

    it('still holds what this version does not know, as an arrangement of another version may', () => {
      const kept = { ...DEFAULT_MENU_LAYOUTS.fab, nodes: [{ id: 'later', command: 'fromALaterVersion' }] };
      expect(menuOfBuild(kept, plain)).toBe(kept);
    });
  });

  describe('writing it down and reading it back', () => {
    it('brings back what it wrote', () => {
      const written = encodeMenuLayout(DEFAULT_MENU_LAYOUTS.fab);

      const read = parseMenuLayout(written);

      expect(read).toBeTruthy();
      expect(read!.nodes.map((node) => node.id)).toEqual(DEFAULT_MENU_LAYOUTS.fab.nodes.map((node) => node.id));
    });

    it('keeps the name and mark somebody gave an entry', () => {
      const read = parseMenuLayout('[{"id":"a","command":"chat","label":"おしゃべり","icon":"forum"}]');

      expect(read!.nodes[0]).toEqual({ id: 'a', command: 'chat', label: 'おしゃべり', icon: 'forum' });
    });

    it('answers nothing at all for text that is not an arrangement', () => {
      expect(parseMenuLayout('{')).toBeNull();
      expect(parseMenuLayout('"a menu"')).toBeNull();
      expect(parseMenuLayout('{"nodes":[]}')).toBeNull();
    });

    it('reads an arrangement somebody emptied as empty rather than as nothing said', () => {
      expect(parseMenuLayout('[]')).toEqual({ nodes: [] });
    });

    it('leaves out an entry naming no command, and keeps the rest', () => {
      const read = parseMenuLayout('[{"id":"a"},{"id":"b","command":"chat"},7,null]');

      expect(read!.nodes.map((node) => node.id)).toEqual(['b']);
    });

    it('keeps an entry naming a command this version has never heard of', () => {
      // Dropping it here would lose it for good; a menu drops it as it draws instead.
      const read = parseMenuLayout('[{"id":"a","command":"somethingLater"}]');

      expect(read!.nodes).toHaveLength(1);
    });

    it('names an entry after its command where it was written without a name of its own', () => {
      expect(parseMenuLayout('[{"command":"chat"}]')!.nodes[0].id).toBe('chat');
    });

    it('flattens a small menu found inside a small menu, since one level is as deep as it goes', () => {
      const read = parseMenuLayout(
        '[{"id":"g","icon":"folder","items":[{"id":"h","icon":"folder","items":[]},{"id":"i","command":"chat"}]}]'
      );

      const group = read!.nodes[0] as MenuGroup;
      expect(isMenuGroup(group)).toBe(true);
      expect(group.items.map((item) => item.command)).toEqual(['chat']);
    });
  });

  describe('menuItemsOf', () => {
    it('gathers what is inside the small menus along with what is not', () => {
      const commands = menuItemsOf(DEFAULT_MENU_LAYOUTS.fab).map((item) => item.command);

      expect(commands).toContain('peerMenu');
      expect(commands).toContain('mapEditor');
    });
  });

  describe('menuPlaceOf', () => {
    it('finds an entry straight on the menu', () => {
      expect(menuPlaceOf(DEFAULT_MENU_LAYOUTS.fab, 'chat')).toEqual({ group: null });
    });

    it('finds an entry inside a small menu, and names the small menu', () => {
      expect(menuPlaceOf(DEFAULT_MENU_LAYOUTS.fab, 'mapEditor')?.group?.id).toBe('table');
    });

    it('answers nothing for a menu that does not hold the command', () => {
      expect(menuPlaceOf(DEFAULT_MENU_LAYOUTS.plToolbar, 'mapEditor')).toBeNull();
    });
  });

  describe('isMenuSurface', () => {
    it('knows the three menus and nothing else', () => {
      expect(isMenuSurface('fab')).toBe(true);
      expect(isMenuSurface('gmToolbar')).toBe(true);
      expect(isMenuSurface('sideboard')).toBe(false);
    });
  });

  describe('the way the menus come', () => {
    it('names only commands this version has', () => {
      for (const surface of MENU_SURFACES as readonly MenuSurface[]) {
        for (const item of menuItemsOf(DEFAULT_MENU_LAYOUTS[surface])) {
          expect(menuCommandOf(item.command), `${surface}/${item.command}`).toBeTruthy();
        }
      }
    });

    it('puts every command on a menu it fits', () => {
      for (const surface of MENU_SURFACES as readonly MenuSurface[]) {
        for (const item of menuItemsOf(DEFAULT_MENU_LAYOUTS[surface])) {
          expect(menuCommandFits(menuCommandOf(item.command)!, surface), `${surface}/${item.command}`).toBe(true);
        }
      }
    });

    it('names every entry of a menu apart from every other', () => {
      for (const surface of MENU_SURFACES as readonly MenuSurface[]) {
        const ids = DEFAULT_MENU_LAYOUTS[surface].nodes.map((node) => node.id);
        expect(new Set(ids).size, surface).toBe(ids.length);
      }
    });

    it('draws the drawer as it has always been drawn, the AI after it, then the two guides and the way to report a problem', () => {
      expect(DEFAULT_MENU_LAYOUTS.fab.nodes.map((node) => node.id)).toEqual([
        'peerMenu',
        'chat',
        'voiceCall',
        'roomSettings',
        'tabletopDisplay',
        'table',
        'gameResources',
        'media',
        'saveLoad',
        'widgets',
        'display',
        'aiLink',
        'aiGm',
        'featureGuide',
        'buttonGuide',
        'bugReport',
      ]);
    });

    it('holds every command the drawer can hold once, but for how a table seen from straight above is shown and each game of the minigames', () => {
      const placed = menuItemsOf(DEFAULT_MENU_LAYOUTS.fab).map((item) => item.command);
      const aGame = (command: MenuCommand) =>
        command.action.kind === 'panel' && roomPanelNamed(command.action.panel).panel === 'minigames';
      const fitting = MENU_COMMANDS.filter((command) => menuCommandFits(command, 'fab'))
        .filter((command) => command.key === 'minigames' || !aGame(command))
        .map((command) => command.key)
        .filter((key) => !key.startsWith('topDown') && !key.startsWith('seatView'));

      expect([...placed].sort()).toEqual([...fitting].sort());
    });

    it('keeps what each small menu has always held at its head, in the order it held them', () => {
      const commandsOf = (id: string) =>
        (DEFAULT_MENU_LAYOUTS.fab.nodes.find((node) => node.id === id) as MenuGroup).items.map((item) => item.command);

      expect(commandsOf('table').slice(0, 7)).toEqual([
        'tableSetting',
        'scene',
        'mapEditor',
        'dungeonGenerator',
        'visualNovel',
        'firstPersonView',
        'ruler',
      ]);
      expect(commandsOf('gameResources').slice(0, 7)).toEqual([
        'inventory',
        'characterRoster',
        'buffManager',
        'statusAilment',
        'diceTableSetting',
        'handRail',
        'handOverview',
      ]);
      expect(commandsOf('saveLoad').slice(0, 5)).toEqual([
        'save',
        'zipLoad',
        'importCharacter',
        'startRoomKeep',
        'startRoomForget',
      ]);
      expect(commandsOf('display').slice(0, 2)).toEqual(['theme', 'skin']);
    });

    it('sets what came later in the small menu it belongs to, the switch of docking beside the dense layout', () => {
      const commandsOf = (id: string) =>
        (DEFAULT_MENU_LAYOUTS.fab.nodes.find((node) => node.id === id) as MenuGroup).items.map((item) => item.command);

      expect(commandsOf('table')).toEqual(expect.arrayContaining(['darkness', 'fog', 'objectList', 'partyList']));
      expect(commandsOf('gameResources')).toEqual(expect.arrayContaining(['characterGenerator', 'npcBar', 'myDice']));
      expect(commandsOf('saveLoad')).toEqual(expect.arrayContaining(['roomSnapshot', 'replay']));
      expect(commandsOf('display')).toEqual(expect.arrayContaining(['nameLabels', 'buffView']));
      const display = commandsOf('display');
      expect(display[display.indexOf('denseLayout') + 1]).toBe('docking');
    });

    it('puts the inventory and then the list of pieces to aim at on both toolbars, next to the lists each already leads with', () => {
      const commands = (surface: 'gmToolbar' | 'plToolbar') =>
        DEFAULT_MENU_LAYOUTS[surface].nodes.map((node) => (node as MenuItem).command);

      expect(commands('gmToolbar').slice(0, 5)).toEqual([
        'objectList',
        'npcBar',
        'partyList',
        'inventory',
        'targetList',
      ]);
      expect(commands('plToolbar').slice(0, 3)).toEqual(['ownedCharacters', 'inventory', 'targetList']);
    });

    it('hands out a copy, so arranging one screen does not arrange every screen', () => {
      const mine = defaultMenuLayout('fab');
      const yours = defaultMenuLayout('fab');

      expect(mine.nodes).not.toBe(yours.nodes);
      expect(mine.nodes[0]).not.toBe(DEFAULT_MENU_LAYOUTS.fab.nodes[0]);
      expect(mine.nodes.map((node) => node.id)).toEqual(yours.nodes.map((node) => node.id));
    });
  });
});
