import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActiveCharacterService } from '@axe/application/character/active-character.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { HotbarCarryService } from '@axe/application/hotbar/hotbar-carry.service';
import { HotbarStoreService } from '@axe/application/hotbar/hotbar-store.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { HotbarPreferenceService } from '@axe/application/ui/hotbar-preference.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Hotbar } from '@axe/domain/hotbar/hotbar';
import { emptyHotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';
import { HotbarSet } from '@axe/domain/hotbar/hotbar-set';
import { HOTBAR_PAGES, HOTBAR_SLOTS_PER_PAGE } from '@axe/domain/hotbar/hotbar-size';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { HotbarService } from '@axe/features/hotbar/hotbar.service';
import { HotbarBarComponent } from '@axe/features/hotbar/hotbar-bar/hotbar-bar.component';
import { HotbarRunnerService } from '@axe/features/hotbar/hotbar-runner.service';
import { keepPlayersToOwnPieces, pieceHeldBy, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';
import { Z_CONTEXT_MENU_PINNED } from '@axe/ui/z-layers';
import type { MockInstance } from 'vitest';

describe('HotbarBarComponent', () => {
  let fixture: ComponentFixture<HotbarBarComponent>;
  let widgets: WidgetVisibilityService;
  let preference: HotbarPreferenceService;

  function root(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function bar(): HTMLElement | null {
    return root().querySelector('[data-testid="hotbar"]');
  }

  function slots(): HTMLButtonElement[] {
    return [...root().querySelectorAll<HTMLButtonElement>('[data-testid="hotbar-slot"]')];
  }

  function ownedCharacter(name: string): GameCharacter {
    const character = GameCharacter.create(name, 1, '');
    character.owner = PeerCursor.myCursor.userId;
    TestBed.inject(ActiveCharacterService).select(character.identifier);
    return character;
  }

  /** Presses one slot, travels far enough to mean it, and lets go over another. */
  function dragSlot(from: number, to: number): void {
    const target = slots()[to];
    vi.spyOn(document, 'elementFromPoint').mockReturnValue(target);
    slots()[from].dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 0, clientY: 0 }));
    slots()[from].dispatchEvent(new PointerEvent('pointermove', { clientX: 60, clientY: 0 }));
    slots()[from].dispatchEvent(new PointerEvent('pointerup', { clientX: 60, clientY: 0 }));
    fixture.detectChanges();
  }

  function fillSlot(character: GameCharacter, slotIndex: number, value: string): void {
    const draft = emptyHotbarSlotDraft('sound');
    draft.value = value;
    draft.label = '合図';
    draft.characterIdentifier = character.identifier;
    ownHotbar().put(preference.page(), slotIndex, draft);
  }

  function ownHotbar(): Hotbar {
    return TestBed.inject(HotbarStoreService).ensureOwn()!;
  }

  beforeEach(() => {
    localStorage.removeItem('ui-widgets');
    localStorage.removeItem('ui-hotbar');
    TestBed.configureTestingModule({ imports: [HotbarBarComponent], providers: [...TEST_PROVIDERS] });
    widgets = TestBed.inject(WidgetVisibilityService);
    preference = TestBed.inject(HotbarPreferenceService);

    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.role = PeerRole.Player;

    fixture = TestBed.createComponent(HotbarBarComponent);
    widgets.hotbar.set(true);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    localStorage.removeItem('ui-widgets');
    localStorage.removeItem('ui-hotbar');
  });

  it('loads a chosen file as any load is, which asks afresh whatever was answered to the one before', async () => {
    const load = vi
      .spyOn(TestBed.inject(FileArchiver), 'load')
      .mockResolvedValue({ dataRead: true, images: [], audios: [], models: [] });
    const input = document.createElement('input');
    Object.defineProperty(input, 'files', { value: [new File(['<hotbar-set/>'], 'hotbar.xml')] });

    await (fixture.componentInstance as unknown as { loadFile(event: Event): Promise<void> }).loadFile({
      target: input,
    } as unknown as Event);

    expect(load).toHaveBeenCalledWith(input.files);
  });

  it('stays out of the way until it is asked for', () => {
    widgets.hotbar.set(false);
    fixture.detectChanges();

    expect(bar()).toBeNull();
  });

  it('is a tool of the table, which gives the focus back to the page once the pointer has pressed it', () => {
    const tool = fixture.debugElement.query(By.directive(TableToolDirective));

    expect(tool.nativeElement).toBe(bar());
  });

  it('lays out a slot for every number key', () => {
    expect(bar()).not.toBeNull();
    expect(slots()).toHaveLength(HOTBAR_SLOTS_PER_PAGE);
    expect(slots().map((slot) => slot.textContent?.trim().slice(-1))).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      '0',
    ]);
  });

  it('shows what a filled slot holds, and marks the rest empty', () => {
    const character = ownedCharacter('術者');
    fillSlot(character, 2, 'dice-roll');
    fixture.detectChanges();

    expect(slots()[2].dataset.filled).toBe('true');
    expect(slots()[2].textContent).toContain('合図');
    expect(slots()[0].dataset.filled).toBe('false');
  });

  it('marks a slot that presses a menu entry as the menus mark it, a tool in hand framed and said in use', async () => {
    const ruler = TestBed.inject(RulerService);
    ruler.inHand.set(false);
    for (const [slotIndex, command] of [
      [0, 'ruler'],
      [1, 'buffs'],
    ] as const) {
      const draft = emptyHotbarSlotDraft('menu');
      draft.payload = { kind: 'menu', command };
      ownHotbar().put(preference.page(), slotIndex, draft);
    }
    fillSlot(ownedCharacter('術者'), 2, 'dice-roll');
    await fixture.whenStable();
    fixture.detectChanges();
    const mark = (slotIndex: number) =>
      slots()[slotIndex].querySelector('[data-command-mark]')?.getAttribute('data-command-mark');

    expect(mark(0)).toBeUndefined();
    expect(mark(1)).toMatch(/^(on|off)$/);
    expect(mark(2)).toBeUndefined();
    expect(slots()[0].title).toBe('物差し');

    ruler.inHand.set(true);
    fixture.detectChanges();

    expect(mark(0)).toBe('held');
    expect(slots()[0].title).toBe('物差し（使用中）');
  });

  it('draws a slot saved after the bar was already up', async () => {
    const character = ownedCharacter('術者');
    fixture.detectChanges();
    expect(slots()[5].dataset.filled).toBe('false');

    fillSlot(character, 5, 'dice-roll');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(slots()[5].dataset.filled).toBe('true');
  });

  it('draws every slot saved after the first, not only the one that made the bar', async () => {
    const character = ownedCharacter('術者');
    fillSlot(character, 2, '一つ目');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(slots()[2].dataset.filled).toBe('true');

    fillSlot(character, 5, '二つ目');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(slots()[5].dataset.filled).toBe('true');
    expect(slots()[2].dataset.filled).toBe('true');
  });

  it('drops a slot again once it is emptied', async () => {
    const character = ownedCharacter('術者');
    fillSlot(character, 6, 'dice-roll');
    fixture.detectChanges();

    ownHotbar().clear(preference.page(), 6);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(slots()[6].dataset.filled).toBe('false');
  });

  it('runs a slot as the character it names, whoever is being controlled', () => {
    const speaker = ownedCharacter('術者');
    const other = GameCharacter.create('別のコマ', 1, '');
    other.owner = 'me';
    const draft = emptyHotbarSlotDraft('sound');
    draft.value = 'dice-roll';
    draft.characterIdentifier = other.identifier;
    ownHotbar().put(preference.page(), 7, draft);
    fixture.detectChanges();
    const run = vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: true });

    slots()[7].click();

    expect(run.mock.calls[0][1]).toBe(other);
    expect(run.mock.calls[0][1]).not.toBe(speaker);
  });

  it("refuses a slot whose piece is not the reader's to work, rather than acting as somebody else", () => {
    const speaker = ownedCharacter('術者');
    const theirs = GameCharacter.create('ゴブリンA', 1, '');
    theirs.owner = 'someone-else';
    const draft = emptyHotbarSlotDraft('chat');
    draft.value = '2d6+3 攻撃';
    draft.characterIdentifier = theirs.identifier;
    draft.characterName = 'ゴブリンA';
    ownHotbar().put(preference.page(), 7, draft);
    fixture.detectChanges();
    const run = vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: true });

    slots()[7].click();

    expect(run).not.toHaveBeenCalled();
    expect(speaker).toBeTruthy();
  });

  /**
   * A piece this reader may work that is not the one the chat speaks as, settled on the table.
   *
   * The tabletop service only announces the collection when a piece moves, and it treats a
   * piece it has never seen as having moved. Left fresh, the first change to it would reach
   * the bar through the collection and hide whether the bar watches the piece itself.
   */
  async function settledCharacter(name: string): Promise<GameCharacter> {
    const character = GameCharacter.create(name, 1, '');
    character.owner = PeerCursor.myCursor.userId;
    character.setLocation('table');
    await fixture.whenStable();
    return character;
  }

  function bindSlot(character: GameCharacter, slotIndex: number): void {
    const draft = emptyHotbarSlotDraft('chat');
    draft.value = '2d6+3 攻撃';
    draft.characterIdentifier = character.identifier;
    draft.characterName = character.name;
    ownHotbar().put(preference.page(), slotIndex, draft);
    fixture.detectChanges();
  }

  function cellsOf(): { actor: unknown; actorName: string }[] {
    return (fixture.componentInstance as unknown as { cells: () => { actor: unknown; actorName: string }[] }).cells();
  }

  it('draws the piece a slot names by the name it goes by now', async () => {
    ownedCharacter('術者');
    const bound = await settledCharacter('斥候');
    bindSlot(bound, 4);
    await fixture.whenStable();
    expect(cellsOf()[4].actorName).toBe('斥候');

    bound.name = '斥候長';
    await fixture.whenStable();

    expect(cellsOf()[4].actorName).toBe('斥候長');
  });

  it('drops the piece a slot names from the cell once it may no longer be worked', async () => {
    ownedCharacter('術者');
    const bound = await settledCharacter('斥候');
    bindSlot(bound, 5);
    await fixture.whenStable();
    expect(cellsOf()[5].actor).toBe(bound);

    bound.owner = 'someone-else';
    await fixture.whenStable();

    expect(cellsOf()[5].actor).toBeNull();
  });

  it('leaves its cells as they are while a piece no slot names crosses the table, and draws them again once it is renamed', async () => {
    ownedCharacter('術者');
    const bound = await settledCharacter('斥候');
    const wanderer = await settledCharacter('放浪者');
    bindSlot(bound, 6);
    await fixture.whenStable();
    const before = cellsOf();

    wanderer.location = { ...wanderer.location, x: wanderer.location.x + 50 };
    await fixture.whenStable();
    expect(cellsOf()).toBe(before);

    wanderer.name = '旅人';
    await fixture.whenStable();
    expect(cellsOf()).not.toBe(before);
  });

  it('keeps a slot pointing at the piece it names while that piece is still in the room', () => {
    ownedCharacter('術者');
    const theirs = GameCharacter.create('ゴブリンA', 1, '');
    theirs.owner = 'someone-else';
    const mine = GameCharacter.create('ゴブリンA', 1, '');
    mine.owner = 'me';
    const draft = emptyHotbarSlotDraft('chat');
    draft.value = '2d6+3 攻撃';
    draft.characterIdentifier = theirs.identifier;
    draft.characterName = 'ゴブリンA';
    const slot = ownHotbar().put(preference.page(), 7, draft);
    fixture.detectChanges();

    slots()[7].click();

    expect(slot?.characterIdentifier).toBe(theirs.identifier);
  });

  it('runs a slot whose piece was made again, finding it by the name it kept', () => {
    const character = ownedCharacter('術者');
    const draft = emptyHotbarSlotDraft('sound');
    draft.value = 'dice-roll';
    draft.characterIdentifier = 'from-another-room';
    draft.characterName = '術者';
    ownHotbar().put(preference.page(), 2, draft);
    fixture.detectChanges();
    const run = vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: true });

    slots()[2].click();

    expect(run.mock.calls[0][1]).toBe(character);
    expect(ownHotbar().slotAt(preference.page(), 2)?.characterIdentifier).toBe(character.identifier);
  });

  it('names on the slot the character it acts as', () => {
    const character = ownedCharacter('術者');
    fillSlot(character, 8, 'dice-roll');
    fixture.detectChanges();

    expect(slots()[8].querySelector('[data-testid="hotbar-slot-actor"]')?.textContent).toContain('術者');
    expect(slots()[8].getAttribute('title')).toMatch(/術者/);
  });

  it('keeps its slots whichever character is taken up', () => {
    const first = ownedCharacter('一人目');
    fillSlot(first, 1, 'dice-roll');
    fixture.detectChanges();
    expect(slots()[1].dataset.filled).toBe('true');

    const second = GameCharacter.create('二人目', 1, '');
    second.owner = 'me';
    TestBed.inject(ActiveCharacterService).select(second.identifier);
    fixture.detectChanges();

    expect(slots()[1].dataset.filled).toBe('true');
  });

  it('runs what a slot holds when it is pressed', () => {
    const character = ownedCharacter('術者');
    fillSlot(character, 1, 'dice-roll');
    fixture.detectChanges();
    const run = vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: true });

    slots()[1].click();

    expect(run).toHaveBeenCalledOnce();
    expect(run.mock.calls[0][1]).toBe(character);
  });

  it('says nothing to the room when a slot cannot run, and marks the slot instead', () => {
    const character = ownedCharacter('術者');
    fillSlot(character, 1, 'dice-roll');
    fixture.detectChanges();
    vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: false, reason: 'notFound' });

    slots()[1].click();
    fixture.detectChanges();

    expect(slots()[1].className).toContain('animate-hit-flash');
  });

  it('runs a slot that names nobody as whoever the chat speaks as', () => {
    const speaking = GameCharacter.create('発言者', 1, '');
    TestBed.inject(ChatSpeakerService).set(speaking.identifier);
    const draft = emptyHotbarSlotDraft('chat');
    draft.value = '2d6';
    ownHotbar().put(preference.page(), 9, draft);
    fixture.detectChanges();
    const run = vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: true });

    slots()[9].click();

    expect(run.mock.calls[0][1]).toBe(speaking);
  });

  it('does not run a slot that names nobody while the chat speaks as no piece', () => {
    TestBed.inject(ChatSpeakerService).set(PeerCursor.myCursor.identifier);
    const draft = emptyHotbarSlotDraft('chat');
    draft.value = '2d6';
    ownHotbar().put(preference.page(), 9, draft);
    fixture.detectChanges();
    const run = vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: true });

    slots()[9].click();
    fixture.detectChanges();

    expect(run).not.toHaveBeenCalled();
    expect(slots()[9].className).toContain('animate-hit-flash');
  });

  it('runs a slot that names nobody as no piece the chat speaks as that the room keeps the reader from', () => {
    sitAsPlayerInRoom('me');
    const theirs = pieceHeldBy('someone');
    TestBed.inject(ChatSpeakerService).set(theirs.identifier);
    const draft = emptyHotbarSlotDraft('chat');
    draft.value = '2d6';
    ownHotbar().put(preference.page(), 9, draft);
    keepPlayersToOwnPieces(true);
    try {
      fixture.detectChanges();
      const run = vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: true });

      slots()[9].click();

      expect(run).not.toHaveBeenCalled();
    } finally {
      keepPlayersToOwnPieces(false);
      theirs.destroy();
    }
  });

  it('opens the editor when an empty slot is pressed', async () => {
    ownedCharacter('術者');
    fixture.detectChanges();
    const open = vi.spyOn(TestBed.inject(PanelService), 'open').mockReturnValue({ setFrom: vi.fn() } as never);

    slots()[4].click();

    await vi.waitFor(() => expect(open).toHaveBeenCalled());
  });

  it('trades two slots when one is dragged onto the other', () => {
    const character = ownedCharacter('術者');
    fillSlot(character, 0, '一つ目');
    fillSlot(character, 3, '四つ目');
    fixture.detectChanges();

    dragSlot(0, 3);

    expect(ownHotbar().slotAt(preference.page(), 3)?.argument).toBe('一つ目');
    expect(ownHotbar().slotAt(preference.page(), 0)?.argument).toBe('四つ目');
  });

  it('leaves a slot where it is when the press hardly moves, and fires it instead', () => {
    const character = ownedCharacter('術者');
    fillSlot(character, 0, 'dice-roll');
    fixture.detectChanges();
    const run = vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: true });

    slots()[0].dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 10, clientY: 10 }));
    slots()[0].dispatchEvent(new PointerEvent('pointermove', { clientX: 12, clientY: 11 }));
    slots()[0].dispatchEvent(new PointerEvent('pointerup', { clientX: 12, clientY: 11 }));
    slots()[0].click();

    expect(run).toHaveBeenCalled();
    expect(ownHotbar().slotAt(preference.page(), 0)?.argument).toBe('dice-roll');
  });

  it('opens the editor on an empty slot even after a drag was let go of outside the bar', async () => {
    const character = ownedCharacter('術者');
    fillSlot(character, 0, 'dice-roll');
    fixture.detectChanges();
    vi.spyOn(document, 'elementFromPoint').mockReturnValue(null);
    slots()[0].dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 0, clientY: 0 }));
    slots()[0].dispatchEvent(new PointerEvent('pointermove', { clientX: 90, clientY: 0 }));
    slots()[0].dispatchEvent(new PointerEvent('pointerup', { clientX: 90, clientY: 0 }));
    const open = vi.spyOn(TestBed.inject(PanelService), 'open').mockReturnValue({ setFrom: vi.fn() } as never);

    slots()[4].dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 0, clientY: 0 }));
    slots()[4].click();

    await vi.waitFor(() => expect(open).toHaveBeenCalled());
  });

  it('lets a slot go when the browser takes the gesture away', () => {
    const character = ownedCharacter('術者');
    fillSlot(character, 0, 'dice-roll');
    fixture.detectChanges();

    slots()[0].dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 0, clientY: 0 }));
    slots()[0].dispatchEvent(new PointerEvent('pointermove', { clientX: 90, clientY: 0 }));
    slots()[0].dispatchEvent(new PointerEvent('pointercancel'));
    fixture.detectChanges();

    expect(slots()[0].className).not.toContain('opacity-50');
    const run = vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: true });
    slots()[0].dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 0, clientY: 0 }));
    slots()[0].click();
    expect(run).toHaveBeenCalled();
  });

  it('opens the editor on the slot pressed and the page showing, with what the slot holds', async () => {
    ownedCharacter('術者');
    preference.gotoPage(1);
    fixture.detectChanges();
    const editor = { setFrom: vi.fn() };
    vi.spyOn(TestBed.inject(PanelService), 'open').mockReturnValue(editor as never);

    slots()[4].click();

    await vi.waitFor(() => expect(editor.setFrom).toHaveBeenCalled());
    expect(editor.setFrom).toHaveBeenCalledWith({ page: 1, slotIndex: 4 }, emptyHotbarSlotDraft());
  });

  it('opens the editor beside the slot it was opened for', async () => {
    ownedCharacter('術者');
    fixture.detectChanges();
    const slot = slots()[4];
    vi.spyOn(slot, 'getBoundingClientRect').mockReturnValue({
      left: 600,
      top: 700,
      right: 644,
      bottom: 744,
    } as DOMRect);
    const open = vi.spyOn(TestBed.inject(PanelService), 'open').mockReturnValue({ setFrom: vi.fn() } as never);

    slot.click();

    await vi.waitFor(() => expect(open).toHaveBeenCalled());
    expect(open.mock.calls[0][1]).toMatchObject({ left: 432, top: 172 });
  });

  it('empties a slot on a held press, and keeps it for bringing back', () => {
    const character = ownedCharacter('術者');
    fillSlot(character, 3, 'dice-roll');
    fixture.detectChanges();

    slots()[3].dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    fixture.detectChanges();

    expect(ownHotbar().slotAt(preference.page(), 3)).toBeNull();
    expect(TestBed.inject(HotbarService).lastRemoved()?.draft.value).toBe('dice-roll');
  });

  it('opens a menu of its own on a slot', () => {
    const character = ownedCharacter('術者');
    fillSlot(character, 0, 'dice-roll');
    fixture.detectChanges();
    const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });

    slots()[0].dispatchEvent(menu);

    expect(open).toHaveBeenCalled();
    expect(menu.defaultPrevented).toBe(true);
  });

  describe('the number keys', () => {
    function press(code: string, init: KeyboardEventInit = {}): KeyboardEvent {
      const event = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...init });
      document.dispatchEvent(event);
      fixture.detectChanges();
      return event;
    }

    it('fires the slot the number sits over', () => {
      const character = ownedCharacter('術者');
      fillSlot(character, 2, 'dice-roll');
      fixture.detectChanges();
      const run = vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: true });

      const event = press('Digit3');

      expect(run).toHaveBeenCalledOnce();
      expect(event.defaultPrevented).toBe(true);
    });

    it('turns the page when shift is held', () => {
      press('Digit3', { shiftKey: true });

      expect(preference.page()).toBe(2);
    });

    it('says nothing about an empty slot', () => {
      ownedCharacter('術者');
      fixture.detectChanges();
      const run = vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: true });

      press('Digit4');

      expect(run).not.toHaveBeenCalled();
    });

    it('keeps out of the way of someone typing', () => {
      const character = ownedCharacter('術者');
      fillSlot(character, 0, 'dice-roll');
      fixture.detectChanges();
      const run = vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: true });
      const input = document.createElement('input');
      document.body.appendChild(input);

      const event = new KeyboardEvent('keydown', { code: 'Digit1', bubbles: true, cancelable: true });
      input.dispatchEvent(event);
      fixture.detectChanges();
      input.remove();

      expect(run).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    });

    it('does nothing at all while the bar is put away', () => {
      const character = ownedCharacter('術者');
      fillSlot(character, 0, 'dice-roll');
      widgets.hotbar.set(false);
      fixture.detectChanges();
      const run = vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: true });

      press('Digit1');

      expect(run).not.toHaveBeenCalled();
    });
  });

  it('carries the bar out to a file from a button of its own', () => {
    const save = vi.spyOn(TestBed.inject(SaveDataService), 'saveGameObjectAsync').mockResolvedValue(undefined);

    root().querySelector<HTMLButtonElement>('[data-testid="hotbar-save"]')!.click();

    expect(save.mock.calls[0][0]).toBeInstanceOf(HotbarSet);
  });

  it('says why a slot would not run, where the keys are otherwise explained', () => {
    const character = ownedCharacter('術者');
    fillSlot(character, 1, 'dice-roll');
    fixture.detectChanges();
    vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: false, reason: 'noTab' });

    slots()[1].click();
    fixture.detectChanges();

    expect(root().querySelector('[data-testid="hotbar-reason"]')?.textContent?.trim()).toBe('チャットタブがありません');
    expect(root().querySelector('[data-testid="hotbar-hint"]')).toBeNull();
  });

  it('says nothing of why a slot would not run once another page is turned to', () => {
    fillSlot(ownedCharacter('術者'), 1, 'dice-roll');
    fixture.detectChanges();
    vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: false, reason: 'noTab' });
    slots()[1].click();
    fixture.detectChanges();

    preference.gotoPage(2);
    fixture.detectChanges();

    expect(root().querySelector('[data-testid="hotbar-reason"]')).toBeNull();
  });

  it('lights a slot that has run, whether pressed or run by its key', () => {
    fillSlot(ownedCharacter('術者'), 0, 'dice-roll');
    fixture.detectChanges();
    vi.spyOn(TestBed.inject(HotbarRunnerService), 'run').mockReturnValue({ ok: true });

    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1' }));
    fixture.detectChanges();

    expect(slots()[0].classList).toContain('ring-2');
    expect(slots()[1].classList).not.toContain('ring-2');
  });

  it('turns the pages with the wheel over it, but where the edge it is docked at is scrolled by it', () => {
    const wheel = (cancelled = false) => {
      const event = new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true });
      if (cancelled) event.preventDefault();
      bar()!.dispatchEvent(event);
      return event;
    };

    expect(wheel().defaultPrevented).toBe(true);
    expect(preference.page()).toBe(1);
    wheel(true);
    expect(preference.page()).toBe(1);
  });

  describe('something carried to it', () => {
    const slotOf = (page: number, slotIndex: number) => ownHotbar().slotAt(page, slotIndex)?.argument;
    const ghost = () => root().querySelector('[data-testid="hotbar-ghost"]');
    const pageButton = (page: number) =>
      root().querySelector<HTMLElement>(`[data-testid="hotbar-page"][data-page="${page}"]`)!;
    const line = () => {
      const draft = emptyHotbarSlotDraft('chat');
      draft.value = '2d6+7 命中';
      return { draft, name: '命中', picture: '' };
    };
    let under: MockInstance<Document['elementFromPoint']>;

    beforeEach(() => {
      vi.useFakeTimers();
      under = vi.spyOn(document, 'elementFromPoint').mockReturnValue(null);
    });

    afterEach(() => vi.useRealTimers());

    it('is drawn under the pointer, marks the slot it would land in, and is put there', () => {
      const carry = TestBed.inject(HotbarCarryService);
      carry.begin(line(), 5, 5);
      fixture.detectChanges();
      expect(ghost()?.textContent).toContain('命中');
      expect(slots()[3].classList).not.toContain('ring-2');

      under.mockReturnValue(slots()[3]);
      carry.move(50, 5);
      fixture.detectChanges();
      expect(slots()[3].classList).toContain('ring-2');

      expect(carry.drop(50, 5)).toBe(true);
      fixture.detectChanges();
      expect(slotOf(0, 3)).toBe('2d6+7 命中');
      expect(ghost()).toBeNull();
    });

    it('takes the place of what stood there, which may be brought back', () => {
      fillSlot(ownedCharacter('術者'), 3, 'dice-roll');
      fixture.detectChanges();
      under.mockReturnValue(slots()[3]);
      const carry = TestBed.inject(HotbarCarryService);

      carry.begin(line(), 0, 0);
      carry.drop(0, 0);

      expect(slotOf(0, 3)).toBe('2d6+7 命中');
      expect(TestBed.inject(HotbarService).lastRemoved()?.draft.value).toBe('dice-roll');
    });

    it('lands nowhere let go of off the slots', () => {
      const carry = TestBed.inject(HotbarCarryService);
      carry.begin(line(), 0, 0);
      expect(carry.drop(0, 0)).toBe(false);
      expect(ownHotbar().slots).toEqual([]);
    });

    it('turns to a page whose number it rests on, for a slot to be moved from one page to another', () => {
      fillSlot(ownedCharacter('術者'), 0, 'dice-roll');
      fixture.detectChanges();
      const slot = slots()[0];
      slot.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 0, clientY: 0 }));
      under.mockReturnValue(pageButton(2));
      slot.dispatchEvent(new PointerEvent('pointermove', { clientX: 60, clientY: 0 }));
      vi.advanceTimersByTime(300);
      expect(preference.page()).toBe(0);
      vi.advanceTimersByTime(300);
      fixture.detectChanges();
      expect(preference.page()).toBe(2);

      under.mockReturnValue(slots()[0]);
      slots()[0].dispatchEvent(new PointerEvent('pointermove', { clientX: 80, clientY: 0 }));
      slots()[0].dispatchEvent(new PointerEvent('pointerup', { clientX: 80, clientY: 0 }));

      expect(slotOf(0, 0)).toBeUndefined();
      expect(slotOf(2, 0)).toBe('dice-roll');
    });

    it('leaves the page as it is where the pointer only passes over a number', () => {
      const carry = TestBed.inject(HotbarCarryService);
      under.mockReturnValue(pageButton(2));
      carry.begin(line(), 0, 0);
      vi.advanceTimersByTime(200);
      under.mockReturnValue(null);
      carry.move(9, 9);
      vi.advanceTimersByTime(1000);

      expect(preference.page()).toBe(0);
    });
  });

  it('draws its slots as cards in a band, with its buttons and its pages in its head', () => {
    fillSlot(ownedCharacter('術者'), 0, 'dice-roll');
    fixture.detectChanges();
    const dock = fixture.debugElement.query(By.directive(ToolDockDirective)).injector.get(ToolDockDirective);
    expect(root().querySelector('hotbar-band')).toBeNull();

    dock.docking.set({ spot: { side: 'bottom', order: 0 }, before: { left: 0, top: 0, width: 600, height: 80 } });
    fixture.detectChanges();
    TestBed.tick();

    expect(root().querySelector('hotbar-band')).not.toBeNull();
    expect(slots()).toHaveLength(HOTBAR_SLOTS_PER_PAGE);
    expect(root().querySelector('[data-testid="hotbar-hint"]')).toBeNull();
    const head = root().querySelector('docked-tool-head')!;
    expect(head.querySelectorAll('[data-testid="hotbar-page"]')).toHaveLength(HOTBAR_PAGES);
    head.querySelector<HTMLButtonElement>('[aria-label="位置を固定"]')!.click();
    expect(preference.locked()).toBe(true);
  });

  it('turns to another page and shows the slots that live there', () => {
    const character = ownedCharacter('術者');
    fillSlot(character, 0, 'on the first page');
    preference.gotoPage(1);
    fixture.detectChanges();

    expect(slots()[0].dataset.filled).toBe('false');

    const pips = [...root().querySelectorAll<HTMLButtonElement>('[data-testid="hotbar-page"]')];
    pips[0].click();
    fixture.detectChanges();

    expect(slots()[0].dataset.filled).toBe('true');
  });

  it('draws a slot registered while it is locked', async () => {
    const character = ownedCharacter('術者');
    preference.setLocked(true);
    fixture.detectChanges();

    fillSlot(character, 4, 'dice-roll');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(slots()[4].dataset.filled).toBe('true');
  });

  it('shows what the number keys do, in a word', () => {
    expect(root().querySelector('[data-testid="hotbar-hint"]')?.textContent?.trim().length).toBeGreaterThan(0);
  });

  it('holds still once it is locked, and moves again when it is not', () => {
    const held = root().querySelector<HTMLButtonElement>('[data-testid="hotbar-lock"]')!;

    held.click();
    fixture.detectChanges();
    expect(preference.locked()).toBe(true);

    held.click();
    fixture.detectChanges();
    expect(preference.locked()).toBe(false);
  });

  it('lifts the menu it opens above itself while it is pinned', async () => {
    const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);

    bar()!.dispatchEvent(new MouseEvent('contextmenu'));
    await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(open.mock.calls[0][3]).toBeUndefined();

    preference.setPinned(true);
    fixture.detectChanges();
    bar()!.dispatchEvent(new MouseEvent('contextmenu'));

    await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(2));
    expect(open.mock.calls[1][3]).toEqual({ layer: Z_CONTEXT_MENU_PINNED });
  });

  it('is stacked with the panels while it is not pinned, and rises above everything, out of the stack, while it is', () => {
    expect(bar()!.hasAttribute('data-window-stack')).toBe(true);

    preference.setPinned(true);
    fixture.detectChanges();

    expect(bar()!.hasAttribute('data-window-stack')).toBe(false);
    expect(Number(bar()!.style.zIndex)).toBeGreaterThan(1899999);
  });

  it('comes back in front of the panels once it is no longer pinned', async () => {
    const panel = document.createElement('div');
    panel.setAttribute('data-window-stack', '');
    panel.style.zIndex = '5';
    document.body.append(panel);
    preference.setPinned(true);
    fixture.detectChanges();
    await fixture.whenStable();

    preference.setPinned(false);
    fixture.detectChanges();
    await fixture.whenStable();

    expect([panel.style.zIndex, bar()!.style.zIndex]).toEqual(['1', '2']);
    panel.remove();
  });

  it('opens the editor in front of the stack it shares with the bar, or on the shelf just above the bar pinned', async () => {
    ownedCharacter('術者');
    fixture.detectChanges();
    const open = vi.spyOn(TestBed.inject(PanelService), 'open').mockReturnValue({ setFrom: vi.fn() } as never);

    slots()[4].click();
    await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect((open.mock.calls[0][1] as { layer?: number }).layer).toBeUndefined();

    preference.setPinned(true);
    fixture.detectChanges();
    slots()[5].click();

    await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(2));
    expect((open.mock.calls[1][1] as { layer: number }).layer).toBeGreaterThan(1899999);
  });

  it('is not shown to someone who is only watching', () => {
    PeerCursor.myCursor.role = PeerRole.Guest;
    fixture.detectChanges();

    expect(bar()).toBeNull();
  });
});
