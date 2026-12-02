import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ModalService } from '@axe/application/ui/modal.service';
import { Network } from '@axe/core/network/network';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { CardStackCardListComponent } from '@axe/features/card/card-stack-card-list/card-stack-card-list.component';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';
import { expectClosesForAGuest } from '@axe/testing/closes-for-a-guest';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { CardFacePreviewComponent } from '@axe/ui/components/card-face-preview/card-face-preview.component';

/** The previews in a row other than the one of the back shown where the front is kept. */
function frontPreviewsIn(row: HTMLElement): Element[] {
  return [...row.querySelectorAll('card-face-preview')].filter(
    (preview) => !preview.closest('[data-testid="card-list-face-withheld"]')
  );
}

describe('CardStackCardListComponent', () => {
  let component: CardStackCardListComponent;
  let fixture: ComponentFixture<CardStackCardListComponent>;
  let stack: CardStack;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [CardStackCardListComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  beforeEach(() => {
    beMyself('me');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    stack = CardStack.create('テスト山札');
    stack.putOnBottom(Card.create('A', './assets/images/trump/s01.webp', './assets/images/trump/z02.webp'));
    stack.putOnBottom(Card.create('B', './assets/images/trump/h13.webp', './assets/images/trump/z02.webp'));

    fixture = TestBed.createComponent(CardStackCardListComponent);
    fixture.componentRef.setInput('cardStack', stack);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    PeerCursor.myCursor = null!;
  });

  it('closes once its seat is made a guest, who may no longer write what it writes', () => {
    expectClosesForAGuest(() =>
      TestBed.createComponent(CardStackCardListComponent).componentRef.setInput('cardStack', stack)
    );
  });

  it('should be created and render the card rows', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
    expect(component.cards().length).toBe(2);
  });

  it('draws the text over a card front in the deck detail', () => {
    stack.cards[0].faceText = '山札内の文章';

    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('card-face-preview')).toBeTruthy();
  });

  it('lays the words on the front of a card face down over its front for the game master, and never those on its back', () => {
    const front = ImageStorage.instance.add('card-list-words-front.png');
    const [trap] = stack.cards;
    trap.imageDataElement!.getFirstElementByName('front')!.value = front.identifier;
    trap.backText = '罠';
    trap.faceText = '山札内の文章';
    trap.faceDown();
    try {
      fixture.detectChanges();
      const row = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
        `[data-card-id="${trap.identifier}"]`
      )!;
      const preview = fixture.debugElement
        .queryAll(By.directive(CardFacePreviewComponent))
        .find((found) => frontPreviewsIn(row).includes(found.nativeElement))!;
      (preview.componentInstance as unknown as { onImageLoad(image: HTMLImageElement): void }).onImageLoad({
        naturalWidth: 200,
        naturalHeight: 300,
      } as HTMLImageElement);
      fixture.detectChanges();

      const element = preview.nativeElement as HTMLElement;
      expect(element.querySelector('img')?.getAttribute('src')).toBe(front.url);
      expect(element.textContent?.trim()).toBe('山札内の文章');
    } finally {
      ImageStorage.instance.delete(front.identifier);
    }
  });

  it('returns the name of the card', () => {
    expect(component.cardName(stack.cards[0])).toBe('A');
  });

  it('puts what was typed onto it', () => {
    const event = { target: { value: 'ハートのエース' } } as unknown as Event;
    component.setCardName(stack.cards[0], event);
    expect(stack.cards[0].name).toBe('ハートのエース');
  });

  it('turns a playing-card code into something readable', () => {
    expect(component.cardImageHint(stack.cards[0])).toBe('♠1');
    expect(component.cardImageHint(stack.cards[1])).toBe('♥King');
  });

  it('falls back to the file name for anything else', () => {
    stack.putOnBottom(Card.create('custom', './assets/images/custom/dragon.png', ''));
    const customCard = stack.cards[stack.cards.length - 1];
    expect(component.cardImageHint(customCard)).toBe('dragon');
  });

  it('does not fall over without a front image', () => {
    const naked = Card.create('c', '', '');
    expect(() => component.cardImageHint(naked)).not.toThrow();
  });

  describe('a card whose front the room server keeps from the reader', () => {
    /** Takes the front picture away as the server withholds it, as if it had never come. */
    const withhold = (card: Card) => {
      const front = card.imageDataElement!.getFirstElementByName('front')!;
      ObjectStore.instance.remove(front);
      card.imageDataElement!.removeChild(front);
    };
    const row = (card: Card) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-card-id="${card.identifier}"]`)!;

    afterEach(() => vi.restoreAllMocks());

    it('shows its back and says its front is kept, with its front and name left alone', () => {
      vi.spyOn(Network, 'authorityPeerId', 'get').mockReturnValue('@authority');
      const [hidden, shown] = stack.cards;
      withhold(hidden);

      fixture.detectChanges();

      expect(row(hidden).querySelector('[data-testid="card-list-face-withheld"]')).not.toBeNull();
      expect(frontPreviewsIn(row(hidden))).toEqual([]);
      expect(row(hidden).textContent).toContain('表は伏せられています');
      expect(row(hidden).querySelector('input[type="text"]')).toBeNull();
      expect(row(shown).querySelector('[data-testid="card-list-face-withheld"]')).toBeNull();
      expect(row(shown).querySelector<HTMLInputElement>('input[type="text"]')!.disabled).toBe(false);
    });

    it('is never one with SkyWay, where every card comes whole', () => {
      vi.spyOn(Network, 'authorityPeerId', 'get').mockReturnValue(null);
      withhold(stack.cards[0]);

      expect(component.isFaceWithheld(stack.cards[0])).toBe(false);
    });
  });

  describe('seen by a player', () => {
    const row = (card: Card) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-card-id="${card.identifier}"]`)!;

    beforeEach(() => {
      PeerCursor.myCursor.role = PeerRole.Player;
    });

    afterEach(() => vi.restoreAllMocks());

    it('shows the backs and the count, and no front, name, label or edit of any card, even one face up', () => {
      stack.cards[0].faceText = '山札内の文章';
      fixture.detectChanges();
      const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

      expect(stack.cards[0].isFront).toBe(true);
      for (const card of stack.cards) {
        expect(row(card).querySelector('[data-testid="card-list-face-withheld"]')).not.toBeNull();
        expect(frontPreviewsIn(row(card))).toEqual([]);
        expect(row(card).querySelector('input[type="text"]')).toBeNull();
        expect(row(card).querySelector('[data-testid="card-list-edit"]')).toBeNull();
      }
      expect(text).not.toContain('♠');
      expect(text).not.toContain('山札内の文章');
    });

    it('lays the words on the back of each card over its back, and never the words on its front', () => {
      const back = ImageStorage.instance.add('card-list-words-back.png');
      const [trap, plain] = stack.cards;
      for (const card of stack.cards) card.imageDataElement!.getFirstElementByName('back')!.value = back.identifier;
      trap.backText = '罠';
      trap.faceText = '山札内の文章';
      trap.faceDown();
      try {
        fixture.detectChanges();
        const backs = [trap, plain].map((card) => {
          const preview = fixture.debugElement
            .queryAll(By.directive(CardFacePreviewComponent))
            .find((found) => row(card).contains(found.nativeElement))!;
          (preview.componentInstance as unknown as { onImageLoad(image: HTMLImageElement): void }).onImageLoad({
            naturalWidth: 200,
            naturalHeight: 300,
          } as HTMLImageElement);
          return preview.nativeElement as HTMLElement;
        });
        fixture.detectChanges();

        expect(backs.map((preview) => preview.closest('[data-testid="card-list-face-withheld"]'))).not.toContain(null);
        expect(backs.map((preview) => preview.querySelector('img')?.getAttribute('src'))).toEqual([back.url, back.url]);
        expect(backs.map((preview) => preview.textContent?.trim())).toEqual(['罠', '']);
        expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('山札内の文章');
      } finally {
        ImageStorage.instance.delete(back.identifier);
      }
    });

    it('takes no name or front picture from a player, and opens no card sheet', async () => {
      const card = stack.cards[0];
      const openSheet = vi.spyOn(TestBed.inject(ObjectPanelService), 'openSheet').mockReturnValue();
      const modal = vi.spyOn(TestBed.inject(ModalService), 'open').mockResolvedValue('new-front');

      component.setCardName(card, { target: { value: '偽物' } } as unknown as Event);
      component.setImage(card, 'front');
      component.showDetail(card);
      await Promise.resolve();

      expect(card.name).toBe('A');
      expect(modal).not.toHaveBeenCalled();
      expect(openSheet).not.toHaveBeenCalled();
    });

    it('still lets a player draw a card out of the deck, to where one drawn off the top lands', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0);
      stack.location.name = 'table';
      stack.location.x = 10;
      stack.location.y = 20;
      stack.posZ = 30;
      const target = stack.cards[1];

      component.drawCard(target);

      expect(stack.cards.includes(target)).toBe(false);
      expect([target.location.name, target.location.x, target.location.y, target.posZ]).toEqual(['table', 110, 45, 30]);
    });
  });

  it('opens the sheet of a card for the game master', () => {
    const openSheet = vi.spyOn(TestBed.inject(ObjectPanelService), 'openSheet').mockReturnValue();
    fixture.detectChanges();

    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="card-list-edit"]')!.click();

    expect(openSheet).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
  });

  it('takes the card out of the deck', () => {
    const target = stack.cards[0];
    component.drawCard(target);
    expect(stack.cards.includes(target)).toBe(false);
  });

  describe('drag & drop reorder (pointer events)', () => {
    let ownElementsFromPoint: PropertyDescriptor | undefined;

    beforeEach(() => {
      ownElementsFromPoint = Object.getOwnPropertyDescriptor(document, 'elementsFromPoint');
    });

    // The page outlives this file: a stand-in left on it answers every spec that runs after this
    // one in the same worker.
    afterEach(() => {
      if (ownElementsFromPoint) Object.defineProperty(document, 'elementsFromPoint', ownElementsFromPoint);
      else delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
    });

    const captureTarget = (): Element =>
      ({
        setPointerCapture: vi.fn(),
        releasePointerCapture: vi.fn(),
      }) as unknown as Element;

    const startDrag = (card: Card, pointerId = 1): Element => {
      const target = captureTarget();
      component.onPointerDown(
        {
          pointerType: 'mouse',
          button: 0,
          pointerId,
          preventDefault: vi.fn(),
          currentTarget: target,
        } as unknown as PointerEvent,
        card
      );
      return target;
    };

    const hoverOver = (overCard: Card, where: 'top' | 'bottom', pointerId = 1): void => {
      const rect = { top: 100, bottom: 200, height: 100, left: 0, right: 200, width: 200, x: 0, y: 100 } as DOMRect;
      const clientY = where === 'top' ? rect.top + 10 : rect.top + rect.height - 10;
      const row = document.createElement('div');
      row.setAttribute('data-card-id', overCard.identifier);
      vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(rect);
      (document as Document & { elementsFromPoint: (x: number, y: number) => Element[] }).elementsFromPoint = () => [
        row,
      ];
      component.onPointerMove({ pointerType: 'mouse', pointerId, clientX: 50, clientY } as unknown as PointerEvent);
    };

    const release = (target: Element, pointerId = 1): void => {
      component.onPointerUp({ pointerType: 'mouse', pointerId, currentTarget: target } as unknown as PointerEvent);
    };

    it('starts no drag from the right button', () => {
      const target = captureTarget();
      component.onPointerDown(
        {
          pointerType: 'mouse',
          button: 2,
          pointerId: 1,
          preventDefault: vi.fn(),
          currentTarget: target,
        } as unknown as PointerEvent,
        stack.cards[0]
      );
      expect(component.cardDrag.held()).toBeNull();
    });

    it('takes hold of the card and captures the pointer', () => {
      const target = startDrag(stack.cards[0]);
      expect(component.cardDrag.held()).toBe(stack.cards[0].identifier);
      expect(target.setPointerCapture).toHaveBeenCalledWith(1);
    });

    it('marks the side the card would land on and no other', () => {
      const [a, b] = stack.cards;
      component.cardDrag.begin(a.identifier);

      component.cardDrag.hoverHalf(b.identifier, { top: 0, height: 40 }, 10);
      expect(component.isDropBefore(b)).toBe(true);
      expect(component.isDropAfter(b)).toBe(false);

      component.cardDrag.hoverHalf(b.identifier, { top: 0, height: 40 }, 30);
      expect(component.isDropBefore(b)).toBe(false);
      expect(component.isDropAfter(b)).toBe(true);
    });

    it('puts a card dropped on the top half in front of the target', () => {
      const [first, second] = stack.cards;
      const target = startDrag(second);
      hoverOver(first, 'top');
      release(target);
      expect(stack.cards[0]).toBe(second);
      expect(stack.cards[1]).toBe(first);
    });

    it('puts one dropped on the bottom half behind it', () => {
      stack.putOnBottom(Card.create('C', '', ''));
      const [first, , third] = stack.cards;
      const target = startDrag(first);
      hoverOver(third, 'bottom');
      release(target);
      expect(stack.cards[stack.cards.length - 1]).toBe(first);
    });

    it('changes nothing when a card is dropped onto itself', () => {
      const original = stack.cards.map((c) => c.identifier);
      const card = stack.cards[0];
      const target = startDrag(card);
      hoverOver(card, 'top');
      release(target);
      expect(stack.cards.map((c) => c.identifier)).toEqual(original);
    });

    it('lets go on a cancelled pointer', () => {
      const target = startDrag(stack.cards[0]);
      component.cardDrag.hoverHalf('x', { top: 0, height: 40 }, 30);
      component.onPointerCancel({
        pointerType: 'mouse',
        pointerId: 1,
        currentTarget: target,
      } as unknown as PointerEvent);
      expect(component.cardDrag.held()).toBeNull();
      expect(component.cardDrag.over()).toBeNull();
      expect(component.isDropAfter({ identifier: 'x' } as Card)).toBe(false);
    });
  });

  describe('setImage', () => {
    it('puts the chosen picture on the front', async () => {
      const modal = TestBed.inject(ModalService);
      vi.spyOn(modal, 'open').mockResolvedValue('img-front-123');
      const card = stack.cards[0];
      component.setImage(card, 'front');
      await Promise.resolve();
      const el = card.imageDataElement?.getFirstElementByName('front');
      expect(el?.value).toBe('img-front-123');
    });

    it('puts it on the back', async () => {
      const modal = TestBed.inject(ModalService);
      vi.spyOn(modal, 'open').mockResolvedValue('img-back-456');
      const card = stack.cards[0];
      component.setImage(card, 'back');
      await Promise.resolve();
      const el = card.imageDataElement?.getFirstElementByName('back');
      expect(el?.value).toBe('img-back-456');
    });

    it('changes nothing when the chooser is dismissed', async () => {
      const modal = TestBed.inject(ModalService);
      vi.spyOn(modal, 'open').mockResolvedValue(null as unknown as string);
      const card = stack.cards[0];
      const before = card.imageDataElement?.getFirstElementByName('front')?.value;
      component.setImage(card, 'front');
      await Promise.resolve();
      expect(card.imageDataElement?.getFirstElementByName('front')?.value).toBe(before);
    });
  });
});
