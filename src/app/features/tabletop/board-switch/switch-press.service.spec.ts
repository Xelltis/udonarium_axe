import { TestBed } from '@angular/core/testing';
import { BattleLaunchService } from '@axe/application/battle/battle-launch.service';
import { BattleLaunchLoaderService } from '@axe/application/battle/battle-launch-loader.service';
import { CharacterMacroService } from '@axe/application/chat/character-macro.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { RollAnswerService } from '@axe/application/dice/roll-answer.service';
import { NamedCueService } from '@axe/application/media/named-cue.service';
import { TableBgmService } from '@axe/application/media/table-bgm.service';
import { ProgressClockService } from '@axe/application/progress-clock/progress-clock.service';
import { BoardSceneService } from '@axe/application/tabletop/board-scene.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { SwitchFlagService } from '@axe/application/tabletop/switch-flag.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { Network } from '@axe/core/network/network';
import { IPeerContext } from '@axe/core/network/peer-context';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { markForChanged } from '@axe/core/sync/object-event-extension';
import { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Alarm } from '@axe/domain/alarm/alarm';
import { Card } from '@axe/domain/card/card';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { DataElement } from '@axe/domain/data/data-element';
import { BackgroundSound } from '@axe/domain/media/background-sound';
import { Jukebox } from '@axe/domain/media/jukebox';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { forgetWithheldTable, markSeatWithheld } from '@axe/domain/peer/withheld-table';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { BoardStash } from '@axe/domain/tabletop/board-switch/concealment';
import {
  defaultSwitchDefinition,
  newSwitchAction,
  SwitchAction,
  SwitchCopyPlace,
  SwitchDefinition,
  SwitchDoorMove,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import { SwitchOtherMove } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { SwitchTimer } from '@axe/domain/tabletop/board-switch/switch-nested-action';
import { SwitchRequirement, SwitchTest } from '@axe/domain/tabletop/board-switch/switch-requirement';
import { MAX_SWITCH_TIMERS } from '@axe/domain/tabletop/board-switch/switch-timer';
import { FloorPicture, MAX_FLOOR_PICTURES } from '@axe/domain/tabletop/floor-picture';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCount, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TableTrigger, triggersOn } from '@axe/domain/tabletop/table-trigger';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { DoorStyle, Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { SwitchChoiceService } from '@axe/features/tabletop/board-switch/switch-choice.service';
import { SwitchNoticeService } from '@axe/features/tabletop/board-switch/switch-notice.service';
import { SWITCH_COOLDOWN_MS, SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';
import { SwitchRoomActionsService } from '@axe/features/tabletop/board-switch/switch-room-actions.service';
import {
  SwitchTableActionsService,
  SwitchTablePress,
} from '@axe/features/tabletop/board-switch/switch-table-actions.service';
import { SwitchTimerService } from '@axe/features/tabletop/board-switch/switch-timer.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { layUpperFloor } from '@axe/testing/upper-storey';
import type { MockInstance } from 'vitest';

const GRID = 50;

describe('SwitchPressService', () => {
  let presses: SwitchPressService;
  let macro: CharacterMacroService;
  let said: string[];
  let table: GameTable;
  const tab = { plCanView: true, plCanSpeak: true, guestCanView: true, guestCanSpeak: false } as unknown as ChatTab;

  function say(text: string, delayMs = 0): SwitchAction {
    return { kind: 'say', text, delayMs, extra: {} };
  }

  function switchWith(change: Partial<SwitchDefinition>): BoardSwitch {
    const made = new BoardSwitch();
    made.initialize();
    made.write({ ...defaultSwitchDefinition(), ...change });
    return made;
  }

  /** A block one cell across standing on a cell of the table, with a switch under it. */
  function chestAt(col: number, row: number, change: Partial<SwitchDefinition>): BoardSwitch {
    const chest = Terrain.create('宝箱', 1, 1, 1, '', '');
    chest.location = { name: 'table', x: col * GRID, y: row * GRID } as never;
    const made = switchWith(change);
    chest.appendChild(made);
    return made;
  }

  function speakAs(col: number, row: number): GameCharacter {
    const hero = GameCharacter.create('勇者', 1, '');
    hero.location = { name: 'table', x: col * GRID, y: row * GRID } as never;
    TestBed.inject(ChatSpeakerService).set(hero.identifier);
    return hero;
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor().role = PeerRole.Player;
    table = new GameTable();
    table.width = 12;
    table.height = 12;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    presses = TestBed.inject(SwitchPressService);
    await presses.fetchRunAhead();
    macro = TestBed.inject(CharacterMacroService);
    said = [];
    vi.spyOn(macro, 'currentTab').mockReturnValue(tab);
    vi.spyOn(macro, 'sendAsSelf').mockImplementation(async (line) => {
      said.push(`self:${line}`);
      return null;
    });
    vi.spyOn(macro, 'sendAsCharacter').mockImplementation(async (character, line) => {
      said.push(`${character.name}:${line}`);
      return null;
    });
    vi.spyOn(macro, 'sendAsNamed').mockImplementation(async (name, line) => {
      said.push(`named ${name}:${line}`);
      return null;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    ImageStorage.instance.delete('lit-map');
    PeerCursor.myCursor = null!;
  });

  it('does what the switch says in order, waiting as long as each thing asks after the one before', async () => {
    vi.useFakeTimers();
    vi.spyOn(TestBed.inject(NamedCueService), 'playSound').mockImplementation((name) => {
      said.push(`sound:${name}`);
      return true;
    });
    const lever = switchWith({
      actions: [say('one', 3000), { kind: 'sound', name: 'bell', delayMs: 500, extra: {} }, say('two', 1000)],
    });

    const pressing = presses.press(lever);
    await vi.advanceTimersByTimeAsync(0);
    expect(said).toEqual(['self:one']);

    await vi.advanceTimersByTimeAsync(500);
    expect(said).toEqual(['self:one', 'sound:bell']);

    await vi.advanceTimersByTimeAsync(1000);
    expect(said).toEqual(['self:one', 'sound:bell', 'self:two']);
    await expect(pressing).resolves.toBe('pressed');
  });

  it('starts what the switch does as it is pressed, once the code for it has been fetched', async () => {
    await presses.fetchRunAhead();
    const lever = switchWith({ actions: [say('one')] });

    const pressing = presses.press(lever);

    expect(said).toEqual(['self:one']);
    await expect(pressing).resolves.toBe('pressed');
  });

  it('ignores a press while the switch is still going, however long it goes on for', async () => {
    vi.useFakeTimers();
    const lever = switchWith({ actions: [say('one'), say('two', SWITCH_COOLDOWN_MS * 2)] });

    const first = presses.press(lever);
    await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS + 100);

    expect(await presses.press(lever)).toBe('busy');
    await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
    await expect(first).resolves.toBe('pressed');
    expect(said).toEqual(['self:one', 'self:two']);
  });

  it('ignores a press for a moment after the last one, so a double click presses once', async () => {
    vi.useFakeTimers();
    const lever = switchWith({ actions: [say('one')] });

    expect(await presses.press(lever)).toBe('pressed');
    expect(await presses.press(lever)).toBe('busy');
    await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);

    expect(await presses.press(lever)).toBe('pressed');
    expect(said).toEqual(['self:one', 'self:one']);
  });

  it('speaks as the piece the presser has picked in the chat, where they have one', async () => {
    speakAs(0, 0);

    await presses.press(switchWith({ actions: [say('1d100<={目星}')] }));

    expect(said).toEqual(['勇者:1d100<={目星}']);
  });

  it('speaks under the name of what it sits on, else its own label, where it speaks for itself', async () => {
    await presses.press(chestAt(1, 1, { speaker: 'host', label: 'lever', actions: [say('creak')] }));
    await presses.press(switchWith({ speaker: 'host', label: 'lever', actions: [say('creak')] }));

    expect(said).toEqual(['named 宝箱:creak', 'named lever:creak']);
  });

  it('speaks under a mark alone for what keeps its name from some seat, and under a note by its title', async () => {
    const villain = GameCharacter.create('黒幕', 1, '');
    villain.location = { name: 'table', x: GRID, y: GRID } as never;
    villain.hideName = true;
    const whisper = switchWith({ speaker: 'host', label: 'lever', actions: [say('ふふふ')] });
    villain.appendChild(whisper);
    const note = TextNote.create('立て札', '北へ');
    note.location = { name: 'table', x: GRID, y: GRID } as never;
    const sign = switchWith({ speaker: 'host', actions: [say('読んだ')] });
    note.appendChild(sign);

    await presses.press(whisper);
    await presses.press(sign);

    expect(said).toEqual(['named ？？？:ふふふ', 'named 立て札:読んだ']);
  });

  it('writes a system line in the tab where it speaks as the room', async () => {
    const system = vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemMessageToTab').mockReturnValue(null!);

    await presses.press(switchWith({ speaker: 'system', actions: [say('the floor gives way')] }));

    expect(system).toHaveBeenCalledWith(tab, 'the floor gives way');
  });

  it('says its lines as the game master’s words, whoever presses it, for each way it speaks', async () => {
    const asked: unknown[] = [];
    for (const send of ['sendAsSelf', 'sendAsCharacter', 'sendAsNamed'] as const) {
      vi.spyOn(macro, send).mockImplementation(async (...args: unknown[]) => {
        asked.push(args[args.length - 1]);
        return null;
      });
    }
    const chat = TestBed.inject(ChatMessageService);
    const marked: boolean[] = [];
    vi.spyOn(chat, 'sendSystemMessageToTab').mockImplementation(() => {
      marked.push((chat as unknown as { mastersWordsDepth: number }).mastersWordsDepth > 0);
      return null!;
    });

    await presses.press(switchWith({ speaker: 'host', label: 'lever', actions: [say('解錠：目標値13')] }));
    await presses.press(switchWith({ speaker: 'system', actions: [say('解錠：目標値13')] }));

    expect(asked).toEqual([expect.objectContaining({ mastersWords: true })]);
    expect(marked).toEqual([true]);
  });

  it('turns a watcher away without saying anything', async () => {
    PeerCursor.myCursor.role = PeerRole.Guest;

    expect(await presses.press(switchWith({ actions: [say('hi')] }))).toBe('watching');
    expect(said).toEqual([]);
  });

  it('turns a watcher away from a switch left open to watchers on a room server, which would take it back', async () => {
    PeerCursor.myCursor.role = PeerRole.Guest;
    const open = switchWith({ guests: true, actions: [say('hi')] });
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');

    expect(await presses.press(open)).toBe('watching');
    expect(said).toEqual([]);
  });

  it('plays an effect on the piece the presser speaks as, and on nobody where they speak as themselves', async () => {
    const effect = vi.spyOn(TestBed.inject(NamedCueService), 'playEffect').mockReturnValue(true);
    const sparkle = { kind: 'effect' as const, name: 'sparkle', delayMs: 0, extra: {} };

    await presses.press(switchWith({ actions: [sparkle] }));
    const hero = speakAs(0, 0);
    await presses.press(switchWith({ actions: [sparkle] }));

    expect(effect).toHaveBeenNthCalledWith(1, 'sparkle', []);
    expect(effect).toHaveBeenNthCalledWith(2, 'sparkle', [hero]);
  });

  it('plays the battle stage for the lineup, asking the piece the presser speaks as to strike', async () => {
    const playLineup = vi.fn();
    vi.spyOn(TestBed.inject(BattleLaunchLoaderService), 'load').mockResolvedValue({
      playLineup,
    } as unknown as BattleLaunchService);
    const hero = speakAs(0, 0);

    await presses.press(switchWith({ actions: [{ kind: 'battle', delayMs: 0, extra: {} }] }));

    expect(playLineup).toHaveBeenCalledWith(hero, 'everywhere');
  });

  it('goes on with the rest where one thing goes wrong, and says beside the pointer which thing it was', async () => {
    vi.spyOn(TestBed.inject(NamedCueService), 'launchCutIn').mockImplementation(() => {
      throw new Error('no cut-in');
    });
    const told = vi.spyOn(TestBed.inject(SwitchNoticeService), 'showAtPointer');

    const outcome = await presses.press(
      switchWith({ actions: [{ kind: 'cutIn', name: 'boom', delayMs: 0, extra: {} }, say('after')] })
    );

    expect(outcome).toBe('pressed');
    expect(said).toEqual(['self:after']);
    expect(told).toHaveBeenCalledTimes(1);
    expect(told.mock.calls[0][0]).toContain('カットイン');
  });

  describe('how often it can be pressed', () => {
    it('is used up by the first press where it goes once, written down before it does anything', async () => {
      vi.useFakeTimers();
      const chest = switchWith({ repeat: 'once', actions: [say('opened', 0), say('later', 1000)] });

      const pressing = presses.press(chest);
      expect(chest.spent).toBe(true);
      await vi.advanceTimersByTimeAsync(1000 + SWITCH_COOLDOWN_MS);
      await pressing;

      expect(await presses.press(chest)).toBe('spent');
      expect(said).toEqual(['self:opened', 'self:later']);
    });

    it('goes once for each piece where it goes once a piece', async () => {
      vi.useFakeTimers();
      const chest = switchWith({ repeat: 'oncePerPiece', actions: [say('searched')] });
      speakAs(0, 0);

      expect(await presses.press(chest)).toBe('pressed');
      await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
      expect(await presses.press(chest)).toBe('spent');

      speakAs(0, 0);
      await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
      expect(await presses.press(chest)).toBe('pressed');
    });

    it('lets the master try it out without spending it, however often', async () => {
      vi.useFakeTimers();
      const chest = switchWith({ repeat: 'once', actions: [say('opened')] });
      expect(await presses.press(chest)).toBe('pressed');
      await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
      PeerCursor.myCursor.role = PeerRole.GameMaster;

      expect(await presses.press(chest, { trial: true })).toBe('pressed');
      expect(chest.spent).toBe(true);
    });
  });

  describe('going on and off by turns', () => {
    const lever = (change: Partial<SwitchDefinition> = {}) =>
      switchWith({ flow: 'toggle', actions: [say('on')], offActions: [say('off')], ...change });

    it('does what it does as it goes on, then as it goes off, turning over before it does anything', async () => {
      vi.useFakeTimers();
      const held = lever();

      const pressing = presses.press(held);
      expect(held.isOn).toBe(true);
      await pressing;
      await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
      await presses.press(held);
      await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
      await presses.press(held);

      expect(said).toEqual(['self:on', 'self:off', 'self:on']);
      expect(held.isOn).toBe(true);
    });

    it('counts going on and then off as one press, written down as it goes off', async () => {
      vi.useFakeTimers();
      const held = lever({ repeat: 'once' });

      expect(await presses.press(held)).toBe('pressed');
      expect(held.spent).toBe(false);
      await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
      expect(await presses.press(held)).toBe('pressed');
      expect(held.spent).toBe(true);
      await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);

      expect(await presses.press(held)).toBe('spent');
      expect(said).toEqual(['self:on', 'self:off']);
    });

    it('turns over for the master trying it out, without counting it', async () => {
      vi.useFakeTimers();
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      const held = lever({ repeat: 'once' });

      await presses.press(held, { trial: true });
      await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
      await presses.press(held, { trial: true });

      expect(said).toEqual(['self:on', 'self:off']);
      expect([held.isOn, held.spent]).toEqual([false, false]);
    });
  });

  describe('what it asks of the room and of the presser', () => {
    const flagAtLeast = (name: string, value: number): SwitchRequirement => ({
      kind: 'flag',
      name,
      compare: 'ge',
      value,
      extra: {},
    });
    const keys = (value: number, consume: number): SwitchRequirement => ({
      kind: 'sheet',
      name: '鍵',
      compare: 'ge',
      value,
      consume,
      extra: {},
    });

    function keyring(hero: GameCharacter, count: number): DataElement {
      const held = DataElement.create('鍵', count, {});
      hero.detailDataElement!.appendChild(held);
      return held;
    }

    it('adds to, takes from and sets a flag of the room, making it the first time it is changed', async () => {
      vi.useFakeTimers();
      const flags = TestBed.inject(SwitchFlagService);
      const flag = (move: 'add' | 'subtract' | 'set', value: number): SwitchAction =>
        ({ kind: 'flag', name: 'レバー', move, value, delayMs: 0, extra: {} }) as SwitchAction;
      const add = switchWith({ actions: [flag('add', 2)] });
      const take = switchWith({ actions: [flag('subtract', 5)] });
      const set = switchWith({ actions: [flag('set', 9)] });

      expect(flags.flags()).toEqual([]);
      await presses.press(add);
      expect(flags.valueOf('レバー')).toBe(2);
      await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
      await presses.press(add);
      await presses.press(take);
      expect(flags.valueOf('レバー')).toBe(-1);
      await presses.press(set);

      expect(flags.valueOf('レバー')).toBe(9);
      expect(flags.flags()).toHaveLength(1);
    });

    it('opens only once the flag reaches what it asks for, the master held to it too', async () => {
      vi.useFakeTimers();
      const flags = TestBed.inject(SwitchFlagService);
      const door = switchWith({ requires: [flagAtLeast('レバー', 3)], actions: [say('open')] });

      expect(await presses.press(door)).toBe('unmet');
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      expect(await presses.press(door)).toBe('unmet');
      flags.change('レバー', 'set', 3);

      expect(await presses.press(door)).toBe('pressed');
      expect(said).toEqual(['self:open']);
    });

    it('takes a key from the presser’s piece as the lock opens, and turns away a piece with none', async () => {
      vi.useFakeTimers();
      const chest = switchWith({ requires: [keys(1, 1)], actions: [say('opened')] });
      const hero = speakAs(0, 0);
      const ring = keyring(hero, 2);

      expect(await presses.press(chest)).toBe('pressed');
      expect(Number(ring.value)).toBe(1);
      await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
      expect(await presses.press(chest)).toBe('pressed');
      expect(Number(ring.value)).toBe(0);
      await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);

      expect(await presses.press(chest)).toBe('unmet');
      expect(Number(ring.value)).toBe(0);
      expect(said).toEqual(['勇者:opened', '勇者:opened']);
    });

    it('asks for a piece where it asks something of the sheet, and takes nothing on the master’s trial', async () => {
      const chest = switchWith({ requires: [keys(1, 1)], actions: [say('opened')] });

      expect(await presses.press(chest)).toBe('noPiece');

      PeerCursor.myCursor.role = PeerRole.GameMaster;
      const ring = keyring(speakAs(0, 0), 1);
      expect(await presses.press(chest, { trial: true })).toBe('pressed');
      expect(Number(ring.value)).toBe(1);
    });

    it('tells a press turned away for what it asks in the master’s words, where written, and the usual ones otherwise', () => {
      const own = switchWith({ refusal: ' 鍵がかかっている ', requires: [keys(1, 1)] });
      const plain = switchWith({ requires: [keys(1, 1)] });
      const t = (key: string) => presses.refusalWords(key as never, plain);

      expect(presses.refusalWords('unmet', own)).toBe('鍵がかかっている');
      expect(presses.refusalWords('unmet', plain)).toBe(t('unmet'));
      expect(presses.refusalWords('unmet', null)).toBe(t('unmet'));
      expect(presses.refusalWords('spent', own)).toBe(t('spent'));
      expect(t('unmet')).not.toBe(t('spent'));
    });

    it('turns away a switch stopped from working, until it is let work again', async () => {
      const held = switchWith({ actions: [say('creak')] });
      held.disabled = true;

      expect(await presses.press(held)).toBe('disabled');
      held.disabled = false;
      expect(await presses.press(held)).toBe('pressed');
    });
  });

  describe('setting other switches going', () => {
    function other(target: BoardSwitch, move: SwitchOtherMove, delayMs = 0): SwitchAction {
      const host = target.parent!;
      return {
        kind: 'switch',
        target: { identifier: host.identifier, name: '', face: target.face },
        move,
        delayMs,
        extra: {},
      } as SwitchAction;
    }

    it('presses another switch as the presser, without asking where they stand, but held to its count', async () => {
      vi.useFakeTimers();
      speakAs(0, 0);
      const door = chestAt(9, 9, { range: 1, repeat: 'once', actions: [say('door opens')] });
      const lever = chestAt(0, 1, { actions: [other(door, 'press')] });

      await presses.press(lever);
      expect(said).toEqual(['勇者:door opens']);
      expect(door.spent).toBe(true);
      await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
      await presses.press(lever);

      expect(said).toEqual(['勇者:door opens']);
    });

    it('stops another switch working, lets it work again, and forgets its presses', async () => {
      const door = chestAt(5, 5, { repeat: 'once', actions: [say('door')] });
      door.spent = true;
      door.on = true;
      const stop = chestAt(1, 1, { actions: [other(door, 'disable')] });
      const start = chestAt(2, 1, { actions: [other(door, 'enable')] });
      const reset = chestAt(3, 1, { actions: [other(door, 'reset')] });

      await presses.press(stop);
      expect(door.isDisabled).toBe(true);
      await presses.press(start);
      expect(door.isDisabled).toBe(false);
      await presses.press(reset);

      expect([door.spent, door.isOn]).toEqual([false, false]);
    });

    it('leaves a switch stopped from working alone, and passes over one nothing answers to', async () => {
      const door = chestAt(5, 5, { actions: [say('door')] });
      door.disabled = true;
      const lever = chestAt(1, 1, {
        actions: [
          other(door, 'press'),
          {
            kind: 'switch',
            target: { identifier: 'gone', name: '無い', face: '' },
            move: 'press',
            delayMs: 0,
            extra: {},
          },
          say('lever'),
        ] as SwitchAction[],
      });

      expect(await presses.press(lever)).toBe('pressed');
      expect(said).toEqual(['self:lever']);
    });

    it('stops where two switches press each other, and goes five deep at most past the one pressed', async () => {
      const ping = chestAt(1, 1, { actions: [say('ping')] });
      const pong = chestAt(2, 1, { actions: [say('pong'), other(ping, 'press')] });
      ping.write({ ...ping.def, actions: [say('ping'), other(pong, 'press')] });

      await presses.press(ping);
      expect(said).toEqual(['self:ping', 'self:pong']);

      said.length = 0;
      const links = Array.from({ length: 8 }, (_, index) => chestAt(index, 6, { actions: [say(`link${index}`)] }));
      links.forEach((link, index) => {
        if (index + 1 < links.length)
          link.write({ ...link.def, actions: [say(`link${index}`), other(links[index + 1], 'press')] });
      });
      await presses.press(links[0]);

      expect(said).toEqual(['self:link0', 'self:link1', 'self:link2', 'self:link3', 'self:link4', 'self:link5']);
    });
  });

  describe('where it has to be pressed from', () => {
    it('lets a piece standing within reach press it, and turns one farther off away', async () => {
      vi.useFakeTimers();
      const chest = chestAt(5, 5, { range: 2, actions: [say('opened')] });

      speakAs(7, 3);
      expect(await presses.press(chest)).toBe('pressed');

      speakAs(8, 5);
      await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
      expect(await presses.press(chest)).toBe('tooFar');
    });

    it('is out of the reach of a piece standing right over it, on the floor of the storey above', async () => {
      layUpperFloor(TableSelecter.instance.viewTable!, { col: 0, row: 0, width: 10, height: 10 });
      const chest = chestAt(5, 5, { range: 2, actions: [say('opened')] });
      speakAs(5, 4).posZ = 2 * GRID;
      expect(await presses.press(chest)).toBe('tooFar');
      speakAs(5, 4);
      expect(await presses.press(chest)).toBe('pressed');
    });

    it('measures the reach from the piece named as pressing it, not the chat’s, speaks as it and counts its press', async () => {
      vi.useFakeTimers();
      const chest = chestAt(5, 5, { range: 1, repeat: 'oncePerPiece', actions: [say('opened')] });
      const speaker = speakAs(9, 9);
      const walker = GameCharacter.create('歩き手', 1, '');
      walker.location = { name: 'table', x: 5 * GRID, y: 4 * GRID } as never;

      expect(await presses.press(chest)).toBe('tooFar');
      expect(await presses.press(chest, { presser: walker })).toBe('pressed');
      expect(said).toEqual(['歩き手:opened']);

      await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
      expect(await presses.press(chest, { presser: walker })).toBe('spent');
      speaker.location = { name: 'table', x: 5 * GRID, y: 6 * GRID } as never;
      expect(await presses.press(chest)).toBe('pressed');
    });

    it('turns away somebody with no piece on the table, but not the master', async () => {
      const chest = chestAt(5, 5, { range: 1, actions: [say('opened')] });

      expect(await presses.press(chest)).toBe('noPiece');

      PeerCursor.myCursor.role = PeerRole.GameMaster;
      expect(await presses.press(chest)).toBe('pressed');
    });

    it('turns away somebody who cannot see it, where it has to be seen', async () => {
      const grid = cellGridOf(table.width, table.height, GRID, GridType.SQUARE);
      const seen = new CellBits(cellCount(grid));
      seen.set(cellIndexOf(grid, 1, 1));
      vi.spyOn(TestBed.inject(VisionService), 'overlayVision').mockReturnValue({ visible: seen } as never);

      expect(await presses.press(chestAt(5, 5, { needsSight: true, actions: [say('hidden')] }))).toBe('unseen');
      expect(await presses.press(chestAt(1, 1, { needsSight: true, actions: [say('in view')] }))).toBe('pressed');
    });
  });

  describe('set off by a piece coming near', () => {
    it('asks neither how near the piece stands nor whether the switch is seen, but still what it asks for', async () => {
      vi.useFakeTimers();
      const grid = cellGridOf(table.width, table.height, GRID, GridType.SQUARE);
      vi.spyOn(TestBed.inject(VisionService), 'overlayVision').mockReturnValue({
        visible: new CellBits(cellCount(grid)),
      } as never);
      const walker = GameCharacter.create('歩き手', 1, '');
      walker.location = { name: 'table', x: 9 * GRID, y: 9 * GRID } as never;
      const chest = chestAt(5, 5, { range: 1, needsSight: true, actions: [say('opened')] });
      const locked = chestAt(6, 6, {
        requires: [{ kind: 'flag', name: '鍵', compare: 'ge', value: 1, extra: {} }],
        actions: [say('unlocked')],
      });

      expect(await presses.press(chest, { presser: walker })).toBe('tooFar');
      expect(await presses.press(chest, { presser: walker, approach: true })).toBe('pressed');
      expect(await presses.press(locked, { presser: walker, approach: true })).toBe('unmet');
      expect(said).toEqual(['歩き手:opened']);
    });
  });

  describe('what it does to the table', () => {
    it('brings back what the master put out of sight, and puts out of sight what it names', async () => {
      const concealment = TestBed.inject(ConcealmentService);
      const door = Terrain.create('隠し扉', 1, 1, 2, '', '');
      table.appendChild(door);
      concealment.conceal(door);
      const goblin = GameCharacter.create('ゴブリン', 1, '');
      goblin.location = { name: 'table', x: 0, y: 0 } as never;

      await presses.press(
        switchWith({
          actions: [
            {
              kind: 'reveal',
              target: { identifier: door.identifier, name: '隠し扉' },
              copy: false,
              count: 1,
              place: 'origin',
              delayMs: 0,
              extra: {},
            },
            { kind: 'conceal', target: { identifier: 'elsewhere', name: 'ゴブリン' }, delayMs: 0, extra: {} },
          ],
        })
      );

      expect(table.terrains).toContain(door);
      expect(concealment.isConcealed(goblin)).toBe(true);
    });

    it('leaves a picture laid on the floor out of sight on a table that lays as many as it may, and tells the presser', async () => {
      const concealment = TestBed.inject(ConcealmentService);
      const map = FloorPicture.create('隠し部屋', 'map', 4, 4);
      table.appendChild(map);
      concealment.conceal(map);
      while (table.floorPictures.length < MAX_FLOOR_PICTURES)
        table.appendChild(FloorPicture.create('敷物', 'rug', 1, 1));

      await presses.press(
        switchWith({
          actions: [
            {
              kind: 'reveal',
              target: { identifier: map.identifier, name: '隠し部屋' },
              copy: false,
              count: 1,
              place: 'origin',
              delayMs: 0,
              extra: {},
            },
          ],
        })
      );

      expect(concealment.isConcealed(map)).toBe(true);
      expect(TestBed.inject(SnackbarService).current()?.message).toContain(String(MAX_FLOOR_PICTURES));
    });

    it('takes away the block it sits on once everything else is done, but not on a trial', async () => {
      vi.useFakeTimers();
      const chest = chestAt(3, 3, { actions: [{ kind: 'removeSelf', delayMs: 0, extra: {} }, say('opened', 500)] });
      const block = chest.parent as Terrain;
      PeerCursor.myCursor.role = PeerRole.GameMaster;

      const trial = presses.press(chest, { trial: true });
      await vi.advanceTimersByTimeAsync(500);
      await trial;
      expect(ObjectStore.instance.get(block.identifier)).toBe(block);

      await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
      const pressing = presses.press(chest);
      await vi.advanceTimersByTimeAsync(0);
      expect(ObjectStore.instance.get(block.identifier)).toBe(block);
      await vi.advanceTimersByTimeAsync(500);
      await pressing;

      expect(said).toEqual(['self:opened', 'self:opened']);
      expect(ObjectStore.instance.get(block.identifier)).toBeFalsy();
    });

    it('puts away painted ground it sits on rather than taking it off the map', async () => {
      const ground = new TableTrigger();
      ground.initialize();
      table.appendChild(ground);
      const made = switchWith({ actions: [{ kind: 'removeSelf', delayMs: 0, extra: {} }] });
      ground.appendChild(made);

      await presses.press(made);

      expect(made.retired).toBe(true);
      expect(triggersOn(table)).toContain(ground);
    });
  });

  describe('working a door', () => {
    let played: MockInstance<(typeof SoundEffect)['play']>;
    let told: MockInstance<SwitchNoticeService['showAtPointer']>;

    function doorOn(parent: GameTable | ObjectNode, col: number, row: number, name: string, pictured = true): Terrain {
      const door = Terrain.create(name, 1, 1, 2, pictured ? 'wall.png' : '', pictured ? 'floor.png' : '');
      door.doorStyle = DoorStyle.SWING;
      door.location = { name: 'table', x: col * GRID, y: row * GRID } as never;
      parent.appendChild(door);
      return door;
    }

    function leverFor(door: { identifier: string; name: string }, move: SwitchDoorMove): BoardSwitch {
      const target = { identifier: door.identifier, name: door.name };
      return switchWith({ actions: [{ kind: 'door', target, move, delayMs: 0, extra: {} }] });
    }

    beforeEach(() => {
      played = vi.spyOn(SoundEffect, 'play').mockImplementation(() => undefined);
      told = vi.spyOn(TestBed.inject(SwitchNoticeService), 'showAtPointer');
    });

    it('opens, shuts and turns a locked door for a player on a square and a hex table, leaving it locked, with the sound a hand makes', async () => {
      for (const gridType of [GridType.SQUARE, GridType.HEX_VERTICAL]) {
        table.gridType = gridType;
        const gate = doorOn(table, 3, 3, `鉄格子${gridType}`);
        gate.isDoorLocked = true;

        expect(await presses.press(leverFor(gate, 'open'))).toBe('pressed');
        expect(gate.isDoorOpen).toBe(true);
        expect(played).toHaveBeenLastCalledWith(PresetSound.unlock);

        await presses.press(leverFor(gate, 'close'));
        expect(gate.isDoorOpen).toBe(false);
        expect(played).toHaveBeenLastCalledWith(PresetSound.lock);

        await presses.press(leverFor(gate, 'toggle'));
        expect(gate.isDoorOpen).toBe(true);
        expect(gate.isDoorLocked).toBe(true);
      }
    });

    it('works a door of glass the presser is not shown, for a watcher the switch lets press it', async () => {
      PeerCursor.myCursor.role = PeerRole.Guest;
      const glass = doorOn(table, 2, 2, 'ガラスの扉', false);
      glass.isDoorLocked = true;
      const lever = leverFor(glass, 'open');
      lever.write({ ...lever.def, guests: true });

      expect(await presses.press(lever)).toBe('pressed');
      expect(glass.isDoorOpen).toBe(true);
    });

    it('finds the door by its name where it was chosen in another room', async () => {
      const gate = doorOn(table, 3, 3, '鉄格子');

      await presses.press(leverFor({ identifier: 'from-another-room', name: '鉄格子' }, 'open'));

      expect(gate.isDoorOpen).toBe(true);
    });

    it('leaves alone, without a word, a door put out of sight, one taken away, one made into no door and one on another table', async () => {
      const concealment = TestBed.inject(ConcealmentService);
      const hidden = doorOn(table, 1, 1, '扉');
      concealment.conceal(hidden);
      const namesake = doorOn(table, 5, 5, '扉');
      const gone = doorOn(table, 2, 2, '崩れた扉');
      const goneRef = { identifier: gone.identifier, name: gone.name };
      gone.destroy();
      const wall = doorOn(table, 3, 3, '塞いだ扉');
      wall.setDoor(DoorStyle.NONE);
      const cellar = new GameTable();
      cellar.initialize();
      const below = doorOn(cellar, 1, 1, '地下の扉');

      for (const target of [hidden, goneRef, wall, below]) {
        expect(await presses.press(leverFor(target, 'open'))).toBe('pressed');
      }

      expect([hidden, namesake, wall, below].map((door) => door.isDoorOpen)).toEqual([false, false, false, false]);
      expect(played).not.toHaveBeenCalled();
      expect(told).not.toHaveBeenCalled();
    });

    it('does nothing for a door action that names no door, and goes on with the rest', async () => {
      const gate = doorOn(table, 3, 3, '鉄格子');

      await presses.press(
        switchWith({
          actions: [
            { kind: 'door', target: { identifier: '', name: '' }, move: 'open', delayMs: 0, extra: {} },
            say('after'),
          ],
        })
      );

      expect(gate.isDoorOpen).toBe(false);
      expect(said).toEqual(['self:after']);
    });

    it('opens a door a reveal before it in the same switch brought back', async () => {
      const hidden = doorOn(table, 1, 1, '隠し扉');
      TestBed.inject(ConcealmentService).conceal(hidden);
      const ref = { identifier: hidden.identifier, name: '隠し扉' };

      await presses.press(
        switchWith({
          actions: [
            { kind: 'reveal', target: ref, copy: false, count: 1, place: 'origin', delayMs: 0, extra: {} },
            { kind: 'door', target: ref, move: 'open', delayMs: 0, extra: {} },
          ],
        })
      );

      expect(table.terrains).toContain(hidden);
      expect(hidden.isDoorOpen).toBe(true);
    });
  });

  it('passes over an action it does not know without a word and does the rest, as every version before it does', async () => {
    const told = vi.spyOn(TestBed.inject(SwitchNoticeService), 'showAtPointer');

    await presses.press(
      switchWith({
        actions: [
          say('before'),
          { kind: 'unknown', raw: { kind: 'door', target: { identifier: 'x', name: '扉' } }, delayMs: 0, extra: {} },
          say('after'),
        ],
      })
    );

    expect(said).toEqual(['self:before', 'self:after']);
    expect(told).not.toHaveBeenCalled();
  });

  describe('calling pieces up', () => {
    /** A copy made the way cloning makes one, since a saved piece cannot be read back in this test runner. */
    function copiesOf(template: GameCharacter): void {
      vi.spyOn(template, 'clone').mockImplementation(() => GameCharacter.create(template.name, template.size, ''));
    }

    function onTable(name: string): GameCharacter[] {
      return ObjectStore.instance
        .getObjects<GameCharacter>(GameCharacter)
        .filter((piece) => piece.name === name && piece.location.name === 'table');
    }

    it('sets down as many copies as asked for round the switch, on free ground, leaving the template where it is', async () => {
      const goblin = GameCharacter.create('ゴブリン', 1, '');
      goblin.location = { name: 'graveyard', x: 0, y: 0 } as never;
      copiesOf(goblin);
      const blocker = GameCharacter.create('岩', 1, '');
      blocker.location = { name: 'table', x: 5 * GRID, y: 5 * GRID } as never;

      await presses.press(
        chestAt(5, 5, {
          actions: [
            {
              kind: 'spawn',
              target: { identifier: goblin.identifier, name: 'ゴブリン' },
              count: 3,
              place: 'host',
              delayMs: 0,
              extra: {},
            },
          ],
        })
      );

      const called = onTable('ゴブリン');
      expect(called).toHaveLength(3);
      const cells = called.map((piece) => `${piece.location.x / GRID},${piece.location.y / GRID}`);
      expect(new Set(cells).size).toBe(3);
      expect(cells).not.toContain('5,5');
      expect(goblin.location.name).toBe('graveyard');
    });

    it('sets copies down on the storey of the switch', async () => {
      layUpperFloor(TableSelecter.instance.viewTable!, { col: 4, row: 4, width: 3, height: 3 });
      const goblin = GameCharacter.create('ゴブリン', 1, '');
      goblin.location = { name: 'graveyard', x: 0, y: 0 } as never;
      copiesOf(goblin);
      const target = { identifier: goblin.identifier, name: 'ゴブリン' };
      const actions = [{ kind: 'spawn', target, count: 2, place: 'host', delayMs: 0, extra: {} }] as never;

      const press = chestAt(5, 5, { actions });
      (press.parent as Terrain).storey = '2';
      await presses.press(press);

      expect(onTable('ゴブリン').map(({ posZ }) => posZ)).toEqual([2 * GRID, 2 * GRID]);
    });

    it('sets a creature of many parts out whole, each part copied once the last is out of the graveyard and stood on its middle', async () => {
      const dragon = GameCharacter.create('竜', 3, '');
      dragon.location = { name: 'graveyard', x: 0, y: 0 } as never;
      copiesOf(dragon);
      const copiedSoFar: GameCharacter[] = [];
      const leftInGraveyard: number[] = [];
      const arms = [0, 1].map(() => {
        const arm = GameCharacter.create('腕', 1, '');
        arm.location = { name: 'graveyard', x: 0, y: 0 } as never;
        arm.ridingOn = dragon.identifier;
        arm.rideSeat = 'part';
        vi.spyOn(arm, 'clone').mockImplementation(() => {
          leftInGraveyard.push(copiedSoFar.filter((one) => one.location.name === 'graveyard').length);
          const copy = GameCharacter.create(`腕_${copiedSoFar.length + 2}`, 1, '');
          copy.location = { name: 'graveyard', x: 0, y: 0 } as never;
          copy.rideSeat = 'part';
          copiedSoFar.push(copy);
          return copy as never;
        });
        return arm;
      });

      await presses.press(
        chestAt(5, 5, {
          actions: [
            {
              kind: 'spawn',
              target: { identifier: dragon.identifier, name: '竜' },
              count: 1,
              place: 'host',
              delayMs: 0,
              extra: {},
            },
          ],
        })
      );

      const [copy] = onTable('竜');
      const copiedArms = ObjectStore.instance
        .getObjects<GameCharacter>(GameCharacter)
        .filter((piece) => piece.ridingOn === copy.identifier);
      expect(copiedArms.map((arm) => arm.name).sort()).toEqual(['腕_2', '腕_3']);
      expect(leftInGraveyard).toEqual([0, 0]);
      for (const arm of copiedArms) {
        expect(arm.location).toMatchObject({ name: 'table', x: copy.location.x + GRID, y: copy.location.y + GRID });
      }
      expect(arms.map((arm) => arm.location.name)).toEqual(['graveyard', 'graveyard']);
    });

    it('has each copy out of the graveyard before the next is made, so each is numbered after the last', async () => {
      const goblin = GameCharacter.create('ゴブリン', 1, '');
      goblin.location = { name: 'graveyard', x: 0, y: 0 } as never;
      const made: GameCharacter[] = [];
      const leftInGraveyard: number[] = [];
      vi.spyOn(goblin, 'clone').mockImplementation(() => {
        leftInGraveyard.push(made.filter((copy) => copy.location.name === 'graveyard').length);
        const copy = GameCharacter.create(goblin.name, goblin.size, '');
        copy.location = { name: 'graveyard', x: 0, y: 0 } as never;
        made.push(copy);
        return copy;
      });

      await presses.press(
        chestAt(5, 5, {
          actions: [
            {
              kind: 'spawn',
              target: { identifier: goblin.identifier, name: 'ゴブリン' },
              count: 3,
              place: 'host',
              delayMs: 0,
              extra: {},
            },
          ],
        })
      );

      expect(leftInGraveyard).toEqual([0, 0, 0]);
      expect(onTable('ゴブリン')).toHaveLength(3);
    });

    it('sets them down round the presser’s piece where asked to, finding the template by name', async () => {
      const goblin = GameCharacter.create('ゴブリン', 1, '');
      goblin.location = { name: 'graveyard', x: 0, y: 0 } as never;
      copiesOf(goblin);
      speakAs(1, 1);

      await presses.press(
        chestAt(9, 9, {
          actions: [
            {
              kind: 'spawn',
              target: { identifier: 'elsewhere', name: 'ゴブリン' },
              count: 1,
              place: 'presser',
              delayMs: 0,
              extra: {},
            },
          ],
        })
      );

      const [called] = onTable('ゴブリン');
      expect(Math.abs(called.location.x / GRID - 1)).toBeLessThanOrEqual(1);
      expect(Math.abs(called.location.y / GRID - 1)).toBeLessThanOrEqual(1);
    });

    it('puts the copies the same press called up in the turn order, and no other piece of the name', async () => {
      const goblin = GameCharacter.create('ゴブリン', 1, '');
      goblin.location = { name: 'graveyard', x: 0, y: 0 } as never;
      goblin.noTurn = true;
      vi.spyOn(goblin, 'clone').mockImplementation(() => {
        const copy = GameCharacter.create(goblin.name, goblin.size, '');
        copy.noTurn = goblin.noTurn;
        return copy;
      });
      const waiting = GameCharacter.create('ゴブリン', 1, '');
      waiting.location = { name: 'table', x: 0, y: 0 } as never;
      waiting.noTurn = true;

      await presses.press(
        chestAt(5, 5, {
          actions: [
            {
              kind: 'spawn',
              target: { identifier: goblin.identifier, name: 'ゴブリン' },
              count: 3,
              place: 'host',
              delayMs: 0,
              extra: {},
            },
            { ...newSwitchAction('turn'), who: 'made' },
          ],
        })
      );

      const called = onTable('ゴブリン').filter((piece) => piece !== waiting);
      expect(called.map((piece) => piece.noTurn)).toEqual([false, false, false]);
      expect(waiting.noTurn).toBe(true);
      expect(goblin.noTurn).toBe(true);
    });
  });

  describe('showing copies of what is out of sight', () => {
    let concealment: ConcealmentService;

    beforeEach(() => {
      concealment = TestBed.inject(ConcealmentService);
    });

    afterEach(() => {
      forgetWithheldTable();
    });

    function showCopies(
      thing: { identifier: string; name: string },
      count: number,
      place: SwitchCopyPlace
    ): SwitchAction {
      const target = { identifier: thing.identifier, name: thing.name };
      return { kind: 'reveal', target, copy: true, count, place, delayMs: 0, extra: {} };
    }

    /**
     * Has a thing copied as writing it out and reading it back copies it, where it is and the
     * switches under it and all, since a saved thing cannot be read back in this test runner.
     */
    function copiedAsSaved<T extends GameCharacter | Card | Terrain>(thing: T, make: () => T): T[] {
      const made: T[] = [];
      vi.spyOn(thing as TabletopObject, 'clone').mockImplementation(() => {
        const copy = make();
        copy.location = { ...thing.location };
        for (const child of thing.children) if (child instanceof BoardSwitch) copy.appendChild(switchWith({}));
        made.push(copy);
        return copy;
      });
      return made;
    }

    function hiddenGoblinAt(col: number, row: number): GameCharacter {
      const goblin = GameCharacter.create('ゴブリン', 1, '');
      goblin.location = { name: 'table', x: col * GRID, y: row * GRID } as never;
      goblin.appendChild(switchWith({ actions: [say('ギャア')] }));
      concealment.conceal(goblin);
      return goblin;
    }

    function cellsOf(things: readonly { location: { x: number; y: number } }[]): string[] {
      return things.map((thing) => `${thing.location.x / GRID},${thing.location.y / GRID}`);
    }

    it('sets out a copy of a hidden piece each press where it stood, on free ground, the piece staying hidden', async () => {
      vi.useFakeTimers();
      const goblin = hiddenGoblinAt(3, 3);
      const made = copiedAsSaved(goblin, () => GameCharacter.create('ゴブリン', 1, ''));
      const lever = switchWith({ actions: [showCopies(goblin, 1, 'origin')] });

      for (let press = 0; press < 3; press++) {
        expect(await presses.press(lever)).toBe('pressed');
        await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
      }

      expect(made.map((copy) => copy.location.name)).toEqual(['table', 'table', 'table']);
      expect(cellsOf(made)[0]).toBe('3,3');
      expect(new Set(cellsOf(made)).size).toBe(3);
      expect(made.every((copy) => !copy.children.some((child) => child instanceof BoardSwitch))).toBe(true);
      expect(goblin.location.name).toBe(CONCEALED_LOCATION);
      expect(concealment.concealed()).toEqual([goblin]);
    });

    it('lays a copy of a hidden card each press just where it lay, one on another', async () => {
      vi.useFakeTimers();
      const card = Card.create('宝の地図', 'front', 'back');
      card.location = { name: 'table', x: 120, y: 80 } as never;
      concealment.conceal(card);
      const made = copiedAsSaved(card, () => Card.create('宝の地図', 'front', 'back'));
      const lever = switchWith({ actions: [showCopies(card, 1, 'origin')] });

      for (let press = 0; press < 2; press++) {
        expect(await presses.press(lever)).toBe('pressed');
        await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
      }

      expect(made.map((copy) => copy.location)).toEqual([
        { name: 'table', x: 120, y: 80 },
        { name: 'table', x: 120, y: 80 },
      ]);
      expect(card.location.name).toBe(CONCEALED_LOCATION);
    });

    it('sets copies of a hidden block on the table a cell apiece round the switch, the block staying put away', async () => {
      const block = Terrain.create('岩', 1, 1, 1, '', '');
      block.location = { name: 'table', x: 9 * GRID, y: 9 * GRID } as never;
      table.appendChild(block);
      concealment.conceal(block);
      const made = copiedAsSaved(block, () => Terrain.create('岩', 1, 1, 1, '', ''));

      await presses.press(chestAt(3, 3, { actions: [showCopies(block, 3, 'host')] }));

      expect(made.map((copy) => copy.parent)).toEqual([table, table, table]);
      expect(cellsOf(made)[0]).toBe('3,3');
      expect(new Set(cellsOf(made)).size).toBe(3);
      for (const [col, row] of cellsOf(made).map((cell) => cell.split(',').map(Number))) {
        expect(Math.max(Math.abs(col - 3), Math.abs(row - 3))).toBe(col === 3 && row === 3 ? 0 : 1);
      }
      expect(block.parent).toBeInstanceOf(BoardStash);
    });

    it('sets copies of a hidden piece round the presser’s piece, and puts them in the turn order', async () => {
      const goblin = hiddenGoblinAt(9, 9);
      goblin.noTurn = true;
      const made = copiedAsSaved(goblin, () => {
        const copy = GameCharacter.create('ゴブリン', 1, '');
        copy.noTurn = true;
        return copy;
      });
      speakAs(2, 2);

      await presses.press(
        switchWith({ actions: [showCopies(goblin, 2, 'presser'), { ...newSwitchAction('turn'), who: 'made' }] })
      );

      expect(made).toHaveLength(2);
      for (const [col, row] of cellsOf(made).map((cell) => cell.split(',').map(Number))) {
        expect(Math.max(Math.abs(col - 2), Math.abs(row - 2))).toBe(1);
      }
      expect(made.map((copy) => copy.noTurn)).toEqual([false, false]);
      expect(goblin.noTurn).toBe(true);
    });

    describe('for a seat a room server hands only the shell of it', () => {
      /** The piece as a room server hands its shell: where it is kept, and nothing of what it is. */
      function heldAsShell(piece: GameCharacter): void {
        piece.apply({
          aliasName: piece.aliasName,
          identifier: piece.identifier,
          majorVersion: piece.majorVersion + 1,
          minorVersion: 0.5,
          syncData: { value: '', attributes: { location: { name: CONCEALED_LOCATION, x: 0, y: 0 } } },
        });
      }

      it('brings it back, copies the whole of it once it comes, and puts it away again', async () => {
        const goblin = GameCharacter.create('ゴブリン', 1, '');
        goblin.location = { name: 'table', x: 4 * GRID, y: 6 * GRID } as never;
        const whole = goblin.toContext();
        concealment.conceal(goblin);
        markSeatWithheld(true, 'room');
        heldAsShell(goblin);
        const made = copiedAsSaved(goblin, () => GameCharacter.create('ゴブリン', 1, ''));

        const pressing = presses.press(switchWith({ actions: [showCopies(goblin, 1, 'origin')] }));
        await vi.waitFor(() => expect(goblin.location.name).toBe('table'));
        expect(made).toEqual([]);
        goblin.apply({ ...whole, majorVersion: goblin.majorVersion + 1 });
        markForChanged(goblin, 'the-server');
        await pressing;

        expect(made.map((copy) => copy.location)).toEqual([{ name: 'table', x: 4 * GRID, y: 6 * GRID }]);
        expect(goblin.location.name).toBe(CONCEALED_LOCATION);
      });

      it('sets out nothing where the whole of it does not come in time, puts it away again and tells the master alone', async () => {
        vi.useFakeTimers();
        const secret = vi
          .spyOn(TestBed.inject(ChatMessageService), 'sendSecretSystemMessageToTab')
          .mockReturnValue(null!);
        const goblin = hiddenGoblinAt(4, 6);
        markSeatWithheld(true, 'room');
        heldAsShell(goblin);
        const made = copiedAsSaved(goblin, () => GameCharacter.create('ゴブリン', 1, ''));

        const pressing = presses.press(chestAt(1, 1, { actions: [showCopies(goblin, 1, 'origin')] }));
        await vi.advanceTimersByTimeAsync(4900);
        expect(goblin.location.name).toBe('table');
        await vi.advanceTimersByTimeAsync(200);
        await pressing;

        expect(made).toEqual([]);
        expect(goblin.location.name).toBe(CONCEALED_LOCATION);
        expect(secret).toHaveBeenCalledWith(tab, expect.stringContaining('宝箱'), undefined);
      });
    });
  });

  describe('turning the table', () => {
    it('turns everybody’s view to another table, found by its name', async () => {
      const cellar = new GameTable();
      cellar.name = '地下室';
      cellar.initialize();

      await presses.press(
        switchWith({
          actions: [{ kind: 'showTable', table: { identifier: 'elsewhere', name: '地下室' }, delayMs: 0, extra: {} }],
        })
      );

      expect(TableSelecter.instance.viewTableIdentifier).toBe(cellar.identifier);
    });

    it('puts on the music of the table it turns to, unless the switch sets the music itself', async () => {
      const cellar = new GameTable();
      cellar.name = '地下室';
      cellar.initialize();
      const music = vi.spyOn(TestBed.inject(TableBgmService), 'playFor').mockImplementation(() => undefined);
      const showCellar = {
        kind: 'showTable' as const,
        table: { identifier: cellar.identifier, name: '地下室' },
        delayMs: 0,
        extra: {},
      };

      await presses.press(switchWith({ actions: [showCellar] }));
      expect(music).toHaveBeenCalledWith(cellar);

      music.mockClear();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      await presses.press(
        switchWith({
          actions: [
            showCellar,
            {
              kind: 'tableSetting',
              darkness: 'keep',
              fog: 'keep',
              image: { identifier: '', name: '' },
              bgm: { identifier: '', name: '' },
              bgmStop: true,
              bgs: [],
              bgsStop: false,
              delayMs: 0,
              extra: {},
            },
          ],
        })
      );
      expect(music).not.toHaveBeenCalled();
    });

    it('puts a scene on for whoever presses it, found by its name, with none of the table’s music over it', async () => {
      const cellar = new GameTable();
      cellar.name = '地下室';
      cellar.initialize();
      const scene = new BoardScene();
      scene.name = '地下';
      scene.tableIdentifier = cellar.identifier;
      scene.bgm = 'stop';
      scene.initialize();
      const music = vi.spyOn(TestBed.inject(TableBgmService), 'playFor').mockImplementation(() => undefined);
      const apply = vi.spyOn(TestBed.inject(BoardSceneService), 'apply');

      await presses.press(
        switchWith({
          actions: [
            { kind: 'showTable', table: { identifier: cellar.identifier, name: '地下室' }, delayMs: 0, extra: {} },
            {
              kind: 'scene',
              scene: { identifier: 'elsewhere', name: '地下' },
              keepBgm: false,
              keepCast: true,
              delayMs: 0,
              extra: {},
            },
          ],
        })
      );

      expect(apply).toHaveBeenCalledWith(scene, { bgm: true, cast: false, trusted: true });
      expect(music).not.toHaveBeenCalled();
    });

    it('carries the presser’s piece to a cell, on the table being looked at unless another is named', async () => {
      const hero = speakAs(1, 1);

      await presses.press(
        switchWith({
          actions: [
            { kind: 'carry', col: 8, row: 3, table: { identifier: '', name: '' }, height: null, delayMs: 0, extra: {} },
          ],
        })
      );

      expect(hero.location).toMatchObject({ name: 'table', x: 8 * GRID, y: 3 * GRID });
    });

    it('carries the parts of the presser’s piece along with it', async () => {
      const hero = speakAs(1, 1);
      const arm = GameCharacter.create('腕', 1, '');
      arm.location = { name: 'table', x: 1 * GRID, y: 1 * GRID } as never;
      arm.ridingOn = hero.identifier;
      arm.rideSeat = 'part';

      await presses.press(
        switchWith({
          actions: [
            { kind: 'carry', col: 8, row: 3, table: { identifier: '', name: '' }, height: null, delayMs: 0, extra: {} },
          ],
        })
      );

      expect(arm.location).toMatchObject({ name: 'table', x: 8 * GRID, y: 3 * GRID });
    });

    it('turns the darkness and the fog on or off, lays a picture on the table and puts music on', async () => {
      table.darknessEnabled = false;
      table.fogEnabled = true;
      const jukebox = new Jukebox('Jukebox');
      jukebox.initialize();
      const stop = vi.spyOn(jukebox, 'stop');
      const play = vi.spyOn(jukebox, 'play').mockImplementation(() => {});
      const images = TestBed.inject(ImageStorage);
      const picture = images.add('lit-map');
      picture.context.name = '明るい部屋';
      const audios = TestBed.inject(AudioStorage);
      vi.spyOn(audios, 'get').mockReturnValue({ identifier: 'bgm-1', name: 'battle.mp3' } as never);

      await presses.press(
        switchWith({
          actions: [
            {
              kind: 'tableSetting',
              darkness: 'on',
              fog: 'off',
              image: { identifier: 'from-another-room', name: '明るい部屋' },
              bgm: { identifier: 'bgm-1', name: 'battle.mp3' },
              bgmStop: true,
              bgs: [],
              bgsStop: false,
              delayMs: 0,
              extra: {},
            },
          ],
        })
      );

      expect(table.darknessEnabled).toBe(true);
      expect(table.fogEnabled).toBe(false);
      expect(table.imageIdentifier).toBe(picture.identifier);
      expect(stop).toHaveBeenCalled();
      expect(play).toHaveBeenCalledWith('bgm-1', true);
    });

    it('puts on the ambient sounds it names, found by their names, stopping the others where it says so', async () => {
      const audios = TestBed.inject(AudioStorage);
      const rain = { identifier: 'rain-1', name: 'rain.mp3' };
      const fire = { identifier: 'fire-1', name: 'fire.mp3' };
      vi.spyOn(audios, 'get').mockImplementation(
        (identifier: string) => ([rain, fire].find((file) => file.identifier === identifier) ?? null) as never
      );
      vi.spyOn(audios, 'audios', 'get').mockReturnValue([rain, fire] as never);
      const putOn = vi.spyOn(BackgroundSound, 'putOn').mockImplementation(() => {});
      const setting = (bgs: { identifier: string; name: string }[], bgsStop: boolean) => ({
        kind: 'tableSetting' as const,
        darkness: 'keep' as const,
        fog: 'keep' as const,
        image: { identifier: '', name: '' },
        bgm: { identifier: '', name: '' },
        bgmStop: false,
        bgs,
        bgsStop,
        delayMs: 0,
        extra: {},
      });

      await presses.press(
        switchWith({
          actions: [
            setting(
              [
                { identifier: 'rain-1', name: '' },
                { identifier: 'from-another-room', name: 'fire.mp3' },
                { identifier: 'gone', name: 'nothing.mp3' },
              ],
              true
            ),
          ],
        })
      );
      expect(putOn).toHaveBeenLastCalledWith(['rain-1', 'fire-1'], true);

      await presses.press(switchWith({ actions: [setting([{ identifier: 'fire-1', name: 'fire.mp3' }], false)] }));
      expect(putOn).toHaveBeenLastCalledWith(['fire-1'], false);
    });
  });

  describe('what works on the room as a whole', () => {
    it("moves the story's clock as the switch says", async () => {
      const setClock = vi.spyOn(TestBed.inject(SwitchRoomActionsService), 'setClock').mockImplementation(() => {});
      const clock = {
        kind: 'clock' as const,
        move: 'advance' as const,
        steps: 2,
        period: 0,
        minutes: 0,
        delayMs: 0,
        extra: {},
      };

      expect(await presses.press(switchWith({ actions: [clock] }))).toBe('pressed');

      expect(setClock).toHaveBeenCalledWith(clock);
    });

    it('moves the clock of progress the switch names, for a player who may not move it by hand', async () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      const guards = TestBed.inject(ProgressClockService).add('警備', 6)!;
      PeerCursor.myCursor.role = PeerRole.Player;

      expect(
        await presses.press(switchWith({ actions: [{ ...newSwitchAction('progress'), name: ' 警備 ', by: 2 }] }))
      ).toBe('pressed');

      expect(guards.progress).toBe(2);
    });

    it("changes the turn order as the switch says, knowing the presser's piece and that nothing was called up", async () => {
      const turn = vi.spyOn(TestBed.inject(SwitchRoomActionsService), 'turn').mockResolvedValue();
      const hero = speakAs(1, 1);
      const round = { ...newSwitchAction('turn'), move: 'round' as const };

      expect(await presses.press(switchWith({ actions: [round] }))).toBe('pressed');

      expect(turn).toHaveBeenCalledWith(round, hero, []);
    });
  });

  describe('countdowns', () => {
    const timer = (fields: Partial<SwitchTimer> = {}): SwitchTimer => ({
      ...newSwitchAction('timer'),
      actions: [say('崩れた')],
      ...fields,
    });

    function countdownOf(target: BoardSwitch, fields: Partial<Alarm> = {}): Alarm {
      return Object.assign(new Alarm(), {
        alarmTitle: '宝箱',
        switchIdentifier: target.identifier,
        switchPath: 'actions:0',
        switchPresser: '',
        switchTrial: false,
        ...fields,
      });
    }

    it('starts one kept with where it stands, the piece that pressed and a trial, titled by the switch where it has none', async () => {
      const start = vi.spyOn(TestBed.inject(SwitchTimerService), 'start').mockReturnValue(true);
      const hero = speakAs(1, 1);
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      const chest = chestAt(3, 3, { actions: [say('カチリ'), timer({ title: ' 天井 ' }), timer()] });

      await presses.press(chest, { trial: true });

      expect(start.mock.calls).toEqual([
        [
          timer({ title: ' 天井 ' }),
          '天井',
          { switchIdentifier: chest.identifier, path: 'actions:1', presser: hero.identifier, trial: true },
        ],
        [
          timer(),
          '宝箱',
          { switchIdentifier: chest.identifier, path: 'actions:2', presser: hero.identifier, trial: true },
        ],
      ]);
    });

    it('tells the presser where the room already runs as many as it may, and goes on with the rest', async () => {
      vi.spyOn(TestBed.inject(SwitchTimerService), 'start').mockReturnValue(false);
      const told = vi.spyOn(TestBed.inject(SwitchNoticeService), 'showAtPointer');

      await presses.press(switchWith({ actions: [timer(), say('after')] }));

      expect(told).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(String(MAX_SWITCH_TIMERS)));
      expect(said).toEqual(['self:after']);
    });

    it('stops those going under a title', async () => {
      const stop = vi.spyOn(TestBed.inject(SwitchTimerService), 'stop').mockImplementation(() => {});

      await presses.press(switchWith({ actions: [{ ...newSwitchAction('timerStop'), title: '天井' }] }));

      expect(stop).toHaveBeenCalledExactlyOnceWith('天井');
    });

    it('does what one holds once it runs out as the piece that pressed it, taking away what the switch sits on last', async () => {
      const hero = speakAs(1, 1);
      const chest = chestAt(3, 3, {
        actions: [timer({ actions: [{ ...newSwitchAction('removeSelf') }, say('崩れた')] })],
      });
      const block = chest.parent as Terrain;
      TestBed.inject(ChatSpeakerService).set('');

      await presses.runOut(countdownOf(chest, { switchPresser: hero.identifier }));

      expect(said).toEqual(['勇者:崩れた']);
      expect(ObjectStore.instance.get(block.identifier)).toBeFalsy();
    });

    it('leaves what the switch sits on standing where the master was trying it out, and speaks for nobody gone', async () => {
      const chest = chestAt(3, 3, {
        actions: [timer({ actions: [{ ...newSwitchAction('removeSelf') }, say('崩れた')] })],
      });
      const block = chest.parent as Terrain;

      await presses.runOut(countdownOf(chest, { switchTrial: true, switchPresser: 'gone-piece' }));

      expect(said).toEqual(['self:崩れた']);
      expect(ObjectStore.instance.get(block.identifier)).toBe(block);
    });

    it('does nothing where the switch is gone, or no longer holds that countdown where it stood', async () => {
      const chest = chestAt(3, 3, { actions: [timer()] });

      await presses.runOut(countdownOf(chest, { switchIdentifier: 'gone-switch' }));
      await presses.runOut(countdownOf(chest, { switchIdentifier: chest.parent!.identifier }));
      await presses.runOut(countdownOf(chest, { switchPath: 'actions:1' }));
      await presses.runOut(countdownOf(chest, { alarmTitle: '別の題' }));
      chest.write({ ...chest.def, actions: [say('入れ替えた')] });
      await presses.runOut(countdownOf(chest));

      expect(said).toEqual([]);
    });
  });

  describe('lines kept back from the room', () => {
    it('keeps a line for the presser and the master, filled in from the presser’s piece', async () => {
      const secret = vi
        .spyOn(TestBed.inject(ChatMessageService), 'sendSecretSystemMessageToTab')
        .mockReturnValue(null!);
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({ userId: 'the-presser' } as IPeerContext);
      const hero = speakAs(0, 0);
      hero.chatPalette!.setPalette('//目星=60');

      await presses.press(
        switchWith({
          actions: [{ kind: 'secret', text: '目星 {目星} で見つけた', to: 'presser', delayMs: 0, extra: {} }],
        })
      );

      expect(secret).toHaveBeenCalledWith(tab, '目星 60 で見つけた', 'the-presser');
    });

    it('keeps a line for the master alone, sent from nobody in particular', async () => {
      const secret = vi
        .spyOn(TestBed.inject(ChatMessageService), 'sendSecretSystemMessageToTab')
        .mockReturnValue(null!);
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({ userId: 'the-presser' } as IPeerContext);

      await presses.press(
        switchWith({ actions: [{ kind: 'secret', text: 'the wire is crossed', to: 'master', delayMs: 0, extra: {} }] })
      );

      expect(secret).toHaveBeenCalledWith(tab, 'the wire is crossed', undefined);
    });
  });

  describe('going one of several ways', () => {
    function branch(test: SwitchTest): SwitchAction {
      return { kind: 'branch', test, then: [say('then')], otherwise: [say('otherwise')], delayMs: 0, extra: {} };
    }

    function rollsTo(outcome: string): MockInstance {
      vi.spyOn(macro, 'gameSystemFor').mockResolvedValue({ COMMAND_PATTERN: /^S?\d+D\d+/i } as never);
      return vi.spyOn(TestBed.inject(RollAnswerService), 'sendAndHear').mockImplementation(async (send) => {
        await send();
        return { rollDetail: { system: 'DiceBot', faces: [], outcome } } as unknown as ChatMessage;
      });
    }

    it('goes the way a flag of the room stands', async () => {
      vi.useFakeTimers();
      const lever = switchWith({
        actions: [branch({ kind: 'flag', name: 'レバー', compare: 'eq', value: 1, extra: {} })],
      });

      await presses.press(lever);
      await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
      TestBed.inject(SwitchFlagService).change('レバー', 'set', 1);
      await presses.press(lever);

      expect(said).toEqual(['self:otherwise', 'self:then']);
    });

    it('goes the other way where nobody presses as a piece whose sheet it could read', async () => {
      await presses.press(
        switchWith({ actions: [branch({ kind: 'sheet', name: '鍵', compare: 'ge', value: 0, extra: {} })] })
      );

      expect(said).toEqual(['self:otherwise']);
    });

    it("rolls as the presser's piece, kept back where it says so, and goes by what the dice bot calls the roll", async () => {
      vi.useFakeTimers();
      speakAs(0, 0);
      const heard = rollsTo('success');
      const roll = (secret: boolean): SwitchAction => branch({ kind: 'roll', formula: ' 2d6>=10 ', secret, extra: {} });

      await presses.press(switchWith({ actions: [roll(false)] }));
      heard.mockImplementation(async (send) => {
        await send();
        return { rollDetail: { system: 'DiceBot', faces: [], outcome: 'failure' } } as unknown as ChatMessage;
      });
      await presses.press(switchWith({ actions: [roll(true)] }));

      expect(said).toEqual(['勇者:2d6>=10', '勇者:then', '勇者:S2d6>=10', '勇者:otherwise']);
    });

    it('takes a critical as a pass, and a roll nothing answers as a failure', async () => {
      vi.useFakeTimers();
      const heard = rollsTo('critical');
      const pit = switchWith({ actions: [branch({ kind: 'roll', formula: '1d100<=5', secret: false, extra: {} })] });

      await presses.press(pit);
      await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
      heard.mockResolvedValue(null);
      await presses.press(pit);

      expect(said).toEqual(['self:1d100<=5', 'self:then', 'self:otherwise']);
    });

    it('neither says nor waits on a line the dice bot does not roll, and goes the other way', async () => {
      const heard = rollsTo('success');

      await presses.press(
        switchWith({ actions: [branch({ kind: 'roll', formula: '扉を開ける', secret: false, extra: {} })] })
      );

      expect(heard).not.toHaveBeenCalled();
      expect(said).toEqual(['self:otherwise']);
    });

    it('draws a lot by its weight, tells the master alone which it was, and does what it holds', async () => {
      const secret = vi
        .spyOn(TestBed.inject(ChatMessageService), 'sendSecretSystemMessageToTab')
        .mockReturnValue(null!);
      const open = vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemMessageToTab').mockReturnValue(null!);
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const random = (announce: boolean): SwitchAction => ({
        kind: 'random',
        lots: [
          { weight: 1, actions: [say('light')], extra: {} },
          { weight: 3, actions: [say('heavy')], extra: {} },
        ],
        announce,
        delayMs: 0,
        extra: {},
      });

      await presses.press(switchWith({ label: '宝箱', actions: [random(false)] }));

      expect(said).toEqual(['self:heavy']);
      expect(secret).toHaveBeenCalledWith(tab, '宝箱：ランダムで2番目が選ばれた（2個のうち）');
      expect(open).not.toHaveBeenCalled();

      await presses.press(switchWith({ label: '宝箱', actions: [random(true)] }));

      expect(open).toHaveBeenCalledWith(tab, '宝箱：ランダムで2番目が選ばれた（2個のうち）');
      expect(secret).toHaveBeenCalledTimes(1);
    });

    it('asks the presser, tells the room which they chose, and does what that button holds', async () => {
      const open = vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemMessageToTab').mockReturnValue(null!);
      const ask = vi.spyOn(TestBed.inject(SwitchChoiceService), 'ask').mockResolvedValue(1);
      speakAs(0, 0);

      await presses.press(
        switchWith({
          label: '宝箱',
          actions: [
            {
              kind: 'choice',
              prompt: ' 古びた宝箱がある。どうする？ ',
              options: [
                { label: '開ける', actions: [say('open')], extra: {} },
                { label: ' ', actions: [say('look')], extra: {} },
              ],
              announce: true,
              delayMs: 0,
              extra: {},
            },
          ],
        })
      );

      expect(ask).toHaveBeenCalledWith({
        title: '宝箱',
        prompt: '古びた宝箱がある。どうする？',
        labels: ['開ける', '選択肢2'],
      });
      expect(open).toHaveBeenCalledWith(tab, '勇者は『選択肢2』を選んだ');
      expect(said).toEqual(['勇者:look']);
    });

    it('keeps the choice from the room where the switch says so', async () => {
      const open = vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemMessageToTab').mockReturnValue(null!);
      vi.spyOn(TestBed.inject(SwitchChoiceService), 'ask').mockResolvedValue(0);

      await presses.press(
        switchWith({
          actions: [
            {
              kind: 'choice',
              prompt: '',
              options: [
                { label: '開ける', actions: [say('open')], extra: {} },
                { label: 'やめる', actions: [], extra: {} },
              ],
              announce: false,
              delayMs: 0,
              extra: {},
            },
          ],
        })
      );

      expect(open).not.toHaveBeenCalled();
      expect(said).toEqual(['self:open']);
    });

    it('does nothing more where the box is closed, and is still going while it waits for a button', async () => {
      vi.useFakeTimers();
      const open = vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemMessageToTab').mockReturnValue(null!);
      let close: (chosen: number | null) => void = () => undefined;
      vi.spyOn(TestBed.inject(SwitchChoiceService), 'ask').mockImplementation(
        () => new Promise((resolve) => (close = resolve))
      );
      const chest = switchWith({
        actions: [
          {
            kind: 'choice',
            prompt: '',
            options: [
              { label: '開ける', actions: [say('open')], extra: {} },
              { label: 'やめる', actions: [], extra: {} },
            ],
            announce: true,
            delayMs: 0,
            extra: {},
          },
        ],
      });

      const pressing = presses.press(chest);
      await vi.advanceTimersByTimeAsync(SWITCH_COOLDOWN_MS);
      expect(await presses.press(chest)).toBe('busy');
      close(null);

      expect(await pressing).toBe('pressed');
      expect(said).toEqual([]);
      expect(open).not.toHaveBeenCalled();
    });
  });

  describe('what works on the table and its pieces', () => {
    it("is handed the presser's piece, the cells under the switch, the table's cells and what to call them", async () => {
      const onTable = TestBed.inject(SwitchTableActionsService);
      const handed: [string, SwitchTablePress][] = [];
      vi.spyOn(onTable, 'strike').mockImplementation(async (_action, press) => {
        handed.push(['area', press]);
      });
      vi.spyOn(onTable, 'move').mockImplementation((_action, press) => handed.push(['move', press]));
      vi.spyOn(onTable, 'deal').mockImplementation((_action, press) => handed.push(['deal', press]));
      vi.spyOn(onTable, 'showHandout').mockImplementation((_action, press) => handed.push(['handout', press]));
      vi.spyOn(onTable, 'focus').mockImplementation((_action, press) => handed.push(['focus', press]));
      const hero = speakAs(3, 3);
      const chest = chestAt(3, 4, {
        gameType: 'SwordWorld2.5',
        actions: [
          {
            kind: 'area',
            centre: 'host',
            radius: 1,
            side: 'all',
            line: ':HP-1',
            sharedRoll: false,
            delayMs: 0,
            extra: {},
          },
          {
            kind: 'move',
            target: { identifier: '', name: '' },
            place: 'keep',
            col: 0,
            row: 0,
            dx: 0,
            dy: 0,
            lift: 0,
            turn: 0,
            delayMs: 0,
            extra: {},
          },
          { kind: 'deal', deck: { identifier: '', name: '' }, count: 1, to: 'piece', delayMs: 0, extra: {} },
          { kind: 'handout', title: '', image: { identifier: '', name: '' }, text: '', delayMs: 0, extra: {} },
          {
            kind: 'focus',
            on: 'host',
            col: 0,
            row: 0,
            target: { identifier: '', name: '' },
            delayMs: 0,
            extra: {},
          },
        ],
      });

      expect(await presses.press(chest)).toBe('pressed');

      const grid = cellGridOf(table.width, table.height, table.gridSize, table.gridType);
      expect(handed.map(([kind]) => kind)).toEqual(['area', 'move', 'deal', 'handout', 'focus']);
      for (const [, press] of handed) {
        expect(press).toEqual({
          presser: hero,
          host: chest.parent,
          hostCells: new Set([cellIndexOf(grid, 3, 4)]),
          hostStorey: 1,
          grid,
          tab,
          gameType: 'SwordWorld2.5',
          presserName: '勇者',
          presserUserId: PeerCursor.myUserId,
          switchName: '宝箱',
          trail: { chain: [chest.identifier], presser: hero.identifier, seat: PeerCursor.myUserId },
        });
      }
    });
  });
});
