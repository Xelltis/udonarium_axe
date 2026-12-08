import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { Card } from '@axe/domain/card/card';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { HandDragService } from '@axe/features/card/hand-rail/hand-drag.service';
import { HandDragGhostComponent } from '@axe/features/card/hand-rail/hand-drag-ghost.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('HandDragGhostComponent', () => {
  let fixture: ComponentFixture<HandDragGhostComponent>;
  let front: ImageFile;
  let back: ImageFile;
  const made: Card[] = [];

  function held(holder: string): Card {
    const card = Card.create('カード', front.identifier, back.identifier);
    card.faceText = '表の文';
    card.backText = '裏の文';
    card.toHand(holder);
    made.push(card);
    return card;
  }

  function ghost(): HTMLElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector('[data-testid="hand-drag-ghost"]');
  }

  function carry(card: Card, from: string): void {
    TestBed.inject(HandDragService).begin(card, from, 100, 100);
    fixture.detectChanges();
  }

  beforeEach(() => {
    front = ImageStorage.instance.add('hand-drag-ghost-front.png');
    back = ImageStorage.instance.add('hand-drag-ghost-back.png');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.role = PeerRole.Player;
    TestBed.configureTestingModule({ imports: [HandDragGhostComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(HandDragGhostComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.inject(HandDragService).end();
    fixture.destroy();
    for (const card of made.splice(0)) card.destroy();
    ImageStorage.instance.delete(front.identifier);
    ImageStorage.instance.delete(back.identifier);
    PeerCursor.myCursor = null!;
  });

  it('draws nothing while no card is carried', () => {
    expect(ghost()).toBeNull();
  });

  it('carries the front of a card of this seat’s own hand, with the words on its front', () => {
    carry(held('me'), 'me');

    expect(ghost()!.dataset['side']).toBe('front');
    expect(ghost()!.querySelector('img')!.getAttribute('src')).toBe(front.url);
    expect(ghost()!.textContent).not.toContain('裏の文');
  });

  it('carries the back of a card face down in another’s hand, and never its front or the words on it', () => {
    carry(held('them'), 'them');

    expect(ghost()!.dataset['side']).toBe('back');
    expect(ghost()!.querySelector('img')!.getAttribute('src')).toBe(back.url);
    expect(ghost()!.textContent).not.toContain('表の文');
  });

  it('carries the front of a card shown from another’s hand, and of any card for the game master', () => {
    const shown = held('them');
    shown.faceUp();
    carry(shown, 'them');
    expect(ghost()!.dataset['side']).toBe('front');

    TestBed.inject(HandDragService).end();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
    carry(held('them'), 'them');
    expect(ghost()!.dataset['side']).toBe('front');
    expect(ghost()!.querySelector('img')!.getAttribute('src')).toBe(front.url);
  });
});
