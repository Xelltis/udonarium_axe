import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { Card } from '@axe/domain/card/card';
import { HandDragService } from '@axe/features/card/hand-rail/hand-drag.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

describe('HandDragService', () => {
  let service: HandDragService;
  let card: Card;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(HandDragService);
    card = Card.create('カード', 'front.png', 'back.png');
  });

  afterEach(() => card.destroy());

  it('starts with nothing being dragged', () => {
    expect(service.card()).toBeNull();
    expect(service.tableCard()).toBeNull();
  });

  it('stops carrying a card once it leaves the hand it was taken from', () => {
    card.toHand('them');
    service.begin(card, 'them', 10, 20);
    TestBed.tick();
    expect(service.card()).toBe(card);

    card.toHand('others');
    TestBed.inject(ObjectChangeService).notifyChanged(card.identifier);
    TestBed.tick();

    expect(service.card()).toBeNull();
    expect(service.from()).toBe('');
  });

  it('stops carrying a card taken out of the room while it is carried', () => {
    card.toHand('them');
    service.begin(card, 'them', 10, 20);
    TestBed.tick();
    expect(service.card()).toBe(card);

    card.destroy();
    TestBed.tick();

    expect(service.card()).toBeNull();
  });

  it('starts a drag from a hand, follows it and lets go at the end', () => {
    service.begin(card, 'them', 10, 20);
    expect(service.card()).toBe(card);
    expect(service.from()).toBe('them');
    expect(service.x()).toBe(10);
    expect(service.y()).toBe(20);

    service.move(30, 40);
    expect(service.x()).toBe(30);
    expect(service.y()).toBe(40);

    service.end();
    expect(service.card()).toBeNull();
    expect(service.from()).toBe('');
  });

  it('carries a card over the app’s own page unless another page is named, and over none once let go of', () => {
    expect(service.page()).toBeNull();
    service.begin(card, 'them', 10, 20);
    expect(service.page()).toBe(document);

    const page = document.implementation.createHTMLDocument('hands');
    service.begin(card, 'them', 10, 20, page);
    expect(service.page()).toBe(page);

    service.end();
    expect(service.page()).toBeNull();
  });

  it('opens the rail to a card only while one is dragged off the table', () => {
    service.armTableDrag(card);
    expect(service.tableCard()).toBe(card);

    service.disarmTableDrag();
    expect(service.tableCard()).toBeNull();
  });
});
