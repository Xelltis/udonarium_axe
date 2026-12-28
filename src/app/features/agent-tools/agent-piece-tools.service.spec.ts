import { TestBed } from '@angular/core/testing';
import { AgentEventLog } from '@axe/application/agent/agent-event-log.service';
import { refusalOf } from '@axe/application/agent/agent-tool-runner.service';
import { AgentViews } from '@axe/application/agent/agent-views.service';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { CastPlaceMakingService } from '@axe/application/tabletop/cast-place/cast-place-making.service';
import { PieceTargetService } from '@axe/application/tabletop/piece-target.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { AgentToolError } from '@axe/core/agent/agent-error';
import { agentToolOf } from '@axe/core/agent/agent-tools';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { resetPeerContextProvider, setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { delay } from '@axe/core/util/delay';
import { setPortraitNameOf } from '@axe/domain/character/character-portrait';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PICTURE_EFFECT_PRESETS } from '@axe/domain/character/picture-effect';
import { addPortraitFolder, putPortraitsIn, setFolderPiece } from '@axe/domain/character/portrait-folders';
import { newStatusAilment } from '@axe/domain/character/status-ailment';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { DataElement } from '@axe/domain/data/data-element';
import { DataSummarySetting, SortOrder } from '@axe/domain/data/data-summary-setting';
import { DisclosureMode } from '@axe/domain/disclosure/disclosure';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { Party } from '@axe/domain/party/party';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { AgentChatTools } from '@axe/features/agent-tools/agent-chat-tools.service';
import { AgentPieceTools } from '@axe/features/agent-tools/agent-piece-tools.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const GRID = 50;
const signal = new AbortController().signal;

