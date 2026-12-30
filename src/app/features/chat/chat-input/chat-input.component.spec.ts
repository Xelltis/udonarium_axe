import { Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ChatLintService } from '@axe/application/chat/chat-lint.service';
import { ChatPaletteWriteService } from '@axe/application/chat/chat-palette-write.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { DenseLayoutService } from '@axe/application/ui/dense-layout.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import { VoiceSlotsService } from '@axe/application/voice/voice-slots.service';
import { localDispatch } from '@axe/core/network/network-messaging';
import { getPeerContext } from '@axe/core/network/peer-context-source';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import type { ChatOutgoing } from '@axe/domain/chat/chat-outgoing';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { OPEN_STAMP_RULES, withStampsAllowed, withStampUseOn } from '@axe/domain/chat/stamp-rules';
import { DataElement } from '@axe/domain/data/data-element';
import { DiceStage } from '@axe/domain/dice/dice-3d/dice-stage';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { encodeVnEmote, VN_EMOTE_DEFAULT } from '@axe/domain/visual-novel/vn-emote';
import { ChatColorSettingComponent } from '@axe/features/chat/chat-color-setting/chat-color-setting.component';
import { ChatComposeService } from '@axe/features/chat/chat-compose.service';
import { CHAT_EDITOR_LOADER, type ChatEditorModule } from '@axe/features/chat/chat-editor/chat-editor-loader';
import { ChatInputComponent } from '@axe/features/chat/chat-input/chat-input.component';
import { StampPickerService } from '@axe/features/chat/stamp/stamp-picker.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { keepPlayersToOwnPieces, pieceHeldBy, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { lookBy, setSeatDisplay } from '@axe/testing/seat-view';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { AnchoredPopover } from '@axe/ui/anchored-popover';

type Outgoing = Parameters<Parameters<ChatInputComponent['chat']['subscribe']>[0]>[0];

/** A panel of its own around one input, which is what a chat window is as far as this cares. */
@Component({
  selector: 'panel-host',
  imports: [ChatInputComponent],
  template: '<chat-input [canSpeak]="true"></chat-input>',
  providers: [ChatComposeService],
})
class PanelHostComponent {}

/** A stand-in for what the voice call draws beside whom the box speaks as, showing what it is given. */
@Component({
  selector: 'voice-stub',
  template: '<span data-testid="voice-stub">{{ speaker() }}|{{ compact() }}</span>',
})
class VoiceStubComponent {
  readonly speaker = input('');
  readonly compact = input(false);
}

