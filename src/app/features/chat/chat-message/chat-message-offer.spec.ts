import { TestBed } from '@angular/core/testing';
import { PanelService } from '@axe/application/ui/panel.service';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { writeChatOffer } from '@axe/domain/chat/chat-offer';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ChatMessageComponent } from '@axe/features/chat/chat-message/chat-message.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('a line of the chat handing a setting round', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ChatMessageComponent], providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor().role = PeerRole.Player;
  });

  function drawn(offer: string | undefined, extra: { senderRole?: string; readOnly?: boolean } = {}): HTMLElement {
    const message = new ChatMessage();
    message.initialize();
    message.from = 'someone';
    message.name = 'アリス';
    message.tag = '';
    message.messColor = '#000000';
    message.text = 'ホットバーの1ページ目を配ります（1枠）';
    if (offer !== undefined) message.offer = offer;
    if (extra.senderRole) message.senderRole = extra.senderRole;
    const fixture = TestBed.createComponent(ChatMessageComponent);
    fixture.componentRef.setInput('chatMessage', message);
    if (extra.readOnly) fixture.componentRef.setInput('readOnly', true);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const button = (host: HTMLElement) => host.querySelector<HTMLButtonElement>('[data-testid="chat-offer-open"]');
  const page = writeChatOffer('hotbarPage', { page: 0, slots: [] })!;

  it('shows its words, and a button to look at what it hands round', () => {
    const host = drawn(page, { senderRole: 'pl' });

    expect(host.textContent).toContain('ホットバーの1ページ目を配ります');
    expect(button(host)).not.toBeNull();
  });

  it('opens what it hands round in a panel of its own, fetched only then, one at a time', () => {
    const open = vi.spyOn(TestBed.inject(PanelService), 'openLazy').mockImplementation(() => undefined);

    button(drawn(page, { senderRole: 'pl' }))!.click();

    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0][1]).toMatchObject({ single: 'chat-offer' });
  });

  it('shows no button on a line handing nothing round', () => {
    expect(button(drawn(undefined))).toBeNull();
  });

  it('shows no button where the reader may not take it, nor on a line a guest said', () => {
    PeerCursor.myCursor.role = PeerRole.Guest;
    expect(button(drawn(page, { senderRole: 'pl' }))).toBeNull();

    PeerCursor.myCursor.role = PeerRole.Player;
    expect(button(drawn(page, { senderRole: 'guest' }))).toBeNull();
  });

  it('shows no button in a window that only shows lines going past', () => {
    expect(button(drawn(page, { senderRole: 'pl', readOnly: true }))).toBeNull();
  });

  it('shows a button to tell why where what it carries cannot be read', () => {
    expect(button(drawn('{"kind":', { senderRole: 'pl' }))).not.toBeNull();
  });
});
