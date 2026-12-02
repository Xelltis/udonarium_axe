import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { Network } from '@axe/core/network/network';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { handLocationOf } from '@axe/domain/card/hand-location';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { HandDrawPanelComponent } from '@axe/features/card/hand-draw/hand-draw-panel.component';
import { expectClosesForAGuest } from '@axe/testing/closes-for-a-guest';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('HandDrawPanelComponent', () => {
  let fixture: ComponentFixture<HandDrawPanelComponent>;
  let component: HandDrawPanelComponent;
  const created: { destroy(): void }[] = [];

  let back: ImageFile;

  function card(code: string, userId: string): Card {
    const object = Card.create('カード', `./assets/images/trump/${code}.webp`, back.identifier);
    object.toHand(userId);
    created.push(object);
    return object;
  }

  function peer(userId: string, name: string, role = PeerRole.Player): PeerCursor {
    const cursor = new PeerCursor();
    cursor.userId = userId;
    cursor.peerId = `peer-${userId}`;
    cursor.name = name;
    cursor.role = role;
    cursor.initialize();
    created.push(cursor);
    return cursor;
  }

  beforeEach(() => {
    back = ImageStorage.instance.add('hand-draw-panel-back.png');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.name = 'わたし';
    PeerCursor.myCursor.role = PeerRole.Player;
    TestBed.configureTestingModule({ imports: [HandDrawPanelComponent], providers: [...TEST_PROVIDERS] });
    vi.spyOn(Network, 'peerIds', 'get').mockImplementation(() =>
      ObjectStore.instance
        .getObjects<PeerCursor>(PeerCursor)
        .filter((cursor) => cursor !== PeerCursor.myCursor)
        .map((cursor) => cursor.peerId)
    );
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemMessage').mockReturnValue(null as unknown as ChatMessage);
    fixture = TestBed.createComponent(HandDrawPanelComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
    for (const object of created.splice(0)) object.destroy();
    for (const cursor of ObjectStore.instance.getObjects<PeerCursor>(PeerCursor)) {
      if (cursor !== PeerCursor.myCursor) ObjectStore.instance.delete(cursor, false);
    }
    ImageStorage.instance.delete(back.identifier);
  });

  it('closes once its seat is made a guest, who may no longer write what it writes', () => {
    expectClosesForAGuest(() => TestBed.createComponent(HandDrawPanelComponent));
  });

  it('lists the hand of a seat made a guest on a room server as one to hand over, as soon as it is one', () => {
    vi.spyOn(Network, 'transport', 'get').mockReturnValue('server');
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    const other = peer('other', 'あいて');
    card('s01', 'other');
    expect(component.absentHands()).toEqual([]);

    other.role = PeerRole.Guest;
    TestBed.inject(ObjectChangeService).notifyChanged(other.identifier);

    expect(component.absentHands().map((hand) => hand.userId)).toEqual(['other']);
  });

  it('offers only the other players who hold a hand', () => {
    peer('other', 'あいて');
    peer('empty', 'てふだなし');
    card('s01', 'other');
    card('h05', 'me');
    fixture.detectChanges();

    expect(component.targets().map((target) => target.userId)).toEqual(['other']);
    expect(component.targets()[0].count).toBe(1);
  });

  it('says nobody holds a hand to draw from while no one else does', () => {
    peer('empty', 'てふだなし');
    card('h05', 'me');
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.textContent).toContain('手札を持っている参加者がいません');
    expect(host.querySelectorAll('button')).toHaveLength(0);
  });

  it('follows a participant whose link drops and comes back, with nothing else changing', () => {
    peer('other', 'あいて');
    card('s01', 'other');
    const linked = vi.spyOn(Network, 'peerIds', 'get').mockReturnValue([]);
    const networkVersion = TestBed.inject(ObjectChangeService).networkVersion;
    networkVersion.update((version) => version + 1);
    expect(component.targets()).toEqual([]);

    linked.mockReturnValue(['peer-other']);
    networkVersion.update((version) => version + 1);

    expect(component.targets().map((target) => target.userId)).toEqual(['other']);
  });

  it('lays their hand out face down once one is chosen', () => {
    peer('other', 'あいて');
    card('s01', 'other');
    card('s02', 'other');
    fixture.detectChanges();

    component.select('other');
    fixture.detectChanges();

    expect(component.cards()).toHaveLength(2);
    expect(fixture.nativeElement.querySelectorAll('img')).toHaveLength(2);
  });

  it('lays the words on the back of their cards over the backs, and none of the words on the fronts', () => {
    peer('other', 'あいて');
    const trap = card('s01', 'other');
    trap.backText = '罠';
    trap.faceText = '宝の地図';
    card('s02', 'other');
    fixture.detectChanges();

    component.select('other');
    fixture.detectChanges();

    const previews = [...fixture.nativeElement.querySelectorAll('card-face-preview')] as HTMLElement[];
    expect(previews).toHaveLength(2);
    expect(previews.map((preview) => preview.querySelector('img')?.classList.contains('object-cover'))).toEqual([
      true,
      true,
    ]);
    expect(previews.map((preview) => preview.textContent?.trim())).toEqual(['罠', '']);
    expect(fixture.nativeElement.textContent).not.toContain('宝の地図');
  });

  it('lays a card its holder has shown face up, its front and the words on it, and the rest face down', () => {
    peer('other', 'あいて');
    const front = ImageStorage.instance.add('hand-draw-panel-front.png');
    try {
      const open = Card.create('カード', front.identifier, back.identifier);
      created.push(open);
      open.faceText = '宝の地図';
      open.backText = '罠';
      open.toHand('other', 1, true);
      const closed = card('s02', 'other');
      closed.backText = '裏の印';
      fixture.detectChanges();

      component.select('other');
      fixture.detectChanges();

      const previews = [...fixture.nativeElement.querySelectorAll('card-face-preview')] as HTMLElement[];
      expect(previews.map((preview) => preview.textContent?.trim())).toEqual(['宝の地図', '裏の印']);
      expect(fixture.nativeElement.textContent).not.toContain('罠');
    } finally {
      ImageStorage.instance.delete(front.identifier);
    }
  });

  it('takes a chosen card into your own hand and out of theirs', () => {
    peer('other', 'あいて');
    const drawn = card('s01', 'other');
    card('s02', 'other');
    fixture.detectChanges();
    component.select('other');
    fixture.detectChanges();

    component.draw(component.cards()[0]);
    TestBed.inject(ObjectChangeService).notifyChanged(drawn.identifier);
    fixture.detectChanges();

    expect(drawn.location.name).toBe(handLocationOf('me'));
    expect(component.cards()).toHaveLength(1);
  });

  describe('the hands of people who have left', () => {
    function absentRows(): HTMLElement[] {
      return [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-testid="absent-hand"]')];
    }

    it('shows them to the game master alone', () => {
      card('s01', 'gone');
      fixture.detectChanges();
      expect(absentRows()).toHaveLength(0);

      PeerCursor.myCursor.role = PeerRole.GameMaster;
      TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
      fixture.detectChanges();
      expect(absentRows()).toHaveLength(1);
    });

    it('hands one over to the participant picked, once the game master confirms', async () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      peer('back', 'もどってきた人');
      const held = card('s01', 'gone');
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
      const ask = vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);
      fixture.detectChanges();

      (fixture.nativeElement.querySelector('[data-testid="absent-hand-over"]') as HTMLElement).click();
      const actions = open.mock.calls[0][1];
      actions.find((action) => action.name === 'もどってきた人')!.action!();
      await fixture.whenStable();

      expect(ask).toHaveBeenCalledOnce();
      expect(held.location.name).toBe(handLocationOf('back'));
    });

    it('moves nothing when the game master thinks better of it', async () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      peer('back', 'もどってきた人');
      const held = card('s01', 'gone');
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
      vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(false);
      fixture.detectChanges();

      (fixture.nativeElement.querySelector('[data-testid="absent-hand-over"]') as HTMLElement).click();
      open.mock.calls[0][1].find((action) => action.name === 'もどってきた人')!.action!();
      await fixture.whenStable();

      expect(held.location.name).toBe(handLocationOf('gone'));
    });
  });

  it('lets them go once their hand is empty', () => {
    peer('other', 'あいて');
    card('s01', 'other');
    fixture.detectChanges();
    component.select('other');
    fixture.detectChanges();

    const drawn = component.cards()[0];
    component.draw(drawn);
    TestBed.inject(ObjectChangeService).notifyChanged(drawn.identifier);
    fixture.detectChanges();

    expect(component.selected()).toBeNull();
  });
});
