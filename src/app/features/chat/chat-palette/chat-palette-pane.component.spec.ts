import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PaletteLookService } from '@axe/application/chat/palette-look.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ChatPalettePaneComponent } from '@axe/features/chat/chat-palette/chat-palette-pane.component';
import { PaletteDesk } from '@axe/features/chat/chat-palette/palette-desk';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';
import { measureScrolled } from '@axe/testing/list-room';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatPalettePaneComponent', () => {
  let fixture: ComponentFixture<ChatPalettePaneComponent>;
  let component: ChatPalettePaneComponent;
  let desk: PaletteDesk;
  const made: GameCharacter[] = [];

  const root = () => fixture.nativeElement as HTMLElement;
  const all = <T extends HTMLElement>(selector: string) => [...root().querySelectorAll<T>(selector)];
  const pieces = () => all<HTMLButtonElement>('[data-testid="palette-piece"]');
  const names = () => all('[data-testid="palette-line-name"]').map((name) => name.textContent);
  /** Buttons by what they say, the one held down with a star after it. */
  const said = (buttons: readonly HTMLElement[]) =>
    buttons.map((one) => {
      const read = one.cloneNode(true) as HTMLElement;
      for (const unread of read.querySelectorAll('[aria-hidden]')) unread.remove();
      return read.textContent!.trim() + (one.getAttribute('aria-pressed') === 'true' ? '*' : '');
    });
  const tabs = () => said(pieces());
  const crowd = () => said(all('[data-testid="palette-crowd"] button'));

  function piece(name: string, palette: string): GameCharacter {
    const character = GameCharacter.create(name, 1, '');
    character.chatPalette!.setPalette(palette);
    made.push(character);
    return character;
  }

  beforeEach(() => {
    PeerCursor.createMyCursor();
    TestBed.configureTestingModule({ imports: [ChatPalettePaneComponent], providers: [...TEST_PROVIDERS] });
    desk = TestBed.runInInjectionContext(() => new PaletteDesk());
    fixture = TestBed.createComponent(ChatPalettePaneComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('desk', desk);
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    for (const character of made.splice(0)) ObjectStore.instance.remove(character);
  });

  it('names every palette out, shows the one turned to, and turns to another from its name', () => {
    const goblin = piece('ゴブリン', '2d6+3 棍棒');
    const golem = piece('ゴーレム', '2d6+6 岩の拳');
    for (const one of [goblin, golem]) desk.open(one.identifier);
    fixture.detectChanges();
    expect(tabs()).toEqual(['ゴブリン', 'ゴーレム*']);
    expect(names()).toEqual(['岩の拳']);

    pieces()[0].click();
    fixture.detectChanges();

    expect(tabs()).toEqual(['ゴブリン*', 'ゴーレム']);
    expect(names()).toEqual(['棍棒']);
  });

  it('tells of a line pressed, or said at one press, with the piece in whose palette it stands', () => {
    const goblin = piece('ゴブリン', '2d6 攻撃');
    desk.open(goblin.identifier);
    fixture.detectChanges();
    const told: [string, readonly string[], string][] = [];
    component.picked.subscribe(({ sayers, row }) => told.push(['put', sayers, row.text]));
    component.said.subscribe(({ sayers, row }) => told.push(['say', sayers, row.text]));

    all('[data-testid="palette-line-put"]')[0].click();
    all('[data-testid="palette-line-send"]')[0].click();

    expect(told).toEqual([
      ['put', [goblin.identifier], '2d6 攻撃'],
      ['say', [goblin.identifier], '2d6 攻撃'],
    ]);
  });

  it('stands a crowd played from one palette as one, with a row for which of them says the lines', () => {
    const [b, a] = ['ゴブリンB', 'ゴブリンA'].map((name) => piece(name, '2d6 攻撃'));
    desk.open(b.identifier);
    fixture.detectChanges();
    const told: (readonly string[])[] = [];
    component.picked.subscribe(({ sayers }) => told.push(sayers));
    const press = () => all('[data-testid="palette-line-put"]')[0].click();
    expect(tabs()).toEqual(['ゴブリン×2*']);
    expect(crowd()).toEqual(['A', 'B*', '全員']);
    const list = root().querySelector('chat-palette-column');

    press();
    all('[data-testid="palette-crowd-member"]')[0].click();
    fixture.detectChanges();
    press();
    all('[data-testid="palette-crowd-all"]')[0].click();
    fixture.detectChanges();
    press();

    expect(told).toEqual([[b.identifier], [a.identifier], [a.identifier, b.identifier]]);
    expect(crowd()).toEqual(['A', 'B', '全員*']);
    expect(root().querySelector('chat-palette-column')).toBe(list);
  });

  it('shows the name of a line before its command, its references filled in, and tells the line as written', () => {
    desk.open(piece('騎士', '//威力=7\n2d6+{威力} 精密射撃 命中\n「行くぞ」').identifier);
    fixture.detectChanges();

    expect(names()).toEqual(['精密射撃 命中', '「行くぞ」']);
    const line = root().querySelector('[data-line="1"]')!;
    expect(line.querySelector('[data-testid="palette-line-formula"]')!.textContent).toBe('2d6+7');
    expect(line.querySelector('button')!.title).toBe('2d6+{威力} 精密射撃 命中');
  });

  it('has the box speak as the piece whose palette is turned to at one press, and as this seat again at the next', () => {
    const goblin = piece('ゴブリン', '2d6 棍棒');
    desk.open(goblin.identifier);
    const told: string[] = [];
    component.speakAs.subscribe((identifier) => told.push(identifier));
    const button = () => root().querySelector<HTMLElement>('[data-testid="palette-speak-as"]');
    fixture.detectChanges();
    expect(button()).toBeNull();

    fixture.componentRef.setInput('speaker', PeerCursor.myCursor.identifier);
    fixture.detectChanges();
    expect(button()!.getAttribute('aria-pressed')).toBe('false');
    button()!.click();
    fixture.componentRef.setInput('speaker', goblin.identifier);
    fixture.detectChanges();
    expect(button()!.getAttribute('aria-pressed')).toBe('true');
    button()!.click();

    expect(told).toEqual([goblin.identifier, PeerCursor.myCursor.identifier]);
  });

  describe('spoken as by a game master', () => {
    let along: string[];

    /** Has the box speak as whoever is chosen from its speakers. */
    function chooseSpeaker(identifier: string): void {
      fixture.componentRef.setInput('speaker', identifier);
      fixture.detectChanges();
    }

    function open(...pieces: GameCharacter[]): void {
      for (const one of pieces) desk.open(one.identifier);
      fixture.detectChanges();
    }

    const button = () => root().querySelector<HTMLElement>('[data-testid="palette-speak-as"]')!;
    const isIn = () => button().getAttribute('aria-pressed') === 'true';
    function press(pressed: HTMLElement): void {
      pressed.click();
      fixture.detectChanges();
    }

    beforeEach(() => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      along = [];
      component.speaksAlong.subscribe((identifier) => along.push(identifier));
      for (const told of [component.speakAs, component.speaksAlong]) {
        told.subscribe((identifier) => fixture.componentRef.setInput('speaker', identifier));
      }
      chooseSpeaker(PeerCursor.myCursor.identifier);
    });

    it('has the piece turned to spoken as from then on, whichever way it is turned to', () => {
      const [goblin, golem, sprite] = ['ゴブリン', 'ゴーレム', '精霊'].map((name) => piece(name, `2d6 ${name}`));
      open(golem, goblin);
      press(button());
      expect([along, isIn()]).toEqual([[], true]);

      press(pieces()[0]);
      open(sprite);
      desk.putAway(sprite.identifier);
      fixture.detectChanges();
      expect(along).toEqual([golem.identifier, sprite.identifier, goblin.identifier]);
      expect(isIn()).toBe(true);

      press(button());
      press(pieces()[0]);
      expect([along.length, isIn()]).toEqual([3, false]);
    });

    it('goes from one of a crowd to another', () => {
      const [a, b] = ['ゴブリンA', 'ゴブリンB'].map((name) => piece(name, '2d6 攻撃'));
      open(a);
      press(button());
      press(all('[data-testid="palette-crowd-member"]')[1]);

      expect(along).toEqual([b.identifier]);
    });

    it('goes on with a palette got out while they were all out of view, or once they are let out of the window', () => {
      const [goblin, golem] = ['ゴブリン', 'ゴーレム'].map((name) => piece(name, `2d6 ${name}`));
      open(goblin);
      press(button());
      fixture.destroy();
      const elsewhere = TestBed.runInInjectionContext(() => new PaletteDesk());
      elsewhere.takeOver(desk.state());

      for (const kept of [desk, elsewhere]) {
        kept.open(golem.identifier);
        const again = TestBed.createComponent(ChatPalettePaneComponent);
        const told: string[] = [];
        again.componentInstance.speaksAlong.subscribe((identifier) => told.push(identifier));
        again.componentRef.setInput('desk', kept);
        again.componentRef.setInput('speaker', goblin.identifier);
        again.detectChanges();

        expect(told).toEqual([golem.identifier]);
        again.destroy();
      }
    });

    it('leaves them speaking as themselves, or as a piece they chose from the speakers, whatever is turned to', () => {
      const [goblin, elder] = ['ゴブリン', '村長'].map((name) => piece(name, `2d6 ${name}`));
      open(goblin, elder);
      press(pieces()[0]);
      expect(along).toEqual([]);

      press(pieces()[1]);
      chooseSpeaker(elder.identifier);
      expect(isIn()).toBe(false);
      press(pieces()[0]);
      expect(along).toEqual([]);

      press(button());
      chooseSpeaker(elder.identifier);
      press(pieces()[1]);
      press(pieces()[0]);
      expect(along).toEqual([]);
    });

    it('is no more followed once another piece was chosen from the speakers, whose palette is turned to with it', () => {
      const [goblin, elder] = ['ゴブリン', '村長'].map((name) => piece(name, `2d6 ${name}`));
      open(elder, goblin);
      press(button());
      for (const chosen of [elder, goblin]) {
        desk.turnToSpeaker(chosen.identifier);
        chooseSpeaker(chosen.identifier);
        expect(isIn()).toBe(false);
      }

      press(pieces()[0]);
      expect(along).toEqual([]);
    });

    it('tells a player nothing, whose palettes say of themselves who speaks', () => {
      PeerCursor.myCursor.role = PeerRole.Player;
      const [goblin, golem] = ['ゴブリン', 'ゴーレム'].map((name) => piece(name, `2d6 ${name}`));
      open(goblin);
      chooseSpeaker(goblin.identifier);
      expect(isIn()).toBe(true);
      open(golem);

      expect(along).toEqual([]);
    });
  });

  it('marks the piece whose turn it is, and the one of a crowd', () => {
    const goblin = piece('ゴブリンA', '2d6 攻撃');
    piece('ゴブリンB', '2d6 攻撃');
    for (const one of [piece('ゴーレム', '2d6 拳'), goblin]) desk.open(one.identifier);
    vi.spyOn(TestBed.inject(TurnOrderService), 'currentIdentifier', 'get').mockReturnValue(goblin.identifier);
    fixture.detectChanges();

    const marked = (face: Element) => face.querySelector('[data-testid="palette-piece-on-turn"]') !== null;
    expect(pieces().map(marked)).toEqual([false, true]);
    expect(
      all('[data-testid="palette-crowd-member"]').map((one) => one.querySelector('[role="img"]') !== null)
    ).toEqual([true, false]);
  });

  it('has what finds a line in the one row of a strip, and in a row of its own over the lines elsewhere', async () => {
    measureScrolled(900);
    desk.open(piece('騎士', '◆攻撃\n2d6 斬る').identifier);
    fixture.detectChanges();
    const inFirstRow = () =>
      root().querySelector('[data-testid="palette-pieces"] [data-testid="palette-search-open"]') !== null;
    const chips = () => all('[data-testid="palette-heading-chip"]').map((chip) => chip.textContent!.trim());
    expect(inFirstRow()).toBe(false);
    expect(chips()).toEqual(['攻撃']);
    expect(root().querySelector('[data-testid="palette-headings-menu"]')).toBeNull();

    fixture.componentRef.setInput('flows', true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(inFirstRow()).toBe(true);
    expect(chips()).toEqual(['攻撃']);
    // Only as many of them show as the pieces leave room for, so the menu of them all stands as well.
    expect(root().querySelector('[data-testid="palette-headings-menu"]')).not.toBeNull();
  });

  describe('putting palettes away from the row of their names', () => {
    const away = () => all('[data-testid="palette-piece-away"]');
    const faces = () => pieces().map((button) => button.parentElement!);
    let emptied: number;

    beforeEach(() => {
      for (const name of ['ゴブリン', 'ゴーレム', '騎士']) desk.open(piece(name, '2d6 攻撃').identifier);
      emptied = 0;
      component.lastPutAway.subscribe(() => emptied++);
      fixture.detectChanges();
    });

    it('puts any of them away from its own button, the one read staying where it was', () => {
      expect(away()).toHaveLength(3);

      away()[0].click();
      fixture.detectChanges();

      expect(tabs()).toEqual(['ゴーレム', '騎士*']);
    });

    it('turns to the next as the one read is put away', () => {
      pieces()[1].click();
      away()[1].click();
      fixture.detectChanges();

      expect(tabs()).toEqual(['ゴブリン', '騎士*']);
    });

    it('puts one away with the middle button, and with no other', () => {
      faces()[1].dispatchEvent(new MouseEvent('auxclick', { button: 2, bubbles: true, cancelable: true }));
      faces()[0].dispatchEvent(new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true }));
      fixture.detectChanges();

      expect(tabs()).toEqual(['ゴーレム', '騎士*']);
    });

    it('puts one, the others or all of them away from the menu of a name', () => {
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
      const choose = (at: number, name: string) => {
        faces()[at].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        const [, actions] = open.mock.calls.at(-1)!;
        actions.find((action) => action.name === name)!.action!();
        fixture.detectChanges();
      };

      choose(2, '閉じる');
      expect(tabs()).toEqual(['ゴブリン', 'ゴーレム*']);
      choose(0, 'ほかを閉じる');
      expect(tabs()).toEqual(['ゴブリン*']);
      expect(emptied).toBe(0);
      choose(0, 'すべて閉じる');
      expect([tabs(), emptied]).toEqual([[], 1]);
      open.mockRestore();
    });

    it('has the window know once the last of them is put away', () => {
      for (const left of [3, 2, 1]) {
        expect([away().length, emptied]).toEqual([left, 0]);
        away()[0].click();
        fixture.detectChanges();
      }

      expect(emptied).toBe(1);
    });
  });

  it('says how to get a palette out while none is', () => {
    fixture.detectChanges();

    expect(root().querySelector('ui-empty-state')).not.toBeNull();
    expect(pieces()).toEqual([]);
  });

  it('draws the names as wide as one another where the reader has them so, whose turn it is told beside', () => {
    const [goblin, knight] = [piece('ゴブリン', '2d6'), piece('とても長い名前の騎士', '1d6')];
    for (const one of [goblin, knight]) desk.open(one.identifier);
    vi.spyOn(TestBed.inject(TurnOrderService), 'currentIdentifier', 'get').mockReturnValue(goblin.identifier);
    fixture.detectChanges();
    const widths = () =>
      pieces().map((one) => [...one.parentElement!.classList].filter((name) => name.startsWith('w-[')));
    const word = () => root().querySelector('[data-testid="palette-piece-on-turn"]')!;
    expect(widths()).toEqual([[], []]);
    expect(word().classList.contains('sr-only')).toBe(false);

    TestBed.inject(PaletteLookService).setPieceWidth('medium');
    fixture.detectChanges();

    const [[one], [other]] = widths();
    expect(one).toBeTruthy();
    expect(other).toBe(one);
    expect(word().classList.contains('sr-only')).toBe(true);
    expect(pieces().map((name) => name.parentElement!.className.includes('border-b-ui-warning'))).toEqual([
      true,
      false,
    ]);
  });

  describe('the menu of a name', () => {
    let entries: Map<string, () => void>;
    let parted: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      for (const name of ['ゴブリン', 'ゴーレム', '騎士']) desk.open(piece(name, '2d6').identifier);
      parted = vi.spyOn(TestBed.inject(ObjectPanelService), 'openChatPalette').mockImplementation(() => undefined);
      vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation((_, actions) => {
        entries = new Map(actions.map((one) => [one.name, one.action!]));
      });
      fixture.detectChanges();
    });

    const menuOf = (at: number) => {
      pieces()[at].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      return [...entries.keys()];
    };

    it('moves it to either end, offering no end it stands at', () => {
      expect(menuOf(0)).toEqual(['最後へ移す', '別の窓に出す', '閉じる', 'ほかを閉じる', 'すべて閉じる']);
      expect(menuOf(1).slice(0, 2)).toEqual(['先頭へ移す', '最後へ移す']);

      entries.get('最後へ移す')!();
      fixture.detectChanges();
      expect(tabs()).toEqual(['ゴブリン', '騎士*', 'ゴーレム']);
      menuOf(2);
      entries.get('先頭へ移す')!();
      fixture.detectChanges();
      expect(tabs()).toEqual(['ゴーレム', 'ゴブリン', '騎士*']);
    });

    it('gives its palette a window of its own while others stay here', () => {
      menuOf(1);
      entries.get('別の窓に出す')!();
      fixture.detectChanges();
      expect(parted.mock.calls[0][0]).toBe(made.find(({ name }) => name === 'ゴーレム'));
      expect(tabs()).toEqual(['ゴブリン', '騎士*']);

      desk.putAway(desk.pieces()[0].identifier);
      fixture.detectChanges();
      expect(menuOf(0)).not.toContain('別の窓に出す');
    });
  });
});
