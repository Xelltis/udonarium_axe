import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChatLintService, type ChatLintSource } from '@axe/application/chat/chat-lint.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { Network } from '@axe/core/network/network';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { newStatusAilment } from '@axe/domain/character/status-ailment';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { DataElement } from '@axe/domain/data/data-element';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { DiceTable } from '@axe/domain/dice/dice-table';
import { CutIn } from '@axe/domain/media/cut-in';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TurnState } from '@axe/domain/tabletop/turn-state';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatLintService', () => {
  let service: ChatLintService;
  let speaker: GameCharacter;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(ChatLintService);
    speaker = GameCharacter.create('戦士', 1, '');
  });

  afterEach(() => {
    speaker.destroy();
  });

  function watch(text: string, overrides: Partial<ChatLintSource> = {}) {
    const source = {
      text: signal(text),
      sendFrom: signal(speaker.identifier),
      gameType: signal('DiceBot'),
      ...overrides,
    };
    return { source, session: service.watch(source) };
  }

  const codesOf = (session: ReturnType<ChatLintService['watch']>) => session.diagnostics().map((found) => found.code);

  it('checks against the piece spoken as, and again when the speaker changes', () => {
    const sendFrom = signal(speaker.identifier);
    const { session } = watch(':HP-5', { sendFrom });
    expect(codesOf(session)).toEqual([]);

    sendFrom.set('');
    expect(codesOf(session)).toEqual(['edit.noSpeaker']);
  });

  it('checks again when the text changes', () => {
    const text = signal(':HP-5');
    const { session } = watch('', { text });
    text.set(':気力-5');
    expect(codesOf(session)).toEqual(['res.unknownStatus']);
  });

  it('shows what a reference is filled in with', () => {
    const { session } = watch('{HP}');
    const [annotation] = session.annotations();
    expect(annotation).toMatchObject({ kind: 'value', from: 0, to: 4 });
    expect(annotation.label).toBe(String(speaker.status.getValue('HP', 'now')));
  });

  it('fills in the number to beat from the rolls in the tab, again as one comes in', () => {
    const tab = new ChatTab();
    tab.initialize();
    ObjectStore.instance.add(tab);
    try {
      const { session } = watch('2d6>={目標値}', { tabIdentifier: signal(tab.identifier) });
      expect(codesOf(session)).toEqual(['ref.targetNumberNone']);

      tab.addMessage({
        from: 'System-BCDice',
        originFrom: 'gm',
        name: '<BCDice：ゴブリン>',
        text: 'DiceBot : (2D6+5) → 9[4,5]+5 → 14 [戦士]',
        tag: 'system',
        timestamp: 1001,
      });

      expect(codesOf(session)).toEqual([]);
      expect(session.annotations()).toEqual([{ kind: 'value', label: '14', from: 5, to: 10 }]);
    } finally {
      tab.destroy();
    }
  });

  it('fills in the number to beat for a line said as no piece, as sending it does', () => {
    const tab = new ChatTab();
    tab.initialize();
    ObjectStore.instance.add(tab);
    try {
      tab.addMessage({
        from: 'System-BCDice',
        originFrom: 'gm',
        name: '<BCDice：ゴブリン>',
        text: 'DiceBot : (2D6+8) → 7[3,4]+8 → 15',
        tag: 'system',
        timestamp: 1001,
      });
      const { session } = watch('2d6>={目標値}', {
        sendFrom: signal('someone-else'),
        tabIdentifier: signal(tab.identifier),
      });

      expect(codesOf(session)).toEqual([]);
      expect(session.annotations()).toEqual([{ kind: 'value', label: '15', from: 5, to: 10 }]);
    } finally {
      tab.destroy();
    }
  });

  describe('the number to beat a line holds', () => {
    let tab: ChatTab;

    beforeEach(() => {
      tab = new ChatTab();
      tab.initialize();
      ObjectStore.instance.add(tab);
    });

    afterEach(() => {
      tab.destroy();
    });

    function answer(text: string, at: number, tag = 'system') {
      return tab.addMessage({
        from: 'System-BCDice',
        originFrom: 'gm',
        name: '<BCDice：ゴブリン>',
        text,
        tag,
        timestamp: at,
      });
    }

    it('tells the number found and where, with the newest answers that may be picked instead', () => {
      const older = answer('DiceBot : (2D6+8) → 7[3,4]+8 → 15', 1001);
      answer('DiceBot : (2D6+5) → 9[4,5]+5 → 14 [戦士]', 1011);
      answer('DiceBot : (1D6) → 3', 1021, 'system secret');
      const { session } = watch('2d6>={目標値}', { tabIdentifier: signal(tab.identifier) });

      const number = session.targetNumber();
      expect(number?.found).toMatchObject({ total: 14, from: 'aimed' });
      expect(number?.chosen).toBeNull();
      expect(number?.choices.map((choice) => choice.total)).toEqual([14, 15]);
      expect(number?.choices[1].answer).toBe(older);
    });

    it('fills the line in with the answer picked, and with the one found again once the pick is gone', () => {
      const older = answer('DiceBot : (2D6+8) → 7[3,4]+8 → 15', 1001);
      answer('DiceBot : (2D6+5) → 9[4,5]+5 → 14 [戦士]', 1011);
      const chosenTargetNumber = signal(older.identifier);
      const { session } = watch('2d6>={目標値}', { tabIdentifier: signal(tab.identifier), chosenTargetNumber });

      expect(session.targetNumber()?.chosen?.total).toBe(15);
      expect(session.annotations()).toEqual([{ kind: 'value', label: '15', from: 5, to: 10 }]);

      chosenTargetNumber.set('gone');
      expect(session.targetNumber()?.chosen).toBeNull();
      expect(session.annotations()).toEqual([{ kind: 'value', label: '14', from: 5, to: 10 }]);
    });

    it("tells the tab's own number to beat once it is set", async () => {
      const older = answer('DiceBot : (2D6+8) → 7[3,4]+8 → 15', 1001);
      answer('DiceBot : (1D6) → 3', 1011);
      const { session } = watch('2d6>={目標値}', {
        sendFrom: signal('someone-else'),
        tabIdentifier: signal(tab.identifier),
      });
      expect(session.targetNumber()?.found).toMatchObject({ total: 3, from: 'byOthers' });

      tab.pinnedTargetNumber = older.identifier;

      await vi.waitFor(() => expect(session.targetNumber()?.found).toMatchObject({ total: 15, from: 'pinned' }));
    });

    it('tells the number for a line a variable of the palette brings a {目標値} into', () => {
      answer('DiceBot : (2D6+8) → 7[3,4]+8 → 15', 1001);
      speaker.chatPalette!.setPalette('//抵抗=2d6>={目標値}\n{抵抗} 生命抵抗');
      const { session } = watch('{抵抗} 生命抵抗', {
        sendFrom: signal(speaker.identifier),
        tabIdentifier: signal(tab.identifier),
      });

      expect(session.targetNumber()?.found).toMatchObject({ total: 15 });
    });

    it("tells nothing for a line that holds none, or one the speaker's own sheet answers", () => {
      answer('DiceBot : (2D6+8) → 7[3,4]+8 → 15', 1001);
      const text = signal('2d6>=12');
      const { session } = watch('', { text, tabIdentifier: signal(tab.identifier) });
      expect(session.targetNumber()).toBeNull();

      speaker.rootDataElement?.appendChild(DataElement.create('目標値', 9, {}, '目標値_' + speaker.identifier));
      text.set('2d6>={目標値}');
      expect(session.targetNumber()).toBeNull();
    });
  });

  describe('the count of pieces a line goes to', () => {
    const made: GameCharacter[] = [];

    function marked(name: string): GameCharacter {
      const piece = GameCharacter.create(name, 1, '');
      piece.location.name = 'table';
      piece.targeted = true;
      made.push(piece);
      return piece;
    }

    afterEach(() => {
      vi.restoreAllMocks();
      for (const piece of made.splice(0)) piece.destroy();
    });

    it('shows the pieces marked for a line aimed at them, and says nothing of it', () => {
      marked('ゴブリンA');
      marked('ゴブリンB');

      const { session } = watch('2d6+{対象数} t:範囲');

      expect(session.annotations()).toEqual([{ kind: 'value', label: '2', from: 4, to: 9 }]);
      expect(codesOf(session)).toEqual([]);
    });

    it('counts every piece on the table for a line written with ta, the speaker among them', () => {
      marked('ゴブリンA');
      made.push(GameCharacter.create('ゴブリンB', 1, ''));

      const { session } = watch('2d6+{対象数} ta:範囲');

      expect(session.annotations()).toEqual([{ kind: 'value', label: '3', from: 4, to: 9 }]);
      expect(codesOf(session)).toEqual([]);
    });

    it('counts again, and tells again, as the pieces a line is aimed at change, the line typed once', () => {
      marked('ゴブリンA');
      const other = GameCharacter.create('ゴブリンB', 1, '');
      made.push(other);
      const { session } = watch('2d6+{対象数} ta:範囲');
      expect(session.annotations().map((annotation) => annotation.label)).toEqual(['3']);
      expect(codesOf(session)).toEqual([]);

      other.offField = '1';
      TestBed.inject(ObjectChangeService).notifyChanged(other.identifier);
      expect(session.annotations().map((annotation) => annotation.label)).toEqual(['2']);
      expect(codesOf(session)).toEqual([]);
    });

    it('counts as many pieces as a draw takes', () => {
      marked('ゴブリンA');
      marked('ゴブリンB');
      marked('ゴブリンC');

      const { session } = watch('2d6+{対象数} t:rand2');

      expect(session.annotations().map((annotation) => annotation.label)).toEqual(['2']);
    });

    it('tells why a line written with tc goes to nobody where it is said as no piece', () => {
      marked('ゴブリンA');

      const { session } = watch('tc:HP+1', { sendFrom: signal('someone-else') });

      expect(codesOf(session)).toEqual(['target.noSpeakerPiece']);
    });

    it('shows nought for a line aimed at nobody, and tells that it comes to nought', () => {
      marked('ゴブリンA');

      const { session } = watch(':MP-{対象数}*2');

      expect(session.annotations()).toEqual([{ kind: 'value', label: '0', from: 4, to: 9 }]);
      expect(codesOf(session)).toEqual(['ref.targetCountNone']);
    });

    it('counts each line of a palette by whether that line is aimed', () => {
      marked('ゴブリンA');
      marked('ゴブリンB');
      marked('ゴブリンC');

      const { session } = watch('2d6+{対象数} t:\n:MP-{対象数}', { mode: 'palette' });

      expect(session.annotations().map((annotation) => annotation.label)).toEqual(['3', '0']);
      expect(codesOf(session)).toEqual(['ref.targetCountNone']);
    });

    it('rolls a line with the count filled in, as it is sent', () => {
      const roll = vi.fn((command: string) => ({ text: `(${command}) ＞ 7` }));
      const system = { ID: 'FakeSystem', COMMAND_PATTERN: null, eval: roll };
      vi.spyOn(DiceBot, 'loadedGameSystem').mockReturnValue(
        system as unknown as ReturnType<typeof DiceBot.loadedGameSystem>
      );
      marked('ゴブリンA');
      marked('ゴブリンB');

      const { session } = watch('2d6+{対象数} t:');
      session.rolls();

      expect(roll.mock.calls.map(([command]) => command.split(/\s/)[0])).toEqual(['2d6+2']);
    });

    it('counts for a line said as no piece too, as sending it does', () => {
      marked('ゴブリンA');

      const { session } = watch('{対象数}体 t:', { sendFrom: signal('someone-else') });

      expect(session.annotations()).toEqual([{ kind: 'value', label: '1', from: 0, to: 5 }]);
      expect(codesOf(session)).toEqual([]);
    });

    it("shows the speaker's own item of that name instead, and says nothing of it", () => {
      marked('ゴブリンA');
      speaker.rootDataElement?.appendChild(DataElement.create('対象数', 7, {}, '対象数_' + speaker.identifier));

      const { session } = watch(':MP-{対象数}');

      expect(session.annotations()).toEqual([{ kind: 'value', label: '7', from: 4, to: 9 }]);
      expect(codesOf(session)).toEqual([]);
    });
  });

  it('checks a roll once the game system has arrived', async () => {
    const notHereYet = vi.spyOn(DiceBot, 'loadedGameSystem').mockReturnValue(null);
    try {
      const { session } = watch('CC<=abc', { gameType: signal('Cthulhu7th') });
      expect(codesOf(session)).toEqual([]);

      await vi.waitFor(() => expect(codesOf(session)).toEqual(['dice.unrollable']), { timeout: 5000 });
    } finally {
      notHereYet.mockRestore();
    }
  });

  it('rolls each line of a long palette once, however often it is checked again', () => {
    const roll = vi.fn((command: string) => ({ text: `(${command}) ＞ 7` }));
    const system = { ID: 'FakeSystem', COMMAND_PATTERN: null, eval: roll };
    const loaded = vi
      .spyOn(DiceBot, 'loadedGameSystem')
      .mockReturnValue(system as unknown as ReturnType<typeof DiceBot.loadedGameSystem>);
    try {
      const lines = Array.from({ length: 100 }, (_, index) => `2d6+${index} 技能${index}`).join('\n');
      const text = signal(lines);
      const { session } = watch('', { text, mode: 'palette' });
      session.diagnostics();
      session.rolls();
      const rolled = roll.mock.calls.length;

      text.set(`${lines}\n`);
      session.diagnostics();
      session.rolls();

      expect(rolled).toBeGreaterThanOrEqual(100);
      expect(roll.mock.calls.length).toBe(rolled);
    } finally {
      loaded.mockRestore();
    }
  });

  it('rolls nothing for what is shown as the text is typed, leaving each roll to the rolls', () => {
    const roll = vi.fn((command: string) => ({ text: `(${command}) ＞ 7` }));
    const system = { ID: 'FakeSystem', COMMAND_PATTERN: null, eval: roll };
    const loaded = vi
      .spyOn(DiceBot, 'loadedGameSystem')
      .mockReturnValue(system as unknown as ReturnType<typeof DiceBot.loadedGameSystem>);
    try {
      const { session } = watch('2d6+{HP} 攻撃');

      expect(session.annotations().map((annotation) => annotation.kind)).toEqual(['value']);
      expect(roll).not.toHaveBeenCalled();

      expect(session.rolls()).toEqual([expect.objectContaining({ kind: 'roll', label: expect.stringContaining('7') })]);
      expect(roll).toHaveBeenCalled();
    } finally {
      loaded.mockRestore();
    }
  });

  it('checks nothing again for a move of the reader’s cursor that leaves its role as it was', () => {
    PeerCursor.createMyCursor();
    try {
      const { session } = watch(':HP-1');
      const first = session.diagnostics();

      TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
      expect(session.diagnostics()).toBe(first);

      PeerCursor.myCursor.role = PeerRole.GameMaster;
      TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
      expect(session.diagnostics()).not.toBe(first);
    } finally {
      PeerCursor.myCursor.destroy();
      PeerCursor.myCursor = null!;
    }
  });

  it('reads afresh at each change to the text whether the seat is kept off the table', () => {
    const text = signal(':HP-1');
    const { session } = watch('', { text });
    expect(codesOf(session)).toEqual([]);

    const keptOff = vi.spyOn(PeerCursor, 'isMyselfKeptOffTable', 'get').mockReturnValue(true);
    try {
      text.set(':HP-2');

      expect(codesOf(session)).toEqual(['edit.keptOffTable']);
    } finally {
      keptOff.mockRestore();
    }
  });

  describe('a round command', () => {
    let turns: TurnOrderService;

    beforeEach(() => {
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      turns = TestBed.inject(TurnOrderService);
      turns.reset();
      TurnState.instance.history = '[]';
    });

    afterEach(() => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      turns.reset();
      TurnState.instance.history = '[]';
      PeerCursor.myCursor.destroy();
      PeerCursor.myCursor = null!;
    });

    it('is said to be what it does to every seat that may move the round, and found at fault for one watching', () => {
      const { session } = watch('&RS');
      expect(session.diagnostics()).toEqual([
        expect.objectContaining({ severity: 'info', code: 'turn.roundStart', from: 0, to: 3 }),
      ]);

      PeerCursor.myCursor.role = PeerRole.Player;
      TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);

      expect(codesOf(session)).toEqual(['turn.roundStart']);

      PeerCursor.myCursor.role = PeerRole.Guest;
      TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);

      expect(session.diagnostics()).toEqual([expect.objectContaining({ severity: 'error', code: 'turn.no.watching' })]);
    });

    it('is checked again as the round moves', () => {
      const { session } = watch('&RS');
      expect(codesOf(session)).toEqual(['turn.roundStart']);

      turns.next();
      TestBed.inject(ObjectChangeService).notifyChanged('TurnState');

      expect(codesOf(session)).toEqual(['turn.no.underWay']);
    });

    it('is checked against the piece spoken as', () => {
      const sendFrom = signal('');
      const { session } = watch('&TI', { sendFrom });
      expect(codesOf(session)).toEqual(['turn.no.noPiece']);

      sendFrom.set(speaker.identifier);

      expect(codesOf(session)).toEqual(['turn.no.notWaiting']);
    });
  });

  it('finds a battle with nobody to strike where the speaker is the one piece selected', () => {
    speaker.location = { name: 'table', x: 0, y: 0 };
    const other = GameCharacter.create('敵', 1, '');
    other.location = { name: 'table', x: 100, y: 0 };
    try {
      const selection = TestBed.inject(SelectionSignalService);
      selection.selectObject(other.identifier, other.aliasName);
      const { session } = watch('斬る 《vs》');
      expect(codesOf(session)).toEqual([]);

      selection.selectObject(speaker.identifier, speaker.aliasName);

      expect(codesOf(session)).toEqual(['battle.noTarget']);
    } finally {
      other.destroy();
    }
  });

  it('checks again as the reader is made a player from a guest, the text as it was', () => {
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Guest;
    const { session } = watch(':HP-1');
    expect(codesOf(session)).toEqual(['edit.keptOffTable']);

    PeerCursor.myCursor.role = PeerRole.Player;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);

    expect(codesOf(session)).toEqual([]);
  });

  it("checks a look again as the room's list of states changes, the line typed once", async () => {
    const { session } = watch('《見た目:猛毒》');
    try {
      expect(codesOf(session)).toEqual(['look.unknown']);

      StatusAilmentCatalog.instance.ailments = [{ ...newStatusAilment('猛毒'), look: 'blink:flash/purple' }];
      await Promise.resolve();
      expect(codesOf(session)).toEqual([]);

      StatusAilmentCatalog.instance.ailments = [newStatusAilment('猛毒')];
      await Promise.resolve();
      expect(codesOf(session)).toEqual(['look.noLook']);
    } finally {
      StatusAilmentCatalog.instance.ailments = [];
    }
  });

  it('looks the room over again for a change to the room, not for each letter typed', () => {
    const text = signal('{HP} :HP-1');
    const { session } = watch('', { text });
    session.annotations();
    const lookups = vi.spyOn(TestBed.inject(ObjectStore), 'getObjects');
    try {
      text.set('{HP} :HP-2');
      expect(session.annotations().map((annotation) => annotation.kind)).toEqual(['value']);

      expect(lookups).not.toHaveBeenCalled();
    } finally {
      lookups.mockRestore();
    }
  });

  it('checks no roll in a line a dice table of the room answers', () => {
    const system = { ID: 'FakeSystem', COMMAND_PATTERN: /^1d6T/i, eval: () => null };
    const loaded = vi
      .spyOn(DiceBot, 'loadedGameSystem')
      .mockReturnValue(system as unknown as ReturnType<typeof DiceBot.loadedGameSystem>);
    const table = new DiceTable();
    table.initialize();
    try {
      const { session } = watch('1d6T');
      table.command = '1d6U';
      expect(codesOf(session)).toEqual(['dice.unrollable']);

      table.command = '1d6T';
      TestBed.inject(ObjectChangeService).notifyChanged(table.identifier);

      expect(codesOf(session)).toEqual([]);
    } finally {
      table.destroy();
      loaded.mockRestore();
    }
  });

  it('checks again as a piece is renamed to the name a dice token is put onto', () => {
    const piece = GameCharacter.create('ゴブ', 1, '');
    try {
      const { session } = watch('2d6 dice:ゴブリン');
      expect(codesOf(session)).toEqual(['diceToken.unknown']);

      piece.name = 'ゴブリン';
      TestBed.inject(ObjectChangeService).notifyChanged(piece.identifier);

      expect(codesOf(session)).toEqual([]);
    } finally {
      piece.destroy();
    }
  });

  it('reads again only the name of the piece that changed', () => {
    const pieces = ['ゴブ', 'コボルド', 'オーク'].map((name) => GameCharacter.create(name, 1, ''));
    onTestFinished(() => {
      for (const piece of pieces) piece.destroy();
    });
    const { session } = watch('2d6 dice:ゴブリン');
    expect(codesOf(session)).toEqual(['diceToken.unknown']);
    const named = vi.spyOn(TestBed.inject(VisionService), 'mayBeNamed');

    pieces[0].name = 'ゴブリン';
    TestBed.inject(ObjectChangeService).notifyChanged(pieces[0].identifier);

    expect(codesOf(session)).toEqual([]);
    expect(named.mock.calls.map(([piece]) => piece)).toEqual([pieces[0]]);
  });

  it('knows no dice token put onto the name of a piece kept from the reader', () => {
    vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockImplementation(
      (character) => character.name !== 'ゴブリン'
    );
    const piece = GameCharacter.create('ゴブリン', 1, '');
    try {
      const { session } = watch('2d6 dice:ゴブリン');

      expect(codesOf(session)).toEqual(['diceToken.unknown']);
    } finally {
      piece.destroy();
    }
  });

  it('checks again as the piece a battle is aimed at is put on the table or taken off it', () => {
    const piece = GameCharacter.create('ゴブリン', 1, '');
    piece.setLocation('graveyard');
    piece.targeted = true;
    try {
      const { session } = watch('いくぞ《vs》');
      expect(codesOf(session)).toEqual(['battle.noTarget']);

      piece.setLocation('table');
      TestBed.inject(ObjectChangeService).notifyChanged(piece.identifier);

      expect(codesOf(session)).toEqual([]);
    } finally {
      piece.destroy();
    }
  });

  it('checks a portrait command again as the picture it picks arrives', () => {
    const url = 'https://example.com/smile.png';
    const portrait = DataElement.create('imageIdentifier', url, { type: 'image', currentValue: '笑顔' });
    speaker.imageDataElement!.appendChild(portrait);
    const { session } = watch('こんにちは @笑顔');
    expect(codesOf(session)).toContain('portrait.unknown');

    const image = TestBed.inject(ImageStorage).add(url);
    try {
      TestBed.inject(ObjectChangeService).fileVersion.update((version) => version + 1);

      expect(codesOf(session)).not.toContain('portrait.unknown');
    } finally {
      TestBed.inject(ImageStorage).delete(image.identifier);
    }
  });

  it('checks a buff again as the room’s states change', () => {
    const catalog = StatusAilmentCatalog.instance;
    const before = catalog.ailments;
    try {
      const { session } = watch('&毒/2d6/ずっと');
      expect(codesOf(session)).toContain('buff.roundsDefault');

      catalog.ailments = [...before, { ...newStatusAilment('毒'), rounds: 2 }];
      TestBed.inject(ObjectChangeService).notifyChanged(catalog.identifier);

      expect(codesOf(session)).not.toContain('buff.roundsDefault');
    } finally {
      catalog.ailments = before;
    }
  });

  it('finds no target for a reference of the speaker that reads one through t{}, as sending it would', () => {
    speaker.detailDataElement!.appendChild(DataElement.create('攻撃', '2d6+t{防御}'));

    const { session } = watch('{攻撃}');

    expect(codesOf(session)).toEqual(['target.none']);
  });

  it('finds no target missing in a palette as it is written, but does in the palette’s own box, sent at once', () => {
    const palette = watch('t:HP-1', { mode: 'palette' });
    const box = watch('t:HP-1');

    expect(codesOf(palette.session)).not.toContain('target.none');
    expect(codesOf(box.session)).toContain('target.none');
  });

  it('checks no roll in a line a dice table answers with a stamp put right after its command', () => {
    const system = { ID: 'FakeSystem', COMMAND_PATTERN: /^1d6T/i, eval: () => null };
    const loaded = vi
      .spyOn(DiceBot, 'loadedGameSystem')
      .mockReturnValue(system as unknown as ReturnType<typeof DiceBot.loadedGameSystem>);
    const table = new DiceTable();
    table.initialize();
    table.command = '1d6T';
    try {
      const { session } = watch('1d6T［ok:seal:ok］');

      expect(codesOf(session)).toEqual([]);
    } finally {
      table.destroy();
      loaded.mockRestore();
    }
  });

  it('checks again as a cut-in starts from chat or no longer does', () => {
    const cutIn = new CutIn();
    cutIn.initialize();
    cutIn.name = '爆発';
    try {
      const { session } = watch('行くぞ 爆発');
      expect(session.annotations().map((annotation) => annotation.kind)).toEqual([]);

      cutIn.chatActivate = true;
      TestBed.inject(ObjectChangeService).notifyChanged(cutIn.identifier);

      expect(session.annotations().map((annotation) => annotation.kind)).toEqual(['cutIn']);
    } finally {
      cutIn.destroy();
    }
  });

  it('says a cut-in at the end of a secret roll does not start, as the game system takes the roll', () => {
    const system = { ID: 'FakeSystem', COMMAND_PATTERN: /^s?\d+d\d+/i, eval: () => ({ text: '(2D6) ＞ 7' }) };
    const loaded = vi
      .spyOn(DiceBot, 'loadedGameSystem')
      .mockReturnValue(system as unknown as ReturnType<typeof DiceBot.loadedGameSystem>);
    const cutIn = new CutIn();
    cutIn.initialize();
    cutIn.name = '爆発';
    cutIn.chatActivate = true;
    try {
      expect(codesOf(watch('S2d6 爆発').session)).toEqual(['cutIn.secret']);
      expect(codesOf(watch('Sこんにちは 爆発').session)).toEqual([]);
    } finally {
      cutIn.destroy();
      loaded.mockRestore();
    }
  });

  it('checks a palette line as it is sent, its written line breaks broken', () => {
    const roll = vi.fn((command: string) => (/^2d6(\s|$)/i.test(command) ? { text: '(2D6) ＞ 7' } : null));
    const system = { ID: 'FakeSystem', COMMAND_PATTERN: null, eval: roll };
    vi.spyOn(DiceBot, 'loadedGameSystem').mockReturnValue(
      system as unknown as ReturnType<typeof DiceBot.loadedGameSystem>
    );
    const { session } = watch('2d6\\nBoom', { mode: 'palette' });

    expect(codesOf(session)).not.toContain('dice.unrollable');
    expect(roll).toHaveBeenCalledWith('2d6');
  });

  it('reads the variables written into a palette being edited', () => {
    const { session } = watch('//強さ=3\n{強さ} 殴る\n{弱さ}', { mode: 'palette' });
    expect(session.diagnostics().map((found) => [found.code, found.params?.['name']])).toEqual([
      ['ref.unknownEmptied', '弱さ'],
    ]);
  });

  it('tells that a reference nothing answers is emptied out of a line of a palette, and left in one typed', () => {
    const ofPalette = signal(true);
    const { session } = watch('2d6+{弱さ} 殴る', { ofPalette });
    expect(codesOf(session)).toContain('ref.unknownEmptied');

    ofPalette.set(false);
    expect(codesOf(session)).toContain('ref.unknownKept');
  });

  describe('a palette line called by a variable', () => {
    beforeEach(() => {
      const roll = (command: string) => (/^2d6/i.test(command) ? { text: '(2D6) ＞ 7' } : null);
      const system = { ID: 'FakeSystem', COMMAND_PATTERN: null, eval: roll };
      vi.spyOn(DiceBot, 'loadedGameSystem').mockReturnValue(
        system as unknown as ReturnType<typeof DiceBot.loadedGameSystem>
      );
      speaker.chatPalette?.setPalette(
        [
          '//攻撃=:気力-5',
          '//振る=2d6 攻撃',
          '//斬る=3d6 攻撃',
          '//連撃=2d6 一撃目\\n2d6 二撃目',
          '//A={B}',
          '//B={A}',
          '//呼ぶ={無い名前}',
        ].join('\n')
      );
    });

    const seen = (text: string, overrides: Partial<ChatLintSource> = {}) =>
      watch(text, overrides)
        .session.diagnostics()
        .map((found) => [found.code, found.via ?? '', text.slice(found.from, found.to)]);

    it('finds what will not work in the line it calls, where it calls it', () => {
      expect(seen('{攻撃}')).toEqual([['res.unknownStatus', '攻撃', '{攻撃}']]);
      expect(seen('{斬る}')).toEqual([['dice.unrollable', '斬る', '{斬る}']]);
      expect(seen('{呼ぶ}')).toEqual([['ref.unknownKept', '呼ぶ', '{呼ぶ}']]);
      expect(seen('{振る}')).toEqual([]);
    });

    it('finds a line called after other words, whose roll is not rolled', () => {
      expect(seen('やった{振る}')).toEqual([['call.rollNotAtHead', '', '{振る}']]);
    });

    it('finds variables calling one another, and a \\n that breaks no line', () => {
      expect(seen('{A}')).toEqual([['call.round', '', '{A}']]);
      expect(seen('{連撃}')).toEqual([['call.lineBreak', '', '{連撃}']]);
    });

    it('finds the same from a palette line calling it', () => {
      const written = String(speaker.chatPalette?.value);
      const palette = [written, '{攻撃}', 'やった{振る}'].join('\n');
      expect(seen(palette, { mode: 'palette' }).slice(-2)).toEqual([
        ['res.unknownStatus', '攻撃', '{攻撃}'],
        ['call.rollNotAtHead', '', '{振る}'],
      ]);
      expect(
        watch(palette, { mode: 'palette' })
          .session.diagnostics()
          .filter((found) => found.from > written.length)
      ).toHaveLength(2);
    });

    it('offers the name one nothing answers was most likely meant as', () => {
      const [found] = watch('{攻撃力}').session.diagnostics();
      expect(found).toMatchObject({ code: 'ref.unknownKept', nearName: '攻撃' });
    });

    it('checks the variables a palette being edited sets, and each value as a line said from it', () => {
      const palette = ['//X=1', '//X=2', '//HP=99', '//攻撃=', '//斬る=3d6 攻撃', '//A={B}', '//B={A}'].join('\n');
      expect(seen(palette, { mode: 'palette' })).toEqual([
        ['var.duplicate', '', 'X'],
        ['var.shadowsItem', '', 'HP'],
        ['var.noValue', '', '//攻撃='],
        ['dice.unrollable', '', '3d6'],
        ['var.round', '', 'A'],
        ['var.round', '', 'B'],
      ]);
    });
  });
});