describe('ChatInputComponent', () => {
  let component: ChatInputComponent;
  let fixture: ComponentFixture<ChatInputComponent>;
  const gameSystem = { ID: 'DiceBot' } as unknown as Awaited<ReturnType<typeof DiceBot.loadGameSystemAsync>>;

  beforeEach(async () => {
    PeerCursor.createMyCursor();
    await TestBed.configureTestingModule({
      imports: [ChatInputComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  beforeEach(() => {
    vi.spyOn(DiceBot, 'gameSystemForLineAsync').mockResolvedValue(gameSystem);
    fixture = TestBed.createComponent(ChatInputComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function sent(): Promise<Outgoing> {
    return new Promise((resolve) => component.chat.subscribe(resolve));
  }

  function speaker(name: string): GameCharacter {
    const character = GameCharacter.create(name, 1, '');
    character.chatColorCode = ['#111111', '#222222', '#333333'];
    character.chatBubbleLight = ['#aaaaaa', '#bbbbbb', '#cccccc'];
    character.chatBubbleDark = ['#444444', '#555555', '#666666'];
    return character;
  }

  it('moves a whisper onto the cursor its target came back on, once the one it left is taken away', () => {
    const before = new PeerCursor('bob-before');
    before.initialize();
    before.userId = 'user-bob';
    const after = new PeerCursor('bob-after');
    after.initialize();
    after.userId = 'user-bob';
    try {
      component.sendTo = 'bob-before';

      ObjectStore.instance.remove(before);
      localDispatch('DELETE_GAME_OBJECT', { aliasName: PeerCursor.aliasName, identifier: 'bob-before' }, 'peer-b');

      expect(component.sendTo).toBe('bob-after');
    } finally {
      ObjectStore.instance.remove(after);
    }
  });

  it('tells nobody this seat is typing a whisper to a seat gone, and the seat whispered to alone where it is here', () => {
    const tell = vi.spyOn(component['writingNotice'], 'tell');
    component.sendTo = 'bob-gone';
    component.text = 'こ';
    component.onInput();
    expect(tell).toHaveBeenLastCalledWith(expect.any(String), [], component.sendFrom);

    const bob = new PeerCursor('bob-here');
    bob.peerId = 'peer-of-bob';
    bob.initialize();
    try {
      component.sendTo = 'bob-here';
      component.text = 'こん';
      component.onInput();
      expect(tell).toHaveBeenLastCalledWith(expect.any(String), ['peer-of-bob'], component.sendFrom);
    } finally {
      ObjectStore.instance.remove(bob);
    }
  });

  it('draws what the voice call puts beside whom it speaks as, given that speaker, and nothing in a build without it', async () => {
    const character = speaker('ヒロ');
    try {
      const root = fixture.nativeElement as HTMLElement;
      component.sendFrom = character.identifier;
      fixture.detectChanges();
      await fixture.whenStable();
      expect(root.querySelector('voice-stub')).toBeNull();

      TestBed.inject(VoiceSlotsService).chatVoice.set(VoiceStubComponent);
      fixture.detectChanges();
      await fixture.whenStable();

      const drawn = root.querySelector('voice-stub')!;
      expect(drawn.textContent).toBe(`${character.identifier}|false`);
      expect(drawn.previousElementSibling!.classList).toContain('chat-select--from');
    } finally {
      character.destroy();
    }
  });

  it('sends a guest’s lines in the guest’s own colours, which their colour panel sets, not the piece’s', () => {
    const character = speaker('ヒロ');
    const role = PeerCursor.myCursor.role;
    const colors = PeerCursor.myCursor.chatColorCode;
    PeerCursor.myCursor.chatColorCode = ['#abcdef', '#abcdef', '#abcdef'];
    try {
      component.sendFrom = character.identifier;
      expect(component.chatColor(0)).toBe('#111111');

      PeerCursor.myCursor.role = PeerRole.Guest;
      expect(component.chatColor(0)).toBe('#abcdef');
    } finally {
      PeerCursor.myCursor.role = role;
      PeerCursor.myCursor.chatColorCode = colors;
      character.destroy();
    }
  });

  it('sets a guest speaking as a piece the colours of their own lines, not the piece’s', () => {
    const character = speaker('ヒロ');
    const opened: { tabletopObject?: unknown }[] = [];
    vi.spyOn(TestBed.inject(PanelService), 'open').mockImplementation(() => {
      const panel = {};
      opened.push(panel);
      return panel as never;
    });
    const role = PeerCursor.myCursor.role;
    try {
      component.sendFrom = character.identifier;
      component.showColorSetting();
      expect(opened[0].tabletopObject).toBe(character);

      vi.spyOn(TestBed.inject(PanelService), 'closeSingle').mockReturnValue(false);
      PeerCursor.myCursor.role = PeerRole.Guest;
      component.showColorSetting();
      expect(opened[1].tabletopObject).toBeNull();
    } finally {
      PeerCursor.myCursor.role = role;
      character.destroy();
      vi.restoreAllMocks();
    }
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('the portrait slider', () => {
    function withPortraits(count: number): GameCharacter {
      const character = speaker('役者');
      for (let index = character.imageDataElement!.children.length; index < count; index++) {
        character.imageDataElement!.appendChild(
          DataElement.create('imageIdentifier', `face-${index}`, { type: 'image' })
        );
      }
      return character;
    }

    const slider = () => {
      fixture.detectChanges();
      return fixture.nativeElement.querySelector(
        '[data-testid="chat-input-portraits"] input[type="range"]'
      ) as HTMLInputElement | null;
    };

    async function speakAs(character: GameCharacter): Promise<void> {
      component.sendFrom = character.identifier;
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    it('runs through the portraits of a speaker with several, at the start of the row of buttons', async () => {
      await speakAs(withPortraits(3));

      expect(slider()?.max).toBe('2');
      const row = slider()?.closest('[data-testid="chat-input-edits"]');
      expect(row).not.toBeNull();
      expect(row?.firstElementChild?.matches('[data-testid="chat-input-portraits"]')).toBe(true);
    });

    it('speaks with the portrait the knob is moved to', async () => {
      const character = withPortraits(3);
      await speakAs(character);

      slider()!.value = '2';
      slider()!.dispatchEvent(new Event('input'));

      expect(component.portraitIndex).toBe(2);
      expect(character.selectedPortraitIndex).toBe(2);
    });

    it('has the face by the name in a docked box follow it, moved here or chosen anywhere else', async () => {
      const character = withPortraits(3);
      character.imageDataElement!.children.forEach((picture, at) => {
        (picture as DataElement).value = `./face-${at}.png`;
        ImageStorage.instance.add(ImageFile.create(`./face-${at}.png`));
      });
      fixture.componentRef.setInput('docked', 'column');
      await speakAs(character);
      const face = () => {
        fixture.detectChanges();
        return fixture.nativeElement.querySelector('[data-testid="chat-input-avatar"] img')?.getAttribute('src');
      };
      expect(face()).toBe('./face-0.png');

      slider()!.value = '2';
      slider()!.dispatchEvent(new Event('input'));
      expect(face()).toBe('./face-2.png');

      character.selectedPortraitIndex = 1;
      expect(face()).toBe('./face-1.png');
    });

    it('is left out for a speaker with only one portrait to show', async () => {
      await speakAs(withPortraits(1));

      expect(slider()).toBeNull();
    });
  });

  describe('whom the line goes to', () => {
    const root = () => fixture.nativeElement as HTMLElement;
    const button = () => root().querySelector<HTMLButtonElement>('[data-testid="chat-input-target"]')!;
    const rows = () => Array.from(root().querySelectorAll<HTMLElement>('[data-testid="chat-pick-list-row"]'));
    const rowOf = (name: string) => rows().find((row) => row.textContent?.includes(name))!;
    const tickOf = (name: string) => rowOf(name).querySelector<HTMLElement>('[data-testid="chat-pick-list-tick"]')!;
    const seats: PeerCursor[] = [];

    function seat(name: string, role: PeerRole = PeerRole.Player): PeerCursor {
      const cursor = new PeerCursor(`seat-${name}`);
      cursor.initialize();
      cursor.userId = `user-${name}`;
      cursor.peerId = `peer-${name}`;
      cursor.name = name;
      cursor.role = role;
      seats.push(cursor);
      return cursor;
    }

    function openList(): void {
      fixture.detectChanges();
      const list = root().querySelector<HTMLElement>('[data-testid="chat-input-targets"]')!;
      list.showPopover = () => undefined;
      list.hidePopover = () => undefined;
      button().click();
      fixture.detectChanges();
    }

    beforeEach(() => localStorage.removeItem(STORAGE_KEYS.recentWhisperGroups));

    afterEach(() => {
      for (const cursor of seats.splice(0)) cursor.destroy();
      localStorage.removeItem(STORAGE_KEYS.recentWhisperGroups);
    });

    it.each([
      ['floating', false],
      ['docked', true],
    ])('adds seats by the boxes before their names and keeps the list open, in a %s input', (_case, docked) => {
      const [akira, mina] = [seat('アキラ'), seat('ミナ')];
      fixture.componentRef.setInput('docked', docked);
      openList();

      tickOf('アキラ').click();
      fixture.detectChanges();
      tickOf('ミナ').click();
      fixture.detectChanges();

      expect(component.sendTo).toBe(`${akira.identifier} ${mina.identifier}`);
      expect(button().textContent).toContain('秘話：アキラ、ミナ');
      expect(button().hasAttribute('data-whisper')).toBe(true);
      expect(rowOf('アキラ').getAttribute('aria-selected')).toBe('true');

      tickOf('アキラ').click();
      fixture.detectChanges();
      expect(component.sendTo).toBe(mina.identifier);
    });

    it('puts the list back over its button as what stands under the seats comes and goes', async () => {
      PeerCursor.myCursor.role = PeerRole.Player;
      seat('アキラ');
      openList();
      await fixture.whenStable();
      const place = vi.spyOn(AnchoredPopover.prototype, 'place');

      tickOf('アキラ').click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(place).toHaveBeenCalled();
    });

    it('goes to the one seat whose name is pressed, whoever was chosen, and shuts the list', () => {
      const [akira, mina] = [seat('アキラ'), seat('ミナ')];
      component.sendTo = `${akira.identifier} ${mina.identifier}`;
      openList();

      rowOf('ミナ').click();
      fixture.detectChanges();

      expect(component.sendTo).toBe(mina.identifier);
      expect(rows()).toEqual([]);
    });

    it('offers the group whispered to last again, in one press', async () => {
      const [akira, mina] = [seat('アキラ'), seat('ミナ')];
      component.sendTo = `${akira.identifier} ${mina.identifier}`;
      component.text = 'ひそひそ';
      const outgoing = sent();
      component.sendChat(null);
      expect((await outgoing).sendTo).toBe(`${akira.identifier} ${mina.identifier}`);
      component.sendTo = '';
      openList();

      const group = rows().find((row) => row.textContent?.includes('アキラ、ミナ'))!;
      group.click();
      fixture.detectChanges();

      expect(component.sendTo).toBe(`${akira.identifier} ${mina.identifier}`);
    });

    it('says a whisper is kept from the game master, and lets them in at a press', () => {
      PeerCursor.myCursor.role = PeerRole.Player;
      const [akira, master] = [seat('アキラ'), seat('進行役', PeerRole.GameMaster)];
      const kept = () => root().querySelector('[data-testid="chat-input-kept-from-gm"]');
      openList();
      expect(kept()).toBeNull();

      tickOf('アキラ').click();
      fixture.detectChanges();
      expect(kept()?.textContent).toContain('GMには見えません');
      root().querySelector<HTMLButtonElement>('[data-testid="chat-input-add-gm"]')!.click();
      fixture.detectChanges();

      expect(component.sendTo).toBe(`${akira.identifier} ${master.identifier}`);
      expect(kept()).toBeNull();
    });

    it('goes on to those still here as one of them leaves', () => {
      const [akira, mina] = [seat('アキラ'), seat('ミナ')];
      component.sendTo = `${akira.identifier} ${mina.identifier}`;

      localDispatch('DISCONNECT_PEER', { peerId: akira.peerId }, akira.peerId);

      expect(component.sendTo).toBe(mina.identifier);
    });

    it('answers a whisper to everyone in it, and goes on whispering to them once the answer is dropped', () => {
      const [akira, mina] = [seat('アキラ'), seat('ミナ')];
      const whisper = new ChatMessage();
      whisper.initialize();
      whisper.from = akira.userId;
      whisper.to = `${getPeerContext().userId} ${mina.userId}`;
      PeerCursor.myCursor.userId = getPeerContext().userId;
      try {
        TestBed.inject(UiSignalService).requestChatReply(whisper.identifier);
        fixture.detectChanges();
        expect(component.sendTo).toBe(`${akira.identifier} ${mina.identifier}`);

        component.cancelReply();
        fixture.detectChanges();
        expect(component.sendTo).toBe(`${akira.identifier} ${mina.identifier}`);
      } finally {
        whisper.destroy();
      }
    });
  });

  describe('the dice bot its lines are rolled with', () => {
    let piece: GameCharacter;

    beforeEach(() => {
      piece = speaker('術者');
      fixture.componentRef.setInput('gameType', 'SwordWorld2.5');
      component.sendFrom = piece.identifier;
    });

    afterEach(() => piece.destroy());

    it('is the one the palette of the piece speaking is set to, and the window’s where it is set to none', () => {
      expect(component.rolledGameType()).toBe('SwordWorld2.5');

      piece.chatPalette!.dicebot = 'Cthulhu7th';
      TestBed.inject(ObjectChangeService).notifyChanged(piece.chatPalette!.identifier);

      expect(component.rolledGameType()).toBe('Cthulhu7th');
      component.sendFrom = PeerCursor.myCursor.identifier;
      expect(component.rolledGameType()).toBe('SwordWorld2.5');
    });

    it('goes to the palette of the piece speaking as it is picked, the window left with its own', () => {
      const told = vi.fn();
      component.gameTypeChange.subscribe(told);

      component.gameType = 'Cthulhu7th';

      expect(piece.chatPalette!.dicebot).toBe('Cthulhu7th');
      expect(told).not.toHaveBeenCalled();
      component.sendFrom = PeerCursor.myCursor.identifier;
      component.gameType = 'Emoklore';
      expect(told).toHaveBeenCalledExactlyOnceWith('Emoklore');
      expect(piece.chatPalette!.dicebot).toBe('Cthulhu7th');
    });

    it('is the plain one while it is picked for the piece speaking, until its palette is set to another', () => {
      component.gameType = 'DiceBot';

      expect(component.rolledGameType()).toBe('DiceBot');
      piece.chatPalette!.dicebot = 'Cthulhu7th';
      TestBed.inject(ObjectChangeService).notifyChanged(piece.chatPalette!.identifier);
      expect(component.rolledGameType()).toBe('Cthulhu7th');
    });

    it('rolls the lines of this input alone where this seat may not rewrite the palette', () => {
      vi.spyOn(TestBed.inject(ChatPaletteWriteService), 'mayWrite').mockReturnValue(false);

      component.gameType = 'Cthulhu7th';

      expect(component.rolledGameType()).toBe('Cthulhu7th');
      expect(piece.chatPalette!.dicebot).not.toBe('Cthulhu7th');
    });
  });

  describe('a line of a piece’s palette put in it', () => {
    let writer: GameCharacter;
    let goblin: GameCharacter;
    let golem: GameCharacter;

    const chip = () =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-testid="chat-input-lent-line"]');

    beforeEach(() => {
      writer = speaker('語り手');
      goblin = speaker('ゴブリン');
      golem = speaker('ゴーレム');
      component.sendFrom = writer.identifier;
      component.text = '巨体がゆっくりと立ち上がり';
    });

    afterEach(() => {
      for (const piece of [writer, goblin, golem]) piece.destroy();
    });

    it('is said as the piece, and brings the writer and what they were writing back once it is sent', async () => {
      const chosen = vi.fn();
      component.sendFromChange.subscribe(chosen);
      const outgoing = sent();
      component.putLine([goblin.identifier], '2d6+3 棍棒');
      fixture.detectChanges();
      expect(component.sendFrom).toBe(goblin.identifier);
      expect(chip()?.textContent).toContain('ゴブリンの行');

      component.sendChat(null);

      expect(await outgoing).toMatchObject({ text: '2d6+3 棍棒', sendFrom: goblin.identifier });
      fixture.detectChanges();
      expect([component.sendFrom, component.text]).toEqual([writer.identifier, '巨体がゆっくりと立ち上がり']);
      expect(chip()).toBeNull();
      expect(chosen).not.toHaveBeenCalled();
    });

    it('goes out in the colour its piece speaks in, choosing which leaves the writer with theirs', async () => {
      for (const piece of [writer, goblin]) piece.chatColorCode = ['#111111', '#222222', '#333333'];
      component.setColorNum(2);
      const colorOf = async () => {
        const outgoing = sent();
        component.sendChat(null);
        return (await outgoing).messColor;
      };

      component.putLine([goblin.identifier], '2d6+3 棍棒');
      expect(component.colorSelectNo()).toBe(0);
      component.setColorNum(1);
      expect(await colorOf()).toBe('#222222');

      expect(component.colorSelectNo()).toBe(2);
      expect(await colorOf()).toBe('#333333');
      component.putLine([goblin.identifier], '2d6+3 棍棒');
      expect(component.colorSelectNo()).toBe(1);
    });

    it('has every one of a crowd it is said as speak in the colour chosen for it', () => {
      component.putLine([goblin.identifier, golem.identifier], '2d6');
      component.setColorNum(1);

      expect([writer, goblin, golem].map(({ chatColorSlot }) => chatColorSlot)).toEqual([0, 1, 1]);
    });

    it('is told by the field of who speaks in a window of palettes that speaks as the piece itself', () => {
      fixture.componentRef.setInput('docked', 'palettes');
      component.sendFrom = goblin.identifier;
      const speaks = () =>
        (fixture.nativeElement as HTMLElement).querySelector('[data-testid="chat-input-speaker-name"]')?.textContent;

      component.putLine([goblin.identifier], '2d6+3 棍棒');
      fixture.detectChanges();
      expect([chip(), speaks()]).toEqual([null, 'ゴブリン']);

      component.putLine([golem.identifier], '2d6+6 岩の拳');
      fixture.detectChanges();
      expect(chip()?.textContent).toContain('ゴーレム');
      expect(speaks()).toBeUndefined();
    });

    it('goes out as a line of a palette, with what was added to it, and so does it brought back from the lines sent', async () => {
      const send = async () => {
        const outgoing = sent();
        component.sendChat(null);
        return (await outgoing).ofPalette === true;
      };
      expect(await send()).toBe(false);

      component.putLine([goblin.identifier], '2d6+3 棍棒');
      component.text = '2d6+3+2 棍棒';
      expect(await send()).toBe(true);

      component.moveHistory(null, -1);
      expect(component.text).toBe('2d6+3+2 棍棒');
      component.text = '2d6+3+1 棍棒';
      expect(await send()).toBe(true);

      component.moveHistory(null, -1);
      component.text = '';
      component.text = 'さて';
      expect(await send()).toBe(false);
    });

    it('leaves one brought back a line of a palette, where it was put by for another and comes back', async () => {
      component.putLine([goblin.identifier], '2d6+3 棍棒');
      let outgoing = sent();
      component.sendChat(null);
      await outgoing;
      component.moveHistory(null, -1);

      component.putLine([golem.identifier], '2d6+6 岩の拳');
      outgoing = sent();
      component.sendChat(null);
      await outgoing;
      expect(component.text).toBe('2d6+3 棍棒');

      outgoing = sent();
      component.sendChat(null);
      expect(await outgoing).toMatchObject({ text: '2d6+3 棍棒', ofPalette: true });
    });

    it('puts by what was written once, however many lines take the place of each other', () => {
      component.putLine([goblin.identifier], '2d6+3 棍棒');
      component.putLine([golem.identifier], '2d6+6 岩の拳');
      expect([component.sendFrom, component.writerText()]).toEqual([golem.identifier, '巨体がゆっくりと立ち上がり']);

      component.putLineAway();

      expect([component.sendFrom, component.text]).toEqual([writer.identifier, '巨体がゆっくりと立ち上がり']);
      expect(component.holdsLentLine()).toBe(false);
    });

    it('is put away by Escape, but not where something nearer the caret answered the key', () => {
      const press = (answered: boolean) => {
        const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
        if (answered) event.preventDefault();
        (fixture.nativeElement as HTMLElement).dispatchEvent(event);
      };
      component.putLine([goblin.identifier], '2d6+3 棍棒');

      press(true);
      expect(component.holdsLentLine()).toBe(true);
      press(false);

      expect([component.sendFrom, component.text]).toEqual([writer.identifier, '巨体がゆっくりと立ち上がり']);
    });

    it('is put away as the reader chooses who writes', () => {
      component.putLine([goblin.identifier], '2d6+3 棍棒');

      component.sendFrom = golem.identifier;

      expect([component.sendFrom, component.text]).toEqual([golem.identifier, '巨体がゆっくりと立ち上がり']);
    });

    it('is put away once its piece is gone', () => {
      component.putLine([goblin.identifier], '2d6+3 棍棒');

      goblin.destroy();
      localDispatch(
        'DELETE_GAME_OBJECT',
        { aliasName: GameCharacter.aliasName, identifier: goblin.identifier },
        'peer-b'
      );

      expect([component.sendFrom, component.text]).toEqual([writer.identifier, '巨体がゆっくりと立ち上がり']);
    });

    it('goes out once as each of a crowd it was put in for, in their own colours, and gives way to the writer after', async () => {
      const crowd = [speaker('オークA'), speaker('オークB')];
      crowd[1].chatPalette!.dicebot = 'SwordWorld2.5';
      const systems = vi.spyOn(DiceBot, 'gameSystemForLineAsync');
      const told: ChatOutgoing[] = [];
      component.chat.subscribe((value) => told.push(value));
      component.putLine(
        crowd.map((one) => one.identifier),
        '2d6+5 棍棒'
      );
      fixture.detectChanges();
      expect(chip()!.textContent).toContain('オーク（全員）');

      component.sendChat(null);
      await vi.waitFor(() => expect(told).toHaveLength(2), { timeout: 5000 });

      expect(told.map(({ sendFrom, text }) => [sendFrom, text])).toEqual(
        crowd.map((one) => [one.identifier, '2d6+5 棍棒'])
      );
      expect(systems.mock.calls.map(([system]) => system)[1]).toBe('SwordWorld2.5');
      expect([component.sendFrom, component.text]).toEqual([writer.identifier, '巨体がゆっくりと立ち上がり']);
      for (const one of crowd) one.destroy();
    });

    it('is said by those left of a crowd as one of them is gone, and put away with the last', () => {
      const crowd = [speaker('オークA'), speaker('オークB')];
      component.putLine(
        crowd.map((one) => one.identifier),
        '2d6+5 棍棒'
      );
      const leave = ({ aliasName, identifier }: GameCharacter) => {
        ObjectStore.instance.get(identifier)!.destroy();
        localDispatch('DELETE_GAME_OBJECT', { aliasName, identifier }, 'peer-b');
      };

      leave(crowd[0]);
      expect(component.sendFrom).toBe(crowd[1].identifier);
      leave(crowd[1]);

      expect([component.sendFrom, component.text]).toEqual([writer.identifier, '巨体がゆっくりと立ち上がり']);
    });

    it('has the caret put after its command, for a figure to be added to the roll', () => {
      fixture.detectChanges();
      component.putLine([goblin.identifier], '2d6+3 棍棒');
      fixture.detectChanges();

      component.caretAfterCommand();

      const box = (fixture.nativeElement as HTMLElement).querySelector('textarea')!;
      expect([box.selectionStart, box.selectionEnd]).toEqual([5, 5]);
      expect(document.activeElement).toBe(box);
    });

    it('goes out answering and quoting nothing, what the writer was answering kept for their own line', async () => {
      const message = new ChatMessage();
      message.initialize();
      component.replyTarget.set(message);
      component.quoteTarget.set(message);
      const outgoing = sent();
      component.putLine([goblin.identifier], '2d6+3 棍棒');

      component.sendChat(null);

      expect(await outgoing).toMatchObject({ replyTo: '', quoteOf: '' });
      expect([component.replyTarget(), component.quoteTarget()]).toEqual([message, message]);
      message.destroy();
    });
  });

  describe('folded to a row', () => {
    const find = (testId: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${testId}"]`);

    it('shows the line and the send button alone, and asks to be unfolded as the line is pressed', () => {
      const asked = vi.fn();
      component.unfold.subscribe(asked);
      fixture.componentRef.setInput('folded', true);
      component.text = '書きかけ';
      fixture.detectChanges();
      expect(find('chat-input-unfold')!.textContent!.trim()).toBe('書きかけ');
      expect(find('chat-input-send')).not.toBeNull();
      expect(find('chat-input-frame')).toBeNull();

      find('chat-input-unfold')!.click();

      expect(asked).toHaveBeenCalledTimes(1);
    });

    it('shows a piece’s line put in it with a button that puts it away', () => {
      const goblin = speaker('ゴブリン');
      fixture.componentRef.setInput('folded', true);
      component.text = '書きかけ';
      component.putLine([goblin.identifier], '2d6+3 棍棒');
      fixture.detectChanges();
      expect(find('chat-input-unfold')!.textContent!.trim()).toBe('2d6+3 棍棒');

      find('chat-input-lent-line-away')!.click();
      fixture.detectChanges();

      expect(find('chat-input-unfold')!.textContent!.trim()).toBe('書きかけ');
      goblin.destroy();
    });
  });

  describe('the characters on offer', () => {
    it('leaves out of a chat palette’s list a piece whose contents this seat may not view, as the chat keeps it', () => {
      const open = speaker('勇者');
      const kept = speaker('秘密の魔物');
      vi.spyOn(TestBed.inject(DisclosureService), 'canView').mockImplementation((character) => character !== kept);

      expect(component.gameCharacters()).toContain(kept);
      fixture.componentRef.setInput('listsSilent', true);
      expect(component.gameCharacters()).toContain(open);
      expect(component.gameCharacters()).not.toContain(kept);
      open.destroy();
      kept.destroy();
    });

    it('keeps in a chat palette’s list the piece it speaks as, once that is kept from view since', () => {
      const kept = speaker('秘密の魔物');
      fixture.componentRef.setInput('listsSilent', true);
      component.sendFrom = kept.identifier;
      vi.spyOn(TestBed.inject(DisclosureService), 'canView').mockReturnValue(false);
      TestBed.inject(ObjectChangeService).notifyChanged(kept.identifier);

      expect(component.gameCharacters()).toContain(kept);
      kept.destroy();
    });

    it('leaves out a piece on the table this seat cannot see, but keeps the one it speaks as', () => {
      const seen = speaker('勇者');
      seen.setLocation('table');
      const unseen = speaker('闇の魔物');
      unseen.setLocation('table');
      vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockImplementation((character) => character !== unseen);

      expect(component.gameCharacters()).toContain(seen);
      expect(component.gameCharacters()).not.toContain(unseen);

      component.sendFrom = unseen.identifier;
      expect(component.gameCharacters()).toContain(unseen);
      seen.destroy();
      unseen.destroy();
    });

    it('asks again only about the piece that changed, keeping the others as they were listed', () => {
      const pieces = ['勇者', '魔法使い', '僧侶'].map((name) => speaker(name));
      onTestFinished(() => {
        for (const piece of pieces) piece.destroy();
      });
      const before = component.gameCharacters();
      const named = vi.spyOn(TestBed.inject(VisionService), 'mayBeNamed');

      pieces[1].name = '賢者';
      TestBed.inject(ObjectChangeService).notifyChanged(pieces[1].identifier);
      const after = component.gameCharacters();

      expect(after).toEqual(before);
      expect(after).toEqual(expect.arrayContaining(pieces));
      expect(named.mock.calls.map(([piece]) => piece)).toEqual([pieces[1]]);
    });

    it('speaks as its own seat again once the piece it speaks as is put out of its sight, but not where it is not', async () => {
      const kept = speaker('闇の魔物');
      const known = speaker('自分の魔物');
      vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockImplementation((character) => character !== kept);

      component.sendFrom = known.identifier;
      known.setLocation(CONCEALED_LOCATION);
      await Promise.resolve();
      expect(component.sendFrom).toBe(known.identifier);

      component.sendFrom = kept.identifier;
      kept.setLocation(CONCEALED_LOCATION);
      await Promise.resolve();
      expect(component.sendFrom).toBe(PeerCursor.myCursor.identifier);
      kept.destroy();
      known.destroy();
    });

    describe('where the room keeps a player to their own pieces', () => {
      let own: GameCharacter;
      let theirs: GameCharacter;

      beforeEach(() => {
        sitAsPlayerInRoom('me');
        own = pieceHeldBy('me', '自分の駒');
        theirs = pieceHeldBy('someone', 'よその駒');
      });

      afterEach(() => {
        keepPlayersToOwnPieces(false);
        own.destroy();
        theirs.destroy();
      });

      it('leaves out a piece it may not speak as, and speaks as its own seat again once the room says so', async () => {
        component.sendFrom = theirs.identifier;
        expect(component.gameCharacters()).toEqual(expect.arrayContaining([own, theirs]));
        const told: string[] = [];
        component.sendFromChange.subscribe((identifier) => told.push(identifier));

        keepPlayersToOwnPieces(true);
        await Promise.resolve();

        expect(component.gameCharacters()).toContain(own);
        expect(component.gameCharacters()).not.toContain(theirs);
        expect(component.sendFrom).toBe(PeerCursor.myCursor.identifier);
        expect(told).toEqual([PeerCursor.myCursor.identifier]);
      });

      it('puts the line of a piece away once the room keeps this seat from speaking as it', async () => {
        component.sendFrom = own.identifier;
        component.text = '書きかけ';
        component.putLine([theirs.identifier], '2d6+3 攻撃');

        keepPlayersToOwnPieces(true);
        await Promise.resolve();

        expect([component.sendFrom, component.text]).toEqual([own.identifier, '書きかけ']);
      });

      it('speaks as its own seat again once the piece it speaks as passes to another, and keeps its own', async () => {
        keepPlayersToOwnPieces(true);
        component.sendFrom = own.identifier;

        theirs.owner = 'someone-else';
        await Promise.resolve();
        expect(component.sendFrom).toBe(own.identifier);

        own.owner = 'someone';
        await Promise.resolve();
        expect(component.sendFrom).toBe(PeerCursor.myCursor.identifier);
      });
    });
  });

  describe('the row over the box and the buttons along it', () => {
    const root = () => fixture.nativeElement as HTMLElement;
    const find = (selector: string) => root().querySelector(selector);

    it('holds the selects and the buttons that edit the line in one row over the box, leaving the frame to the box', async () => {
      fixture.componentRef.setInput('canSpeak', true);
      fixture.detectChanges();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(find('[data-testid="chat-toolbar"]')).not.toBeNull();
      });
      const selects = find('[data-testid="chat-input-selects"]')!;
      const frame = find('[data-testid="chat-input-frame"]')!;
      const edits = selects.querySelector(':scope > [data-testid="chat-input-edits"]')!;

      expect(edits.getAttribute('role')).toBe('toolbar');
      expect(Array.from(selects.querySelectorAll('ng-select')).map((select) => select.getAttribute('name'))).toEqual([
        'send-from',
        'game-type',
      ]);
      expect(selects.querySelector('[data-testid="chat-input-target"]')).not.toBeNull();
      expect(edits.querySelector('[data-testid="chat-toolbar"]')).not.toBeNull();
      expect(edits.querySelector('[data-testid="chat-input-stamp"]')).not.toBeNull();
      expect(edits.querySelector('[data-testid="chat-input-color"]')).not.toBeNull();
      expect(edits.querySelector('ng-select')).toBeNull();
      expect(frame.querySelector('[data-testid="chat-input-edits"]')).toBeNull();
      expect(frame.firstElementChild?.firstElementChild?.matches('[data-chat-input-box]')).toBe(true);
    });

    it('leaves the formatting buttons out for a tab the reader may not speak in, keeping the rest', async () => {
      fixture.componentRef.setInput('canSpeak', false);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(find('[data-testid="chat-toolbar"]')).toBeNull();
      expect(root().querySelectorAll('ng-select')).toHaveLength(2);
      expect(find('[data-testid="chat-input-target"]')).not.toBeNull();
      expect(find('[data-testid="chat-input-selects"] [data-testid="chat-input-color"]')).not.toBeNull();
      expect(find('[data-chat-input-box]')).toBeNull();
    });

    it('lists the keys the box answers to, each with what it does, from the button after the formatting buttons', () => {
      fixture.componentRef.setInput('canSpeak', true);
      fixture.detectChanges();
      const button = find('[data-testid="chat-input-edits"] [data-testid="chat-input-keys"]') as HTMLButtonElement;
      const panel = find('[data-testid="chat-input-key-list"]') as HTMLElement;
      panel.showPopover = () => undefined;
      panel.hidePopover = () => undefined;

      button.click();
      fixture.detectChanges();

      expect(button.getAttribute('aria-expanded')).toBe('true');
      expect(Array.from(panel.querySelectorAll('dt')).map((row) => row.textContent?.replace(/\s+/g, ''))).toEqual([
        'Enter',
        'Shift+Enter',
        'Ctrl+↑↓',
        'Ctrl+←→',
      ]);
      expect(
        Array.from(panel.querySelectorAll('[data-testid="chat-input-key-what"]')).map((row) => row.textContent?.trim())
      ).toEqual(['送信', '改行', '前に書いた行を呼び出す', 'タブを切り替える']);
    });

    it('speaks in the colour picked from the colour button, which then underlines its letter with it', () => {
      fixture.detectChanges();
      const panel = find('[data-testid="chat-input-colors"]') as HTMLElement;
      panel.showPopover = () => undefined;
      panel.hidePopover = () => undefined;
      (find('[data-testid="chat-input-color"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      const swatches = Array.from(
        root().querySelectorAll<HTMLButtonElement>('[data-testid="chat-input-colors"] button[aria-pressed]')
      );
      expect(swatches).toHaveLength(3);

      swatches[2].click();
      fixture.detectChanges();

      expect(component.colorSelectNo()).toBe(2);
      const ink = document.createElement('span');
      ink.style.backgroundColor = component.chatColor(2);
      expect((find('[data-testid="chat-input-color-ink"]') as HTMLElement).style.backgroundColor).toBe(
        ink.style.backgroundColor
      );
    });

    it('opens the colour settings from the row under the colours of the colour button', () => {
      fixture.detectChanges();
      const panel = find('[data-testid="chat-input-colors"]') as HTMLElement;
      panel.showPopover = () => undefined;
      panel.hidePopover = () => undefined;
      const open = vi.spyOn(TestBed.inject(PanelService), 'open').mockImplementation(() => ({}) as never);
      (find('[data-testid="chat-input-color"]') as HTMLButtonElement).click();
      fixture.detectChanges();

      [...panel.querySelectorAll('button')].find((button) => button.textContent?.includes('色設定'))!.click();

      expect(open).toHaveBeenCalledWith(ChatColorSettingComponent, expect.objectContaining({ title: '色設定' }));
    });

    describe('the staging of the next line', () => {
      const stagingButton = () => find('[data-testid="chat-input-staging"]') as HTMLButtonElement | null;

      /** Opens the staging popover from its button, the popover itself standing in for the browser's. */
      function openStaging(): HTMLElement {
        fixture.componentRef.setInput('canSpeak', true);
        fixture.detectChanges();
        const panel = find('[data-testid="chat-input-staging-panel"]') as HTMLElement;
        panel.showPopover = () => undefined;
        panel.hidePopover = () => undefined;
        stagingButton()!.click();
        fixture.detectChanges();
        return panel;
      }

      const pick = (panel: HTMLElement, row: string, label: string) => {
        [...panel.querySelectorAll<HTMLButtonElement>(`[data-testid="${row}"] button`)]
          .find((button) => button.textContent?.trim() === label)!
          .click();
        fixture.detectChanges();
      };

      it('is picked from a button in the bar, the speaker’s rows first, and the button tells what is picked', () => {
        const panel = openStaging();
        expect(stagingButton()!.getAttribute('aria-expanded')).toBe('true');
        expect(
          [...panel.querySelectorAll('[data-testid^="staging-"]')].map((row) => row.getAttribute('data-testid'))
        ).toEqual(['staging-portrait-emotes', 'staging-emotion-marks', 'staging-shapes', 'staging-bubble-animations']);
        expect(stagingButton()!.hasAttribute('data-chosen')).toBe(false);
        expect(stagingButton()!.title).toBe('演出');

        pick(panel, 'staging-portrait-emotes', 'ジャンプ');
        pick(panel, 'staging-emotion-marks', '！');

        expect(stagingButton()!.hasAttribute('data-chosen')).toBe(true);
        expect(stagingButton()!.title).toBe('演出：ジャンプ・！');

        (panel.querySelector('[data-testid="chat-input-staging-reset"]') as HTMLButtonElement).click();
        fixture.detectChanges();
        expect(stagingButton()!.hasAttribute('data-chosen')).toBe(false);
      });

      it('goes out with the next line alone, and comes back to nothing once that is sent', async () => {
        const panel = openStaging();
        pick(panel, 'staging-portrait-emotes', 'ジャンプ');
        pick(panel, 'staging-emotion-marks', '！');
        component.text = '行くぞ';
        const first = sent();
        component.sendChat(null);
        expect((await first).vnEmote).toBe(
          encodeVnEmote({ ...VN_EMOTE_DEFAULT, portraitEmote: 'jump', emotionMark: 'surprise' })
        );

        fixture.detectChanges();
        expect(stagingButton()!.hasAttribute('data-chosen')).toBe(false);
        component.text = 'もう一度';
        const second = sent();
        component.sendChat(null);
        expect(await second).not.toHaveProperty('vnEmote');
      });

      it('goes out with a stamp sent on its own as well', async () => {
        const panel = openStaging();
        pick(panel, 'staging-shapes', '叫び');
        const outgoing = sent();
        component.sendStamp('roll:critical');
        expect((await outgoing).vnEmote).toBe(encodeVnEmote({ ...VN_EMOTE_DEFAULT, shape: 'shout' }));
        fixture.detectChanges();
        expect(stagingButton()!.hasAttribute('data-chosen')).toBe(false);
      });

      it('is not offered to a reader who may not speak in the tab', () => {
        fixture.componentRef.setInput('canSpeak', false);
        fixture.detectChanges();
        expect(stagingButton()).toBeNull();
      });
    });

    it('speaks to everyone until a seat is picked to whisper to', async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.sendTo).toBe('');
      expect(find('[data-testid="chat-input-target"] span')?.textContent?.trim()).toBe('全員');
    });
  });

  it('reads ahead the dice bot of the game system picked from the list, by its id', () => {
    const load = vi.spyOn(component, 'loadDiceBot');
    fixture.detectChanges();

    fixture.debugElement
      .query(By.css('ng-select[name="game-type"]'))
      .triggerEventHandler('change', { id: 'Cthulhu7th', name: 'クトゥルフ神話TRPG 第7版' });

    expect(load).toHaveBeenCalledWith('Cthulhu7th');
  });

  it('checks a line against the room’s default dice bot as the room changes it', () => {
    const watch = vi.spyOn(TestBed.inject(ChatLintService), 'watch');
    TestBed.createComponent(ChatInputComponent).componentRef.setInput('gameType', 'DiceBot');
    const source = watch.mock.calls.at(-1)![0];
    const before = Config.instance.defaultDiceBot;
    try {
      Config.instance.defaultDiceBot = 'SwordWorld2.5';
      TestBed.inject(ObjectChangeService).notifyChanged('Config');
      expect(source.gameType()).toBe('SwordWorld2.5');

      Config.instance.defaultDiceBot = 'Cthulhu7th';
      TestBed.inject(ObjectChangeService).notifyChanged('Config');
      expect(source.gameType()).toBe('Cthulhu7th');
    } finally {
      Config.instance.defaultDiceBot = before;
    }
  });

  describe('packed down for a panel', () => {
    function find(selector: string): Element | null {
      return (fixture.nativeElement as HTMLElement).querySelector(selector);
    }

    function textBox(): HTMLTextAreaElement {
      return find('textarea[name="chat-input-text"]') as HTMLTextAreaElement;
    }

    it('starts the box a line high, leaving it to grow with what is typed', () => {
      fixture.detectChanges();
      expect(textBox().getAttribute('rows')).toBeNull();

      fixture.componentRef.setInput('dense', true);
      fixture.detectChanges();

      expect(textBox().getAttribute('rows')).toBe('1');
    });

    it('holds a line picked into it until the box is pressed or written in, not as it is merely focused', () => {
      fixture.detectChanges();
      component.putLine(['goblin'], '2d6+2 回避');
      fixture.detectChanges();
      const held = () => component.putIn();

      expect(held()).toBe(true);
      textBox().dispatchEvent(new FocusEvent('focus'));
      expect(held()).toBe(true);
      textBox().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      expect(held()).toBe(false);
    });

    it('says what the panel asks for in the empty box, in place of its keys', () => {
      fixture.componentRef.setInput('placeholder', '行をクリックで入力');
      fixture.detectChanges();

      expect(textBox().placeholder).toBe('行をクリックで入力');
    });
  });

  describe('laid out for a narrow window', () => {
    const find = (selector: string) => (fixture.nativeElement as HTMLElement).querySelector(selector);

    it('puts a small picture of the speaker before the name in place of the portrait beside the box', () => {
      fixture.detectChanges();
      expect(find('[data-testid="chat-input-avatar"]')).toBeNull();
      expect(find('.aspect-square')).not.toBeNull();

      fixture.componentRef.setInput('narrow', true);
      fixture.detectChanges();

      expect(find('[data-testid="chat-input-selects"] [data-testid="chat-input-avatar"]')).not.toBeNull();
      expect(find('.aspect-square')).toBeNull();
      expect(find('textarea[name="chat-input-text"]')?.getAttribute('rows')).toBe('1');
    });

    it('puts the buttons for how the line goes out by the dice bot, and keeps the send button by the box', () => {
      fixture.componentRef.setInput('canSpeak', true);
      fixture.detectChanges();
      expect(find('[data-testid="chat-input-edits"] [data-testid="chat-input-color"]')).not.toBeNull();
      expect(find('[data-testid="chat-input-frame"] [data-testid="chat-input-send"]')).not.toBeNull();

      fixture.componentRef.setInput('narrow', true);
      fixture.detectChanges();

      expect(find('[data-testid="chat-input-edits"] [data-testid="chat-input-color"]')).toBeNull();
      expect(find('[data-testid="chat-input-line-tools"] [data-testid="chat-input-color"]')).not.toBeNull();
      expect(find('[data-testid="chat-input-frame"] [data-testid="chat-input-send"]')).not.toBeNull();
    });

    it('runs through the portraits by the dice bot rather than along the box', async () => {
      const character = speaker('役者');
      character.imageDataElement!.appendChild(DataElement.create('imageIdentifier', 'face-1', { type: 'image' }));
      fixture.componentRef.setInput('narrow', true);
      component.sendFrom = character.identifier;
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const slider = find('[data-testid="chat-input-portraits"]');
      expect(slider?.closest('[data-testid="chat-input-selects"]')).not.toBeNull();
      expect(slider?.closest('[data-testid="chat-input-edits"]')).toBeNull();
    });
  });

  describe('in the dense layout', () => {
    const root = () => fixture.nativeElement as HTMLElement;
    const find = (selector: string) => root().querySelector(selector);
    const classesOf = (selector: string) => [...(find(selector)?.classList ?? [])];

    async function drawnWithToolbar(narrow: boolean): Promise<void> {
      fixture.componentRef.setInput('canSpeak', true);
      fixture.componentRef.setInput('narrow', narrow);
      fixture.detectChanges();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(find('[data-testid="chat-toolbar"]')).not.toBeNull();
      });
    }

    it.each([
      ['beside a portrait', false],
      ['in a narrow window', true],
    ])(
      'draws every button along the bar shorter where a mouse points, and leaves a finger its size (%s)',
      async (_where, narrow) => {
        await drawnWithToolbar(narrow);
        const buttons = [
          ...root().querySelectorAll(
            '[data-testid="chat-input-edits"] button, [data-testid="chat-input-line-tools"] button'
          ),
        ];

        expect(buttons.length).toBeGreaterThan(4);
        for (const button of buttons) {
          expect(button.classList).toContain('dense:pointer-fine:h-6');
          expect([...button.classList].filter((name) => /^dense:(min-)?h-/.test(name))).toEqual([]);
        }
      }
    );

    it('draws the selects over the box and the button beside them as short as each other', () => {
      fixture.detectChanges();
      const selects = find('[data-testid="chat-input-selects"]')!;
      const help = [...selects.querySelectorAll('button')].find((button) => button.textContent?.trim() === '?')!;

      expect([...selects.classList]).toEqual(
        expect.arrayContaining([
          'dense:[&_.ng-select]:min-h-5.5!',
          'dense:[&_.ng-select-container]:h-5.5!',
          'dense:[&_.ng-select-container]:min-h-5.5!',
        ])
      );
      expect(help.classList).toContain('dense:pointer-fine:h-5.5');
    });

    it('starts the box a line high, which grows with what is written, with a smaller send button', () => {
      fixture.componentRef.setInput('canSpeak', true);
      fixture.detectChanges();

      expect(classesOf('textarea[name="chat-input-text"]')).toEqual(
        expect.arrayContaining(['dense:h-8', 'dense:min-h-8'])
      );
      expect(classesOf('[data-testid="chat-input-send"]')).toContain('dense:size-6');
    });

    it('narrows the portrait beside the box as a narrower window has it, but not a palette’s, which is picked by', () => {
      fixture.detectChanges();
      const grid = find('[data-testid="chat-input-selects"]')!.parentElement!;
      expect(grid.classList).toContain('dense:@min-[420px]:grid-cols-[64px_minmax(0,1fr)]');
      expect(grid.classList).not.toContain('grid-cols-[80px_minmax(0,1fr)]!');

      fixture.componentRef.setInput('dense', true);
      fixture.detectChanges();

      expect(grid.classList).toContain('grid-cols-[80px_minmax(0,1fr)]!');
    });

    describe('with the bar of buttons in the row of the selects', () => {
      const bars = () => root().querySelectorAll('[data-testid="chat-input-edits"]');
      let layout: DenseLayoutService;

      beforeEach(() => {
        layout = TestBed.inject(DenseLayoutService);
        layout.set(true);
      });

      afterEach(() => {
        component.kickCalcFitHeight.cancel();
        layout.set(false);
      });

      it('stands the bar in the row of the selects, leaving the frame to the box, packed down or not', () => {
        fixture.componentRef.setInput('canSpeak', true);
        fixture.detectChanges();

        expect(bars()).toHaveLength(1);
        expect(find('[data-testid="chat-input-selects"] > [data-testid="chat-input-edits"]')).not.toBeNull();
        expect(find('[data-testid="chat-input-frame"] [data-testid="chat-input-edits"]')).toBeNull();
        expect(classesOf('[data-testid="chat-input-edits"]')).toContain('grow');
        expect(classesOf('[data-testid="chat-input-edits"]')).not.toContain('border-b');

        layout.set(false);
        fixture.detectChanges();

        expect(bars()).toHaveLength(1);
        expect(find('[data-testid="chat-input-selects"] > [data-testid="chat-input-edits"]')).not.toBeNull();
        expect(find('[data-testid="chat-input-frame"] [data-testid="chat-input-edits"]')).toBeNull();
      });

      it('stands a palette’s bar in its row of the selects as well', () => {
        fixture.componentRef.setInput('canSpeak', true);
        fixture.componentRef.setInput('dense', true);
        fixture.detectChanges();

        expect(find('[data-testid="chat-input-selects"] > [data-testid="chat-input-edits"]')).not.toBeNull();
      });

      it('keeps the bar along the box of a narrow input, whose row of the selects holds the tools of the line', () => {
        fixture.componentRef.setInput('canSpeak', true);
        fixture.componentRef.setInput('narrow', true);
        fixture.detectChanges();

        expect(bars()).toHaveLength(1);
        expect(find('[data-testid="chat-input-frame"] > [data-testid="chat-input-edits"]')).not.toBeNull();
      });
    });

    it('stands the bar in the row of the selects in a low band, one row that scrolls sideways, with the box a line high', () => {
      fixture.componentRef.setInput('canSpeak', true);
      fixture.componentRef.setInput('low', true);
      fixture.detectChanges();

      expect(find('[data-testid="chat-input-selects"] > [data-testid="chat-input-edits"]')).not.toBeNull();
      expect(find('[data-testid="chat-input-frame"] [data-testid="chat-input-edits"]')).toBeNull();
      expect(classesOf('[data-testid="chat-input-edits"]')).toEqual(
        expect.arrayContaining(['overflow-x-auto', 'basis-0', 'min-w-28'])
      );
      expect(find('[data-testid="chat-input-selects"]')!.parentElement!.classList).toContain(
        'grid-cols-[44px_minmax(0,1fr)]!'
      );

      fixture.componentRef.setInput('low', false);
      fixture.detectChanges();

      expect(find('[data-testid="chat-input-selects"] > [data-testid="chat-input-edits"]')).not.toBeNull();
      expect(classesOf('[data-testid="chat-input-edits"]')).not.toContain('basis-0');
      component.kickCalcFitHeight.cancel();
    });

    it('packs 4px round the input and between the portrait and the box, over the 6px a palette asks for', () => {
      fixture.componentRef.setInput('dense', true);
      fixture.detectChanges();
      const grid = find('[data-testid="chat-input-selects"]')!.parentElement!;

      expect([...grid.classList]).toEqual(
        expect.arrayContaining(['p-1.5!', 'gap-x-1.5!', 'dense:p-1!', 'dense:gap-x-1!'])
      );
      expect([...grid.classList].filter((name) => /^dense:(p|gap-x)-/.test(name))).toEqual([
        'dense:gap-x-1!',
        'dense:p-1!',
      ]);
    });

    it('fits the box to its line again as the dense layout is turned on or off, but not as it is first drawn', () => {
      const layout = TestBed.inject(DenseLayoutService);
      fixture.detectChanges();
      expect(component.kickCalcFitHeight.pending()).toBe(false);

      try {
        layout.set(true);
        fixture.detectChanges();
        expect(component.kickCalcFitHeight.pending()).toBe(true);

        component.kickCalcFitHeight.cancel();
        layout.set(false);
        fixture.detectChanges();
        expect(component.kickCalcFitHeight.pending()).toBe(true);
      } finally {
        component.kickCalcFitHeight.cancel();
        layout.set(false);
      }
    });
  });

  describe('docked', () => {
    const root = () => fixture.nativeElement as HTMLElement;
    const find = (selector: string) => root().querySelector(selector);
    const stubPopovers = () => {
      for (const panel of root().querySelectorAll<HTMLElement>('[popover]')) {
        panel.showPopover = () => undefined;
        panel.hidePopover = () => undefined;
      }
    };

    beforeEach(() => {
      fixture.componentRef.setInput('canSpeak', true);
      fixture.componentRef.setInput('docked', 'column');
    });

    afterEach(() => component.kickCalcFitHeight.cancel());

    it('lays the input out in a band as one face: who speaks and to whom along its top, then the bar, the box and how the line goes out in the frame', async () => {
      fixture.componentRef.setInput('docked', 'band');
      fixture.detectChanges();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(find('[data-testid="chat-toolbar"]')).not.toBeNull();
      });

      expect(find('[data-testid="chat-input-selects"]')).toBeNull();
      expect(find('ng-select[name="send-from"]')).toBeNull();
      expect(find('[data-testid="chat-input-speaker-name"]')?.textContent?.trim()).toBe(PeerCursor.myCursor.name);
      expect(find('[data-testid="chat-input-target"]')?.textContent).toContain('全員へ');

      const frame = find('[data-testid="chat-input-frame"]')!;
      const [edits, line, foot] = Array.from(frame.children);
      expect(edits.getAttribute('data-testid')).toBe('chat-input-edits');
      expect(edits.querySelector('[data-testid="chat-toolbar"]')).not.toBeNull();
      expect(edits.querySelector('[data-testid="chat-input-color"]')).toBeNull();
      expect(line.firstElementChild?.matches('[data-chat-input-box]')).toBe(true);
      expect(foot.getAttribute('data-testid')).toBe('chat-input-foot');
      expect(foot.querySelector('ng-select[name="game-type"]')).not.toBeNull();
      expect(foot.querySelector('[data-testid="chat-input-keys"]')).not.toBeNull();
      expect(foot.querySelector('[data-testid="chat-input-color"]')).not.toBeNull();
      expect(foot.querySelector('[data-testid="chat-input-send"]')).not.toBeNull();
    });

    it('has a row less in a column: the dice bot stands with who speaks, and the bar with how the line goes out', async () => {
      fixture.detectChanges();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(find('[data-testid="chat-toolbar"]')).not.toBeNull();
      });

      const [line, foot, ...rest] = Array.from(find('[data-testid="chat-input-frame"]')!.children);
      expect(rest).toEqual([]);
      expect(line.firstElementChild?.matches('[data-chat-input-box]')).toBe(true);
      expect(foot.querySelector('[data-testid="chat-toolbar"]')).not.toBeNull();
      expect(foot.querySelector('[data-testid="chat-input-keys"]')).not.toBeNull();
      expect(foot.querySelector('[data-testid="chat-input-send"]')).not.toBeNull();
      expect(find('[data-testid="chat-input-speaker-line"] ng-select[name="game-type"]')).not.toBeNull();
    });

    it('lays the row of who speaks out the same for a piece with portraits as for one without, beside palettes of such', async () => {
      const [plain, faced] = [speaker('兵士'), speaker('役者')];
      faced.imageDataElement!.appendChild(DataElement.create('imageIdentifier', 'face-1', { type: 'image' }));
      const laidOut = async (character: GameCharacter) => {
        component.sendFrom = character.identifier;
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        return ['speaker-line', 'line-tools'].map((part) => find(`[data-testid="chat-input-${part}"]`)!.className);
      };
      fixture.componentRef.setInput('keepsPortraitPlace', true);

      const without = await laidOut(plain);
      expect(find('[data-testid="chat-input-portraits"]')).toBeNull();
      expect(await laidOut(faced)).toEqual(without);
      expect(find('[data-testid="chat-input-line-tools"] [data-testid="chat-input-portraits"]')).not.toBeNull();
    });

    it('writes two lines high in a column, its box running the width of the frame', () => {
      fixture.componentRef.setInput('narrow', true);
      fixture.detectChanges();

      expect(find('textarea[data-chat-input]')?.getAttribute('rows')).toBe('2');
      expect(find('[data-testid="chat-input-portrait"]')).toBeNull();
    });

    it('lists those spoken as lately first, then the other characters, then this seat, each with a face', () => {
      const alice = speaker('アリス');
      const bold = speaker('ボルド');
      const tab = new ChatTab();
      tab.initialize();
      ObjectStore.instance.add(tab);
      try {
        tab.addMessage({
          from: getPeerContext().userId,
          sendFrom: bold.identifier,
          name: 'ボルド',
          text: 'a',
          timestamp: 1,
        });
        fixture.componentRef.setInput('chatTabidentifier', tab.identifier);
        fixture.detectChanges();
        stubPopovers();

        (find('[data-testid="chat-input-speaker"]') as HTMLButtonElement).click();
        fixture.detectChanges();

        const rows = Array.from(root().querySelectorAll('[data-testid="chat-pick-list-row"]'));
        const names = rows.map((row) => row.querySelector('[data-testid="chat-pick-list-name"]')?.textContent?.trim());
        expect(names[0]).toBe('ボルド');
        expect(names.indexOf('アリス')).toBeGreaterThan(0);
        expect(names[names.length - 1]).toBe(PeerCursor.myCursor.name);
        const headings = Array.from(root().querySelectorAll('[data-testid="chat-input-speakers"] [role="group"]')).map(
          (group) => group.getAttribute('aria-label')
        );
        expect(headings).toEqual(['さっき話した', 'ほかのキャラクター']);
      } finally {
        tab.destroy();
        alice.destroy();
        bold.destroy();
      }
    });

    it('speaks as the one the typing leaves on top once Enter is pressed, and goes back to the box', () => {
      const alice = speaker('アリス');
      const bold = speaker('ボルド');
      try {
        fixture.detectChanges();
        stubPopovers();
        (find('[data-testid="chat-input-speaker"]') as HTMLButtonElement).click();
        fixture.detectChanges();

        const filter = find('[data-testid="chat-pick-list-filter"]') as HTMLInputElement;
        filter.value = 'ぼる';
        filter.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        expect(
          Array.from(root().querySelectorAll('[data-testid="chat-pick-list-name"]')).map((name) =>
            name.textContent?.trim()
          )
        ).toEqual(['ボルド']);

        filter.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
        fixture.detectChanges();

        expect(component.sendFrom).toBe(bold.identifier);
        expect(find('[data-testid="chat-input-speaker-name"]')?.textContent?.trim()).toBe('ボルド');
        expect(find('[data-testid="chat-pick-list-row"]')).toBeNull();
      } finally {
        alice.destroy();
        bold.destroy();
      }
    });

    it('turns the chip and the frame the colour of a whisper while the line goes to one seat', () => {
      const bob = new PeerCursor('bob-docked');
      bob.initialize();
      bob.name = 'ボブ';
      try {
        fixture.detectChanges();
        stubPopovers();
        (find('[data-testid="chat-input-target"]') as HTMLButtonElement).click();
        fixture.detectChanges();
        const row = Array.from(root().querySelectorAll<HTMLElement>('[data-testid="chat-pick-list-row"]')).find((one) =>
          one.textContent?.includes('ボブ')
        )!;
        row.click();
        fixture.detectChanges();

        expect(component.sendTo).toBe('bob-docked');
        expect(find('[data-testid="chat-input-target"]')?.textContent).toContain('秘話：ボブ');
        expect(find('[data-testid="chat-input-target"]')?.hasAttribute('data-whisper')).toBe(true);
        expect(find('[data-testid="chat-input-frame"]')?.hasAttribute('data-whisper')).toBe(true);

        component.sendTo = '';
        fixture.detectChanges();

        expect(find('[data-testid="chat-input-frame"]')?.hasAttribute('data-whisper')).toBe(false);
      } finally {
        ObjectStore.instance.remove(bob);
      }
    });
  });

  describe('the send button', () => {
    const root = () => fixture.nativeElement as HTMLElement;
    const find = (selector: string) => root().querySelector(selector);
    const sendButtons = () => root().querySelectorAll<HTMLButtonElement>('[data-testid="chat-input-send"]');
    const inFrame = () => find('[data-testid="chat-input-frame"] [data-testid="chat-input-send"]');

    it.each<[string, { dense?: boolean; narrow?: boolean }]>([
      ['as the window is wide', {}],
      ['in a palette', { dense: true }],
      ['as the input is narrow', { narrow: true }],
    ])(
      'stands the one button in the frame of the box beside it, after it in the order of the keys, %s',
      (_case, input) => {
        fixture.componentRef.setInput('canSpeak', true);
        if (input.dense) fixture.componentRef.setInput('dense', true);
        if (input.narrow) fixture.componentRef.setInput('narrow', true);
        fixture.detectChanges();
        const [send] = sendButtons();

        expect(sendButtons()).toHaveLength(1);
        expect(inFrame()).toBe(send);
        expect(send.parentElement!.contains(find('textarea[name="chat-input-text"]'))).toBe(true);
        expect(
          find('textarea[name="chat-input-text"]')!.compareDocumentPosition(send) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
        expect(send.classList).toContain('rounded-ui-sm');
      }
    );

    it('keeps it in the frame as the dense layout is turned on and off', () => {
      const layout = TestBed.inject(DenseLayoutService);
      fixture.componentRef.setInput('canSpeak', true);
      fixture.detectChanges();
      try {
        layout.set(true);
        fixture.detectChanges();
        expect(sendButtons()).toHaveLength(1);
        expect(inFrame()).toBe(sendButtons()[0]);

        layout.set(false);
        fixture.detectChanges();
        expect(sendButtons()).toHaveLength(1);
        expect(inFrame()).toBe(sendButtons()[0]);
      } finally {
        component.kickCalcFitHeight.cancel();
        layout.set(false);
      }
    });

    it('sends the line once from the button', async () => {
      fixture.componentRef.setInput('canSpeak', true);
      fixture.detectChanges();
      const emit = vi.spyOn(component.chat, 'emit');
      component.text = 'hello';
      const outgoing = sent();

      inFrame()!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

      expect((await outgoing).text).toBe('hello');
      await fixture.whenStable();
      expect(emit).toHaveBeenCalledTimes(1);
      expect(component.text).toBe('');
    });

    it('fills the portrait’s column as high as the box beside it, no lower than it is wide', () => {
      fixture.componentRef.setInput('canSpeak', true);
      fixture.detectChanges();
      const portrait = find('[data-testid="chat-input-portrait"]')!;

      expect(portrait.classList).toContain('self-stretch');
      expect([...portrait.firstElementChild!.classList]).toEqual(expect.arrayContaining(['aspect-square', 'w-full']));
    });

    it('draws no button for a seat that may not speak', () => {
      fixture.componentRef.setInput('canSpeak', false);
      fixture.detectChanges();

      expect(sendButtons()).toHaveLength(0);
    });
  });

  it('sets a band over the box as far from it as the parts of its column are from each other', () => {
    fixture.componentRef.setInput('canSpeak', true);
    fixture.componentRef.setInput('keepsTargetNumberPlace', true);
    fixture.detectChanges();
    const band = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="chat-input-target-number-idle"]')!;

    expect([...band.classList].filter((name) => /(^|:)m[by]?-/.test(name))).toEqual([]);
  });

  describe('an input with no box to write in', () => {
    it('takes a reply asked of every input without reaching for its missing box', () => {
      fixture.componentRef.setInput('canSpeak', false);
      fixture.detectChanges();
      const message = new ChatMessage();
      message.initialize();

      expect(() => {
        TestBed.inject(UiSignalService).requestChatReply(message.identifier);
        fixture.detectChanges();
      }).not.toThrow();

      message.destroy();
    });
  });

  describe('two inputs, each in a panel of its own', () => {
    /** An input standing in a panel that asks it things, as a chat window does. */
    function inPanel(): { input: ChatInputComponent; asked: ChatComposeService; box: HTMLTextAreaElement } {
      const panel = TestBed.createComponent(PanelHostComponent);
      panel.detectChanges();
      const input = panel.debugElement.query((node) => node.componentInstance instanceof ChatInputComponent);
      return {
        input: input.componentInstance as ChatInputComponent,
        asked: panel.debugElement.injector.get(ChatComposeService),
        box: panel.nativeElement.querySelector('textarea') as HTMLTextAreaElement,
      };
    }

    it('answers in the panel that was asked, and leaves the other one alone', () => {
      const message = new ChatMessage();
      message.initialize();
      const one = inPanel();
      const other = inPanel();

      one.asked.requestReply(message.identifier);
      TestBed.tick();

      expect(one.input.replyTarget()).toBe(message);
      expect(other.input.replyTarget()).toBeNull();
      message.destroy();
    });

    it('heads a reply and a quotation with a notice, kept as a key, in the words of the reader', () => {
      const words = TestBed.inject(TRANSLATE_FN)('feature.vote.rollCallStart');
      const message = new ChatMessage();
      message.initialize();
      message.name = 'アリス';
      message.text = encodeI18nMessage('feature.vote.rollCallStart');
      const panel = inPanel();

      panel.asked.requestReply(message.identifier);
      TestBed.tick();
      expect([panel.input.replyToName(), panel.input.replyToText()]).toEqual(['アリス', words]);

      panel.asked.requestQuote(message.identifier);
      TestBed.tick();
      expect([panel.input.quoteToName(), panel.input.quoteToText()]).toEqual(['アリス', words]);
      message.destroy();
    });

    it('quotes in the panel that was asked, and leaves the other one alone', () => {
      const message = new ChatMessage();
      message.initialize();
      const one = inPanel();
      const other = inPanel();

      other.asked.requestQuote(message.identifier);
      TestBed.tick();

      expect(other.input.quoteTarget()).toBe(message);
      expect(one.input.quoteTarget()).toBeNull();
      message.destroy();
    });

    it('puts the caret in the box of the panel that was asked', () => {
      const message = new ChatMessage();
      message.initialize();
      const one = inPanel();
      const other = inPanel();
      const asked = vi.spyOn(one.box, 'focus');
      const alone = vi.spyOn(other.box, 'focus');

      one.asked.requestReply(message.identifier);
      TestBed.tick();

      expect(asked).toHaveBeenCalled();
      expect(alone).not.toHaveBeenCalled();
      message.destroy();
    });
  });

  describe('the button to choose how this seat’s dice look', () => {
    const button = () => {
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('[data-testid="chat-my-dice"]') as HTMLButtonElement | null;
    };
    let stageBefore: DiceStage;

    beforeEach(() => {
      stageBefore = Config.instance.diceStage;
    });

    afterEach(() => {
      Config.instance.diceStage = stageBefore;
    });

    it('is offered only while the room shows its rolls’ dice', async () => {
      Config.instance.diceStage = 'off';
      fixture.detectChanges();
      await fixture.whenStable();
      expect(button()).toBeNull();

      Config.instance.diceStage = 'frame';
      fixture.detectChanges();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(button()).not.toBeNull();
      });
    });

    it('is not offered to a guest, who is not offered the panel', async () => {
      const role = PeerCursor.myCursor.role;
      PeerCursor.myCursor.role = PeerRole.Guest;
      try {
        Config.instance.diceStage = 'frame';
        fixture.detectChanges();
        await fixture.whenStable();
        expect(button()).toBeNull();
      } finally {
        PeerCursor.myCursor.role = role;
      }
    });

    it('opens the panel for it', async () => {
      const open = vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(() => undefined);
      Config.instance.diceStage = 'both';
      fixture.detectChanges();
      await fixture.whenStable();

      button()!.click();

      expect(open).toHaveBeenCalledWith('myDice');
    });
  });

  describe('showing who is typing', () => {
    it('keeps no fixed strip for it under the box', () => {
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.writing-info')).toBeNull();
    });
  });

  describe('sending', () => {
    it('sends as the player with the chosen colour and bubbles when nobody else is speaking', async () => {
      fixture.detectChanges();
      const me = PeerCursor.myCursor;
      me.chatColorCode = ['#101010', '#202020', '#303030'];
      me.chatBubbleLight = ['#a1a1a1', '#b1b1b1', '#c1c1c1'];
      me.chatBubbleDark = ['#414141', '#515151', '#616161'];
      component.text = 'hello';
      component.setColorNum(2);
      const outgoing = sent();

      component.sendChat(null);

      expect(await outgoing).toEqual({
        text: 'hello',
        gameSystem,
        sendFrom: me.identifier,
        sendTo: '',
        portraitIndex: 0,
        messColor: '#303030',
        messBubbleLight: '#c1c1c1',
        messBubbleDark: '#616161',
        replyTo: '',
        quoteOf: '',
        toTicker: false,
      });
      expect(component.text).toBe('');
    });

    it('empties the box when Enter comes before the typing has been drawn', async () => {
      fixture.componentRef.setInput('canSpeak', true);
      await fixture.whenStable();
      const box = (fixture.nativeElement as HTMLElement).querySelector<HTMLTextAreaElement>('[data-chat-input]')!;
      const outgoing = sent();

      box.value = '雑談1';
      box.dispatchEvent(new Event('input'));
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await fixture.whenStable();

      expect((await outgoing).text).toBe('雑談1');
      expect(box.value).toBe('');
    });

    describe('a line holding the number to beat', () => {
      let tab: ChatTab;

      beforeEach(() => {
        tab = new ChatTab();
        tab.initialize();
        ObjectStore.instance.add(tab);
        for (const [at, text] of [
          [1001, 'DiceBot : (2D6+8) → 7[3,4]+8 → 15'],
          [1011, 'DiceBot : (1D6) → 3'],
        ] as const) {
          tab.addMessage({
            from: 'System-BCDice',
            originFrom: 'gm',
            name: '<BCDice：ゴブリン>',
            text,
            tag: 'system',
            timestamp: at,
          });
        }
        fixture.componentRef.setInput('chatTabidentifier', tab.identifier);
      });

      afterEach(() => {
        tab.destroy();
      });

      const bar = () =>
        fixture.nativeElement.querySelector('[data-testid="chat-input-target-number"]') as HTMLElement | null;
      const choicesOf = (select: HTMLSelectElement) =>
        Array.from(select.options).map((option) => option.textContent?.trim());

      it('shows the number it is filled in with and where it came from, with the answers that may be picked', () => {
        component.text = '2d6>={目標値}';
        fixture.detectChanges();

        const select = bar()!.querySelector('select')!;
        expect(choicesOf(select)).toEqual([
          '自動: 3（直前の結果: ゴブリン 1D6）',
          '3（ゴブリン 1D6）',
          '15（ゴブリン 2D6+8）',
        ]);

        component.text = '2d6>=12';
        fixture.detectChanges();
        expect(bar()).toBeNull();
      });

      it('keeps the room of the bar, faded, while the line holds none, for a palette using it', () => {
        const idle = () => fixture.nativeElement.querySelector('[data-testid="chat-input-target-number-idle"]');
        component.text = '2d6>=12';
        fixture.detectChanges();
        expect(idle()).toBeNull();

        fixture.componentRef.setInput('keepsTargetNumberPlace', true);
        fixture.detectChanges();
        expect(idle()).not.toBeNull();
        expect(bar()).toBeNull();

        component.text = '2d6>={目標値}';
        fixture.detectChanges();
        expect(idle()).toBeNull();
        expect(bar()).not.toBeNull();
      });

      it("takes the tab's own number to beat off from the bar, for a seat that may set it", async () => {
        PeerCursor.myCursor.role = PeerRole.Player;
        tab.pinnedTargetNumber = tab.chatMessages[0].identifier;
        component.text = '2d6>={目標値}';
        fixture.detectChanges();
        await vi.waitFor(() => {
          fixture.detectChanges();
          expect(bar()!.querySelector('[data-testid="chat-input-target-number-unpin"]')).not.toBeNull();
        });

        (bar()!.querySelector('[data-testid="chat-input-target-number-unpin"]') as HTMLButtonElement).click();

        expect(tab.pinnedTargetNumber).toBe('');
        PeerCursor.myCursor.role = PeerRole.Guest;
        tab.pinnedTargetNumber = tab.chatMessages[0].identifier;
        TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
        await vi.waitFor(() => {
          fixture.detectChanges();
          expect(choicesOf(bar()!.querySelector('select')!)[0]).toContain('固定した結果');
        });
        expect(bar()!.querySelector('[data-testid="chat-input-target-number-unpin"]')).toBeNull();
      });

      it('goes back to the box once an answer is picked, so that Enter sends the line', () => {
        document.body.appendChild(fixture.nativeElement);
        try {
          component.text = '2d6>={目標値}';
          fixture.detectChanges();
          const select = bar()!.querySelector('select')!;
          select.focus();
          select.selectedIndex = 1;
          select.dispatchEvent(new Event('change'));

          expect(document.activeElement).toBe(fixture.nativeElement.querySelector('[data-chat-input]'));
        } finally {
          fixture.nativeElement.remove();
        }
      });

      it('sends the answer picked for that one line, and fills the next one in with the one found', async () => {
        component.text = '2d6>={目標値}';
        fixture.detectChanges();
        const select = bar()!.querySelector('select')!;
        select.selectedIndex = 2;
        select.dispatchEvent(new Event('change'));
        fixture.detectChanges();
        const outgoing = sent();

        component.sendChat(null);

        expect((await outgoing).targetNumber).toBe(15);
        component.text = '2d6>={目標値}';
        fixture.detectChanges();
        expect(bar()!.querySelector('select')!.selectedIndex).toBe(0);
        const next = sent();
        component.sendChat(null);
        expect('targetNumber' in (await next)).toBe(false);
      });
    });

    it('hands the line to the dice bot, which decides whether it must wait for the system', async () => {
      fixture.detectChanges();
      component.text = 'こんにちは';
      const outgoing = sent();

      component.sendChat(null);
      await outgoing;

      expect(DiceBot.gameSystemForLineAsync).toHaveBeenCalledWith(component.gameType, 'こんにちは');
    });

    const tickerSwitch = () => {
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('[data-testid="chat-send-to-ticker"]');
    };

    it('offers the ticker only where this screen runs one, and marks the line when it is asked to', async () => {
      fixture.detectChanges();
      expect(tickerSwitch()).toBeNull();

      setSeatDisplay({ multiAngleTickerEnabled: true });
      fixture.detectChanges();
      // The room runs one, but this seat is in perspective and has no band of its own.
      expect(tickerSwitch()).toBeNull();

      lookBy('flat');
      fixture.detectChanges();
      expect(tickerSwitch()).toBeTruthy();

      component.toggleTickerSend();
      component.text = 'ラウンド開始';
      const outgoing = sent();

      component.sendChat(null);

      expect((await outgoing).toTicker).toBe(true);
    });

    it('offers a guest no ticker, the band being on everybody else’s screen', () => {
      setSeatDisplay({ multiAngleTickerEnabled: true });
      lookBy('flat');
      PeerCursor.myCursor.role = PeerRole.Guest;
      TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
      fixture.detectChanges();

      expect(tickerSwitch()).toBeNull();
      expect(component.showsTickerSwitch()).toBe(false);
    });

    it('sends as the character that was picked with its own colours', async () => {
      fixture.detectChanges();
      const character = speaker('アリス');
      component.sendFrom = character.identifier;
      component.setColorNum(1);
      component.text = 'やあ';
      const outgoing = sent();

      component.sendChat(null);

      expect(await outgoing).toMatchObject({
        sendFrom: character.identifier,
        messColor: '#222222',
        messBubbleLight: '#bbbbbb',
        messBubbleDark: '#555555',
      });
    });

    it('resolves the colour from whoever is speaking', () => {
      const character = speaker('アリス');
      PeerCursor.myCursor.chatColorCode = ['#101010', '#202020', '#303030'];

      component.sendFrom = PeerCursor.myCursor.identifier;
      expect(component.chatColor(0)).toBe('#101010');
      expect(component.characterChatColor(0)).toBe('#000000');

      component.sendFrom = character.identifier;
      expect(component.chatColor(0)).toBe('#111111');
      expect(component.characterChatColor(2)).toBe('#333333');
    });

    it('draws the box in the colours of the line only while there is a line, and as any other field while empty', () => {
      component.sendFrom = speaker('アリス').identifier;
      const look = () => component['lineLook']();

      component.text = '';
      expect(look()).toBeNull();

      component.text = 'やあ';
      expect(look()).not.toBeNull();
    });

    it('shows the colours in an empty box while they are out to be chosen from', () => {
      component.sendFrom = speaker('アリス').identifier;
      component.text = '';
      vi.spyOn(component as unknown as { openPanel: () => string | null }, 'openPanel').mockReturnValue('colors');

      expect(component['lineLook']()).toEqual(component['colors'].lineLook());
    });

    it('keeps the colour choice within the three slots', () => {
      component.setColorNum(7);
      expect(component.colorSelectNo()).toBe(2);

      component.setColorNum(-3);
      expect(component.colorSelectNo()).toBe(0);
    });

    it('opens the stamps from the bar, and sends the one picked alone as a stamp of its own with Enter', () => {
      fixture.componentRef.setInput('canSpeak', true);
      fixture.detectChanges();
      component.text = '';
      const toggle = vi.spyOn(TestBed.inject(StampPickerService), 'toggle').mockImplementation(() => undefined);
      const emitted: Outgoing[] = [];
      component.chat.subscribe((value) => emitted.push(value));

      const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
        '[data-testid="chat-input-edits"] [data-testid="chat-input-stamp"]'
      )!;
      button.click();
      expect(toggle).toHaveBeenCalledWith(button, 'line', expect.any(Function), 'end', 'up');
      toggle.mock.calls[0][2]('seal:ok');
      expect(emitted).toEqual([]);
      expect(component.text).toMatch(/^［.+:seal:ok］$/);

      component.sendChat(new KeyboardEvent('keydown', { key: 'Enter' }));
      component.sendChat(new KeyboardEvent('keydown', { key: 'Enter' }));

      expect(component.text).toBe('');
      expect(emitted).toEqual([
        expect.objectContaining({
          text: '',
          stamp: { id: 'seal:ok', words: expect.any(String) },
          gameSystem: null,
          replyTo: '',
          toTicker: false,
        }),
      ]);
      expect(emitted[0].stamp!.words.length).toBeGreaterThan(0);

      component.moveHistory(null, -1);
      expect(component.text).toMatch(/^［.+:seal:ok］$/);
    });

    it('puts the stamp picked in at the caret among the words, to go out inside them', async () => {
      fixture.componentRef.setInput('canSpeak', true);
      fixture.detectChanges();
      const toggle = vi.spyOn(TestBed.inject(StampPickerService), 'toggle').mockImplementation(() => undefined);
      const box = (fixture.nativeElement as HTMLElement).querySelector<HTMLTextAreaElement>('[data-chat-input]')!;
      component.text = '了解です';
      box.value = '了解です';
      box.setSelectionRange(2, 2);
      const outgoing = sent();

      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLButtonElement>('[data-testid="chat-input-stamp"]')!
        .click();
      toggle.mock.calls[0][2]('seal:ok');
      const written = box.value;
      expect(written).toMatch(/^了解［.+:seal:ok］です$/);
      expect(component.text).toBe(written);

      component.sendChat(new KeyboardEvent('keydown', { key: 'Enter' }));

      const line = await outgoing;
      expect(line.text).toBe(written);
      expect(line.stamp).toBeUndefined();
    });

    it('wraps the words picked out in the plain box in the decoration chosen on the toolbar, keeps them picked out and takes them as the line', async () => {
      fixture.componentRef.setInput('canSpeak', true);
      fixture.detectChanges();
      component.text = '今日は晴れ';
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(
          (fixture.nativeElement as HTMLElement).querySelector('[data-testid="chat-toolbar-bold"]')
        ).not.toBeNull();
      });
      await fixture.whenStable();
      const box = (fixture.nativeElement as HTMLElement).querySelector<HTMLTextAreaElement>('[data-chat-input]')!;
      box.value = '今日は晴れ';
      box.setSelectionRange(3, 5);

      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLButtonElement>('[data-testid="chat-toolbar-bold"]')!
        .click();

      expect(box.value).toBe('今日は**晴れ**');
      expect([box.selectionStart, box.selectionEnd]).toEqual([5, 7]);
      expect(component.text).toBe('今日は**晴れ**');
    });

    it('sends a stamp as a line of its own, leaving the words in the box', async () => {
      fixture.componentRef.setInput('canSpeak', true);
      fixture.detectChanges();
      component.text = 'いくぞ！';
      const outgoing = sent();

      component.sendStamp('roll:critical');

      expect(component.text).toBe('いくぞ！');
      expect(await outgoing).toEqual(
        expect.objectContaining({ stamp: { id: 'roll:critical', words: expect.any(String) } })
      );
    });

    it('sends a picked stamp that cannot be written into a line as a line of its own', async () => {
      fixture.componentRef.setInput('canSpeak', true);
      fixture.detectChanges();
      const picked = vi.spyOn(TestBed.inject(StampPickerService), 'toggle');
      const outgoing = sent();
      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLButtonElement>('[data-testid="chat-input-stamp"]')!
        .click();

      picked.mock.calls[0][2]('image:https://cdn.example.com/pkg@1.0/a.png');

      expect(await outgoing).toEqual(
        expect.objectContaining({
          stamp: expect.objectContaining({ id: 'image:https://cdn.example.com/pkg@1.0/a.png' }),
        })
      );
    });

    it('offers no stamps where the room does not let them be sent, and sends none it denies', () => {
      fixture.componentRef.setInput('canSpeak', true);
      const config = Config.instance;
      config.stampRules = withStampsAllowed(OPEN_STAMP_RULES, 'line', ['roll:critical'], false);
      try {
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('[data-testid="chat-input-stamp"]')).not.toBeNull();
        const emitted = vi.fn();
        component.chat.subscribe(emitted);
        component.text = 'いくぞ！';

        component.sendStamp('roll:critical');
        expect(emitted).not.toHaveBeenCalled();
        expect(component.text).toBe('いくぞ！');

        config.stampRules = withStampUseOn(OPEN_STAMP_RULES, 'line', false);
        TestBed.inject(ObjectChangeService).notifyChanged('Config');
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('[data-testid="chat-input-stamp"]')).toBeNull();
      } finally {
        config.stampRules = OPEN_STAMP_RULES;
      }
    });

    it('sends no stamp from a seat that may not speak', () => {
      fixture.componentRef.setInput('canSpeak', false);
      fixture.detectChanges();
      component.text = 'いくぞ！';
      const emitted = vi.fn();
      component.chat.subscribe(emitted);

      component.sendStamp('roll:critical');

      expect(emitted).not.toHaveBeenCalled();
      expect(component.text).toBe('いくぞ！');
    });

    it('sends no stamp this version does not know', () => {
      fixture.componentRef.setInput('canSpeak', true);
      const emitted = vi.fn();
      component.chat.subscribe(emitted);

      component.sendStamp('sfx:from-a-newer-version');

      expect(emitted).not.toHaveBeenCalled();
    });

    it('sends on enter alone and never on another key or mid-composition', async () => {
      fixture.detectChanges();
      component.text = 'hello';
      const emitted = vi.fn();
      component.chat.subscribe(emitted);

      component.sendChat(new KeyboardEvent('keydown', { key: 'a' }));
      component.sendChat(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
      await Promise.resolve();
      expect(emitted).not.toHaveBeenCalled();
      expect(component.text).toBe('hello');

      component.sendChat(new KeyboardEvent('keydown', { key: 'Enter' }));
      await vi.waitFor(() => expect(emitted).toHaveBeenCalledTimes(1));
    });

    it('sends nothing while empty or while the speaker may not speak', async () => {
      fixture.componentRef.setInput('canSpeak', false);
      fixture.detectChanges();
      component.text = 'hello';
      const emitted = vi.fn();
      component.chat.subscribe(emitted);

      component.sendChat(null);
      fixture.componentRef.setInput('canSpeak', true);
      component.text = '';
      component.sendChat(null);
      await Promise.resolve();

      expect(emitted).not.toHaveBeenCalled();
    });

    it('hands enter to the completion list while one of its rows is chosen', async () => {
      fixture.componentRef.setInput('autoCompleteIndex', 3);
      fixture.detectChanges();
      component.text = 'hel';
      const emitted = vi.fn();
      const completed = vi.fn();
      component.chat.subscribe(emitted);
      component.autoCompleteDo.subscribe(completed);

      component.sendChat(null);
      await Promise.resolve();

      expect(completed).toHaveBeenCalledWith(3);
      expect(emitted).not.toHaveBeenCalled();
      expect(component.text).toBe('hel');
    });
  });
});

