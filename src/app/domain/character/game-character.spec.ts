import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter, KOMA_IMAGE_SECTION, PORTRAIT_POSITION_SECTION } from '@axe/domain/character/game-character';
import { paletteRowsOf, paletteTabsOf } from '@axe/domain/chat/palette-rows';
import {
  DataElement,
  DataElementAttribute,
  DataElementFieldType,
  DataElementRole,
  DataElementViewMode,
} from '@axe/domain/data/data-element';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { readPartTurns, writtenPartTurns } from '@axe/domain/tabletop/ride/ride-rules';
import { LightCategory, LightPreset, VisionType } from '@axe/domain/tabletop/vision-types';

describe('GameCharacter', () => {
  let character: GameCharacter;

  beforeEach(() => {
    character = new GameCharacter();
  });

  afterEach(() => {
    const allObjects = ObjectStore.instance.getObjects();
    allObjects.forEach((obj) => ObjectStore.instance.delete(obj, false));
    ObjectStore.instance.clearDeleteHistory();
  });

  it('names a piece whose name is hidden by the label in the report of a change to its status', () => {
    const villain = GameCharacter.create('黒幕', 1, '');
    villain.hideName = true;

    const report = villain.status.changeValue('HP', 'now', -1);

    expect(report).toMatch(/^\[？？？ /);
    expect(report).not.toContain('黒幕');
  });

  describe('the name of a copy', () => {
    beforeEach(() => {
      // The XML a piece is copied through names its place with dotted attributes, which happy-dom will
      // not read back: the copy is stood in for by a piece of the same name.
      vi.spyOn(ObjectSerializer.instance, 'parseXml').mockImplementation(() => GameCharacter.create('ゴブリン', 1, ''));
    });

    afterEach(() => {
      PeerCursor.myCursor = null!;
      vi.restoreAllMocks();
    });

    function seat(userId: string, role: PeerRole): void {
      PeerCursor.myCursor = { userId, role, isGameMaster: role === PeerRole.GameMaster } as PeerCursor;
    }

    /** A goblin and its copy, the copy put out of sight by the master, and owned by `owner`. */
    function goblins(owner = ''): GameCharacter {
      const goblin = GameCharacter.create('ゴブリン', 1, '');
      goblin.setLocation('table');
      const hidden = GameCharacter.create('ゴブリン_2', 1, '');
      hidden.owner = owner;
      hidden.setLocation(CONCEALED_LOCATION);
      return goblin;
    }

    it('takes the next number after those this seat knows of, leaving out a piece the master put out of sight', () => {
      seat('p1', PeerRole.Player);

      expect(goblins().clone().name).toBe('ゴブリン_2');
    });

    it('counts the piece out of sight for the master', () => {
      seat('gm', PeerRole.GameMaster);

      expect(goblins().clone().name).toBe('ゴブリン_3');
    });

    it('counts the piece out of sight for the one who owns it', () => {
      seat('p1', PeerRole.Player);

      expect(goblins('p1').clone().name).toBe('ゴブリン_3');
    });
  });

  describe('the parts that go with it', () => {
    function partOf(body: GameCharacter, at = 'table'): GameCharacter {
      const part = GameCharacter.create('腕', 1, '');
      part.setLocation(at);
      part.ridingOn = body.identifier;
      part.rideSeat = 'part';
      return part;
    }

    it('takes the parts standing with it wherever it goes, and brings them back with it', () => {
      const body = GameCharacter.create('竜', 3, '');
      body.setLocation('table');
      const arm = partOf(body);
      const away = partOf(body, 'common');
      const rider = GameCharacter.create('騎手', 1, '');
      rider.ridingOn = body.identifier;
      rider.setLocation('table');

      body.setLocation('graveyard');

      expect(arm.location.name).toBe('graveyard');
      expect(away.location.name).toBe('common');
      expect(rider.location.name).toBe('table');

      body.setLocation('table');

      expect(arm.location.name).toBe('table');
    });

    it('is a part of nothing where what it is written down as a part of has gone, and goes as a body', () => {
      const body = GameCharacter.create('竜', 3, '');
      body.setLocation('table');
      const arm = partOf(body);
      body.ridingOn = 'gone';
      body.rideSeat = 'part';

      expect(body.isWrittenAsPart).toBe(false);

      body.setLocation('graveyard');

      expect(arm.location.name).toBe('graveyard');
    });

    it('takes none along for a part, which goes alone', () => {
      const body = GameCharacter.create('竜', 3, '');
      body.setLocation('table');
      const arm = partOf(body);

      arm.setLocation('graveyard');

      expect(body.location.name).toBe('table');
      expect(arm.partsAlong()).toEqual([]);
    });

    it('stands a part coming to where its body stands on its middle, alone, along with it or ahead of it', () => {
      // No table is viewed here, so a cell is 50 pixels wide: a 1-cell part stands 50 in on a 3-cell body.
      const body = GameCharacter.create('竜', 3, '');
      body.setLocation('table');
      const arm = partOf(body);
      const leg = partOf(body, 'graveyard');
      arm.setLocation('common');
      body.location.x = 400;
      body.location.y = 250;

      arm.setLocation('table');
      expect([arm.location.x, arm.location.y]).toEqual([450, 300]);

      body.setLocation('graveyard');
      body.location.x = 100;
      body.location.y = 100;
      body.setLocation('table');
      expect([leg.location.name, leg.location.x, leg.location.y]).toEqual(['table', 150, 150]);

      body.setLocation('common');
      arm.setLocation('table');
      arm.location.x = 0;
      arm.location.y = 0;
      body.location.x = 600;
      body.location.y = 600;
      body.setLocation('table');
      expect([arm.location.x, arm.location.y]).toEqual([650, 650]);
    });

    it('stands a part by the cells of the first table where no table is viewed, leaving one held fast and any not on the table', () => {
      const table = new GameTable('only-table');
      table.initialize();
      table.gridSize = 60;
      const body = GameCharacter.create('竜', 3, '');
      body.setLocation('graveyard');
      const arm = partOf(body);
      const leg = partOf(body);
      const tail = partOf(body, 'common');
      leg.heldFast = '1';
      arm.location.x = leg.location.x = tail.location.x = 0;
      body.location.x = 300;
      body.location.y = 300;

      body.setLocation('table');
      expect([arm.location.x, arm.location.y]).toEqual([360, 360]);
      expect(leg.location.x).toBe(0);

      body.setLocation('common');
      expect(tail.location.x).toBe(0);
    });

    it('takes the parts standing with it out of the room with it', () => {
      const body = GameCharacter.create('竜', 3, '');
      body.setLocation('table');
      const arm = partOf(body);
      const away = partOf(body, 'graveyard');

      body.destroy();

      expect(ObjectStore.instance.get(arm.identifier)).toBeNull();
      expect(ObjectStore.instance.get(away.identifier)).toBe(away);
    });
  });

  // ----------------------------------------------------------------
  // aliasName
  // ----------------------------------------------------------------
  describe('aliasName', () => {
    it('names itself a character', () => {
      expect(character.aliasName).toBe('character');
    });
  });

  // ----------------------------------------------------------------
  // chatBubbleAltitude
  // ----------------------------------------------------------------
  describe('the memo kept with it', () => {
    it('keeps nothing until something is written, and writes the memo beside the sheet after', () => {
      const character = GameCharacter.create('メモ持ち', 1, '');

      character.note = '';
      expect(character.innerNote).toBeNull();
      expect(character.note).toBe('');

      character.note = 'ロープ';
      expect(character.note).toBe('ロープ');
      expect(character.innerNote?.parent).toBe(character);
      expect(character.innerNote?.type).toBe('note');
      expect(character.innerNote?.identifier).toBe(`innernote_${character.identifier}`);

      character.note = 'ロープ\n通行証';
      expect(character.children.filter((child) => child.getAttribute('name') === 'inner-note')).toHaveLength(1);
      expect(character.note).toBe('ロープ\n通行証');
      character.destroy();
    });

    it('saves the memo as a plain note beside the sheet, the shape the room reads it back in', () => {
      const character = GameCharacter.create('メモ持ち', 1, '');
      character.note = 'ロープ';

      const xml = ObjectSerializer.instance.toXml(character);

      expect(xml).toMatch(/<data[^>]*name="inner-note"[^>]*>ロープ<\/data>/);
      expect(xml).toMatch(/<data[^>]*type="note"[^>]*name="inner-note"/);
      character.destroy();
    });
  });

  describe('how the parts of it take their turns', () => {
    const saved = (attributes: string) => `<character${attributes}>
    <data name="character">
    <data name="image"><data name="imageIdentifier" type="image"></data></data>
    <data name="common"></data>
    <data name="detail"></data>
    </data>
    </character>`;

    it('saves each part taking its own turn and reads it back so', () => {
      const body = GameCharacter.create('竜', 1, '');
      body.partTurns = writtenPartTurns('own');

      expect(ObjectSerializer.instance.toXml(body)).toMatch(/<character[^>]* partTurns="own"/);
      const restored = ObjectSerializer.instance.parseXml(saved(' partTurns="own"')) as GameCharacter;

      expect(readPartTurns(restored.partTurns)).toBe('own');
      body.destroy();
    });

    it('reads a piece saved before parts took turns of their own as one whose parts act in its turn', () => {
      const restored = ObjectSerializer.instance.parseXml(saved('')) as GameCharacter;

      expect(restored.partTurns).toBe('');
      expect(readPartTurns(restored.partTurns)).toBe('together');
    });

    it('reads an empty or unknown value as parts that act in its turn', () => {
      expect(
        readPartTurns((ObjectSerializer.instance.parseXml(saved(' partTurns=""')) as GameCharacter).partTurns)
      ).toBe('together');
      expect(
        readPartTurns((ObjectSerializer.instance.parseXml(saved(' partTurns="each"')) as GameCharacter).partTurns)
      ).toBe('together');
    });
  });

  describe('chatBubbleAltitude', () => {
    it('starts at nothing', () => {
      expect(character.chatBubbleAltitude).toBe(0);
    });

    it('takes a number', () => {
      character.chatBubbleAltitude = 120;
      expect(character.chatBubbleAltitude).toBe(120);
    });
  });

  describe('being kept from every aim', () => {
    it('takes aims until it is kept so, and starts not kept so', () => {
      expect([character.untargetable, character.isUntargetable]).toEqual(['', false]);
      character.targeted = true;
      expect(character.targeted).toBe(true);
    });

    it('takes the aim off as it is kept so, takes none while it is, and brings none back once it is let be', () => {
      character.targeted = true;

      character.setUntargetable(true);
      expect([character.untargetable, character.targeted]).toEqual(['1', false]);
      character.targeted = true;
      expect(character.targeted).toBe(false);

      character.setUntargetable(false);
      expect([character.untargetable, character.targeted]).toEqual(['', false]);
      character.targeted = true;
      expect(character.targeted).toBe(true);
    });

    it('reads no aim on a piece whose setting is written straight in', () => {
      character.targeted = true;

      character.untargetable = '1';
      expect(character.targeted).toBe(false);
    });

    it('takes the aim off as one elsewhere keeps it so, which their letting it be again does not bring back', () => {
      const elsewhere = new GameCharacter();
      elsewhere.initialize();
      character.apply({ ...elsewhere.toContext(), identifier: character.identifier });
      character.targeted = true;

      elsewhere.setUntargetable(true);
      character.apply({ ...elsewhere.toContext(), identifier: character.identifier });
      expect([character.isUntargetable, character.targeted]).toEqual([true, false]);

      elsewhere.setUntargetable(false);
      character.apply({ ...elsewhere.toContext(), identifier: character.identifier });
      expect([character.isUntargetable, character.targeted]).toEqual([false, false]);
    });
  });

  describe('touchChatColors', () => {
    it('sends on a colour that was written in place', () => {
      character.chatColorCode[0] = '#123456';
      const before = character.majorVersion;

      character.touchChatColors();

      expect(character.majorVersion).toBeGreaterThan(before);
      expect(character.toContext().syncData).toEqual(
        expect.objectContaining({
          attributes: expect.objectContaining({ chatColorCode: expect.arrayContaining(['#123456']) }),
        })
      );
    });
  });

  // ----------------------------------------------------------------
  // specifyKomaImageFlag / komaImageHeight
  // ----------------------------------------------------------------
  describe('specifyKomaImageFlag', () => {
    it('starts false', () => {
      expect(character.specifyKomaImageFlag).toBe(false);
    });
  });

  describe('sight and light in the dark', () => {
    it('starts with ordinary sight, no range and shadows cast', () => {
      expect(character.visionType).toBe(VisionType.NORMAL);
      expect(character.visionRange).toBe(0);
      expect(character.castsShadow).toBe(true);
    });

    it('starts unlit and custom', () => {
      expect(character.lightEnabled).toBe(false);
      expect(character.lightPreset).toBe(LightPreset.CUSTOM);
      expect(character.lightAngle).toBe(360);
    });

    it('builds the specification as a physical light', () => {
      character.lightEnabled = true;
      character.lightBrightRadius = 3;
      character.lightDimRadius = 6;
      const spec = character.lightSpec;
      expect(spec.enabled).toBe(true);
      expect(spec.brightRadius).toBe(3);
      expect(spec.dimRadius).toBe(6);
      expect(spec.category).toBe(LightCategory.PHYSICAL);
      expect(spec.ignoreOcclusion).toBe(false);
      expect(spec.revealToAll).toBe(false);
    });

    it('turns the light with the character, with its own direction as an offset', () => {
      character.rotate = 90;
      character.lightDirection = 10;
      expect(character.lightSpec.direction).toBe(100);
      character.rotate = 200;
      expect(character.lightSpec.direction).toBe(210);
    });
  });

  describe('komaImageHeight', () => {
    it('starts at a hundred', () => {
      expect(character.komaImageHeight).toBe(100);
    });
  });

  // ----------------------------------------------------------------
  // imageFile null safety
  // ----------------------------------------------------------------
  describe('imageFile', () => {
    it('returns an empty picture when it carries no image element', () => {
      expect(character.imageFile).toBeDefined();
      expect(character.imageFile.url).toBe('');
    });
  });

  // ----------------------------------------------------------------
  // the buffs, which are cached
  // ----------------------------------------------------------------
  describe('buffs', () => {
    it('returns the same instance however often it is asked', () => {
      character.createDataElements();
      expect(character.buffs).toBe(character.buffs);
    });

    it('reads a buff element that reaches the piece after its buffs were first asked for, as from another device', () => {
      character.createDataElements();
      const root = character.rootDataElement!;
      const first = character.buffDataElement;
      if (first) root.removeChild(first);
      const buffs = character.buffs;

      root.appendChild(DataElement.create('buff', ''));
      buffs.addRound('加護', '', 3);

      expect(character.buffs.find('加護')).not.toBeNull();
    });
  });

  // ----------------------------------------------------------------
  // the status, which is cached
  // ----------------------------------------------------------------
  describe('status', () => {
    it('returns the same instance however often it is asked', () => {
      character.createDataElements();
      expect(character.status).toBe(character.status);
    });
  });

  describe('detail data hierarchy migration', () => {
    afterEach(() => vi.restoreAllMocks());

    it('reads a field directly under a section into the basic group', () => {
      character.createDataElements();
      const detail = character.detailDataElement!;
      const section = DataElement.create('旧セクション', '');
      const fieldA = DataElement.create('A', '1');
      const fieldB = DataElement.create('B', '2');
      detail.appendChild(section);
      section.appendChild(fieldA);
      section.appendChild(fieldB);

      character.normalizeDetailDataElementHierarchy();

      expect(section.fieldRole).toBe(DataElementRole.SECTION);
      expect(section.children.map((child) => child.name)).toEqual(['基本']);
      const group = section.children[0];
      expect(group.fieldRole).toBe(DataElementRole.GROUP);
      expect(group.children.map((child) => child.name)).toEqual(['A', 'B']);
      expect(fieldA.fieldRole).toBe(DataElementRole.FIELD);
      expect(fieldB.fieldRole).toBe(DataElementRole.FIELD);
    });

    it('tells of nothing as changed for a sheet already in shape, as every file of a room brought in reads it again', () => {
      character.createDataElements();
      character.addExtendData();
      const told = vi.spyOn(DataElement.prototype, 'update');

      character.addExtendData();

      expect(told).not.toHaveBeenCalled();
    });

    it('puts the section of the picture on the table right after the portrait position, where more of the sheet follows that', () => {
      character.createDataElements();
      const detail = character.detailDataElement!;
      detail.appendChild(DataElement.create(PORTRAIT_POSITION_SECTION, '', { role: DataElementRole.SECTION }));
      detail.appendChild(DataElement.create('後の節', '', { role: DataElementRole.SECTION }));

      character.addExtendData();

      const names = detail.children.map((child) => child.name);
      expect(names.slice(names.indexOf(PORTRAIT_POSITION_SECTION))).toEqual([
        PORTRAIT_POSITION_SECTION,
        KOMA_IMAGE_SECTION,
        '後の節',
      ]);
    });

    it('tells of the section it changes as changed, and the detail over it, and none it leaves alone', () => {
      character.createDataElements();
      character.addExtendData();
      const detail = character.detailDataElement!;
      const kept = detail.children[0];
      const section = DataElement.create('旧セクション', '', { role: DataElementRole.SECTION });
      detail.appendChild(section);
      section.appendChild(DataElement.create('A', '1'));
      const told = vi.spyOn(DataElement.prototype, 'update');

      character.normalizeDetailDataElementHierarchy();

      const changed = told.mock.contexts as DataElement[];
      expect(changed).toContain(section);
      expect(changed).toContain(detail);
      expect(changed).not.toContain(kept);
    });

    it('keeps the order when groups and fields are mixed', () => {
      character.createDataElements();
      const detail = character.detailDataElement!;
      const section = DataElement.create('旧セクション', '');
      const fieldA = DataElement.create('A', '1');
      const group = DataElement.create('既存グループ', '', { role: DataElementRole.GROUP });
      const groupField = DataElement.create('C', '3');
      const fieldB = DataElement.create('B', '2');
      detail.appendChild(section);
      section.appendChild(fieldA);
      section.appendChild(group);
      group.appendChild(groupField);
      section.appendChild(fieldB);

      character.normalizeDetailDataElementHierarchy();

      expect(section.children.map((child) => child.name)).toEqual(['基本', '既存グループ', '基本 2']);
      expect(section.children[0].children.map((child) => child.name)).toEqual(['A']);
      expect(section.children[1].children.map((child) => child.name)).toEqual(['C']);
      expect(section.children[2].children.map((child) => child.name)).toEqual(['B']);
    });

    it('keeps a group inside a group as the third level', () => {
      character.createDataElements();
      const detail = character.detailDataElement!;
      const section = DataElement.create('セクション', '', { role: DataElementRole.SECTION });
      const group = DataElement.create('グループ', '', { role: DataElementRole.GROUP });
      const nestedGroup = DataElement.create('下位グループ', '', { role: DataElementRole.GROUP });
      const field = DataElement.create('タグ', '値');
      detail.appendChild(section);
      section.appendChild(group);
      group.appendChild(nestedGroup);
      nestedGroup.appendChild(field);

      character.normalizeDetailDataElementHierarchy();

      expect(section.children).toEqual([group]);
      expect(group.children).toEqual([nestedGroup]);
      expect(nestedGroup.children).toEqual([field]);
      expect(group.fieldRole).toBe(DataElementRole.GROUP);
      expect(nestedGroup.fieldRole).toBe(DataElementRole.GROUP);
      expect(field.fieldRole).toBe(DataElementRole.FIELD);
    });

    it('reads older saved data into those three levels', () => {
      const xml = `<character>
    <data name="character">
    <data name="image"><data name="imageIdentifier" type="image"></data></data>
    <data name="common"></data>
    <data name="detail"><data name="旧セクション"><data name="A">1</data></data></data>
    </data>
    </character>`;

      const restored = ObjectSerializer.instance.parseXml(xml) as GameCharacter;
      const restoredSection = restored.detailDataElement!.getFirstElementByName('旧セクション')!;

      expect(restoredSection.fieldRole).toBe(DataElementRole.SECTION);
      expect(restoredSection.children.map((child) => child.name)).toEqual(['基本']);
      expect(restoredSection.children[0].children.map((child) => child.name)).toEqual(['A']);
    });

    it('reads the memo another fork keeps beside the sheet', () => {
      const xml = `<character>
    <data name="character">
    <data name="image"><data name="imageIdentifier" type="image"></data></data>
    <data name="common"></data>
    <data name="detail"></data>
    </data>
    <data name="inner-note" type="note">ロープ
王都の通行証</data>
    </character>`;

      const restored = ObjectSerializer.instance.parseXml(xml) as GameCharacter;

      expect(restored.note).toBe('ロープ\n王都の通行証');
      expect(restored.rootDataElement?.name).toBe('character');
    });

    it('folds the palettes another fork keeps beside its own into this palette as tabs', () => {
      const xml = `<character>
    <data name="character">
    <data name="image"><data name="imageIdentifier" type="image"></data></data>
    <data name="common"></data>
    <data name="detail"></data>
    </data>
    <chat-palette dicebot="">2d6 攻撃</chat-palette>
    <sub-palette><chat-palette dicebot="">//威力=7
探索
CC&lt;=50</chat-palette><chat-palette dicebot="">回復
:HP+5</chat-palette></sub-palette>
    </character>`;

      const restored = ObjectSerializer.instance.parseXml(xml) as GameCharacter;

      expect(restored.chatPalette!.getPalette()).toEqual([
        '2d6 攻撃',
        '◆◆探索',
        '//威力=7',
        '探索',
        'CC<=50',
        '◆◆回復',
        '回復',
        ':HP+5',
      ]);
      expect(restored.children.some((child) => child.aliasName === 'sub-palette')).toBe(false);
    });

    it('gives the chat palette, never the buff palette before it, and folds the kept palettes into that one', () => {
      const xml = `<character>
    <data name="character">
    <data name="image"><data name="imageIdentifier" type="image"></data></data>
    <data name="common"></data>
    <data name="detail"></data>
    </data>
    <buff-palette dicebot="">マッスルベアー DB+2 3</buff-palette>
    <chat-palette dicebot="">2d6 攻撃</chat-palette>
    <sub-palette><chat-palette dicebot="">探索
CC&lt;=50</chat-palette></sub-palette>
    </character>`;

      const restored = ObjectSerializer.instance.parseXml(xml) as GameCharacter;

      expect(restored.chatPalette).not.toBe(restored.remoteController);
      expect(restored.chatPalette!.getPalette()).toEqual(['2d6 攻撃', '◆◆探索', '探索', 'CC<=50']);
      expect(restored.remoteController!.getPalette()).toEqual(['マッスルベアー DB+2 3']);
    });

    it('gives a piece with only a buff palette no chat palette until one is made for it', () => {
      const xml = `<character>
    <data name="character">
    <data name="image"><data name="imageIdentifier" type="image"></data></data>
    <data name="common"></data>
    <data name="detail"></data>
    </data>
    <buff-palette dicebot="">マッスルベアー DB+2 3</buff-palette>
    </character>`;

      const restored = ObjectSerializer.instance.parseXml(xml) as GameCharacter;

      expect(restored.chatPalette).toBeNull();
      expect(restored.remoteController).not.toBeNull();
    });

    it('names a tab by the heading a kept palette opens with, and gives a piece with no palette one', () => {
      const xml = `<character>
    <data name="character">
    <data name="image"><data name="imageIdentifier" type="image"></data></data>
    <data name="common"></data>
    <data name="detail"></data>
    </data>
    <sub-palette><chat-palette dicebot="">◆戦闘
2d6 攻撃</chat-palette><chat-palette dicebot="">//---探索---
CC&lt;=50</chat-palette></sub-palette>
    </character>`;

      const restored = ObjectSerializer.instance.parseXml(xml) as GameCharacter;
      const rows = paletteRowsOf(restored.chatPalette!.getPalette());

      expect(paletteTabsOf(rows).map((tab) => tab.name)).toEqual(['戦闘', '探索']);
    });

    it('reads the older check fields into proper tables', () => {
      const xml = `<character>
    <data name="character">
    <data name="image"><data name="imageIdentifier" type="image"></data></data>
    <data name="common"></data>
    <data name="detail"><data name="情報"><data name="旧表" type="checktable">|項目|済み|\n|灯火|[x]|</data></data></data>
    </data>
    </character>`;

      const restored = ObjectSerializer.instance.parseXml(xml) as GameCharacter;
      const convertedTable = restored.detailDataElement!.getFirstElementByName('旧表')!;
      const checkCell = convertedTable.children[0].getFirstElementByName('済み');

      expect(convertedTable.fieldRole).toBe(DataElementRole.SECTION);
      expect(convertedTable.viewMode).toBe(DataElementViewMode.TABLE);
      expect(checkCell?.fieldType).toBe(DataElementFieldType.CHECK);
      expect(checkCell?.value).toBe(1);
      expect(convertedTable.children[0].getFirstElementByName('項目')?.value).toBe('灯火');
      expect(restored.detailDataElement!.getElementsByName('旧表')).toHaveLength(1);
      expect(convertedTable.getAttribute(DataElementAttribute.FIELD_TYPE)).toBe('');
    });

    it('reads the older pop-up tags onto the elements themselves', () => {
      character.createDataElements();
      const detail = character.detailDataElement!;
      const section = DataElement.create('表示セクション', '', { role: DataElementRole.SECTION });
      detail.appendChild(section);
      character.overViewDataTags = [section.identifier];

      character.addExtendData();

      expect(section.getAttribute(DataElementAttribute.POPUP)).toBe('true');
      expect(character.overViewDataTags).toEqual([]);
    });
  });

  // ----------------------------------------------------------------
  // portraitPosition / vnPortraitPos
  // ----------------------------------------------------------------
  describe('portraitPosition', () => {
    it('finds none on a character that has no such field yet', () => {
      expect(character.portraitPosition).toBeNull();
    });

    it('reads back a number rather than the string the field holds', () => {
      const built = GameCharacter.create('taro', 1, '');

      built.portraitPosition = 7;

      expect(built.portraitPosition).toBe(7);
    });

    it('reads the string a freshly built character starts with as a number', () => {
      expect(GameCharacter.create('taro', 1, '').portraitPosition).toBe(0);
    });

    it('builds the field for a character old enough not to have one', () => {
      const built = GameCharacter.create('taro', 1, '');
      built.detailDataElement?.getFirstElementByName('立ち絵位置')?.destroy();
      expect(built.portraitPosition).toBeNull();

      built.portraitPosition = 3;

      expect(built.portraitPosition).toBe(3);
    });

    it('keeps what it is given on the stage', () => {
      const built = GameCharacter.create('taro', 1, '');

      built.portraitPosition = 99;
      expect(built.portraitPosition).toBe(11);

      built.portraitPosition = -5;
      expect(built.portraitPosition).toBe(0);
    });
  });

  describe('the picture a piece shows', () => {
    function withPictures(count: number): GameCharacter {
      const built = GameCharacter.create('taro', 1, 'picture-0');
      for (let i = 1; i < count; i++) {
        built.imageDataElement!.appendChild(
          DataElement.create('imageIdentifier', `picture-${i}`, { type: 'image' }, '')
        );
      }
      return built;
    }

    it('shows another of its pictures, held within those it has, the ICON value at most the last', () => {
      const built = withPictures(3);

      expect(built.showPicture(2)).toBe(true);
      expect(built.shownPicture).toBe(2);
      const icon = built.detailDataElement!.getFirstElementByName('ICON')!;
      expect(icon.value).toBe(2);

      built.showPicture(9);
      expect(built.shownPicture).toBe(2);
      built.showPicture(-1);
      expect(built.shownPicture).toBe(0);
    });

    it('reads the first picture for a piece that keeps no ICON value, and reads one kept as text as a number', () => {
      const bare = withPictures(2);
      bare.detailDataElement!.getFirstElementByName('ICON')?.destroy();
      expect(bare.shownPicture).toBe(0);

      const loaded = withPictures(2);
      loaded.detailDataElement!.getFirstElementByName('ICON')!.currentValue = '1';
      expect(loaded.shownPicture).toBe(1);
    });

    it('chooses nothing for a piece with no pictures to choose among', () => {
      const built = GameCharacter.create('taro', 1, '');
      for (const picture of [...built.imageDataElement!.children]) picture.destroy();

      expect(built.showPicture(0)).toBe(false);
    });
  });

  describe('vnPortraitPos', () => {
    it('starts with no place of its own in novel mode', () => {
      expect(character.vnPortraitPos).toBe(-1);
    });

    it('stays unset when older saved data says nothing about it', () => {
      const restored = ObjectSerializer.instance.parseXml('<character></character>') as GameCharacter;

      expect(restored.vnPortraitPos).toBe(-1);
    });

    it('comes back as a number from saved data', () => {
      const restored = ObjectSerializer.instance.parseXml('<character vnPortraitPos="8"></character>') as GameCharacter;

      expect(restored.vnPortraitPos).toBe(8);
    });
  });

  describe('the battle stage', () => {
    it('stands out of the lineup and strikes with the stage’s own effect from older saved data', () => {
      const restored = ObjectSerializer.instance.parseXml('<character></character>') as GameCharacter;

      expect(restored.battleSide).toBe('');
      expect(restored.battleEffect).toBe('');
    });

    it('stands out of the lineup and strikes with the stage’s own effect once a peer that predates them sends it', () => {
      character.battleSide = 'left';
      character.battleEffect = '爆炎';
      const sent = character.toContext();
      const {
        battleSide: _side,
        battleEffect: _effect,
        ...older
      } = sent.syncData['attributes'] as Record<string, unknown>;

      character.apply({
        ...sent,
        majorVersion: sent.majorVersion + 1,
        syncData: { ...sent.syncData, attributes: older },
      });

      expect(character.battleSide).toBe('');
      expect(character.battleEffect).toBe('');
      expect(character.battleEffect.trim()).toBe('');
    });

    it('writes its side and its effect into saved data', () => {
      character.battleSide = 'right';
      character.battleEffect = '爆炎';
      const xml = ObjectSerializer.instance.toXml(character);

      expect(xml).toContain('battleSide="right"');
      expect(xml).toContain('battleEffect="爆炎"');
    });

    it('reads its side and its effect back out of saved data', () => {
      const restored = ObjectSerializer.instance.parseXml(
        '<character battleSide="right" battleEffect="爆炎"></character>'
      ) as GameCharacter;

      expect(restored.battleSide).toBe('right');
      expect(restored.battleEffect).toBe('爆炎');
    });
  });

  // ----------------------------------------------------------------
  // folderName
  // ----------------------------------------------------------------
  describe('folderName', () => {
    it('starts in no folder', () => {
      expect(character.folderName).toBe('');
    });

    it('stays out of one when older saved data says nothing about it', () => {
      const xml = `<character>
    <data name="character">
    <data name="image"><data name="imageIdentifier" type="image"></data></data>
    <data name="common"></data>
    <data name="detail"></data>
    </data>
    </character>`;

      const restored = ObjectSerializer.instance.parseXml(xml) as GameCharacter;

      expect(restored.folderName).toBe('');
    });

    it('writes the folder it is in into saved data', () => {
      character.folderName = '第1話/洞窟';

      expect(ObjectSerializer.instance.toXml(character)).toContain('folderName="第1話/洞窟"');
    });

    it('reads the folder back out of saved data', () => {
      const restored = ObjectSerializer.instance.parseXml(
        '<character folderName="第1話/洞窟"></character>'
      ) as GameCharacter;

      expect(restored.folderName).toBe('第1話/洞窟');
    });

    it('keeps what a newer version wrote and it does not know about', () => {
      const xml = '<character folderName="第1話" somethingLater="42"></character>';

      const restored = ObjectSerializer.instance.parseXml(xml) as GameCharacter;

      expect(restored.folderName).toBe('第1話');
      expect(ObjectSerializer.instance.toXml(restored)).toContain('somethingLater="42"');
    });
  });
});
