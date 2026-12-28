import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BattleLaunchService } from '@axe/application/battle/battle-launch.service';
import { StatusAilmentService } from '@axe/application/character/status-ailment.service';
import { CharacterMacroService } from '@axe/application/chat/character-macro.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import {
  piecesDefeated$,
  type PiecesDefeatedEvent,
  resourceEditMessage$,
  type ResourceEditMessageEvent,
} from '@axe/core/event/domain-events';
import { Logger } from '@axe/core/logging/logger';
import { ObjectStore } from '@axe/core/sync/object-store';
import { buffKindOf } from '@axe/domain/character/buff-kind';
import { GameCharacter } from '@axe/domain/character/game-character';
import { newStatusAilment } from '@axe/domain/character/status-ailment';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { ChatMessage, ChatMessageTargetContext } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { DataElement, DataElementAttribute, DataElementRole, DataElementType } from '@axe/domain/data/data-element';
import { applyBuffEdit } from '@axe/domain/data/resource-edit-helpers';
import { ResourceEditProcessor } from '@axe/domain/data/resource-edit-processor';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ChatSendService } from '@axe/features/chat/chat-send.service';
import { RemoteControllerComponent } from '@axe/features/controller/remote-controller/remote-controller.component';
import { expectClosesForAGuest } from '@axe/testing/closes-for-a-guest';
import { expectPanelDragRecovery, PanelDragTestHostComponent } from '@axe/testing/panel-drag-recovery';
import { keepPlayersToOwnPieces, pieceHeldBy, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { PanelBody } from '@axe/ui/components/ui-panel/panel-body';

describe('RemoteControllerComponent', () => {
  let component: RemoteControllerComponent;
  let fixture: ComponentFixture<RemoteControllerComponent>;
  const createdChars: GameCharacter[] = [];

  beforeEach(async () => {
    PeerCursor.createMyCursor();
    TestBed.configureTestingModule({
      imports: [RemoteControllerComponent, PanelDragTestHostComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(RemoteControllerComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    for (const char of createdChars) {
      ObjectStore.instance.remove(char);
    }
    createdChars.length = 0;
  });

  function createChar(name: string): GameCharacter {
    const char = GameCharacter.create(name, 1, '');
    createdChars.push(char);
    return char;
  }

  it('closes once its seat is made a guest, who may no longer write what it writes', () => {
    expectClosesForAGuest(() => TestBed.createComponent(RemoteControllerComponent));
  });

  it('lists the tabs of a buff palette one under the other, a line that parts them in rows left out', () => {
    const char = createChar('勇者');
    char.remoteController!.setPalette('◆◆強化\n攻撃+2 3\n◆◆↓\n◆◆弱体\n毒 2');
    component.character.set(char);

    expect(component.paletteRows().map((row) => row.text)).toEqual(['◆◆強化', '攻撃+2 3', '◆◆弱体', '毒 2']);
  });

  it('lists a piece this seat may not view by its name alone, and takes it only where it is ticked', () => {
    const open = createChar('勇者');
    const kept = createChar('秘密の魔物');
    open.setLocation('table');
    kept.setLocation('table');
    vi.spyOn(TestBed.inject(DisclosureService), 'canView').mockImplementation((character) => character !== kept);
    component.selectTab.set('table');
    fixture.detectChanges();

    expect(component.getGameObjects('table')).toContain(kept);
    expect(component.getTargetCharacters(false)).toContain(open);
    expect(component.getTargetCharacters(false)).not.toContain(kept);
    kept.targeted = true;
    expect(component.getTargetCharacters(true)).toEqual([kept]);
    const card = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="remote-target-秘密の魔物"]')!;
    expect(card.parentElement!.textContent).not.toContain('バフ');
    kept.targeted = false;
  });

  it('names a piece whose name is kept from this seat by no name in the list', () => {
    const masked = createChar('黒幕');
    masked.setLocation('table');
    masked.hideName = true;
    vi.spyOn(TestBed.inject(RolePermissionService), 'canSeeHidden').mockReturnValue(false);
    component.selectTab.set('table');
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).not.toContain('黒幕');
    expect(root.querySelector('[data-testid="remote-target-？？？"]')).not.toBeNull();
  });

  it('names the piece anew in its title once its name is hidden while the remote is open', async () => {
    vi.spyOn(TestBed.inject(RolePermissionService), 'canSeeHidden').mockReturnValue(false);
    const villain = createChar('黒幕');
    component.character.set(villain);
    TestBed.tick();
    const panel = (component as unknown as { panelService: { title: string } }).panelService;
    expect(panel.title).toContain('黒幕');

    villain.hideName = true;
    await Promise.resolve();
    TestBed.tick();

    expect(panel.title).toContain('？？？');
    expect(panel.title).not.toContain('黒幕');
  });

  it('leaves out a piece the table does not draw for this seat, in the dark, under the fog or in stealth', () => {
    const seen = createChar('勇者');
    const unseen = createChar('潜む魔物');
    seen.setLocation('table');
    unseen.setLocation('table');
    vi.spyOn(TestBed.inject(VisionService), 'isTokenVisible').mockImplementation((character) => character !== unseen);

    expect(component.getGameObjects('table')).toContain(seen);
    expect(component.getGameObjects('table')).not.toContain(unseen);
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('lets the panel take the pointer again once the drag ends', async () => {
    await expectPanelDragRecovery(RemoteControllerComponent, {
      beforeOpen: () => {
        if (ChatTabList.instance.chatTabs.length < 1) {
          ChatTabList.instance.addChatTab('テストタブ');
        }
      },
      initialize: (opened) => {
        opened.character.set(createChar('テスト'));
      },
    });
  });

  it('writes nothing back of an edit open when its seat is made a guest and the panel goes', () => {
    const char = createChar('テスト');
    char.remoteController!.setPalette('HP-1');
    PeerCursor.myCursor.role = PeerRole.Player;
    component.character.set(char);
    component.toggleEditMode();
    component.editPalette = '書き換え';

    PeerCursor.myCursor.role = PeerRole.Guest;
    fixture.destroy();

    expect(char.remoteController!.getPalette()).toEqual(['HP-1']);
    PeerCursor.myCursor.role = PeerRole.Player;
  });

  it('writes nothing back of an edit open when its panel was withdrawn', () => {
    const char = createChar('テスト');
    char.remoteController!.setPalette('HP-1');
    PeerCursor.myCursor.role = PeerRole.Player;
    component.character.set(char);
    component.toggleEditMode();
    component.editPalette = '書き換え';
    vi.spyOn(TestBed.inject(PanelService), 'isWithdrawn', 'get').mockReturnValue(true);

    fixture.destroy();

    expect(char.remoteController!.getPalette()).toEqual(['HP-1']);
  });

  it('tells its panel it is about the character it is switched to, which the panel is withdrawn for', () => {
    const first = createChar('勇者');
    const second = createChar('魔法使い');
    component.onSelectedCharacter(first.identifier);

    component.onSelectedCharacter(second.identifier);

    expect(TestBed.inject(PanelService).about()).toBe(second);
  });

  it('opens no edit for a guest', () => {
    const char = createChar('テスト');
    PeerCursor.myCursor.role = PeerRole.Guest;
    component.character.set(char);

    component.toggleEditMode();

    expect(component.isEdit()).toBe(false);
    PeerCursor.myCursor.role = PeerRole.Player;
  });

  it('shows each palette line as written, with nothing before or after it', () => {
    const char = createChar('テスト');
    char.remoteController!.setPalette('HP-1\n//回復=3');
    component.character.set(char);
    fixture.detectChanges();

    const row = (line: number) =>
      (fixture.nativeElement as HTMLElement).querySelector(`[data-line="${line}"]`)!.textContent;
    expect(row(0)).toBe('HP-1');
    expect(row(1)).toBe('//回復=3');
  });

  it('draws a square line under a heading as a sub-heading set in under it, and one with no heading above as a line', () => {
    const char = createChar('テスト');
    char.remoteController!.setPalette('◆回復\n■ポーション\nHP+5');
    component.character.set(char);
    fixture.detectChanges();
    const row = (line: number) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-line="${line}"]`)!;

    expect(row(0).textContent?.trim()).toBe('◆回復');
    expect(row(1).textContent?.trim()).toBe('■ポーション');
    expect(row(1).classList).toContain('pl-6!');
    expect(row(0).classList).not.toContain('pl-6!');

    const without = createChar('別人');
    without.remoteController!.setPalette('■ポーション\nHP+5');
    component.character.set(without);
    fixture.detectChanges();

    expect(row(0).textContent).toBe('■ポーション');
    expect(row(0).classList).toContain('cursor-pointer');
  });

  describe('the tabs the panel sends its word to', () => {
    afterEach(() => {
      for (const tab of [...ChatTabList.instance.chatTabs]) tab.destroy();
    });

    it('lists only the tabs this seat may read and speak in, and moves off one closed to it', () => {
      const open = ChatTabList.instance.addChatTab('雑談');
      const watched = ChatTabList.instance.addChatTab('観戦');
      watched.plCanSpeak = false;
      const hidden = ChatTabList.instance.addChatTab('GMだけ');
      hidden.plCanView = false;
      fixture = TestBed.createComponent(RemoteControllerComponent);
      component = fixture.componentInstance;

      expect(component.sendableChatTabs()).toEqual([open]);
      expect(component.chatTabidentifier()).toBe(open.identifier);

      open.plCanSpeak = false;
      TestBed.inject(ObjectChangeService).notifyChanged(open.identifier);
      TestBed.tick();

      expect(component.sendableChatTabs()).toEqual([]);
      expect(component.chatTabidentifier()).toBe('');
    });

    it('says nothing without a tab it may speak in, rather than in another', () => {
      const watched = ChatTabList.instance.addChatTab('観戦');
      watched.plCanSpeak = false;
      fixture = TestBed.createComponent(RemoteControllerComponent);
      component = fixture.componentInstance;
      const said = vi.spyOn(TestBed.inject(ChatMessageService), 'sendMessage');

      component.character.set(createChar('テスト'));
      component['announce']('HPを1減らしました', { portraitIndex: 0 });

      expect(said).not.toHaveBeenCalled();
      vi.restoreAllMocks();
    });
  });

  describe('where the room keeps a player to their own pieces', () => {
    let tab: ChatTab;

    beforeEach(() => {
      sitAsPlayerInRoom('me');
      tab = ChatTabList.instance.addChatTab('雑談');
      fixture = TestBed.createComponent(RemoteControllerComponent);
      component = fixture.componentInstance;
    });

    afterEach(() => {
      keepPlayersToOwnPieces(false);
      tab.destroy();
      vi.restoreAllMocks();
    });

    function held(owner: string, name: string): GameCharacter {
      const piece = pieceHeldBy(owner, name);
      createdChars.push(piece);
      return piece;
    }

    it('is not switched to a piece the reader may not speak as', () => {
      keepPlayersToOwnPieces(true);
      const own = held('me', '自分の駒');
      component.onSelectedCharacter(own.identifier);

      component.onSelectedCharacter(held('someone', 'よその駒').identifier);

      expect(component.character()).toBe(own);
    });

    it('tells what it did as the reader once the room keeps them from its piece', () => {
      const theirs = held('someone', 'よその駒');
      component.onSelectedCharacter(theirs.identifier);
      const said = vi.spyOn(TestBed.inject(ChatMessageService), 'sendMessage');

      component['announce']('HPを1減らしました', { portraitIndex: 0 });
      keepPlayersToOwnPieces(true);
      component['announce']('HPを1減らしました', { portraitIndex: 0 });

      expect(said.mock.calls.map((call) => call[3])).toEqual([theirs.identifier, PeerCursor.myCursor.identifier]);
      expect(said.mock.results.map((result) => result.value === null)).toEqual([false, false]);
    });
  });

  describe('the kind of the buff the form lays', () => {
    let target: GameCharacter;
    const ailments = () => TestBed.inject(StatusAilmentService).ailments();

    beforeEach(() => {
      TestBed.inject(StatusAilmentService).save([newStatusAilment('毒')]);
      target = createChar('相手');
      target.addExtendData();
      target.setLocation('table');
      target.targeted = true;
      component.selectTab.set('table');
      fixture.detectChanges();
    });

    afterEach(() => {
      target.targeted = false;
      TestBed.inject(StatusAilmentService).save([]);
      StatusAilmentCatalog.forget();
    });

    it('shows the kind the name typed makes the buff while the choice is left as it came', () => {
      component.text.set('盾 防御+1 3');
      expect(component.buffKind()).toBe('buff');

      component.text.set('毒 継続 3');
      expect(component.buffKind()).toBe('debuff');

      component.buffKindPicked.set('buff');
      expect(component.buffKind()).toBe('buff');
    });

    it('lays a name that is a state of the room with no mark, a debuff, while the choice is left as it came', () => {
      component.text.set('毒 継続 3');

      component.sendBuffChat(null);

      const laid = target.buffs.find('毒')!;
      expect(laid.toAttributes()).not.toHaveProperty(DataElementAttribute.BUFF_KIND);
      expect(buffKindOf(laid, ailments())).toBe('debuff');
    });

    it('lays a buff picked by hand as a buff though its name is a state of the room', () => {
      component.text.set('毒 継続 3');
      component.buffKindPicked.set('buff');

      component.sendBuffChat(null);

      const laid = target.buffs.find('毒')!;
      expect(laid.getAttribute(DataElementAttribute.BUFF_KIND)).toBe('buff');
      expect(buffKindOf(laid, ailments())).toBe('buff');
    });

    it('lays a debuff picked by hand as a debuff, whatever its name', () => {
      component.text.set('盾 防御+1 3');
      component.buffKindPicked.set('debuff');

      component.sendBuffChat(null);

      expect(target.buffs.find('盾')!.getAttribute(DataElementAttribute.BUFF_KIND)).toBe('debuff');
    });
  });

  describe('taking a buff off from the buff field', () => {
    let tab: ChatTab;
    let first: GameCharacter;
    let second: GameCharacter;
    let speaker: GameCharacter;
    let edits: ResourceEditMessageEvent[];
    let stopListening: () => void;

    const hpOf = (piece: GameCharacter) => Number(piece.detailDataElement!.getFirstElementByName('HP')!.currentValue);
    const lay = (piece: GameCharacter, command: string) =>
      applyBuffEdit({ command, object: piece, targeted: false }, piece);

    /**
     * Carries out the commands of every line sent since the last call, as the chat's dice bot does
     * on hearing of them, and answers the system lines the tab holds.
     */
    async function carryOut(): Promise<string[]> {
      const processor = new ResourceEditProcessor(
        async () => ({ id: null, result: '', isSecret: false }),
        async () => ({ ID: 'DiceBot' }) as never
      );
      const heard = edits.splice(0);
      for (const edit of heard) {
        await processor.checkResourceEditCommand(
          ObjectStore.instance.get<ChatMessage>(edit.messageIdentifier)!,
          (edit.messageTargetContext ?? []) as ChatMessageTargetContext[]
        );
      }
      return tab.chatMessages.filter((message) => message.from === 'System').map((message) => message.text);
    }

    /** Says a line in the chat window as the speaker, aimed at the pieces marked on the table. */
    function sayInChat(line: string): void {
      TestBed.inject(ChatSendService).send(tab, {
        text: line,
        gameSystem: null,
        sendFrom: speaker.identifier,
        sendTo: '',
        portraitIndex: 0,
        messColor: '#000000',
        replyTo: '',
        quoteOf: '',
        toTicker: false,
      });
    }

    function clearTab(): void {
      for (const message of [...tab.chatMessages]) message.destroy();
    }

    beforeEach(() => {
      if (!ObjectStore.instance.get<DiceBot>('DiceBot')) new DiceBot('DiceBot').initialize();
      tab = ChatTabList.instance.addChatTab('メイン');
      fixture = TestBed.createComponent(RemoteControllerComponent);
      component = fixture.componentInstance;
      speaker = createChar('術者');
      first = createChar('相手A');
      second = createChar('相手B');
      for (const piece of [first, second]) {
        piece.setLocation('table');
        piece.targeted = true;
      }
      component.character.set(speaker);
      component.selectTab.set('table');
      component.chatTabidentifier.set(tab.identifier);
      fixture.detectChanges();
      edits = [];
      stopListening = resourceEditMessage$.subscribe((event) => edits.push(event));
    });

    afterEach(() => {
      stopListening();
      first.targeted = false;
      second.targeted = false;
      vi.restoreAllMocks();
      for (const each of [...ChatTabList.instance.chatTabs]) each.destroy();
    });

    it('takes it off every ticked target by the chat’s own command, giving back what it moved and saying what the chat says', async () => {
      const hpBefore = hpOf(first);
      lay(first, '&!衰弱/HP/-/2/3');
      lay(second, '&!衰弱/HP/-/2/3');
      expect(hpOf(first)).toBe(hpBefore - 2);

      component.text.set('衰弱 HP-2 3');
      component.removeBuffChat();

      expect(
        edits.map((edit) => (edit.messageTargetContext as ChatMessageTargetContext[]).map((aimed) => aimed.text))
      ).toEqual([['t&衰弱-', 't&衰弱-']]);
      const fromPanel = await carryOut();
      expect(first.buffs.find('衰弱')).toBeNull();
      expect(second.buffs.find('衰弱')).toBeNull();
      expect(hpOf(first)).toBe(hpBefore);
      expect(hpOf(second)).toBe(hpBefore);
      expect(fromPanel).toEqual(['[相手A] 衰弱を消去    [相手B] 衰弱を消去']);
      expect(component.text()).toBe('');

      clearTab();
      lay(first, '&!衰弱/HP/-/2/3');
      lay(second, '&!衰弱/HP/-/2/3');
      sayInChat('t&衰弱-');
      expect(await carryOut()).toEqual(fromPanel);
    });

    it('says what the chat says when no target wears a buff of the name, and takes nothing off', async () => {
      first.buffs.addRound('毒', '継続', 3);
      component.text.set('麻痺');
      component.removeBuffChat();
      const fromPanel = await carryOut();
      const linesFromPanel = tab.chatMessages.map((message) => message.text);

      clearTab();
      sayInChat('t&麻痺-');

      expect(await carryOut()).toEqual(fromPanel);
      expect(tab.chatMessages.map((message) => message.text)).toEqual(linesFromPanel);
      expect(fromPanel.join('')).not.toContain('消去');
      expect(first.buffs.find('毒')).not.toBeNull();
    });

    it('may be pressed as the add button may: nothing for no name, the same error for no target', () => {
      const send = vi.spyOn(TestBed.inject(CharacterMacroService), 'send');
      first.buffs.addRound('毒', '継続', 3);

      component.text.set('   ');
      component.removeBuffChat();
      component.sendBuffChat(null);
      expect(component.errorMessageBuff).toBe('');

      first.targeted = false;
      second.targeted = false;
      component.text.set('毒');
      component.removeBuffChat();
      const removing = component.errorMessageBuff;
      component.errorMessageBuff = '';
      component.sendBuffChat(null);

      expect(removing).not.toBe('');
      expect(removing).toBe(component.errorMessageBuff);
      expect(send).not.toHaveBeenCalled();
      expect(first.buffs.find('毒')).not.toBeNull();
    });

    it('sends nothing for a name the chat reads as another command, and says why', () => {
      const send = vi.spyOn(TestBed.inject(CharacterMacroService), 'send');

      for (const name of ['リセット', '*', 'R']) {
        component.text.set(name);
        component.removeBuffChat();

        expect(component.errorMessageBuff, name).toContain(name);
      }
      expect(send).not.toHaveBeenCalled();
      expect(component.text()).toBe('R');
    });

    it('offers the remove button beside the add button', () => {
      const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
        '[data-testid="remote-buff-remove"]'
      )!;
      const removed = vi.spyOn(component, 'removeBuffChat');

      button.click();

      expect(button.textContent).toContain('外す');
      expect(removed).toHaveBeenCalledOnce();
    });
  });

  describe('targetBlockClick', () => {
    it('turns a target off', () => {
      const char = createChar('test');
      char.targeted = true;
      component.targetBlockClick(char);
      expect(char.targeted).toBe(false);
    });

    it('turns one on', () => {
      const char = createChar('test');
      char.targeted = false;
      component.targetBlockClick(char);
      expect(char.targeted).toBe(true);
    });

    it('takes no tick for a piece kept from every aim, whose box cannot be pressed', () => {
      const memo = createChar('メモ');
      memo.setLocation('table');
      memo.setUntargetable(true);
      component.selectTab.set('table');
      fixture.detectChanges();

      component.targetBlockClick(memo);
      component.allBoxCheck({ check: true });

      expect(memo.targeted).toBe(false);
      const card = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="remote-target-メモ"]')!;
      expect(card.querySelector('input')!.disabled).toBe(true);
    });

    it('says the targets have changed', () => {
      const uiSignalService = TestBed.inject(UiSignalService);
      const spy = vi.spyOn(uiSignalService, 'notifyTargetChange');
      const char = createChar('test');
      component.targetBlockClick(char);
      expect(spy).toHaveBeenCalledWith(char.identifier, 'character');
    });
  });

  describe('getTargetCharacters', () => {
    it('returns the targeted characters alone when asked for them', () => {
      const char1 = createChar('a');
      const char2 = createChar('b');
      char1.targeted = true;
      char2.targeted = false;
      vi.spyOn(component, 'getGameObjects').mockReturnValue([char1, char2]);

      const result = component.getTargetCharacters(true);
      expect(result).toEqual([char1]);
    });

    it('returns every character that is not hidden otherwise', () => {
      const char1 = createChar('a');
      const char2 = createChar('b');
      char1.targeted = true;
      char2.targeted = false;
      vi.spyOn(component, 'getGameObjects').mockReturnValue([char1, char2]);

      const result = component.getTargetCharacters(false);
      expect(result).toEqual([char1, char2]);
    });

    it('leaves out a character hidden from the list', () => {
      const char1 = createChar('a');
      const char2 = createChar('b');
      char1.targeted = true;
      char1.hideInventory = true;
      char2.targeted = true;
      char2.hideInventory = false;
      vi.spyOn(component, 'getGameObjects').mockReturnValue([char1, char2]);

      const result = component.getTargetCharacters(true);
      expect(result).toEqual([char2]);
    });
  });

  describe('counterChoices', () => {
    function addResource(character: GameCharacter, name: string): void {
      character.detailDataElement!.appendChild(
        DataElement.create(name, 0, {
          [DataElementAttribute.ROLE]: DataElementRole.FIELD,
          type: DataElementType.NUMBER_RESOURCE,
          currentValue: 0,
        })
      );
    }

    function offeredNames(): string[] {
      return component.counterChoices().map((choice) => choice.name);
    }

    it('builds the buttons from the pieces that are targeted', () => {
      const targeted = createChar('狙ったコマ');
      const other = createChar('ほかのコマ');
      addResource(targeted, '正気度');
      addResource(other, '弾薬');
      targeted.targeted = true;
      other.targeted = false;
      vi.spyOn(component, 'getGameObjects').mockReturnValue([targeted, other]);

      expect(offeredNames()).toContain('正気度');
      expect(offeredNames()).not.toContain('弾薬');
    });

    it('keeps the items of a ticked piece whose contents are kept from this seat off the buttons', () => {
      const open = createChar('勇者');
      const kept = createChar('秘密の魔物');
      addResource(open, '正気度');
      addResource(kept, '隠し玉');
      kept.targeted = true;
      vi.spyOn(component, 'getGameObjects').mockReturnValue([open, kept]);
      vi.spyOn(TestBed.inject(DisclosureService), 'canView').mockImplementation((character) => character !== kept);

      expect(offeredNames()).toContain('正気度');
      expect(offeredNames()).not.toContain('隠し玉');
      kept.targeted = false;
    });

    it('offers an item put on a piece in the sheet once the change is told', async () => {
      const char = createChar('コマ');
      vi.spyOn(component, 'getGameObjects').mockReturnValue([char]);
      await Promise.resolve();
      expect(offeredNames()).not.toContain('正気度');

      addResource(char, '正気度');
      await Promise.resolve();

      expect(offeredNames()).toContain('正気度');
    });

    it('stands in with every piece in the tab while none is targeted', () => {
      const first = createChar('a');
      const second = createChar('b');
      addResource(second, '弾薬');
      vi.spyOn(component, 'getGameObjects').mockReturnValue([first, second]);

      expect(offeredNames()).toContain('弾薬');
    });

    it('lets go of a chosen item the pieces no longer carry', () => {
      const char = createChar('コマ');
      vi.spyOn(component, 'getGameObjects').mockReturnValue([char]);
      component.remoteSelect('架空の項目', 'now', '架空の項目');

      component.dropChosenIfGone();

      expect(component.remoteControllerSelect().name).toBe('');
    });

    it('keeps one they do carry', () => {
      const char = createChar('コマ');
      vi.spyOn(component, 'getGameObjects').mockReturnValue([char]);
      component.remoteSelect('HP', 'now', 'HP現在値');

      component.dropChosenIfGone();

      expect(component.remoteControllerSelect().name).toBe('HP');
    });
  });

  describe('the items the room picks for its remotes', () => {
    function addItem(character: GameCharacter, name: string, type: string): DataElement {
      const element = DataElement.create(name, 3, {
        [DataElementAttribute.ROLE]: DataElementRole.FIELD,
        type,
        ...(type === DataElementType.NUMBER_RESOURCE ? { currentValue: 3 } : {}),
      });
      character.detailDataElement!.appendChild(element);
      return element;
    }

    afterEach(() => {
      Config.instance.controllerResources = null;
    });

    it('offers every item while the room has picked none', () => {
      const char = createChar('コマ');
      addItem(char, '正気度', DataElementType.NUMBER_RESOURCE);
      addItem(char, '信仰', DataElementType.TEXT);
      vi.spyOn(component, 'getGameObjects').mockReturnValue([char]);

      expect(component.counterChoices().map((choice) => choice.name)).toEqual(
        expect.arrayContaining(['正気度', '信仰'])
      );
    });

    it('offers only the items picked, as soon as the pick changes', () => {
      const char = createChar('コマ');
      addItem(char, '正気度', DataElementType.NUMBER_RESOURCE);
      addItem(char, '信仰', DataElementType.TEXT);
      vi.spyOn(component, 'getGameObjects').mockReturnValue([char]);
      component.counterChoices();

      Config.instance.controllerResources = ['信仰'];
      TestBed.inject(ObjectChangeService).notifyChanged('Config');

      expect(component.counterChoices().map((choice) => choice.name)).toEqual(['信仰']);
    });

    it('leaves an item not picked off the cards, keeping a check box and the line breaks', () => {
      const char = createChar('コマ');
      const sanity = addItem(char, '正気度', DataElementType.NUMBER_RESOURCE);
      const faith = addItem(char, '信仰', DataElementType.TEXT);
      const poisoned = addItem(char, '毒', DataElementType.CHECK);
      const lineBreak = DataElement.create(component.newLineString);
      const inventory = TestBed.inject(GameObjectInventoryService);
      vi.spyOn(inventory.tableInventory, 'dataElementMap', 'get').mockReturnValue(
        new Map([[char.identifier, [sanity, lineBreak, faith, null, poisoned]]])
      );
      char.setLocation('table');

      Config.instance.controllerResources = ['信仰'];
      TestBed.inject(ObjectChangeService).notifyChanged('Config');

      expect(component.getInventoryTags(char)).toEqual([lineBreak, faith, null, poisoned]);
    });
  });

  describe('which part of an item is moved', () => {
    function chooseHp(): void {
      const char = createChar('コマ');
      vi.spyOn(component, 'getGameObjects').mockReturnValue([char]);
      const hp = component.counterChoices().find((choice) => choice.name === 'HP')!;
      component.chooseResource(hp);
    }

    it('offers every slot of a resource', () => {
      chooseHp();

      expect(component.chosenSlots()).toEqual(['now', 'max', 'maxBase', 'maxCorrection', 'minBase', 'minCorrection']);
    });

    it('offers none for an item that has only its value', () => {
      const char = createChar('コマ');
      vi.spyOn(component, 'getGameObjects').mockReturnValue([char]);
      const text = component.counterChoices().find((choice) => !choice.isResource)!;

      component.chooseResource(text);

      expect(component.chosenSlots()).toEqual([]);
    });

    it('starts on the value itself', () => {
      chooseHp();

      expect(component.isChosenSlot('now')).toBe(true);
    });

    it('takes a slot and says so in what the operation will read as', () => {
      chooseHp();

      component.chooseSlot('maxBase');

      expect(component.remoteControllerSelect().nowOrMax).toBe('maxBase');
      // Japanese runs the item and the part together, with nothing between to read as a missing word.
      expect(component.remoteControllerSelect().dispName).toBe('HP最大値ベース');
      expect(component.isChosenSlot('maxBase')).toBe(true);
    });

    it('keeps the slot as the item changes, so a row of pieces takes the same part', () => {
      chooseHp();
      component.chooseSlot('maxBase');
      const mp = component.counterChoices().find((choice) => choice.name === 'MP')!;

      component.chooseResource(mp);

      expect(component.remoteControllerSelect()).toMatchObject({ name: 'MP', nowOrMax: 'maxBase' });
    });

    it('falls back to the value for an item with no other part to move', () => {
      chooseHp();
      component.chooseSlot('maxCorrection');
      const text = component.counterChoices().find((choice) => !choice.isResource)!;

      component.chooseResource(text);

      expect(component.remoteControllerSelect().nowOrMax).toBe('now');
    });
  });

  describe('allBoxCheck', () => {
    it('targets every character', () => {
      const char1 = createChar('a');
      const char2 = createChar('b');
      char1.targeted = false;
      char2.targeted = false;
      vi.spyOn(component, 'getGameObjects').mockReturnValue([char1, char2]);

      component.allBoxCheck({ check: true });
      expect(char1.targeted).toBe(true);
      expect(char2.targeted).toBe(true);
    });

    it('clears every target', () => {
      const char1 = createChar('a');
      const char2 = createChar('b');
      char1.targeted = true;
      char2.targeted = true;
      vi.spyOn(component, 'getGameObjects').mockReturnValue([char1, char2]);

      component.allBoxCheck({ check: false });
      expect(char1.targeted).toBe(false);
      expect(char2.targeted).toBe(false);
    });

    it('leaves a piece kept from the reader to its own row, and still takes it off with the rest', () => {
      const shown = createChar('a');
      const keptBack = createChar('b');
      vi.spyOn(TestBed.inject(DisclosureService), 'canView').mockImplementation((character) => character !== keptBack);
      vi.spyOn(component, 'getGameObjects').mockReturnValue([shown, keptBack]);

      component.allBoxCheck({ check: true });
      expect([shown.targeted, keptBack.targeted]).toEqual([true, false]);

      keptBack.targeted = true;
      component.allBoxCheck({ check: false });
      expect([shown.targeted, keptBack.targeted]).toEqual([false, false]);
    });
  });
  describe('the battle stage', () => {
    let battle: { play: ReturnType<typeof vi.fn>; playLineupAs: ReturnType<typeof vi.fn> };

    beforeEach(() => {
      localStorage.clear();
      battle = TestBed.inject(BattleLaunchService) as unknown as typeof battle;
      vi.spyOn(battle, 'play').mockReturnValue({} as never);
      vi.spyOn(battle, 'playLineupAs').mockReturnValue({} as never);
    });

    it('has the character it works for strike the ticked targets', () => {
      const hero = createChar('勇者');
      const goblin = createChar('ゴブリン');
      component.character.set(hero);
      vi.spyOn(component, 'getTargetCharacters').mockReturnValue([goblin, hero]);

      component.playBattle();

      expect(battle.play).toHaveBeenCalledWith({ attacker: hero, defenders: [goblin] }, 'everywhere');
      expect(battle.playLineupAs).not.toHaveBeenCalled();
    });

    it('has the character it works for strike the other side of the lineup, with no target ticked', () => {
      const hero = createChar('勇者');
      component.character.set(hero);
      vi.spyOn(component, 'getTargetCharacters').mockReturnValue([]);

      component.playBattle();

      expect(battle.playLineupAs).toHaveBeenCalledWith(hero, 'everywhere');
    });

    it('plays nothing for the room for one who only watches', () => {
      const role = PeerCursor.myCursor.role;
      PeerCursor.myCursor.role = PeerRole.Guest;
      try {
        component.character.set(createChar('勇者'));
        vi.spyOn(component, 'getTargetCharacters').mockReturnValue([createChar('ゴブリン')]);

        component.playBattle();

        expect(battle.play).not.toHaveBeenCalled();
        expect(battle.playLineupAs).not.toHaveBeenCalled();
      } finally {
        PeerCursor.myCursor.role = role;
      }
    });

    it('says so when there is no bout to play', () => {
      component.character.set(createChar('勇者'));
      vi.spyOn(component, 'getTargetCharacters').mockReturnValue([]);
      battle.playLineupAs.mockReturnValue(null);

      component.playBattle();

      expect(component.errorMessageController).not.toBe('');
    });

    it('plays a change made from here on the stage, reading the targets before it is made', () => {
      const hero = createChar('勇者');
      const goblin = createChar('ゴブリン');
      const hpBefore = Number(goblin.detailDataElement?.getFirstElementByName('HP')?.currentValue);
      component.character.set(hero);
      fixture.detectChanges();
      vi.spyOn(component, 'getTargetCharacters').mockReturnValue([goblin]);
      vi.spyOn(component as unknown as { announce: () => void }, 'announce').mockImplementation(() => undefined);
      const finish = vi.spyOn(battle as unknown as BattleLaunchService, 'finish').mockReturnValue(null);
      component.remoteControllerSelect.set({ name: 'HP', nowOrMax: 'now', dispName: 'HP' });
      component.remoteNumber = -3;

      component.remoteChangeValue();
      expect(finish).not.toHaveBeenCalled();

      component.setBattleOnChange(true);
      component.remoteChangeValue();

      expect(finish).toHaveBeenCalledTimes(1);
      const [take] = finish.mock.calls[0];
      expect(take.request.attacker).toBe(hero);
      expect(take.request.defenders).toEqual([goblin]);
      const reading = [...(take.before.get(goblin.identifier)?.resources.values() ?? [])].find(
        (resource) => resource.name === 'HP'
      );
      expect(reading?.current).toBe(hpBefore - 3);
    });

    it('says only the change to a piece kept from anyone, and what is left to the game masters alone', () => {
      const hero = createChar('勇者');
      const goblin = createChar('ゴブリン');
      goblin.disclosureMode = 'gm';
      const hpBefore = Number(goblin.detailDataElement?.getFirstElementByName('HP')?.currentValue);
      component.character.set(hero);
      fixture.detectChanges();
      vi.spyOn(component, 'getTargetCharacters').mockReturnValue([goblin]);
      const said = { tabIdentifier: 'tab', timestamp: 10, name: '勇者' };
      const announce = vi
        .spyOn(component as unknown as { announce: (text: string) => unknown }, 'announce')
        .mockReturnValue(said);
      const told = vi
        .spyOn(
          component as unknown as { tellThoseWhoMaySee: (line: unknown, text: string, pieces: unknown) => void },
          'tellThoseWhoMaySee'
        )
        .mockImplementation(() => undefined);
      component.remoteControllerSelect.set({ name: 'HP', nowOrMax: 'now', dispName: 'HP' });
      component.remoteNumber = -3;

      component.remoteChangeValue();

      expect(announce.mock.calls[0][0]).toContain('[ゴブリン]');
      expect(announce.mock.calls[0][0]).not.toContain(`${hpBefore - 3}`);
      expect(told).toHaveBeenCalledWith(said, expect.stringContaining(`[ゴブリン ${hpBefore}>${hpBefore - 3}]`), [
        goblin,
      ]);

      announce.mockClear();
      told.mockClear();
      component.remoteNumber = -hpBefore;
      component.remoteChangeValue();

      expect(announce.mock.calls[0][0]).toContain(`[ゴブリン ${hpBefore - 3}>`);
      expect(told).not.toHaveBeenCalled();
    });

    it('tells the pieces a change brings down, as resource commands said in chat tell them', () => {
      const goblin = createChar('ゴブリン');
      const orc = createChar('オーク');
      goblin.detailDataElement!.getFirstElementByName('HP')!.currentValue = 3;
      orc.detailDataElement!.getFirstElementByName('HP')!.currentValue = 30;
      component.character.set(createChar('勇者'));
      fixture.detectChanges();
      vi.spyOn(component, 'getTargetCharacters').mockReturnValue([goblin, orc]);
      vi.spyOn(component as unknown as { announce: () => unknown }, 'announce').mockReturnValue({
        identifier: 'said',
        tabIdentifier: 'tab',
      });
      const fallen: PiecesDefeatedEvent[] = [];
      const stop = piecesDefeated$.subscribe((event) => fallen.push(event));
      component.remoteControllerSelect.set({ name: 'HP', nowOrMax: 'now', dispName: 'HP' });
      component.remoteNumber = -5;

      try {
        component.remoteChangeValue();
        component.remoteChangeValue();
      } finally {
        stop();
      }

      expect(fallen).toEqual([{ messageIdentifier: 'said', tabIdentifier: 'tab', pieces: [goblin.identifier] }]);
    });

    it('remembers whether changes are played on the stage', () => {
      component.setBattleOnChange(true);

      expect(component.battleOnChange()).toBe(true);
      expect(TestBed.createComponent(RemoteControllerComponent).componentInstance.battleOnChange()).toBe(true);
    });
  });

  describe('the dice bot the panel loads', () => {
    afterEach(() => vi.restoreAllMocks());

    it('is taken up once it has loaded', async () => {
      vi.spyOn(DiceBot, 'loadGameSystemAsync').mockResolvedValue({ ID: 'Cthulhu7th' } as never);

      component.gameType = 'Cthulhu7th';

      await vi.waitFor(() => expect(component.gameType).toBe('Cthulhu7th'));
    });

    it('is left as it was, with a warning, when it cannot be loaded', async () => {
      vi.spyOn(DiceBot, 'loadGameSystemAsync').mockRejectedValue(new Error('no such system'));
      const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
      const before = component.gameType;

      component.gameType = 'Missing';

      await vi.waitFor(() => expect(warn).toHaveBeenCalled());
      expect(component.gameType).toBe(before);
    });
  });
});

describe('RemoteControllerComponent in a panel', () => {
  const fit = signal({ narrow: false, low: false });
  const asked: number[] = [];
  let fixture: ComponentFixture<RemoteControllerComponent>;

  beforeEach(async () => {
    PeerCursor.createMyCursor();
    fit.set({ narrow: false, low: false });
    asked.length = 0;
    TestBed.configureTestingModule({
      imports: [RemoteControllerComponent],
      providers: [
        ...TEST_PROVIDERS,
        {
          provide: PanelBody,
          useValue: {
            fit,
            askNarrowBelow: (width: number) => {
              asked.push(width);
              return () => {};
            },
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(RemoteControllerComponent);
    fixture.detectChanges();
  });

  function part(id: string): HTMLElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);
  }

  function shown(id: string): boolean {
    return !part(id)!.hidden;
  }

  function layOut(narrow: boolean): void {
    fit.set({ narrow, low: false });
    fixture.detectChanges();
  }

  it('asks its panel to be laid out narrow below the width its two columns stand side by side in', () => {
    expect(asked).toEqual([600]);
  });

  it('stands the buffs, the resources and the pieces to aim at side by side in a wide panel', () => {
    layOut(false);

    expect(part('remote-section-targets')).toBeNull();
    expect([shown('remote-buff-section'), shown('remote-resource-section'), shown('remote-targets')]).toEqual([
      true,
      true,
      true,
    ]);
  });

  it('shows one of them at a time behind a switch in a narrow panel, the pieces to aim at first', () => {
    layOut(true);

    expect([shown('remote-buff-section'), shown('remote-resource-section'), shown('remote-targets')]).toEqual([
      false,
      false,
      true,
    ]);

    part('remote-section-buff')!.click();
    fixture.detectChanges();

    expect([shown('remote-buff-section'), shown('remote-resource-section'), shown('remote-targets')]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('opens behind the switch a section folded while the panel was wide', () => {
    fixture.componentInstance.buffSectionOpen.set(false);
    layOut(false);
    const folded = part('remote-buff-section')!.textContent;

    layOut(true);
    part('remote-section-buff')!.click();
    fixture.detectChanges();

    expect(part('remote-buff-section')!.textContent!.length).toBeGreaterThan(folded!.length);
  });
});
