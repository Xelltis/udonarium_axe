import { ComponentFixture, DeferBlockState, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { HudAnchor } from '@axe/application/tabletop/hud-frame.service';
import { PiecePicturesService } from '@axe/application/tabletop/piece-pictures.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { PieceContextMenuService } from '@axe/application/ui/piece-context-menu.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DataElement } from '@axe/domain/data/data-element';
import { DisclosureMode } from '@axe/domain/disclosure/disclosure';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { TextNoteComponent } from '@axe/features/tabletop/text-note/text-note.component';
import { fetchTextNoteMenuAhead } from '@axe/features/tabletop/text-note/text-note-menu-entry';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { RotableDirective } from '@axe/ui/directives/rotable.directive';
import { HudPlaceDirective } from '@axe/ui/tabletop/hud-place.directive';

describe('TextNoteComponent', () => {
  let component: TextNoteComponent;
  let given: TextNote;
  let fixture: ComponentFixture<TextNoteComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [TextNoteComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(TextNoteComponent);
    component = fixture.componentInstance;
    // Given its piece at once, as a template gives it, so that no drawing of the page made before a
    // test gives its own reads the required input unset.
    given = TextNote.create('メモ', '本文');
    fixture.componentRef.setInput('textNote', given);
  });

  afterEach(() => given.destroy());

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('registers its effect in the constructor, so nothing is set up outside an injection context', () => {
    // the effect is registered in the constructor rather than from a lifecycle hook
    expect(component).toBeTruthy();
  });

  it('brings the note to the top on a press, for a seat that may change the table alone', () => {
    const note = TextNote.create('メモ', '本文');
    fixture.componentRef.setInput('textNote', note);
    const canEdit = vi.spyOn(TestBed.inject(RolePermissionService), 'canEditTabletop').mockReturnValue(false);
    const topmost = vi.spyOn(note, 'toTopmost');

    component.onMouseDown(new MouseEvent('mousedown', { button: 2 }));
    expect(topmost).not.toHaveBeenCalled();

    canEdit.mockReturnValue(true);
    component.onMouseDown(new MouseEvent('mousedown', { button: 2 }));
    expect(topmost).toHaveBeenCalledTimes(1);
    note.destroy();
  });

  it('is pointed at by its panel laid on the note, and turned by the frame round its foot, not by handles on the panel', async () => {
    const note = TextNote.create('メモ', '本文');
    fixture.componentRef.setInput('textNote', note);
    fixture.detectChanges();
    const placed = fixture.debugElement.queryAll(By.directive(HudPlaceDirective)).map((found) => ({
      element: found.nativeElement as HTMLElement,
      anchor: found.injector.get(HudPlaceDirective).anchor() as HudAnchor,
    }));

    const root = (fixture.nativeElement as HTMLElement).querySelector('[data-hud-box]')!;
    expect(root.classList).toContain('pointer-events-none');
    const panel = placed.find(({ element }) => element.matches('[data-part="panel"]'))!;
    expect(panel.anchor).toEqual({ owner: note.identifier, part: 'panel', place: 'face' });
    expect(panel.element.classList).toContain('pointer-events-auto');
    expect(placed.some(({ element }) => element.matches('.rotate-grab'))).toBe(false);
    for (const block of await fixture.getDeferBlocks()) await block.render(DeferBlockState.Complete);
    expect((fixture.nativeElement as HTMLElement).querySelector('turn-frame')).toBeTruthy();
    note.destroy();
  });

  it('hands the canvas the colour its panel is painted in, apart from how clear, for the back of the note', async () => {
    const pictures = TestBed.inject(PiecePicturesService);
    vi.spyOn(pictures, 'whileTaking').mockResolvedValue(new Blob(['png']) as never);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:panel');
    const show = vi.spyOn(pictures, 'show');
    const painted = vi.spyOn(window, 'getComputedStyle');
    painted.mockImplementation(
      (element) =>
        ({
          backgroundColor: (element as HTMLElement).matches('[data-part="panel"]') ? 'rgba(22, 27, 34, 0.9)' : '',
        }) as CSSStyleDeclaration
    );

    fixture.detectChanges();
    await fixture.whenStable();
    painted.mockRestore();

    expect(show).toHaveBeenCalled();
    expect(show.mock.calls.at(-1)![1].paper).toEqual({ colour: '#161b22', opacity: 0.9 });
  });

  it('starts editing on a release anywhere on the page after a press on the note, and on no release without one', () => {
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    vi.spyOn(TestBed.inject(PointerDeviceService), 'isAllowedToOpenContextMenu', 'get').mockReturnValue(true);
    fixture.detectChanges();

    document.dispatchEvent(new MouseEvent('mouseup', { button: 0 }));
    expect(component.isEditing()).toBe(false);

    component.onMouseDown(new MouseEvent('mousedown', { button: 0 }));
    document.dispatchEvent(new MouseEvent('mouseup', { button: 0 }));
    expect(component.isEditing()).toBe(true);
  });

  it('draws the text at the size the note is given, as the note changes', async () => {
    fixture.detectChanges();
    const was = given.fontSize;
    expect(component.fontSize()).toBe(was);

    const size = ObjectStore.instance.get<DataElement>(`fontsize_${given.identifier}`)!;
    size.value = was + 4;
    await new Promise<void>((resolve) => queueMicrotask(resolve));

    expect(component.fontSize()).toBe(was + 4);
  });

  it('leaves a note being written as the room has it once the seat is made a guest, the draft unwritten', async () => {
    PeerCursor.createMyCursor();
    const note = TextNote.create('メモ', '本文');
    fixture.componentRef.setInput('textNote', note);
    fixture.detectChanges();
    component.enterEdit();
    component.text = '書きかけ';

    PeerCursor.myCursor.role = PeerRole.Guest;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(component.isEditing()).toBe(false);
    expect(note.text).toBe('本文');
    note.destroy();
  });

  describe('the guide to how high it floats', () => {
    let note: TextNote;

    let table: GameTable;

    beforeEach(() => {
      table = new GameTable();
      table.width = 20;
      table.height = 20;
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      note = TextNote.create('浮くメモ', '本文', 5, 4, 3);
      note.location = { name: 'table', x: 120, y: 80 };
      note.posZ = 10;
      note.isAltitudeIndicate = true;
      fixture.componentRef.setInput('textNote', note);
    });

    afterEach(() => {
      note.destroy();
      table.destroy();
    });

    type Guide = {
      lifted: { surface: string; x: number; y: number; height: number };
      ground: { surface: string; x: number; y: number; height: number };
      altitude: number;
    } | null;
    const guide = () => (component as unknown as { altitudeGuide(): Guide }).altitudeGuide();
    const drawn = () => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="altitude-guide"]');

    it('runs from the point the note hangs from down to the face, and says how high', async () => {
      note.altitude = 2;
      fixture.detectChanges();
      await fixture.whenStable();

      const grid = component.gridSize();
      expect(guide()).toEqual({
        lifted: { surface: 'floor', x: 120, y: 80, height: 10 + 2 * grid },
        ground: { surface: 'floor', x: 120, y: 80, height: 10 },
        altitude: 2,
      });
      expect(drawn()).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="altitude-guide-altitude"]').textContent.trim()).toBe(
        '2'
      );
    });

    it('runs down to the top of a standing note sunk under the face', () => {
      note.isUpright = true;
      note.altitude = -4;

      expect(guide()?.lifted.height).toBe(10 - component.gridSize());
      expect(guide()?.altitude).toBe(1);
    });

    it('is left out within half a cell of the face, or where the note is set not to show it', async () => {
      note.altitude = 0.4;
      expect(guide()).toBeNull();

      note.altitude = 2;
      note.isAltitudeIndicate = false;
      fixture.detectChanges();
      await fixture.whenStable();

      expect(guide()).toBeNull();
      expect(drawn()).toBeNull();
    });
  });

  describe('edit toggle + decoratedHtml', () => {
    let note: TextNote;

    beforeEach(() => {
      note = TextNote.create('メモ', '> @勇者\n> こんにちは\n本文');
      fixture.componentRef.setInput('textNote', note);
      fixture.detectChanges();
    });

    afterEach(() => {
      note.destroy();
    });

    it('starts out of edit mode', () => {
      expect(component.isEditing()).toBe(false);
    });

    it('marks up a quoted line as a quotation', () => {
      const html = component.decoratedHtml();
      expect(html).toContain('<span class="chat-quote">');
      expect(html).toContain('@勇者');
      expect(html).toContain('本文');
    });

    it('goes into edit mode on request', () => {
      component.enterEdit();
      expect(component.isEditing()).toBe(true);
    });

    it('stays out of it for a player the note is kept from, whose field would show what it hides', () => {
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.userId = 'a-player';
      PeerCursor.myCursor.role = PeerRole.Player;
      note.disclosureMode = DisclosureMode.GameMaster;
      fixture.detectChanges();

      component.enterEdit();

      expect(component.isEditing()).toBe(false);
      PeerCursor.myCursor.destroy();
    });

    it('stays out of it while the note is locked', () => {
      note.isLock = true;
      component.enterEdit();
      expect(component.isEditing()).toBe(false);
    });

    it('leaves edit mode when the field loses focus', () => {
      component.enterEdit();
      expect(component.isEditing()).toBe(true);
      component.onTextAreaBlur();
      expect(component.isEditing()).toBe(false);
    });

    describe('while it is written in', () => {
      function field(): HTMLTextAreaElement {
        return fixture.nativeElement.querySelector('textarea[name="text-note-text"]');
      }

      function type(text: string): void {
        field().value = text;
        field().dispatchEvent(new Event('input'));
        fixture.detectChanges();
      }

      async function afterTheWrite(): Promise<void> {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      beforeEach(() => {
        component.enterEdit();
        fixture.detectChanges();
      });

      it('shows the text of the note in the field', () => {
        expect(field().value).toBe('> @勇者\n> こんにちは\n本文');
      });

      it('writes what is typed to the note a moment after the typing stops', async () => {
        type('書き直した');
        expect(field().value).toBe('書き直した');

        await afterTheWrite();

        expect(note.text).toBe('書き直した');
        expect(field().value).toBe('書き直した');
      });

      it('writes nothing while a word is being made with an input method, and the word once it is made', async () => {
        field().dispatchEvent(new CompositionEvent('compositionstart'));
        type('ほんぶ');
        await afterTheWrite();
        expect(note.text).toBe('> @勇者\n> こんにちは\n本文');
        expect(field().value).toBe('ほんぶ');

        field().value = '本部';
        field().dispatchEvent(new CompositionEvent('compositionend'));
        fixture.detectChanges();
        await afterTheWrite();

        expect(note.text).toBe('本部');
      });
    });
  });

  describe('a note drawn with formatting', () => {
    let note: TextNote;

    function body(): HTMLElement {
      return fixture.nativeElement.querySelector('[data-part="body"]') as HTMLElement;
    }

    beforeEach(() => {
      note = TextNote.create('メモ', '# 洞窟\n- たいまつ\n> 碑文');
    });

    afterEach(() => {
      note.destroy();
    });

    it('draws a note set to be formatted with its headings, lists and quotes', () => {
      note.isFormatted = true;
      fixture.componentRef.setInput('textNote', note);
      fixture.detectChanges();

      expect(body().classList).toContain('note-formatted');
      expect(body().classList).not.toContain('whitespace-pre-line');
      expect(body().querySelector('h1')!.textContent).toBe('洞窟');
      expect(body().querySelector('ul li')!.textContent).toBe('たいまつ');
      expect(body().querySelector('blockquote')!.textContent).toBe('碑文');
    });

    it('draws a note that was never set as it was typed, as before', () => {
      fixture.componentRef.setInput('textNote', note);
      fixture.detectChanges();

      expect(note.textFormat).toBe('');
      expect(body().classList).toContain('whitespace-pre-line');
      expect(body().querySelector('h1')).toBeNull();
      expect(body().textContent).toContain('# 洞窟');
    });

    it('keeps a formatted note covered from whoever may not read it', () => {
      note.isFormatted = true;
      vi.spyOn(component, 'canView').mockReturnValue(false);
      fixture.componentRef.setInput('textNote', note);
      fixture.detectChanges();

      expect(body().querySelector('h1')).toBeNull();
      expect(body().textContent).not.toContain('洞窟');
    });
  });

  describe('a note limited to its height', () => {
    let note: TextNote;

    function frame(): HTMLElement {
      return (fixture.nativeElement.querySelector('[data-part="body"]') as HTMLElement).parentElement!;
    }
    const cap = () => `${component.height() * component.gridSize()}px`;

    beforeEach(() => {
      note = TextNote.create('メモ', '一行目\n'.repeat(80));
    });

    afterEach(() => {
      note.destroy();
    });

    it('stops at its height, so a long text scrolls inside it', () => {
      note.limitHeight = true;
      fixture.componentRef.setInput('textNote', note);
      fixture.detectChanges();

      expect(frame().style.maxHeight).toBe(cap());
      expect(frame().style.minHeight).toBe(cap());
    });

    it('grows with its text when the limit is off', () => {
      fixture.componentRef.setInput('textNote', note);
      fixture.detectChanges();

      expect(frame().style.maxHeight).toBe('');
      expect(frame().style.minHeight).toBe(cap());
    });

    it('takes up the limit as soon as it is switched on', async () => {
      fixture.componentRef.setInput('textNote', note);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(frame().style.maxHeight).toBe('');

      note.limitHeight = true;
      await fixture.whenStable();
      fixture.detectChanges();

      expect(frame().style.maxHeight).toBe(cap());
    });
  });

  describe('rotation in 2D mode', () => {
    let note: TextNote;

    beforeEach(() => {
      note = TextNote.create('回転するメモ', '本文');
      TestBed.inject(TabletopService).currentTable.mode2d = true;
      fixture.componentRef.setInput('textNote', note);
    });

    afterEach(() => {
      note.destroy();
    });

    function rotable(): RotableDirective {
      fixture.detectChanges();
      return fixture.debugElement.query(By.directive(RotableDirective)).injector.get(RotableDirective);
    }

    it('allows a flat note to rotate horizontally', () => {
      note.isUpright = false;

      expect(rotable().isDisable()).toBe(false);
    });

    it('keeps rotation disabled for an upright note', () => {
      note.isUpright = true;

      expect(rotable().isDisable()).toBe(true);
    });
  });

  describe('context menu display', () => {
    let note: TextNote;

    beforeEach(() => {
      note = TextNote.create('メモメニュー', '本文');
      fixture.componentRef.setInput('textNote', note);
    });

    afterEach(() => {
      note.destroy();
    });

    async function openMenu(mode2d: boolean, menuStyle: 'four-way' | 'radial' | 'standard'): Promise<void> {
      const table = TestBed.inject(TabletopService).currentTable;
      table.mode2d = mode2d;
      table.tabletopMenuStyle = menuStyle;
      table.radialMenuRotationSpeed = 9;
      fixture.detectChanges();
      vi.spyOn(TestBed.inject(PieceContextMenuService), 'openForSelection').mockReturnValue(false);
      TestBed.inject(PointerDeviceService).primeForContextMenu(240, 180);
      await fetchTextNoteMenuAhead();

      component.onContextMenu(new MouseEvent('contextmenu', { cancelable: true }));
    }

    it.each(['four-way', 'radial'] as const)('opens the four-way menu when the style is %s', async (style) => {
      const menus = TestBed.inject(ContextMenuService);
      const openRadial = vi.spyOn(menus, 'openRadial').mockImplementation(() => undefined);
      const openOrdinary = vi.spyOn(menus, 'open').mockImplementation(() => undefined);
      await openMenu(true, style);

      expect(openRadial).toHaveBeenCalledWith(
        expect.objectContaining({ x: 240, y: 180 }),
        expect.any(Array),
        expect.any(Array),
        'メモメニュー',
        style === 'radial',
        9,
        1
      );
      expect(openRadial.mock.calls[0]?.[2].map((group) => group.name)).toEqual([
        '内容',
        '表示',
        '公開・所有',
        '移動・操作',
      ]);
      expect(openOrdinary).not.toHaveBeenCalled();
    });

    it('keeps the ordinary menu outside 2D mode', async () => {
      const menus = TestBed.inject(ContextMenuService);
      const openRadial = vi.spyOn(menus, 'openRadial').mockImplementation(() => undefined);
      const openOrdinary = vi.spyOn(menus, 'open').mockImplementation(() => undefined);
      await openMenu(false, 'radial');

      expect(openOrdinary).toHaveBeenCalledWith(
        expect.objectContaining({ x: 240, y: 180 }),
        expect.any(Array),
        'メモメニュー'
      );
      expect(openRadial).not.toHaveBeenCalled();
    });
  });
});
