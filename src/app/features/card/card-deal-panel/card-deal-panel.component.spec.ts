import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CardGameService } from '@axe/application/card/card-game.service';
import { CardHandsService } from '@axe/application/card/card-hands.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { characterHolderOf } from '@axe/domain/card/hand-location';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { CardDealPanelComponent } from '@axe/features/card/card-deal-panel/card-deal-panel.component';
import { expectClosesForAGuest } from '@axe/testing/closes-for-a-guest';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

interface DeletedChannel {
  _objectDeleted$: { emit(event: { aliasName: string; identifier: string; isSendFromSelf: boolean }): void };
}

describe('CardDealPanelComponent', () => {
  const created: { destroy(): void }[] = [];
  let linked: string[];
  let stack: CardStack;

  function peer(userId: string, name: string, role: PeerRole = PeerRole.Player): PeerCursor {
    const cursor = new PeerCursor();
    cursor.userId = userId;
    cursor.peerId = `peer-${userId}`;
    linked.push(cursor.peerId);
    cursor.name = name;
    cursor.role = role;
    cursor.initialize();
    created.push(cursor);
    return cursor;
  }

  function deckOf(count: number): CardStack {
    const deck = CardStack.create('山札');
    created.push(deck);
    for (let i = 0; i < count; i++) {
      const card = Card.create(`札${i}`, `./assets/images/trump/s0${i + 1}.webp`, 'back.png');
      created.push(card);
      deck.putOnBottom(card);
    }
    return deck;
  }

  function open(): ComponentFixture<CardDealPanelComponent> {
    const fixture = TestBed.createComponent(CardDealPanelComponent);
    fixture.componentInstance.stack.set(stack);
    fixture.detectChanges();
    return fixture;
  }

  function rows(fixture: ComponentFixture<CardDealPanelComponent>): HTMLElement[] {
    return [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-testid="card-deal-seat"]')];
  }

  function ticked(fixture: ComponentFixture<CardDealPanelComponent>): boolean[] {
    return rows(fixture).map((row) => row.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked);
  }

  function dealButton(fixture: ComponentFixture<CardDealPanelComponent>): HTMLButtonElement {
    return (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="card-deal-go"]')!;
  }

  function untick(fixture: ComponentFixture<CardDealPanelComponent>, index: number): void {
    rows(fixture)[index].querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
    fixture.detectChanges();
  }

  beforeEach(() => {
    for (const cursor of ObjectStore.instance.getObjects<PeerCursor>(PeerCursor)) {
      ObjectStore.instance.delete(cursor, false);
    }
    PeerCursor.myCursor = null!;
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.name = 'わたし';
    PeerCursor.myCursor.role = PeerRole.Player;
    TestBed.configureTestingModule({ imports: [CardDealPanelComponent], providers: [...TEST_PROVIDERS] });
    linked = [];
    vi.spyOn(Network, 'peerIds', 'get').mockImplementation(() => [...linked]);
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(null as unknown as ChatMessage);
    stack = deckOf(6);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of created.splice(0)) object.destroy();
    for (const cursor of ObjectStore.instance.getObjects<PeerCursor>(PeerCursor)) {
      if (cursor !== PeerCursor.myCursor) ObjectStore.instance.delete(cursor, false);
    }
  });

  it('closes once its seat is made a guest, who may no longer write what it writes', () => {
    expectClosesForAGuest(() => open());
  });

  it('lists, all ticked at first, the participants a deal to everyone goes to, in its order, the game master marked', () => {
    peer('gm', 'ジーエム', PeerRole.GameMaster);
    peer('other', 'あいて');
    peer('guest', 'けんがく', PeerRole.Guest);

    const fixture = open();

    expect(fixture.componentInstance.seats().map((seat) => seat.holder)).toEqual(
      TestBed.inject(CardGameService)
        .participants()
        .map((seat) => seat.userId)
    );
    expect(rows(fixture).map((row) => row.textContent?.replace(/\s+/g, ''))).toEqual([
      'わたし',
      'ジーエムGM',
      'あいて',
    ]);
    expect(ticked(fixture)).toEqual([true, true, true]);
    expect(dealButton(fixture).disabled).toBe(false);
  });

  it('lists the characters holding hands after the participants, none of them ticked, and deals to one once ticked', async () => {
    vi.spyOn(TestBed.inject(PanelService), 'close').mockImplementation(() => undefined);
    const piece = GameCharacter.create('ゴブリン', 1, '');
    piece.setLocation('common');
    piece.handHeld = '1';
    created.push(piece);
    const fixture = open();

    expect(rows(fixture).map((row) => row.textContent?.replace(/\s+/g, ''))).toEqual(['わたし', 'ゴブリンコマ']);
    expect(ticked(fixture)).toEqual([true, false]);

    untick(fixture, 1);
    await fixture.componentInstance.deal();

    expect(TestBed.inject(CardGameService).handCardsOf(characterHolderOf(piece.identifier))).toHaveLength(3);
  });

  it('cannot deal while nobody is ticked', async () => {
    const deal = vi.spyOn(TestBed.inject(CardHandsService), 'dealTo');
    peer('other', 'あいて');
    const fixture = open();

    untick(fixture, 0);
    untick(fixture, 1);

    expect(ticked(fixture)).toEqual([false, false]);
    expect(dealButton(fixture).disabled).toBe(true);
    await fixture.componentInstance.deal();
    expect(deal).not.toHaveBeenCalled();
  });

  it('deals to those ticked alone, as dealing to everyone does, and closes', async () => {
    const deal = vi.spyOn(TestBed.inject(CardHandsService), 'dealTo');
    const close = vi.spyOn(TestBed.inject(PanelService), 'close').mockImplementation(() => undefined);
    peer('gm', 'ジーエム', PeerRole.GameMaster);
    peer('other', 'あいて');
    const fixture = open();

    untick(fixture, 1);
    dealButton(fixture).click();
    await fixture.whenStable();

    expect(deal).toHaveBeenCalledWith(stack, ['me', 'other']);
    expect(TestBed.inject(CardGameService).handCardsOf('me')).toHaveLength(3);
    expect(TestBed.inject(CardGameService).handCardsOf('other')).toHaveLength(3);
    expect(TestBed.inject(CardGameService).handCardsOf('gm')).toHaveLength(0);
    expect(close).toHaveBeenCalled();
  });

  it('asks first, as dealing to everyone does, where a room server keeps faces back, and stays open if declined', async () => {
    vi.spyOn(Network, 'authorityPeerId', 'get').mockReturnValue('@authority');
    vi.spyOn(Card.prototype, 'isFaceWithheld', 'get').mockReturnValue(true);
    const ask = vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(false);
    const deal = vi.spyOn(TestBed.inject(CardGameService), 'dealAll');
    const close = vi.spyOn(TestBed.inject(PanelService), 'close').mockImplementation(() => undefined);
    const fixture = open();

    await fixture.componentInstance.deal();

    expect(ask).toHaveBeenCalledOnce();
    expect(deal).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it('leaves out, the next time it opens in the same room, those the last deal left out', async () => {
    vi.spyOn(TestBed.inject(PanelService), 'close').mockImplementation(() => undefined);
    peer('gm', 'ジーエム', PeerRole.GameMaster);
    peer('other', 'あいて');
    const first = open();
    untick(first, 1);
    await first.componentInstance.deal();
    first.destroy();
    stack = deckOf(2);

    const second = open();

    expect(ticked(second)).toEqual([true, false, true]);
  });

  it('forgets who was left out once this browser is in another room', async () => {
    vi.spyOn(TestBed.inject(PanelService), 'close').mockImplementation(() => undefined);
    const room = vi.spyOn(Network, 'peerContext', 'get').mockReturnValue({ userId: 'me', roomId: 'r01' } as never);
    peer('other', 'あいて');
    const first = open();
    untick(first, 1);
    await first.componentInstance.deal();
    first.destroy();
    stack = deckOf(2);

    room.mockReturnValue({ userId: 'me', roomId: 'r02' } as never);

    expect(ticked(open())).toEqual([true, true]);
  });

  it('drops a participant who leaves while it is open, and deals nothing to them', async () => {
    const deal = vi.spyOn(TestBed.inject(CardHandsService), 'dealTo');
    vi.spyOn(TestBed.inject(PanelService), 'close').mockImplementation(() => undefined);
    const other = peer('other', 'あいて');
    peer('third', 'さんにんめ');
    const fixture = open();
    expect(rows(fixture)).toHaveLength(3);

    linked.splice(linked.indexOf(other.peerId), 1);
    TestBed.inject(ObjectChangeService).networkVersion.update((version) => version + 1);
    fixture.detectChanges();

    expect(rows(fixture).map((row) => row.textContent?.trim())).toEqual(['わたし', 'さんにんめ']);
    await fixture.componentInstance.deal();
    expect(deal).toHaveBeenCalledWith(stack, ['me', 'third']);
    expect(TestBed.inject(CardGameService).handCardsOf('other')).toHaveLength(0);
  });

  it('closes once the stack it deals is gone, and not for another', () => {
    const close = vi.spyOn(TestBed.inject(PanelService), 'close').mockImplementation(() => undefined);
    const deleted = (identifier: string) =>
      (TestBed.inject(ObjectChangeService) as unknown as DeletedChannel)._objectDeleted$.emit({
        aliasName: CardStack.aliasName,
        identifier,
        isSendFromSelf: true,
      });
    open();

    deleted(deckOf(1).identifier);
    expect(close).not.toHaveBeenCalled();

    deleted(stack.identifier);
    expect(close).toHaveBeenCalled();
  });
});
