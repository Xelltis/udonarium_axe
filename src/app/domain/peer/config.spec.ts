import { TestBed } from '@angular/core/testing';
import { VolumeType } from '@axe/core/storage/audio-output';
import { ObjectContext } from '@axe/core/sync/game-object';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { waitZeroTimeout } from '@axe/core/util/zero-timeout';
import { DEFAULT_BATTLE_SETTINGS } from '@axe/domain/battle/battle-settings';
import { OPEN_STAMP_RULES, withStampsAllowed, withStampUseOn } from '@axe/domain/chat/stamp-rules';
import { DEFAULT_SYSTEM_NOTICES, withNoticeRoute } from '@axe/domain/chat/system-notices';
import { DEFAULT_GAME_CLOCK } from '@axe/domain/game-clock/game-clock';
import { DEFAULT_DJ_SETTINGS } from '@axe/domain/media/dj-settings';
import { DEFAULT_ROOM_VOLUMES } from '@axe/domain/media/room-volumes';
import { Config } from '@axe/domain/peer/config';
import { CONFIG_RULE_ANSWERS } from '@axe/domain/peer/config-rule-answers';
import { resolveRoomRules, ROOM_RULE_DEFAULTS } from '@axe/domain/tabletop/room-rules';
import { resolveZoneRules } from '@axe/domain/tabletop/zone/zone-rules';

