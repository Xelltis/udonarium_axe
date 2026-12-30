import { STORAGE_KEY_PREFIXES, STORAGE_KEYS, storageKeyFor } from '@axe/core/storage/storage-keys';

describe('the keys the app keeps settings under in the browser', () => {
  it('stays as every browser already keeps them, letter for letter', () => {
    expect(STORAGE_KEYS).toEqual({
      aiGm: 'axe.ai-gm',
      aiLink: 'axe.ai-link',
      ambienceFrameStep: 'ui-ambience-frame-step',
      audioAnalyses: 'audio-analyses',
      awayMarks: 'axe.away.marks',
      awayNotice: 'ui-away-notice',
      battleCutIn: 'axe.battle.cutIn',
      battleCutInRemote: 'axe.battle.remote',
      battleCutInWindow: 'axe.battle.window',
      beatLightOff: 'beat-light-off',
      buffIconScale: 'ui-buff-icon-scale',
      buffView: 'ui-buff-view',
      campaignOpen: 'axe.campaign.open',
      pushManner: 'axe.push.manner',
      pushRooms: 'axe.push.rooms',
      handheldChanges: 'axe.handheld.changes',
      handheldCodes: 'axe.handheld.codes',
      handheldPass: 'axe.handheld.pass',
      handoutsOpened: 'axe.handouts.opened',
      chatAutoFollow: 'chat-auto-follow-scroll',
      chatLogOmitDeleted: 'chat-log-omit-deleted',
      chatLogStyle: 'chat-log-style',
      chatPersonalBookmarks: 'chat-personal-bookmarks',
      chatPreferences: 'chat-preferences',
      compassFace: 'axe.compass.face',
      denseLayout: 'ui-dense-layout',
      djDeckOpen: 'mini-jukebox-dj-deck',
      dockMemory: 'ui-dock-memory',
      docking: 'ui-docking',
      dungeonRun: 'axe.dungeon-run',
      effectAutoPlay: 'axe.effect.autoPlay',
      effectLibrarySize: 'axe.effect.librarySize',
      featureGuideSeen: 'ui-feature-guide-seen',
      firstSteps: 'ui-first-steps',
      firstPersonKeepLook: 'ui-first-person-keep-look',
      firstPersonPiece: 'ui-first-person-piece',
      foregroundSeeThrough: 'axe.foreground.seeThrough',
      generatedLightMotion: 'axe.generator.lightMotion',
      handSort: 'ui-hand-sort',
      hotbar: 'ui-hotbar',
      hotbarOwner: 'ui-hotbar-owner',
      iconChosenByHand: 'axe.icon.chosenByHand',
      imageEditFirst: 'ui-image-edit-first',
      inventoryCompact: 'ui-inventory-compact',
      inventoryFolded: 'ui-inventory-folded',
      inventoryParts: 'ui-inventory-parts',
      inventoryRoundAcross: 'ui-inventory-round-across',
      inventoryRoundInPlay: 'ui-inventory-round-in-play',
      inventoryRoundLength: 'ui-inventory-round-length',
      inventorySearchBar: 'ui-inventory-search-bar',
      inventoryView: 'ui-inventory-view',
      language: 'ui-lang',
      localMode: 'ui-local-mode',
      menuRecent: 'ui-menu-recent',
      menuState: 'ui-menu-state',
      minigame: 'axe.minigame.game',
      minigameEnlarged: 'axe.minigame.enlarged',
      minigameLook: 'axe.chohan.look',
      minigamePurse: 'axe.chohan.purse',
      mobileLayout: 'ui-mobile-layout',
      motion: 'ui-motion',
      myDice: 'my-dice',
      npcBarScope: 'axe.gm.npc-bar-scope',
      inviteChoices: 'ui-invite-choices',
      overviewMemo: 'ui-overview-memo',
      ownerKey: 'udonarium-axe.owner-key',
      panelLayouts: 'ui-panel-layouts',
      panelPlaces: 'ui-panel-places',
      mapEditorBarOffset: 'axe.map-editor.bar-offset',
      mapEditorMarked: 'axe.map-editor.marked',
      mapEditorRecent: 'axe.map-editor.recent',
      panelTransparency: 'ui-panel-transparency',
      paletteFolds: 'ui-palette-folds',
      paletteLook: 'ui-palette-look',
      paletteOrder: 'ui-palette-order',
      personalVolumes: 'audio-personal-volumes',
      pieceOverlay: 'ui-piece-overlay',
      portraitListSize: 'ui-portrait-list-size',
      portraitScales: 'ui-portrait-scales',
      recentEffects: 'axe.effect.recent',
      recentStamps: 'ui-stamp-recent',
      recentWhisperGroups: 'chat-whisper-groups',
      renderLite: 'ui-render-lite',
      replayPreference: 'axe-replay-preference',
      replayVoiceMix: 'axe.replay-voice-mix',
      roomSnapshotStopped: 'room-snapshot-stopped',
      scenarioAbout: 'axe.scenario.about',
      seatView: 'ui-seat-view',
      serverLogin: 'udonarium-axe.server-login',
      sheetFolded: 'ui-sheet-folded',
      skinDark: 'ui-skin-dark',
      skinLayersDark: 'ui-skin-layers-dark',
      skinLayersLight: 'ui-skin-layers-light',
      skinLight: 'ui-skin-light',
      skinMatDark: 'ui-skin-mat-dark',
      skinMatLight: 'ui-skin-mat-light',
      skinRecipeDark: 'ui-skin-recipe-dark',
      skinRecipeLight: 'ui-skin-recipe-light',
      tableFollow: 'axe.table.follow',
      turnFocus: 'ui-turn-focus',
      turnFocusTold: 'ui-turn-focus-told',
      tableQuality: 'axe.table.quality',
      tableRenderer: 'axe.table.renderer',
      tabletopDisplay: 'ui-tabletop-display',
      theme: 'ui-theme',
      topDownAdvice: 'axe.topDown.advice',
      topDownLook: 'axe.topDown.look',
      toolbars: 'ui-toolbars',
      toolbarScene: 'ui-toolbar-scene',
      toolsSettled: 'ui-tools-settled',
      viewGather: 'ui-view-gather',
      viewMode: 'ui-view-mode',
      visualNovelSettings: 'vn-settings',
      voiceCall: 'axe.voice-call',
      widgetLayout: 'ui-widget-layout',
      widgets: 'ui-widgets',
      wordSize: 'ui-word-size',
    });
    expect(STORAGE_KEY_PREFIXES).toEqual({
      menuLayout: 'axe.menu',
      personalFolders: 'axe.inventory.personal-folders',
      scenarioTextSent: 'axe.scenario-text.sent',
    });
  });

  it('gives no two settings the same key', () => {
    const keys = Object.values(STORAGE_KEYS);

    expect(new Set(keys).size).toBe(keys.length);
  });

  it('keeps no setting under a key a prefix could also make', () => {
    const keys: string[] = Object.values(STORAGE_KEYS);
    for (const prefix of Object.values(STORAGE_KEY_PREFIXES)) {
      for (const key of keys) {
        expect(key === prefix || key.startsWith(`${prefix}.`)).toBe(false);
      }
    }
  });

  it('joins a prefix to the part of its own, or keeps the prefix alone for an empty part', () => {
    expect(storageKeyFor(STORAGE_KEY_PREFIXES.menuLayout, 'fab')).toBe('axe.menu.fab');
    expect(storageKeyFor(STORAGE_KEY_PREFIXES.personalFolders, '')).toBe('axe.inventory.personal-folders');
  });
});
