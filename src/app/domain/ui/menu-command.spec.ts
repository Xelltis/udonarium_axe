import { PeerRole } from '@axe/domain/peer/peer-role';
import {
  CHAT_TOOLS,
  chatToolOf,
  isAudienceOffered,
  isMenuCommandOffered,
  MENU_COMMANDS,
  MENU_SURFACES,
  menuCommandFits,
  menuCommandOf,
  menuCommandsFor,
  menuMarkOf,
  MenuSurface,
  panelCommandOf,
  toolbarLineupOf,
  toolbarOfSurface,
} from '@axe/domain/ui/menu-command';
import { ROOM_PANELS } from '@axe/domain/ui/room-panel';
import { seatOf } from '@axe/testing/menu-seat';

describe('the table of what a menu can do', () => {
  it('gives every command a name of its own', () => {
    const keys = MENU_COMMANDS.map((command) => command.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('gives every command a mark and a name to show', () => {
    for (const command of MENU_COMMANDS) {
      expect(command.icon.length).toBeGreaterThan(0);
      expect(command.labelKey.length).toBeGreaterThan(0);
    }
  });

  it('only opens panels the room has', () => {
    for (const command of MENU_COMMANDS) {
      if (command.action.kind !== 'panel') continue;
      expect(ROOM_PANELS).toContain(command.action.panel);
    }
  });

  it('puts every command on at least one menu, and names no menu twice', () => {
    for (const command of MENU_COMMANDS) {
      expect(command.surfaces.length).toBeGreaterThan(0);
      expect(new Set(command.surfaces).size).toBe(command.surfaces.length);
      for (const surface of command.surfaces) expect(MENU_SURFACES).toContain(surface);
    }
  });

  describe('menuMarkOf', () => {
    it('marks what opens a panel as a panel, what switches as a switch, and what only does or moves on as neither', () => {
      for (const command of MENU_COMMANDS) {
        if (command.tool) continue;
        const kind = command.action.kind;
        expect(menuMarkOf(command)).toBe(kind === 'panel' ? 'panel' : kind === 'toggle' ? 'switch' : 'none');
      }
    });

    it('marks as tools the brush of the ground, the ruler and the first-person view, and nothing else', () => {
      const tools = MENU_COMMANDS.filter((command) => menuMarkOf(command) === 'tool').map((command) => command.key);
      expect(tools.sort()).toEqual(['firstPerson', 'firstPersonView', 'groundBrush', 'ruler']);
    });
  });

  describe('menuCommandOf', () => {
    it('finds a command by name', () => {
      expect(menuCommandOf('chat')?.action).toEqual({ kind: 'panel', panel: 'chatWindow' });
    });

    it('answers nothing for a name this version does not know', () => {
      expect(menuCommandOf('somethingAVersionToComeWillHave')).toBeNull();
    });
  });

  describe('panelCommandOf', () => {
    it('finds the command opening a room panel by the panel', () => {
      expect(panelCommandOf('chatWindow')).toMatchObject({
        key: 'chat',
        icon: 'speaker_notes',
        labelKey: 'app.fab.chat',
      });
    });

    it('answers nothing for a panel no command opens', () => {
      expect(panelCommandOf('characterImport')).toBeNull();
      expect(panelCommandOf('')).toBeNull();
    });

    it('opens each room panel by one command at most', () => {
      const opened = MENU_COMMANDS.flatMap((command) =>
        command.action.kind === 'panel' ? [command.action.panel] : []
      );
      expect(new Set(opened).size).toBe(opened.length);
    });
  });

  describe('who a command is offered to', () => {
    function commandFor(key: string) {
      const command = menuCommandOf(key);
      expect(command).toBeTruthy();
      return command!;
    }

    it('offers what anyone may have to all three roles', () => {
      const chat = commandFor('chat');
      expect(isMenuCommandOffered(chat, seatOf(PeerRole.GameMaster))).toBe(true);
      expect(isMenuCommandOffered(chat, seatOf(PeerRole.Player))).toBe(true);
      expect(isMenuCommandOffered(chat, seatOf(PeerRole.Guest))).toBe(true);
    });

    it("keeps the master's own from everybody else", () => {
      const editor = commandFor('mapEditor');
      expect(isMenuCommandOffered(editor, seatOf(PeerRole.GameMaster))).toBe(true);
      expect(isMenuCommandOffered(editor, seatOf(PeerRole.Player))).toBe(false);
      expect(isMenuCommandOffered(editor, seatOf(PeerRole.Guest))).toBe(false);
    });

    it('keeps what is played with from those only watching', () => {
      const hand = commandFor('handRail');
      expect(isMenuCommandOffered(hand, seatOf(PeerRole.GameMaster))).toBe(true);
      expect(isMenuCommandOffered(hand, seatOf(PeerRole.Player))).toBe(true);
      expect(isMenuCommandOffered(hand, seatOf(PeerRole.Guest))).toBe(false);
    });

    it("offers a player's own bar to the players alone", () => {
      const bar = commandFor('widgetPlToolbar');
      expect(isMenuCommandOffered(bar, seatOf(PeerRole.Player))).toBe(true);
      expect(isMenuCommandOffered(bar, seatOf(PeerRole.GameMaster))).toBe(false);
      expect(isMenuCommandOffered(bar, seatOf(PeerRole.Guest))).toBe(false);
    });

    it('offers what changes the board to whoever the room lets change it, whatever the role', () => {
      const audience = 'boardEditor';

      expect(isAudienceOffered(audience, seatOf(PeerRole.GameMaster))).toBe(true);
      expect(isAudienceOffered(audience, seatOf(PeerRole.Player))).toBe(true);
      expect(isAudienceOffered(audience, seatOf(PeerRole.Player, false))).toBe(false);
      expect(isAudienceOffered(audience, seatOf(PeerRole.Guest))).toBe(false);
      expect(isAudienceOffered('playing', seatOf(PeerRole.Player, false))).toBe(true);
    });

    it('offers what makes things on the table to whoever the room lets make them, whatever the role', () => {
      const dock = commandFor('widgetPlaceDock');

      expect(isMenuCommandOffered(dock, seatOf(PeerRole.GameMaster))).toBe(true);
      expect(isMenuCommandOffered(dock, seatOf(PeerRole.Player))).toBe(true);
      expect(isMenuCommandOffered(dock, seatOf(PeerRole.Player, true, false))).toBe(false);
      expect(isMenuCommandOffered(dock, seatOf(PeerRole.Guest))).toBe(false);
      expect(isAudienceOffered('playing', seatOf(PeerRole.Player, true, false))).toBe(true);
      expect(isAudienceOffered('boardEditor', seatOf(PeerRole.Player, true, false))).toBe(true);
    });

    it('offers the voice call to every seat, watching or not, only in a room that carries it', () => {
      const call = commandFor('voiceCall');

      expect(isMenuCommandOffered(call, seatOf(PeerRole.GameMaster))).toBe(true);
      expect(isMenuCommandOffered(call, seatOf(PeerRole.Guest))).toBe(true);
      expect(isMenuCommandOffered(call, seatOf(PeerRole.GameMaster, true, true, false))).toBe(false);
      expect(isMenuCommandOffered(call, seatOf(PeerRole.Guest, false, false, false))).toBe(false);
      expect(isAudienceOffered('anyone', seatOf(PeerRole.Guest, false, false, false))).toBe(true);
    });
  });

  describe('where a command may be put', () => {
    it('keeps what draws itself to the menu it was drawn for', () => {
      const persona = menuCommandOf('persona')!;
      expect(menuCommandFits(persona, 'gmToolbar')).toBe(true);
      expect(menuCommandFits(persona, 'plToolbar')).toBe(false);
      expect(menuCommandFits(persona, 'fab')).toBe(false);
    });

    it('offers a menu only what fits it and what the role may have', () => {
      const offered = menuCommandsFor('plToolbar', seatOf(PeerRole.Player)).map((command) => command.key);
      expect(offered).toContain('activeCharacter');
      expect(offered).not.toContain('persona');
      expect(offered).not.toContain('mapEditor');
    });

    it('offers a guest nothing that acts on the table', () => {
      const offered = menuCommandsFor('fab', seatOf(PeerRole.Guest)).map((command) => command.key);
      expect(offered).toContain('chat');
      expect(offered).not.toContain('zipLoad');
      expect(offered).not.toContain('darkness');
    });

    it('leaves a small menu open behind a switch of this seat, and closes it behind anything else', () => {
      const stays = (key: string) => MENU_COMMANDS.find((command) => command.key === key)?.stays === true;

      expect(['theme', 'language', 'motion', 'renderLite', 'seatViewFlat'].every(stays)).toBe(true);
      expect(['widgetClock', 'widgetMiniPlayer', 'widgetPlToolbar'].every(stays)).toBe(true);
      expect(['skin', 'inventory', 'zipLoad', 'handRail', 'visualNovel', 'useMobileLayout'].some(stays)).toBe(false);
    });

    it('finds the window of the view by the name its switch once went by, as menus and hotbars may still hold it', () => {
      expect(menuCommandOf('viewMode')).toBe(menuCommandOf('tabletopDisplay'));
      expect(menuCommandOf('viewMode')?.action).toEqual({ kind: 'panel', panel: 'tabletopDisplay' });
    });

    it('keeps the names the tests reached the drawer by before it was arranged', () => {
      const testIdOf = (key: string) => MENU_COMMANDS.find((command) => command.key === key)?.testId;

      expect(testIdOf('handRail')).toBe('fab-entry-hand');
      expect(testIdOf('theme')).toBe('seat-theme');
      expect(testIdOf('zipLoad')).toBe('save-load-load');
    });

    it('keeps the chat tools to the chat, and the rest off it', () => {
      const onChat = menuCommandsFor('chatTools', seatOf(PeerRole.Guest));
      expect(onChat.map((command) => command.key)).toEqual(CHAT_TOOLS.map((tool) => `chat:${tool}`));
      expect(onChat.map(chatToolOf)).toEqual([...CHAT_TOOLS]);
      for (const surface of ['fab', 'gmToolbar', 'plToolbar'] as const) {
        expect(
          menuCommandsFor(surface, seatOf(PeerRole.GameMaster)).some((command) => chatToolOf(command) !== null)
        ).toBe(false);
      }
      expect(chatToolOf(menuCommandOf('chat')!)).toBeNull();
    });

    it('offers every menu something', () => {
      for (const surface of MENU_SURFACES as readonly MenuSurface[]) {
        expect(menuCommandsFor(surface, seatOf(PeerRole.GameMaster)).length).toBeGreaterThan(0);
      }
    });
  });

  describe('the lineups of a toolbar', () => {
    it('draws its own lineup turned to the whole of it, and the scene’s lineup turned to a scene', () => {
      expect(toolbarLineupOf('gmToolbar', 'all')).toBe('gmToolbar');
      expect(toolbarLineupOf('gmToolbar', 'battle')).toBe('gmBattle');
      expect(toolbarLineupOf('plToolbar', 'stage')).toBe('plStage');
    });

    it('finds the toolbar a lineup belongs to, and none for the drawer and the chat tools', () => {
      expect(toolbarOfSurface('gmToolbar')).toBe('gmToolbar');
      expect(toolbarOfSurface('gmPrepare')).toBe('gmToolbar');
      expect(toolbarOfSurface('plPlay')).toBe('plToolbar');
      expect(toolbarOfSurface('fab')).toBeNull();
      expect(toolbarOfSurface('chatTools')).toBeNull();
    });
  });
});
