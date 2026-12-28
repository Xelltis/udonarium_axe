import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import {
  PIECE_QUICK_ACTIONS,
  PieceQuickAction,
  PieceQuickActionsPort,
  PieceQuickActionsService,
} from '@axe/application/tabletop/piece-quick-actions.service';
import { PieceOverlayPreferenceService } from '@axe/application/ui/piece-overlay-preference.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { handLocationOf } from '@axe/domain/card/hand-location';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Coin } from '@axe/domain/coin/coin';
import {
  DataElement,
  DataElementAttribute,
  DataElementFieldType,
  DataElementRole,
  DataElementType,
  DataElementViewMode,
} from '@axe/domain/data/data-element';
import { MarkDown } from '@axe/domain/data/mark-down';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { OverviewPanelComponent } from '@axe/features/inventory/overview-panel/overview-panel.component';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { CardFacePreviewComponent } from '@axe/ui/components/card-face-preview/card-face-preview.component';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';

describe('OverviewPanelComponent', () => {
  let component: OverviewPanelComponent;
  let fixture: ComponentFixture<OverviewPanelComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [OverviewPanelComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(OverviewPanelComponent);
    component = fixture.componentInstance;
  });

  /** Has the inventory, which the panel reads its rows from, offer these rows for any piece. */
  function spyOnInventoryTags(tags: (DataElement | null)[] = []) {
    const inventory = TestBed.inject(GameObjectInventoryService).tableInventory;
    return vi.spyOn(inventory, 'dataElementsOf').mockReturnValue(tags);
  }

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('hides the face of a die kept back while its detail is open', async () => {
    const die = DiceSymbol.create('D6', 0, 1);
    component.tabletopObject = die;
    fixture.detectChanges();
    await fixture.whenStable();
    const read = () => (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ') ?? '';
    expect(read()).toContain(`D6: ${die.face}`);

    die.owner = 'somebody-else';
    await Promise.resolve();
    await fixture.whenStable();

    expect(read()).not.toContain(`D6: ${die.face}`);
    die.destroy();
  });

  describe('what of a card or a die it shows a seat', () => {
    const read = () => (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ') ?? '';

    beforeEach(() => {
      beMyself('me');
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.userId = 'me';
      PeerCursor.myCursor.role = PeerRole.Player;
    });

    afterEach(() => {
      PeerCursor.myCursor = null!;
    });

    it('keeps the front picture and the name of a card face down from a player and the game master alike, until the master asks', async () => {
      const card = Card.create('秘密の鍵', 'front.png', 'back.png');
      card.location.name = 'table';
      card.faceDown();
      const frontButton = () =>
        (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="overview-card-front"]');
      try {
        component.tabletopObject = card;
        fixture.detectChanges();
        await fixture.whenStable();
        expect(read()).not.toContain('秘密の鍵');
        expect(component.imageUrl()).toBe(card.backImage?.url ?? '');
        expect(component.overviewFace).toBeNull();
        expect(frontButton()).toBeNull();

        PeerCursor.myCursor.role = PeerRole.GameMaster;
        TestBed.inject(ObjectChangeService).notifyChanged(card.identifier);
        fixture.detectChanges();
        await fixture.whenStable();
        expect(read()).not.toContain('秘密の鍵');
        expect(component.imageUrl()).toBe(card.backImage?.url ?? '');
        expect(component.overviewFace).toBeNull();

        frontButton()!.click();
        fixture.detectChanges();
        await fixture.whenStable();
        expect(read()).toContain('秘密の鍵');
        expect(component.imageUrl()).toBe(card.frontImage?.url ?? '');
        expect(component.overviewFace).toEqual({ card, side: 'front' });
        expect(frontButton()!.getAttribute('aria-pressed')).toBe('true');

        frontButton()!.click();
        fixture.detectChanges();
        await fixture.whenStable();
        expect(read()).not.toContain('秘密の鍵');
        expect(component.imageUrl()).toBe(card.backImage?.url ?? '');
      } finally {
        card.destroy();
      }
    });

    it('shows the game master a card face up, or in its own hand, by its front, offering nothing more', async () => {
      const card = Card.create('表の札', 'front.png', 'back.png');
      card.location.name = 'table';
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      try {
        component.tabletopObject = card;
        fixture.detectChanges();
        await fixture.whenStable();
        expect(component.overviewFace).toEqual({ card, side: 'front' });
        expect(component.offersCardFront()).toBe(false);

        card.faceDown();
        card.location.name = handLocationOf('me');
        TestBed.inject(ObjectChangeService).notifyChanged(card.identifier);
        fixture.detectChanges();
        await fixture.whenStable();
        expect(component.overviewFace).toEqual({ card, side: 'front' });
        expect(read()).toContain('表の札');
        expect(component.offersCardFront()).toBe(false);
      } finally {
        card.destroy();
      }
    });

    it('enlarges the side the overview shows, the back of a card face down for the game master too', async () => {
      const front = ImageStorage.instance.add('card-enlarged-front.png');
      const back = ImageStorage.instance.add('card-enlarged-back.png');
      const card = Card.create('大きな札', front.identifier, back.identifier);
      card.location.name = 'table';
      card.faceDown();
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      const enlarged = () =>
        (fixture.nativeElement as HTMLElement).querySelector('[data-testid="enlarged-view"] img')?.getAttribute('src');
      try {
        component.tabletopObject = card;
        component.chanageImageView(true);
        fixture.detectChanges();
        await fixture.whenStable();
        expect(enlarged()).toBe(back.url);

        component.toggleCardFront();
        fixture.detectChanges();
        await fixture.whenStable();
        expect(enlarged()).toBe(front.url);
      } finally {
        card.destroy();
        ImageStorage.instance.delete(front.identifier);
        ImageStorage.instance.delete(back.identifier);
      }
    });

    it('shows a player and the game master alike the words on the back of a card face down, and the front without them once the master asks', async () => {
      const front = ImageStorage.instance.add('card-words-front.png');
      const back = ImageStorage.instance.add('card-words-back.png');
      const card = Card.create('鍵の札', front.identifier, back.identifier);
      card.location.name = 'table';
      card.backText = '罠';
      card.faceDown();
      const loadedPreview = async (): Promise<HTMLElement> => {
        TestBed.inject(ObjectChangeService).notifyChanged(card.identifier);
        fixture.detectChanges();
        await fixture.whenStable();
        const preview = fixture.debugElement.query(By.directive(CardFacePreviewComponent));
        (preview.componentInstance as unknown as { onImageLoad(image: HTMLImageElement): void }).onImageLoad({
          naturalWidth: 200,
          naturalHeight: 300,
        } as HTMLImageElement);
        fixture.detectChanges();
        expect((preview.nativeElement as HTMLElement).querySelector('card-face-text')).not.toBeNull();
        return preview.nativeElement;
      };
      try {
        component.tabletopObject = card;
        const player = await loadedPreview();
        expect(component.overviewFace).toEqual({ card, side: 'back' });
        expect(player.querySelector('img')?.getAttribute('src')).toBe(back.url);
        expect(player.textContent).toContain('罠');

        PeerCursor.myCursor.role = PeerRole.GameMaster;
        const laid = await loadedPreview();
        expect(component.overviewFace).toEqual({ card, side: 'back' });
        expect(laid.querySelector('img')?.getAttribute('src')).toBe(back.url);
        expect(laid.textContent).toContain('罠');

        component.toggleCardFront();
        const master = await loadedPreview();
        expect(component.overviewFace).toEqual({ card, side: 'front' });
        expect(master.querySelector('img')?.getAttribute('src')).toBe(front.url);
        expect(master.textContent).not.toContain('罠');
      } finally {
        card.destroy();
        ImageStorage.instance.delete(front.identifier);
        ImageStorage.instance.delete(back.identifier);
      }
    });

    it('keeps the name of a card inside a stack from a player, though it lies face up', async () => {
      const stack = CardStack.create('山札');
      const card = Card.create('切り札', 'front.png', 'back.png');
      stack.putOnBottom(card);
      try {
        component.tabletopObject = card;
        fixture.detectChanges();
        await fixture.whenStable();

        expect(card.isFront).toBe(true);
        expect(read()).not.toContain('切り札');
        expect(component.overviewFace).toBeNull();
      } finally {
        stack.destroy();
      }
    });

    it('keeps the name of a die another seat keeps from a player, and shows it with the face to the game master', async () => {
      const die = DiceSymbol.create('切り札ダイス', 0, 1);
      die.owner = 'somebody-else';
      try {
        component.tabletopObject = die;
        fixture.detectChanges();
        await fixture.whenStable();
        expect(read()).not.toContain('切り札ダイス');

        PeerCursor.myCursor.role = PeerRole.GameMaster;
        fixture.detectChanges();
        await fixture.whenStable();
        expect(read()).toContain(`切り札ダイス: ${die.face}`);
      } finally {
        die.destroy();
      }
    });
  });

  it('rotates the detail toward the hover area supplied by the tooltip', () => {
    component.rotationDegrees = 90;
    fixture.detectChanges();

    const panel = fixture.nativeElement.querySelector('[data-tooltip-rotation]') as HTMLElement;
    expect(panel.dataset['tooltipRotation']).toBe('90');
    expect(panel.style.transform).toBe('rotateZ(90deg)');
  });

  describe('how large a detail may grow', () => {
    it('holds a card and a stack to their own setting between 250 and 1000', () => {
      const card = Card.create('card', 'front', 'back');
      const stack = CardStack.create('stack');
      card.overViewWidth = 400;
      card.overViewMaxHeight = 2000;
      stack.overViewWidth = 100;
      stack.overViewMaxHeight = 640;

      component.tabletopObject = card;
      expect([component.overViewCardWidth, component.overViewCardMaxHeight]).toEqual([400, 1000]);
      component.tabletopObject = stack;
      expect([component.overViewCardWidth, component.overViewCardMaxHeight]).toEqual([250, 640]);

      card.destroy();
      stack.destroy();
    });

    it('falls back to the least size for anything that is not a card, and for a size that is no number', () => {
      const card = Card.create('card', 'front', 'back');
      card.overViewWidth = null as unknown as number;
      const note = TextNote.create('note', 'text');

      component.tabletopObject = card;
      expect(component.overViewCardWidth).toBe(250);
      component.tabletopObject = note;
      expect([component.overViewCardWidth, component.overViewCardMaxHeight]).toEqual([250, 250]);
      component.tabletopObject = null;
      expect([component.overViewCardWidth, component.overViewNoteWidth, component.overViewCharacterWidth]).toEqual([
        250, 250, 270,
      ]);

      card.destroy();
      note.destroy();
    });
  });

  describe('a markdown field', () => {
    const htmlOf = (safe: unknown) =>
      (safe as { changingThisBreaksApplicationSecurity: string }).changingThisBreaksApplicationSecurity;

    afterEach(() => vi.restoreAllMocks());

    it("draws its check boxes through the room's markdown helper, found under either identifier", () => {
      const helper = new MarkDown('overview-markdown-helper');
      vi.spyOn(ObjectStore.instance, 'get').mockImplementation(
        (identifier) => (identifier === 'markdwon' ? helper : null) as never
      );

      expect(htmlOf(component.escapeHtmlMarkDown('[x] done', 'field'))).toContain('id="field_mark_00000000"');
    });

    it('shows the text as written, escaped, in a room that holds no markdown helper', () => {
      vi.spyOn(ObjectStore.instance, 'get').mockReturnValue(null);

      expect(htmlOf(component.escapeHtmlMarkDown('<b>[x]</b>\nnext', 'field'))).toBe('&lt;b&gt;[x]&lt;/b&gt;<br>next');
      expect(() => component.onClick(new MouseEvent('click'))).not.toThrow();
    });
  });

  describe('a detail opened beside the pointer', () => {
    /** Gives the panel a size, and lays it out where its style puts it, as happy-dom lays nothing out. */
    function sizePanel(panel: HTMLElement, width: number, height: number): void {
      const at = (side: 'left' | 'top') => parseFloat(panel.style[side]) || 0;
      Object.defineProperty(panel, 'offsetWidth', { value: width, configurable: true });
      Object.defineProperty(panel, 'offsetHeight', { value: height, configurable: true });
      Object.defineProperty(panel, 'offsetLeft', { get: () => at('left'), configurable: true });
      Object.defineProperty(panel, 'offsetTop', { get: () => at('top'), configurable: true });
      panel.getBoundingClientRect = () => new DOMRect(at('left'), at('top'), width, height);
    }

    async function renderBeside(): Promise<HTMLElement> {
      component.tabletopObject = GameCharacter.create('pointer-detail-test', 1, '');
      component.left = 300;
      component.top = 500;
      fixture.detectChanges();
      await fixture.whenStable();
      const panel = fixture.nativeElement.querySelector('[data-tooltip-rotation]') as HTMLElement;
      sizePanel(panel, 250, 180);
      component.placeBesidePointer();
      return panel;
    }

    it('places itself again as it grows, its foot kept above the pointer', async () => {
      const panel = await renderBeside();
      expect(panel.style.top).toBe(500 - 180 - 50 + 'px');

      sizePanel(panel, 250, 300);
      component.placeBesidePointer();

      expect(panel.style.top).toBe(500 - 300 - 50 + 'px');
    });

    it('places a detail turned half round by the box it is seen in, below a pointer near the top', async () => {
      component.tabletopObject = GameCharacter.create('turned-detail-test', 1, '');
      component.rotationDegrees = 180;
      component.left = 300;
      component.top = 200;
      fixture.detectChanges();
      await fixture.whenStable();
      const panel = fixture.nativeElement.querySelector('[data-tooltip-rotation]') as HTMLElement;
      sizePanel(panel, 250, 180);
      component.placeBesidePointer();

      expect([panel.style.left, panel.style.top]).toEqual([400 + 250 + 'px', 250 + 180 + 'px']);
    });

    it('stays put once the reader has moved the mouse over it, however it grows, so what they reach for stays under the pointer', async () => {
      const panel = await renderBeside();
      const top = panel.style.top;

      panel.dispatchEvent(new PointerEvent('pointermove', { clientX: 320, clientY: 500 }));
      sizePanel(panel, 250, 300);
      component.placeBesidePointer();

      expect(panel.style.top).toBe(top);
    });

    it('lets the mouse stand within two pixels of where it opened, as a move read in whole pixels may, before it counts as moved', async () => {
      const panel = await renderBeside();

      panel.dispatchEvent(new PointerEvent('pointermove', { clientX: 302, clientY: 500 }));
      sizePanel(panel, 250, 300);
      component.placeBesidePointer();
      expect(panel.style.top).toBe(500 - 300 - 50 + 'px');

      panel.dispatchEvent(new PointerEvent('pointermove', { clientX: 303, clientY: 500 }));
      sizePanel(panel, 250, 180);
      component.placeBesidePointer();
      expect(panel.style.top).toBe(500 - 300 - 50 + 'px');
    });

    it('is not touched by opening under a mouse at rest, and keeps being placed as it grows', async () => {
      const panel = await renderBeside();

      panel.dispatchEvent(new PointerEvent('pointermove', { clientX: 300, clientY: 500, movementX: 4 }));
      sizePanel(panel, 250, 300);
      component.placeBesidePointer();

      expect(panel.style.top).toBe(500 - 300 - 50 + 'px');
    });

    it('stays put once the reader has pressed in it, scrolled it or focused it', async () => {
      for (const touch of [new Event('pointerdown'), new Event('wheel'), new Event('focusin')]) {
        const panel = await renderBeside();
        const top = panel.style.top;
        panel.dispatchEvent(touch);
        sizePanel(panel, 250, 300);
        component.placeBesidePointer();
        expect(panel.style.top).toBe(top);
        fixture = TestBed.createComponent(OverviewPanelComponent);
        component = fixture.componentInstance;
      }
    });

    it('places itself again as its size is seen to change', async () => {
      let resized: () => void = () => undefined;
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(callback: () => void) {
            resized = callback;
          }
          observe() {}
          disconnect() {}
        }
      );
      try {
        const panel = await renderBeside();
        sizePanel(panel, 250, 300);
        resized();
        expect(panel.style.top).toBe(500 - 300 - 50 + 'px');
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('stays where the reader moved it, however it grows', async () => {
      const panel = await renderBeside();
      panel.style.left = '20px';
      panel.style.top = '30px';

      sizePanel(panel, 250, 300);
      component.placeBesidePointer();

      expect([panel.style.left, panel.style.top]).toEqual(['20px', '30px']);
    });
  });

  describe('a detail pinned to a screen edge', () => {
    const bottomSeat = { edge: 'bottom', rotationDegrees: 0, alongEdgeRatio: 0.5 } as const;

    function sizePanel(panel: HTMLElement, width: number, height: number): void {
      Object.defineProperty(panel, 'offsetWidth', { value: width, configurable: true });
      Object.defineProperty(panel, 'offsetHeight', { value: height, configurable: true });
    }

    async function renderPinned(): Promise<HTMLElement> {
      component.tabletopObject = GameCharacter.create('edge-detail-test', 1, '');
      component.edgeSeat = bottomSeat;
      component.rotationDegrees = bottomSeat.rotationDegrees;
      fixture.detectChanges();
      await fixture.whenStable();
      return fixture.nativeElement.querySelector('[data-tooltip-rotation]') as HTMLElement;
    }

    it('places itself against the edge instead of beside the pointer', async () => {
      component.left = 640;
      component.top = 480;
      const panel = await renderPinned();

      sizePanel(panel, 250, 180);
      component.applyEdgePlacement();

      expect(panel.style.left).toBe((window.innerWidth - 250) / 2 + 'px');
      expect(panel.style.top).toBe(window.innerHeight - 48 - 180 + 'px');
    });

    it('places itself again once it has grown', async () => {
      const panel = await renderPinned();
      sizePanel(panel, 250, 180);
      component.applyEdgePlacement();
      const before = panel.style.top;

      sizePanel(panel, 250, 320);
      component.applyEdgePlacement();

      expect(panel.style.top).not.toBe(before);
      expect(panel.style.top).toBe(window.innerHeight - 48 - 320 + 'px');
    });

    it('takes no input, so the table underneath stays reachable', async () => {
      await renderPinned();

      expect(component.pointerEventsStyle).toEqual({ 'pointer-events-auto': false, 'pointer-events-none': true });
      expect(fixture.nativeElement.querySelectorAll('.pointer-events-auto')).toHaveLength(0);
    });

    it('is out of reach of the keyboard as well as the pointer', async () => {
      const panel = await renderPinned();

      expect(panel.hasAttribute('inert')).toBe(true);
    });

    it('cannot be dragged out of its place', async () => {
      const panel = await renderPinned();
      const draggable = fixture.debugElement
        .query((candidate) => candidate.nativeElement === panel)
        .injector.get(DraggableDirective);

      expect(draggable.isDisable()).toBe(true);
    });

    it('reports whether it lies over a point on the screen', async () => {
      const panel = await renderPinned();
      vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue({
        left: 100,
        top: 200,
        right: 350,
        bottom: 380,
        width: 250,
        height: 180,
      } as DOMRect);

      expect(component.coversPoint(120, 210)).toBe(true);
      expect(component.coversPoint(90, 210)).toBe(false);
      expect(component.coversPoint(120, 400)).toBe(false);
    });

    it('covers nothing while it belongs beside the pointer', () => {
      component.edgeSeat = null;
      fixture.detectChanges();

      expect(component.coversPoint(0, 0)).toBe(false);
    });

    it('goes out of sight without losing its size', async () => {
      const panel = await renderPinned();
      sizePanel(panel, 250, 180);

      component.setPointerHidden(true);
      expect(panel.style.visibility).toBe('hidden');
      expect(panel.offsetHeight).toBe(180);

      component.setPointerHidden(false);
      expect(panel.style.visibility).toBe('');
    });

    it('leaves an ordinary detail beside the pointer alone', () => {
      component.tabletopObject = GameCharacter.create('pointer-detail-test', 1, '');
      component.edgeSeat = null;
      fixture.detectChanges();

      expect(component.pointerEventsStyle['pointer-events-auto']).toBe(true);
      const panel = fixture.nativeElement.querySelector('[data-tooltip-rotation]') as HTMLElement;
      expect(panel.hasAttribute('inert')).toBe(false);
    });
  });

  it('shows a note set to be formatted drawn with its formatting, and one as typed in its text field', () => {
    const formatted = TextNote.create('メモ', '# 洞窟');
    formatted.isFormatted = true;
    const plain = TextNote.create('メモ', '# 洞窟');
    try {
      component.tabletopObject = formatted;
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      expect(root.querySelector('[data-testid="overview-note-formatted"] h1')!.textContent).toBe('洞窟');
      expect(root.querySelector('textarea[name="note-text"]')).toBeNull();

      const other = TestBed.createComponent(OverviewPanelComponent);
      other.componentInstance.tabletopObject = plain;
      other.detectChanges();
      const plainRoot = other.nativeElement as HTMLElement;
      expect(plainRoot.querySelector('[data-testid="overview-note-formatted"]')).toBeNull();
      expect(plainRoot.querySelector('textarea[name="note-text"]')).not.toBeNull();
      other.destroy();
    } finally {
      formatted.destroy();
      plain.destroy();
    }
  });

  it('draws card text over the image in a card pop-up', () => {
    const image = ImageStorage.instance.add('card-popup-front.png');
    const card = Card.create('文章カード', image.identifier, 'back.png');
    card.faceText = 'ポップアップの文章';
    component.tabletopObject = card;

    try {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('card-face-preview')).toBeTruthy();
    } finally {
      card.destroy();
      ImageStorage.instance.delete(image.identifier);
    }
  });

  it('keeps the card text on the picture when it is opened out', () => {
    const image = ImageStorage.instance.add('card-zoom-front.png');
    const card = Card.create('文章カード', image.identifier, 'back.png');
    card.faceText = '拡大しても読める文章';
    component.tabletopObject = card;
    component.chanageImageView(true);

    try {
      fixture.detectChanges();
      const previews = fixture.nativeElement.querySelectorAll('card-face-preview') as NodeListOf<HTMLElement>;
      expect(previews.length).toBe(2);
      const opened = previews[previews.length - 1].querySelector('div') as HTMLElement;
      expect(opened.style.width).toBe('100%');
      expect(opened.style.height).toBe('100%');
    } finally {
      component.chanageImageView(false);
      card.destroy();
      ImageStorage.instance.delete(image.identifier);
    }
  });

  it('shows a whiteboard’s face in its pop-up, and opens it out to fill the screen from the button', () => {
    const board = WhiteBoard.create('作戦ボード', 4, 3, 1);
    component.tabletopObject = board;

    try {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-testid="overview-white-board"] white-board-face')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('[data-testid="overview-white-board"]').textContent).toContain(
        '作戦ボード'
      );
      expect(fixture.nativeElement.querySelector('[data-testid="enlarged-white-board"]')).toBeNull();

      (fixture.nativeElement.querySelector('[data-testid="overview-white-board-zoom"]') as HTMLButtonElement).click();
      fixture.detectChanges();

      const enlarged = fixture.nativeElement.querySelector('[data-testid="enlarged-white-board"]') as HTMLElement;
      expect(enlarged).toBeTruthy();
      expect(enlarged.classList).toContain('size-full');
    } finally {
      component.chanageImageView(false);
      board.destroy();
    }
  });

  it('uses the top card text for a deck pop-up', () => {
    const stack = CardStack.create('文章山札');
    const card = Card.create('一番上', 'front.png', 'back.png');
    stack.putOnTop(card);
    component.tabletopObject = stack;

    try {
      expect(component.overviewFace).toEqual({ card, side: 'seen' });
    } finally {
      stack.destroy();
    }
  });

  describe('filtering the empty elements out', () => {
    it('returns nothing for the list with nothing to read', () => {
      component.tabletopObject = null!;
      expect(component.inventoryDataElms).toEqual([]);
    });

    it('returns nothing for the fields', () => {
      component.tabletopObject = null!;
      expect(component.dataElms).toEqual([]);
    });

    it('returns nothing for the ranges', () => {
      component.tabletopObject = null!;
      expect(component.rangeElms).toEqual([]);
    });

    it('leaves the empty children out of the fields', () => {
      const mockChildren = [null, { myIdentifer: 'a' }, null, { myIdentifer: 'b' }];
      component.tabletopObject = {
        detailDataElement: { children: mockChildren },
      } as unknown as TabletopObject;
      try {
        const result = component.dataElms;
        expect(result.length).toBe(2);
        expect(result.every((e) => e != null)).toBe(true);
      } finally {
        component.tabletopObject = null;
      }
    });

    it('leaves them out of the ranges', () => {
      const mockChildren = [null, { myIdentifer: 'x' }];
      component.tabletopObject = {
        commonDataElement: { children: mockChildren },
      } as unknown as TabletopObject;
      try {
        const result = component.rangeElms;
        expect(result.length).toBe(1);
        expect(result[0]).toBeTruthy();
      } finally {
        component.tabletopObject = null;
      }
    });

    it('adds the fields the elements themselves ask to pop up', () => {
      const character = GameCharacter.create('popup-attribute-test', 1, '');
      const section = DataElement.create('追加情報', '', { [DataElementAttribute.ROLE]: DataElementRole.SECTION });
      const group = DataElement.create('基本', '', { [DataElementAttribute.ROLE]: DataElementRole.GROUP });
      const field = DataElement.create('秘密', '静かな値', {
        [DataElementAttribute.ROLE]: DataElementRole.FIELD,
        [DataElementAttribute.POPUP]: 'true',
      });
      section.appendChild(group);
      group.appendChild(field);
      character.detailDataElement!.appendChild(section);
      component.tabletopObject = character;
      const getInventoryTagsSpy = spyOnInventoryTags();

      try {
        expect(component.inventoryDataElms).toEqual([field]);
      } finally {
        getInventoryTagsSpy.mockRestore();
        character.destroy();
      }
    });

    it('does not show a child twice when its parent already pops up', () => {
      const character = GameCharacter.create('popup-parent-test', 1, '');
      const section = DataElement.create('公開情報', '', {
        [DataElementAttribute.ROLE]: DataElementRole.SECTION,
        [DataElementAttribute.POPUP]: 'true',
      });
      const group = DataElement.create('基本', '', { [DataElementAttribute.ROLE]: DataElementRole.GROUP });
      const field = DataElement.create('秘密', '静かな値', {
        [DataElementAttribute.ROLE]: DataElementRole.FIELD,
        [DataElementAttribute.POPUP]: 'true',
      });
      section.appendChild(group);
      group.appendChild(field);
      character.detailDataElement!.appendChild(section);
      component.tabletopObject = character;
      const getInventoryTagsSpy = spyOnInventoryTags();

      try {
        expect(component.inventoryDataElms).toEqual([section]);
      } finally {
        getInventoryTagsSpy.mockRestore();
        character.destroy();
      }
    });

    it('merges those choices into the order of the list tags', () => {
      const character = GameCharacter.create('popup-merge-test', 1, '');
      const inventoryField = DataElement.create('HP', '12', { [DataElementAttribute.ROLE]: DataElementRole.FIELD });
      const field = DataElement.create('公開メモ', '選択された値', {
        [DataElementAttribute.ROLE]: DataElementRole.FIELD,
        [DataElementAttribute.POPUP]: 'true',
      });
      character.detailDataElement!.appendChild(field);
      component.tabletopObject = character;
      const getInventoryTagsSpy = spyOnInventoryTags([inventoryField]);

      try {
        expect(component.inventoryDataElms).toEqual([inventoryField, field]);
      } finally {
        getInventoryTagsSpy.mockRestore();
        inventoryField.destroy();
        character.destroy();
      }
    });

    it('puts such a parent where its first listed child falls', () => {
      const character = GameCharacter.create('popup-parent-order-test', 1, '');
      const section = DataElement.create('リソース', '', {
        [DataElementAttribute.ROLE]: DataElementRole.SECTION,
        [DataElementAttribute.POPUP]: 'true',
      });
      const group = DataElement.create('基本', '', { [DataElementAttribute.ROLE]: DataElementRole.GROUP });
      const hp = DataElement.create('HP', '12', { [DataElementAttribute.ROLE]: DataElementRole.FIELD });
      const mp = DataElement.create('MP', '8', { [DataElementAttribute.ROLE]: DataElementRole.FIELD });
      const memo = DataElement.create('メモ', '後続', { [DataElementAttribute.ROLE]: DataElementRole.FIELD });
      section.appendChild(group);
      group.appendChild(hp);
      group.appendChild(mp);
      character.detailDataElement!.appendChild(section);
      character.detailDataElement!.appendChild(memo);
      component.tabletopObject = character;
      const getInventoryTagsSpy = spyOnInventoryTags([hp, mp, memo]);

      try {
        expect(component.inventoryDataElms).toEqual([section, memo]);
      } finally {
        getInventoryTagsSpy.mockRestore();
        character.destroy();
      }
    });

    it('draws a table view in the pop-up as a table', () => {
      const character = GameCharacter.create('popup-table-test', 1, '');
      const table = DataElement.create('技能表', '', {
        [DataElementAttribute.ROLE]: DataElementRole.SECTION,
        [DataElementAttribute.VIEW_MODE]: DataElementViewMode.TABLE,
        [DataElementAttribute.POPUP]: 'true',
      });
      const row = DataElement.create('身体', '', { [DataElementAttribute.ROLE]: DataElementRole.GROUP });
      const checkCell = DataElement.create('運動', 1, {
        [DataElementAttribute.ROLE]: DataElementRole.FIELD,
        [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.CHECK,
      });
      const textCell = DataElement.create('備考', '軽やか', {
        [DataElementAttribute.ROLE]: DataElementRole.FIELD,
        [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.TEXT,
      });
      const gapCell = DataElement.create('ギャップ1', 0, {
        [DataElementAttribute.ROLE]: DataElementRole.FIELD,
        [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.CHECK,
        [DataElementAttribute.CELL_KIND]: 'gap',
        [DataElementAttribute.CELL_TEXT]: '身体-技術',
        [DataElementAttribute.COLUMN_LABEL]: 'G',
      });
      row.appendChild(checkCell);
      row.appendChild(gapCell);
      row.appendChild(textCell);
      table.appendChild(row);
      character.detailDataElement!.appendChild(table);
      component.tabletopObject = character;
      const getInventoryTagsSpy = spyOnInventoryTags();

      try {
        fixture.detectChanges();
        const tableElement = fixture.nativeElement.querySelector('.overview-table') as HTMLTableElement | null;
        expect(tableElement).toBeTruthy();
        expect(tableElement?.textContent).toContain('身体');
        expect(tableElement?.textContent).toContain('運動');
        expect(fixture.nativeElement.querySelector('.overview-table-gap-toggle input[type="checkbox"]')).toBeTruthy();
        expect(tableElement?.textContent).toContain('軽やか');
        expect(fixture.nativeElement.querySelector('.overview-table-column--gap')).toBeTruthy();
      } finally {
        getInventoryTagsSpy.mockRestore();
        character.destroy();
      }
    });

    it('draws its column groups, row headings and chosen cells', () => {
      const character = GameCharacter.create('popup-table-type2-test', 1, '');
      const table = DataElement.create('技能表タイプ2', '', {
        [DataElementAttribute.ROLE]: DataElementRole.SECTION,
        [DataElementAttribute.VIEW_MODE]: DataElementViewMode.TABLE,
        [DataElementAttribute.POPUP]: 'true',
        [DataElementAttribute.ROW_HEADER_LABEL]: '技能',
      });
      const row = DataElement.create('行1', '', { [DataElementAttribute.ROLE]: DataElementRole.GROUP });
      row.appendChild(
        DataElement.create('肉体技能名', '肉体攻撃', {
          [DataElementAttribute.ROLE]: DataElementRole.FIELD,
          [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.TEXT,
          [DataElementAttribute.COLUMN_LABEL]: '技能',
          [DataElementAttribute.COLUMN_GROUP]: '肉体技能',
        })
      );
      const rankCell = DataElement.create('肉体技能習熟度', '中級', {
        [DataElementAttribute.ROLE]: DataElementRole.FIELD,
        [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.SELECT,
        [DataElementAttribute.CHOICES]: '初級,中級,上級',
        [DataElementAttribute.COLUMN_LABEL]: '習熟度',
        [DataElementAttribute.COLUMN_GROUP]: '肉体技能',
      });
      row.appendChild(rankCell);
      table.appendChild(row);
      character.detailDataElement!.appendChild(table);
      component.tabletopObject = character;
      const getInventoryTagsSpy = spyOnInventoryTags();

      try {
        fixture.detectChanges();
        const groupHeader = fixture.nativeElement.querySelector('.overview-table-column-group') as HTMLElement | null;
        const rowHeader = fixture.nativeElement.querySelector(
          '.overview-table-row-heading--group'
        ) as HTMLElement | null;
        const select = fixture.nativeElement.querySelector('.overview-table-select') as HTMLSelectElement | null;
        expect(groupHeader?.textContent?.trim()).toBe('肉体技能');
        expect(groupHeader?.getAttribute('colspan')).toBe('2');
        expect(rowHeader?.textContent?.trim()).toBe('技能');
        expect(fixture.nativeElement.textContent).toContain('肉体攻撃');
        expect(select?.options[select.selectedIndex]?.textContent?.trim()).toBe('中級');

        select!.value = '上級';
        select!.dispatchEvent(new Event('change'));
        fixture.detectChanges();

        expect(rankCell.value).toBe('上級');
      } finally {
        getInventoryTagsSpy.mockRestore();
        character.destroy();
      }
    });

    it('leaves the gap row out and switches a column on a click', () => {
      const character = GameCharacter.create('popup-gap-table-test', 1, '');
      const table = DataElement.create('技能表', '', {
        [DataElementAttribute.ROLE]: DataElementRole.SECTION,
        [DataElementAttribute.VIEW_MODE]: DataElementViewMode.TABLE,
        [DataElementAttribute.POPUP]: 'true',
      });
      const gapRow = DataElement.create('ギャップ', '', { [DataElementAttribute.ROLE]: DataElementRole.GROUP });
      gapRow.appendChild(
        DataElement.create('技巧', '', {
          [DataElementAttribute.ROLE]: DataElementRole.FIELD,
          [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.TEXT,
          [DataElementAttribute.COLUMN_LABEL]: '技巧',
        })
      );
      gapRow.appendChild(
        DataElement.create('ギャップ1', 0, {
          [DataElementAttribute.ROLE]: DataElementRole.FIELD,
          [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.CHECK,
          [DataElementAttribute.CELL_KIND]: 'gap',
          [DataElementAttribute.CELL_TEXT]: '技巧-身体',
          [DataElementAttribute.COLUMN_LABEL]: 'G',
        })
      );
      gapRow.appendChild(
        DataElement.create('身体', '', {
          [DataElementAttribute.ROLE]: DataElementRole.FIELD,
          [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.TEXT,
          [DataElementAttribute.COLUMN_LABEL]: '身体',
        })
      );
      const gapCell = gapRow.getFirstElementByName('ギャップ1')!;
      const row = DataElement.create('2', '', { [DataElementAttribute.ROLE]: DataElementRole.GROUP });
      row.appendChild(
        DataElement.create('技巧', 1, {
          [DataElementAttribute.ROLE]: DataElementRole.FIELD,
          [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.CHECK,
          [DataElementAttribute.CELL_TEXT]: '解錠',
        })
      );
      row.appendChild(
        DataElement.create('身体', 0, {
          [DataElementAttribute.ROLE]: DataElementRole.FIELD,
          [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.CHECK,
          [DataElementAttribute.CELL_TEXT]: '跳躍',
        })
      );
      table.appendChild(gapRow);
      table.appendChild(row);
      character.detailDataElement!.appendChild(table);
      component.tabletopObject = character;
      const getInventoryTagsSpy = spyOnInventoryTags();

      try {
        fixture.detectChanges();
        const tableElement = fixture.nativeElement.querySelector('.overview-table') as HTMLTableElement | null;
        const gapHeader = fixture.nativeElement.querySelector('th.overview-table-column--gap') as HTMLElement | null;
        expect(gapHeader?.querySelector('input[type="checkbox"]')).toBeTruthy();
        expect(tableElement?.textContent).not.toContain('ギャップ');
        expect(tableElement?.textContent).not.toContain('技巧-身体');
        expect(tableElement?.textContent).toContain('解錠');

        gapHeader?.click();
        fixture.detectChanges();

        expect(gapCell.value).toBe(1);
        expect(fixture.nativeElement.querySelector('.overview-table-column--gap-active')).toBeTruthy();
      } finally {
        getInventoryTagsSpy.mockRestore();
        character.destroy();
      }
    });

    it('draws no slider for a resource in the pop-up', () => {
      const character = GameCharacter.create('popup-resource-test', 1, '');
      const resource = DataElement.create('HP', 20, {
        [DataElementAttribute.ROLE]: DataElementRole.FIELD,
        [DataElementAttribute.POPUP]: 'true',
      });
      resource.type = DataElementType.NUMBER_RESOURCE;
      resource.currentValue = 10;
      character.detailDataElement!.appendChild(resource);
      component.tabletopObject = character;
      const getInventoryTagsSpy = spyOnInventoryTags();

      try {
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('input[type="range"]')).toBeNull();
        expect(fixture.nativeElement.querySelector('input[type="number"]')).toBeTruthy();
      } finally {
        getInventoryTagsSpy.mockRestore();
        character.destroy();
      }
    });

    describe('a resource set to have a slider', () => {
      let character: GameCharacter;
      let resource: DataElement;
      let tagsSpy: { mockRestore(): void };

      beforeEach(() => {
        character = GameCharacter.create('popup-slider-test', 1, '');
        resource = DataElement.create('HP', 20, {
          [DataElementAttribute.ROLE]: DataElementRole.FIELD,
          [DataElementAttribute.POPUP]: 'true',
          [DataElementAttribute.RESOURCE_SLIDER]: 'true',
        });
        resource.type = DataElementType.NUMBER_RESOURCE;
        resource.currentValue = 12;
        character.detailDataElement!.appendChild(resource);
        component.tabletopObject = character;
        const spy = spyOnInventoryTags();
        tagsSpy = spy;
      });

      afterEach(() => {
        tagsSpy.mockRestore();
        character.destroy();
      });

      const slider = () =>
        fixture.nativeElement.querySelector('[data-testid="overview-resource-slider"]') as HTMLInputElement | null;

      function drag(to: number, letGo: boolean): void {
        const input = slider()!;
        input.value = String(to);
        input.dispatchEvent(new Event('input'));
        if (letGo) input.dispatchEvent(new Event('change'));
        fixture.detectChanges();
      }

      const step = (way: 'up' | 'down') =>
        fixture.nativeElement.querySelector(`[data-testid="overview-resource-${way}"]`) as HTMLButtonElement | null;

      it('moves what is left one step from the buttons beside it, written at once, and stops at the ends', () => {
        fixture.detectChanges();

        step('down')!.click();
        expect(resource.currentValue).toBe(11);
        step('up')!.click();
        step('up')!.click();
        expect(resource.currentValue).toBe(13);

        resource.currentValue = 20;
        step('up')!.click();
        expect(resource.currentValue).toBe(20);
        resource.currentValue = 0;
        step('down')!.click();
        expect(resource.currentValue).toBe(0);
      });

      it('names each step after the resource it moves, and lets a touch press it', () => {
        fixture.detectChanges();

        expect(step('down')!.getAttribute('aria-label')).toBe('HPを1減らす');
        expect(step('up')!.getAttribute('aria-label')).toBe('HPを1増やす');
        expect(step('up')!.hasAttribute('data-tooltip-control')).toBe(true);
      });

      it('offers no steps on a detail pinned to an edge of the screen, which is only read', () => {
        component.edgeSeat = { side: 'bottom', index: 0, count: 1 } as never;
        fixture.detectChanges();

        expect(step('up')).toBeNull();
        component.edgeSeat = null;
      });

      it('draws a slider under it, from 0 up to its maximum', () => {
        fixture.detectChanges();

        expect(slider()).not.toBeNull();
        expect(slider()!.min).toBe('0');
        expect(slider()!.max).toBe('20');
        expect(slider()!.value).toBe('12');
      });

      it('is filled up to what is left, and to where it is dragged before that is written', () => {
        fixture.detectChanges();
        const filled = () => ['--min', '--max', '--val'].map((name) => slider()!.style.getPropertyValue(name));
        expect(filled()).toEqual(['0', '20', '12']);

        drag(5, false);
        expect(filled()).toEqual(['0', '20', '5']);

        drag(7, true);
        expect(filled()).toEqual(['0', '20', '7']);
      });

      it('shows where the slider is being dragged in the box and writes nothing yet', async () => {
        fixture.detectChanges();

        drag(5, false);
        await fixture.whenStable();

        const box = fixture.nativeElement.querySelector('input[name="data-current-value"]') as HTMLInputElement;
        expect(box.value).toBe('5');
        expect(Number(resource.currentValue)).toBe(12);
      });

      it('writes where the slider is let go as what is left, and leaves the maximum alone', () => {
        fixture.detectChanges();

        drag(5, true);

        expect(Number(resource.currentValue)).toBe(5);
        expect(Number(resource.value)).toBe(20);
      });

      it('draws one for a resource that says nothing of its own where the room gives every resource one', () => {
        resource.removeAttribute(DataElementAttribute.RESOURCE_SLIDER);
        fixture.detectChanges();
        expect(slider()).toBeNull();

        Config.instance.resourceSliderByDefault = true;
        try {
          fixture.detectChanges();
          expect(slider()).not.toBeNull();
        } finally {
          Config.instance.resourceSliderByDefault = false;
        }
      });

      it('lets a seat that may not edit the table neither move the slider nor write with it', () => {
        PeerCursor.myCursor = { role: PeerRole.Guest, identifier: 'guest-cursor' } as PeerCursor;
        fixture.detectChanges();

        expect(slider()!.disabled).toBe(true);
        component.commitSliderValue(resource, { target: { valueAsNumber: 3 } } as unknown as Event);
        expect(Number(resource.currentValue)).toBe(12);
      });
    });

    it('leaves an ordinary resource its own colour rather than a dark fixed one', () => {
      const hp = DataElement.create('HP', 200, { type: DataElementType.NUMBER_RESOURCE });
      hp.currentValue = 200;

      try {
        expect(component.getPopupCurrentValueColor(hp)).toBeNull();
      } finally {
        hp.destroy();
      }
    });

    it('keeps the warning colour where there is one', () => {
      const san = DataElement.create('SAN', 100, { type: DataElementType.NUMBER_RESOURCE });
      san.currentValue = 80;

      try {
        expect(component.getPopupCurrentValueColor(san)).toBe('#D22');
      } finally {
        san.destroy();
      }
    });

    it('draws an image element as a picture', () => {
      const image = ImageStorage.instance.add('popup-image.png');
      const character = GameCharacter.create('popup-image-test', 1, '');
      const imageField = DataElement.create('参考画像', image.identifier, {
        [DataElementAttribute.ROLE]: DataElementRole.FIELD,
        [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.IMAGE,
        [DataElementAttribute.POPUP]: 'true',
        type: DataElementType.IMAGE,
      });
      character.detailDataElement!.appendChild(imageField);
      component.tabletopObject = character;
      const getInventoryTagsSpy = spyOnInventoryTags();

      try {
        fixture.detectChanges();
        const imageElement = fixture.nativeElement.querySelector('img[alt="参考画像"]') as HTMLImageElement | null;
        expect(imageElement).toBeTruthy();
        expect(imageElement?.getAttribute('src')).toBe('popup-image.png');
        expect(imageElement?.className).toContain('max-w-30');
        expect(imageElement?.className).toContain('max-h-20');
      } finally {
        getInventoryTagsSpy.mockRestore();
        character.destroy();
        ImageStorage.instance.delete(image.identifier);
      }
    });

    it('drops the thumbnail limit for one asked to show full size', () => {
      const image = ImageStorage.instance.add('popup-image-large.png');
      const character = GameCharacter.create('popup-image-original-test', 1, '');
      const imageField = DataElement.create('参考画像', image.identifier, {
        [DataElementAttribute.ROLE]: DataElementRole.FIELD,
        [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.IMAGE,
        [DataElementAttribute.POPUP]: 'true',
        [DataElementAttribute.IMAGE_POPUP_ORIGINAL]: 'true',
        type: DataElementType.IMAGE,
      });
      character.detailDataElement!.appendChild(imageField);
      component.tabletopObject = character;
      const getInventoryTagsSpy = spyOnInventoryTags();

      try {
        fixture.detectChanges();
        const imageElement = fixture.nativeElement.querySelector('img[alt="参考画像"]') as HTMLImageElement | null;
        expect(imageElement).toBeTruthy();
        expect(imageElement?.getAttribute('src')).toBe('popup-image-large.png');
        expect(imageElement?.className).not.toContain('max-w-30');
        expect(imageElement?.className).not.toContain('max-h-20');
        expect(imageElement?.className).toContain('max-w-full');
      } finally {
        getInventoryTagsSpy.mockRestore();
        character.destroy();
        ImageStorage.instance.delete(image.identifier);
      }
    });

    it('reads that setting off the attribute', () => {
      const element = DataElement.create('参考画像', '', { fieldType: DataElementFieldType.IMAGE });
      try {
        expect(component.isImagePopupOriginal(element)).toBe(false);
        element.setAttribute(DataElementAttribute.IMAGE_POPUP_ORIGINAL, 'true');
        expect(component.isImagePopupOriginal(element)).toBe(true);
      } finally {
        element.destroy();
      }
    });
  });

  describe('a character with a memo', () => {
    let character: GameCharacter;
    let tagsSpy: { mockRestore(): void };

    beforeEach(() => {
      localStorage.removeItem('ui-overview-memo');
      character = GameCharacter.create('メモ持ち', 1, '');
      const popup = { [DataElementAttribute.ROLE]: DataElementRole.FIELD, [DataElementAttribute.POPUP]: 'true' };
      character.detailDataElement!.appendChild(DataElement.create('職業', '剣士', popup));
      component.tabletopObject = character;
      tagsSpy = spyOnInventoryTags();
    });

    afterEach(() => {
      tagsSpy.mockRestore();
      character.destroy();
      localStorage.removeItem('ui-overview-memo');
    });

    const root = () => fixture.nativeElement as HTMLElement;
    const toggle = () => root().querySelector<HTMLButtonElement>('[data-testid="overview-memo-toggle"]');
    const memo = () => root().querySelector<HTMLTextAreaElement>('[data-testid="overview-memo"]');

    it('offers no switch to a character with no memo', () => {
      fixture.detectChanges();

      expect(toggle()).toBeNull();
      expect(root().textContent).toContain('剣士');
    });

    it('switches between the status and the memo, and keeps the choice for the next card', async () => {
      character.note = 'ロープ';
      fixture.detectChanges();
      expect(memo()).toBeNull();

      toggle()!.click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(memo()!.value).toBe('ロープ');
      expect(root().textContent).not.toContain('剣士');
      expect(localStorage.getItem('ui-overview-memo')).toBe('memo');
    });

    it('keeps the memo on show while it is written, emptied to be written again', async () => {
      character.note = 'ロープ';
      fixture.detectChanges();
      toggle()!.click();
      fixture.detectChanges();
      await fixture.whenStable();

      memo()!.dispatchEvent(new Event('focus'));
      memo()!.value = '';
      memo()!.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(character.note).toBe('');
      expect(memo()).not.toBeNull();
      expect(toggle()).not.toBeNull();

      memo()!.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      expect(memo()).toBeNull();
    });

    it('lets a guest read the memo but not write in it', () => {
      character.note = 'ロープ';
      PeerCursor.myCursor = { role: PeerRole.Guest, identifier: 'guest-cursor' } as PeerCursor;
      fixture.detectChanges();
      toggle()!.click();
      fixture.detectChanges();

      expect(memo()!.readOnly).toBe(true);
      memo()!.value = '書き換え';
      memo()!.dispatchEvent(new Event('input'));
      expect(character.note).toBe('ロープ');
    });
  });

  describe('a seat that may not edit the table', () => {
    let character: GameCharacter;
    let tagsSpy: { mockRestore(): void };

    beforeEach(() => {
      character = GameCharacter.create('popup-guest-test', 1, '');
      const popup = { [DataElementAttribute.ROLE]: DataElementRole.FIELD, [DataElementAttribute.POPUP]: 'true' };
      const note = DataElement.create('所持品', 'ロープ', { ...popup, type: DataElementType.NOTE });
      const text = DataElement.create('職業', '剣士', popup);
      const resource = DataElement.create('HP', 20, { ...popup, type: DataElementType.NUMBER_RESOURCE });
      resource.currentValue = 12;
      const check = DataElement.create('転倒', 0, { ...popup, type: DataElementType.CHECK });
      for (const element of [note, text, resource, check]) character.detailDataElement!.appendChild(element);
      component.tabletopObject = character;
      tagsSpy = spyOnInventoryTags();
    });

    afterEach(() => {
      tagsSpy.mockRestore();
      character.destroy();
    });

    const fields = () => {
      const root = fixture.nativeElement as HTMLElement;
      return {
        typed: Array.from(
          root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('textarea, input:not([type="checkbox"])')
        ),
        checks: Array.from(root.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')),
      };
    };

    it('lets a guest read the fields, but neither type into them nor tick them', () => {
      PeerCursor.myCursor = { role: PeerRole.Guest, identifier: 'guest-cursor' } as PeerCursor;
      fixture.detectChanges();
      const { typed, checks } = fields();

      expect(typed.length).toBeGreaterThanOrEqual(3);
      expect(typed.every((field) => field.readOnly)).toBe(true);
      expect(checks.length).toBeGreaterThan(0);
      expect(checks.every((check) => check.disabled)).toBe(true);
    });

    it('lets a player write in them', () => {
      PeerCursor.myCursor = { role: PeerRole.Player, identifier: 'player-cursor' } as PeerCursor;
      fixture.detectChanges();
      const { typed, checks } = fields();

      expect(typed.some((field) => field.readOnly)).toBe(false);
      expect(checks.some((check) => check.disabled)).toBe(false);
    });

    it('draws a long text set to be formatted with its formatting in place of its field, and as typed again after', async () => {
      PeerCursor.myCursor = { role: PeerRole.Player, identifier: 'player-cursor' } as PeerCursor;
      const note = character.detailDataElement!.getFirstElementByName('所持品')!;
      note.value = '- ロープ\n- たいまつ';
      note.isFormatted = true;
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const formatted = () => root.querySelector('[data-testid="overview-long-text-formatted"]');

      expect([...formatted()!.querySelectorAll('li')].map((item) => item.textContent)).toEqual(['ロープ', 'たいまつ']);
      expect(root.querySelector('textarea[name="data-value"]')).toBeNull();

      note.isFormatted = false;
      await fixture.whenStable();
      fixture.detectChanges();
      expect(formatted()).toBeNull();
      expect(root.querySelector<HTMLTextAreaElement>('textarea[name="data-value"]')).not.toBeNull();
    });
  });

  describe('keeping track of what is being edited', () => {
    it('marks one that was not marked', () => {
      component.changeChk('elem-1');
      expect(component.isEditUrl('elem-1')).toBe(true);
    });

    it('unmarks one that was', () => {
      component.changeChk('elem-1');
      component.changeChk('elem-1');
      expect(component.isEditUrl('elem-1')).toBe(false);
    });

    it('marks one on focus', () => {
      component.textFocus('elem-2');
      expect(component.isEditUrl('elem-2')).toBe(true);
    });
  });

  describe('a calculating field in the popup', () => {
    it('shows the result rather than the empty value it stores', () => {
      const detail = DataElement.create('detail', '');
      detail.appendChild(DataElement.create('筋力', '8'));
      const calc = DataElement.create('攻撃力', '', {
        fieldType: DataElementFieldType.CALC,
        formula: '筋力 * 2',
      });
      detail.appendChild(calc);

      expect(component.isCalcElement(calc)).toBe(true);
      expect(component.calcText(calc)).toBe('16');
    });

    it('shows the result in a table cell as well', () => {
      const detail = DataElement.create('detail', '');
      detail.appendChild(DataElement.create('筋力', '8'));
      const calc = DataElement.create('攻撃力', '', {
        fieldType: DataElementFieldType.CALC,
        formula: '筋力 + 2',
      });
      detail.appendChild(calc);

      expect(component.getTableCellDisplayText(calc)).toBe('10');
    });
  });
  describe('the things to do with a piece, at the foot of its detail', () => {
    let character: GameCharacter;
    let run: ReturnType<typeof vi.fn<PieceQuickActionsPort['run']>>;
    let offered: PieceQuickAction[];
    let takeBack: () => void;

    const buttons = () => [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
        '[data-testid^="overview-action-"]'
      ),
    ];
    const button = (action: PieceQuickAction) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
        `[data-testid="overview-action-${action}"]`
      );

    beforeEach(() => {
      localStorage.removeItem(STORAGE_KEYS.pieceOverlay);
      offered = [...PIECE_QUICK_ACTIONS];
      run = vi.fn<PieceQuickActionsPort['run']>();
      takeBack = TestBed.inject(PieceQuickActionsService).provide({
        offered: () => offered,
        run,
        withFaceEntries: (_, take) => take([]),
      });
      character = GameCharacter.create('盗賊', 1, '');
      component.tabletopObject = character;
    });

    afterEach(() => {
      takeBack();
      character.destroy();
      localStorage.removeItem(STORAGE_KEYS.pieceOverlay);
    });

    it('are what the piece’s own menu offers this seat, each named, in the menu’s order', () => {
      fixture.detectChanges();

      expect(buttons().map((held) => held.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
        'assignment_ind 詳細',
        'chat パレット',
        'settings_remote リモコン',
        'auto_fix_high バフ',
        'my_location ターゲット',
        'more_horiz その他',
      ]);
    });

    it('are done as picking them from the menu would, the menu itself opening where it was pressed', () => {
      fixture.detectChanges();

      button('buff')!.click();
      button('menu')!.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 320, clientY: 240 }));

      expect(run).toHaveBeenNthCalledWith(1, character, 'buff', expect.anything());
      expect(run).toHaveBeenNthCalledWith(2, character, 'menu', { x: 320, y: 240, z: 0 });
    });

    it('are only the aiming for a piece the reader may not view', () => {
      offered = ['target'];
      fixture.detectChanges();

      expect(buttons().map((held) => held.dataset['testid'])).toEqual(['overview-action-target']);
    });

    it('are left off whole where nothing is offered, as to a guest', () => {
      offered = [];
      fixture.detectChanges();

      expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="overview-actions"]')).toBeNull();
    });

    it('show a piece that is aimed at as pressed', () => {
      character.targeted = true;
      fixture.detectChanges();

      expect(button('target')!.getAttribute('aria-pressed')).toBe('true');
      expect(button('detail')!.hasAttribute('aria-pressed')).toBe(false);
      character.targeted = false;
    });

    it('take a press on a touch screen, where the detail lets only what is marked for it be pressed', () => {
      fixture.detectChanges();

      expect(buttons().every((held) => held.hasAttribute('data-tooltip-control'))).toBe(true);
    });

    it('are left off a detail pinned to an edge of the screen, and off every detail once the seat hides them', () => {
      component.edgeSeat = { side: 'bottom', index: 0, count: 1 } as never;
      fixture.detectChanges();
      expect(buttons()).toEqual([]);

      component.edgeSeat = null;
      TestBed.inject(PieceOverlayPreferenceService).toggleActions();
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
      expect(buttons()).toEqual([]);
      TestBed.inject(PieceOverlayPreferenceService).toggleActions();
    });
  });

  describe('an object of a kind with no detail of its own, drawn as a piece’s is', () => {
    let takeBack: () => void;

    beforeEach(() => {
      takeBack = TestBed.inject(PieceQuickActionsService).provide({
        offered: () => [...PIECE_QUICK_ACTIONS],
        run: vi.fn<PieceQuickActionsPort['run']>(),
        withFaceEntries: (_, take) => take([]),
      });
    });

    afterEach(() => takeBack());

    async function shownFor(object: TabletopObject): Promise<HTMLElement> {
      component.tabletopObject = object;
      fixture.detectChanges();
      await fixture.whenStable();
      return fixture.nativeElement as HTMLElement;
    }

    it('shows a light source by its name, with no memo to turn to and nothing to do from it', async () => {
      const torch = LightSource.create('壁掛け松明');
      const panel = await shownFor(torch);

      expect(panel.textContent).toContain('壁掛け松明');
      expect(panel.querySelector('[data-testid="overview-memo-toggle"]')).toBeNull();
      expect(panel.querySelector('[data-testid^="overview-action-"]')).toBeNull();
      torch.destroy();
    });

    it('shows a coin by its name, with no memo to turn to and nothing to do from it', async () => {
      const coin = Coin.create('金貨');
      const panel = await shownFor(coin);

      expect(panel.textContent).toContain('金貨');
      expect(panel.querySelector('[data-testid="overview-memo-toggle"]')).toBeNull();
      expect(panel.querySelector('[data-testid^="overview-action-"]')).toBeNull();
      coin.destroy();
    });

    it('still offers a piece its memo and what to do from it', async () => {
      const thief = GameCharacter.create('盗賊', 1, '');
      thief.note = '鍵を持っている';
      const panel = await shownFor(thief);

      expect(panel.querySelector('[data-testid="overview-memo-toggle"]')).not.toBeNull();
      expect(panel.querySelectorAll('[data-testid^="overview-action-"]').length).toBe(PIECE_QUICK_ACTIONS.length);
      thief.destroy();
    });
  });
});
