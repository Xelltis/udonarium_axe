import { TestBed } from '@angular/core/testing';
import { LegacyScratchMaskMigrationService } from '@axe/application/tabletop/legacy-scratch-mask-migration.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectFactory } from '@axe/core/sync/object-factory';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { xml2element } from '@axe/core/util/xml-util';
import { Card } from '@axe/domain/card/card';
import { characterHolderOf, handLocationOf } from '@axe/domain/card/hand-location';
import { HAND_REVEALS } from '@axe/domain/card/hand-reveal';
import { buffKindMarkOf, buffKindOf } from '@axe/domain/character/buff-kind';
import { BuffManager } from '@axe/domain/character/buff-manager';
import { buffEffectTimingOf, buffTimingOf, writeBuffEffectTiming } from '@axe/domain/character/buff-timing';
import { usePortraitFolder } from '@axe/domain/character/character-portrait';
import {
  captureDefaults,
  clearDefaults,
  countDefaults,
  readDefault,
  resetToDefaults,
  writeDefault,
} from '@axe/domain/character/default-value';
import { GameCharacter } from '@axe/domain/character/game-character';
import { pictureEffectPresetOf, readPictureEffects } from '@axe/domain/character/picture-effect';
import { pictureLookOf } from '@axe/domain/character/picture-look-of';
import {
  addPortraitFolder,
  portraitFolderInUse,
  portraitFolderOf,
  portraitFoldersOf,
  portraitScaleOf,
  putPortraitsIn,
  setFolderPiece,
  setPortraitScale,
} from '@axe/domain/character/portrait-folders';
import { hidesNumberOnChange, playsEffectOnChange } from '@axe/domain/character/resource-feedback';
import { StatusAccessor } from '@axe/domain/character/status-accessor';
import { decodeStatusAilment, newStatusAilment, withRounds } from '@axe/domain/character/status-ailment';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { plantStatusAilment } from '@axe/domain/character/status-ailment-plant';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatReaction } from '@axe/domain/chat/chat-reaction';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { OPEN_STAMP_RULES, withStampsAllowed, withStampUseOn } from '@axe/domain/chat/stamp-rules';
import {
  DataElement,
  DataElementAttribute,
  DataElementFieldType,
  DataElementRole,
  DataElementType,
} from '@axe/domain/data/data-element';
import { applyBuffEdit } from '@axe/domain/data/resource-edit-helpers';
import { Hotbar } from '@axe/domain/hotbar/hotbar';
import { emptyHotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';
import { HotbarSlot } from '@axe/domain/hotbar/hotbar-slot';
import { CutInLayer } from '@axe/domain/media/cut-in-layer';
import { LETTER_DETAIL_DEFAULTS, readLetterDetail, writeLetterDetail } from '@axe/domain/media/cut-in-letter-detail';
import { letterSpecOf } from '@axe/domain/media/cut-in-letter-motion';
import { Config } from '@axe/domain/peer/config';
import { CONFIG_RULE_ANSWERS } from '@axe/domain/peer/config-rule-answers';
import { ReloadCheck } from '@axe/domain/peer/reload-check';
import { Room } from '@axe/domain/peer/room';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { piecesByKey, sceneCastOf } from '@axe/domain/scene/scene-cast';
import { castPlaceOf, isMastersBench } from '@axe/domain/tabletop/cast-place/cast-place';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCount, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { ensureFogMemoryOn, fogMemoryOn } from '@axe/domain/tabletop/fog/fog-memory';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { GameTableScratchMask } from '@axe/domain/tabletop/game-table-scratch-mask';
import { applyGroundDab } from '@axe/domain/tabletop/ground/ground-brush';
import { ensureGroundFieldOn, groundFieldOn } from '@axe/domain/tabletop/ground/ground-field';
import { TableBackgroundLayer } from '@axe/domain/tabletop/table-background-layer';
import { moveCostsOn, TableMoveCost } from '@axe/domain/tabletop/table-move-cost';
import { DoorStyle, Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';
import {
  adviseTopDownLook,
  PLAIN_TOP_DOWN_LOOK,
  TOP_DOWN_ADVICE_ATTRIBUTE,
  topDownAdviceOf,
} from '@axe/domain/tabletop/top-down-look';
import { wallLookOf } from '@axe/domain/tabletop/wall-look';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { floorPicturesOf } from '@axe/domain/tabletop/world/floor-pictures';
import { PLAIN_VOICE, readBoundVoice, writeBoundVoice } from '@axe/domain/voice/voice-effect';
import { savedAttributes } from '@axe/testing/saved-attributes';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { waitFor } from '@axe/testing/wait-for';

describe('save and load round trip', () => {
  let store: ObjectStore;
  let serializer: ObjectSerializer;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = ObjectStore.instance;
    serializer = ObjectSerializer.instance;
  });

  describe('the stamps put on lines of chat', () => {
    it('still points at the same line once the chat and the room are saved and read back', () => {
      const reloadCheck = new ReloadCheck('ReloadCheck');
      reloadCheck.initialize();
      reloadCheck.reloadCheckStart(false);
      const tab = ChatTabList.instance.addChatTab('メイン');
      const line = tab.addMessage({ from: 'gm', name: 'GM', text: '扉の向こうで音がした', timestamp: 1000 });
      ChatReaction.create(line.identifier, 'noa', 'ノア').stamps = 'sfx:creepy seal:ok';

      const chatXml = serializer.toXml(ChatTabList.instance);
      const roomXml = `<room>${new Room().innerXml()}</room>`;
      serializer.parseXml(chatXml);
      serializer.parseXml(roomXml);

      const reactions = store.getObjects<ChatReaction>(ChatReaction);
      expect(reactions).toHaveLength(1);
      expect(reactions[0].stampIds).toEqual(['sfx:creepy', 'seal:ok']);
      const answered = store.get(reactions[0].messageIdentifier);
      expect(answered).toBeInstanceOf(ChatMessage);
      expect((answered as ChatMessage).text).toBe('扉の向こうで音がした');
    });
  });

  describe('the folders of a character’s portraits', () => {
    it('come back with the pictures in them, the one in use, and how large the character stands', () => {
      const character = GameCharacter.create('変身する人', 1, 'plain');
      try {
        const images = character.imageDataElement!;
        const changed = images.appendChild(DataElement.create('imageIdentifier', 'changed', { type: 'image' }, ''))!;
        const name = '変身 "後" <&>';
        addPortraitFolder(images, name);
        putPortraitsIn([changed], name);
        setFolderPiece(images, name, 'changed');
        usePortraitFolder(character, name);
        setPortraitScale(images, 0.8);

        // The list of pictures alone, as the parser here refuses the names of some of a sheet's attributes.
        const again = serializer.parseXml(serializer.toXml(images)) as DataElement;

        expect(portraitFoldersOf(again)).toEqual([{ name, piece: 'changed' }]);
        expect(again.children.map((picture) => portraitFolderOf(picture as DataElement))).toEqual(['', name]);
        expect([portraitFolderInUse(again), portraitScaleOf(again)]).toEqual([name, 0.8]);
        again.destroy();
      } finally {
        character.destroy();
      }
    });
  });

  describe("the room's own rules", () => {
    afterEach(() => {
      Config.forget();
    });

    it('carries every answer through a save and a load', () => {
      const config = Config.instance;
      config.moveRangeEnabled = false;
      config.moveDiagonally = false;
      config.zocExtraCost = 0;
      config.cellDistance = 5;
      config.cellDistanceUnit = 'foot';
      config.zocMode = 'stop';

      const xml = serializer.toXml(config);
      serializer.parseXml(xml);

      expect(Config.instance.moveRangeEnabled).toBe(false);
      expect(Config.instance.moveDiagonally).toBe(false);
      expect(Config.instance.zocExtraCost).toBe(0);
      expect(Config.instance.cellDistance).toBe(5);
      expect(Config.instance.cellDistanceUnit).toBe('foot');
      expect(Config.instance.zocMode).toBe('stop');
    });

    it('carries every rule of the answer table through a save and a load', () => {
      const config = Config.instance;
      const samples = { flag: true, number: 2, text: 'stop' };
      const rules = Object.keys(CONFIG_RULE_ANSWERS) as (keyof typeof CONFIG_RULE_ANSWERS)[];
      for (const rule of rules) config[rule] = samples[CONFIG_RULE_ANSWERS[rule].kind] as never;

      const xml = serializer.toXml(config);
      for (const rule of rules) config[rule] = null;
      serializer.parseXml(xml);

      for (const rule of rules) {
        expect(Config.instance[rule], rule).toBe(samples[CONFIG_RULE_ANSWERS[rule].kind]);
      }
    });

    it('carries how the round is taken through a save and a load', () => {
      const config = Config.instance;
      config.turnOrderMode = 'faction';
      config.factionPhaseMode = 'initiative';
      config.factionOrder = 'p-a,p-b';
      config.factionSkipUnassigned = true;

      const xml = serializer.toXml(config);
      serializer.parseXml(xml);

      expect(Config.instance.turnOrderMode).toBe('faction');
      expect(Config.instance.factionPhaseMode).toBe('initiative');
      expect(Config.instance.factionOrder).toBe('p-a,p-b');
      expect(Config.instance.factionSkipUnassigned).toBe(true);
    });

    it('carries what the room lets its stamps be used for through a save and a load', () => {
      const config = Config.instance;
      config.stampRules = withStampUseOn(
        withStampsAllowed(OPEN_STAMP_RULES, 'line', ['seal:ok', 'image:abc'], false),
        'reaction',
        false
      );

      const xml = serializer.toXml(config);
      serializer.parseXml(xml);

      expect(Config.instance.stampRules).toEqual({
        line: { off: false, denied: ['seal:ok', 'image:abc'] },
        reaction: { off: true, denied: [] },
      });
    });

    it('reads a room that was saved before it had rules to answer for', () => {
      const xml = '<config identifier="Config" _defaultDiceBot="DiceBot"></config>';

      serializer.parseXml(xml);

      expect(Config.instance.stampRules).toEqual(OPEN_STAMP_RULES);
      expect(Config.instance.roomRuleAnswers.zocMode).toBeNull();
      expect(Config.instance.roomRuleAnswers.cellDistance).toBeNull();
      expect(Config.instance.roomRuleAnswers.moveRangeEnabled).toBeNull();
    });

    describe('how the room shows the cards held in hands', () => {
      it('carries each way through a save and a load', () => {
        for (const reveal of HAND_REVEALS) {
          Config.instance.handReveal = reveal;
          const xml = serializer.toXml(Config.instance);
          Config.instance.handReveal = reveal === 'none' ? 'all' : 'none';

          serializer.parseXml(xml);

          expect(Config.instance.handReveal, reveal).toBe(reveal);
        }
      });

      it('reads a room saved before there was a way, and one with a word it does not know, as each holder choosing', () => {
        serializer.parseXml('<config identifier="Config" _defaultDiceBot="DiceBot"></config>');
        expect(Config.instance.handReveal).toBe('each');

        serializer.parseXml('<config identifier="Config" _handReveal="some"></config>');
        expect(Config.instance.handReveal).toBe('each');
      });

      it('adds one attribute to what an older version reads, and changes none of the others', () => {
        const config = Config.instance;
        const chosen = serializer.toXml(config);
        config.handReveal = 'all';
        const shown = serializer.toXml(config);

        expect(chosen).toContain('_handReveal=""');
        expect(shown).not.toBe(chosen);
        expect(shown.replace(' _handReveal="all"', '')).toBe(chosen.replace(' _handReveal=""', ''));
      });

      it('reads each holder choosing from an older peer that sends the config without the way, or with it empty', () => {
        const config = Config.instance;
        config.handReveal = 'none';
        const context = config.toContext();
        const { _handReveal: _left, ...withoutWay } = context.syncData['attributes'] as Record<string, unknown>;
        const arrives = (attributes: Record<string, unknown>) =>
          config.apply({ ...config.toContext(), syncData: { ...context.syncData, attributes } });

        arrives({ ...withoutWay, _handReveal: 'none' });
        expect(config.handReveal).toBe('none');
        for (const attributes of [withoutWay, { ...withoutWay, _handReveal: '' }, { ...withoutWay, _handReveal: 1 }]) {
          arrives(attributes);
          expect(config.handReveal).toBe('each');
        }
      });
    });

    describe('the limits the room puts on its players and guests', () => {
      const LIMITS = ['plOwnPiecesOnly', 'boardByMaster', 'plMakesNothing', 'guestReactions'] as const;
      const ATTRIBUTES = ['_plOwnPiecesOnly', '_boardByMaster', '_plMakesNothing', '_guestReactions'] as const;
      const limitsOf = (config: Config) => LIMITS.map((limit) => config[limit]);

      it('carries each limit through a save and a load, on and off', () => {
        for (const limit of LIMITS) {
          Config.instance[limit] = true;
          const xml = serializer.toXml(Config.instance);
          Config.instance[limit] = false;

          serializer.parseXml(xml);

          expect(limitsOf(Config.instance), limit).toEqual(LIMITS.map((each) => each === limit));
          Config.instance[limit] = false;
        }
      });

      it('writes none of them for a room that never set one, as an older version saved it', () => {
        const xml = serializer.toXml(Config.instance);

        for (const attribute of ATTRIBUTES) expect(xml).not.toContain(attribute);
      });

      it('reads a room saved before there were limits, and one with them empty or written another way, as none', () => {
        serializer.parseXml('<config identifier="Config" _defaultDiceBot="DiceBot"></config>');
        expect(limitsOf(Config.instance)).toEqual([false, false, false, false]);

        for (const written of ['', 'on', 'true', '0', ' 1']) {
          const attributes = ATTRIBUTES.map((attribute) => `${attribute}="${written}"`).join(' ');
          serializer.parseXml(`<config identifier="Config" ${attributes}></config>`);
          expect(limitsOf(Config.instance), JSON.stringify(written)).toEqual([false, false, false, false]);
        }
      });

      it('reads none from an older peer that sends the config without them, or with them empty, and keeps them where it sends them back', () => {
        const config = Config.instance;
        for (const limit of LIMITS) config[limit] = true;
        const context = config.toContext();
        const attributes = context.syncData['attributes'] as Record<string, unknown>;
        const withoutLimits = Object.fromEntries(
          Object.entries(attributes).filter(([name]) => !(ATTRIBUTES as readonly string[]).includes(name))
        );
        const arrives = (sent: Record<string, unknown>) =>
          config.apply({ ...config.toContext(), syncData: { ...context.syncData, attributes: sent } });

        arrives({ ...attributes });
        expect(limitsOf(config)).toEqual([true, true, true, true]);
        const empty = Object.fromEntries(ATTRIBUTES.map((attribute) => [attribute, '']));
        const numbers = Object.fromEntries(ATTRIBUTES.map((attribute) => [attribute, 1]));
        for (const sent of [withoutLimits, { ...withoutLimits, ...empty }, { ...withoutLimits, ...numbers }]) {
          arrives(sent);
          expect(limitsOf(config)).toEqual([false, false, false, false]);
        }
      });
    });
  });

  describe('a card shown in a hand', () => {
    it('is saved face up in the hand it is held in, as an older version saves any card', () => {
      const card = Card.create('切り札', 'front.webp', 'back.webp');
      card.toHand('me', 1, true);

      const xml = serializer.toXml(card);
      card.destroy();

      expect(xml).toContain(`location.name="${handLocationOf('me')}"`);
      expect(xml).toContain('state="0"');
    });

    it('reads back shown where it was saved shown, and face down where it was saved before there was showing', () => {
      const shown = Card.create('切り札', 'front.webp', 'back.webp');
      shown.parseAttributes(savedAttributes({ state: '0', owner: '', 'location.name': handLocationOf('other') }));
      const held = Card.create('伏せ札', 'front.webp', 'back.webp');
      held.parseAttributes(savedAttributes({ state: '1', owner: '', 'location.name': handLocationOf('other') }));

      expect([shown.isInAnyHand, shown.isFront, shown.isVisible]).toEqual([true, true, true]);
      expect([held.isInAnyHand, held.isFront, held.isVisible]).toEqual([true, false, false]);
      shown.destroy();
      held.destroy();
    });
  });

  describe('a character holding a hand of cards', () => {
    afterEach(() => {
      for (const card of store.getObjects<Card>(Card)) card.destroy();
      for (const piece of store.getObjects<GameCharacter>(GameCharacter)) piece.destroy();
      store.clearDeleteHistory();
    });

    function holding(identifier: string): GameCharacter {
      const piece = new GameCharacter(identifier);
      piece.initialize();
      piece.handHeld = '1';
      return piece;
    }

    function loadRoom(inner: string): void {
      const reloadCheck = new ReloadCheck('ReloadCheck');
      reloadCheck.initialize();
      reloadCheck.reloadCheckStart(false);
      serializer.parseXml(`<room>${inner}</room>`);
    }

    it('writes its identifier with its fields, as a piece holding none does', () => {
      const held = holding('piece-held');
      const bare = new GameCharacter('piece-bare');
      bare.initialize();
      const card = Card.create('切り札', 'front.webp', 'back.webp');
      card.toHand(characterHolderOf(held.identifier));

      expect(held.toAttributes()).toMatchObject({ handHeld: '1', identifier: 'piece-held' });
      expect(bare.toAttributes()['identifier']).toBe('piece-bare');
      expect(serializer.toXml(card)).toContain('location.name="hand:@piece-held"');
    });

    it('saves a piece on its own without the cards held in its hand', () => {
      const held = holding('piece-held');
      Card.create('切り札', 'front.webp', 'back.webp').toHand(characterHolderOf(held.identifier));

      const saved = serializer.toXml(held);

      expect(saved).toContain('identifier="piece-held"');
      expect(saved).not.toContain('<card');
    });

    it('adds nothing to what an older version reads of a piece holding no hand but the empty mark', () => {
      const bare = new GameCharacter('piece-bare');
      bare.initialize();
      const before = bare.toAttributes();
      bare.handHeld = '1';
      bare.handHeld = '';

      expect(bare.toAttributes()).toEqual(before);
      expect(before['handHeld']).toBe('');
    });

    it('comes back from a saved room under the identifier the cards in its hand name it by, read in twice alike', () => {
      holding('piece-held');
      const saved = '<character handHeld="1" identifier="piece-held"></character>';

      loadRoom(saved);
      loadRoom(saved);

      const pieces = store.getObjects<GameCharacter>(GameCharacter);
      expect(pieces.map((piece) => [piece.identifier, piece.holdsHand])).toEqual([['piece-held', true]]);
    });

    it('stands beside the piece it was saved from as one of its own, holding no hand, as a copy does', () => {
      const original = holding('piece-held');
      const copy = new GameCharacter();
      const fresh = copy.identifier;

      copy.parseAttributes(savedAttributes(original.toAttributes()));
      copy.initialize();

      expect([copy.identifier, copy.holdsHand]).toEqual([fresh, false]);
      expect(copy.toAttributes()['identifier']).toBe(fresh);
      expect(original.holdsHand).toBe(true);
    });

    it('holds no hand brought in again after it was taken away here, its old hand left for the game master', () => {
      holding('piece-held').destroy();

      const again = serializer.parseXml(
        '<character handHeld="1" identifier="piece-held"></character>'
      ) as GameCharacter;

      expect([again.identifier === 'piece-held', again.holdsHand]).toEqual([false, false]);
    });

    it('takes up the identifier of a piece saved alone into a room that has none by it', () => {
      const brought = serializer.parseXml(
        '<character handHeld="1" identifier="piece-elsewhere"></character>'
      ) as GameCharacter;

      expect([brought.identifier, brought.holdsHand]).toEqual(['piece-elsewhere', true]);
    });

    it('reads a piece saved before there were hands, or one writing an identifier and no hand, as holding none', () => {
      const old = serializer.parseXml('<character isNpc="true"></character>') as GameCharacter;
      const stray = serializer.parseXml('<character identifier="piece-stray"></character>') as GameCharacter;

      expect([old.holdsHand, stray.holdsHand, stray.identifier === 'piece-stray']).toEqual([false, false, false]);
      expect(stray.toAttributes()['identifier']).toBe(stray.identifier);
    });

    it('reads holding none from an older peer that sends the piece without the mark', () => {
      const piece = holding('piece-held');
      const context = piece.toContext();
      const { handHeld: _left, ...withoutMark } = context.syncData['attributes'] as Record<string, unknown>;

      piece.apply({ ...context, syncData: { ...context.syncData, attributes: withoutMark } });

      expect(piece.holdsHand).toBe(false);
    });
  });

  describe('a character kept from every aim', () => {
    it('is still kept so once the room is saved and read back, and one not kept so still is not', () => {
      const memo = GameCharacter.create('メモ', 1, '');
      memo.setUntargetable(true);
      const foe = GameCharacter.create('敵', 1, '');
      const written = [memo, foe].map((piece) => piece.toAttributes()['untargetable']);
      expect(written).toEqual(['1', '']);

      const back = written.map(
        (value) => serializer.parseXml(`<character untargetable="${value}"></character>`) as GameCharacter
      );

      expect(back.map((piece) => piece.isUntargetable)).toEqual([true, false]);
    });

    it('reads a piece saved before there was the setting as taking aims', () => {
      const old = serializer.parseXml('<character isNpc="true"></character>') as GameCharacter;

      expect([old.untargetable, old.isUntargetable]).toEqual(['', false]);
      old.targeted = true;
      expect(old.targeted).toBe(true);
    });

    it('writes the setting empty for a piece never kept so, as one more attribute an older version passes over', () => {
      const piece = GameCharacter.create('コマ', 1, '');

      expect(piece.toAttributes()['untargetable']).toBe('');
    });

    it('reads taking aims from an older peer that sends the piece without the setting, or with it empty', () => {
      const piece = GameCharacter.create('コマ', 1, '');
      piece.setUntargetable(true);
      const context = piece.toContext();
      const { untargetable: _left, ...without } = context.syncData['attributes'] as Record<string, unknown>;

      piece.apply({ ...context, syncData: { ...context.syncData, attributes: without } });
      expect(piece.isUntargetable).toBe(false);

      piece.apply({ ...context, syncData: { ...context.syncData, attributes: { ...without, untargetable: '' } } });
      expect(piece.isUntargetable).toBe(false);
    });
  });

  describe('a place for characters and the scenes that name them', () => {
    afterEach(() => {
      for (const scene of BoardScene.all()) scene.destroy();
      for (const table of store.getObjects<GameTable>(GameTable)) table.destroy();
      for (const piece of store.getObjects<GameCharacter>(GameCharacter)) piece.destroy();
      store.clearDeleteHistory();
    });

    function loadRoom(inner: string): void {
      const reloadCheck = new ReloadCheck('ReloadCheck');
      reloadCheck.initialize();
      reloadCheck.reloadCheckStart(false);
      serializer.parseXml(`<room>${inner}</room>`);
    }

    function saved(): string {
      return new Room().innerXml();
    }

    function goblin(x: number, key: string): GameCharacter {
      const piece = GameCharacter.create('ゴブリン', 1, '');
      piece.location = { name: 'table', x, y: 0 };
      piece.sceneKey = key;
      return piece;
    }

    function tableWithBench(): { table: GameTable; bench: WhiteBoard } {
      const table = new GameTable();
      table.name = '村';
      table.initialize();
      const bench = WhiteBoard.create('控え', 12, 1, 1);
      bench.place = 'bench';
      bench.benchSeenBy = 'gm';
      bench.benchRows = '2';
      table.appendChild(bench);
      return { table, bench };
    }

    it('brings a piece on a board back still standing on it, the room read in twice alike', () => {
      const { bench } = tableWithBench();
      goblin(0, 'a').location = { name: 'table', x: 50, y: 0, surface: bench.identifier };

      for (let read = 0; read < 2; read++) {
        loadRoom(saved());

        const [back] = store.getObjects<WhiteBoard>(WhiteBoard);
        const [piece] = store.getObjects<GameCharacter>(GameCharacter);
        expect(back.identifier).toBe(bench.identifier);
        expect([back.place, back.benchSeenBy, back.benchRows]).toEqual(['bench', 'gm', '2']);
        expect(piece.location.surface).toBe(back.identifier);
      }
    });

    it('brings a piece waiting on a bench back waiting on it, and one out of sight there still out of sight', () => {
      const { bench } = tableWithBench();
      goblin(0, 'a').location = { name: 'table', x: 50, y: 800, bench: bench.identifier };
      goblin(0, 'b').location = { name: 'concealed', x: 100, y: 800, bench: bench.identifier };

      loadRoom(saved());

      const named = piecesByKey(store.getObjects<GameCharacter>(GameCharacter));
      expect(named.get('a')!.location).toEqual({ name: 'table', x: 50, y: 800, bench: bench.identifier });
      expect(named.get('b')!.location).toEqual({ name: 'concealed', x: 100, y: 800, bench: bench.identifier });
    });

    it('reads a piece saved before there were benches as waiting on none', () => {
      goblin(50, 'a');
      const older = saved();
      expect(older).not.toContain('bench');

      loadRoom(older);

      expect(store.getObjects<GameCharacter>(GameCharacter)[0].location).toEqual({ name: 'table', x: 50, y: 0 });
    });

    it('names three goblins of one name apart after the room is read back', () => {
      goblin(0, 'first');
      goblin(50, 'second');
      goblin(100, 'third');
      const scene = new BoardScene('raid');
      scene.castMembers = '[{"k":"first","x":4,"y":4},{"k":"third","x":6,"y":4}]';
      scene.castKeeps = 'true';
      scene.initialize();

      loadRoom(saved());

      const named = piecesByKey(store.getObjects<GameCharacter>(GameCharacter));
      const [back] = BoardScene.all();
      expect(back.castKeeps).toBe('true');
      expect(sceneCastOf(back.castMembers)!.map(({ key }) => named.get(key)!.location.x)).toEqual([0, 100]);
      expect(named.get('second')!.location.x).toBe(50);
    });

    it('has a copy of a piece go by no mark, and a copy of a board by an identifier of its own', () => {
      const original = goblin(0, 'mark');
      const { bench } = tableWithBench();
      const pieceCopy = new GameCharacter();
      const boardCopy = new WhiteBoard();

      pieceCopy.parseAttributes(savedAttributes(original.toAttributes()));
      boardCopy.parseAttributes(savedAttributes(bench.toAttributes()));

      expect([pieceCopy.sceneKey, original.sceneKey]).toEqual(['', 'mark']);
      expect(boardCopy.identifier).not.toBe(bench.identifier);
      expect(castPlaceOf(boardCopy)).toBe('bench');
    });

    it('keeps the mark of a piece brought back after it was taken away, for the scenes to find it by again', () => {
      const gone = goblin(0, 'mark');
      const attributes = gone.toAttributes();
      gone.destroy();
      const back = new GameCharacter();

      back.parseAttributes(savedAttributes(attributes));

      expect(back.sceneKey).toBe('mark');
    });

    it('reads a room saved before there were such places as boards like any other, pieces no scene names and scenes that move nobody', () => {
      loadRoom(
        '<game-table name="村"><white-board isLock="false" rotate="0" pitch="90"></white-board></game-table>' +
          '<character isNpc="true"></character><board-scene identifier="day" name="昼"></board-scene>'
      );

      const [board] = store.getObjects<WhiteBoard>(WhiteBoard);
      const [piece] = store.getObjects<GameCharacter>(GameCharacter);
      const [scene] = BoardScene.all();
      expect([castPlaceOf(board), board.pitch]).toEqual([null, 90]);
      expect(piece.sceneKey).toBe('');
      expect(sceneCastOf(scene.castMembers)).toBeNull();
    });

    it('keeps what a later version wrote of a scene, a board and a piece, for a version that knows nothing of it to write back', () => {
      loadRoom(
        '<game-table name="村"><white-board laterField="kept"></white-board></game-table>' +
          '<character laterField="kept"></character><board-scene identifier="day" laterField="kept"></board-scene>'
      );

      const written = saved();

      for (const kind of ['white-board', 'character', 'board-scene']) {
        expect(written).toMatch(new RegExp(`<${kind} [^>]*laterField="kept"`));
      }
    });

    it('reads the fields an older seat sends without them as saying nothing', () => {
      const { bench } = tableWithBench();
      const context = bench.toContext();
      const {
        place: _place,
        benchSeenBy: _seenBy,
        ...older
      } = context.syncData['attributes'] as Record<string, unknown>;

      bench.apply({ ...context, syncData: { ...context.syncData, attributes: older } });

      expect([castPlaceOf(bench), isMastersBench(bench)]).toEqual([null, false]);
    });
  });

  describe('dear ground serialisation', () => {
    it('registers dear ground with the object factory', () => {
      const obj = ObjectFactory.instance.create('table-move-cost');
      expect(obj).toBeTruthy();
      expect(obj).toBeInstanceOf(TableMoveCost);
      obj?.destroy();
    });

    it('carries a stretch of dear ground through a table saved and read back', () => {
      const table = new GameTable();
      table.initialize();
      const area = new TableMoveCost();
      area.col = 3;
      area.row = 4;
      area.width = 5;
      area.height = 2;
      area.extraCost = 2;
      area.color = '#123456';
      area.initialize();
      table.appendChild(area);

      const xml = serializer.toXml(table);
      for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
      serializer.parseXml(xml);

      const read = moveCostsOn(ObjectStore.instance.getObjects<GameTable>(GameTable)[0]);
      expect(read).toHaveLength(1);
      expect(read[0].rect).toEqual({ col: 3, row: 4, width: 5, height: 2 });
      expect(read[0].charge).toBe(2);
      expect(read[0].color).toBe('#123456');
    });
  });

  describe('terrain serialisation', () => {
    it('registers terrain with the object factory', () => {
      const obj = ObjectFactory.instance.create('terrain');
      expect(obj).toBeTruthy();
      expect(obj).toBeInstanceOf(Terrain);
      obj?.destroy();
    });

    it('writes every sync var as an attribute', () => {
      const terrain = Terrain.create('山岳', 3, 4, 2, 'w', 'f');
      terrain.isLocked = true;
      terrain.mode = TerrainViewState.WALL;
      terrain.rotate = 90;
      terrain.isGrid = true;

      const xml = serializer.toXml(terrain);

      expect(xml).toContain('isLocked="true"');
      expect(xml).toContain('mode="2"');
      expect(xml).toContain('rotate="90"');
      expect(xml).toContain('isGrid="true"');
    });

    it('says a sheer face in the saved room, and nothing of one that is not', () => {
      const plain = Terrain.create('丘', 1, 1, 1, '', '');
      const cliff = Terrain.create('崖', 1, 1, 1, '', '');
      cliff.blocksClimb = true;

      expect(serializer.toXml(plain)).toContain('blocksClimb="false"');
      expect(serializer.toXml(cliff)).toContain('blocksClimb="true"');
    });

    it('leaves a room saved before there were sheer faces with none of them', () => {
      const terrain = Terrain.create('崖', 1, 1, 1, '', '');

      terrain.parseAttributes(savedAttributes({ name: '崖', mode: '3' }));

      expect(terrain.blocksClimb).toBe(false);
    });

    it('reads a sheer face back as something told apart from the word for it', () => {
      const terrain = Terrain.create('崖', 1, 1, 1, '', '');

      terrain.parseAttributes(savedAttributes({ blocksClimb: 'true' }));

      expect(terrain.blocksClimb).toBe(true);

      terrain.parseAttributes(savedAttributes({ blocksClimb: 'false' }));

      expect(terrain.blocksClimb).toBe(false);
    });

    it('keeps the look a wall wears, and leaves a wall saved without one, or with one unheard of, plain', () => {
      const wall = Terrain.create('壁', 1, 1, 2, 'w', 'f');
      expect(serializer.toXml(wall)).toContain('wallLook=""');
      wall.wallLook = 'arch';
      expect(serializer.toXml(wall)).toContain('wallLook="arch"');

      const lookRead = (saved: Record<string, string>) => {
        const read = Terrain.create('壁', 1, 1, 2, 'w', 'f');
        read.parseAttributes(savedAttributes(saved));
        return wallLookOf(read.wallLook);
      };
      expect(lookRead({ wallLook: 'arch' })).toBe('arch');
      expect(lookRead({ wallLook: '' })).toBe('');
      expect(lookRead({ name: '壁', mode: '3' })).toBe('');
      expect(lookRead({ wallLook: 'lattice' })).toBe('');
    });

    describe('the lock on a door', () => {
      function door(): Terrain {
        const made = Terrain.create('扉', 1, 1, 2, 'w', 'f');
        made.doorStyle = DoorStyle.SWING;
        return made;
      }

      it('goes through a save and a load with its door locked', () => {
        const locked = door();
        locked.isDoorLocked = true;
        expect(serializer.toXml(locked)).toContain('doorLocked="1"');

        const read = door();
        read.parseAttributes(savedAttributes({ doorStyle: 'swing', doorLocked: '1' }));

        expect(read.isDoorLocked).toBe(true);
      });

      it('reads a door saved before doors had locks as unlocked, a locked door’s name and all', () => {
        const read = door();

        read.parseAttributes(savedAttributes({ name: '扉（施錠）', doorStyle: 'swing', isDoorOpen: 'false' }));

        expect(read.isDoorLocked).toBe(false);
      });

      it('adds one attribute to what an older version reads, and changes none of the others', () => {
        const held = door();
        const unlocked = serializer.toXml(held);
        held.isDoorLocked = true;
        const locked = serializer.toXml(held);

        expect(locked).not.toBe(unlocked);
        expect(locked.replace(' doorLocked="1"', '')).toBe(unlocked.replace(' doorLocked=""', ''));
        expect(locked).toContain('doorStyle="swing"');
        expect(locked).toContain('isDoorOpen="false"');
        expect(locked).toContain('isLocked="false"');
      });

      it('reads an empty lock as unlocked', () => {
        const read = door();

        read.parseAttributes(savedAttributes({ doorStyle: 'swing', doorLocked: '' }));

        expect(read.isDoorLocked).toBe(false);
      });

      it('reads a lock written in a way it does not know as unlocked, saved or sent by a peer of another version', () => {
        for (const written of ['true', 'locked', '2', ' 1']) {
          const read = door();
          read.parseAttributes(savedAttributes({ doorStyle: 'swing', doorLocked: written }));
          expect(read.isDoorLocked).toBe(false);
        }

        const sent = door();
        const context = sent.toContext();
        const arrives = (attributes: Record<string, unknown>) =>
          sent.apply({ ...sent.toContext(), syncData: { ...context.syncData, attributes } });
        const { doorLocked: _left, ...withoutLock } = context.syncData['attributes'] as Record<string, unknown>;
        arrives({ ...withoutLock, doorLocked: '1' });
        expect(sent.isDoorLocked).toBe(true);

        for (const attributes of [
          withoutLock,
          { ...withoutLock, doorLocked: true },
          { ...withoutLock, doorLocked: 1 },
          { ...withoutLock, doorLocked: null },
        ]) {
          arrives(attributes);
          expect(sent.isDoorLocked).toBe(false);
        }
      });
    });

    it('writes the location in dotted notation', () => {
      const terrain = Terrain.create('t', 1, 1, 1, '', '');
      terrain.location = { name: 'table', x: 150, y: 250 };
      terrain.posZ = 42;

      const xml = serializer.toXml(terrain);

      expect(xml).toContain('location.name="table"');
      expect(xml).toContain('location.x="150"');
      expect(xml).toContain('location.y="250"');
      expect(xml).toContain('posZ="42"');
    });

    it('writes the data elements as children', () => {
      const terrain = Terrain.create('砂漠', 5, 6, 3, 'wall-id', 'floor-id');

      const xml = serializer.toXml(terrain);

      expect(xml).toContain('<data');
      expect(xml).toContain('name="terrain"');
      expect(xml).toContain('name="wall"');
      expect(xml).toContain('name="floor"');
      expect(xml).toContain('>wall-id</data>');
      expect(xml).toContain('>floor-id</data>');
      expect(xml).toContain('>砂漠</data>');
    });

    it('carries what the party has explored with the table', () => {
      const table = new GameTable();
      table.initialize();
      const grid = cellGridOf(4, 4, 50, GridType.SQUARE);
      const bits = new CellBits(cellCount(grid));
      bits.set(0);
      bits.set(15);
      ensureFogMemoryOn(table).write(grid, bits);

      const xml = serializer.toXml(table);
      expect(xml).toContain('<fog-memory');

      const restored = serializer.parseXml(xml) as GameTable;
      const memory = fogMemoryOn(restored);
      expect(memory).not.toBeNull();
      expect(memory?.read(grid).equals(bits)).toBe(true);
    });

    it('carries the raised and painted ground with the table, chunk by chunk, wherever each lies', () => {
      const table = new GameTable();
      table.initialize();
      const field = ensureGroundFieldOn(table);
      const raised = applyGroundDab([], { kind: 'raise', x: 16, y: 4, radius: 2, strength: 1.5 });
      const painted = applyGroundDab(raised, { kind: 'paint', x: 16, y: 4, radius: 1, strength: 1, layer: 'sand' });
      for (const chunk of painted) field.writeChunk(chunk);

      const xml = serializer.toXml(table);
      expect(xml).toContain('<ground-field');
      expect(xml).toContain('<ground-chunk');

      const restored = groundFieldOn(serializer.parseXml(xml) as GameTable)!;
      const byPlace = (chunks: { cx: number; cy: number }[]) => [...chunks].sort((a, b) => a.cx - b.cx || a.cy - b.cy);
      expect(byPlace(restored.readChunks())).toEqual(byPlace(field.readChunks()));
    });

    it('leaves the rest of the table as it was for a build that knows no ground, which reads it flat', () => {
      const table = new GameTable();
      table.initialize();
      const grid = cellGridOf(4, 4, 50, GridType.SQUARE);
      const bits = new CellBits(cellCount(grid));
      bits.set(3);
      ensureFogMemoryOn(table).write(grid, bits);
      for (const chunk of applyGroundDab([], { kind: 'raise', x: 4, y: 4, radius: 2, strength: 1 })) {
        ensureGroundFieldOn(table).writeChunk(chunk);
      }

      const older = serializer.toXml(table).replace(/(<\/?)ground-(field|chunk)\b/g, '$1unknown-$2');
      const restored = serializer.parseXml(older) as GameTable;

      expect(fogMemoryOn(restored)?.read(grid).equals(bits)).toBe(true);
      expect(groundFieldOn(restored)).toBeNull();
    });

    it('forgets what it held once the fog is cleared, and says that it has', () => {
      const table = new GameTable();
      table.initialize();
      const grid = cellGridOf(4, 4, 50, GridType.SQUARE);
      const bits = new CellBits(cellCount(grid));
      bits.set(3);
      const memory = ensureFogMemoryOn(table);
      memory.write(grid, bits);

      memory.reset();

      expect(memory.read(grid).isEmpty).toBe(true);
      expect(memory.generation).toBe(1);
    });

    it('includes the terrain of a table in its own xml', () => {
      const table = new GameTable();
      table.initialize();
      const terrain = Terrain.create('丘', 2, 2, 1, '', '');
      table.appendChild(terrain);

      const xml = serializer.toXml(table);

      expect(xml).toContain('<game-table');
      expect(xml).toContain('<terrain');
      expect(xml).toContain('>丘</data>');
    });
  });

  describe('a picture laid on the floor', () => {
    function laid(): FloorPicture {
      const picture = FloorPicture.create('地下牢', 'map-picture', 6, 3);
      picture.location = { name: 'table', x: 150, y: 250 };
      picture.rotate = 30;
      picture.zindex = 4;
      picture.isLock = true;
      picture.opacityPercent = 60;
      return picture;
    }

    it('registers with the object factory', () => {
      const made = ObjectFactory.instance.create('floor-picture');
      expect(made).toBeInstanceOf(FloorPicture);
      made?.destroy();
    });

    it('writes where it lies, its turn, its order, its lock and its picture, size and opacity', () => {
      const xml = serializer.toXml(laid());

      for (const written of [
        '<floor-picture',
        'location.x="150"',
        'location.y="250"',
        'rotate="30"',
        'zindex="4"',
        'isLock="true"',
        '>地下牢</data>',
        '>map-picture</data>',
      ]) {
        expect(xml).toContain(written);
      }
      expect(xml).toMatch(/<data[^>]*type="image"[^>]*name="imageIdentifier"[^>]*>map-picture<\/data>/);
    });

    it('reads its turn, its order and its lock back', () => {
      const read = FloorPicture.create('地下牢', 'map-picture', 6, 3);

      read.parseAttributes(savedAttributes({ rotate: '30', zindex: '4', isLock: 'true', 'location.name': 'table' }));

      expect([read.rotate, read.zindex, read.isLock]).toEqual([30, 4, true]);
    });

    it('goes with its table through a save and a load, the table that lays it saved and read back alone', () => {
      const table = new GameTable('table-with-a-picture');
      table.initialize();
      const picture = FloorPicture.create('地下牢', 'map-picture', 6, 3);
      picture.opacityPercent = 60;
      table.appendChild(picture);

      const xml = serializer.toXml(table).replace(/ location\.\w+="[^"]*"/g, '');
      table.destroy();
      const restored = serializer.parseXml(xml) as GameTable;

      expect(restored.floorPictures).toHaveLength(1);
      const read = restored.floorPictures[0];
      expect([read.name, read.imageIdentifier, read.width, read.height, read.opacityPercent]).toEqual([
        '地下牢',
        'map-picture',
        6,
        3,
        60,
      ]);
      restored.destroy();
    });

    it('reads a table saved before there were pictures on the floor with none', () => {
      const restored = serializer.parseXml('<game-table identifier="older-table" name="卓"></game-table>') as GameTable;

      expect(restored.floorPictures).toEqual([]);
      restored.destroy();
    });

    it('leaves the rest of the table as it was for a version that does not know the kind, which passes it over', () => {
      const table = new GameTable('table-for-an-older-version');
      table.initialize();
      table.appendChild(Terrain.create('丘', 2, 2, 1, '', ''));
      table.appendChild(FloorPicture.create('地下牢', 'map-picture', 6, 3));

      const older = serializer
        .toXml(table)
        .replace(/ location\.\w+="[^"]*"/g, '')
        .replace(/(<\/?)floor-picture\b/g, '$1unknown-picture');
      table.destroy();
      const restored = serializer.parseXml(older) as GameTable;

      expect(restored.floorPictures).toEqual([]);
      expect(restored.terrains.map((terrain) => terrain.name)).toEqual(['丘']);
      restored.destroy();
    });

    it('reads a size and an opacity written empty as one cell and wholly opaque, never as nought', () => {
      const picture = FloorPicture.create('地下牢', 'map-picture', 6, 3);
      for (const name of ['width', 'height']) {
        picture.commonDataElement!.getFirstElementByName(name)!.value = '';
      }
      picture.commonDataElement!.getFirstElementByName('opacity')!.currentValue = '';

      expect([picture.width, picture.height, picture.opacity]).toEqual([1, 1, 1]);
      picture.destroy();
    });

    it('lays a picture sent with its turn and its order empty unturned and at the bottom, and draws none sent with no place', () => {
      const sent = laid();
      const other = laid();
      other.zindex = 1;
      const context = sent.toContext();
      const attributes = context.syncData['attributes'] as Record<string, unknown>;
      const pictureOf = (identifier: string) => `blob:${identifier}`;

      sent.apply({
        ...sent.toContext(),
        syncData: { ...context.syncData, attributes: { ...attributes, rotate: '', zindex: '' } },
      });
      expect(floorPicturesOf([other, sent], 50, pictureOf).map((each) => [each.id, each.rotateDeg])).toEqual([
        [sent.identifier, 0],
        [other.identifier, 30],
      ]);

      sent.apply({ ...sent.toContext(), syncData: { ...context.syncData, attributes: {} } });
      expect(floorPicturesOf([sent], 50, pictureOf)).toEqual([]);
      sent.destroy();
      other.destroy();
    });
  });

  describe('shared tabletop-display table settings', () => {
    it('keeps the view the table recommends in the room data', () => {
      const table = new GameTable('shared-tabletop-settings');
      table.mode2d = true;
      table.initialize();

      const xml = serializer.toXml(table);
      const restored = serializer.parseXml(xml) as GameTable;

      expect(xml).toContain('mode2d="true"');
      expect(restored.mode2d).toBe(true);
    });

    it('keeps what drifts under the board in the room data', () => {
      const table = new GameTable('background-layers');
      table.initialize();
      const layer = new TableBackgroundLayer();
      layer.initialize();
      layer.order = 2;
      layer.speedX = -40;
      layer.speedY = 15;
      layer.opacity = 0.6;
      layer.scale = 1.5;
      layer.placement = 'over';
      table.appendChild(layer);

      const xml = serializer.toXml(table);
      const restored = serializer.parseXml(xml) as GameTable;

      const back = restored.backgroundLayers;
      expect(back).toHaveLength(1);
      expect(back[0].order).toBe(2);
      expect(back[0].speedX).toBe(-40);
      expect(back[0].speedY).toBe(15);
      expect(back[0].opacity).toBe(0.6);
      expect(back[0].scale).toBe(1.5);
      expect(back[0].placedOver).toBe(true);
    });
  });

  describe('how a table advises it be shown from straight above', () => {
    function savedAndRead(table: GameTable): { xml: string; restored: GameTable } {
      const xml = serializer.toXml(table);
      return { xml, restored: serializer.parseXml(xml) as GameTable };
    }

    it('reads no advice from a table saved before there was any, and writes none back', () => {
      const table = new GameTable('advising-nothing');
      table.initialize();

      const { xml, restored } = savedAndRead(table);

      expect(xml).not.toContain(TOP_DOWN_ADVICE_ATTRIBUTE);
      expect(topDownAdviceOf(restored)).toBeNull();
    });

    it('keeps the advice through a save, advice of none of the three apart from no advice', () => {
      const all = new GameTable('advising-all');
      all.initialize();
      adviseTopDownLook(all, { northUp: true, bare: false, labelsBelow: true });
      const plain = new GameTable('advising-plain');
      plain.initialize();
      adviseTopDownLook(plain, PLAIN_TOP_DOWN_LOOK);

      expect(topDownAdviceOf(savedAndRead(all).restored)).toEqual({ northUp: true, bare: false, labelsBelow: true });
      expect(topDownAdviceOf(savedAndRead(plain).restored)).toEqual(PLAIN_TOP_DOWN_LOOK);
    });

    it('leaves nothing of advice taken back in the save', () => {
      const table = new GameTable('advice-taken-back');
      table.initialize();
      adviseTopDownLook(table, { northUp: true, bare: true, labelsBelow: true });

      adviseTopDownLook(table, null);

      expect(savedAndRead(table).xml).not.toContain(TOP_DOWN_ADVICE_ATTRIBUTE);
    });

    it('keeps the words of the advice it does not know, as a later version may write them', () => {
      const table = new GameTable('advice-from-later');
      table.initialize();
      table.setAttribute(TOP_DOWN_ADVICE_ATTRIBUTE, 'north sparkle');

      const { restored } = savedAndRead(table);

      expect(restored.getAttribute(TOP_DOWN_ADVICE_ATTRIBUTE)).toBe('north sparkle');
      expect(topDownAdviceOf(restored)).toEqual({ northUp: true, bare: false, labelsBelow: false });
    });
  });

  describe('the finer settings of a cut-in layer’s letters', () => {
    const DETAIL = writeLetterDetail('', { order: 'center', tilt: 12, exit: 'back', fromY: 2, curve: 'inCubic' });

    function textLayer(fields: Partial<CutInLayer> = {}): CutInLayer {
      const layer = new CutInLayer();
      layer.initialize();
      Object.assign(layer, { kind: 'text', text: 'ACCESS\n許可', ...fields });
      return layer;
    }

    function readBack(xml: string): CutInLayer {
      return serializer.parseXml(xml) as CutInLayer;
    }

    function forget(...layers: CutInLayer[]): void {
      for (const layer of layers) layer.destroy();
      store.clearDeleteHistory();
    }

    it('writes nothing of them for a layer nobody set them on, saved or sent, whatever kind of layer it is', () => {
      for (const kind of ['text', 'image', 'fill'] as const) {
        const layer = textLayer({ kind, letterMotion: 'pop' });

        expect(serializer.toXml(layer), kind).not.toContain('letterDetail');
        expect(Object.keys(layer.toContext().syncData['attributes'] as object), kind).not.toContain('letterDetail');
        forget(layer);
      }
    });

    it('goes through a save and a load, and the letters move as they did', () => {
      const layer = textLayer({ letterMotion: 'custom', letterStaggerMs: 80, letterDetail: DETAIL });
      const xml = serializer.toXml(layer);
      forget(layer);

      const read = readBack(xml);

      expect(xml).toContain('letterDetail="{&quot;order&quot;:&quot;center&quot;');
      expect(letterSpecOf(read)).toEqual(
        letterSpecOf({ letterMotion: 'custom', letterStaggerMs: 80, letterDurationMs: 0, letterDetail: DETAIL })
      );
      forget(read);
    });

    it('reads a layer saved before there were finer settings as it always was, and saves it back without them', () => {
      const read = readBack(
        '<cut-in-layer kind="text" text="ドン" letterMotion="slide" letterStaggerMs="0" letterDurationMs="0"></cut-in-layer>'
      );

      expect(letterSpecOf(read).detail).toEqual(LETTER_DETAIL_DEFAULTS);
      expect(letterSpecOf(read).motion).toBe('slide');
      expect(serializer.toXml(read)).not.toContain('letterDetail');
      forget(read);
    });

    it('keeps a setting and a field it does not know through a save and a load, as a version before it keeps these', () => {
      const read = readBack(
        '<cut-in-layer kind="text" text="ドン" letterMotion="ripple"' +
          ' letterDetail="{&quot;glyphs&quot;:&quot;runes&quot;,&quot;tilt&quot;:5}" letterGlyphSet="kana"></cut-in-layer>'
      );

      expect(letterSpecOf(read).motion).toBeNull();
      expect(letterSpecOf(read).detail.tilt).toBe(5);
      const written = serializer.toXml(read);
      expect(written).toContain('letterMotion="ripple"');
      expect(written).toContain('letterGlyphSet="kana"');
      expect(written).toContain('&quot;glyphs&quot;:&quot;runes&quot;');
      forget(read);
    });

    it('reads an empty, unreadable or out-of-range setting as its default, never as 0', () => {
      for (const written of ['', '{', '{&quot;fromY&quot;:&quot;&quot;}', '{&quot;fromY&quot;:-99}', '[]']) {
        const read = readBack(`<cut-in-layer kind="text" text="ドン" letterDetail="${written}"></cut-in-layer>`);

        expect(readLetterDetail(read.letterDetail).fromY, written).toBe(-3);
        forget(read);
      }
    });

    it('reads a layer from a seat of an older version, sent without them or with them empty, as it always was', () => {
      const layer = textLayer({ letterMotion: 'pop', letterDetail: DETAIL });
      const context = layer.toContext();
      const { letterDetail: _left, ...without } = context.syncData['attributes'] as Record<string, unknown>;

      for (const attributes of [without, { ...without, letterDetail: '' }, { ...without, letterDetail: null }]) {
        layer.apply({ ...layer.toContext(), syncData: { ...context.syncData, attributes } });
        expect(letterSpecOf(layer).detail).toEqual(LETTER_DETAIL_DEFAULTS);
      }
      forget(layer);
    });

    it('keeps them when a seat of an older version changes the words and sends the layer back', () => {
      const layer = textLayer({ letterMotion: 'custom', letterDetail: DETAIL });
      const wanted = letterSpecOf(layer);
      const context = layer.toContext();
      const attributes = { ...(context.syncData['attributes'] as Record<string, unknown>), text: '許可' };

      layer.apply({ ...context, syncData: { ...context.syncData, attributes } });

      expect(layer.text).toBe('許可');
      expect(letterSpecOf(layer)).toEqual(wanted);
      forget(layer);
    });
  });

  describe('data element round trip, within the limits of happy-dom', () => {
    it('writes and reads a data element back', () => {
      const original = DataElement.create('testName', 'testValue', { type: 'image' });
      const xml = serializer.toXml(original);

      original.destroy();
      store.clearDeleteHistory();

      const restored = serializer.parseXml(xml) as DataElement;
      expect(restored).toBeInstanceOf(DataElement);
      expect(restored.getAttribute('name')).toBe('testName');
      expect(restored.value).toBe('testValue');
      expect(restored.getAttribute('type')).toBe('image');
    });

    it('keeps nested data elements together', () => {
      const root = DataElement.create('root', '');
      const child1 = DataElement.create('name', '地形A');
      const child2 = DataElement.create('width', 5);
      root.appendChild(child1);
      root.appendChild(child2);

      const xml = serializer.toXml(root);
      root.destroy();
      store.clearDeleteHistory();

      const restored = serializer.parseXml(xml) as DataElement;
      expect(restored.children).toHaveLength(2);
      expect(restored.getFirstElementByName('name')?.value).toBe('地形A');
      expect(restored.getFirstElementByName('width')?.value).toBe('5');
    });

    it('keeps the role, type and metadata of a custom field', () => {
      const section = DataElement.create('能力', '', {
        [DataElementAttribute.ROLE]: DataElementRole.SECTION,
      });
      const selectField = DataElement.create('種族', '人間', {
        [DataElementAttribute.ROLE]: DataElementRole.FIELD,
        [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.SELECT,
        [DataElementAttribute.CHOICES]: '人間,エルフ,ドワーフ',
      });
      const numberField = DataElement.create('筋力', 24, {
        [DataElementAttribute.ROLE]: DataElementRole.FIELD,
        [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.NUMBER,
        [DataElementAttribute.UNIT]: '点',
        [DataElementAttribute.MIN]: '0',
        [DataElementAttribute.MAX]: '100',
      });
      section.appendChild(selectField);
      section.appendChild(numberField);

      const xml = serializer.toXml(section);
      section.destroy();
      store.clearDeleteHistory();

      const restored = serializer.parseXml(xml) as DataElement;
      const restoredSelect = restored.getFirstElementByName('種族');
      const restoredNumber = restored.getFirstElementByName('筋力');

      expect(restored.fieldRole).toBe(DataElementRole.SECTION);
      expect(restoredSelect?.fieldRole).toBe(DataElementRole.FIELD);
      expect(restoredSelect?.fieldType).toBe(DataElementFieldType.SELECT);
      expect(restoredSelect?.getAttribute(DataElementAttribute.CHOICES)).toBe('人間,エルフ,ドワーフ');
      expect(restoredNumber?.fieldType).toBe(DataElementFieldType.NUMBER);
      expect(restoredNumber?.getAttribute(DataElementAttribute.UNIT)).toBe('点');
      expect(restoredNumber?.getAttribute(DataElementAttribute.MIN)).toBe('0');
      expect(restoredNumber?.getAttribute(DataElementAttribute.MAX)).toBe('100');
    });
  });

  describe('a resource that keeps the number of its change back', () => {
    function hp(): DataElement {
      return DataElement.create('HP', 20, {
        type: DataElementType.NUMBER_RESOURCE,
        currentValue: 12,
        [DataElementAttribute.CHANGE_EFFECT]: 'true',
        [DataElementAttribute.CHANGE_SOUND]: 'true',
      });
    }

    it('adds one attribute to what an older version reads, and changes none of the others', () => {
      const element = hp();
      const without = serializer.toXml(element);
      element.setAttribute(DataElementAttribute.CHANGE_NUMBER_HIDDEN, 'true');
      const withSetting = serializer.toXml(element);
      element.destroy();

      expect(withSetting).not.toBe(without);
      expect(withSetting.replace(' cs-change-number-hidden="true"', '')).toBe(without);
    });

    it('reads back kept back from a save that has it, and floated from one before it, one left empty or one another version wrote', () => {
      const cases: [string | null, boolean][] = [
        [null, false],
        ['true', true],
        ['', false],
        ['yes', false],
        ['TRUE', false],
      ];
      for (const [value, hides] of cases) {
        const element = hp();
        if (value !== null) element.setAttribute(DataElementAttribute.CHANGE_NUMBER_HIDDEN, value);
        const xml = serializer.toXml(element);
        element.destroy();
        store.clearDeleteHistory();

        const restored = serializer.parseXml(xml) as DataElement;

        expect(hidesNumberOnChange(restored), String(value)).toBe(hides);
        expect(playsEffectOnChange(restored), String(value)).toBe(true);
        expect(Number(restored.currentValue), String(value)).toBe(12);
        restored.destroy();
        store.clearDeleteHistory();
      }
    });
  });

  describe('game character round trip', () => {
    it('writes the column settings of the detail card when saving a character', () => {
      const character = GameCharacter.create('カラム確認', 1, '');
      const section = character.detailDataElement!.getFirstElementByName('能力')!;
      section.setAttribute('cs-colspan', 'full');
      section.setAttribute(DataElementAttribute.POPUP, 'true');

      const xml = serializer.toXml(character);
      const sectionXml = serializer.toXml(section);

      expect(xml).toContain('cs-colspan="full"');
      expect(xml).toContain('cs-popup="true"');

      character.destroy();
      store.clearDeleteHistory();

      const restoredSection = serializer.parseXml(sectionXml) as DataElement;

      expect(restoredSection.getAttribute('cs-colspan')).toBe('full');
      expect(restoredSection.getAttribute(DataElementAttribute.POPUP)).toBe('true');
    });
  });

  describe('the effects on a piece’s picture', () => {
    const BURNING = 'color:tint/orange glow:orange motion:tremble';

    afterEach(() => {
      for (const piece of store.getObjects<GameCharacter>(GameCharacter)) piece.destroy();
      store.clearDeleteHistory();
    });

    function bare(identifier: string): GameCharacter {
      const piece = new GameCharacter(identifier);
      piece.initialize();
      return piece;
    }

    const sentAttributes = (piece: GameCharacter) =>
      piece.toContext().syncData['attributes'] as Record<string, unknown>;

    it('writes the field empty for a piece carrying none, saved or sent, as stealth is written', () => {
      const piece = bare('piece-bare');

      expect(piece.toAttributes()).toMatchObject({ pictureEffects: '', stealth: '' });
      expect(sentAttributes(piece)).toMatchObject({ pictureEffects: '', stealth: '' });
      expect(serializer.toXml(piece)).toContain('pictureEffects=""');
    });

    it('goes through a save and a load, and the piece shows what it showed', () => {
      const piece = bare('piece-burning');
      piece.pictureEffects = BURNING;
      const xml = serializer.toXml(piece);

      const read = serializer.parseXml(`<character pictureEffects="${BURNING}"></character>`) as GameCharacter;

      expect(xml).toContain(`pictureEffects="${BURNING}"`);
      expect(read.pictureEffects).toBe(BURNING);
      expect(pictureEffectPresetOf(read.pictureEffects)).toBe('burning');
    });

    it('reads a piece saved before there were effects as carrying none, and writes it back empty', () => {
      const old = serializer.parseXml('<character isNpc="true"></character>') as GameCharacter;

      expect(old.pictureEffects).toBe('');
      expect(readPictureEffects(old.pictureEffects)).toEqual([]);
      expect(serializer.toXml(old)).toContain('pictureEffects=""');
    });

    it('changes nothing else of what is saved of a piece', () => {
      const piece = bare('piece-older');
      const without = serializer.toXml(piece);
      piece.pictureEffects = BURNING;

      expect(serializer.toXml(piece).replace(`pictureEffects="${BURNING}"`, 'pictureEffects=""')).toBe(without);
    });

    it('is kept through a save and a load by a version that does not know it, as this one keeps a field it does not know', () => {
      const read = serializer.parseXml(
        `<character pictureEffects="${BURNING} aura:spin" laterField="kept"></character>`
      ) as GameCharacter;
      const written = serializer.toXml(read);

      expect(written).toContain('laterField="kept"');
      expect(written).toContain(`pictureEffects="${BURNING} aura:spin"`);
      expect(readPictureEffects(read.pictureEffects)).toEqual(readPictureEffects(BURNING));
    });

    it('reads a piece from a peer of an older version, sent without the field, as carrying none', () => {
      const piece = bare('piece-sent');
      piece.pictureEffects = BURNING;
      const { pictureEffects: _left, ...without } = sentAttributes(piece);

      piece.apply({ ...piece.toContext(), syncData: { ...piece.toContext().syncData, attributes: without } });

      expect(piece.pictureEffects).toBe('');
      expect(readPictureEffects(piece.pictureEffects)).toEqual([]);
    });

    it('keeps them when a peer of an older version turns the piece and sends it back', () => {
      const piece = bare('piece-turned');
      piece.pictureEffects = BURNING;
      const context = piece.toContext();
      const attributes = { ...(context.syncData['attributes'] as Record<string, unknown>), rotate: 90 };

      piece.apply({ ...context, syncData: { ...context.syncData, attributes } });

      expect(piece.rotate).toBe(90);
      expect(piece.pictureEffects).toBe(BURNING);
    });
  });

  describe('the voice bound to a piece in the voice call', () => {
    const GIANT_ECHO = 'p-9 b3 r0 nnone shall e40 d250';

    afterEach(() => {
      for (const piece of store.getObjects<GameCharacter>(GameCharacter)) piece.destroy();
      store.clearDeleteHistory();
    });

    function bare(identifier: string): GameCharacter {
      const piece = new GameCharacter(identifier);
      piece.initialize();
      return piece;
    }

    const sentAttributes = (piece: GameCharacter) =>
      piece.toContext().syncData['attributes'] as Record<string, unknown>;

    it('writes the field empty for a piece with no voice bound, saved or sent, as stealth is written', () => {
      const piece = bare('voice-bare');

      expect(sentAttributes(piece)).toMatchObject({ voiceEffect: '' });
      expect(serializer.toXml(piece)).toContain('voiceEffect=""');
      expect(readBoundVoice(piece.voiceEffect)).toBeNull();
    });

    it('goes through a save and a load, the voice as it is bound by its name', () => {
      const piece = bare('voice-giant');
      piece.voiceEffect = GIANT_ECHO;
      const plain = bare('voice-plain');
      plain.voiceEffect = writeBoundVoice(PLAIN_VOICE);

      const read = serializer.parseXml(`<character voiceEffect="${GIANT_ECHO}"></character>`) as GameCharacter;
      const readPlain = serializer.parseXml('<character voiceEffect="plain"></character>') as GameCharacter;

      expect(serializer.toXml(piece)).toContain(`voiceEffect="${GIANT_ECHO}"`);
      expect(serializer.toXml(plain)).toContain('voiceEffect="plain"');
      expect(readBoundVoice(read.voiceEffect)).toMatchObject({ pitch: -9, body: 3, space: 'hall', echo: 40 });
      expect(readBoundVoice(readPlain.voiceEffect)).toEqual(PLAIN_VOICE);
    });

    it('reads a piece saved before there were voices as having none bound, and writes it back empty', () => {
      const old = serializer.parseXml('<character isNpc="true"></character>') as GameCharacter;

      expect(old.voiceEffect).toBe('');
      expect(readBoundVoice(old.voiceEffect)).toBeNull();
      expect(serializer.toXml(old)).toContain('voiceEffect=""');
    });

    it('reads a piece from a peer of an older version, sent without the field, as having none bound', () => {
      const piece = bare('voice-sent');
      piece.voiceEffect = 'robot';
      const { voiceEffect: _left, ...without } = sentAttributes(piece);

      piece.apply({ ...piece.toContext(), syncData: { ...piece.toContext().syncData, attributes: without } });

      expect(readBoundVoice(piece.voiceEffect)).toBeNull();
    });

    it('reads what a later version writes as far as this one knows it', () => {
      const read = serializer.parseXml('<character voiceEffect="p4 x9 nphone"></character>') as GameCharacter;

      expect(serializer.toXml(read)).toContain('voiceEffect="p4 x9 nphone"');
      expect(readBoundVoice(read.voiceEffect)).toMatchObject({ pitch: 4, band: 'phone', robot: 0 });
    });
  });

  describe('the effects a line of chat keeps a copy of', () => {
    const BURNING = 'color:tint/orange glow:orange motion:tremble';
    const made: ChatMessage[] = [];

    afterEach(() => {
      for (const message of made.splice(0)) message.destroy();
      store.clearDeleteHistory();
    });

    function line(effects?: string): ChatMessage {
      const message = new ChatMessage();
      message.initialize();
      message.value = '燃えろ';
      if (effects !== undefined) message.pictureEffects = effects;
      made.push(message);
      return message;
    }

    function read(xml: string): ChatMessage {
      const message = serializer.parseXml(xml) as ChatMessage;
      made.push(message);
      return message;
    }

    const sentAttributes = (message: ChatMessage) =>
      message.toContext().syncData['attributes'] as Record<string, unknown>;

    it('writes nothing of them on a line that kept none, saved or sent', () => {
      const plain = line();

      expect(Object.hasOwn(plain.toAttributes(), 'pictureEffects')).toBe(false);
      expect(Object.hasOwn(sentAttributes(plain), 'pictureEffects')).toBe(false);
      expect(serializer.toXml(plain)).not.toContain('pictureEffects');
    });

    it('goes through a save and a load with the line, which shows what it showed', () => {
      const said = line(BURNING);
      const xml = serializer.toXml(said);
      said.destroy();
      store.clearDeleteHistory();

      const back = read(xml);

      expect(xml).toContain(`pictureEffects="${BURNING}"`);
      expect(back.pictureEffects).toBe(BURNING);
      expect(pictureEffectPresetOf(back.pictureEffects)).toBe('burning');
    });

    it('is written with its line where the tab saves its lines, and only there', () => {
      const tab = ChatTabList.instance.addChatTab('効果の写し');
      try {
        tab.addMessage({ from: 'gm', name: 'ヒロ', text: '燃えろ', timestamp: 1000, pictureEffects: BURNING });
        tab.addMessage({ from: 'gm', name: 'ヒロ', text: 'まだだ', timestamp: 1001 });

        const saved = tab.innerXml();

        expect(saved.match(/pictureEffects="[^"]*"/g)).toEqual([`pictureEffects="${BURNING}"`]);
      } finally {
        tab.destroy();
      }
    });

    it('reads a line saved before there were copies as keeping none, and saves it back without them', () => {
      const old = read('<chat name="ヒロ" imageIdentifier="hero-face" sendFrom="hero">燃えろ</chat>');

      expect(old.pictureEffects ?? '').toBe('');
      expect(readPictureEffects(old.pictureEffects)).toEqual([]);
      expect(serializer.toXml(old)).not.toContain('pictureEffects');
    });

    it('is kept through a save and a load by a version that does not know it, as this one keeps a field it does not know', () => {
      const back = read(`<chat pictureEffects="${BURNING} aura:spin" laterField="kept">燃えろ</chat>`);
      const written = serializer.toXml(back);

      expect(written).toContain('laterField="kept"');
      expect(written).toContain(`pictureEffects="${BURNING} aura:spin"`);
      expect(readPictureEffects(back.pictureEffects)).toEqual(readPictureEffects(BURNING));
    });

    it('reads a line from a peer of an older version, sent without the copy, as keeping none', () => {
      const sent = line(BURNING);
      const { pictureEffects: _left, ...without } = sentAttributes(sent);

      sent.apply({ ...sent.toContext(), syncData: { ...sent.toContext().syncData, attributes: without } });

      expect(sent.pictureEffects ?? '').toBe('');
      expect(readPictureEffects(sent.pictureEffects)).toEqual([]);
    });
  });

  describe('the looks the states of the room show on pictures', () => {
    const POISON_LINE = '毒 color:green rounds:3 look:blink:flash/green effect:毎ラウンド HP-2';
    const poison = () => ({
      ...withRounds({ ...newStatusAilment('毒'), color: 'green', effect: '毎ラウンド HP-2' }, 3),
      look: 'blink:flash/green',
    });

    afterEach(() => {
      StatusAilmentCatalog.instance.ailments = [];
      StatusAilmentCatalog.instance.showsLooksOnPictures = false;
      for (const piece of store.getObjects<GameCharacter>(GameCharacter)) piece.destroy();
      store.clearDeleteHistory();
    });

    const loadedAs = (xml: string) =>
      serializer.parseXml(xml.replace('identifier="StatusAilmentCatalog"', 'identifier="LoadedCatalog"'));

    it('go through a save and a load of the room, and so does whether the pictures show them', () => {
      StatusAilmentCatalog.instance.ailments = [poison()];
      StatusAilmentCatalog.instance.showsLooksOnPictures = true;
      const xml = serializer.toXml(StatusAilmentCatalog.instance);
      StatusAilmentCatalog.instance.ailments = [];
      StatusAilmentCatalog.instance.showsLooksOnPictures = false;

      loadedAs(xml);

      expect(xml).toContain('pictureLook="true"');
      expect(xml).toContain(POISON_LINE);
      expect(StatusAilmentCatalog.instance.showsLooksOnPictures).toBe(true);
      expect(StatusAilmentCatalog.instance.ailments).toEqual([poison()]);
    });

    it('read a room saved before there were any as showing none, and write it back without them (route 1)', () => {
      StatusAilmentCatalog.instance.showsLooksOnPictures = true;

      serializer.parseXml(
        '<status-ailment-catalog identifier="LoadedCatalog">毒 color:green rounds:3 effect:毎ラウンド HP-2</status-ailment-catalog>'
      );
      const written = serializer.toXml(StatusAilmentCatalog.instance);

      expect(StatusAilmentCatalog.instance.showsLooksOnPictures).toBe(false);
      expect(StatusAilmentCatalog.instance.ailments[0]).not.toHaveProperty('look');
      expect(written).not.toContain('look:');
      expect(written).not.toContain('pictureLook="true"');
    });

    it('are saved in the text of the list as a word of their own, which a version that does not know them reads past (route 2)', () => {
      StatusAilmentCatalog.instance.ailments = [poison()];
      const xml = serializer.toXml(StatusAilmentCatalog.instance);
      const { look: _look, ...lookless } = poison();

      expect(xml).toContain(POISON_LINE);
      expect(decodeStatusAilment(POISON_LINE.replace('look:', 'unheard:'))).toEqual(lookless);
    });

    it('keep whether the pictures show them when a peer of an older version sends the list back, and lose a look it writes anew (route 3)', () => {
      const room = StatusAilmentCatalog.instance;
      room.ailments = [poison()];
      room.showsLooksOnPictures = true;
      const context = room.toContext();
      const olderLine = '毒 color:red rounds:3 effect:毎ラウンド HP-2';

      room.apply({ ...context, syncData: { ...context.syncData, value: olderLine } });

      expect(room.showsLooksOnPictures).toBe(true);
      expect(room.ailments[0]).not.toHaveProperty('look');
    });

    it('are not written on a piece wearing a state, which keeps only the effects laid on it by hand', () => {
      StatusAilmentCatalog.instance.ailments = [poison()];
      StatusAilmentCatalog.instance.showsLooksOnPictures = true;
      const piece = GameCharacter.create('毒を受けた', 1, '');
      plantStatusAilment(piece, poison());
      piece.pictureEffects = 'glow:white';

      expect(pictureLookOf(piece)).toBe('glow:white blink:flash/green');
      expect(piece.toAttributes()).toMatchObject({ pictureEffects: 'glow:white' });
    });
  });

  describe("the moment a buff's effect moves at", () => {
    const nobody = { identifier: '', name: '' };
    const owner = { identifier: 'owner', name: '持ち主' };
    let status: StatusAccessor;

    beforeEach(() => {
      const detail = DataElement.create('detail', '');
      detail.appendChild(DataElement.create('HP', 200, { type: 'numberResource', currentValue: '10' }));
      status = new StatusAccessor(detail, () => owner.name);
    });

    /** A buff laid by a command on a sheet of its own, as the row that is saved. */
    function laid(command: string): DataElement {
      const character = GameCharacter.create('再生する者', 1, '');
      applyBuffEdit({ command, object: character, targeted: false }, character);
      return character.buffs.list()[0];
    }

    /** The row read back from its xml, in buffs counted against the sheet above. */
    function loaded(xml: string): { row: DataElement; buffs: BuffManager } {
      const row = serializer.parseXml(xml) as DataElement;
      const root = DataElement.create('バフ', '');
      const container = DataElement.create('バフ/デバフ', '');
      root.appendChild(container);
      container.appendChild(row);
      return {
        row,
        buffs: new BuffManager(
          root,
          () => owner,
          () => status
        ),
      };
    }

    const hp = () => status.getValue('HP', 'now');

    it('goes through a save and a load, and the buff moves at it as before', () => {
      const xml = serializer.toXml(laid('&!再生/:HP/+/0~+3/none/発生:手番開始'));
      expect(xml).toContain('cs-buff-effect-timing="turnStart"');

      const { row, buffs } = loaded(xml);

      expect(buffEffectTimingOf(row)).toBe('turnStart');
      expect(buffTimingOf(row)).toBe('none');
      buffs.expireAt('roundEnd', nobody);
      expect(hp()).toBe(10);
      buffs.expireAt('turnStart', owner);
      expect(hp()).toBe(13);
    });

    it('reads a buff that never runs out, saved before there was such a moment, as moving at the end of the round', () => {
      const xml = serializer.toXml(laid('&!再生/:HP/+/0~+3/none'));
      expect(xml).not.toContain('cs-buff-effect-timing');

      const { row, buffs } = loaded(xml);

      expect(buffEffectTimingOf(row)).toBeNull();
      buffs.expireAt('turnStart', owner);
      expect(hp()).toBe(10);
      buffs.expireAt('roundEnd', nobody);
      expect(hp()).toBe(13);
      expect(row.value).toBe('3');
    });

    it('leaves a buff that never runs out and moves nothing at every count as it always was', () => {
      const xml = serializer.toXml(laid('&!加護/HP/+/2/none'));
      expect(xml).not.toContain('cs-buff-effect-timing');

      const { buffs } = loaded(xml);
      buffs.expireAt('roundEnd', nobody);
      buffs.expireAt('turnStart', owner);
      buffs.expireAt('turnEnd', owner);

      expect(hp()).toBe(10);
    });

    it('reads a missing, an empty and an unknown moment as none, so the buff moves as it is counted down', () => {
      const saved = serializer.toXml(laid('&!毒/:HP/+/0~-1/3/手番開始'));
      const written = (value: string) =>
        saved.replace('cs-buff-timing=', `cs-buff-effect-timing="${value}" cs-buff-timing=`);

      for (const xml of [saved, written(''), written('someday'), written('none')]) {
        status.setValue('HP', 'now', 10);
        const { row, buffs } = loaded(xml);

        expect(buffEffectTimingOf(row)).toBeNull();
        buffs.expireAt('roundEnd', nobody);
        buffs.expireAt('turnEnd', owner);
        expect(hp()).toBe(10);
        buffs.expireAt('turnStart', owner);
        expect(hp()).toBe(9);
      }
    });

    it('adds one attribute to what an older version reads, and changes none of the others', () => {
      const row = laid('&!再生/:HP/+/0~+3/3/手番開始/@術者/発生:手番終了');
      const withMoment = serializer.toXml(row);
      writeBuffEffectTiming(row, '');
      const without = serializer.toXml(row);

      expect(withMoment).not.toBe(without);
      expect(withMoment.replace(' cs-buff-effect-timing="turnEnd"', '')).toBe(without);
      expect(without).toContain('cs-buff-timing="turnStart"');
      expect(without).toContain('cs-buff-trigger="術者"');
      expect(without).toContain('cs-buff-mod-kept-step="3"');
    });
  });

  describe('whether a buff is a buff or a debuff', () => {
    const poison = newStatusAilment('毒');

    afterEach(() => {
      StatusAilmentCatalog.instance.ailments = [];
      store.clearDeleteHistory();
    });

    /**
     * The buffs the commands lay on a piece, as the element that holds them is saved. The piece is
     * written and read by its buff element, the part of it this is about, since happy-dom reads no
     * attribute with a dot in its name, which a whole piece carries.
     */
    function saved(...commands: string[]): string {
      const character = GameCharacter.create('区分の確認', 1, '');
      for (const command of commands) applyBuffEdit({ command, object: character, targeted: false }, character);
      const xml = serializer.toXml(character.buffDataElement!);
      character.destroy();
      store.clearDeleteHistory();
      return xml;
    }

    /** The buff rows read back from the xml, with the element they came in. */
    function loaded(xml: string): { root: DataElement; rows: DataElement[] } {
      const root = serializer.parseXml(xml) as DataElement;
      return { root, rows: new BuffManager(root).list() };
    }

    const kindsOf = (rows: readonly DataElement[]) =>
      rows.map((row) => [row.name, buffKindOf(row, StatusAilmentCatalog.instance.ailments)]);

    it('goes through a save and a load of a single piece with the mark it was given', () => {
      const xml = saved('&毒霧/命中-2/3/デバフ', '&猛攻撃/攻撃+2/3', '&祝福/回避+1/3/バフ');
      expect(xml).toContain('cs-buff-kind="debuff"');
      expect(xml).toContain('cs-buff-kind="buff"');

      const { root, rows } = loaded(xml);

      expect(rows.map((row) => [row.name, buffKindMarkOf(row)])).toEqual([
        ['毒霧', 'debuff'],
        ['猛攻撃', null],
        ['祝福', 'buff'],
      ]);
      expect(serializer.toXml(root)).toBe(xml);
    });

    it('reads a piece saved before there was a mark by the room’s list of states alone, and writes it back as it was', () => {
      const xml = saved('&毒/毎R2点/3', '&猛攻撃/攻撃+2/3');
      expect(xml).not.toContain('cs-buff-kind');
      StatusAilmentCatalog.instance.ailments = [poison];

      const { root, rows } = loaded(xml);

      expect(kindsOf(rows)).toEqual([
        ['毒', 'debuff'],
        ['猛攻撃', 'buff'],
      ]);
      expect(serializer.toXml(root)).toBe(xml);
    });

    it('takes a piece brought into another room by its marks, not by that room’s list of states', () => {
      StatusAilmentCatalog.instance.ailments = [poison];
      const xml = saved('&毒', '&毒霧/命中-2/3/バフ');
      StatusAilmentCatalog.instance.ailments = [newStatusAilment('毒霧')];

      expect(kindsOf(loaded(xml).rows)).toEqual([
        ['毒', 'debuff'],
        ['毒霧', 'buff'],
      ]);
    });

    it('reads an empty mark and one it does not know as no mark', () => {
      const xml = saved('&毒霧/命中-2/3/デバフ', '&毒/毎R2点/3/デバフ');
      StatusAilmentCatalog.instance.ailments = [poison];

      for (const mark of ['', 'curse']) {
        const { rows } = loaded(xml.replaceAll('cs-buff-kind="debuff"', `cs-buff-kind="${mark}"`));

        expect(kindsOf(rows)).toEqual([
          ['毒霧', 'buff'],
          ['毒', 'debuff'],
        ]);
      }
    });

    it('adds one attribute to what an older version reads, and changes none of the others', () => {
      const { rows } = loaded(saved('&毒霧/命中-2/3/red/☠/手番開始/デバフ'));
      const marked = serializer.toXml(rows[0]);
      rows[0].removeAttribute(DataElementAttribute.BUFF_KIND);

      expect(marked.replace(' cs-buff-kind="debuff"', '')).toBe(serializer.toXml(rows[0]));
      expect(marked).toContain('cs-buff-icon="☠"');
    });
  });

  describe('the defaults the items of a sheet go back to', () => {
    const DEFAULT_ATTRIBUTES = [
      DataElementAttribute.DEFAULT,
      DataElementAttribute.DEFAULT_MAX,
      DataElementAttribute.DEFAULT_MAX_CORRECTION,
      DataElementAttribute.DEFAULT_MIN_CORRECTION,
    ];
    let made: GameCharacter[] = [];

    afterEach(() => {
      for (const piece of made) piece.destroy();
      made = [];
      store.clearDeleteHistory();
    });

    /** A piece whose sheet holds a resource, two numbers and a checkbox, none with a default. */
    function piece(name = '既定値の確認'): GameCharacter {
      const character = GameCharacter.create(name, 1, '');
      for (const child of [...character.detailDataElement!.children]) child.destroy();
      const section = DataElement.create('能力', '');
      character.detailDataElement!.appendChild(section);
      section.appendChild(
        DataElement.create('HP', 20, {
          type: DataElementType.NUMBER_RESOURCE,
          currentValue: 20,
          [DataElementAttribute.MAX_BASE]: '20',
        })
      );
      const number = () => ({ [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.NUMBER });
      section.appendChild(DataElement.create('命中', 3, number()));
      section.appendChild(DataElement.create('回避', 0, number()));
      section.appendChild(
        DataElement.create('転倒', 0, {
          type: DataElementType.CHECK,
          [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.CHECK,
        })
      );
      made.push(character);
      return character;
    }

    const item = (character: GameCharacter, name: string) => character.detailDataElement!.getFirstElementByName(name)!;

    /**
     * The sheet of a piece as it is saved. The piece is written and read by its sheet, the part of it
     * this is about, since happy-dom reads no attribute with a dot in its name, which a whole piece
     * carries.
     */
    const saved = (character: GameCharacter) => serializer.toXml(character.detailDataElement!);

    /** A piece holding the sheet read back from the xml. */
    function loaded(xml: string): GameCharacter {
      const character = piece('読み込んだコマ');
      for (const child of [...character.detailDataElement!.children]) child.destroy();
      store.clearDeleteHistory();
      const root = serializer.parseXml(xml) as DataElement;
      for (const child of [...root.children]) character.detailDataElement!.appendChild(child);
      return character;
    }

    const held = (character: GameCharacter) =>
      ['命中', '回避', '転倒']
        .map((name) => `${item(character, name).value}`)
        .concat(`${item(character, 'HP').currentValue}`);

    it('gives a piece made in a new room none of them, and a putting back nothing to change', () => {
      const fresh = GameCharacter.create('新しいコマ', 1, '');
      made.push(fresh);
      const xml = serializer.toXml(fresh.rootDataElement!);

      expect(xml).not.toContain('cs-default');
      expect(countDefaults(fresh)).toBe(0);
      expect(resetToDefaults(fresh).flatMap((reset) => reset.changes)).toEqual([]);
      expect(serializer.toXml(fresh.rootDataElement!)).toBe(xml);
    });

    it('reads a piece saved before there were defaults with none, puts nothing back, and writes it as it was', () => {
      const old = piece();
      item(old, '命中').value = 9;
      const xml = saved(old);
      expect(xml).not.toContain('cs-default');

      const read = loaded(xml);

      expect(countDefaults(read)).toBe(0);
      expect(resetToDefaults(read).flatMap((reset) => reset.changes)).toEqual([]);
      expect(held(read)).toEqual(['9', '0', '0', '20']);
      expect(saved(read)).toBe(xml);
    });

    it('goes through a save and a load with every default it was given, and puts the same values back', () => {
      const before = piece();
      item(before, 'HP').setAttribute(DataElementAttribute.MAX_CORRECTION, '5');
      captureDefaults(before);
      item(before, 'HP').currentValue = 4;
      item(before, '命中').value = 7;
      item(before, '回避').value = 2;
      item(before, '転倒').value = 1;
      const xml = saved(before);
      for (const attribute of DEFAULT_ATTRIBUTES) expect(xml).toContain(`${attribute}="`);

      const read = loaded(xml);

      for (const name of ['HP', '命中', '回避', '転倒']) {
        for (const attribute of DEFAULT_ATTRIBUTES) {
          expect(item(read, name).getAttribute(attribute), `${name} ${attribute}`).toBe(
            item(before, name).getAttribute(attribute)
          );
        }
      }
      expect(saved(read)).toBe(xml);
      resetToDefaults(read);
      expect(held(read)).toEqual(['3', '0', '0', '20']);
    });

    it('keeps a default of 0 apart from no default through a save and a load', () => {
      const before = piece();
      writeDefault(item(before, '回避'), 'now', 0);
      item(before, '回避').value = 6;
      item(before, '命中').value = 6;
      const xml = saved(before);
      expect(xml).toContain('cs-default="0"');

      const read = loaded(xml);

      expect(readDefault(item(read, '回避'), 'now')).toBe(0);
      expect(readDefault(item(read, '命中'), 'now')).toBeNull();
      resetToDefaults(read);
      expect(held(read)).toEqual(['6', '0', '0', '20']);
    });

    it('reads an empty default and one that is no number as none, never as 0', () => {
      const before = piece();
      writeDefault(item(before, '命中'), 'now', 1);
      item(before, '命中').value = 6;
      const xml = saved(before);

      for (const written of ['', ' ', 'abc']) {
        const read = loaded(xml.replace('cs-default="1"', `cs-default="${written}"`));

        expect(readDefault(item(read, '命中'), 'now'), `"${written}"`).toBeNull();
        expect(resetToDefaults(read).flatMap((reset) => reset.changes)).toEqual([]);
        expect(`${item(read, '命中').value}`).toBe('6');
      }
    });

    it('carries the defaults with a single piece written out and brought into another room', () => {
      const before = piece();
      captureDefaults(before);
      const whole = serializer.toXml(before);
      for (const attribute of DEFAULT_ATTRIBUTES) expect(whole).toContain(`${attribute}="`);
      const xml = saved(before);

      const read = loaded(xml);
      item(read, '命中').value = 8;
      resetToDefaults(read);

      expect(`${item(read, '命中').value}`).toBe('3');
      expect(countDefaults(read)).toBe(countDefaults(before));
    });

    it('adds its attributes to what an older version reads, and changes none of the others', () => {
      const before = piece();
      const plain = saved(before);
      captureDefaults(before);
      const marked = saved(before);

      expect(marked.replace(/ cs-default(?:-max|-max-correction|-min-correction)?="[^"]*"/g, '')).toBe(plain);
      clearDefaults(before);
      expect(saved(before)).toBe(plain);
    });

    describe('a sheet kept in lines of text, as one made before numbers had a kind of their own', () => {
      /** A piece whose sheet holds lines of text alone: two numbers, a line of prose and an empty one. */
      function classic(): GameCharacter {
        const character = piece('従来形式のコマ');
        const section = character.detailDataElement!.children[0];
        for (const child of [...section.children]) child.destroy();
        store.clearDeleteHistory();
        section.appendChild(DataElement.create('命中', '3'));
        section.appendChild(DataElement.create('回避', '0'));
        section.appendChild(DataElement.create('種族', '人間'));
        section.appendChild(DataElement.create('備考', ''));
        return character;
      }

      const lines = (character: GameCharacter) =>
        ['命中', '回避', '種族', '備考'].map((name) => `${item(character, name).value}`);

      it('reads one saved before there were defaults with none, and puts nothing back', () => {
        const old = classic();
        const xml = saved(old);
        expect(xml).not.toContain('cs-default');

        const read = loaded(xml);

        expect(countDefaults(read)).toBe(0);
        expect(resetToDefaults(read).flatMap((reset) => reset.changes)).toEqual([]);
        expect(lines(read)).toEqual(['3', '0', '人間', '']);
        expect(saved(read)).toBe(xml);
      });

      it('marks the lines holding a number alone, a 0 among them, and carries them through a save and a load', () => {
        const before = classic();
        expect(captureDefaults(before)).toBe(2);
        const xml = saved(before);
        expect(xml.match(/cs-default="/g)).toHaveLength(2);

        const read = loaded(xml);
        item(read, '命中').value = '7';
        item(read, '回避').value = '強化中';
        item(read, '種族').value = '獣人';
        item(read, '備考').value = '5';

        expect(readDefault(item(read, '回避'), 'now')).toBe(0);
        expect(readDefault(item(read, '種族'), 'now')).toBeNull();
        expect(readDefault(item(read, '備考'), 'now')).toBeNull();
        resetToDefaults(read);
        expect(lines(read)).toEqual(['3', '0', '獣人', '5']);
      });

      it('reads an empty default on a line and one that is no number as none, never as 0', () => {
        const before = classic();
        writeDefault(item(before, '命中'), 'now', 1);
        item(before, '命中').value = '6';
        const xml = saved(before);

        for (const written of ['', ' ', 'abc']) {
          const read = loaded(xml.replace('cs-default="1"', `cs-default="${written}"`));

          expect(readDefault(item(read, '命中'), 'now'), `"${written}"`).toBeNull();
          expect(resetToDefaults(read).flatMap((reset) => reset.changes)).toEqual([]);
          expect(`${item(read, '命中').value}`).toBe('6');
        }
      });

      it('adds only its attribute to what an older version reads of the lines', () => {
        const before = classic();
        const plain = saved(before);
        captureDefaults(before);

        expect(saved(before).replace(/ cs-default="[^"]*"/g, '')).toBe(plain);
        clearDefaults(before);
        expect(saved(before)).toBe(plain);
      });
    });
  });

  describe('hotbar round trip', () => {
    function hotbarFor(userId: string): Hotbar {
      const hotbar = new Hotbar(`Hotbar_${userId}`);
      hotbar.ownerUserId = userId;
      hotbar.initialize();
      return hotbar;
    }

    it('registers the hotbar and its slots with the object factory', () => {
      expect(ObjectFactory.instance.create('hotbar')).toBeInstanceOf(Hotbar);
      expect(ObjectFactory.instance.create('hotbar-slot')).toBeInstanceOf(HotbarSlot);
    });

    it('writes a slot down with where it sits and who it acts as', () => {
      const character = GameCharacter.create('ホットバー確認', 1, '');
      const hotbar = hotbarFor('reader');
      const draft = emptyHotbarSlotDraft('chat');
      draft.value = '2d6+3 攻撃';
      draft.label = '全力攻撃';
      draft.characterIdentifier = character.identifier;
      hotbar.put(1, 4, draft);

      const xml = serializer.toXml(hotbar);

      expect(xml).toContain('ownerUserId="reader"');
      expect(xml).toContain('page="1"');
      expect(xml).toContain('slotIndex="4"');
      expect(xml).toContain('label="全力攻撃"');
      expect(xml).toContain(`characterIdentifier="${character.identifier}"`);
      expect(xml).toContain('2d6+3 攻撃');

      character.destroy();
      store.clearDeleteHistory();
    });

    it('reads a slot back with its place as numbers', () => {
      const hotbar = hotbarFor('reader');
      const draft = emptyHotbarSlotDraft('effect');
      draft.value = '爆炎';
      hotbar.put(2, 9, draft);
      const slotXml = serializer.toXml(hotbar.slotAt(2, 9)!);

      hotbar.destroy();
      store.clearDeleteHistory();

      const restored = serializer.parseXml(slotXml) as HotbarSlot;

      expect(restored.pageNo).toBe(2);
      expect(restored.slotNo).toBe(9);
      expect(restored.slotKind).toBe('effect');
      expect(restored.argument).toBe('爆炎');
    });

    it('reads a slot whose place was never written as the first one', () => {
      const slot = new HotbarSlot();
      slot.initialize();

      expect(slot.pageNo).toBe(0);
      expect(slot.slotNo).toBe(0);
      expect(slot.slotKind).toBe('chat');
      expect(slot.characterIdentifier).toBe('');
    });
  });

  describe('chat tab list discards the tabs it replaces', () => {
    // the DOMParser in happy-dom cannot handle dotted attribute names such as imageIdentifier.0, so a test
    // cannot go through the toXml output of ChatTab.
    // Instead it builds the smallest xml that carries no dotted attribute and hands it to
    // serializer.parseXml to exercise ChatTabList.parseInnerXml.
    // Given an Element, parseXml bypasses the DOMParser, so the child <chat-tab> elements
    // reach parseXml directly as Elements.

    it('discards both starting tabs', () => {
      const instance = ChatTabList.instance;
      instance.addChatTab('Tab1');
      instance.addChatTab('Tab2');
      expect(instance.chatTabs).toHaveLength(2);

      const reloadCheck = new ReloadCheck('ReloadCheck');
      reloadCheck.initialize();
      reloadCheck.reloadCheckStart(false);

      // the smallest xml with no dotted attribute
      const xml = '<chat-tab-list><chat-tab name="NewOnly"></chat-tab></chat-tab-list>';
      serializer.parseXml(xml);

      // A loaded room always gains a system tab; only the conversation tabs are counted.
      expect(instance.spokenChatTabs).toHaveLength(1);
      expect(instance.spokenChatTabs[0].name).toBe('NewOnly');
      expect(instance.chatTabs.some((tab) => tab.isSystemTab)).toBe(true);
    });

    it('discards all three starting tabs', () => {
      const instance = ChatTabList.instance;
      instance.addChatTab('A');
      instance.addChatTab('B');
      instance.addChatTab('C');
      expect(instance.chatTabs).toHaveLength(3);

      const reloadCheck = new ReloadCheck('ReloadCheck');
      reloadCheck.initialize();
      reloadCheck.reloadCheckStart(false);

      const xml = '<chat-tab-list></chat-tab-list>';
      serializer.parseXml(xml);

      expect(instance.spokenChatTabs).toHaveLength(0);
      expect(instance.chatTabs.some((tab) => tab.isSystemTab)).toBe(true);
    });

    it('discards the existing tabs and adds the new ones', () => {
      const instance = ChatTabList.instance;
      instance.addChatTab('Old1');
      instance.addChatTab('Old2');
      expect(instance.chatTabs).toHaveLength(2);

      const reloadCheck = new ReloadCheck('ReloadCheck');
      reloadCheck.initialize();
      reloadCheck.reloadCheckStart(false);

      const xml = [
        '<chat-tab-list>',
        '  <chat-tab name="New1"></chat-tab>',
        '  <chat-tab name="New2"></chat-tab>',
        '  <chat-tab name="New3"></chat-tab>',
        '</chat-tab-list>',
      ].join('');
      serializer.parseXml(xml);

      const names = instance.spokenChatTabs.map((t) => t.name);
      expect(names).not.toContain('Old1');
      expect(names).not.toContain('Old2');
      expect(instance.spokenChatTabs).toHaveLength(3);
      expect(names).toContain('New1');
      expect(names).toContain('New2');
      expect(names).toContain('New3');
    });
  });

  describe('a room saved with a legacy scratch mask', () => {
    beforeEach(async () => {
      TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
      const passes = vi.spyOn(LegacyScratchMaskMigrationService.prototype, 'migrate');
      TestBed.inject(LegacyScratchMaskMigrationService);
      await waitFor(() => passes.mock.calls.length > 0, { description: 'the pass made on starting' });
    });

    afterEach(() => {
      vi.restoreAllMocks();
      ImageStorage.instance.images.forEach((image) => ImageStorage.instance.delete(image.identifier));
    });

    function savedLegacyContent(name: string, width: number, height: number): string {
      return [
        '<data name="table-scratch-mask">',
        '<data name="image"><data type="image" name="imageIdentifier"></data></data>',
        '<data name="common">',
        `<data name="name">${name}</data><data name="width">${width}</data><data name="height">${height}</data>`,
        '</data>',
        '<data name="detail"></data>',
        '</data>',
      ].join('');
    }

    it('loads it as a regular mask on the table it was saved on, in the colour it carries by default', async () => {
      const reloadCheck = new ReloadCheck('ReloadCheck');
      reloadCheck.initialize();
      reloadCheck.reloadCheckStart(false);

      serializer.parseXml(
        `<${Room.aliasName}><game-table name="古い卓"><table-scratch-mask color="#336699">` +
          `${savedLegacyContent('古いマスク', 4, 3)}</table-scratch-mask></game-table></${Room.aliasName}>`
      );

      await waitFor(() => store.getObjects(GameTableMask).length === 1, {
        description: 'the saved scratch mask to load as a regular mask',
      });
      const [table] = store.getObjects(GameTable);
      const [mask] = table.masks;
      expect(mask.name).toBe('古いマスク');
      expect(mask.width).toBe(4);
      expect(mask.height).toBe(3);
      expect(mask.bgcolor).toBe('#FF5050');
      expect(mask.opacity).toBeCloseTo(0.6);
      expect(store.getObjects(GameTableScratchMask)).toEqual([]);
    });

    it('opens the cells its saved map had scratched open, and saves them on the regular mask', async () => {
      const table = new GameTable('table-in-play');
      table.initialize();
      const legacy = ObjectFactory.instance.create<GameTableScratchMask>(GameTableScratchMask.aliasName)!;
      legacy.parseAttributes(
        savedAttributes({
          'M.0': '1',
          'M.1': 'false',
          'M.50': 'true',
          'M.51': 'false',
          changeColor: '#00ff00',
          isLock: 'true',
          'location.x': '100',
          'location.y': '50',
        })
      );
      legacy.initialize();
      legacy.parseInnerXml(
        xml2element(`<table-scratch-mask>${savedLegacyContent('削りかけ', 2, 2)}</table-scratch-mask>`)!
      );
      table.appendChild(legacy);

      await waitFor(() => table.masks.length === 1, { description: 'the read scratch mask to become a regular mask' });
      const [mask] = table.masks;
      expect(mask.scratchedGrids).toBe('1:0,1:1');
      expect(mask.bgcolor).toBe('#00ff00');
      expect(mask.isLock).toBe(true);
      expect(mask.location).toEqual({ name: 'table', x: 100, y: 50 });

      const written = serializer.toXml(table);
      expect(written).toContain('<table-mask ');
      expect(written).toContain('scratchedGrids="1:0,1:1"');
      expect(written).not.toContain('table-scratch-mask');
    });
  });
});
