import {
  CHARACTER_PANELS,
  isStandingRoomPanel,
  keptRoomPanelName,
  panelLabelKey,
  ROOM_PANELS,
  roomPanelNamed,
  toCharacterPanelName,
} from '@axe/domain/ui/room-panel';
import { APP_LANGUAGES, appWordsOf } from '@axe/testing/app-words';

describe('the panels that can be opened by name', () => {
  it('reads an unknown name as a chat palette, as an older slot meant', () => {
    expect(toCharacterPanelName('no-such-panel')).toBe('chatPalette');
    expect(toCharacterPanelName(null)).toBe('chatPalette');
    expect(toCharacterPanelName('jukebox')).toBe('chatPalette');
    expect(toCharacterPanelName('sheet')).toBe('sheet');
  });

  it('names every panel exactly once', () => {
    const names = [...CHARACTER_PANELS, ...ROOM_PANELS];
    expect(new Set(names).size).toBe(names.length);
  });

  it('has a word for every panel in every language', () => {
    for (const lang of APP_LANGUAGES) {
      const dictionary = appWordsOf(lang);
      for (const panel of [...CHARACTER_PANELS, ...ROOM_PANELS]) {
        const held = panelLabelKey(panel)
          .split('.')
          .reduce<unknown>((held, key) => (held as Record<string, unknown>)?.[key], dictionary);
        expect(typeof held, `${lang}: ${panelLabelKey(panel)}`).toBe('string');
      }
    }
  });
});

describe('isStandingRoomPanel', () => {
  it('takes every panel of the room by the name it goes by now, those no arrangement holds among them', () => {
    expect(isStandingRoomPanel('inventory')).toBe(true);
    expect(isStandingRoomPanel('characterImport')).toBe(true);
    expect(isStandingRoomPanel('panelLayouts')).toBe(true);
  });

  it('takes the voice call’s panel in a build carrying the voice features, as the specs are built', () => {
    expect(AXE_EXPERIMENTAL_VOICE).toBe(true);
    expect(isStandingRoomPanel('voiceCall')).toBe(true);
    expect(keptRoomPanelName('voiceCall')).toBe('voiceCall');
  });

  it('refuses a name a panel used to go by, a panel of a character and a name no panel goes by', () => {
    expect(isStandingRoomPanel('aiGm')).toBe(false);
    expect(isStandingRoomPanel('chohan')).toBe(false);
    expect(isStandingRoomPanel('sheet')).toBe(false);
    expect(isStandingRoomPanel('noSuchPanel')).toBe(false);
  });
});

describe('roomPanelNamed', () => {
  it('reads a panel asked for by its own name as that panel, with no part of it meant', () => {
    expect(roomPanelNamed('aiLink')).toEqual({ panel: 'aiLink' });
    expect(roomPanelNamed('minigames')).toEqual({ panel: 'minigames' });
    expect(roomPanelNamed('chatWindow')).toEqual({ panel: 'chatWindow' });
  });

  it('reads the name the game master’s panel used to go by as that half of the AI link panel', () => {
    expect(roomPanelNamed('aiGm')).toEqual({ panel: 'aiLink', part: 'gm' });
  });

  it('reads the name the chō-han panel used to go by as that game among the minigames', () => {
    expect(roomPanelNamed('chohan')).toEqual({ panel: 'minigames', part: 'chohan' });
  });

  it('calls every panel of the room, by whichever name, what the panel it asks for is called', () => {
    for (const name of ROOM_PANELS) {
      expect(panelLabelKey(name), name).toBe(panelLabelKey(roomPanelNamed(name).panel));
      expect(panelLabelKey(name), name).toEqual(expect.any(String));
    }
  });
});

describe('keptRoomPanelName', () => {
  it('reads a name kept by a panel as it goes by now as that panel, and one it went by before as the panel that took it in', () => {
    expect(keptRoomPanelName('inventory')).toBe('inventory');
    expect(keptRoomPanelName('minigames')).toBe('minigames');
    expect(keptRoomPanelName('chohan')).toBe('minigames');
    expect(keptRoomPanelName('aiGm')).toBe('aiLink');
  });

  it('reads no panel from a panel of a character or a name no panel goes by', () => {
    expect(keptRoomPanelName('sheet')).toBeNull();
    expect(keptRoomPanelName('noSuchPanel')).toBeNull();
    expect(keptRoomPanelName('toString')).toBeNull();
  });
});
