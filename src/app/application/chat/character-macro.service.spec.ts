import { TestBed } from '@angular/core/testing';
import { ActiveChatTabService } from '@axe/application/chat/active-chat-tab.service';
import { CharacterMacroService } from '@axe/application/chat/character-macro.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { sendMessage$ } from '@axe/core/event/domain-events';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TurnState } from '@axe/domain/tabletop/turn-state';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('CharacterMacroService', () => {
  let service: CharacterMacroService;
  let chatMessageService: ChatMessageService;
  let sendMessage: ReturnType<typeof vi.spyOn>;
  let tab: ChatTab;

  function character(name: string): GameCharacter {
    return GameCharacter.create(name, 1, '');
  }

  function markOnTable(target: GameCharacter): GameCharacter {
    target.location.name = 'table';
    target.targeted = true;
    return target;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(CharacterMacroService);
    chatMessageService = TestBed.inject(ChatMessageService);

    tab = new ChatTab('tab-for-macros');
    tab.name = 'メイン';
    tab.initialize();
    ChatTabList.instance.addChatTab(tab);

    sendMessage = vi.spyOn(chatMessageService, 'sendMessage').mockReturnValue(null as never);
    // Which system a line goes out under is what is asked here, not whether the dice code can be
    // fetched. The first real fetch in a worker pays for starting the whole loader, which under a
    // full run can take longer than a test is given.
    vi.spyOn(DiceBot, 'loadGameSystemAsync').mockImplementation(async (gameType) => ({ ID: gameType }) as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    // The room outlives the fixture, so a system left on it turns up in whatever runs next.
    Config.instance.defaultDiceBot = '';
    ChatTabList.forget();
  });

  it('speaks as the character, into the tab it was given', () => {
    const speaker = character('術者');

    service.send(speaker, 'こんばんは', { tab });

    expect(sendMessage).toHaveBeenCalledOnce();
    const [sentTab, text, , sendFrom] = sendMessage.mock.calls[0];
    expect(sentTab).toBe(tab);
    expect(text).toBe('こんばんは');
    expect(sendFrom).toBe(speaker.identifier);
  });

  it('announces a line said for a switch as that switch’s doing, and any other as nobody’s', async () => {
    const speaker = character('術者');
    const trail = { chain: ['bell'], presser: speaker.identifier, seat: 'me' };
    vi.spyOn(chatMessageService, 'sendAsNamed').mockReturnValue(null as never);
    const along = vi.spyOn(chatMessageService, 'alongTrail');

    await service.sendAsCharacter(speaker, '鳴った', { tab, trail });
    await service.sendAsNamed('鐘', '鳴った', speaker, { tab, trail });
    await service.sendAsCharacter(speaker, '鳴った', { tab });

    expect(along.mock.calls.map(([given]) => given)).toEqual([trail, trail]);
  });

  it('fills a `{目標値}` in with the number to beat the reader picked, where they picked one', () => {
    const speaker = character('術者');

    service.send(speaker, '2d6+3>={目標値}', { tab, targetNumber: 15 });
    service.send(speaker, '2d6+3>={目標値}', { tab });

    expect(sendMessage.mock.calls[0][14]).toBe(15);
    expect(sendMessage.mock.calls[1][14]).toBeUndefined();
  });

  it('falls back to the tab the reader is on, then to the first one there is', () => {
    const speaker = character('術者');
    TestBed.inject(ActiveChatTabService).set(tab.identifier);

    service.send(speaker, 'ただいま');

    expect(sendMessage.mock.calls[0][0]).toBe(tab);
  });

  it('says nothing at all when the room holds no tab to speak into', () => {
    const speaker = character('術者');
    ChatTabList.instance.chatTabs.forEach((held) => held.destroy());

    expect(service.send(speaker, 'どこへ')).toBeNull();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('gathers the marked pieces itself when it is told of none', () => {
    const speaker = character('術者');
    const marked = markOnTable(character('相手'));
    character('見ているだけ');

    service.send(speaker, '攻撃 t:HP-5', { tab });

    const [, text, , , , , , contexts] = sendMessage.mock.calls[0];
    expect(text).toContain(`[${marked.name}]`);
    expect(contexts).toHaveLength(1);
  });

  it('works out the palette variables in the line before it is sent', () => {
    const speaker = character('術者');
    speaker.chatPalette!.setPalette('//威力=7\n2d6+{威力} 攻撃');

    service.send(speaker, '2d6+{威力} 攻撃', { tab });

    expect(sendMessage.mock.calls[0][1]).toBe('2d6+7 攻撃');
  });

  it('takes the colour and the portrait from the character', () => {
    const speaker = character('術者');
    speaker.chatColorCode = ['#111111', '#222222'];

    service.send(speaker, 'いろ', { tab, colorIndex: 1 });

    const [, , , , , portraitIndex, color] = sendMessage.mock.calls[0];
    expect(color).toBe('#222222');
    expect(portraitIndex).toBe(speaker.selectedPortraitIndex);
  });

  it('speaks in the bubble the character wears, so a roll can answer in it', () => {
    const speaker = character('術者');
    speaker.chatBubbleLight = ['#ffeeee', '#eeffee'];
    speaker.chatBubbleDark = ['#330000', '#003300'];

    service.send(speaker, 'ふきだし', { tab, colorIndex: 1 });

    expect(sendMessage.mock.calls[0][11]).toEqual({ light: '#eeffee', dark: '#003300' });
  });

  it('speaks in the colour the piece speaks in where the caller asks for none', () => {
    const speaker = character('術者');
    speaker.chatColorCode = ['#111111', '#222222'];
    speaker.chatBubbleLight = ['', '#eeffee'];
    speaker.chatColorSlot = 1;

    service.send(speaker, '自分の色', { tab });
    service.send(speaker, '頼まれた色', { tab, colorIndex: 0 });

    expect(sendMessage.mock.calls.map((call: unknown[]) => call[6])).toEqual(['#222222', '#111111']);
    expect(sendMessage.mock.calls[0][11]).toEqual({ light: '#eeffee', dark: '' });
  });

  it('sends no bubble when the caller asks for none, as a notice does', () => {
    const speaker = character('術者');

    service.send(speaker, 'ふきだし無し', { tab, bubbles: null });

    expect(sendMessage.mock.calls[0][11]).toBeUndefined();
  });

  it('says what it was handed without working the references out', () => {
    const speaker = character('術者');

    service.announce(speaker, '毒 を かけた', { tab });

    const [, text, , , , , , contexts] = sendMessage.mock.calls[0];
    expect(text).toBe('毒 を かけた');
    expect(contexts).toBeUndefined();
  });

  it('rolls with the system the piece carries on its palette, over everything else', async () => {
    const speaker = character('術者');
    speaker.chatPalette!.dicebot = 'Cthulhu7th';
    Config.instance.defaultDiceBot = 'SwordWorld2.5';
    chatMessageService.gameType = 'DoubleCross';

    await service.sendAsCharacter(speaker, '2d6', { tab });

    expect((sendMessage.mock.calls[0][2] as { ID: string }).ID).toBe('Cthulhu7th');
  });

  it('falls to the room’s own system where the piece carries only the plain one', async () => {
    const speaker = character('術者');
    Config.instance.defaultDiceBot = 'SwordWorld2.5';
    chatMessageService.gameType = 'DoubleCross';

    await service.sendAsCharacter(speaker, '2d6', { tab });

    expect((sendMessage.mock.calls[0][2] as { ID: string }).ID).toBe('SwordWorld2.5');
  });

  it('rolls with the system the chat window is set to', async () => {
    const speaker = character('術者');
    chatMessageService.gameType = 'Cthulhu7th';

    await service.sendAsCharacter(speaker, '2d6', { tab });

    expect((sendMessage.mock.calls[0][2] as { ID: string }).ID).toBe('Cthulhu7th');
  });

  it('lets the caller name a system of its own, over the one the window is set to', async () => {
    const speaker = character('術者');
    chatMessageService.gameType = 'Cthulhu7th';

    await service.sendAsCharacter(speaker, '2d6', { tab, gameType: 'SwordWorld2.5' });

    expect((sendMessage.mock.calls[0][2] as { ID: string }).ID).toBe('SwordWorld2.5');
  });

  it('falls back to the dice bot of the palette where no system has been chosen', async () => {
    const speaker = character('術者');
    speaker.chatPalette!.dicebot = 'Cthulhu7th';
    chatMessageService.gameType = '';

    await service.sendAsCharacter(speaker, '2d6', { tab });

    expect((sendMessage.mock.calls[0][2] as { ID: string }).ID).toBe('Cthulhu7th');
  });

  describe("speaking with no piece of the reader's own", () => {
    afterEach(() => {
      PeerCursor.myCursor = null!;
    });

    it("speaks as the reader themselves, under the room's system where none is asked for", async () => {
      const me = PeerCursor.createMyCursor();
      Config.instance.defaultDiceBot = 'SwordWorld2.5';

      await service.sendAsSelf('2d6', { tab });

      const [sentTab, text, system, from] = sendMessage.mock.calls[0];
      expect(sentTab).toBe(tab);
      expect(text).toBe('2d6');
      expect((system as { ID: string }).ID).toBe('SwordWorld2.5');
      expect(from).toBe(me.identifier);
    });

    it("rolls under the system asked for over the room's, as the system found for nobody is", async () => {
      PeerCursor.createMyCursor();
      Config.instance.defaultDiceBot = 'SwordWorld2.5';

      await service.sendAsSelf('2d6', { tab, gameType: 'Cthulhu7th' });

      expect((sendMessage.mock.calls[0][2] as { ID: string }).ID).toBe('Cthulhu7th');
      expect(((await service.gameSystemFor(null)) as unknown as { ID: string }).ID).toBe('SwordWorld2.5');
    });

    it('speaks under a name of its own, filling references in from the piece it is handed', async () => {
      const named = vi.spyOn(chatMessageService, 'sendAsNamed').mockReturnValue(null as never);
      const hero = character('勇者');
      hero.chatPalette!.setPalette('//目星=60');

      await service.sendAsNamed('宝箱', '1d100<={目星}', hero, { tab });
      await service.sendAsNamed('宝箱', '1d100<={目星}', null, { tab });

      expect(named.mock.calls[0][0]).toBe(tab);
      expect(named.mock.calls[0][1]).toBe('1d100<=60');
      expect(named.mock.calls[0][3]).toBe('宝箱');
      expect(named.mock.calls[1][1]).toBe('1d100<={目星}');
      expect(sendMessage).not.toHaveBeenCalled();
    });
  });

  describe('a line that opens with a round command', () => {
    const rounds: number[] = [];

    beforeEach(() => {
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      rounds.length = 0;
      TestBed.inject(TurnOrderService).reset();
      TurnState.instance.history = '[]';
      sendMessage.mockImplementation(() => {
        rounds.push(TurnState.instance.round);
        return { identifier: `said-${rounds.length}` } as never;
      });
    });

    afterEach(() => {
      TestBed.inject(TurnOrderService).reset();
      TurnState.instance.history = '[]';
    });

    it('says the command, moves the round, and then says the rest filled in from the piece', () => {
      const speaker = character('術者');
      speaker.chatPalette?.setPalette('//威力=7');

      const said = service.send(speaker, '&RS 2d6+{威力} 攻撃', { tab, replyTo: 'answered' });

      expect(sendMessage.mock.calls.map((call: unknown[]) => call[1])).toEqual(['&RS', '2d6+7 攻撃']);
      expect(sendMessage.mock.calls.map((call: unknown[]) => call[3])).toEqual([
        speaker.identifier,
        speaker.identifier,
      ]);
      expect(sendMessage.mock.calls.map((call: unknown[]) => call[9])).toEqual([undefined, 'answered']);
      expect(rounds).toEqual([0, 1]);
      expect(said?.identifier).toBe('said-2');
    });

    it('does the same for a line a hotbar slot or a switch has a piece say', async () => {
      const speaker = character('術者');

      await service.sendAsCharacter(speaker, '&RS 始めます', { tab });

      expect(sendMessage.mock.calls.map((call: unknown[]) => call[1])).toEqual(['&RS', '始めます']);
      expect(rounds).toEqual([0, 1]);
    });

    it('does the same for a line said as the reader themselves', async () => {
      await service.sendAsSelf('&RS 始めます', { tab });

      expect(sendMessage.mock.calls.map((call: unknown[]) => call[1])).toEqual(['&RS', '始めます']);
      expect(rounds).toEqual([0, 1]);
    });

    it('says a line as the reader themselves in the colour they speak in', async () => {
      PeerCursor.myCursor.chatColorCode = ['#111111', '#222222', '#333333'];
      PeerCursor.myCursor.chatBubbleDark = ['', '', '#330000'];
      PeerCursor.myCursor.chatColorSlot = 2;

      await service.sendAsSelf('始めます', { tab });

      expect(sendMessage.mock.calls[0][6]).toBe('#333333');
      expect(sendMessage.mock.calls[0][11]).toMatchObject({ dark: '#330000' });
    });

    it('leaves a buff named as a command is to be laid as a buff', () => {
      const speaker = character('術者');

      service.send(speaker, '&RS/効果/3', { tab });

      expect(sendMessage.mock.calls.map((call: unknown[]) => call[1])).toEqual(['&RS/効果/3']);
      expect(TurnState.instance.round).toBe(0);
    });
  });

  describe('a line counting the pieces it goes to', () => {
    let speaker: GameCharacter;
    let rolled: string[];
    let off: () => void;

    beforeEach(() => {
      sendMessage.mockRestore();
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      speaker = character('術者');
      rolled = [];
      off = sendMessage$.subscribe((event) => {
        const target = event.messageTarget;
        rolled.push(target?.text ?? '', ...(target?.alike ?? []).map((alike) => alike.text));
      });
    });

    afterEach(() => {
      off();
      PeerCursor.myCursor = null!;
    });

    function marked(...names: string[]): GameCharacter[] {
      return names.map((name) => markOnTable(character(name)));
    }

    it('comes to every piece marked in each line a `t:` line sends one at a time', () => {
      marked('ゴブリンA', 'ゴブリンB');
      character('見ているだけ');

      const said = service.send(speaker, '2d6+{対象数} 攻撃 :MP-{対象数}*2 t:', { tab });

      expect(said?.text).toBe('2d6+2 攻撃 :MP-2*2 [ゴブリンA]\n2d6+2 攻撃 [ゴブリンB]');
      expect(rolled.map((text) => text.trim())).toEqual(['2d6+2 攻撃 :MP-2*2', '2d6+2 攻撃']);
    });

    it('comes to all of them in every line a `t:範囲` line is split into for them', () => {
      const [first, second, third] = marked('ゴブリンA', 'ゴブリンB', 'ゴブリンC');
      first.chatPalette!.setPalette('//防護=0');
      second.chatPalette!.setPalette('//防護=1');
      third.chatPalette!.setPalette('//防護=2');

      const said = service.send(speaker, '2d6+{対象数}+t{防護} 魔法行使 t:範囲', { tab });

      expect(said?.text).toBe('2d6+3+0 魔法行使 [ゴブリンA、ゴブリンB、ゴブリンC]');
      expect(rolled).toEqual(['2d6+3+0 魔法行使', '2d6+3+0 魔法行使', '2d6+3+1 魔法行使', '2d6+3+2 魔法行使']);
    });

    it('comes to the pieces a `t{}` line reads from, aimed at them by naming their value', () => {
      const pieces = marked('ゴブリンA', 'ゴブリンB', 'ゴブリンC');
      for (const piece of pieces) piece.chatPalette!.setPalette('//弱点=4');

      const said = service.send(speaker, '2d6>=t{弱点} 見破る {対象数}体', { tab });

      expect(said?.text.split('\n')).toEqual([
        '2d6>=4 見破る 3体 [ゴブリンA]',
        '2d6>=4 見破る 3体 [ゴブリンB]',
        '2d6>=4 見破る 3体 [ゴブリンC]',
      ]);
    });

    it('comes to every piece on the table in a line written with `ta`, marked or not', () => {
      marked('ゴブリンA');
      character('ゴブリンB');

      const said = service.send(speaker, '2d6+{対象数} 祝福 ta:', { tab });

      expect(said?.text.split('\n')).toEqual(['2d6+3 祝福 [術者]', '2d6+3 祝福 [ゴブリンA]', '2d6+3 祝福 [ゴブリンB]']);
    });

    it('comes to the pieces on the speaker’s side in a line written with `tc`', () => {
      character('僧侶');
      character('ゴブリン').isNpc = true;

      const said = service.send(speaker, '2d6+{対象数} 呪歌 tc:範囲', { tab });

      expect(said?.text).toBe('2d6+2 呪歌 [術者、僧侶]');
    });

    it('comes to the pieces drawn in a line with a draw, after the line telling what they were drawn from', () => {
      marked('ゴブリンA', 'ゴブリンB', 'ゴブリンC');

      const said = service.send(speaker, '2d6+{対象数} 攻撃 t:rand2', { tab });

      const [drawn, ...lines] = said?.text.split('\n') ?? [];
      const names = lines.map((line) => /\[(.*)\]$/.exec(line)?.[1]);
      expect(drawn).toBe(`(rand2[ゴブリンA,ゴブリンB,ゴブリンC]) ＞ ${names.join(',')}`);
      expect(lines.map((line) => line.replace(/ \[.*\]$/, ''))).toEqual(['2d6+2 攻撃', '2d6+2 攻撃']);
    });

    it('comes to the pieces the caller names in place of those marked', () => {
      marked('ゴブリンA', 'ゴブリンB', 'ゴブリンC');
      const named = [character('オーク')];

      const said = service.send(speaker, ':MP-{対象数} t:HP-1', { tab, targets: named });

      expect(said?.text).toBe(':MP-1 t:HP-1 [オーク]');
    });

    it('comes to nought in a line aimed at nobody, with pieces marked or none', () => {
      marked('ゴブリンA');

      expect(service.send(speaker, ':MP-{対象数}*2 祈る', { tab })?.text).toBe(':MP-0*2 祈る');
      expect(rolled).toEqual([':MP-0*2 祈る']);
    });

    it("is answered first by the speaker's own item of that name, as `{目標値}` is", () => {
      marked('ゴブリンA', 'ゴブリンB');
      speaker.chatPalette!.setPalette('//対象数=5');

      expect(service.send(speaker, '2d6+{対象数} t:範囲', { tab })?.text).toBe('2d6+5 [ゴブリンA、ゴブリンB]');
    });
  });
});
