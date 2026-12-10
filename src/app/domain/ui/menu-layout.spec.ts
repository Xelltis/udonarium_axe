import { DEFAULT_MENU_LAYOUTS, defaultMenuLayout } from '@axe/domain/ui/builtin-menu-layouts';
import { FEATURE_CATALOG, FEATURE_SECTIONS, FeatureSection, featureSectionKey } from '@axe/domain/ui/feature-catalog';
import { MENU_COMMANDS, MENU_SURFACES, menuCommandFits, menuCommandOf, MenuSurface } from '@axe/domain/ui/menu-command';
import {
  encodeMenuLayout,
  isMenuGroup,
  isMenuSurface,
  MenuGroup,
  MenuItem,
  menuItemsOf,
  menuPlaceOf,
  parseMenuLayout,
} from '@axe/domain/ui/menu-layout';

describe('how a menu is arranged', () => {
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
      expect(menuPlaceOf(DEFAULT_MENU_LAYOUTS.fab, 'mapEditor')?.group?.id).toBe('gmTools');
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

    it('opens the drawer with what is opened every session, and ends it with the AI link and the two guides', () => {
      const ids = DEFAULT_MENU_LAYOUTS.fab.nodes.map((node) => node.id);

      expect(ids.slice(0, 3)).toEqual(['peerMenu', 'chat', 'roomSettings']);
      expect(ids.slice(-3)).toEqual(['aiLink', 'featureGuide', 'buttonGuide']);
    });

    it('groups the drawer by the guide’s sections, in the guide’s order and under the guide’s names', () => {
      const groups = DEFAULT_MENU_LAYOUTS.fab.nodes.filter(isMenuGroup);

      expect(groups.map((group) => group.id)).toEqual(
        FEATURE_SECTIONS.filter((section) => groups.some((group) => group.id === section))
      );
      for (const group of groups) expect(group.labelKey).toBe(featureSectionKey(group.id as FeatureSection));
    });

    it('holds every command the drawer can hold once, under the section of the guide’s entry that names it', () => {
      const placed = menuItemsOf(DEFAULT_MENU_LAYOUTS.fab).map((item) => item.command);
      const fitting = MENU_COMMANDS.filter((command) => menuCommandFits(command, 'fab'))
        .map((command) => command.key)
        .filter((key) => !key.startsWith('topDown'));
      const sectionOf = (command: string) => FEATURE_CATALOG.find((entry) => entry.commands.includes(command))!.section;

      expect([...placed].sort()).toEqual([...fitting].sort());
      for (const group of DEFAULT_MENU_LAYOUTS.fab.nodes.filter(isMenuGroup)) {
        for (const item of group.items) expect(sectionOf(item.command), item.command).toBe(group.id);
      }
    });

    it('sets a section left with one command down as that command, rather than as a small menu of one', () => {
      const groups = DEFAULT_MENU_LAYOUTS.fab.nodes.filter(isMenuGroup);

      expect(groups.every((group) => group.items.length > 1)).toBe(true);
      expect(menuPlaceOf(DEFAULT_MENU_LAYOUTS.fab, 'diceTableSetting')).toEqual({ group: null });
    });

    it('holds this screen’s own settings together, the widgets of a feature beside the feature', () => {
      const commandsOf = (id: string) =>
        (DEFAULT_MENU_LAYOUTS.fab.nodes.find((node) => node.id === id) as MenuGroup).items.map((item) => item.command);

      expect(commandsOf('screenSettings')).toEqual(expect.arrayContaining(['theme', 'language', 'widgetClock']));
      expect(commandsOf('media')).toEqual(expect.arrayContaining(['jukebox', 'widgetMiniPlayer', 'soundSettings']));
      expect(commandsOf('character').slice(0, 3)).toEqual(['characterGenerator', 'inventory', 'characterRoster']);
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