describe('Config', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({});
    Config.forget();
  });

  afterEach(async () => {
    // Creating the config queues work on the network and the store through a zero timeout,
    // and unless those queues are drained before the objects are deleted an error can be
    // thrown after the test has finished.
    await waitZeroTimeout();
    Config.forget();
  });

  it('makes one anew once the one held has left the store, rather than putting that one back', () => {
    const held = Config.instance;
    held.gameClock = { ...DEFAULT_GAME_CLOCK, day: 5 };

    ObjectStore.instance.delete(held, false);

    expect(Config.instance).not.toBe(held);
    expect(Config.instance.gameClock.day).toBe(1);
  });

  describe('engagement-zone rules', () => {
    it('answers nothing for a room saved before it could, so the defaults are played', () => {
      expect(Config.instance.zoneRuleAnswers).toEqual({
        enabled: null,
        sizes: null,
        countField: null,
        samePointM: null,
        outnumber: null,
        leaveKind: null,
        blockRadiusM: null,
        clearName: null,
        stealthUnseen: null,
        joinOnEnter: null,
        arrange: null,
      });
      expect(Config.instance.moveKinds).toBeNull();
    });

    it('reads back what it writes, and empty again for null', () => {
      const config = Config.instance;
      config.zoneEnabled = true;
      config.zoneSizes = '4:2:3';
      config.zoneCountField = '体数';
      config.zoneSamePointM = 0;
      config.zoneOutnumber = 3;
      config.zoneLeaveKind = '全力';
      config.moveKinds = '全力:3:,通常:1:';

      expect(config.zoneRuleAnswers).toEqual({
        enabled: true,
        sizes: '4:2:3',
        countField: '体数',
        samePointM: 0,
        outnumber: 3,
        leaveKind: '全力',
        blockRadiusM: null,
        clearName: null,
        stealthUnseen: null,
        joinOnEnter: null,
        arrange: null,
      });
      expect(config.moveKinds).toBe('全力:3:,通常:1:');

      config.zoneEnabled = null;
      config.zoneSizes = null;
      config.zoneCountField = null;
      config.zoneSamePointM = null;
      config.zoneOutnumber = null;
      config.zoneLeaveKind = null;
      config.moveKinds = null;
      expect(config.moveKinds).toBeNull();
      expect(config.zoneRuleAnswers).toEqual({
        enabled: null,
        sizes: null,
        countField: null,
        samePointM: null,
        outnumber: null,
        leaveKind: null,
        blockRadiusM: null,
        clearName: null,
        stealthUnseen: null,
        joinOnEnter: null,
        arrange: null,
      });
    });
  });

  describe('counting a piece in stealth as unseen', () => {
    it('is unanswered for a room saved before it could be asked, and reads back what it writes', () => {
      const config = Config.instance;
      expect(config.zoneRuleAnswers.stealthUnseen).toBeNull();

      config.zoneStealthUnseen = true;
      expect(config.zoneRuleAnswers.stealthUnseen).toBe(true);

      config.zoneStealthUnseen = null;
      expect(config.zoneRuleAnswers.stealthUnseen).toBeNull();
    });
  });

  describe('being in a zone by standing in it, and how its tokens are stood', () => {
    const inForce = () => {
      const { joinOnEnter, arrange } = resolveZoneRules(Config.instance.zoneRuleAnswers);
      return { joinOnEnter, arrange };
    };

    function attributesOf(syncData: object): Record<string, unknown> {
      return (syncData as Record<string, unknown>)['attributes'] as Record<string, unknown>;
    }

    it('is off, in a ring, in a room that has said nothing', () => {
      expect(inForce()).toEqual({ joinOnEnter: false, arrange: 'ring' });
    });

    it('carries both through a save and a load', () => {
      Config.instance.zoneJoinOnEnter = true;
      Config.instance.zoneArrange = 'columns';
      const xml = ObjectSerializer.instance.toXml(Config.instance);
      Config.instance.zoneJoinOnEnter = null;
      Config.instance.zoneArrange = null;

      ObjectSerializer.instance.parseXml(xml);

      expect(inForce()).toEqual({ joinOnEnter: true, arrange: 'columns' });
    });

    it('is off, in a ring, for the config.xml of a room saved before it could say', () => {
      Config.instance.zoneJoinOnEnter = true;
      Config.instance.zoneArrange = 'none';

      ObjectSerializer.instance.parseXml('<config identifier="Config" _zoneEnabled="1"></config>');

      expect(Config.instance.zoneEnabled).toBe(true);
      expect(inForce()).toEqual({ joinOnEnter: false, arrange: 'ring' });
    });

    it('adds two attributes of their own for an older version to pass over, and changes no other', () => {
      const before = { ...attributesOf(Config.instance.toContext().syncData) };

      Config.instance.zoneJoinOnEnter = true;
      Config.instance.zoneArrange = 'none';

      const after = attributesOf(Config.instance.toContext().syncData);
      expect(Object.keys(after).filter((name) => after[name] !== before[name])).toEqual([
        '_zoneJoinOnEnter',
        '_zoneArrange',
      ]);
    });

    it('stands tokens in a ring for a way a later version wrote that this one does not know', () => {
      ObjectSerializer.instance.parseXml('<config identifier="Config" _zoneArrange="spiral"></config>');

      expect(inForce().arrange).toBe('ring');
    });
  });

  describe('drawing a move as straight legs', () => {
    it('is off for a room saved before it could be asked, and reads back what it writes', () => {
      const config = Config.instance;
      expect(config.pathMove).toBe(false);

      config.pathMove = true;
      expect(config.pathMove).toBe(true);
      config.pathMove = false;
      expect(config.pathMove).toBe(false);
    });
  });

  describe('stepping into a move', () => {
    it('is off for a room saved before it could be asked, with no kind named, and reads back what it writes', () => {
      const config = Config.instance;
      expect(config.interruptEnabled).toBe(false);
      expect(config.interruptKind).toBeNull();

      config.interruptEnabled = true;
      config.interruptKind = '全力';
      expect(config.interruptEnabled).toBe(true);
      expect(config.interruptKind).toBe('全力');

      config.interruptKind = null;
      expect(config.interruptKind).toBeNull();
    });
  });

  describe('the time the room keeps in its story', () => {
    afterEach(() => {
      Config.instance.gameClock = DEFAULT_GAME_CLOCK;
    });

    it('is the morning of the first day for a room saved before it could keep one, and reads back what it writes', () => {
      const config = Config.instance;
      expect(config.gameClock).toEqual(DEFAULT_GAME_CLOCK);

      const kept = { ...DEFAULT_GAME_CLOCK, day: 4, mode: 'hours' as const, minutes: 1290 };
      config.gameClock = kept;
      expect(config.gameClock).toEqual(kept);
    });

    it('goes back to the first morning where an older version sends the config without it', () => {
      Config.instance.gameClock = { ...DEFAULT_GAME_CLOCK, day: 9 };
      const older = Config.instance.toContext();
      delete (older.syncData['attributes'] as Record<string, unknown>)['_gameClock'];
      older.majorVersion += 1;

      Config.instance.apply(older);

      expect(Config.instance.gameClock).toEqual(DEFAULT_GAME_CLOCK);
    });
  });

  describe('the scenes', () => {
    afterEach(() => {
      Config.instance.boardScene = '';
      Config.instance.boardSceneFolders = [];
    });

    it('holds no scene put on and no folder for a room saved before there were scenes', () => {
      expect(Config.instance.boardScene).toBe('');
      expect(Config.instance.boardSceneFolders).toEqual([]);
    });

    it('keeps the scenario texts’ folders apart from the scenes’', () => {
      Config.instance.scenarioTextFolders = ['導入'];

      expect(Config.instance.scenarioTextFolders).toEqual(['導入']);
      expect(Config.instance.boardSceneFolders).toEqual([]);
      Config.instance.scenarioTextFolders = [];
    });

    it('reads back the scene put on and the folders made, each folder tidied and once', () => {
      Config.instance.boardScene = 'scene-night';
      Config.instance.boardSceneFolders = ['第1話／村', '第1話/村', '', '第2話'];

      expect(Config.instance.boardScene).toBe('scene-night');
      expect(Config.instance.boardSceneFolders).toEqual(['第1話/村', '第2話']);
    });
  });

  describe('the skies of the parts of a day', () => {
    function attributesOf(context: ObjectContext): Record<string, unknown> {
      return context.syncData['attributes'] as Record<string, unknown>;
    }

    afterEach(() => {
      Config.instance.gameClock = DEFAULT_GAME_CLOCK;
      Config.instance.gameClockSkies = [];
    });

    it('lays every part evenly for a room saved before the skies, and reads back what it writes', () => {
      expect(Config.instance.gameClockSkies).toEqual([]);

      Config.instance.gameClockSkies = [12, null, 0];

      expect(Config.instance.gameClockSkies).toEqual([12, null, 0]);
    });

    it('holds nothing at all for a room that chose none', () => {
      expect(attributesOf(Config.instance.toContext())['_gameClockSkies']).toBe('');
    });

    it('lays every part evenly again where the config comes in without them, as from a bag sent empty', () => {
      Config.instance.gameClockSkies = [12, 0];
      const older = Config.instance.toContext();
      delete attributesOf(older)['_gameClockSkies'];
      older.majorVersion += 1;

      Config.instance.apply(older);

      expect(Config.instance.gameClockSkies).toEqual([]);
    });

    it('stays as it was where an older version writes the clock, which knows nothing of the skies', () => {
      Config.instance.gameClockSkies = [12, 0];
      const older = Config.instance.toContext();
      attributesOf(older)['_gameClock'] = JSON.stringify({ ...DEFAULT_GAME_CLOCK, period: 1 });
      older.majorVersion += 1;

      Config.instance.apply(older);

      expect(Config.instance.gameClock.period).toBe(1);
      expect(Config.instance.gameClockSkies).toEqual([12, 0]);
    });
  });

  describe('setting the sides out', () => {
    it('has no tables for a room saved before it could, and reads back what it writes', () => {
      const config = Config.instance;
      expect(config.placementDistances).toBeNull();
      expect(config.distanceModifiers).toBeNull();

      config.placementDistances = '近い:10';
      config.distanceModifiers = '10:修正なし';
      expect(config.placementDistances).toBe('近い:10');
      expect(config.distanceModifiers).toBe('10:修正なし');
    });
  });

  describe('instance (singleton)', () => {
    it('returns the one instance', () => {
      const instance1 = Config.instance;
      const instance2 = Config.instance;
      expect(instance1).toBe(instance2);
    });

    it('identifies itself as the config', () => {
      expect(Config.instance.identifier).toBe('Config');
    });
  });

  describe('defaultDiceBot', () => {
    it('starts with the default dice bot', () => {
      expect(Config.instance.defaultDiceBot).toBe('DiceBot');
    });

    it('returns the value it is given', () => {
      Config.instance.defaultDiceBot = 'Cthulhu7th';
      expect(Config.instance.defaultDiceBot).toBe('Cthulhu7th');
    });

    it('falls back to that default for an empty one', () => {
      Config.instance.defaultDiceBot = '';
      expect(Config.instance.defaultDiceBot).toBe('DiceBot');
    });
  });

  describe('roomVolume', () => {
    it('starts at full', () => {
      expect(Config.instance.roomVolume).toBe(1.0);
    });

    it('returns the value it is given', () => {
      Config.instance.roomVolume = 0.5;
      expect(Config.instance.roomVolume).toBe(0.5);
    });
  });

  describe('the room’s volume for each kind of sound', () => {
    function attributesOf(context: ObjectContext): Record<string, unknown> {
      return context.syncData['attributes'] as Record<string, unknown>;
    }

    afterEach(() => vi.restoreAllMocks());

    it('starts at full for every kind', () => {
      expect(Config.instance.roomVolumes).toEqual(DEFAULT_ROOM_VOLUMES);
    });

    it('sets one kind, leaving the others as they are', () => {
      Config.instance.setRoomVolumeOf('bgm', 0.5);
      Config.instance.setRoomVolumeOf('handling', 0);

      expect(Config.instance.roomVolumes).toEqual({ ...DEFAULT_ROOM_VOLUMES, bgm: 0.5, handling: 0 });
    });

    it('scales each channel by the master room volume and its own kind, and previews by the master alone', () => {
      Config.instance.roomVolume = 0.5;
      Config.instance.setRoomVolumeOf('bgm', 1.6);
      Config.instance.setRoomVolumeOf('effect', 0);

      expect(Config.instance.roomScaleFor(VolumeType.MASTER)).toBeCloseTo(0.8);
      expect(Config.instance.roomScaleFor(VolumeType.EFFECT)).toBe(0);
      expect(Config.instance.roomScaleFor(VolumeType.SE)).toBe(0.5);
      expect(Config.instance.roomScaleFor(VolumeType.AUDITION)).toBe(0.5);
    });

    it('reads full for every kind from an older version that sends none', () => {
      Config.instance.setRoomVolumeOf('bgm', 0.5);
      const older = Config.instance.toContext();
      delete attributesOf(older)['_roomKindVolumes'];
      older.majorVersion += 1;

      Config.instance.apply(older);

      expect(Config.instance.roomVolumes).toEqual(DEFAULT_ROOM_VOLUMES);
      expect(Config.instance.roomScaleFor(VolumeType.MASTER)).toBe(1);
    });

    it('keeps the volumes when an older version that passed them along sends the config back', () => {
      Config.instance.setRoomVolumeOf('background', 0.3);
      const passedAlong = Config.instance.toContext();
      attributesOf(passedAlong)['_roomVolume'] = 0.8;
      passedAlong.majorVersion += 1;

      Config.instance.apply(passedAlong);

      expect(Config.instance.roomVolume).toBe(0.8);
      expect(Config.instance.roomVolumes.background).toBe(0.3);
    });
  });

  describe('the room’s mix', () => {
    function attributesOf(context: ObjectContext): Record<string, unknown> {
      return context.syncData['attributes'] as Record<string, unknown>;
    }

    afterEach(() => vi.restoreAllMocks());

    it('levels sounds, ducks the music and crossfades for two seconds until the game master says otherwise', () => {
      expect(Config.instance.djSettings).toEqual(DEFAULT_DJ_SETTINGS);
      expect(DEFAULT_DJ_SETTINGS).toEqual({
        autoLevel: true,
        ducking: true,
        crossfadeS: 2,
        pauseFadeS: 0.4,
        quantize: false,
        beatLight: false,
      });
    });

    it('keeps what is set', () => {
      Config.instance.djSettings = { ...DEFAULT_DJ_SETTINGS, ducking: false, crossfadeS: 8 };

      expect(Config.instance.djSettings).toEqual({ ...DEFAULT_DJ_SETTINGS, ducking: false, crossfadeS: 8 });
    });

    it('mixes as a new room does for an older version that sends none', () => {
      Config.instance.djSettings = { ...DEFAULT_DJ_SETTINGS, autoLevel: false };
      const older = Config.instance.toContext();
      delete attributesOf(older)['_djSettings'];
      older.majorVersion += 1;

      Config.instance.apply(older);

      expect(Config.instance.djSettings).toEqual(DEFAULT_DJ_SETTINGS);
    });

    it('keeps the mix when an older version that passed it along sends the config back', () => {
      Config.instance.djSettings = { ...DEFAULT_DJ_SETTINGS, quantize: true };
      const passedAlong = Config.instance.toContext();
      attributesOf(passedAlong)['_hideSystemAvatar'] = '1';
      passedAlong.majorVersion += 1;

      Config.instance.apply(passedAlong);

      expect(Config.instance.djSettings.quantize).toBe(true);
    });

    it('keeps the pads, every one empty for an older version that sends none', () => {
      Config.instance.djPads = ['airhorn', '', '', '', '', '', '', 'applause'];
      expect(Config.instance.djPads[7]).toBe('applause');

      const older = Config.instance.toContext();
      delete attributesOf(older)['_djPads'];
      older.majorVersion += 1;
      Config.instance.apply(older);

      expect(Config.instance.djPads.every((pad) => pad === '')).toBe(true);
    });
  });

  describe('what the room lets its stamps be used for', () => {
    function attributesOf(context: ObjectContext): Record<string, unknown> {
      return context.syncData['attributes'] as Record<string, unknown>;
    }

    afterEach(() => {
      Config.instance.stampRules = OPEN_STAMP_RULES;
    });

    it('lets every stamp be used for everything in a room saved before there were rules', () => {
      Config.instance.stampRules = withStampUseOn(OPEN_STAMP_RULES, 'reaction', false);
      const older = Config.instance.toContext();
      delete attributesOf(older)['_stampRules'];
      older.majorVersion += 1;

      Config.instance.apply(older);

      expect(Config.instance.stampRules).toEqual(OPEN_STAMP_RULES);
    });

    it('passes the rules on with the rest of the config', () => {
      Config.instance.stampRules = withStampsAllowed(OPEN_STAMP_RULES, 'line', ['seal:ok'], false);

      expect(attributesOf(Config.instance.toContext())['_stampRules']).toBe('{"line":{"deny":["seal:ok"]}}');
    });
  });

  describe('where the room sends the system’s notices', () => {
    function attributesOf(context: ObjectContext): Record<string, unknown> {
      return context.syncData['attributes'] as Record<string, unknown>;
    }

    afterEach(() => {
      Config.instance.systemNotices = DEFAULT_SYSTEM_NOTICES;
    });

    it('sends every kind where it always went in a room saved before there was a choice', () => {
      Config.instance.systemNotices = withNoticeRoute(DEFAULT_SYSTEM_NOTICES, 'round', 'BattleTab');
      const older = Config.instance.toContext();
      delete attributesOf(older)['_systemNotices'];
      older.majorVersion += 1;

      Config.instance.apply(older);

      expect(Config.instance.systemNotices).toEqual(DEFAULT_SYSTEM_NOTICES);
    });

    it('passes the routes on with the rest of the config', () => {
      Config.instance.systemNotices = withNoticeRoute(DEFAULT_SYSTEM_NOTICES, 'bgm', 'off');

      expect(attributesOf(Config.instance.toContext())['_systemNotices']).toBe('{"bgm":"off"}');
    });
  });

  describe('what the room says about its battle stage', () => {
    function attributesOf(context: ObjectContext): Record<string, unknown> {
      return context.syncData['attributes'] as Record<string, unknown>;
    }

    afterEach(() => {
      Config.instance.battleSettings = DEFAULT_BATTLE_SETTINGS;
    });

    it('reads a room saved before the stage, or a bag that came in empty, as the defaults', () => {
      Config.instance.battleSettings = { ...DEFAULT_BATTLE_SETTINGS, defeat: false };
      const older = Config.instance.toContext();
      delete attributesOf(older)['_battleCutIn'];
      older.majorVersion += 1;

      Config.instance.apply(older);

      expect(Config.instance.battleSettings).toEqual(DEFAULT_BATTLE_SETTINGS);
    });

    it('passes on only what the room changed, with the rest of the config', () => {
      Config.instance.battleSettings = { ...DEFAULT_BATTLE_SETTINGS, defeatResource: '生命力' };

      expect(attributesOf(Config.instance.toContext())['_battleCutIn']).toBe('{"defeatResource":"生命力"}');
    });

    it('holds nothing at all for a room that left the stage alone', () => {
      expect(attributesOf(Config.instance.toContext())['_battleCutIn']).toBe('');
    });
  });

  describe('whether what a character says shows over its piece', () => {
    function attributesOf(context: ObjectContext): Record<string, unknown> {
      return context.syncData['attributes'] as Record<string, unknown>;
    }

    afterEach(() => {
      Config.instance.speechBubblesEnabled = true;
    });

    it('shows it in a room saved before the switch, and in one holding a value it does not know', () => {
      Config.instance.speechBubblesEnabled = false;
      const older = Config.instance.toContext();
      delete attributesOf(older)['_speechBubbles'];
      older.majorVersion += 1;
      Config.instance.apply(older);
      expect(Config.instance.speechBubblesEnabled).toBe(true);

      const newer = Config.instance.toContext();
      attributesOf(newer)['_speechBubbles'] = 'from-a-newer-version';
      newer.majorVersion += 1;
      Config.instance.apply(newer);
      expect(Config.instance.speechBubblesEnabled).toBe(true);
    });

    it('passes the room turning it off on with the rest of the config', () => {
      Config.instance.speechBubblesEnabled = false;

      expect(attributesOf(Config.instance.toContext())['_speechBubbles']).toBe('off');
      expect(Config.instance.speechBubblesEnabled).toBe(false);
    });
  });

  describe('whether balloons take the shape their words are said in', () => {
    function attributesOf(context: ObjectContext): Record<string, unknown> {
      return context.syncData['attributes'] as Record<string, unknown>;
    }

    afterEach(() => {
      Config.instance.balloonsFollowWords = true;
    });

    it('has them do so in a room saved before the switch, and in one holding a value it does not know', () => {
      Config.instance.balloonsFollowWords = false;
      const older = Config.instance.toContext();
      delete attributesOf(older)['_balloonShapes'];
      older.majorVersion += 1;
      Config.instance.apply(older);
      expect(Config.instance.balloonsFollowWords).toBe(true);

      const newer = Config.instance.toContext();
      attributesOf(newer)['_balloonShapes'] = 'from-a-newer-version';
      newer.majorVersion += 1;
      Config.instance.apply(newer);
      expect(Config.instance.balloonsFollowWords).toBe(true);
    });

    it('passes the room turning it off on with the rest of the config, and nothing for a room that left it', () => {
      expect(attributesOf(Config.instance.toContext())['_balloonShapes']).toBe('');
      Config.instance.balloonsFollowWords = false;

      expect(attributesOf(Config.instance.toContext())['_balloonShapes']).toBe('off');
      expect(Config.instance.balloonsFollowWords).toBe(false);
    });
  });

  describe('the sounds of a turn beginning', () => {
    function attributesOf(context: ObjectContext): Record<string, unknown> {
      return context.syncData['attributes'] as Record<string, unknown>;
    }

    afterEach(() => {
      Config.instance.turnSignalEnabled = true;
      Config.instance.turnTickEnabled = false;
    });

    it('signals the owner and ticks nobody in a room that says nothing of them', () => {
      const older = Config.instance.toContext();
      delete attributesOf(older)['_turnSignal'];
      delete attributesOf(older)['_turnTick'];
      older.majorVersion += 1;
      Config.instance.apply(older);

      expect(Config.instance.turnSignalEnabled).toBe(true);
      expect(Config.instance.turnTickEnabled).toBe(false);
    });

    it('passes the master’s choice on with the rest of the config', () => {
      Config.instance.turnSignalEnabled = false;
      Config.instance.turnTickEnabled = true;

      const attributes = attributesOf(Config.instance.toContext());
      expect([attributes['_turnSignal'], attributes['_turnTick']]).toEqual(['off', 'on']);
    });
  });

  describe('how the round is taken', () => {
    it('takes the round one piece at a time until it is told otherwise', () => {
      expect(Config.instance.turnOrderMode).toBe('initiative');
      expect(Config.instance.factionPhaseMode).toBe('free');
      expect(Config.instance.factionOrder).toBe('');
      expect(Config.instance.factionSkipUnassigned).toBe(false);
    });

    it('returns the modes it is given', () => {
      Config.instance.turnOrderMode = 'faction';
      Config.instance.factionPhaseMode = 'initiative';

      expect(Config.instance.turnOrderMode).toBe('faction');
      expect(Config.instance.factionPhaseMode).toBe('initiative');
    });

    it('holds the order of the sides as it is written', () => {
      Config.instance.factionOrder = 'p-a,p-b';

      expect(Config.instance.factionOrder).toBe('p-a,p-b');
    });

    it('reads a mode it does not know as the one it starts on', () => {
      Config.instance.setAttribute('_turnOrderMode', 'sides');

      expect(Config.instance.turnOrderMode).toBe('initiative');
    });

    it('reads the flag back the way a loaded room writes it', () => {
      Config.instance.factionSkipUnassigned = true;
      Config.instance.setAttribute(
        '_factionSkipUnassigned',
        `${Config.instance.getAttribute('_factionSkipUnassigned')}`
      );

      expect(Config.instance.factionSkipUnassigned).toBe(true);
    });
  });

  describe('the rules of play', () => {
    it('answers nothing at all until it is asked', () => {
      expect(Config.instance.roomRuleAnswers).toEqual({
        moveRangeEnabled: null,
        moveRangeElementNames: null,
        moveDiagonally: null,
        diagonalMove: null,
        moveRounding: null,
        piecesShareCells: null,
        samePartyPassage: null,
        otherPartyPassage: null,
        noPartyPassage: null,
        piecePassageCost: null,
        sizeSlipsPast: null,
        squeezes: null,
        jumpCells: null,
        handTracesWay: null,
        moveRangeAlways: null,
        zocAlways: null,
        cellDistance: null,
        cellDistanceUnit: null,
        zocMode: null,
        hostilityBy: null,
        zocRange: null,
        zocExtraCost: null,
        zocEngages: null,
        breakOutMode: null,
        breakOutCost: null,
        engagementCountsSize: null,
        facingMark: null,
        pieceImageInCell: null,
      });
    });

    it('holds on to an answer of no rather than forgetting it was asked', () => {
      Config.instance.moveDiagonally = false;
      Config.instance.piecesShareCells = false;

      expect(Config.instance.moveDiagonally).toBe(false);
      expect(Config.instance.piecesShareCells).toBe(false);
    });

    it('tells an older peer whether a corner may be cut at all', () => {
      Config.instance.diagonalMove = 'double';

      expect(Config.instance.diagonalMove).toBe('double');
      expect(Config.instance.moveDiagonally).toBe(true);

      Config.instance.diagonalMove = 'none';

      expect(Config.instance.moveDiagonally).toBe(false);
    });

    it('gives the corner rule back to the table together with the older answer', () => {
      Config.instance.diagonalMove = 'alternating';
      Config.instance.diagonalMove = null;

      expect(Config.instance.diagonalMove).toBeNull();
      expect(Config.instance.moveDiagonally).toBeNull();
    });

    it('holds on to a count of nought', () => {
      Config.instance.zocExtraCost = 0;

      expect(Config.instance.zocExtraCost).toBe(0);
    });

    it('gives an answer back to the table when it is taken away', () => {
      Config.instance.zocMode = 'stop';
      Config.instance.zocRange = 2;

      Config.instance.zocMode = null;
      Config.instance.zocRange = null;

      expect(Config.instance.zocMode).toBeNull();
      expect(Config.instance.zocRange).toBeNull();
    });

    it('answers nothing where the attributes were never written, rather than answering nought', () => {
      // What an older build hands over carries none of these, and a bag with nothing in it
      // is what is left. A count read as 0 there would rule that a cell stands for nothing.
      Config.instance.cellDistance = 5;
      Config.instance.zocMode = 'stop';
      Config.instance.moveDiagonally = false;

      for (const attribute of ['_cellDistance', '_zocMode', '_moveDiagonally']) {
        Config.instance.removeAttribute(attribute);
      }

      expect(Config.instance.cellDistance).toBeNull();
      expect(Config.instance.zocMode).toBeNull();
      expect(Config.instance.moveDiagonally).toBeNull();
      expect(Config.instance.turnOrderMode).toBe('initiative');
      expect(Config.instance.factionSkipUnassigned).toBe(false);
    });

    it('reads an answer back out of the text an attribute carries', () => {
      Config.instance.moveRangeEnabled = false;
      Config.instance.cellDistance = 5;

      for (const attribute of ['_moveRangeEnabled', '_cellDistance']) {
        Config.instance.setAttribute(attribute, `${Config.instance.getAttribute(attribute)}`);
      }

      expect(Config.instance.moveRangeEnabled).toBe(false);
      expect(Config.instance.cellDistance).toBe(5);
    });
  });

  /**
   * The four ways a room reaches a version that knows the rule, or leaves one: a room saved before
   * the rule, a room saved with it read by an older version, an attribute that comes in empty, and a
   * word a version this one does not know wrote. Each that is not an answer rounds down.
   */
  describe('what becomes of the part cell a move leaves over', () => {
    const attributesOf = (syncData: unknown) => (syncData as { attributes: Record<string, unknown> }).attributes;
    const inForce = () => resolveRoomRules(Config.instance.roomRuleAnswers, null).moveRounding;

    it('reads back the way the room chose, and nothing once it is taken away', () => {
      Config.instance.moveRounding = 'up';
      expect(Config.instance.moveRounding).toBe('up');
      expect(Config.instance.getAttribute('_moveRounding')).toBe('up');

      Config.instance.moveRounding = 'nearest';
      expect(inForce()).toBe('nearest');

      Config.instance.moveRounding = null;
      expect(Config.instance.moveRounding).toBeNull();
      expect(Config.instance.getAttribute('_moveRounding')).toBe('');
      expect(inForce()).toBe('down');
    });

    it('rounds down for a room saved before it could say, which carries no attribute for it', () => {
      Config.instance.moveRounding = 'up';

      Config.instance.removeAttribute('_moveRounding');

      expect(Config.instance.moveRounding).toBeNull();
      expect(inForce()).toBe('down');
    });

    it('rounds down for the config.xml of a room saved before it could say', () => {
      Config.instance.moveRounding = 'up';

      ObjectSerializer.instance.parseXml('<config identifier="Config" _defaultDiceBot="DiceBot"></config>');

      expect(Config.instance.moveRounding).toBeNull();
      expect(inForce()).toBe('down');
    });

    it('carries the way chosen through a save and a load', () => {
      Config.instance.moveRounding = 'nearest';
      const xml = ObjectSerializer.instance.toXml(Config.instance);
      Config.instance.moveRounding = null;

      ObjectSerializer.instance.parseXml(xml);

      expect(Config.instance.moveRounding).toBe('nearest');
    });

    it('rounds down when an older peer sends the config without the attribute', () => {
      Config.instance.moveRounding = 'nearest';
      const context = Config.instance.toContext();
      delete attributesOf(context.syncData)['_moveRounding'];
      context.majorVersion += 1;

      Config.instance.apply(context);

      expect(Config.instance.moveRounding).toBeNull();
      expect(inForce()).toBe('down');
    });

    it('adds one attribute of its own for an older version to pass over, and changes no other', () => {
      const before = { ...attributesOf(Config.instance.toContext().syncData) };

      Config.instance.moveRounding = 'up';

      const after = attributesOf(Config.instance.toContext().syncData);
      const changed = Object.keys(after).filter((name) => after[name] !== before[name]);
      expect(changed).toEqual(['_moveRounding']);
      expect(Config.instance.toXml()).toContain('_moveRounding="up"');
    });

    it('keeps the way chosen when an older peer writes the config back with the attribute it was sent', () => {
      Config.instance.moveRounding = 'up';
      const echoed = Config.instance.toContext();
      attributesOf(echoed.syncData)['_defaultDiceBot'] = 'Cthulhu7th';
      echoed.majorVersion += 1;

      Config.instance.apply(echoed);

      expect(Config.instance.moveRounding).toBe('up');
      expect(Config.instance.defaultDiceBot).toBe('Cthulhu7th');
    });

    it('rounds down where the attribute comes in empty, rather than reading it as another way', () => {
      Config.instance.moveRounding = 'up';
      Config.instance.setAttribute('_moveRounding', '');
      expect(Config.instance.moveRounding).toBeNull();
      expect(inForce()).toBe('down');

      Config.instance.moveRounding = 'nearest';
      const emptied = Config.instance.toContext();
      attributesOf(emptied.syncData)['_moveRounding'] = '';
      emptied.majorVersion += 1;
      Config.instance.apply(emptied);
      expect(Config.instance.moveRounding).toBeNull();
      expect(inForce()).toBe('down');
    });

    it('rounds down for a way a version this one does not know wrote, rather than guessing at it', () => {
      Config.instance.setAttribute('_moveRounding', 'banker');
      expect(Config.instance.moveRounding).toBeNull();
      expect(inForce()).toBe('down');

      const later = Config.instance.toContext();
      attributesOf(later.syncData)['_moveRounding'] = 'stochastic';
      later.majorVersion += 1;
      Config.instance.apply(later);
      expect(Config.instance.moveRounding).toBeNull();
      expect(inForce()).toBe('down');
    });

    it('reads the way back out of the text a loaded room carries', () => {
      Config.instance.setAttribute('_moveRounding', 'nearest');

      expect(Config.instance.moveRounding).toBe('nearest');
      expect(inForce()).toBe('nearest');
    });
  });

  describe('the items the remote controllers show', () => {
    it('shows every item until the room picks some out', () => {
      expect(Config.instance.controllerResources).toBeNull();
    });

    it('returns the pick it is given, a pick of nothing included', () => {
      Config.instance.controllerResources = ['HP', 'MP'];
      expect(Config.instance.controllerResources).toEqual(['HP', 'MP']);

      Config.instance.controllerResources = [];
      expect(Config.instance.controllerResources).toEqual([]);
    });

    it('goes back to showing everything when the pick is taken away', () => {
      Config.instance.controllerResources = ['HP'];

      Config.instance.controllerResources = null;

      expect(Config.instance.controllerResources).toBeNull();
    });

    it('shows everything for a room from an older build, which carries no attribute for it', () => {
      Config.instance.controllerResources = ['HP'];

      Config.instance.removeAttribute('_controllerResources');

      expect(Config.instance.controllerResources).toBeNull();
    });

    it('reads the pick back out of the text a loaded room carries', () => {
      Config.instance.controllerResources = ['HP', '敏捷度'];

      Config.instance.setAttribute('_controllerResources', `${Config.instance.getAttribute('_controllerResources')}`);

      expect(Config.instance.controllerResources).toEqual(['HP', '敏捷度']);
    });
  });

  describe('diceStage', () => {
    const attributesOf = (syncData: unknown) => (syncData as { attributes: Record<string, unknown> }).attributes;

    it('throws no dice anywhere until the room chooses where', () => {
      expect(Config.instance.diceStage).toBe('off');
    });

    it('keeps where the room chose', () => {
      Config.instance.diceStage = 'frame';
      expect(Config.instance.diceStage).toBe('frame');

      Config.instance.diceStage = 'table';
      expect(Config.instance.diceStage).toBe('table');

      Config.instance.diceStage = 'both';
      expect(Config.instance.diceStage).toBe('both');
    });

    it('writes nowhere as empty, the same as a room that never chose', () => {
      Config.instance.diceStage = 'table';

      Config.instance.diceStage = 'off';

      expect(Config.instance.getAttribute('_diceStage')).toBe('');
      expect(Config.instance.toXml()).toContain('_diceStage=""');
    });

    it('throws nothing in a room from an older build, which carries no attribute for it', () => {
      Config.instance.diceStage = 'frame';

      Config.instance.removeAttribute('_diceStage');

      expect(Config.instance.diceStage).toBe('off');
    });

    it('reads the choice back out of the text a loaded room carries', () => {
      Config.instance.setAttribute('_diceStage', 'table');

      expect(Config.instance.diceStage).toBe('table');
    });

    it('throws nothing for a value it does not know, such as one a later build might write', () => {
      Config.instance.setAttribute('_diceStage', 'sky');

      expect(Config.instance.diceStage).toBe('off');
    });

    it('throws nothing when an older peer sends the config without the setting', () => {
      Config.instance.diceStage = 'frame';
      const context = Config.instance.toContext();
      delete attributesOf(context.syncData)['_diceStage'];
      context.majorVersion += 1;

      Config.instance.apply(context);

      expect(Config.instance.diceStage).toBe('off');
    });

    it('keeps the choice when an older peer writes the config back with the attribute it was sent', () => {
      Config.instance.diceStage = 'table';
      const echoed = Config.instance.toContext();
      attributesOf(echoed.syncData)['_defaultDiceBot'] = 'Cthulhu7th';
      echoed.majorVersion += 1;

      Config.instance.apply(echoed);

      expect(Config.instance.diceStage).toBe('table');
      expect(Config.instance.defaultDiceBot).toBe('Cthulhu7th');
    });
  });

  describe('the table of the room’s games of chance', () => {
    const attributesOf = (syncData: unknown) => (syncData as { attributes: Record<string, unknown> }).attributes;

    it('dresses the table in the default way and lets characters be staked until the room says otherwise', () => {
      expect(Config.instance.minigameLook).toBe('wa');
      expect(Config.instance.minigameItemStakes).toBe(true);
    });

    it('keeps what the room chose', () => {
      Config.instance.minigameLook = 'casino';
      Config.instance.minigameItemStakes = false;

      expect(Config.instance.minigameLook).toBe('casino');
      expect(Config.instance.minigameItemStakes).toBe(false);
    });

    it('writes the defaults as empty, the same as a room that never chose', () => {
      Config.instance.minigameLook = 'neon';
      Config.instance.minigameItemStakes = false;

      Config.instance.minigameLook = 'wa';
      Config.instance.minigameItemStakes = true;

      expect(Config.instance.getAttribute('_chohanLook')).toBe('');
      expect(Config.instance.getAttribute('_chohanItemStakes')).toBe('');
    });

    it('reads what a loaded room carries, and takes what it does not know as the default', () => {
      Config.instance.setAttribute('_chohanLook', 'pirate');
      Config.instance.setAttribute('_chohanItemStakes', 'off');
      expect(Config.instance.minigameLook).toBe('pirate');
      expect(Config.instance.minigameItemStakes).toBe(false);

      Config.instance.setAttribute('_chohanLook', 'moon');
      expect(Config.instance.minigameLook).toBe('wa');
    });

    it('falls back to the defaults in a room from an older build, which carries neither attribute', () => {
      Config.instance.minigameLook = 'court';
      Config.instance.minigameItemStakes = false;

      Config.instance.removeAttribute('_chohanLook');
      Config.instance.removeAttribute('_chohanItemStakes');

      expect(Config.instance.minigameLook).toBe('wa');
      expect(Config.instance.minigameItemStakes).toBe(true);
    });

    it('keeps the choice when an older peer writes the config back with the attributes it was sent', () => {
      Config.instance.minigameLook = 'festival';
      Config.instance.minigameItemStakes = false;
      const echoed = Config.instance.toContext();
      attributesOf(echoed.syncData)['_defaultDiceBot'] = 'Cthulhu7th';
      echoed.majorVersion += 1;

      Config.instance.apply(echoed);

      expect(Config.instance.minigameLook).toBe('festival');
      expect(Config.instance.minigameItemStakes).toBe(false);
    });
  });

  describe('the space the voice call rings in', () => {
    it('rings in no space until the game master chooses one', () => {
      expect(Config.instance.voiceRoomSpace).toBe('none');
    });

    it('keeps the space chosen, and writes none as empty, the same as a room that never chose', () => {
      Config.instance.voiceRoomSpace = 'chapel';
      expect(Config.instance.voiceRoomSpace).toBe('chapel');
      expect(Config.instance.getAttribute('_voiceSpace')).toBe('chapel');

      Config.instance.voiceRoomSpace = 'none';
      expect(Config.instance.getAttribute('_voiceSpace')).toBe('');
    });

    it('reads a space it does not know, as a later version may write, as none', () => {
      Config.instance.setAttribute('_voiceSpace', 'stadium');
      expect(Config.instance.voiceRoomSpace).toBe('none');
    });
  });

  describe('system avatar', () => {
    it('starts with no picture of its own', () => {
      expect(Config.instance.systemAvatarIdentifier).toBe('');
      expect(Config.instance.systemDiceAvatarIdentifier).toBe('');
    });

    it('returns the pictures it is given', () => {
      Config.instance.systemAvatarIdentifier = 'image-a';
      Config.instance.systemDiceAvatarIdentifier = 'image-b';

      expect(Config.instance.systemAvatarIdentifier).toBe('image-a');
      expect(Config.instance.systemDiceAvatarIdentifier).toBe('image-b');
    });

    it('shows the avatar until it is asked not to', () => {
      expect(Config.instance.isSystemAvatarVisible).toBe(true);

      Config.instance.isSystemAvatarVisible = false;

      expect(Config.instance.isSystemAvatarVisible).toBe(false);
    });

    it('keeps the speaker to itself until it is asked for', () => {
      expect(Config.instance.isSpeakerAvatarVisible).toBe(false);

      Config.instance.isSpeakerAvatarVisible = true;

      expect(Config.instance.isSpeakerAvatarVisible).toBe(true);
    });

    describe('kept in the attributes saved rooms and older peers know', () => {
      type Rule = keyof typeof CONFIG_RULE_ANSWERS;
      const rules = Object.keys(CONFIG_RULE_ANSWERS) as Rule[];
      const sampleOf = (rule: Rule) =>
        ({ flag: false, number: 0, text: 'stop' })[CONFIG_RULE_ANSWERS[rule].kind] as never;

      it('are kept under the names they have always been saved by', () => {
        expect(rules.map((rule) => CONFIG_RULE_ANSWERS[rule].attribute)).toEqual([
          '_moveRangeEnabled',
          '_moveRangeElementNames',
          '_piecesShareCells',
          '_samePartyPassage',
          '_otherPartyPassage',
          '_noPartyPassage',
          '_piecePassageCost',
          '_sizeSlipsPast',
          '_squeezes',
          '_jumpCells',
          '_handTracesWay',
          '_moveRangeAlways',
          '_zocAlways',
          '_cellDistance',
          '_cellDistanceUnit',
          '_zocMode',
          '_hostilityBy',
          '_zocRange',
          '_zocExtraCost',
          '_zocEngages',
          '_breakOutMode',
          '_breakOutCost',
          '_engagementCountsSize',
          '_facingMark',
          '_pieceImageInCell',
          '_zoneEnabled',
          '_zoneSizes',
          '_zoneCountField',
          '_zoneSamePoint',
          '_zoneOutnumber',
          '_zoneLeaveKind',
          '_zoneBlockRadius',
          '_zoneClearName',
          '_zoneStealthUnseen',
          '_zoneJoinOnEnter',
          '_zoneArrange',
          '_moveKinds',
          '_interruptKind',
          '_placementDistances',
          '_distanceModifiers',
          '_rideSkillField',
          '_rideRequireField',
          '_fallMinM',
          '_fallDamage',
          '_twoUpBuff',
        ]);
      });

      it('are each written into the attribute the room saves, as an older build writes it', () => {
        const config = Config.instance;
        const written = { flag: '0', number: 0, text: 'stop' };

        for (const rule of rules) {
          config[rule] = sampleOf(rule);
          const { attribute, kind } = CONFIG_RULE_ANSWERS[rule];
          expect(config.getAttribute(attribute), rule).toBe(written[kind]);
        }
      });

      it('answer nothing, not nought, from an attribute left empty', () => {
        const config = Config.instance;

        for (const rule of rules) {
          config.setAttribute(CONFIG_RULE_ANSWERS[rule].attribute, '');
          expect(config[rule], rule).toBeNull();
        }
      });

      it('read the answers as an older build writes them', () => {
        const config = Config.instance;
        config.setAttribute('_zoneEnabled', '1');
        config.setAttribute('_zocEngages', '0');
        config.setAttribute('_zocRange', '2');
        config.setAttribute('_cellDistance', '0');
        config.setAttribute('_zocMode', 'block');

        expect(config.zoneEnabled).toBe(true);
        expect(config.zocEngages).toBe(false);
        expect(config.zocRange).toBe(2);
        expect(config.cellDistance).toBe(0);
        expect(config.zocMode).toBe('block');
      });

      it('read back every answer they are given, and nothing once it is taken away', () => {
        const config = Config.instance;

        for (const rule of rules) {
          config[rule] = sampleOf(rule);
          expect(config[rule], rule).toBe(sampleOf(rule));
          config[rule] = null;
          expect(config[rule], rule).toBeNull();
        }
      });

      it('lists every rule of play among the room’s answers, and the zone rules among the zone answers', () => {
        const config = Config.instance;
        config.zocRange = 3;
        config.zoneSamePointM = 1.5;

        expect(config.roomRuleAnswers.zocRange).toBe(3);
        expect(Object.keys(config.roomRuleAnswers).sort()).toEqual(Object.keys(ROOM_RULE_DEFAULTS).sort());
        expect(config.zoneRuleAnswers.samePointM).toBe(1.5);
      });
    });

    it('reads the flag back the way a loaded room writes it', () => {
      Config.instance.isSystemAvatarVisible = false;
      Config.instance.setAttribute('_hideSystemAvatar', `${Config.instance.getAttribute('_hideSystemAvatar')}`);

      expect(Config.instance.isSystemAvatarVisible).toBe(false);

      Config.instance.isSystemAvatarVisible = true;
      Config.instance.setAttribute('_hideSystemAvatar', `${Config.instance.getAttribute('_hideSystemAvatar')}`);

      expect(Config.instance.isSystemAvatarVisible).toBe(true);
    });
  });

  /**
   * The four ways a room reaches a version that knows the names, or leaves one: a room saved before
   * the names, a room saved with them read by an older version, an attribute that comes in empty, and
   * a value a version this one does not know wrote.
   */
  describe('the names of the resources every piece shows as bars', () => {
    const attributesOf = (syncData: unknown) => (syncData as { attributes: Record<string, unknown> }).attributes;

    afterEach(() => {
      Config.instance.pieceGaugeNames = '';
    });

    it('names none in a room that never named any, and reads back what it is given', () => {
      expect(Config.instance.pieceGaugeNames).toBe('');
      expect(Config.instance.pieceGaugeNameSet.size).toBe(0);

      Config.instance.pieceGaugeNames = 'HP, MP,SAN';

      expect(Config.instance.pieceGaugeNames).toBe('HP, MP,SAN');
      expect([...Config.instance.pieceGaugeNameSet]).toEqual(['HP', 'MP', 'SAN']);
      expect(Config.instance.getAttribute('_pieceGaugeNames')).toBe('HP, MP,SAN');
    });

    it('reads the names once, handing back the same set until the room writes others', () => {
      Config.instance.pieceGaugeNames = 'HP';
      const read = Config.instance.pieceGaugeNameSet;
      Config.instance.isSpeakerAvatarVisible = true;

      expect(Config.instance.pieceGaugeNameSet).toBe(read);

      Config.instance.pieceGaugeNames = 'HP,MP';
      expect(Config.instance.pieceGaugeNameSet).not.toBe(read);
      Config.instance.isSpeakerAvatarVisible = false;
    });

    it('names none for the config.xml of a room saved before there were names', () => {
      Config.instance.pieceGaugeNames = 'HP';

      ObjectSerializer.instance.parseXml('<config identifier="Config" _defaultDiceBot="DiceBot"></config>');

      expect(Config.instance.pieceGaugeNames).toBe('');
      expect(Config.instance.pieceGaugeNameSet.size).toBe(0);
    });

    it('names none when an older peer sends the config without the attribute', () => {
      Config.instance.pieceGaugeNames = 'HP';
      const context = Config.instance.toContext();
      delete attributesOf(context.syncData)['_pieceGaugeNames'];
      context.majorVersion += 1;

      Config.instance.apply(context);

      expect(Config.instance.pieceGaugeNames).toBe('');
      expect(Config.instance.pieceGaugeNameSet.size).toBe(0);
    });

    it('carries the names through a save and a load', () => {
      Config.instance.pieceGaugeNames = 'HP,SAN';
      const xml = ObjectSerializer.instance.toXml(Config.instance);
      Config.instance.pieceGaugeNames = '';

      ObjectSerializer.instance.parseXml(xml);

      expect([...Config.instance.pieceGaugeNameSet]).toEqual(['HP', 'SAN']);
    });

    it('adds one attribute of its own for an older version to pass over, and changes no other', () => {
      const before = { ...attributesOf(Config.instance.toContext().syncData) };

      Config.instance.pieceGaugeNames = 'HP,MP';

      const after = attributesOf(Config.instance.toContext().syncData);
      const changed = Object.keys(after).filter((name) => after[name] !== before[name]);
      expect(changed).toEqual(['_pieceGaugeNames']);
      expect(Config.instance.toXml()).toContain('_pieceGaugeNames="HP,MP"');
    });

    it('names none for an attribute that comes in empty, or holding nothing but commas and blanks', () => {
      for (const written of ['', ' , ,', '　']) {
        Config.instance.pieceGaugeNames = 'HP';
        const context = Config.instance.toContext();
        attributesOf(context.syncData)['_pieceGaugeNames'] = written;
        context.majorVersion += 1;

        Config.instance.apply(context);

        expect(Config.instance.pieceGaugeNameSet.size, JSON.stringify(written)).toBe(0);
        expect(Config.instance.pieceGaugeNameSet.has(''), JSON.stringify(written)).toBe(false);
      }
    });

    it('reads whatever a version it does not know wrote as the text it is', () => {
      for (const [written, names] of [
        [42, ['42']],
        ['HP;MP', ['HP;MP']],
        ['ＨＰ,MP', ['ＨＰ', 'HP', 'MP']],
      ] as const) {
        const context = Config.instance.toContext();
        attributesOf(context.syncData)['_pieceGaugeNames'] = written;
        context.majorVersion += 1;

        Config.instance.apply(context);

        expect(Config.instance.pieceGaugeNames, `${written}`).toBe(`${written}`);
        expect([...Config.instance.pieceGaugeNameSet], `${written}`).toEqual(names);
      }
    });
  });

  describe('the limits the room puts on its players and guests through a load', () => {
    const limitsNow = () => [
      Config.instance.plOwnPiecesOnly,
      Config.instance.boardByMaster,
      Config.instance.plMakesNothing,
      Config.instance.guestReactions,
    ];

    afterEach(() => {
      Config.instance.plOwnPiecesOnly = false;
      Config.instance.boardByMaster = false;
      Config.instance.plMakesNothing = false;
      Config.instance.guestReactions = false;
      Config.instance.pieceGaugeNames = '';
    });

    it('stay as they stand through the config.xml of a room saved before there were any', () => {
      Config.instance.plOwnPiecesOnly = true;
      Config.instance.boardByMaster = true;
      Config.instance.guestReactions = true;

      ObjectSerializer.instance.parseXml('<config identifier="Config" _pieceGaugeNames="HP"></config>');

      expect(limitsNow()).toEqual([true, true, false, true]);
      expect(Config.instance.pieceGaugeNames).toBe('HP');
    });

    it('take those a saved room has on, and keep the others as they stand', () => {
      Config.instance.plOwnPiecesOnly = true;

      ObjectSerializer.instance.parseXml('<config identifier="Config" _plMakesNothing="1"></config>');

      expect(limitsNow()).toEqual([true, false, true, false]);
    });

    it('remember the session of Yoki they were laid out for through a save, and write nothing where there is none', () => {
      expect(ObjectSerializer.instance.toXml(new Config())).not.toContain('_yokiLink');
      const link = { id: 'S012', name: '霧の館', url: 'https://yoki.example/g/1', room: '霧の館', made: [] };
      Config.instance.yokiLink = link;
      const xml = ObjectSerializer.instance.toXml(Config.instance);
      Config.instance.yokiLink = null;
      expect(Config.instance.yokiLink).toBeNull();

      ObjectSerializer.instance.parseXml(xml);
      expect(Config.instance.yokiLink).toEqual(link);
    });

    it('come back as saved through a save and a load', () => {
      Config.instance.boardByMaster = true;
      Config.instance.plMakesNothing = true;
      const xml = ObjectSerializer.instance.toXml(Config.instance);
      Config.instance.boardByMaster = false;
      Config.instance.plMakesNothing = false;

      ObjectSerializer.instance.parseXml(xml);

      expect(limitsNow()).toEqual([false, true, true, false]);
    });
  });
});