describe('ChatInputComponent fetching the editor', () => {
  let loader: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    PeerCursor.createMyCursor();
    loader = vi.fn(() => new Promise<ChatEditorModule | null>(() => undefined));
    TestBed.configureTestingModule({
      imports: [ChatInputComponent],
      providers: [...TEST_PROVIDERS, { provide: CHAT_EDITOR_LOADER, useValue: loader }],
    });
    Object.defineProperty(window, 'requestIdleCallback', { value: vi.fn(() => 0), configurable: true });
  });

  afterEach(() => {
    delete (window as { requestIdleCallback?: unknown }).requestIdleCallback;
    vi.restoreAllMocks();
  });

  it('fetches no editor for a box taken away before the page had time to spare', () => {
    const fixture = TestBed.createComponent(ChatInputComponent);
    fixture.componentRef.setInput('canSpeak', true);
    fixture.detectChanges();
    const idle = window.requestIdleCallback as unknown as ReturnType<typeof vi.fn>;
    expect(idle).toHaveBeenCalled();

    fixture.destroy();
    (idle.mock.calls[0][0] as () => void)();

    expect(loader).not.toHaveBeenCalled();
  });

  it('starts the editor where the caret stands as it is put in, after the editor arrived', async () => {
    let arrive!: (module: ChatEditorModule | null) => void;
    loader.mockImplementation(
      () =>
        new Promise<ChatEditorModule | null>((resolve) => {
          arrive = resolve;
        })
    );
    const mounted = vi.fn(() => ({
      parent: null,
      text: () => '今のは見逃せない',
      selection: () => ({ from: 0, to: 0 }),
      refresh: vi.fn(),
      refreshSoon: vi.fn(),
      followRoot: vi.fn(),
      destroy: vi.fn(),
      focus: vi.fn(),
      hasFocus: () => false,
      activeMarks: () => null,
      setText: vi.fn(),
      reconfigure: vi.fn(),
      rich: true,
    }));
    const fixture = TestBed.createComponent(ChatInputComponent);
    fixture.componentRef.setInput('canSpeak', true);
    fixture.detectChanges();
    fixture.componentInstance.text = '今のは見逃せない';
    fixture.detectChanges();
    await fixture.whenStable();
    const box = (fixture.nativeElement as HTMLElement).querySelector('textarea')!;
    box.focus();
    box.dispatchEvent(new FocusEvent('focus'));
    box.setSelectionRange(8, 8);

    arrive({ mountChatEditor: mounted } as unknown as ChatEditorModule);
    await Promise.resolve();
    await Promise.resolve();
    box.setSelectionRange(2, 2);
    fixture.detectChanges();
    TestBed.tick();

    expect(mounted).toHaveBeenCalledWith(
      expect.anything(),
      { text: '今のは見逃せない', selection: { from: 2, to: 2 }, focused: true },
      expect.anything()
    );
  });

  it('colours the editor again as a picture arrives, for the stamps in it to be drawn', async () => {
    let arrive!: (module: ChatEditorModule | null) => void;
    loader.mockImplementation(
      () =>
        new Promise<ChatEditorModule | null>((resolve) => {
          arrive = resolve;
        })
    );
    const field = {
      parent: null,
      text: () => '',
      selection: () => ({ from: 0, to: 0 }),
      refresh: vi.fn(),
      refreshSoon: vi.fn(),
      followRoot: vi.fn(),
      destroy: vi.fn(),
      focus: vi.fn(),
      hasFocus: () => false,
      activeMarks: () => null,
      setText: vi.fn(),
      reconfigure: vi.fn(),
      rich: true,
    };
    const fixture = TestBed.createComponent(ChatInputComponent);
    fixture.componentRef.setInput('canSpeak', true);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector('textarea')!.dispatchEvent(new FocusEvent('focus'));
    arrive({ mountChatEditor: () => field } as unknown as ChatEditorModule);
    await fixture.whenStable();
    fixture.detectChanges();
    TestBed.tick();
    field.refreshSoon.mockClear();

    TestBed.inject(ObjectChangeService).fileVersion.update((version) => version + 1);
    TestBed.tick();

    expect(field.refreshSoon).toHaveBeenCalled();
  });

  it('starts the rich box as low in the dense layout as the plain box it takes the place of', async () => {
    let arrive!: (module: ChatEditorModule | null) => void;
    loader.mockImplementation(
      () =>
        new Promise<ChatEditorModule | null>((resolve) => {
          arrive = resolve;
        })
    );
    const field = {
      parent: null,
      text: () => '',
      selection: () => ({ from: 0, to: 0 }),
      refresh: vi.fn(),
      refreshSoon: vi.fn(),
      followRoot: vi.fn(),
      destroy: vi.fn(),
      focus: vi.fn(),
      hasFocus: () => false,
      activeMarks: () => null,
      setText: vi.fn(),
      reconfigure: vi.fn(),
      rich: true,
    };
    const fixture = TestBed.createComponent(ChatInputComponent);
    fixture.componentRef.setInput('canSpeak', true);
    fixture.detectChanges();
    const box = () => (fixture.nativeElement as HTMLElement).querySelector('[data-chat-input-box]')!;
    const lowest = (element: Element) => [...element.classList].filter((name) => /^dense:min-h-/.test(name));
    const plain = lowest(box());
    box().dispatchEvent(new FocusEvent('focus'));
    arrive({ mountChatEditor: () => field } as unknown as ChatEditorModule);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(box().getAttribute('data-chat-input-mode')).toBe('rich');
    expect(plain).toEqual(['dense:min-h-8']);
    expect(lowest(box())).toEqual(plain);
  });

  it.each([
    ['under the text of a box beside the portrait', {}, 'pb-5'],
    ['under the text of a palette’s box beside its portrait', { dense: true }, 'pb-5'],
    ['beside the text of a palette’s box a line tall, running the full width', { dense: true, narrow: true }, 'pr-16'],
  ] as const)(
    'keeps room for the mark on findings %s, and only while there are findings',
    async (_where, laidOut, room) => {
      let linted!: (marked: boolean) => void;
      const field = {
        parent: null,
        text: () => '',
        selection: () => ({ from: 0, to: 0 }),
        refresh: vi.fn(),
        refreshSoon: vi.fn(),
        followRoot: vi.fn(),
        destroy: vi.fn(),
        focus: vi.fn(),
        hasFocus: () => false,
        activeMarks: () => null,
        setText: vi.fn(),
        reconfigure: vi.fn(),
        rich: true,
      };
      loader.mockResolvedValue({
        mountChatEditor: (_place: unknown, _start: unknown, host: { linted(marked: boolean): void }) => {
          linted = (marked) => host.linted(marked);
          return field;
        },
      } as unknown as ChatEditorModule);
      const fixture = TestBed.createComponent(ChatInputComponent);
      fixture.componentRef.setInput('canSpeak', true);
      for (const [name, value] of Object.entries(laidOut)) fixture.componentRef.setInput(name, value);
      fixture.detectChanges();
      const box = () => (fixture.nativeElement as HTMLElement).querySelector('[data-chat-input-box]')!;
      const rooms = () => [...box().classList].filter((name) => name === 'pb-5' || name === 'pr-16');
      box().dispatchEvent(new FocusEvent('focus'));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(box().getAttribute('data-chat-input-mode')).toBe('rich');

      fixture.componentInstance.text = 'hello';
      linted(true);
      fixture.detectChanges();
      expect(rooms()).toEqual([]);

      fixture.componentInstance.text = '［新顔:sfx:fromthefuture］';
      linted(true);
      fixture.detectChanges();
      expect(rooms()).toEqual([room]);
    }
  );

  it('fetches it at once as the box is first touched, without waiting for the page to have time to spare', () => {
    const fixture = TestBed.createComponent(ChatInputComponent);
    fixture.componentRef.setInput('canSpeak', true);
    fixture.detectChanges();
    TestBed.tick();
    expect(loader).not.toHaveBeenCalled();

    (fixture.nativeElement as HTMLElement).querySelector('textarea')!.dispatchEvent(new FocusEvent('focus'));

    expect(loader).toHaveBeenCalledTimes(1);
  });
});