describe('AgentPieceTools', () => {
  let tools: AgentPieceTools;
  let views: AgentViews;

  async function call(tool: string, args: Record<string, unknown>): Promise<unknown> {
    return tools.handlers[tool](args, { signal });
  }

  function pieceAt(name: string, col: number, row: number): GameCharacter {
    const piece = GameCharacter.create(name, 1, '');
    piece.location = { name: 'table', x: (col - 1) * GRID, y: (row - 1) * GRID };
    piece.update();
    return piece;
  }

  function hp(piece: GameCharacter, current: number, max: number): DataElement {
    const item = DataElement.create('体力', max, { type: 'numberResource', currentValue: current });
    piece.detailDataElement!.appendChild(item);
    return item;
  }

  beforeEach(() => {
    setPeerContextProvider({
      peerContext: { userId: 'ai-gm-user' } as IPeerContext,
      peerContexts: [],
      peerIds: [],
      peerId: 'ai-gm-peer',
    });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.name = 'AI GM';
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    const table = new GameTable();
    table.width = 10;
    table.height = 8;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    tools = TestBed.inject(AgentPieceTools);
    views = TestBed.inject(AgentViews);
  });

  afterEach(() => {
    TestBed.inject(AgentEventLog).stop();
    PeerCursor.myCursor = null!;
    resetPeerContextProvider();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('moves a piece to a square, and refuses a square off the table', async () => {
    const goblin = pieceAt('ゴブリン', 1, 1);

    expect(await call('move_piece', { piece: 'ゴブリン', col: 4, row: 3 })).toMatchObject({
      square: { col: 4, row: 3 },
    });
    expect(views.squareOf(goblin)).toEqual({ col: 4, row: 3 });
    await expect(call('move_piece', { piece: 'ゴブリン', col: 11, row: 1 })).rejects.toThrow(
      'Square 11, 1 is off the table, which is 10 by 8 squares.'
    );
  });

  it('takes a piece it moves onto the map off the bench it waited on', async () => {
    const bench = TestBed.inject(CastPlaceMakingService).makeBench()!;
    const goblin = pieceAt('ゴブリン', 1, 10);
    goblin.location = { ...goblin.location, bench: bench.identifier };

    expect(await call('move_piece', { piece: 'ゴブリン', col: 4, row: 3 })).toMatchObject({
      square: { col: 4, row: 3 },
      in_scene: true,
    });
    expect(goblin.location.bench).toBeUndefined();
  });

  it('changes a resource by saying it in chat as the piece, and tells the value before and after', async () => {
    const goblin = pieceAt('ゴブリン', 1, 1);
    const item = hp(goblin, 10, 12);
    const say = vi.spyOn(TestBed.inject(AgentChatTools), 'say').mockImplementation(async (text) => {
      item.currentValue = text === ':体力-3' ? 7 : 12;
      return { lines: [], dice: [] };
    });

    expect(await call('change_resource', { piece: 'ゴブリン', name: '体力', by: -3 })).toEqual({
      piece: 'ゴブリン',
      resource: '体力',
      before: 10,
      after: 7,
    });
    expect(say).toHaveBeenCalledWith(':体力-3', goblin.identifier, '', '', signal);

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    try {
      const raised = call('change_resource', { piece: 'ゴブリン', name: '体力', to: 20, part: 'maximum' });
      await vi.runAllTimersAsync();
      await raised;
    } finally {
      vi.useRealTimers();
    }
    expect(say).toHaveBeenLastCalledWith(':体力^=20', goblin.identifier, '', '', signal);
  });

  it('neither reads nor changes a resource of a piece whose sheet the seat may not open', async () => {
    const dragon = pieceAt('ドラゴン', 1, 1);
    hp(dragon, 250, 300);
    PeerCursor.myCursor.role = PeerRole.Player;
    vi.spyOn(views, 'sheetOpen').mockReturnValue(false);
    const say = vi.spyOn(TestBed.inject(AgentChatTools), 'say');

    await expect(call('change_resource', { piece: 'ドラゴン', name: '体力', by: 0 })).rejects.toThrow(
      'This seat may not open the sheet of ドラゴン.'
    );
    await expect(call('change_resource', { piece: 'ドラゴン', name: '体力', by: -1 })).rejects.toThrow(AgentToolError);
    expect(say).not.toHaveBeenCalled();
  });

  it('neither adds nor takes off a buff of a piece that keeps its buffs from the seat', async () => {
    const dragon = pieceAt('ドラゴン', 1, 1);
    dragon.hideBuff = true;
    dragon.buffs.addRound('怒り', '', 3);
    PeerCursor.myCursor.role = PeerRole.Player;

    await expect(call('remove_buff', { piece: 'ドラゴン', name: '怒り' })).rejects.toThrow(
      'This seat is not shown the buffs of ドラゴン.'
    );
    await expect(call('remove_buff', { piece: 'ドラゴン', name: 'ない' })).rejects.toThrow(/not shown the buffs/);
    await expect(call('add_buff', { piece: 'ドラゴン', name: '毒', note: '', rounds: 2 })).rejects.toThrow(
      /not shown the buffs/
    );
    expect(dragon.buffs.list().map((buff) => buff.name)).toEqual(['怒り']);
  });

  it('says nothing for a change that changes nothing, and refuses what it cannot change', async () => {
    const goblin = pieceAt('ゴブリン', 1, 1);
    hp(goblin, 10, 12);
    const say = vi.spyOn(TestBed.inject(AgentChatTools), 'say');

    expect(await call('change_resource', { piece: 'ゴブリン', name: '体力', to: 10 })).toMatchObject({ after: 10 });
    expect(say).not.toHaveBeenCalled();
    await expect(call('change_resource', { piece: 'ゴブリン', name: '体力', by: 1, to: 2 })).rejects.toThrow(
      'Give either by or to'
    );
    await expect(call('change_resource', { piece: 'ゴブリン', name: '体力' })).rejects.toThrow(AgentToolError);
    await expect(call('change_resource', { piece: 'ゴブリン', name: 'H P', by: 1 })).rejects.toThrow(/set_sheet_value/);
    await expect(call('change_resource', { piece: 'ゴブリン', name: '魔力', by: 1 })).rejects.toThrow(
      'ゴブリン has no resource named 魔力.'
    );
  });

  it('writes a number or text on a sheet, and refuses an item the sheet does not have', async () => {
    const goblin = pieceAt('ゴブリン', 1, 1);
    const level = DataElement.create('レベル', 1);
    const note = DataElement.create('メモ', '');
    goblin.detailDataElement!.appendChild(level);
    goblin.detailDataElement!.appendChild(note);

    await call('set_sheet_value', { piece: 'ゴブリン', name: 'レベル', value: '3' });
    await call('set_sheet_value', { piece: 'ゴブリン', name: 'メモ', value: '洞窟の見張り' });

    expect(level.value).toBe(3);
    expect(note.value).toBe('洞窟の見張り');
    await expect(call('set_sheet_value', { piece: 'ゴブリン', name: '弱点', value: '3' })).rejects.toThrow(
      'ゴブリン has no sheet item named 弱点.'
    );
  });

  describe('switching the picture a piece shows', () => {
    function withPictures(piece: GameCharacter): void {
      const images = piece.imageDataElement!;
      const first = images.children[0] as DataElement;
      first.value = 'picture-plain';
      setPortraitNameOf(first, '通常');
      const smile = DataElement.create('imageIdentifier', 'picture-smile', { type: 'image' }, '');
      setPortraitNameOf(smile, '笑顔');
      images.appendChild(smile);
      images.appendChild(DataElement.create('imageIdentifier', 'picture-angry', { type: 'image' }, ''));
    }

    it('shows another of its pictures, by its number from 1 or the name given it, saying nothing in chat', async () => {
      const goblin = pieceAt('ゴブリン', 1, 1);
      withPictures(goblin);
      const say = vi.spyOn(TestBed.inject(AgentChatTools), 'say');

      expect(await call('set_piece_picture', { piece: 'ゴブリン', number: 3 })).toEqual({
        piece: 'ゴブリン',
        pictures: { names: ['通常', '笑顔', ''], shown: 3 },
      });
      expect(goblin.shownPicture).toBe(2);
      await call('set_piece_picture', { piece: 'ゴブリン', name: '笑' });
      expect(goblin.shownPicture).toBe(1);
      expect(say).not.toHaveBeenCalled();
    });

    it('refuses a picture the piece does not have, and a call that names it both ways or neither', async () => {
      const goblin = pieceAt('ゴブリン', 1, 1);
      withPictures(goblin);

      await expect(call('set_piece_picture', { piece: 'ゴブリン', number: 4 })).rejects.toThrow(
        'ゴブリン has no picture 4.'
      );
      await expect(call('set_piece_picture', { piece: 'ゴブリン', name: '怒り' })).rejects.toThrow(
        'ゴブリン has no picture 怒り.'
      );
      await expect(call('set_piece_picture', { piece: 'ゴブリン', number: 1, name: '通常' })).rejects.toThrow(
        'Give either number or name.'
      );
      await expect(call('set_piece_picture', { piece: 'ゴブリン' })).rejects.toThrow('Give either number or name.');
      expect(goblin.shownPicture).toBe(0);
    });

    it('turns a piece to a folder of its portraits, telling the folders and what each holds', async () => {
      const goblin = pieceAt('ゴブリン', 1, 1);
      withPictures(goblin);
      const images = goblin.imageDataElement!;
      addPortraitFolder(images, '変身後');
      putPortraitsIn(images.children.slice(1) as DataElement[], '変身後');
      setFolderPiece(images, '変身後', 'picture-angry');

      expect(await call('set_piece_picture', { piece: 'ゴブリン', folder: '変身後' })).toEqual({
        piece: 'ゴブリン',
        pictures: { names: ['通常', '笑顔', ''], shown: 3, folders: { 変身後: [2, 3] }, folder: '変身後' },
      });
      expect(await call('set_piece_picture', { piece: 'ゴブリン', folder: '' })).toMatchObject({
        pictures: { folder: '' },
      });
      await expect(call('set_piece_picture', { piece: 'ゴブリン', folder: '別衣装' })).rejects.toThrow(
        'ゴブリン has no folder of portraits 別衣装.'
      );
      await expect(call('set_piece_picture', { piece: 'ゴブリン', folder: '', number: 1 })).rejects.toThrow(
        'Give folder alone.'
      );
    });

    it('leaves alone the picture of a piece whose sheet the seat may not open', async () => {
      const dragon = pieceAt('ドラゴン', 1, 1);
      withPictures(dragon);
      vi.spyOn(views, 'sheetOpen').mockReturnValue(false);

      await expect(call('set_piece_picture', { piece: 'ドラゴン', number: 2 })).rejects.toThrow(
        'This seat may not open the sheet of ドラゴン.'
      );
      expect(dragon.shownPicture).toBe(0);
    });
  });

  describe('the effects on a piece’s picture', () => {
    it('offers the states the picture effects name, and no other', () => {
      const preset = agentToolOf('set_piece_effects')!.input.properties['preset'];

      expect(preset.type === 'string' ? preset.enum : null).toEqual(PICTURE_EFFECT_PRESETS.map((each) => each.id));
    });

    it('lays a state, or the effects a code names, in place of those before, and takes them all off', async () => {
      const goblin = pieceAt('ゴブリン', 1, 1);
      const say = vi.spyOn(TestBed.inject(AgentChatTools), 'say');

      expect(await call('set_piece_effects', { piece: 'ゴブリン', preset: 'poison' })).toEqual({
        piece: 'ゴブリン',
        picture_effects: 'blink:flash/green',
      });
      await call('set_piece_effects', { piece: 'ゴブリン', effects: 'motion:sway COLOR:MONO' });
      expect(goblin.pictureEffects).toBe('color:mono motion:sway');
      await call('set_piece_effects', { piece: 'ゴブリン', effects: '' });
      expect(goblin.pictureEffects).toBe('');
      expect(say).not.toHaveBeenCalled();
    });

    it('refuses a code it cannot lay whole, and a call that names the effects more than one way or none', async () => {
      const goblin = pieceAt('ゴブリン', 1, 1);
      goblin.pictureEffects = 'glow:pink';

      await expect(call('set_piece_effects', { piece: 'ゴブリン', effects: 'color:mono poison' })).rejects.toThrow(
        'These words name no effect: poison.'
      );
      await expect(
        call('set_piece_effects', { piece: 'ゴブリン', effects: 'blink:blink blink:flash' })
      ).rejects.toThrow('these repeat a family: blink:flash.');
      await expect(call('set_piece_effects', { piece: 'ゴブリン', preset: 'sleep', effects: '' })).rejects.toThrow(
        'Give one of preset, effects or name.'
      );
      await expect(call('set_piece_effects', { piece: 'ゴブリン', preset: 'sleep', name: '毒' })).rejects.toThrow(
        'Give one of preset, effects or name.'
      );
      await expect(call('set_piece_effects', { piece: 'ゴブリン' })).rejects.toThrow(
        'Give one of preset, effects or name.'
      );
      expect(goblin.pictureEffects).toBe('glow:pink');
    });

    it('reads a name as a line of chat reads the look it asks for', async () => {
      const goblin = pieceAt('ゴブリン', 1, 1);
      goblin.pictureEffects = 'glow:pink motion:hop';

      await call('set_piece_effects', { piece: 'ゴブリン', name: '震える' });
      expect(goblin.pictureEffects).toBe('glow:pink motion:tremble');
      await call('set_piece_effects', { piece: 'ゴブリン', name: 'glow:none' });
      expect(goblin.pictureEffects).toBe('motion:tremble');
      await call('set_piece_effects', { piece: 'ゴブリン', name: 'Poison' });
      expect(goblin.pictureEffects).toBe('blink:flash/green');
      await call('set_piece_effects', { piece: 'ゴブリン', name: 'なし' });
      expect(goblin.pictureEffects).toBe('');
    });

    describe('naming a state the room lists', () => {
      afterEach(() => {
        StatusAilmentCatalog.instance.ailments = [];
      });

      it('lays the look the room gives it, and refuses one it gives none, and a name that names nothing', async () => {
        StatusAilmentCatalog.instance.ailments = [
          { ...newStatusAilment('猛毒'), look: 'color:tint/purple motion:wobble' },
          newStatusAilment('呪い'),
        ];
        const goblin = pieceAt('ゴブリン', 1, 1);

        await call('set_piece_effects', { piece: 'ゴブリン', name: '猛毒' });
        expect(goblin.pictureEffects).toBe('color:tint/purple motion:wobble');
        await expect(call('set_piece_effects', { piece: 'ゴブリン', name: '呪い' })).rejects.toThrow(
          "The room's state 呪い has no look to lay."
        );
        await expect(call('set_piece_effects', { piece: 'ゴブリン', name: '石' })).rejects.toThrow(
          '石 names no state of the room with a look'
        );
        await expect(call('set_piece_effects', { piece: 'ゴブリン', name: 'color:mono aura:spin' })).rejects.toThrow(
          'These words name no effect: aura:spin.'
        );
        expect(goblin.pictureEffects).toBe('color:tint/purple motion:wobble');
      });
    });

    it('reads a family having none in a code as no effect of the family, as a name reads it', async () => {
      const goblin = pieceAt('ゴブリン', 1, 1);
      goblin.pictureEffects = 'color:mono';

      await call('set_piece_effects', { piece: 'ゴブリン', effects: 'glow:none motion:sway' });

      expect(goblin.pictureEffects).toBe('motion:sway');
    });

    it('changes nothing through a name on a part, nor for a seat that may not change the piece', async () => {
      const dragon = pieceAt('ドラゴン', 1, 1);
      const head = pieceAt('竜の頭', 2, 1);
      head.ridingOn = dragon.identifier;
      head.rideSeat = 'part';

      await expect(call('set_piece_effects', { piece: '竜の頭', name: '震える' })).rejects.toThrow(
        '竜の頭 is a part, which shows its body’s effects.'
      );
      PeerCursor.myCursor.role = PeerRole.Guest;
      await expect(call('set_piece_effects', { piece: 'ドラゴン', name: '震える' })).rejects.toThrow(
        'This seat may not change the effects on ドラゴン.'
      );
      expect([dragon.pictureEffects, head.pictureEffects]).toEqual(['', '']);
    });

    it('lays none on a part, nor for a seat that may not change the piece', async () => {
      const dragon = pieceAt('ドラゴン', 1, 1);
      const head = pieceAt('竜の頭', 2, 1);
      head.ridingOn = dragon.identifier;
      head.rideSeat = 'part';

      await expect(call('set_piece_effects', { piece: '竜の頭', preset: 'charm' })).rejects.toThrow(
        '竜の頭 is a part, which shows its body’s effects.'
      );
      PeerCursor.myCursor.role = PeerRole.Guest;
      await expect(call('set_piece_effects', { piece: 'ドラゴン', preset: 'charm' })).rejects.toThrow(
        'This seat may not change the effects on ドラゴン.'
      );
      expect([dragon.pictureEffects, head.pictureEffects]).toEqual(['', '']);
    });

    it('tells, in reading a piece, the effects laid on it and those it shows', () => {
      const goblin = pieceAt('ゴブリン', 1, 1);
      goblin.pictureEffects = 'motion:hop aura:spin';

      expect(views.pictureEffects(goblin)).toEqual({ picture_effects: 'motion:hop' });
    });
  });

  it('puts a buff on and takes it off', async () => {
    const goblin = pieceAt('ゴブリン', 1, 1);

    await call('add_buff', { piece: 'ゴブリン', name: '毒', note: '毎ラウンド1点', rounds: 2 });
    expect(goblin.buffs.find('毒')?.value).toBe(2);
    await call('remove_buff', { piece: 'ゴブリン', name: '毒' });
    expect(goblin.buffs.find('毒')).toBeFalsy();
    await expect(call('remove_buff', { piece: 'ゴブリン', name: '毒' })).rejects.toThrow(
      'ゴブリン has no buff named 毒.'
    );
  });

  it('chooses the targets anew, and clears them', async () => {
    const goblin = pieceAt('ゴブリン', 1, 1);
    const orc = pieceAt('オーク', 2, 1);
    const targets = TestBed.inject(PieceTargetService);

    await call('set_targets', { pieces: ['ゴブリン', 'オーク'] });
    expect([goblin.targeted, orc.targeted]).toEqual([true, true]);
    await call('set_targets', { pieces: ['オーク'] });
    expect([goblin.targeted, orc.targeted]).toEqual([false, true]);
    await call('set_targets', { pieces: [] });
    expect(targets.anything()).toBe(false);
  });

  it('answers with the targets it set, which an effect held ready at the screen narrows to as many as it takes', async () => {
    pieceAt('ゴブリン', 1, 1);
    pieceAt('オーク', 2, 1);
    const targeting = TestBed.inject(EffectTargetingService);
    const preset = new EffectPreset();
    preset.initialize();
    preset.targeting = 'single';
    targeting.begin(preset);

    const answer = (await call('set_targets', { pieces: ['ゴブリン', 'オーク'] })) as { targets: { name: string }[] };

    expect(answer.targets.map((target) => target.name)).toEqual(['ゴブリン']);
    targeting.cancel();
  });

  it('answers with every piece an area held ready at the screen takes in about the one it was told to aim at', async () => {
    pieceAt('ゴブリン', 1, 1);
    pieceAt('オーク', 2, 1);
    pieceAt('遠いコボルド', 9, 9);
    const targeting = TestBed.inject(EffectTargetingService);
    const preset = new EffectPreset();
    preset.initialize();
    preset.targeting = 'multi';
    preset.areaRadius = 2;
    preset.maxTargets = 5;
    targeting.begin(preset);

    const answer = (await call('set_targets', { pieces: ['ゴブリン'] })) as { targets: { name: string }[] };

    expect(answer.targets.map((target) => target.name).sort()).toEqual(['オーク', 'ゴブリン']);
    targeting.cancel();
  });

  it('moves the round on without asking anybody at the screen', async () => {
    const turns = TestBed.inject(TurnOrderService);
    const advance = vi.spyOn(turns, 'advanceRound').mockResolvedValue();

    await call('advance_turn', { action: 'next_round' });
    expect(advance).toHaveBeenCalledWith({ ask: false });
    await expect(call('advance_turn', { action: 'to_piece' })).rejects.toThrow('to_piece needs a piece.');
  });

  describe('set_turn_order', () => {
    let turns: TurnOrderService;

    function quickness(piece: GameCharacter, value: number | string, attributes: Record<string, number | string> = {}) {
      const item = DataElement.create('先制値', value, attributes);
      piece.detailDataElement!.appendChild(item);
      return item;
    }

    function order(): string[] {
      return turns.orderedCharacters().map((piece) => piece.name);
    }

    beforeEach(() => {
      turns = TestBed.inject(TurnOrderService);
      Config.instance.turnOrderMode = 'initiative';
      DataSummarySetting.instance.sortTag = '先制値';
      DataSummarySetting.instance.sortOrder = SortOrder.DESC;
    });

    afterEach(() => Config.forget());

    it('puts the pieces given first, handing round the values they hold, and leaves the rest after them as they were', async () => {
      quickness(pieceAt('ゴブリン', 1, 1), 12);
      quickness(pieceAt('アリス', 2, 1), 10);
      quickness(pieceAt('ボブ', 3, 1), 8);
      const cart = quickness(pieceAt('荷車', 4, 1), 5);
      await delay();
      expect(order()).toEqual(['ゴブリン', 'アリス', 'ボブ', '荷車']);

      const answer = (await call('set_turn_order', { pieces: ['ボブ', 'ゴブリン', 'アリス'] })) as {
        order: { name: string }[];
      };

      expect(order()).toEqual(['ボブ', 'ゴブリン', 'アリス', '荷車']);
      expect(answer).toMatchObject({
        item: '先制値',
        written: [
          { piece: 'ボブ', before: 8, after: 12 },
          { piece: 'ゴブリン', before: 12, after: 10 },
          { piece: 'アリス', before: 10, after: 8 },
        ],
      });
      expect(answer.order.map((piece) => piece.name)).toEqual(['ボブ', 'ゴブリン', 'アリス', '荷車']);
      expect(answer).not.toHaveProperty('note');
      expect(cart.value).toBe(5);
    });

    it('numbers the pieces given anew past the pieces left out where the values tie, up from them where the smaller acts first', async () => {
      quickness(pieceAt('ゴブリン', 1, 1), 10);
      quickness(pieceAt('アリス', 2, 1), 10);
      quickness(pieceAt('荷車', 3, 1), 10);

      const down = (await call('set_turn_order', { pieces: ['アリス', 'ゴブリン'] })) as Record<string, unknown>;
      expect(down['written']).toEqual([
        { piece: 'アリス', before: 10, after: 12 },
        { piece: 'ゴブリン', before: 10, after: 11 },
      ]);
      expect(order()).toEqual(['アリス', 'ゴブリン', '荷車']);

      DataSummarySetting.instance.sortOrder = SortOrder.ASC;
      await call('set_turn_order', { pieces: ['荷車', 'ゴブリン'] });
      expect(order()).toEqual(['荷車', 'ゴブリン', 'アリス']);
    });

    it('writes a value as one typed into the inventory is written, to every item the order’s alias stands for', async () => {
      DataSummarySetting.instance.aliases = [{ name: 'イニシアティブ', candidates: ['先制値', '行動値'] }];
      DataSummarySetting.instance.sortTag = 'イニシアティブ';
      const goblin = pieceAt('ゴブリン', 1, 1);
      const goblinQuickness = quickness(goblin, 5);
      const goblinAction = DataElement.create('行動値', 5, {});
      goblin.detailDataElement!.appendChild(goblinAction);
      const bob = quickness(pieceAt('ボブ', 2, 1), 20, { type: 'numberResource', currentValue: 7 });
      quickness(pieceAt('アリス', 3, 1), 9);

      await call('set_turn_order', { pieces: ['ボブ', 'ゴブリン', 'アリス'] });

      expect(order()).toEqual(['ボブ', 'ゴブリン', 'アリス']);
      expect(bob.currentValue).toBe(9);
      expect(bob.value).toBe(20);
      expect([goblinQuickness.value, goblinAction.value]).toEqual([7, 7]);
    });

    it('refuses an order by no sheet item, a piece out of the turn order or given twice, and an item it cannot write, writing nothing', async () => {
      const goblin = quickness(pieceAt('ゴブリン', 1, 1), 3);
      const cart = pieceAt('荷車', 2, 1);
      quickness(cart, 1);
      cart.noTurn = true;
      pieceAt('アリス', 3, 1);
      const golem = pieceAt('ゴーレム', 4, 1);
      quickness(golem, '{筋力}*2', { fieldType: 'calc' });

      await expect(call('set_turn_order', { pieces: ['荷車', 'ゴブリン'] })).rejects.toThrow(
        '荷車 is not in the turn order.'
      );
      await expect(call('set_turn_order', { pieces: ['ゴブリン', 'ゴブリン'] })).rejects.toThrow(
        'ゴブリン is given more than once.'
      );
      await expect(call('set_turn_order', { pieces: ['アリス', 'ゴブリン'] })).rejects.toThrow(
        'アリス has no sheet item named 先制値, which the turn order is sorted by.'
      );
      await expect(call('set_turn_order', { pieces: ['ゴーレム', 'ゴブリン'] })).rejects.toThrow(/cannot be written/);
      DataSummarySetting.instance.sortTag = '';
      await expect(call('set_turn_order', { pieces: ['ゴブリン'] })).rejects.toThrow(/sorted by no sheet item/);
      expect(goblin.value).toBe(3);
    });

    it('puts the pieces of each side in the order given where turns go side by side, saying the sides keep their places', async () => {
      Config.instance.turnOrderMode = 'faction';
      const enemies = new Party();
      enemies.name = '敵';
      enemies.initialize();
      const goblin = pieceAt('ゴブリン', 1, 1);
      goblin.partyIdentifier = enemies.identifier;
      quickness(goblin, 12);
      const orc = pieceAt('オーク', 2, 1);
      orc.partyIdentifier = enemies.identifier;
      quickness(orc, 10);
      quickness(pieceAt('アリス', 3, 1), 8);

      const answer = (await call('set_turn_order', { pieces: ['アリス', 'オーク', 'ゴブリン'] })) as Record<
        string,
        unknown
      >;

      expect(order()).toEqual(['オーク', 'ゴブリン', 'アリス']);
      expect(answer['note']).toMatch(/sides keep the order the room takes them in/);
    });

    it('is let to the seats that may move the turn on, a player’s among them, and refused a watching seat', async () => {
      PeerCursor.myCursor.role = PeerRole.Player;
      const goblin = quickness(pieceAt('ゴブリン', 1, 1), 12);
      quickness(pieceAt('アリス', 2, 1), 10);
      await delay();
      const tool = agentToolOf('set_turn_order')!;
      expect(tool.access).toBe(agentToolOf('advance_turn')!.access);
      expect(refusalOf(tool, 'write', PeerRole.Player)).toBeNull();
      expect(refusalOf(tool, 'write', PeerRole.Guest)?.code).toBe('not_allowed');

      await call('set_turn_order', { pieces: ['アリス', 'ゴブリン'] });
      expect(order()).toEqual(['アリス', 'ゴブリン']);

      PeerCursor.myCursor.role = PeerRole.Guest;
      await expect(call('set_turn_order', { pieces: ['ゴブリン', 'アリス'] })).rejects.toThrow(
        'This seat watches the room and may not change it.'
      );
      expect(goblin.value).toBe(10);
    });

    it('counts on past the values a player’s seat reads alone, and tells nothing of a piece kept from it', async () => {
      PeerCursor.myCursor.role = PeerRole.Player;
      const lurker = pieceAt('潜む者', 1, 1);
      const lurking = quickness(lurker, 30);
      const listed = vi
        .spyOn(TestBed.inject(VisionService), 'mayBeListed')
        .mockImplementation((piece) => piece !== lurker);
      const bob = quickness(pieceAt('ボブ', 3, 1), 8);
      const alice = quickness(pieceAt('アリス', 2, 1), 10);
      await delay();

      const unseen = (await call('set_turn_order', { pieces: ['ボブ', 'アリス'] })) as Record<string, unknown>;
      expect(unseen['written']).toEqual([
        { piece: 'ボブ', before: 8, after: 10 },
        { piece: 'アリス', before: 10, after: 8 },
      ]);
      expect(unseen).not.toHaveProperty('note');
      for (const kept of ['潜む者', lurker.identifier]) expect(JSON.stringify(unseen)).not.toContain(kept);
      expect(lurking.value).toBe(30);

      listed.mockRestore();
      lurker.disclosureMode = DisclosureMode.GameMaster;
      const closed = (await call('set_turn_order', { pieces: ['アリス', 'ボブ'] })) as Record<string, unknown>;
      expect(closed['written']).toEqual([
        { piece: 'アリス', before: 8, after: 10 },
        { piece: 'ボブ', before: 10, after: 8 },
      ]);
      expect(closed['note']).toMatch(/did not come out in the order given/);
      expect([lurking.value, alice.value, bob.value]).toEqual([30, 10, 8]);
    });

    it('refuses a player’s seat a piece whose sheet it may not open, as the inventory keeps its cells, writing nothing', async () => {
      PeerCursor.myCursor.role = PeerRole.Player;
      const goblin = pieceAt('ゴブリン', 1, 1);
      goblin.disclosureMode = DisclosureMode.GameMaster;
      const kept = quickness(goblin, 12);
      const alice = quickness(pieceAt('アリス', 2, 1), 10);

      await expect(call('set_turn_order', { pieces: ['アリス', 'ゴブリン'] })).rejects.toThrow(
        'This seat may not open the sheet of ゴブリン.'
      );
      expect([kept.value, alice.value]).toEqual([12, 10]);
    });
  });

  it('puts a new piece at a square, writing its sheet and naming the items it does not have', async () => {
    const made = (await call('create_piece', {
      name: 'スケルトン',
      col: 5,
      row: 2,
      npc: true,
      values: [
        { name: 'HP', value: '15' },
        { name: '弱点', value: '殴打' },
      ],
    })) as Record<string, unknown>;

    expect(made).toMatchObject({ name: 'スケルトン', square: { col: 5, row: 2 }, npc: true, unknown_items: ['弱点'] });
    const piece = views.visiblePieces().find((each) => each.name === 'スケルトン')!;
    expect(DataElement.findElementByReference(piece.detailDataElement!, 'HP')).toMatchObject({
      value: 15,
      currentValue: 15,
    });
  });

  it('puts on a new piece a picture just added, which nobody has filed under a tag', async () => {
    ImageStorage.instance.add('fresh');

    await call('create_piece', { name: 'スケルトン', col: 5, row: 2, image: 'fresh' });

    const piece = views.visiblePieces().find((each) => each.name === 'スケルトン')!;
    expect(piece.imageFile?.identifier).toBe('fresh');
    ImageStorage.instance.delete('fresh');
  });

  it('takes a piece off the table into the shared inventory', async () => {
    const goblin = pieceAt('ゴブリン', 1, 1);

    expect(await call('remove_piece', { piece: 'ゴブリン' })).toEqual({
      removed: { id: goblin.identifier, name: 'ゴブリン' },
    });
    expect(goblin.location.name).toBe('common');
  });
});
