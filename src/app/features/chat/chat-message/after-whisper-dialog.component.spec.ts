import { TestBed } from '@angular/core/testing';
import { ModalService } from '@axe/application/ui/modal.service';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { AfterWhisperDialogComponent } from '@axe/features/chat/chat-message/after-whisper-dialog.component';
import { pickAfterWhisperSeats } from '@axe/features/chat/chat-message/after-whisper-pick';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('picking several to whisper a line to afterwards', () => {
  let modal: ModalService;
  const seats: PeerCursor[] = [];

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [AfterWhisperDialogComponent], providers: [...TEST_PROVIDERS] });
    modal = TestBed.inject(ModalService);
    for (const name of ['アキラ', 'ミナ', 'ハル']) {
      const cursor = new PeerCursor();
      cursor.initialize();
      cursor.peerId = `peer-${name}`;
      cursor.name = name;
      seats.push(cursor);
    }
  });

  afterEach(() => {
    for (const cursor of seats.splice(0)) cursor.destroy();
    vi.restoreAllMocks();
  });

  it('answers with the seats ticked, once there is one', async () => {
    vi.spyOn(modal, 'option', 'get').mockReturnValue({
      title: '秘話の相手',
      peerIds: seats.map((seat) => seat.peerId),
    } as never);
    const answered = vi.spyOn(modal, 'resolve').mockImplementation(() => undefined);
    const fixture = TestBed.createComponent(AfterWhisperDialogComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const send = root.querySelector<HTMLButtonElement>('[data-testid="after-whisper-send"]')!;
    expect(send.disabled).toBe(true);

    root.querySelector<HTMLElement>('[data-peer-id="peer-アキラ"]')!.click();
    root.querySelector<HTMLElement>('[data-peer-id="peer-ハル"]')!.click();
    fixture.detectChanges();
    send.click();

    expect(answered).toHaveBeenCalledWith(['peer-アキラ', 'peer-ハル']);
  });

  it('gives back the seats picked among those offered, and none where the box is closed', async () => {
    const open = vi.spyOn(modal, 'openLazy').mockResolvedValue(['peer-ミナ', 'peer-somebody-else'] as never);

    expect(await pickAfterWhisperSeats(modal, '秘話の相手', seats)).toEqual([seats[1]]);
    open.mockResolvedValue(null as never);
    expect(await pickAfterWhisperSeats(modal, '秘話の相手', seats)).toEqual([]);
  });
});
